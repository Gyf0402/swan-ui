package pilot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/catalog"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/compiler"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/platform"
	"github.com/jackc/pgx/v5/pgxpool"
)

func serverFor(t *testing.T, app App, probe platform.Probe, logs io.Writer) *httptest.Server {
	t.Helper()
	gin.SetMode(gin.ReleaseMode)
	cfg, err := platform.Load(func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	s, err := platform.NewWithRoutes(cfg, probe, slog.New(slog.NewJSONHandler(logs, nil)), app.Routes)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(s.Handler())
	t.Cleanup(ts.Close)
	return ts
}

// The marker is a fixed test event. The compiler never receives database
// coordinates or an instruction to withdraw content.
type revokingBuilder struct {
	client             *compiler.Client
	store              *catalog.Store
	calls              atomic.Int32
	trigger, confirmed atomic.Bool
}

func (b *revokingBuilder) Compile(ctx context.Context, rev int64, source string) (compiler.Artifact, error) {
	b.calls.Add(1)
	result, err := b.client.Compile(ctx, rev, source)
	if err != nil || !b.trigger.Swap(false) {
		return result, err
	}
	if !strings.Contains(result.Code, "Swan sample") {
		return compiler.Artifact{}, errors.New("missing artifact")
	}
	fmt.Println("SWAN_FIXTURE_REVOKE")
	wait, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	tick := time.NewTicker(15 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-wait.Done():
			return compiler.Artifact{}, wait.Err()
		case <-tick.C:
			ok, err := b.store.CanDeliver(wait, "alpha", rev)
			if err != nil {
				return compiler.Artifact{}, err
			}
			if !ok {
				b.confirmed.Store(true)
				return result, nil
			}
		}
	}
}

func fixturePool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("SWAN_PILOT_DSN")
	addr, err := url.Parse(raw)
	if err != nil || addr.Scheme != "postgres" || addr.Hostname() != "127.0.0.1" || addr.Port() == "" || addr.Path != "/postgres" || addr.RawQuery != "sslmode=disable" || addr.Fragment != "" || addr.User == nil ||
		!regexp.MustCompile("^reader_[0-9a-f]{16}$").MatchString(addr.User.Username()) {
		t.Fatal("invalid fixture address")
	}
	cfg, err := pgxpool.ParseConfig(raw)
	if err != nil || cfg.ConnConfig.Host != "127.0.0.1" || cfg.ConnConfig.Database != "postgres" || cfg.ConnConfig.User != addr.User.Username() {
		t.Fatal("invalid fixture configuration")
	}
	cfg.MaxConns = 4
	cfg.ConnConfig.ConnectTimeout = 2 * time.Second
	ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal("fixture pool unavailable")
	}
	t.Cleanup(pool.Close)
	if pool.Ping(ctx) != nil {
		t.Fatal("fixture connection failed")
	}
	return pool
}

func send(t *testing.T, ts *httptest.Server, method, path string, want int) []byte {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, ts.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	if method == "POST" {
		req.Header.Set("X-Swan-Pilot", "preview-v1")
	}
	res, err := ts.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil || res.StatusCode != want || res.Header.Get("Cache-Control") != "no-store" || res.Header.Get("X-Content-Type-Options") != "nosniff" || !json.Valid(body) {
		t.Fatalf("route %s wanted %d got %d or bad envelope", path, want, res.StatusCode)
	}
	if want >= 400 && string(body) != `{"ok":false}` {
		t.Fatal("unexpected diagnostic body")
	}
	return body
}

func TestPilotStack(t *testing.T) {
	if os.Getenv("SWAN_PILOT_FIXTURE") != "1" {
		t.Skip("run node backend/tools/fixture/run.mjs for the disposable stack")
	}
	if os.Getenv("SWAN_PILOT_REVOKE") != "1" {
		t.Fatal("missing withdrawal hook")
	}
	pool := fixturePool(t)
	path, err := filepath.Abs("../../../../services/compiler/main.mjs")
	if err != nil {
		t.Fatal(err)
	}
	client, err := compiler.New(t.Context(), path)
	if err != nil {
		t.Fatal("compiler failed to start")
	}
	t.Cleanup(func() {
		if client.Close() != nil {
			t.Error("compiler cleanup")
		}
	})
	store := catalog.New(pool)
	worker := &revokingBuilder{client: client, store: store}
	var logs bytes.Buffer
	app := App{Catalog: store, Compiler: worker, Roadmap: []byte(`[{"name":"试点","status":"active","internal":"unlisted"}]`)}
	ts := serverFor(t, app, pool.Ping, &logs)
	get := func(path string, code int) string { return string(send(t, ts, "GET", path, code)) }
	post := func(id string, code int) []byte { return send(t, ts, "POST", "/pilot/preview/"+id, code) }
	for _, path := range []string{"/livez", "/readyz"} {
		get(path, 200)
	}
	if get("/api/roadmap", 200) != `[{"name":"试点","status":"active"}]` {
		t.Fatal("bad projection")
	}
	const single = `{"items":[{"id":"alpha","title":"Alpha","revision":1}]}`
	const empty = `{"items":[]}`
	if get("/pilot/catalog?limit=1&offset=0", 200) != single || get("/pilot/catalog?offset=1", 200) != empty {
		t.Fatal("catalog projection")
	}
	get("/pilot/catalog?limit=101", 400)
	for _, id := range []string{"beta", "gamma", "absent"} {
		post(id, 404)
	}
	if worker.calls.Load() != 0 {
		t.Fatal("compiled an unavailable resource")
	}
	preview := func() {
		var doc struct {
			Revision int64
			Artifact compiler.Artifact
		}
		if json.Unmarshal(post("alpha", 200), &doc) != nil || doc.Revision != 1 || !strings.Contains(doc.Artifact.Code, "Swan sample") {
			t.Fatal("compiled artifact unavailable")
		}
	}
	start := time.Now()
	preview()
	t.Logf("first preview round trip %s", time.Since(start))
	measure := func(label string, n int, fn func()) {
		timings := make([]time.Duration, n)
		for i := range timings {
			start := time.Now()
			fn()
			timings[i] = time.Since(start)
		}
		slices.Sort(timings)
		t.Logf("%s n=%d p50=%s p95=%s", label, n, timings[(n-1)/2], timings[(n*95+99)/100-1])
	}
	measure("catalog", 80, func() {
		if get("/pilot/catalog", 200) != single {
			t.Fatal("unexpected catalog")
		}
	})
	measure("preview", 20, preview)
	worker.trigger.Store(true)
	post("alpha", 404)
	if !worker.confirmed.Load() || get("/pilot/catalog", 200) != empty {
		t.Fatal("withdrawal was not observed")
	}
	before := worker.calls.Load()
	post("alpha", 404)
	if worker.calls.Load() != before {
		t.Fatal("compiled after withdrawal")
	}
	ts.Close()
	for _, s := range []string{"alpha", "beta", "Swan sample", "unlisted", "preview-v1", "postgres://", "reader_", "offset="} {
		if strings.Contains(logs.String(), s) {
			t.Fatal("unexpected log material")
		}
	}
	if !strings.Contains(logs.String(), "/pilot/preview/:id") {
		t.Fatal("expected template route log")
	}
}
