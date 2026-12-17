package sitebridge

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func newSite(t *testing.T, reads map[string]http.Handler, node http.HandlerFunc) *httptest.Server {
	t.Helper()
	upstream := httptest.NewServer(node)
	t.Cleanup(upstream.Close)
	h, err := New(upstream.Listener.Addr().(*net.TCPAddr).Port, reads)
	if err != nil {
		t.Fatal(err)
	}
	site := httptest.NewServer(h)
	t.Cleanup(site.Close)
	site.Client().Timeout = 5 * time.Second
	site.Client().Transport.(*http.Transport).DisableCompression = true
	site.Client().CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return site
}

func send(t *testing.T, site *httptest.Server, req *http.Request, code int, handler string) (http.Header, string) {
	t.Helper()
	res, err := site.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != code || strings.Join(res.Header.Values(handlerHeader), ",") != handler {
		t.Fatalf("got %d, handler %q", res.StatusCode, res.Header.Values(handlerHeader))
	}
	return res.Header, string(body)
}

func TestConfigAndListener(t *testing.T) {
	for _, port := range []int{-1, 0, 65536} {
		if _, err := New(port, nil); err == nil {
			t.Errorf("accepted port %d", port)
		}
	}
	for _, key := range []string{"", "//host", "/read?key", "/path#fragment", "read"} {
		if _, err := New(8000, map[string]http.Handler{key: http.NotFoundHandler()}); err == nil {
			t.Errorf("accepted key %q", key)
		}
	}
	handler, err := New(8000, map[string]http.Handler{"/read": http.NotFoundHandler()})
	if err != nil {
		t.Fatal(err)
	}
	for _, addr := range []*net.TCPAddr{
		nil, {IP: net.IPv4zero, Port: 8001}, {IP: net.IPv4(127, 0, 0, 1), Port: 8000},
	} {
		r := httptest.NewRequest("GET", "/read", nil)
		r.Host = "localhost:8001"
		if addr != nil {
			r = r.WithContext(context.WithValue(r.Context(), http.LocalAddrContextKey, addr))
			r.Host = "localhost:" + strconv.Itoa(addr.Port)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatalf("accepted invalid listener %v", addr)
		}
	}
}

func TestLiteralReadsAndNodeFallback(t *testing.T) {
	echo := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Cookie")+r.Header.Get("Authorization")+r.Header.Get("Origin")+r.Header.Get("Sec-Fetch-Site") != "" {
			t.Error("unexpected credentials or browser metadata on anonymous read")
		}
		io.WriteString(w, r.RequestURI)
	})
	reads := map[string]http.Handler{"/api/read": echo}
	site := newSite(t, reads, echo)
	clear(reads)
	for _, tc := range []struct{ method, uri, handler string }{
		{"GET", "/api/read?a=1;a&a=%2b", "go"},
		{"GET", "/api/%72ead?x=1&x=2;3&z=%2b+", "node"},
		{"GET", "/api/read/", "node"},
		{"POST", "/api/read", "node"},
		{"HEAD", "/api/read", "node"},
		{"GET", "/file%2fName%23x?name=%E5%A4%A9&key=%zz", "node"},
		{"GET", "/?", "node"},
	} {
		req, _ := http.NewRequest(tc.method, site.URL+tc.uri, nil)
		if tc.handler == "go" {
			req.Header.Set("Origin", site.URL)
			req.Header.Set("Sec-Fetch-Site", "same-origin")
			req.Header.Set("Cookie", "swan_demo=session")
			req.Header.Set("Authorization", "private")
		}
		_, got := send(t, site, req, 200, tc.handler)
		if tc.method != "HEAD" && got != tc.uri {
			t.Errorf("request URI %q became %q", tc.uri, got)
		}
	}
}

