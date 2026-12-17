package platform

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestMain(m *testing.M) {
	gin.SetMode(gin.ReleaseMode)
	os.Exit(m.Run())
}

func defaults(t *testing.T) Config {
	t.Helper()
	c, err := Load(func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	return c
}
func good(context.Context) error { return nil }
func server(t *testing.T, c Config, p Probe, w io.Writer) *Server {
	t.Helper()
	s, err := New(c, p, slog.New(slog.NewJSONHandler(w, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.cancel)
	return s
}
func TestConfiguration(t *testing.T) {
	c := defaults(t)
	if c.Address != "127.0.0.1:4288" {
		t.Fatal("unexpected address")
	}
	for _, addr := range []string{":82", "0.0.0.0:8181", "localhost:99", "192.0.2.1:42", "127.0.0.1:65536", "127.0.0.1:01", "[::]:1234"} {
		_, err := Load(func(key string) string {
			if key == "SWAN_API_LISTEN" {
				return addr
			}
			return ""
		})
		if err == nil || strings.Contains(err.Error(), addr) {
			t.Fatal("unsuitable listener or diagnostic")
		}
	}
	for _, bad := range []string{"bogus", "0s", "-1s", "75s"} {
		_, err := Load(func(k string) string {
			if k == "SWAN_API_DRAIN_TIMEOUT" {
				return bad
			}
			return ""
		})
		if err == nil {
			t.Fatal("invalid timeout accepted")
		}
	}
	c.Address = "[::1]:0"
	s := server(t, c, good, io.Discard)
	h := s.http
	if h.ReadHeaderTimeout <= 0 || h.ReadTimeout <= 0 || h.WriteTimeout <= 0 || h.IdleTimeout <= 0 || h.MaxHeaderBytes <= 0 {
		t.Fatal("missing HTTP limits")
	}
	c.ProbeTimeout = c.WriteTimeout
	if _, err := New(c, good, slog.Default()); err == nil {
		t.Fatal("probe exceeds write budget")
	}
	c = defaults(t)
	c.BodyBytes = 0
	if _, err := New(c, good, slog.Default()); err == nil {
		t.Fatal("unbounded body")
	}
}

func request(s *Server, ctx context.Context, method, path, body string, chunked bool) *httptest.ResponseRecorder {
	r := httptest.NewRequestWithContext(ctx, method, path, strings.NewReader(body))
	r.Header.Set("Authorization", "synthetic-private")
	r.Header.Set("Cookie", "demo=synthetic-private")
	r.Header.Set("X-Request-ID", "synthetic-private")
	if chunked {
		r.ContentLength = -1
		r.TransferEncoding = []string{"chunked"}
	}
	w := httptest.NewRecorder()
	s.http.Handler.ServeHTTP(w, r)
	return w
}
func TestScopeAndLogBoundary(t *testing.T) {
	c := defaults(t)
	c.BodyBytes = 8
	var out bytes.Buffer
	s := server(t, c, good, &out)
	cases := []struct {
		method, path, body string
		chunked            bool
		want               int
	}{
		{"GET", "/livez", "", false, 200}, {"GET", "/readyz?query=synthetic-private", "", false, 200},
		{"HEAD", "/readyz", "", false, 200}, {"HEAD", "/livez", "", false, 200},
		{"POST", "/livez", "", false, 405}, {"GET", "/livez/", "", false, 404},
		{"GET", "/api/health", "", false, 404}, {"GET", "/admin", "", false, 404},
		{"GET", "/synthetic-private", "", false, 404}, {"GET", "/readyz", "synthetic-private", false, 413},
		{"GET", "/readyz", "synthetic-private", true, 413}, {"GET", "/readyz", "data", true, 400},
	}
	ids := map[string]bool{}
	for _, x := range cases {
		w := request(s, t.Context(), x.method, x.path, x.body, x.chunked)
		id := w.Header().Get("X-Request-ID")
		if id == "" || ids[id] || id == "synthetic-private" || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("missing or reused request metadata")
		}
		ids[id] = true
		wantBody := "{\"ok\":false}"
		if x.want == 200 {
			wantBody = "{\"ok\":true}"
		}
		if x.method == "HEAD" {
			wantBody = ""
		}
		if w.Code != x.want || w.Body.String() != wantBody {
			t.Errorf("%s %s: got %d %q", x.method, x.path, w.Code, w.Body.String())
		}
	}
	if strings.Contains(out.String(), "synthetic-private") {
		t.Fatal("sensitive data in logs")
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != len(cases) {
		t.Fatal("unexpected log count")
	}
	for _, line := range lines {
		var entry map[string]any
		if json.Unmarshal([]byte(line), &entry) != nil || len(entry) != 7 {
			t.Fatal("unexpected log fields")
		}
		for _, key := range []string{"time", "level", "msg", "request_id", "route", "status", "elapsed_ms"} {
			if entry[key] == nil {
				t.Fatal("missing field: " + key)
			}
		}
	}
}
func TestReadyFailsClosed(t *testing.T) {
	for _, p := range []Probe{nil, func(context.Context) error { return errors.New("synthetic-private") }, func(context.Context) error { panic("synthetic-private") }} {
		var log bytes.Buffer
		s := server(t, defaults(t), p, &log)
		w := request(s, t.Context(), "GET", "/readyz", "", false)
		if w.Code != 503 || w.Body.String() != "{\"ok\":false}" || strings.Contains(log.String(), "synthetic-private") {
			t.Fatal("bad probe handling")
		}
		if !strings.Contains(log.String(), "503") {
			t.Fatal("not logged")
		}
		if request(s, t.Context(), "GET", "/livez", "", false).Code != 200 {
			t.Fatal("liveness unavailable")
		}
	}
}
func waitFor(t *testing.T, ch <-chan struct{}) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(3 * time.Second):
		t.Fatal("timeout waiting for lifecycle event")
	}
}
func TestProbeDeadlineAndCancellation(t *testing.T) {
	c := defaults(t)
	c.ProbeTimeout = 60 * time.Millisecond
	reached := make(chan struct{})
	release := make(chan struct{})
	defer close(release)
	s := server(t, c, func(ctx context.Context) error { <-ctx.Done(); close(reached); <-release; return nil }, io.Discard)
	if request(s, t.Context(), "GET", "/readyz", "", false).Code != 503 {
		t.Fatal("timeout not propagated")
	}
	waitFor(t, reached)
	if request(s, t.Context(), "GET", "/readyz", "", false).Code != 503 {
		t.Fatal("unbounded probe calls")
	}
	entered := make(chan struct{})
	exited := make(chan struct{})
	result := make(chan int, 1)
	cancelCtx, cancel := context.WithCancel(t.Context())
	defer cancel()
	live := server(t, defaults(t), func(ctx context.Context) error { close(entered); <-ctx.Done(); close(exited); return ctx.Err() }, io.Discard)
	go func() { result <- request(live, cancelCtx, "GET", "/readyz", "", false).Code }()
	waitFor(t, entered)
	cancel()
	waitFor(t, exited)
	if <-result != 503 {
		t.Fatal("client cancellation ignored")
	}
}
func TestOverlappingProbes(t *testing.T) {
	c := defaults(t)
	c.ProbeTimeout = 2 * time.Second
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	s := server(t, c, func(ctx context.Context) error {
		select {
		case started <- struct{}{}:
		case <-ctx.Done():
			return ctx.Err()
		}
		select {
		case <-release:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}, io.Discard)
	results := make(chan bool, 2)
	go func() { results <- s.ready(t.Context()) }()
	waitFor(t, started)
	go func() { results <- s.ready(t.Context()) }()
	close(release)
	if !<-results || !<-results {
		t.Fatal("overlapping healthy probes should both pass")
	}
}
func TestDrain(t *testing.T) {
	for _, force := range []bool{false, true} {
		t.Run(map[bool]string{true: "cancel", false: "complete"}[force], func(t *testing.T) {
			c := defaults(t)
			c.ProbeTimeout = 3 * time.Second
			if force {
				c.DrainTimeout = 60 * time.Millisecond
			}
			active := make(chan struct{})
			release := make(chan struct{})
			ended := make(chan struct{})
			defer close(release)
			s := server(t, c, func(ctx context.Context) error {
				close(active)
				defer close(ended)
				select {
				case <-ctx.Done():
					return ctx.Err()
				case <-release:
					return nil
				}
			}, io.Discard)
			ln, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			done := make(chan error, 1)
			go func() { done <- s.serve(ctx, ln) }()
			received := make(chan int, 1)
			go func() {
				client := http.Client{Timeout: 4 * time.Second}
				r, err := client.Get("http://" + ln.Addr().String() + "/readyz")
				if err != nil {
					received <- 0
					return
				}
				defer r.Body.Close()
				_, _ = io.Copy(io.Discard, r.Body)
				received <- r.StatusCode
			}()
			waitFor(t, active)
			cancel()
			deadline := time.Now().Add(2 * time.Second)
			for !s.draining.Load() && time.Now().Before(deadline) {
				time.Sleep(time.Millisecond)
			}
			if !s.draining.Load() {
				t.Fatal("drain not started")
			}
			if !force {
				release <- struct{}{}
			}
			select {
			case err := <-done:
				if force && !errors.Is(err, context.DeadlineExceeded) || !force && err != nil {
					t.Fatalf("unexpected drain result %v", err)
				}
			case <-time.After(4 * time.Second):
				t.Fatal("shutdown exceeded deadline")
			}
			waitFor(t, ended)
			if code := <-received; !force && code != 503 {
				t.Fatalf("expected final not-ready, got %d", code)
			}
			if conn, err := net.DialTimeout("tcp", ln.Addr().String(), 150*time.Millisecond); err == nil {
				conn.Close()
				t.Fatal("listener still serving")
			}
		})
	}
}
