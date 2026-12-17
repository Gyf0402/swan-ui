package pilot

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Match the synthetic inputs and exact JSON bytes from
// tools/pilot/roadmap/compare.mjs without loading site data or a live service.
func TestRoadmapContract(t *testing.T) {
	var input, projection []string
	for i := range 14 {
		status := []string{"planned", "done", "active"}[i%3]
		name := fmt.Sprintf(" 项目 <%d> & 🦢 ", 14-i)
		input = append(input, fmt.Sprintf(`{"status":%q,"ignored":%d,"name":%q}`, status, i, name))
		projection = append(projection, fmt.Sprintf(`{"name":%q,"status":%q}`, name, status))
	}
	raw := []byte("[" + strings.Join(input, ",") + "]")
	want := "[" + strings.Join(projection, ",") + "]"
	const invalid = `{"error":"进展清单暂时不可用"}`
	const malformed = `{"error":"服务暂时不可用，请稍后重试"}`
	const absent = `{"error":"未找到页面"}`

	// The pilot accepts an in-memory snapshot. Give each case its own app,
	// including the missing (nil) and restored snapshots.
	check := func(name, method string, data []byte, status int, body string, host ...string) {
		t.Run(name, func(t *testing.T) {
			server := serverFor(t, App{Roadmap: data}, nil, io.Discard)
			client := server.Client()
			client.Timeout = 5 * time.Second
			client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
			req, err := http.NewRequestWithContext(t.Context(), method, server.URL+"/api/roadmap", nil)
			if err != nil {
				t.Fatal(err)
			}
			if len(host) > 0 {
				req.Host = host[0] // Only override the header. The destination stays on loopback.
			}
			res, err := client.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			got, err := io.ReadAll(res.Body)
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != status {
				t.Errorf("status = %d, want %d", res.StatusCode, status)
			}
			if ct := res.Header.Get("Content-Type"); ct != "application/json; charset=utf-8" {
				t.Errorf("unexpected Content-Type %q", ct)
			}
			if cc := res.Header.Get("Cache-Control"); cc != "no-store" {
				t.Errorf("unexpected Cache-Control %q", cc)
			}
			if string(got) != body {
				t.Errorf("body = %q, want %q", got, body)
			}
		})
	}

	check("projection", "GET", raw, 200, want)
	check("BOM", "GET", append([]byte("\uFEFF"), raw...), 200, want)
	check("empty-array", "GET", []byte(`[]`), 503, invalid)
	check("invalid-status", "GET", []byte(`[{"name":"A","status":"done"},{"name":"B","status":"unknown"}]`), 503, invalid)
	check("blank-name", "GET", []byte(`[{"name":"`+"\u3000\uFEFF"+`","status":"active"}]`), 503, invalid)
	check("case-sensitive", "GET", []byte(`[{"Name":"A","status":"planned"}]`), 503, invalid)
	check("numeric-name", "GET", []byte(`[{"name":1,"status":"done"}]`), 503, invalid)
	check("non-array", "GET", []byte(`{}`), 503, invalid)
	check("syntax", "GET", []byte(`[`), 500, malformed)
	check("missing", "GET", nil, 503, `{"error":"请先运行 npm run build 生成页面"}`)
	check("restored", "GET", raw, 200, want)
	for _, method := range []string{"POST", "PUT", "DELETE", "PATCH", "OPTIONS"} {
		check(method, method, raw, 404, absent)
	}
	check("HEAD", "HEAD", raw, 404, "")

	check("empty-file", "GET", []byte{}, 500, malformed)
	check("null-entry", "GET", []byte(`[null]`), 503, invalid)
	check("missing-status", "GET", []byte(`[{"name":"A"}]`), 503, invalid)
	check("invalid-host", "GET", raw, 403, `{"error":"请使用本站地址访问"}`, "example.invalid")
}
