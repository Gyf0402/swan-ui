// Package sitebridge serves the synthetic, loopback-only site exercise.
package sitebridge

import (
	"context"
	"errors"
	"io"
	"log"
	"maps"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	handlerHeader = "X-Swan-Handler"
	bridgeHost    = "X-Swan-Bridge-Host"
	demoCookie    = "swan_demo"
)

// Browser cookies ignore TCP ports. Keep the disposable exercise separate
// from other demos on this host, including another simultaneous rehearsal.
func browserCookie(host string) string {
	_, port, _ := net.SplitHostPort(host)
	return "swan_site_" + port
}

// New dispatches only literal GET paths in reads locally. All other requests
// go to the demo Node listener. The caller must serve on 127.0.0.1.
func New(nodePort int, reads map[string]http.Handler) (http.Handler, error) {
	if nodePort < 1 || nodePort > 65535 {
		return nil, errors.New("invalid demo port")
	}
	reads = maps.Clone(reads)
	for path, h := range reads {
		if h == nil || !strings.HasPrefix(path, "/") || strings.HasPrefix(path, "//") || strings.ContainsAny(path, "?#") {
			return nil, errors.New("invalid demo read route")
		}
	}
	proxy := nodeProxy("127.0.0.1:" + strconv.Itoa(nodePort))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, _, _ := strings.Cut(r.RequestURI, "?")
		read := reads[path]
		public := read == nil && (r.Method == http.MethodGet || r.Method == http.MethodHead) && previewAsset.MatchString(path)
		if !localRequest(r, nodePort) || !allowedOrigin(r, public) {
			fail(w, http.StatusForbidden)
			return
		}
		if read != nil && r.Method == http.MethodGet {
			// The read handlers are anonymous. Origin was verified above.
			req := r.Clone(r.Context())
			req.Header = readHeaders(r.Header)
			req.Trailer = nil
			w.Header().Set(handlerHeader, "go")
			read.ServeHTTP(w, req)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		req := r.WithContext(ctx)
		req.Header = readHeaders(r.Header)
		req.Trailer = nil
		if !public {
			copyHeaders(req.Header, r.Header, "X-Swan-Account", "Origin", "Sec-Fetch-Site")
			if cookies := r.CookiesNamed(browserCookie(r.Host)); len(cookies) == 1 {
				req.AddCookie(&http.Cookie{Name: demoCookie, Value: cookies[0].Value})
			}
		}
		proxy.ServeHTTP(w, req)
	}), nil
}

func localRequest(r *http.Request, nodePort int) bool {
	addr, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if !ok || addr == nil || addr.IP.String() != "127.0.0.1" || addr.Port < 1 || addr.Port > 65535 || addr.Port == nodePort {
		return false
	}
	port := strconv.Itoa(addr.Port)
	return (r.Host == "127.0.0.1:"+port || r.Host == "localhost:"+port) &&
		r.Method != http.MethodConnect && !r.URL.IsAbs() && r.URL.Host == "" &&
		strings.HasPrefix(r.RequestURI, "/") && !strings.HasPrefix(r.RequestURI, "//")
}

// Sandboxed preview frames have opaque origins. Only the public media names
// served by preview-assets.mjs can use this exception, without a session.
var previewAsset = regexp.MustCompile(`^/preview-assets/([a-f0-9]{64}\.[a-z0-9]+|hdri/[a-z0-9_]+\.hdr)$`)

func allowedOrigin(r *http.Request, public bool) bool {
	origin := r.Header.Values("Origin")
	site := r.Header.Values("Sec-Fetch-Site")
	if len(origin) > 1 || len(site) > 1 {
		return false
	}
	if len(origin) == 1 && origin[0] != "http://"+r.Host && !(public && origin[0] == "null") {
		return false
	}
	return len(site) == 0 || site[0] == "same-origin" || site[0] == "none" ||
		(public && site[0] == "cross-site" && (len(origin) == 0 || origin[0] == "null"))
}

// Copy only headers used by the demo. In particular, no ambient auth,
// forwarding hints, proxy settings or client-supplied bridge headers cross.
func readHeaders(src http.Header) http.Header {
	h := make(http.Header)
	copyHeaders(h, src, "Accept", "Accept-Encoding", "Accept-Language", "Content-Type", "Content-Encoding",
		"Range", "If-Range", "If-None-Match", "If-Match", "If-Modified-Since", "If-Unmodified-Since",
		"Dnt", "Sec-Gpc", "Sec-Fetch-Dest", "Sec-Fetch-Mode",
		"Mcp-Protocol-Version", "Mcp-Method", "Mcp-Name")
	return h
}

func copyHeaders(dst, src http.Header, names ...string) {
	for _, name := range names {
		for _, value := range src.Values(name) {
			dst.Add(name, value)
		}
	}
}

func nodeProxy(host string) *httputil.ReverseProxy {
	return &httputil.ReverseProxy{
		Transport: &http.Transport{
			DialContext:           (&net.Dialer{Timeout: 2 * time.Second}).DialContext,
			DisableKeepAlives:     true, // No reused connection, hence no transport replay.
			DisableCompression:    true,
			ResponseHeaderTimeout: time.Minute,
		},
		Rewrite: func(p *httputil.ProxyRequest) {
			p.Out.URL.Scheme, p.Out.URL.Host, p.Out.Host = "http", host, host
			if p.In.Header.Get("Origin") != "" {
				p.Out.Header.Set("Origin", "http://"+host)
			}
			// ReverseProxy cleans query parameters before Rewrite. Node owns
			// query parsing on this branch, including duplicates and semicolons.
			p.Out.URL.RawQuery = p.In.URL.RawQuery
			p.Out.Header.Set(bridgeHost, p.In.Host)
		},
		ModifyResponse: demoResponse,
		ErrorLog:       log.New(io.Discard, "", 0),
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			w.Header().Set(handlerHeader, "node")
			var failure net.Error
			if errors.As(err, &failure) && failure.Timeout() {
				fail(w, http.StatusGatewayTimeout)
				return
			}
			fail(w, http.StatusBadGateway)
		},
	}
}

func demoResponse(res *http.Response) error {
	res.Header.Set(handlerHeader, "node")
	res.Header.Del(bridgeHost)
	cookies := res.Cookies()
	res.Header.Del("Set-Cookie")
	for _, cookie := range cookies {
		if cookie.Name == demoCookie {
			name := browserCookie(res.Request.Header.Get(bridgeHost))
			res.Header.Add("Set-Cookie", name+strings.TrimPrefix(cookie.Raw, demoCookie))
		}
	}
	// Keep relative redirects byte-for-byte and never follow them here.
	if location := res.Header.Get("Location"); location != "" {
		req := res.Request
		loc, err := url.Parse(location)
		if err == nil && (loc.Host == req.URL.Host || loc.Host == "localhost:"+req.URL.Port()) {
			loc.Host = req.Header.Get(bridgeHost)
			res.Header.Set("Location", loc.String())
		}
	}
	return nil
}

func fail(w http.ResponseWriter, status int) {
	w.Header().Set("Cache-Control", "no-store")
	http.Error(w, http.StatusText(status), status)
}
