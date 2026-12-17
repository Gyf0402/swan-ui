package identityread

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestInterleavedIdentityReads(t *testing.T) {
	// Compare the entire body with an isolated request, including omitted fields.
	type view struct{ viewer, path, body string }
	me := view{"staff-id", "/api/me", get(t, fixed(fixture("staff-id")), "/api/me", http.StatusOK)}
	public := view{"", page, get(t, fixed(fixture("")), page, http.StatusOK)}
	if !strings.Contains(me.body, `"id":"staff-id"`) || !strings.Contains(me.body, `"role":"editor"`) ||
		!strings.Contains(me.body, `"finance.read"`) || !strings.Contains(public.body, `"nickname":"公开昵称"`) ||
		!strings.Contains(public.body, `"mine":false`) || !strings.Contains(public.body, `"following":false`) ||
		strings.Contains(public.body, "-id") || strings.Contains(public.body, "permissions") {
		t.Fatal("unexpected private or public reference projection")
	}
	// The site owner is neither the profile owner nor a follower: a switch
	// from guest to this viewer cannot be detected by comparing bodies alone.
	if get(t, fixed(fixture("owner-id")), page, http.StatusOK) != public.body {
		t.Fatal("switch case needs identical public projections")
	}

	for _, tc := range []struct {
		name        string
		first, next view
		change      string
	}{
		{"account-first/stable", me, public, ""},
		{"creator-first/stable", public, me, ""},
		{"account-first/switched", me, public, "switch"},
		{"creator-first/switched", public, me, "switch"},
		{"account-first/cancelled", me, public, "cancel"},
		{"creator-first/cancelled", public, me, "cancel"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			lifetime, stop := context.WithTimeout(t.Context(), 5*time.Second)
			firstCtx, cancelFirst := context.WithCancel(lifetime)
			var workers sync.WaitGroup
			defer func() {
				cancelFirst()
				stop()
				workers.Wait()
			}()

			atCheck, release := make(chan struct{}), make(chan struct{})
			type key struct{}
			type request struct {
				viewer string
				hold   bool
				calls  int
			}
			// One Reader serves both requests. Each call constructs fresh maps
			// at the same revision. Only this request's goroutine touches calls.
			read := Reader(func(ctx context.Context) (Snapshot, error) {
				req := ctx.Value(key{}).(*request)
				req.calls++
				viewer := req.viewer
				if req.hold && req.calls == 2 {
					close(atCheck)
					// Return a valid snapshot even after firstCtx is cancelled.
					// The reader itself must notice cancellation before delivery.
					select {
					case <-release:
					case <-lifetime.Done():
						return Snapshot{}, lifetime.Err()
					}
					if tc.change == "switch" {
						viewer = "owner-id"
					}
				}
				return fixture(viewer), nil
			})

			type response struct {
				*httptest.ResponseRecorder
				calls int
			}
			start := func(ctx context.Context, v view, hold bool) <-chan response {
				out := make(chan response, 1)
				req := &request{viewer: v.viewer, hold: hold}
				r := httptest.NewRequestWithContext(context.WithValue(ctx, key{}, req), http.MethodGet, v.path, nil)
				workers.Go(func() {
					w := httptest.NewRecorder()
					read.ServeHTTP(w, r)
					out <- response{w, req.calls}
				})
				return out
			}
			check := func(out <-chan response, v view, status int) {
				t.Helper()
				want := v.body
				if status == http.StatusServiceUnavailable {
					want = `{"error":"服务暂时不可用，请稍后重试"}`
				}
				select {
				case got := <-out:
					if got.calls != 2 || got.Code != status || got.Body.String() != want ||
						got.Header().Get("Cache-Control") != "no-store" || got.Header().Values("Set-Cookie") != nil ||
						got.Header().Get("Content-Type") != "application/json; charset=utf-8" {
						t.Fatalf("unexpected %s response (status %d, reads %d)", v.path, got.Code, got.calls)
					}
				case <-lifetime.Done():
					t.Fatalf("timed out waiting for %s", v.path)
				}
			}

			first := start(firstCtx, tc.first, true)
			select {
			case <-atCheck:
			case <-first:
				t.Fatal("first request returned without rechecking")
			case <-lifetime.Done():
				t.Fatal("first request never reached the delivery check")
			}
			check(start(lifetime, tc.next, false), tc.next, http.StatusOK)
			status := http.StatusOK
			if tc.change != "" {
				status = http.StatusServiceUnavailable
			}
			if tc.change == "cancel" {
				cancelFirst()
			}
			close(release)
			check(first, tc.first, status)

			// Neither the discarded response nor its cancellation can stick.
			for _, v := range []view{me, public} {
				check(start(lifetime, v, false), v, http.StatusOK)
			}
		})
	}
}
