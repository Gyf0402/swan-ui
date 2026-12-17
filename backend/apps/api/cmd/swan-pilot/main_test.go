package main

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"
)

func TestRequiresPipeAndNoArguments(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	for _, data := range []string{"", "\n", "synthetic-confidential\n", "{}\n"} {
		if run(t.Context(), nil, strings.NewReader(data), logger) {
			t.Fatal("accepted invalid input")
		}
	}
	in := strings.NewReader("x")
	if run(t.Context(), []string{"--port"}, in, logger) || in.Len() != 1 {
		t.Fatal("command-line arguments must be rejected before reading stdin")
	}
	if logs.Len() != 0 {
		t.Fatal("preflight exposed input or logs")
	}
}

func TestCancellationBeforeInput(t *testing.T) {
	in, out := io.Pipe()
	defer out.Close()
	defer in.Close()
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan bool, 1)
	go func() { done <- run(ctx, nil, in, slog.New(slog.DiscardHandler)) }()
	cancel()
	select {
	case ok := <-done:
		if !ok {
			t.Fatal("expected graceful shutdown")
		}
	case <-time.After(time.Second):
		t.Fatal("blocked on stdin after signal")
	}
}

func TestControlPipeShutdown(t *testing.T) {
	for _, mode := range []string{"eof", "second line"} {
		t.Run(mode, func(t *testing.T) {
			in, out := io.Pipe()
			defer in.Close()
			defer out.Close()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			ready := make(chan fixture, 1)
			go watchInput(in, ready, cancel)
			line := `{"port":12345,"user":"reader_0123456789abcdef","pass":"` + strings.Repeat("c", 64) + `"}`
			if _, err := io.WriteString(out, line+"\n"); err != nil {
				t.Fatal("control pipe failed")
			}
			if _, ok := <-ready; !ok || ctx.Err() != nil {
				t.Fatal("first line did not start a session")
			}
			if mode == "eof" {
				out.Close()
			} else if _, err := io.WriteString(out, "stop\n"); err != nil {
				t.Fatal("stop signal failed")
			}
			select {
			case <-ctx.Done():
			case <-time.After(time.Second):
				t.Fatal("parent did not end the session")
			}
		})
	}
}

func TestFixtureLine(t *testing.T) {
	user := "reader_0123456789abcdef"
	pass := strings.Repeat("a", 64)
	line := `{"pass":"` + pass + `","user":"` + user + `","port":65535}`
	parse := func(input string) (fixture, bool) {
		return readFixture(bufio.NewReaderSize(strings.NewReader(input), 512))
	}
	if got, ok := parse(line + "\r\n"); !ok || got != (fixture{port: 65535, user: user, pass: pass}) {
		t.Fatal("valid fixture rejected")
	}
	for i, input := range []string{
		line, line + "{}\n", strings.Repeat(" ", 512) + line + "\n",
		strings.Replace(line, user, strings.ToUpper(user), 1) + "\n",
		strings.Replace(line, user, user+"a", 1) + "\n",
		strings.Replace(line, pass, strings.ToUpper(pass), 1) + "\n",
		strings.Replace(line, pass, pass[1:], 1) + "\n",
		strings.Replace(line, "65535", "65536", 1) + "\n",
		strings.Replace(line, "65535", "0", 1) + "\n",
		strings.Replace(line, "65535", "-1", 1) + "\n",
		strings.Replace(line, "65535", "1.5", 1) + "\n",
		strings.Replace(line, "65535", `"5432"`, 1) + "\n",
		strings.Replace(line, "port", "Port", 1) + "\n",
		strings.Replace(line, `"port":65535`, `"user":"`+user+`"`, 1) + "\n",
		strings.Replace(line, `}`, `,"host":"127.0.0.1"}`, 1) + "\n",
	} {
		if _, ok := parse(input); ok {
			t.Fatalf("invalid fixture accepted at index %d", i)
		}
	}
}

func TestPoolConfigurationIgnoresEnvironment(t *testing.T) {
	for _, key := range []string{"PGHOST", "PGDATABASE", "PGOPTIONS", "PGSERVICE", "PGPASSFILE", "PGSSLROOTCERT"} {
		t.Setenv(key, "synthetic")
	}
	f := fixture{port: 12345, user: "reader_0123456789abcdef", pass: strings.Repeat("b", 64)}
	cfg, err := poolConfig(f)
	if err != nil {
		t.Fatal("fixed connection configuration failed")
	}
	c := cfg.ConnConfig
	if c.Host != "127.0.0.1" || c.Port != f.port || c.Database != "postgres" ||
		c.User != f.user || c.Password != f.pass || len(c.Fallbacks) != 0 || c.TLSConfig != nil ||
		c.RuntimeParams["default_transaction_read_only"] != "on" || c.RuntimeParams["options"] != "" ||
		c.ConnectTimeout != 2*time.Second || cfg.MaxConns != 4 || cfg.AfterConnect == nil {
		t.Fatal("connection scope or read-only limits changed")
	}
	if os.Getenv("PGSERVICE") != "" || strings.Contains(c.ConnString(), f.user) || strings.Contains(c.ConnString(), f.pass) {
		t.Fatal("inherited settings or retained login in connection string")
	}
}
