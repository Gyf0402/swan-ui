// Package sitegallery serves the loopback demo's public gallery and ranking.
// The publisher owns authorization and supplies raw editions, never a page.
package sitegallery

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ithtelab/swan-ui/tools/pilot/gallery"
)

const maxConcurrent = 16

type handler struct {
	manifest   []byte
	categories map[string]bool
	source     func(context.Context) ([]byte, error)
	validate   gallery.Gallery
	slots      chan struct{}

	mu      sync.Mutex
	current version
}

// New validates a build-time v1 manifest. Each request reads the publisher
// before querying and again just before delivery. The callback must honor ctx.
func New(manifest []byte, source func(context.Context) ([]byte, error)) (http.Handler, error) {
	var m struct {
		Data struct {
			PageSize   int
			Entries    []struct{ ID string }
			Categories map[string]json.RawMessage
		}
	}
	if source == nil || len(manifest) > 4<<20 || json.Unmarshal(manifest, &m) != nil || m.Data.PageSize != 24 {
		return nil, errors.New("invalid gallery configuration")
	}
	h := &handler{
		manifest: bytes.Clone(manifest), categories: make(map[string]bool),
		source: source, slots: make(chan struct{}, maxConcurrent),
	}
	for name := range m.Data.Categories {
		h.categories[name] = true
	}
	// Reuse the pilot's complete parameter and method checks without
	// consulting publication state or retaining any visible rows.
	hidden := make([]string, len(m.Data.Entries))
	for i, row := range m.Data.Entries {
		hidden[i] = row.ID
	}
	empty, err := json.Marshal(map[string]any{"revision": 0, "hidden": hidden})
	if err != nil {
		return nil, err
	}
	if err := h.validate.Replace(h.manifest, empty); err != nil {
		return nil, err
	}
	return h, nil
}

func local(r *http.Request) bool {
	addr, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if !ok || addr == nil || !addr.IP.IsLoopback() || addr.Port < 1 || addr.Port > 65535 {
		return false
	}
	suffix := ""
	if addr.Port != 80 {
		suffix = ":" + strconv.Itoa(addr.Port)
	}
	return r.Host == "127.0.0.1"+suffix || r.Host == "localhost"+suffix
}

// Match URLSearchParams: take the first value and tolerate malformed
// escapes in unrelated parameters. A malformed filter stays invalid.
func queryRequest(r *http.Request) *http.Request {
	raw, _, _ := strings.Cut(r.URL.RawQuery, "#")
	q := url.Values{}
	for part := range strings.SplitSeq(raw, "&") {
		name, value, _ := strings.Cut(part, "=")
		key, err := url.QueryUnescape(name)
		if err != nil || q.Has(key) {
			continue
		}
		switch key {
		case "group", "category", "sort", "page", "preview":
			v, err := url.QueryUnescape(value)
			if err != nil {
				v = "%"
			}
			q.Set(key, v)
		}
	}
	req := r.Clone(r.Context())
	req.URL.RawQuery = q.Encode()
	return req
}

// Buffer the pilot's response until all public fields have been projected,
// compression has finished and the publisher has confirmed delivery.
type response struct {
	bytes.Buffer
	header http.Header
	status int
}

func (b *response) Header() http.Header    { return b.header }
func (b *response) WriteHeader(status int) { b.status = status }

func run(g *gallery.Gallery, r *http.Request) *response {
	b := &response{header: make(http.Header)}
	g.ServeHTTP(b, r)
	return b
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	fail := func(status int, message string) {
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			body, _ := json.Marshal(map[string]string{"error": message})
			_, _ = w.Write(body)
		}
	}
	if !local(r) {
		fail(403, "请使用本站地址访问")
		return
	}
	path := r.URL.EscapedPath()
	if path != "/api/gallery" && path != "/api/popular" {
		fail(404, "未找到页面")
		return
	}
	if r.Method != http.MethodGet {
		fail(405, "不支持此请求方式")
		return
	}
	origin, site := r.Header.Get("Origin"), r.Header.Get("Sec-Fetch-Site")
	if len(r.Header.Values("Origin")) > 1 || len(r.Header.Values("Sec-Fetch-Site")) > 1 ||
		origin != "" && origin != "http://"+r.Host || site != "" && site != "same-origin" && site != "none" {
		fail(403, "请从本站访问工作台")
		return
	}
	if path == "/api/gallery" {
		r = queryRequest(r)
		check := run(&h.validate, r)
		if check.status != http.StatusOK {
			w.WriteHeader(check.status)
			if check.Len() > 0 {
				_, _ = w.Write(bytes.TrimSuffix(check.Bytes(), []byte("\n")))
			}
			return
		}
	}

	if !h.deliver(w, r) {
		fail(503, "目录暂时不可用")
	}
}

func (h *handler) deliver(w http.ResponseWriter, r *http.Request) bool {
	select {
	case h.slots <- struct{}{}:
		defer func() { <-h.slots }()
	default:
		return false
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	first, err := h.read(ctx, nil)
	if err != nil {
		return false
	}
	encoded, err := h.project(r, first)
	if err != nil {
		return false
	}

	last, err := h.read(ctx, first)
	h.mu.Lock()
	if err != nil || ctx.Err() != nil || last.version != first.version || h.current != first.version {
		h.mu.Unlock()
		return false
	}
	// Commit headers against this observation. Never hold the publication
	// lock while sending the response body to a potentially slow client.
	if encoded.vary {
		w.Header().Set("Vary", "Accept-Encoding")
	}
	if encoded.gzip {
		w.Header().Set("Content-Encoding", "gzip")
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(encoded.body)))
	w.WriteHeader(http.StatusOK)
	h.mu.Unlock()
	_, _ = w.Write(encoded.body)
	return true
}

func (h *handler) project(r *http.Request, p *snapshot) (transfer, error) {
	if r.URL.Path == "/api/popular" {
		// The publisher computes eligibility, including sites and inspiration
		// outside the component manifest. Never expose its other fields.
		// Node ignores query parameters and serves this list without gzip.
		return popular(p)
	}
	body, err := h.query(r, p)
	if err != nil {
		return transfer{}, err
	}
	return encode(r, body)
}

type page struct {
	Revision int `json:"revision"`
	Page     int `json:"page"`
	Items    []struct {
		ID   string `json:"id"`
		Work *work  `json:"work,omitempty"`
	} `json:"items"`
	Counts    map[string]int `json:"counts"`
	Sources   map[string]int `json:"sources"`
	Previews  int            `json:"previews"`
	Total     int            `json:"total"`
	Quiet     bool           `json:"quiet"`
	RefreshIn *int           `json:"refreshIn"`
}

func (h *handler) query(r *http.Request, p *snapshot) ([]byte, error) {
	// A request owns both its index and edition lookup. Concurrent calls to
	// Replace cannot mix this page with another request's creator fields.
	raw, err := json.Marshal(p)
	var index gallery.Gallery
	if err != nil || index.Replace(h.manifest, raw) != nil {
		return nil, unavailable
	}
	result := run(&index, r)
	var out page
	if result.status != http.StatusOK || json.Unmarshal(result.Bytes(), &out) != nil || out.Revision != *p.Revision {
		return nil, unavailable
	}
	byID := make(map[string]*work, len(p.Works))
	for i := range p.Works {
		byID[p.Works[i].ID] = &p.Works[i]
	}
	for i, item := range out.Items {
		if item.Work != nil {
			w := byID[item.ID]
			if w == nil || item.Work.ID != w.ID {
				return nil, unavailable
			}
			out.Items[i].Work = w
		}
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(out); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(buf.Bytes(), []byte("\n")), nil
}
