package pilot

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ithtelab/swan-ui/backend/apps/api/internal/catalog"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/compiler"
)

type fixture struct {
	sourceErr, compileErr, checkErr error
	allow                           bool
	reads, builds, checks           atomic.Int32
	entered                         chan struct{}
	release                         chan struct{}
}

func (f *fixture) List(context.Context, int, int) ([]catalog.Resource, error) {
	return nil, f.sourceErr
}
func (f *fixture) Source(ctx context.Context, id string) (catalog.Resource, string, error) {
	f.reads.Add(1)
	if f.entered != nil {
		f.entered <- struct{}{}
		select {
		case <-f.release:
		case <-ctx.Done():
			return catalog.Resource{}, "", ctx.Err()
		}
	}
	return catalog.Resource{ID: id, Revision: 7}, "source", f.sourceErr
}
func (f *fixture) CanDeliver(_ context.Context, id string, revision int64) (bool, error) {
	if id != "alpha" || revision != 7 {
		return false, errors.New("wrong approval lookup")
	}
	f.checks.Add(1)
	return f.allow, f.checkErr
}
func (f *fixture) Compile(_ context.Context, revision int64, src string) (compiler.Artifact, error) {
	if revision != 7 || src != "source" {
		return compiler.Artifact{}, errors.New("mismatched source")
	}
	f.builds.Add(1)
	return compiler.Artifact{Code: "private artifact"}, f.compileErr
}

func TestPreviewFailsClosed(t *testing.T) {
	down := errors.New("unavailable private detail")
	cases := []struct {
		name           string
		f              *fixture
		status         int
		builds, checks int32
	}{
		{"not found", &fixture{sourceErr: catalog.ErrNotFound}, 404, 0, 0},
		{"unavailable", &fixture{sourceErr: down}, 503, 0, 0},
		{"busy", &fixture{compileErr: compiler.ErrBusy}, 429, 1, 0},
		{"bad input", &fixture{compileErr: compiler.ErrInvalid}, 422, 1, 0},
		{"timeout", &fixture{compileErr: compiler.ErrTimeout}, 503, 1, 0},
		{"offline", &fixture{compileErr: compiler.ErrUnavailable}, 503, 1, 0},
		{"authorization failed", &fixture{allow: true, checkErr: down}, 503, 1, 1},
		{"revision changed", &fixture{}, 404, 1, 1},
		{"approved", &fixture{allow: true}, 200, 1, 1},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			f := test.f
			ts := serverFor(t, App{Catalog: f, Compiler: f}, nil, io.Discard)
			body := send(t, ts, "POST", "/pilot/preview/alpha", test.status)
			if f.reads.Load() != 1 || f.builds.Load() != test.builds || f.checks.Load() != test.checks || strings.Contains(string(body), "private artifact") != (test.status == 200) {
				t.Fatal("unexpected handoff")
			}
		})
	}
}

func TestPilotInput(t *testing.T) {
	f := &fixture{}
	ts := serverFor(t, App{Catalog: f, Compiler: f}, nil, io.Discard)
	for _, q := range []string{"limit=0", "offset=-1", "limit=5&limit=6", "offset=100001", "key=1", "limit=02", "limit=%ZZ"} {
		send(t, ts, "GET", "/pilot/catalog?"+q, 400)
	}
	for _, id := range []string{"nope?source=1", "BAD", "_hidden", strings.Repeat("a", 129)} {
		send(t, ts, "POST", "/pilot/preview/"+id, 400)
	}
	for _, s := range []struct {
		field, value, body string
		status             int
	}{
		{"", "", "", 400}, {"Origin", "https://example.invalid", "", 403}, {"Sec-Fetch-Site", "same-origin", "", 403},
		{"X-Swan-Pilot", "preview-v1", "content", 400}, {"X-Swan-Pilot", "wrong", "", 400},
	} {
		req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, ts.URL+"/pilot/preview/alpha", strings.NewReader(s.body))
		if err != nil {
			t.Fatal(err)
		}
		if s.field != "" {
			req.Header.Set(s.field, s.value)
		}
		res, err := ts.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != s.status {
			t.Fatalf("%q got %d", s.field, res.StatusCode)
		}
	}
	if f.reads.Load() != 0 {
		t.Fatal("unexpected source read")
	}
}

func TestAdmissionPrecedesSourceRead(t *testing.T) {
	f := &fixture{allow: true, entered: make(chan struct{}, 4), release: make(chan struct{})}
	ts := serverFor(t, App{Catalog: f, Compiler: f}, nil, io.Discard)
	var once sync.Once
	release := func() { once.Do(func() { close(f.release) }) }
	defer release()
	ask := func() int {
		ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, "POST", ts.URL+"/pilot/preview/alpha", nil)
		if err != nil {
			return 0
		}
		req.Header.Set("X-Swan-Pilot", "preview-v1")
		res, err := ts.Client().Do(req)
		if err != nil {
			return 0
		}
		defer res.Body.Close()
		if res.StatusCode == 429 && res.Header.Get("Retry-After") != "1" {
			return 0
		}
		return res.StatusCode
	}
	results := make(chan int, 3)
	for range 3 {
		go func() { results <- ask() }()
	}
	for range 3 {
		select {
		case <-f.entered:
		case <-time.After(2 * time.Second):
			t.Fatal("request never reached source")
		}
	}
	if ask() != 429 || f.reads.Load() != 3 {
		t.Fatal("queue overflow read source")
	}
	release()
	for range 3 {
		if <-results != 200 {
			t.Fatal("admitted request failed")
		}
	}
	if ask() != 200 {
		t.Fatal("admission was not released")
	}
}