func TestOriginAndPreviewAssets(t *testing.T) {
	asset := "/preview-assets/" + strings.Repeat("a", 64) + ".webp"
	var calls atomic.Int32
	check := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Cookie")+r.Header.Get("X-Swan-Account")+r.Header.Get("Origin") != "" {
			t.Error("public media carried credentials or an opaque origin")
		}
		w.WriteHeader(204)
	})
	site := newSite(t, map[string]http.Handler{"/read": check}, check)
	alias := strings.Replace(site.Listener.Addr().String(), "127.0.0.1", "localhost", 1)
	for _, tc := range []struct{ method, path, host, origin, site string }{
		{"GET", "/read", "localhost", "", ""},
		{"POST", "/mcp", "localhost:0", "", ""},
		{"GET", "/", "example.invalid:80", "", ""},
		{"GET", "/read", alias, site.URL, ""},
		{"GET", "/read", "", site.URL, "same-site"},
		{"POST", "/mcp", "", "null", "cross-site"},
		{"GET", "/read", "", site.URL + "," + site.URL, ""},
		{"POST", "/api/write", "", "", "same-origin,none"},
		{"GET", "/api/write", "", "null", "same-origin"},
		{"GET", asset, "", "https://example.invalid", "cross-site"},
		{"POST", asset, "", "null", "cross-site"},
		{"GET", "/preview-assets/not-media", "", "null", "cross-site"},
		{"GET", "//other.invalid/resource", "", "", ""},
	} {
		r, _ := http.NewRequest(tc.method, site.URL+tc.path, nil)
		if tc.host != "" {
			r.Host = tc.host
		}
		for _, value := range strings.Split(tc.origin, ",") {
			if value != "" {
				r.Header.Add("Origin", value)
			}
		}
		for _, value := range strings.Split(tc.site, ",") {
			if value != "" {
				r.Header.Add("Sec-Fetch-Site", value)
			}
		}
		_, body := send(t, site, r, 403, "")
		if body != "Forbidden\n" {
			t.Fatal("unexpected rejection details")
		}
	}
	if calls.Load() != 0 {
		t.Fatal("rejected request reached a handler")
	}
	for _, path := range []string{asset, "/preview-assets/hdri/sample_1k.hdr"} {
		r, _ := http.NewRequest("GET", site.URL+path, nil)
		r.Header.Set("Origin", "null")
		r.Header.Set("Sec-Fetch-Site", "cross-site")
		r.Header.Set("Cookie", "swan_demo=value")
		r.Header.Set("X-Swan-Account", "account")
		send(t, site, r, 204, "node")
	}
}

