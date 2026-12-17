package sitegallery

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strconv"
	"sync/atomic"
	"testing"
	"time"
)

func TestPopularReturnsOnlyOrderedIDs(t *testing.T) {
	rank := []string{"site-tide", "b03", "scene-login", "sw-public"}
	for i := range 200 {
		rank = append(rank, fmt.Sprintf("sample-%03d", i))
	}
	for _, list := range [][]string{{}, rank} {
		p := state(11, edition("sw-public", 300))
		p["rank"] = list
		p["picks"] = []string{"b22"}
		raw := marshal(t, p)
		var calls atomic.Int32
		s := server(t, func(context.Context) ([]byte, error) {
			calls.Add(1)
			return raw, nil
		})
		for _, query := range []string{"", "?page=0&sort=bad&preview=1", "?group=unknown&group=21st"} {
			got := request(s, "GET", "/api/popular"+query, "", http.Header{
				"Accept-Encoding": {"gzip"}, "Origin": {s.URL}, "Sec-Fetch-Site": {"same-origin"},
			})
			got.check(t, 200)
			if !bytes.Equal(got.body, marshal(t, list)) || got.headers.Get("Content-Encoding") != "" ||
				got.headers.Get("Vary") != "" || got.headers.Get("Content-Length") != strconv.Itoa(len(got.body)) {
				t.Fatal("incorrect rank projection or compression")
			}
		}
		if calls.Load() != 6 {
			t.Fatal("each delivery needs a fresh confirmation")
		}
	}
}

func TestPopularGuardsBeforeReading(t *testing.T) {
	var calls atomic.Int32
	s := server(t, func(context.Context) ([]byte, error) {
		calls.Add(1)
		return nil, unavailable
	})
	for _, tc := range []struct {
		method, path, host string
		headers            http.Header
		status             int
	}{
		{"GET", "/api/popular", "other.invalid", nil, 403},
		{"GET", "/api/popular", "", http.Header{"Sec-Fetch-Site": {"cross-site"}}, 403},
		{"GET", "/api/popular", "", http.Header{"Origin": {s.URL, s.URL}}, 403},
		{"GET", "/api/popular", "", http.Header{"Origin": {"null"}}, 403},
		{"GET", "/api/%70opular", "", nil, 404},
		{"POST", "/api/popular", "", nil, 405},
		{"HEAD", "/api/popular", "", nil, 405},
	} {
		got := request(s, tc.method, tc.path, tc.host, tc.headers)
		got.check(t, tc.status)
		if tc.method == "HEAD" && len(got.body) != 0 {
			t.Fatal("HEAD returned a body")
		}
	}
	if calls.Load() != 0 {
		t.Fatal("rejected request reached publication")
	}
}

func TestPopularRejectsAmbiguousEditions(t *testing.T) {
	for _, list := range []any{nil, []string{"b00", "b00"}, []string{"b00", "b01"}, []string{""},
		[]string{"name with space"}, []any{map[string]string{"id": "b00"}}} {
		p := state(9)
		p["rank"], p["hidden"] = list, []string{"b01"}
		raw := marshal(t, p)
		s := server(t, func(context.Context) ([]byte, error) { return raw, nil })
		got := request(s, "GET", "/api/popular", "", nil)
		got.check(t, 503)
		if string(got.body) != `{"error":"目录暂时不可用"}` {
			t.Fatal("returned publication details")
		}
	}
}

// A new gallery reader can observe a rank-only change while a popular read
// is parked on the final publication check. The latter cannot return old IDs.
func TestPopularAndGalleryShareVersionBarrier(t *testing.T) {
	old := state(8)
	old["rank"] = []string{"b02", "b01"}
	updated := state(8)
	updated["rank"] = []string{"b01", "b02"}
	oldBytes, newBytes := marshal(t, old), marshal(t, updated)
	var calls atomic.Int32
	parked, release := make(chan struct{}), make(chan struct{})
	s := server(t, func(ctx context.Context) ([]byte, error) {
		switch calls.Add(1) {
		case 1:
			return oldBytes, nil
		case 2:
			close(parked)
			select {
			case <-release:
				return oldBytes, nil
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		return newBytes, nil
	})
	done := make(chan result, 1)
	go func() { done <- request(s, "GET", "/api/popular", "", nil) }()
	select {
	case <-parked:
	case <-time.After(4 * time.Second):
		close(release)
		t.Fatal("missing delivery recheck")
	}
	fresh := get(s, "sort=popular")
	close(release)
	stale := <-done
	stale.check(t, 503)
	page := fresh.page(t)
	if len(page.Items) < 2 || page.Items[0].ID != "b01" || page.Items[1].ID != "b02" {
		t.Fatal("gallery did not follow new rank")
	}
	retry := request(s, "GET", "/api/popular", "", nil)
	retry.check(t, 200)
	if !bytes.Equal(retry.body, marshal(t, updated["rank"])) {
		t.Fatal("fresh request did not recover")
	}
}
