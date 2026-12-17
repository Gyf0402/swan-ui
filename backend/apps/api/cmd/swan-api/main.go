package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/gin-gonic/gin"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/platform"
)

func main() {
	if !run() {
		os.Exit(1)
	}
}

func run() bool {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := platform.Load(os.Getenv)
	if err != nil {
		logger.Error("configuration rejected")
		return false
	}
	gin.SetMode(gin.ReleaseMode)
	// No business dependencies have been attached. Readiness covers this shell only.
	s, err := platform.New(cfg, func(ctx context.Context) error { return ctx.Err() }, logger)
	if err != nil {
		logger.Error("initialization failed")
		return false
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := s.Run(ctx); err != nil {
		logger.Error("listener or shutdown failed")
		return false
	}
	logger.Info("stopped")
	return true
}