func TestWriteAndMCP(t *testing.T) {
	const cookie = "swan_demo=new; HttpOnly; SameSite=Strict; Path=/api; Max-Age=3600"
	var calls atomic.Int32
	site := newSite(t, nil, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		body, err := io.ReadAll(r.Body)
		if err != nil || string(body) != `{"id":1}` || r.Method != "POST" || r.Header.Get("Content-Type") != "application/json" {
			t.Error("unexpected body, method or content type")
		}
		if r.Host != r.Context().Value(http.LocalAddrContextKey).(net.Addr).String() {
			t.Error("unexpected upstream host")
		}
		for _, k := range []string{"Authorization", "Proxy-Authorization", "X-Api-Key", "X-Swan-Client-Ip", "Forwarded", "X-Forwarded-Host", "Referer", "Idempotency-Key"} {
			if r.Header.Get(k) != "" {
				t.Errorf("forwarded %q", k)
			}
		}
		if r.URL.Path == "/mcp" {
			if r.Header.Get("Origin") != "" || r.Header.Get("Cookie") != "" || r.Header.Get("Mcp-Protocol-Version") != "2026-07-28" ||
				r.Header.Get("Mcp-Method") != "tools/call" || r.Header.Get("Mcp-Name") != "swan_search" {
				t.Error("MCP headers or duplicate cookie handling")
			}
		} else if r.Header.Get("Origin") != "http://"+r.Host || r.Header.Get("Sec-Fetch-Site") != "same-origin" ||
			r.Header.Get("Cookie") != "swan_demo=demo" || r.Header.Get("X-Swan-Account") != "account" {
			t.Error("unexpected browser session")
		}
		w.Header().Add("Set-Cookie", "unrelated=value; Path=/")
		w.Header().Add("Set-Cookie", cookie)
		w.Header().Set(handlerHeader, "ignored")
		w.Header().Set(bridgeHost, "ignored")
		w.WriteHeader(201)
		io.WriteString(w, "http://"+r.Header.Get(bridgeHost)+"/mcp")
	})
	for _, path := range []string{"/api/write", "/mcp"} {
		r, _ := http.NewRequest("POST", site.URL+path, strings.NewReader(`{"id":1}`))
		r.Host = strings.Replace(r.Host, "127.0.0.1", "localhost", 1)
		r.Header.Set("Content-Type", "application/json")
		for _, k := range []string{"Authorization", "Proxy-Authorization", "X-Api-Key", "X-Swan-Client-Ip", "Forwarded", "X-Forwarded-Host", "Referer", "Idempotency-Key", bridgeHost} {
			r.Header.Set(k, "private")
		}
		name := browserCookie(r.Host)
		r.Header.Set("Cookie", "swan=unrelated; swan_demo=other-demo; "+name+"=demo; other=another")
		if path == "/mcp" {
			r.Header.Add("Cookie", name+"=ambiguous")
			r.Header.Set("Mcp-Protocol-Version", "2026-07-28")
			r.Header.Set("Mcp-Method", "tools/call")
			r.Header.Set("Mcp-Name", "swan_search")
		} else {
			r.Header.Set("Origin", "http://"+r.Host)
			r.Header.Set("Sec-Fetch-Site", "same-origin")
			r.Header.Set("X-Swan-Account", "account")
		}
		h, body := send(t, site, r, 201, "node")
		if strings.Join(h.Values("Set-Cookie"), ",") != strings.Replace(cookie, "swan_demo", name, 1) || h.Get(bridgeHost) != "" || body != "http://"+r.Host+"/mcp" {
			t.Error("unexpected response headers or public address")
		}
	}
	if calls.Load() != 2 {
		t.Error("write count mismatch")
	}
}

func TestTransparentResponses(t *testing.T) {
	var compressed bytes.Buffer
	zw := gzip.NewWriter(&compressed)
	io.WriteString(zw, "synthetic page")
	zw.Close()
	const dest = "/docs%2Fapi?lang=zh&tag=a+b"
	site := newSite(t, nil, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/relative":
			w.Header().Set("Location", dest)
			w.WriteHeader(302)
		case "/absolute":
			w.Header().Set("Location", "http://"+r.Host+dest)
			w.WriteHeader(307)
		case "/video":
			if r.Header.Get("Range") != "bytes=1-3" || r.Header.Get("If-Range") != `"v1"` {
				t.Error("lost byte range")
			}
			w.Header().Set("Content-Range", "bytes 1-3/10")
			w.Header().Set("Accept-Ranges", "bytes")
			w.WriteHeader(206)
			w.Write([]byte{1, 2, 3})
		case "/frame":
			if r.Header.Get("Sec-Fetch-Dest") != "iframe" || r.Header.Get("Accept-Encoding") != "gzip" {
				t.Error("missing iframe or compression header")
			}
			w.Header().Set("Content-Security-Policy", "sandbox allow-scripts")
			w.Header().Set("Content-Encoding", "gzip")
			w.Write(compressed.Bytes())
		case "/cached":
			if r.Header.Get("If-None-Match") != `"v1"` {
				t.Error("missing validator")
			}
			w.Header().Set("ETag", `"v1"`)
			w.WriteHeader(304)
		default:
			w.Header().Set("Retry-After", "3")
			w.WriteHeader(503)
			io.WriteString(w, "unavailable")
		}
	})
	for _, tc := range []struct {
		path                string
		code                int
		header, value, body string
	}{
		{"/relative", 302, "Location", dest, ""},
		{"/absolute", 307, "Location", site.URL + dest, ""},
		{"/video", 206, "Content-Range", "bytes 1-3/10", "\x01\x02\x03"},
		{"/frame", 200, "Content-Encoding", "gzip", compressed.String()},
		{"/cached", 304, "ETag", `"v1"`, ""},
		{"/busy", 503, "Retry-After", "3", "unavailable"},
	} {
		r, _ := http.NewRequest("GET", site.URL+tc.path, nil)
		switch tc.path {
		case "/frame":
			r.Header.Set("Accept-Encoding", "gzip")
			r.Header.Set("Sec-Fetch-Dest", "iframe")
			r.Header.Set("Sec-Fetch-Site", "same-origin")
		case "/video":
			r.Header.Set("Range", "bytes=1-3")
			r.Header.Set("If-Range", `"v1"`)
		case "/cached":
			r.Header.Set("If-None-Match", `"v1"`)
		}
		h, body := send(t, site, r, tc.code, "node")
		if body != tc.body || h.Get(tc.header) != tc.value {
			t.Errorf("response changed for %s", tc.path)
		}
		if tc.path == "/frame" && h.Get("Content-Security-Policy") != "sandbox allow-scripts" {
			t.Error("missing sandbox policy")
		}
	}
}

