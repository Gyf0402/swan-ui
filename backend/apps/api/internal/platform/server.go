package platform

import (
	"context"
	"crypto/rand"
	"errors"
	"io"
	"log"
	"log/slog"
	"net"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
)

type Probe func(context.Context) error

type Server struct {
	http     *http.Server
	config   Config
	logger   *slog.Logger
	probe    Probe
	slot     chan struct{}
	draining atomic.Bool
	cancel   context.CancelFunc
}

func New(c Config, probe Probe, logger *slog.Logger) (*Server, error) {
	return NewWithRoutes(c, probe, logger, nil)
}

// NewWithRoutes keeps the internal application opt-in. The normal command
// does not register pilot routes or accept any database settings.
func NewWithRoutes(c Config, probe Probe, logger *slog.Logger, register func(gin.IRoutes)) (*Server, error) {
	if err := c.validate(); err != nil {
		return nil, err
	}
	if logger == nil {
		return nil, errors.New("logger required")
	}
	g := gin.New()
	g.RedirectTrailingSlash = false
	g.RedirectFixedPath = false
	g.HandleMethodNotAllowed = true
	if err := g.SetTrustedProxies(nil); err != nil {
		return nil, errors.New("invalid proxy policy")
	}
	s := &Server{config: c, probe: probe, logger: logger, slot: make(chan struct{}, 1)}
	g.Use(s.guard)
	g.NoRoute(func(c *gin.Context) { status(c, 404) })
	g.NoMethod(func(c *gin.Context) { status(c, 405) })
	for _, method := range []string{http.MethodGet, http.MethodHead} {
		g.Handle(method, "/livez", func(c *gin.Context) { status(c, 200) })
		g.Handle(method, "/readyz", func(c *gin.Context) {
			if s.ready(c.Request.Context()) {
				status(c, 200)
				return
			}
			status(c, 503)
		})
	}
	if register != nil {
		register(g)
	}
	base, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	s.http = &http.Server{
		Addr: c.Address, Handler: g,
		BaseContext:       func(net.Listener) context.Context { return base },
		ReadHeaderTimeout: c.HeaderTimeout, ReadTimeout: c.ReadTimeout,
		WriteTimeout: c.WriteTimeout, IdleTimeout: c.IdleTimeout, MaxHeaderBytes: 16 << 10,
		// Avoid standard panic/transport diagnostics containing arbitrary request data.
		ErrorLog: log.New(io.Discard, "", 0),
	}
	return s, nil
}

func status(c *gin.Context, code int) {
	c.Abort()
	c.Header("Content-Type", "application/json; charset=utf-8")
	if c.Request.Method == http.MethodHead {
		c.Status(code)
		return
	}
	if code == http.StatusOK {
		c.Data(code, "application/json; charset=utf-8", []byte("{\"ok\":true}"))
		return
	}
	c.Data(code, "application/json; charset=utf-8", []byte("{\"ok\":false}"))
}

func (s *Server) guard(c *gin.Context) {
	start := time.Now()
	rid := rand.Text()
	c.Header("X-Request-ID", rid)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "no-store")
	defer func() {
		if recover() != nil {
			if !c.Writer.Written() {
				status(c, 500)
			}
			c.Abort()
		}
		path := c.FullPath()
		if path == "" {
			path = "unmatched"
		}
		s.logger.Info("request", "request_id", rid, "route", path, "status", c.Writer.Status(), "elapsed_ms", time.Since(start).Milliseconds())
	}()
	r := c.Request
	if r.ContentLength > s.config.BodyBytes {
		status(c, 413)
		return
	}
	r.Body = http.MaxBytesReader(c.Writer, r.Body, s.config.BodyBytes)
	// Neither of the internal probes accepts a payload, including a chunked one.
	if (c.FullPath() == "/livez" || c.FullPath() == "/readyz") && r.ContentLength != 0 {
		n, err := io.Copy(io.Discard, r.Body)
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			status(c, 413)
			return
		}
		if err != nil || n != 0 {
			status(c, 400)
			return
		}
	}
	c.Next()
}

func (s *Server) ready(parent context.Context) bool {
	if s.draining.Load() || parent.Err() != nil || s.probe == nil {
		return false
	}
	ctx, cancel := context.WithTimeout(parent, s.config.ProbeTimeout)
	defer cancel()
	// Queue time counts against the probe deadline. An overlapping request
	// can still succeed without running a second probe in parallel.
	select {
	case s.slot <- struct{}{}:
		if ctx.Err() != nil || s.draining.Load() {
			<-s.slot
			return false
		}
	case <-ctx.Done():
		return false
	}
	result := make(chan bool, 1)
	// Bound even a broken, non-cooperative probe to one in-flight invocation.
	go func() {
		ok := false
		defer func() {
			if recover() != nil {
				ok = false
			}
			<-s.slot
			result <- ok
		}()
		ok = s.probe(ctx) == nil
	}()
	select {
	case <-ctx.Done():
		return false
	case ok := <-result:
		return ok && ctx.Err() == nil && !s.draining.Load()
	}
}

func (s *Server) Run(ctx context.Context) error {
	ln, err := net.Listen("tcp", s.config.Address)
	if err != nil {
		s.cancel()
		return errors.New("listener unavailable")
	}
	return s.serve(ctx, ln)
}

// Handler exposes the same guarded routes for isolated transport tests.
func (s *Server) Handler() http.Handler { return s.http.Handler }

// RunLoopback reuses the normal transport and shutdown lifecycle for a
// disposable local exercise. Only a dynamically bound IPv4 loopback is valid.
// Install the handler before the listener is created, never while serving.
func (s *Server) RunLoopback(ctx context.Context, handler http.Handler) error {
	if s.config.Address != "127.0.0.1:0" || handler == nil {
		return errors.New("local fixture listener required")
	}
	s.http.Handler = handler
	return s.Run(ctx)
}

func (s *Server) serve(ctx context.Context, ln net.Listener) error {
	defer s.cancel()
	defer ln.Close()
	s.logger.Info("listening", "port", ln.Addr().(*net.TCPAddr).Port)
	done := make(chan error, 1)
	go func() { done <- s.http.Serve(ln) }()
	select {
	case err := <-done:
		s.draining.Store(true)
		_ = s.http.Close()
		return err
	case <-ctx.Done():
		s.draining.Store(true)
	}
	drain, stop := context.WithTimeout(context.Background(), s.config.DrainTimeout)
	defer stop()
	err := s.http.Shutdown(drain)
	if err != nil {
		s.cancel()
		_ = s.http.Close()
	}
	if serveErr := <-done; !errors.Is(serveErr, http.ErrServerClosed) {
		return serveErr
	}
	return err
}
