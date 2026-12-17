package sitegallery

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func marshal(t *testing.T, data any) []byte {
	t.Helper()
	b, err := json.Marshal(data)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestTransfer(t *testing.T) {
	w := edition("sw-large", 200)
	w["description"] = strings.Repeat("文", 600)
	raw := marshal(t, state(0, w))
	s := server(t, func(context.Context) ([]byte, error) { return raw, nil })
	plain := get(s, "group=creator")
	plain.check(t, 200)
	for _, tc := range []struct {
		accept                string
		withRange, compressed bool
	}{
		{"gzip", false, true}, {"br, *;q=0.5", false, true}, {"GZIP; q = 1.000", false, true},
		{"gzip;q=0, *;q=1", false, false}, {"gzip;q=1, gzip;q=0", false, false},
		{"gzip;q=0.0001", false, false}, {"gzip;q=.5", false, false}, {"gzip", true, false},
	} {
		h := http.Header{"Accept-Encoding": {tc.accept}}
		if tc.withRange {
			h.Set("Range", "bytes=0-1")
		}
		got := request(s, "GET", "/api/gallery?group=creator", "", h)
		got.check(t, 200)
		if (got.headers.Get("Content-Encoding") == "gzip") != tc.compressed ||
			(got.headers.Get("Vary") == "Accept-Encoding") == tc.withRange ||
			got.headers.Get("Content-Length") != strconv.Itoa(len(got.body)) {
			t.Fatalf("%+v: %v", tc, got.headers)
		}
		body := got.body
		if tc.compressed {
			z, err := gzip.NewReader(bytes.NewReader(body))
			if err != nil {
				t.Fatal(err)
			}
			body, err = io.ReadAll(z)
			if err != nil || z.Close() != nil {
				t.Fatalf("invalid gzip: %v", err)
			}
		}
		if !bytes.Equal(body, plain.body) {
			t.Fatalf("altered transfer for %v", tc)
		}
	}
	req := httptest.NewRequest("GET", "/api/gallery", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	for _, n := range []int{1535, 1536} {
		encoded, err := encode(req, make([]byte, n))
		if err != nil || encoded.gzip != (n == 1536) || encoded.vary != encoded.gzip {
			t.Fatalf("bad threshold %d: %v", n, err)
		}
	}
}

func TestBadInputs(t *testing.T) {
	valid := marshal(t, state(3))
	source := func(context.Context) ([]byte, error) { return valid, nil }
	for _, manifest := range [][]byte{nil, catalog(t, 25), bytes.Replace(catalog(t, 24), []byte("b00"), []byte("bad"), 1)} {
		if _, err := New(manifest, source); err == nil {
			t.Fatal("accepted invalid manifest")
		}
	}
	if _, err := New(catalog(t, 24), nil); err == nil {
		t.Fatal("accepted nil source")
	}

	var current atomic.Value
	current.Store(valid)
	s := server(t, func(context.Context) ([]byte, error) { return current.Load().([]byte), nil })
	get(s, "").check(t, 200)
	duplicate := edition("sw-dup", 1)
	tests := [][]byte{nil, []byte("null"), []byte("{"), bytes.Repeat([]byte(" "), maxState+1),
		marshal(t, state(2)), marshal(t, state(-1)), marshal(t, state(3, duplicate, duplicate))}
	for _, key := range []string{"hidden", "revision", "works", "rank", "picks", "refreshIn"} {
		invalid := state(3)
		delete(invalid, key)
		tests = append(tests, marshal(t, invalid))
	}
	for i, raw := range tests {
		current.Store(raw)
		result := get(s, "")
		result.check(t, 503)
		if string(result.body) != `{"error":"目录暂时不可用"}` {
			t.Fatalf("case %d returned stale or private information: %s", i, result.body)
		}
	}
	current.Store(valid)
	get(s, "").check(t, 200)
}

func TestDeliveryRecheck(t *testing.T) {
	w := edition("sw-old", 1)
	w["description"] = strings.Repeat("保", 600)
	before := state(7, w)
	before["refreshIn"] = 3
	raw := marshal(t, before)
	for _, change := range []string{"revision", "hidden", "rank", "picks", "works", "outage", "countdown"} {
		t.Run(change, func(t *testing.T) {
			next := maps.Clone(before)
			switch change {
			case "revision":
				next["revision"] = 8
			case "hidden", "rank", "picks":
				next[change] = []string{"sw-old"}
			case "works":
				next["works"] = []any{}
			case "countdown":
				next["refreshIn"] = 2
			}
			after := marshal(t, next)
			var calls atomic.Int32
			s := server(t, func(ctx context.Context) ([]byte, error) {
				if _, ok := ctx.Deadline(); !ok {
					return nil, errors.New("missing request deadline")
				}
				switch calls.Add(1) {
				case 1:
					return raw, nil
				case 2:
					if change == "outage" {
						return nil, errors.New("internal error")
					}
				}
				return after, nil
			})
			result := request(s, "GET", "/api/gallery?group=creator", "", http.Header{"Accept-Encoding": {"gzip"}})
			if change == "countdown" {
				result.check(t, 200)
				return
			}
			result.check(t, 503)
			if result.headers.Get("Content-Encoding") != "" || result.headers.Get("Vary") != "" ||
				string(result.body) != `{"error":"目录暂时不可用"}` {
				t.Fatalf("leaked before recheck: %s %v", result.body, result.headers)
			}
			p := get(s, "group=creator").page(t)
			if (p.Total == 0) != (change == "hidden" || change == "works") {
				t.Fatalf("wrong replacement page: %+v", p)
			}
		})
	}
}

func TestSameRevisionSummaryChangeRejectedAtDelivery(t *testing.T) {
	old := edition("sw-old", 100)
	old["description"] = "old summary"
	before := marshal(t, state(7, old))
	next := edition("sw-old", 100)
	next["description"] = "new summary"
	after := marshal(t, state(7, next))
	var calls atomic.Int32
	s := server(t, func(context.Context) ([]byte, error) {
		if calls.Add(1) == 1 {
			return before, nil
		}
		return after, nil
	})

	// The source changes while the first response is between load and delivery
	// recheck. The revision stayed 7, so the changed digest must not be served.
	stale := get(s, "group=creator")
	stale.check(t, 503)
	if bytes.Contains(stale.body, []byte("old summary")) || bytes.Contains(stale.body, []byte("new summary")) {
		t.Fatal("delivery recheck leaked summary")
	}

	fresh := get(s, "group=creator").page(t)
	if fresh.Revision != 7 || len(fresh.Items) != 1 || fresh.Items[0].ID != "sw-old" ||
		fresh.Items[0].Work == nil || fresh.Items[0].Work.Description != "new summary" {
		t.Fatalf("did not serve the new same-revision summary: %+v", fresh)
	}
}

func TestOutOfOrderPublication(t *testing.T) {
	for _, stage := range []int32{1, 2} {
		for _, rev := range []int{7, 8} {
			t.Run(fmt.Sprintf("read-%d/rev-%d", stage, rev), func(t *testing.T) {
				first := marshal(t, state(7, edition("sw-old", 100)))
				next := marshal(t, state(rev, edition("sw-new", 200)))
				blocked, release := make(chan struct{}), make(chan struct{})
				var calls atomic.Int32
				s := server(t, func(ctx context.Context) ([]byte, error) {
					n := calls.Add(1)
					if n == stage {
						close(blocked)
						select {
						case <-release:
						case <-ctx.Done():
							return nil, ctx.Err()
						}
					}
					if n <= stage {
						return first, nil
					}
					return next, nil
				})
				done := make(chan result, 1)
				go func() { done <- get(s, "group=creator") }()
				select {
				case <-blocked:
				case <-time.After(4 * time.Second):
					t.Fatal("first request did not reach publisher")
				}
				fresh := get(s, "group=creator")
				close(release)
				stale := <-done
				stale.check(t, 503)
				if bytes.Contains(stale.body, []byte("sw-old")) {
					t.Fatal("served stale work")
				}
				for _, result := range []result{fresh, get(s, "group=creator")} {
					p := result.page(t)
					if p.Revision != rev || len(p.Items) != 1 || p.Items[0].ID != "sw-new" ||
						p.Items[0].Work == nil || p.Items[0].Work.Published != 200 {
						t.Fatalf("mixed versions: %s", result.body)
					}
				}
			})
		}
	}
}

func TestBoundedAdmission(t *testing.T) {
	raw := marshal(t, state(1))
	entered := make(chan struct{}, maxConcurrent)
	release := make(chan struct{})
	var calls atomic.Int32
	s := server(t, func(ctx context.Context) ([]byte, error) {
		if calls.Add(1) <= maxConcurrent {
			entered <- struct{}{}
			select {
			case <-release:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		return raw, nil
	})
	results := make(chan result, maxConcurrent)
	for range maxConcurrent {
		go func() { results <- get(s, "") }()
	}
	deadline := time.After(4 * time.Second)
	for range maxConcurrent {
		select {
		case <-entered:
		case <-deadline:
			close(release)
			t.Fatal("requests did not reach the publisher concurrently")
		}
	}
	excess := get(s, "")
	reads := calls.Load()
	close(release)
	excess.check(t, 503)
	if reads != maxConcurrent {
		t.Fatal("admission did not bound publisher reads")
	}
	for range maxConcurrent {
		(<-results).check(t, 200)
	}
	get(s, "").check(t, 200)
}

func catalog(t *testing.T, size int) []byte {
	t.Helper()
	names := map[string]string{"zh": "示例", "en": "Example", "ja": "例", "ko": "예", "tr": "Örnek"}
	categories := map[string]any{"buttons": names, "forms": names}
	var entries []map[string]any
	for i := range 50 {
		id := fmt.Sprintf("b%02d", i)
		kind := "glass"
		if i >= 28 {
			kind = "community"
		}
		entries = append(entries, map[string]any{
			"id": id, "path": "/" + id, "kind": kind, "title": names,
			"category": []string{"buttons", "forms"}[i%2], "related": []string{},
		})
	}
	data := marshal(t, map[string]any{
		"pageSize": size, "categories": categories, "entries": entries,
		"curated": []string{"b01", "b02"}, "recent": []string{"b48", "b47"},
	})
	return fmt.Appendf(nil, `{"version":1,"sha256":"%x","data":%s}`, sha256.Sum256(data), data)
}

func edition(id string, published int) map[string]any {
	return map[string]any{
		"id": id, "creator": "public-handle", "published": published, "picture": true,
		"hidden": false, "category": "buttons", "kind": "component", "origin": "original",
		"title": "Example <&>", "credit": "Maker", "author": "", "description": "A component",
		"source": "", "tags": "A, B", "changes": "", "format": "code", "license": "MIT", "ai": true,
	}
}

func state(revision int, rows ...map[string]any) map[string]any {
	return map[string]any{
		"revision": revision, "hidden": []string{}, "rank": []string{}, "picks": []string{},
		"works": append([]map[string]any{}, rows...), "refreshIn": nil,
	}
}

func server(t *testing.T, source func(context.Context) ([]byte, error)) *httptest.Server {
	t.Helper()
	manifest := catalog(t, 24)
	h, err := New(manifest, source)
	if err != nil {
		t.Fatal(err)
	}
	clear(manifest) // The caller may reuse the build buffer.
	s := httptest.NewServer(h)
	s.Client().Timeout = 8 * time.Second
	t.Cleanup(s.Close)
	return s
}

type result struct {
	status  int
	headers http.Header
	body    []byte
	err     error
}

func request(s *httptest.Server, method, path, host string, headers http.Header) result {
	req, err := http.NewRequest(method, s.URL+path, nil)
	if err != nil {
		return result{err: err}
	}
	if host != "" {
		req.Host = host
	}
	if headers != nil {
		req.Header = headers.Clone()
	}
	if req.Header.Get("Accept-Encoding") == "" {
		req.Header.Set("Accept-Encoding", "identity")
	}
	res, err := s.Client().Do(req)
	if err != nil {
		return result{err: err}
	}
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	return result{res.StatusCode, res.Header, b, err}
}

func (r result) check(t *testing.T, status int) {
	t.Helper()
	if r.err != nil || r.status != status || r.headers.Get("Cache-Control") != "no-store" ||
		r.headers.Get("Content-Type") != "application/json; charset=utf-8" {
		t.Fatalf("want %d, got %d %v %v %.200s", status, r.status, r.err, r.headers, r.body)
	}
}

func (r result) page(t *testing.T) page {
	t.Helper()
	r.check(t, 200)
	var p page
	if err := json.Unmarshal(r.body, &p); err != nil || p.Items == nil || len(p.Items) > 24 {
		t.Fatalf("invalid page %v: %.200s", err, r.body)
	}
	return p
}

func get(s *httptest.Server, q string) result {
	return request(s, "GET", "/api/gallery?"+q, "", nil)
}

func TestPublicPage(t *testing.T) {
	old, paid := edition("sw-old", 100), edition("sw-paid", 200)
	old["origin"], old["originalLicense"], old["originalEdition"] = "remix", "MIT", 50
	old["changes"], old["source"], old["author"] = "Changed", "/community?item=sw-base", "Author"
	paid["price"], paid["included"], paid["certified"] = 300, false, true
	paid["ai"], paid["license"] = false, "reference"
	public := maps.Clone(paid)
	paid["owner"], paid["code"], paid["account"], paid["preview"] = "SECRET", "SECRET", "SECRET", "SECRET"
	paid["status"], paid["version"] = "published", 5
	draft, site, blocked, disabled := edition("sw-draft", 300), edition("sw-site", 400), edition("sw-blocked", 500), edition("sw-disabled", 600)
	draft["status"], site["kind"], blocked["hidden"], disabled["disabled"] = "pending", "site", true, true
	input := state(7, paid, old, draft, site, blocked, disabled, edition("sw-hidden", 700), edition("sw-unpublished", 0))
	input["hidden"], input["picks"] = []string{"b00", "b49", "sw-hidden"}, []string{"sw-old", "b04", "sw-old"}
	input["rank"], input["refreshIn"] = []string{"b06", "sw-paid"}, 12
	input["libraryEnabled"], input["library"] = true, []any{map[string]string{"id": "SECRET"}}
	raw := marshal(t, input)
	s := server(t, func(context.Context) ([]byte, error) { return raw, nil })

	result := get(s, "")
	p := result.page(t)
	sources := map[string]int{"all": 50, "glass": 27, "community": 21, "creator": 2, "21st": 0}
	if p.Revision != 7 || p.Page != 1 || p.Total != 50 || len(p.Items) != 24 || p.Quiet || p.Previews != 0 ||
		!maps.Equal(p.Sources, sources) || !maps.Equal(p.Counts, map[string]int{"buttons": 26, "forms": 24}) ||
		p.RefreshIn == nil || *p.RefreshIn != 12 || p.Items[0].ID != "sw-old" || p.Items[1].ID != "b04" ||
		bytes.Contains(result.body, []byte("SECRET")) || !bytes.Contains(result.body, []byte("<&>")) {
		t.Fatalf("invalid featured page: %s", result.body)
	}
	var creators struct {
		Items []struct{ Work map[string]any }
	}
	if err := json.Unmarshal(get(s, "group=creator").body, &creators); err != nil || len(creators.Items) != 2 ||
		!bytes.Equal(marshal(t, creators.Items[0].Work), marshal(t, old)) ||
		!bytes.Equal(marshal(t, creators.Items[1].Work), marshal(t, public)) {
		t.Fatalf("wrong public fields: %v %+v", err, creators)
	}
	for _, tc := range []struct {
		query              string
		page, total, count int
		quiet              bool
		first              []string
	}{
		{"page=0x2", 2, 50, 24, false, nil},
		{"page=2e0&page=0", 2, 50, 24, false, nil},
		{"page=9007199254740991", 3, 50, 2, false, nil},
		{"group=glass&category=forms&sort=popular", 1, 14, 14, true, []string{"b01"}},
		{"group=creator&sort=latest", 1, 2, 2, false, []string{"sw-paid", "sw-old"}},
		{"sort=latest", 1, 50, 24, false, []string{"sw-paid", "sw-old", "b48", "b47"}},
		{"sort=popular", 1, 50, 24, false, []string{"b06", "sw-paid"}},
		{"group=21st&preview=1&page=7", 1, 0, 0, false, nil},
		{"group=community&locale=ko&ignored=%zz", 1, 21, 21, false, nil},
	} {
		t.Run(tc.query, func(t *testing.T) {
			p := get(s, tc.query).page(t)
			if p.Page != tc.page || p.Total != tc.total || len(p.Items) != tc.count || p.Quiet != tc.quiet ||
				!maps.Equal(p.Sources, sources) || p.Previews != 0 || (p.RefreshIn == nil) != strings.Contains(tc.query, "sort=") {
				t.Fatalf("unexpected result %+v", p)
			}
			for i, id := range tc.first {
				if p.Items[i].ID != id {
					t.Fatalf("item %d: got %s, want %s", i, p.Items[i].ID, id)
				}
			}
			if strings.HasPrefix(tc.query, "group=21st") && len(p.Counts) != 0 {
				t.Fatalf("unexpected counts: %v", p.Counts)
			}
			if strings.HasPrefix(tc.query, "group=glass") && !maps.Equal(p.Counts, map[string]int{"buttons": 13, "forms": 14}) {
				t.Fatalf("unexpected counts: %v", p.Counts)
			}
		})
	}
}

func TestRequestGuards(t *testing.T) {
	var calls atomic.Int32
	raw := marshal(t, state(0))
	s := server(t, func(context.Context) ([]byte, error) { calls.Add(1); return raw, nil })
	for _, tc := range []struct {
		method, path, host string
		header             http.Header
		status             int
		message            string
	}{
		{"GET", "/api/gallery", "example.invalid", nil, 403, "请使用本站地址访问"},
		{"GET", "/api/gallery", "localhost:1", nil, 403, "请使用本站地址访问"},
		{"GET", "/api/%67allery", "", nil, 404, "未找到页面"},
		{"POST", "/api/gallery", "", nil, 405, "不支持此请求方式"},
		{"HEAD", "/api/gallery", "", nil, 405, ""},
		{"GET", "/api/gallery", "", http.Header{"Origin": {"https://example.invalid"}}, 403, "请从本站访问工作台"},
		{"GET", "/api/gallery", "", http.Header{"Origin": {s.URL, s.URL}}, 403, "请从本站访问工作台"},
		{"GET", "/api/gallery", "", http.Header{"Sec-Fetch-Site": {"same-site"}}, 403, "请从本站访问工作台"},
		{"GET", "/api/gallery", "", http.Header{"Sec-Fetch-Site": {"same-origin", "cross-site"}}, 403, "请从本站访问工作台"},
	} {
		got := request(s, tc.method, tc.path, tc.host, tc.header)
		got.check(t, tc.status)
		want := ""
		if tc.message != "" {
			want = `{"error":"` + tc.message + `"}`
		}
		if string(got.body) != want {
			t.Fatalf("%s %s: %s", tc.method, tc.path, got.body)
		}
	}
	for _, query := range []string{"page=-2", "page=1.3", "page=9007199254740992", "page=1;2", "page=%", "category=constructor", "group=unknown", "sort=new"} {
		got := get(s, query)
		got.check(t, 400)
		if string(got.body) != `{"error":"请选择有效的栏目、页码和排序方式。"}` {
			t.Fatalf("%s: %s", query, got.body)
		}
	}
	if calls.Load() != 0 {
		t.Fatal("invalid requests consulted publisher")
	}
	request(s, "GET", "/api/gallery", "", http.Header{"Origin": {s.URL}, "Sec-Fetch-Site": {"same-origin"}}).check(t, 200)
	if calls.Load() != 2 {
		t.Fatal("missing publisher read or delivery recheck")
	}
}