func TestConcurrentWrites(t *testing.T) {
	const n = 20
	var calls atomic.Int32
	site := newSite(t, nil, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		io.WriteString(w, r.Header.Get("Cookie")+":")
		io.Copy(w, r.Body)
	})
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			id := strconv.Itoa(i)
			r, _ := http.NewRequest("POST", site.URL+"/write", strings.NewReader(id))
			r.Header.Set("Cookie", browserCookie(r.Host)+"="+id)
			res, err := site.Client().Do(r)
			if err != nil {
				t.Error(err)
				return
			}
			defer res.Body.Close()
			body, err := io.ReadAll(res.Body)
			if err != nil || res.StatusCode != 200 || string(body) != "swan_demo="+id+":"+id {
				t.Error("concurrent request mismatch")
			}
		})
	}
	wg.Wait()
	if calls.Load() != n {
		t.Errorf("got %d writes, want %d", calls.Load(), n)
	}
}

func TestFailureDoesNotReplay(t *testing.T) {
	var writes atomic.Int32
	clientCtx, disconnect := context.WithCancel(t.Context())
	defer disconnect()
	cancelled := make(chan struct{}, 2)
	site := newSite(t, nil, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/ready" {
			w.WriteHeader(204)
			return
		}
		io.Copy(io.Discard, r.Body)
		writes.Add(1)
		if r.URL.Path == "/drop" {
			panic(http.ErrAbortHandler)
		}
		if r.URL.Path == "/disconnect" {
			disconnect()
		}
		select {
		case <-r.Context().Done():
			cancelled <- struct{}{}
		case <-time.After(3 * time.Second):
			t.Error("upstream request was not cancelled")
		}
	})
	// Bound this test's request more tightly than the normal site deadline.
	wrapped := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 250*time.Millisecond)
		defer cancel()
		site.Config.Handler.ServeHTTP(w, r.WithContext(ctx))
	}))
	defer wrapped.Close()
	for _, tc := range []struct {
		site *httptest.Server
		path string
		code int
	}{
		{site, "/drop", 502},
		{wrapped, "/timeout", 504},
	} {
		req, _ := http.NewRequest("POST", tc.site.URL+tc.path, strings.NewReader("one write"))
		req.Header.Set("Idempotency-Key", "synthetic")
		_, body := send(t, tc.site, req, tc.code, "node")
		if body != http.StatusText(tc.code)+"\n" {
			t.Fatal("unexpected upstream error details")
		}
		r, _ := http.NewRequest("GET", tc.site.URL+"/ready", nil)
		send(t, tc.site, r, 204, "node")
	}
	req, _ := http.NewRequestWithContext(clientCtx, "POST", site.URL+"/disconnect", strings.NewReader("one write"))
	res, err := site.Client().Do(req)
	if res != nil {
		res.Body.Close()
	}
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("unexpected disconnect result: %v", err)
	}
	for range 2 {
		select {
		case <-cancelled:
		case <-time.After(2 * time.Second):
			t.Fatal("upstream did not observe cancellation")
		}
	}
	ready, _ := http.NewRequest("GET", site.URL+"/ready", nil)
	send(t, site, ready, 204, "node")
	if writes.Load() != 3 {
		t.Fatalf("got %d writes after failures", writes.Load())
	}
}
