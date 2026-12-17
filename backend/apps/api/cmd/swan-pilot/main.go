// Command swan-pilot serves a disposable local fixture while its parent holds
// stdin open. Run it from the backend/ directory without command-line arguments.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/catalog"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/compiler"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/galleryread"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/pilot"
	"github.com/ithtelab/swan-ui/backend/apps/api/internal/platform"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxLifetime = 10 * time.Minute

type fixture struct {
	port uint16
	user string
	pass string
	node uint16
	feed uint16
	key  string
}

var (
	readerName = regexp.MustCompile(`^reader_[0-9a-f]{16}$`)
	readerPass = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

func main() {
	// Reserve five seconds for draining and cleanup before the hard cutoff.
	hardStop := time.AfterFunc(maxLifetime, func() { os.Exit(1) })
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ok := run(ctx, os.Args[1:], os.Stdin, logger)
	stop()
	if !ok {
		logger.Error("pilot failed")
		os.Exit(1)
	}
	hardStop.Stop()
}

func run(parent context.Context, args []string, stdin io.Reader, logger *slog.Logger) bool {
	if len(args) != 0 {
		return false
	}
	ctx, cancel := context.WithTimeout(parent, maxLifetime-5*time.Second)
	defer cancel()
	ready := make(chan fixture, 1)
	go watchInput(stdin, ready, cancel)
	select {
	case <-ctx.Done():
		return true
	case f, ok := <-ready:
		if !ok {
			return false
		}
		return serve(ctx, f, logger) == nil || ctx.Err() != nil
	}
}

func watchInput(stdin io.Reader, ready chan<- fixture, cancel context.CancelFunc) {
	defer close(ready)
	in := bufio.NewReaderSize(stdin, 512)
	f, ok := readFixture(in)
	if !ok {
		return
	}
	ready <- f
	// EOF, another line, or an overlong control frame ends the exercise.
	_, _ = in.ReadSlice('\n')
	cancel()
}

func readFixture(in *bufio.Reader) (fixture, bool) {
	line, err := in.ReadSlice('\n')
	if err != nil {
		return fixture{}, false
	}
	// Struct decoding accepts case aliases and duplicate keys. Require the
	// three database fields and either all three site fields or none.
	dec := json.NewDecoder(bytes.NewReader(line))
	if start, _ := dec.Token(); start != json.Delim('{') {
		return fixture{}, false
	}
	var f fixture
	for dec.More() {
		key, _ := dec.Token()
		switch key {
		case "port":
			if f.port != 0 || dec.Decode(&f.port) != nil || f.port == 0 {
				return fixture{}, false
			}
		case "user":
			if f.user != "" || dec.Decode(&f.user) != nil || !readerName.MatchString(f.user) {
				return fixture{}, false
			}
		case "pass":
			if f.pass != "" || dec.Decode(&f.pass) != nil || !readerPass.MatchString(f.pass) {
				return fixture{}, false
			}
		case "node":
			if f.node != 0 || dec.Decode(&f.node) != nil || f.node == 0 {
				return fixture{}, false
			}
		case "feed":
			if f.feed != 0 || dec.Decode(&f.feed) != nil || f.feed == 0 {
				return fixture{}, false
			}
		case "key":
			if f.key != "" || dec.Decode(&f.key) != nil || !readerPass.MatchString(f.key) {
				return fixture{}, false
			}
		default:
			return fixture{}, false
		}
	}
	if end, _ := dec.Token(); end != json.Delim('}') {
		return fixture{}, false
	}
	if _, err := dec.Token(); err != io.EOF {
		return fixture{}, false
	}
	if f.port == 0 || f.user == "" || f.pass == "" {
		return fixture{}, false
	}
	if f.node != 0 || f.feed != 0 || f.key != "" {
		if f.node == 0 || f.feed == 0 || f.key == "" || f.key == f.pass ||
			f.node == f.feed || f.node == f.port || f.feed == f.port {
			return fixture{}, false
		}
	}
	return f, true
}

func poolConfig(f fixture) (*pgxpool.Config, error) {
	for _, pair := range os.Environ() {
		key, _, _ := strings.Cut(pair, "=")
		if strings.HasPrefix(strings.ToUpper(key), "PG") {
			if err := os.Unsetenv(key); err != nil {
				return nil, err
			}
		}
	}
	// pgx checks a passfile even when credentials are provided. Suppress
	// personal file defaults and keep the login out of the connection string.
	dsn := "postgres://127.0.0.1:" + strconv.Itoa(int(f.port)) +
		"/postgres?sslmode=disable&sslrootcert=&sslcert=&sslkey=&passfile=" + url.QueryEscape(os.DevNull)
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 4
	cfg.ConnConfig.Password, cfg.ConnConfig.User = f.pass, f.user
	cfg.ConnConfig.ConnectTimeout = 2 * time.Second
	cfg.ConnConfig.RuntimeParams = map[string]string{
		"default_transaction_read_only": "on",
		"statement_timeout":             "2000",
		"lock_timeout":                  "500",
		"search_path":                   "pg_catalog",
	}
	cfg.AfterConnect = checkReader
	if f.node != 0 {
		cfg.AfterConnect = checkSiteReader
	}
	return cfg, nil
}

func checkReader(parent context.Context, conn *pgx.Conn) error {
	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	var limited bool
	err := conn.QueryRow(ctx, `SELECT current_user::text = $1 AND session_user = current_user
		AND current_database() = 'postgres' AND current_setting('transaction_read_only') = 'on'
		AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
		AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
		AND NOT has_database_privilege(current_database(), 'CREATE, TEMP')
		AND NOT has_schema_privilege('swan', 'CREATE')
		AND has_table_privilege('swan.published_resources', 'SELECT')
		AND NOT has_table_privilege('swan.published_resources', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
		AND NOT has_table_privilege('swan.resources', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
		FROM pg_roles r WHERE rolname = current_user`, conn.Config().User).Scan(&limited)
	if err != nil || !limited {
		return errors.New("reader verification failed")
	}
	return nil
}

func serve(ctx context.Context, f fixture, logger *slog.Logger) error {
	db, err := poolConfig(f)
	if err != nil {
		return err
	}
	pool, err := pgxpool.NewWithConfig(ctx, db)
	if err != nil {
		return err
	}
	defer pool.Close()
	probe, cancel := context.WithTimeout(ctx, 4*time.Second)
	err = pool.Ping(probe)
	cancel()
	if err != nil {
		return err
	}
	script, err := filepath.Abs("services/compiler/main.mjs")
	if err != nil {
		return err
	}
	client, err := compiler.New(ctx, script)
	if err != nil {
		return err
	}
	defer client.Close()
	app := pilot.App{
		Catalog: catalog.New(pool), Compiler: client,
		Roadmap: []byte(`[{"name":"试点","status":"active"}]`),
	}
	cfg, err := platform.Load(func(string) string { return "" })
	if err != nil {
		return err
	}
	cfg.Address = "127.0.0.1:0"
	cfg.DrainTimeout = 2 * time.Second
	gin.SetMode(gin.ReleaseMode)
	if f.node != 0 {
		return serveSite(ctx, f, app, cfg, pool.Ping, logger, galleryread.New(pool))
	}
	s, err := platform.NewWithRoutes(cfg, pool.Ping, logger, app.Routes)
	if err != nil {
		return err
	}
	return s.Run(ctx)
}
