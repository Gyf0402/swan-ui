package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/ithtelab/swan-ui/backend/apps/api/internal/galleryread"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/pilot"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/platform"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/sitebridge"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/sitegallery"
	"github.com/jackc/pgx/v5"
)

var unavailable = errors.New("local publication unavailable")

// The demo parent provides a single-purpose, loopback-only public projection.
// No request fields, cookies, hostnames or destinations come from the browser.
func (f fixture) publication(ctx context.Context, client *http.Client, manifest bool) ([]byte, error) {
	path, limit := "/state", int64(1024)
	if manifest {
		path, limit = "/manifest", 4<<20
	}
	url := "http://127.0.0.1:" + strconv.Itoa(int(f.feed)) + path
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, unavailable
	}
	req.Header.Set("X-Swan-Demo-Key", f.key)
	response, err := client.Do(req)
	if err != nil {
		return nil, unavailable
	}
	defer response.Body.Close()
	if response.StatusCode != 200 || response.Header.Get("Content-Type") != "application/json" || response.ContentLength > limit {
		return nil, unavailable
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil || len(raw) == 0 || int64(len(raw)) > limit {
		return nil, unavailable
	}
	return raw, nil
}

func secureRead(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("Origin-Agent-Cluster", "?1")
		w.Header().Set("X-Permitted-Cross-Domain-Policies", "none")
		w.Header().Set("X-XSS-Protection", "0")
		// Compare with prototype/src/security-headers.mjs in --check-site.
		w.Header().Set("Permissions-Policy", "accelerometer=(), autoplay=(self), bluetooth=(), browsing-topics=(), "+
			"camera=(), clipboard-read=(), clipboard-write=(self), display-capture=(), fullscreen=(self), "+
			"geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), "+
			"picture-in-picture=(self), publickey-credentials-get=(self), serial=(), usb=()")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
		h.ServeHTTP(w, r)
	})
}

func checkSiteReader(parent context.Context, conn *pgx.Conn) error {
	if err := checkReader(parent, conn); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	var limited bool
	err := conn.QueryRow(ctx, `SELECT
        has_table_privilege('swan.published_gallery','SELECT')
        AND NOT has_table_privilege('swan.published_gallery','INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
        AND NOT has_any_column_privilege('swan.published_gallery','INSERT, UPDATE, REFERENCES')
        AND NOT has_table_privilege('swan.gallery_release','SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
        AND NOT has_any_column_privilege('swan.gallery_release','SELECT, INSERT, UPDATE, REFERENCES')`).Scan(&limited)
	if err != nil || !limited {
		return unavailable
	}
	return nil
}

func serveSite(ctx context.Context, f fixture, app pilot.App, cfg platform.Config, ping platform.Probe, logger *slog.Logger, store *galleryread.Store) error {
	client := &http.Client{
		Transport:     &http.Transport{DisableCompression: true, MaxConnsPerHost: 8, IdleConnTimeout: 15 * time.Second},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Timeout:       3 * time.Second,
	}
	defer client.CloseIdleConnections()
	manifest, err := f.publication(ctx, client, true)
	if err != nil {
		return err
	}
	gallery, err := sitegallery.New(manifest, func(c context.Context) ([]byte, error) {
		stamp, err := f.publication(c, client, false)
		if err != nil {
			return nil, unavailable
		}
		return store.Read(c, stamp)
	})
	if err != nil {
		return err
	}

	// The roadmap is immutable for the life of this fixture, like the manifest.
	app.Roadmap, err = os.ReadFile("../prototype/roadmap.json")
	if err != nil || len(app.Roadmap) > 1<<20 {
		return unavailable
	}
	cfg.ReadTimeout, cfg.WriteTimeout = 15*time.Second, 100*time.Second
	s, err := platform.NewWithRoutes(cfg, ping, logger, app.Routes)
	if err != nil {
		return err
	}
	internal := s.Handler()
	bridge, err := sitebridge.New(int(f.node), map[string]http.Handler{
		"/api/roadmap": secureRead(internal),
		"/api/gallery": secureRead(gallery),
		"/api/popular": secureRead(gallery),
	})
	if err != nil {
		return err
	}
	return s.RunLoopback(ctx, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Probes and the synthetic PG/compile trial stay out of the Node router
		// and keep the original guards, body limits and explicit compiler opt-in.
		p := r.URL.Path
		if p == "/livez" || p == "/readyz" || strings.HasPrefix(p, "/pilot/") {
			w.Header().Set("X-Swan-Handler", "go")
			internal.ServeHTTP(w, r)
			return
		}
		bridge.ServeHTTP(w, r)
	}))
}
