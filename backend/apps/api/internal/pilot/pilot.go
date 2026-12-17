// Package pilot wires the synthetic, read-only HTTP exercise. It is not
// installed by cmd/swan-api and never accepts source files from a request.
package pilot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/catalog"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/compiler"
)

type Store interface {
	List(context.Context, int, int) ([]catalog.Resource, error)
	Source(context.Context, string) (catalog.Resource, string, error)
	CanDeliver(context.Context, string, int64) (bool, error)
}
type Builder interface {
	Compile(context.Context, int64, string) (compiler.Artifact, error)
}

type App struct {
	Catalog  Store
	Compiler Builder
	Roadmap  []byte
}

var resourceID = regexp.MustCompile("^[a-z0-9][a-z0-9_-]{0,127}$")

func (a App) Routes(g gin.IRoutes) {
	g.Any("/api/roadmap", a.roadmap)
	g.GET("/pilot/catalog", a.list)
	// Bound database lookups and source bytes before the client's own queue.
	admission := make(chan struct{}, 3)
	g.POST("/pilot/preview/:id", func(c *gin.Context) { a.preview(c, admission) })
}

func failure(c *gin.Context, status int) {
	if status == 429 || status == 503 {
		c.Header("Retry-After", "1")
	}
	c.AbortWithStatusJSON(status, gin.H{"ok": false})
}

// The pilot serves only requests originating from the exercise. It never
// uses the supplied Host header to select a backend or construct a URL.
func local(c *gin.Context) bool {
	r := c.Request
	host, port, err := net.SplitHostPort(r.Host)
	addr, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if err != nil || !ok || !addr.IP.IsLoopback() || (host != "127.0.0.1" && host != "localhost") || port != strconv.Itoa(addr.Port) ||
		len(r.Header.Values("Origin")) != 0 || len(r.Header.Values("Sec-Fetch-Site")) != 0 {
		if c.FullPath() == "/api/roadmap" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "请使用本站地址访问"})
		} else {
			failure(c, http.StatusForbidden)
		}
		return false
	}
	return true
}

func (a App) list(c *gin.Context) {
	if !local(c) {
		return
	}
	q, err := url.ParseQuery(c.Request.URL.RawQuery)
	if err != nil || c.Request.ContentLength != 0 {
		failure(c, 400)
		return
	}
	limit, offset := 24, 0
	for k, v := range q {
		if len(v) != 1 {
			failure(c, 400)
			return
		}
		x, err := strconv.Atoi(v[0])
		if err != nil || strconv.Itoa(x) != v[0] {
			failure(c, 400)
			return
		}
		switch k {
		case "limit":
			limit = x
		case "offset":
			offset = x
		default:
			failure(c, 400)
			return
		}
	}
	if limit < 1 || limit > catalog.MaxLimit || offset < 0 || offset > catalog.MaxOffset {
		failure(c, 400)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
	defer cancel()
	items, err := a.Catalog.List(ctx, limit, offset)
	if errors.Is(err, catalog.ErrInvalidPage) {
		failure(c, 400)
		return
	}
	if err != nil || ctx.Err() != nil {
		failure(c, 503)
		return
	}
	if items == nil {
		items = []catalog.Resource{}
	}
	c.JSON(200, gin.H{"items": items})
}

func (a App) preview(c *gin.Context, admission chan struct{}) {
	if !local(c) {
		return
	}
	id := c.Param("id")
	if !resourceID.MatchString(id) || c.Request.URL.RawQuery != "" || c.Request.ContentLength != 0 || len(c.Request.Header.Values("X-Swan-Pilot")) != 1 || c.GetHeader("X-Swan-Pilot") != "preview-v1" {
		failure(c, 400)
		return
	}
	select {
	case admission <- struct{}{}:
		defer func() { <-admission }()
	default:
		failure(c, 429)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 6*time.Second)
	defer cancel()
	r, source, err := a.Catalog.Source(ctx, id)
	if errors.Is(err, catalog.ErrNotFound) {
		failure(c, 404)
		return
	}
	if err != nil || ctx.Err() != nil || r.ID != id || r.Revision < 1 {
		failure(c, 503)
		return
	}
	artifact, err := a.Compiler.Compile(ctx, r.Revision, source)
	if err != nil {
		switch {
		case errors.Is(err, compiler.ErrBusy):
			failure(c, 429)
		case errors.Is(err, compiler.ErrInvalid):
			failure(c, 422)
		default:
			failure(c, 503)
		}
		return
	}
	// Prepare the bytes first so no database result is kept across a build,
	// serialization or queue delay. Never cache this response.
	data, err := json.Marshal(struct {
		Revision int64             `json:"revision"`
		Artifact compiler.Artifact `json:"artifact"`
	}{r.Revision, artifact})
	if err != nil || ctx.Err() != nil {
		failure(c, 503)
		return
	}
	allowed, err := a.Catalog.CanDeliver(ctx, r.ID, r.Revision)
	if err != nil || ctx.Err() != nil {
		failure(c, 503)
		return
	}
	if !allowed {
		failure(c, 404)
		return
	}
	c.Data(200, "application/json; charset=utf-8", data)
}

// Only the public name/status projection is returned, never incidental
// metadata, even if the input contains private operational fields.
func (a App) roadmap(c *gin.Context) {
	if !local(c) {
		return
	}
	if c.Request.Method != http.MethodGet || c.Request.URL.EscapedPath() != "/api/roadmap" {
		c.JSON(404, gin.H{"error": "未找到页面"})
		return
	}
	raw := bytes.TrimPrefix(a.Roadmap, []byte("\uFEFF"))
	if a.Roadmap == nil {
		c.JSON(503, gin.H{"error": "请先运行 npm run build 生成页面"})
		return
	}
	if !json.Valid(raw) {
		c.JSON(500, gin.H{"error": "服务暂时不可用，请稍后重试"})
		return
	}
	type row struct {
		Name   string `json:"name"`
		Status string `json:"status"`
	}
	var input []map[string]json.RawMessage
	invalid := func() { c.JSON(503, gin.H{"error": "进展清单暂时不可用"}) }
	if json.Unmarshal(raw, &input) != nil || len(input) == 0 {
		invalid()
		return
	}
	rows := make([]row, len(input))
	for j, fields := range input {
		r := &rows[j]
		if json.Unmarshal(fields["name"], &r.Name) != nil || json.Unmarshal(fields["status"], &r.Status) != nil ||
			strings.Trim(r.Name, "\t\n\v\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF") == "" ||
			(r.Status != "active" && r.Status != "done" && r.Status != "planned") {
			invalid()
			return
		}
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if enc.Encode(rows) != nil {
		failure(c, 500)
		return
	}
	c.Data(200, "application/json; charset=utf-8", bytes.TrimSuffix(buf.Bytes(), []byte("\n")))
}
