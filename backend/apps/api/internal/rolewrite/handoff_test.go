package rolewrite

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// This test binary accepts only the disposable, fixed-port pilot. Neither
// credentials nor input values or driver errors appear in output or argv.
func TestRoleHandoff(t *testing.T) {
	if os.Getenv("SWAN_ROLE_EXERCISE") != "1" {
		t.Skip("requires the temporary role fixture")
	}
	var input struct {
		User    string
		Secret  string
		Attempt []Request
	}
	dec := json.NewDecoder(io.LimitReader(os.Stdin, 16384))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF ||
		!regexp.MustCompile("^grant_[a-f0-9]{24}$").MatchString(input.User) ||
		!regexp.MustCompile("^[a-f0-9]{64}$").MatchString(input.Secret) ||
		len(input.Attempt) < 1 || len(input.Attempt) > 2 {
		t.Fatal("invalid role fixture input")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	opts, err := pgxpool.ParseConfig("host=127.0.0.1 port=4556 dbname=postgres sslmode=disable connect_timeout=3")
	if err != nil {
		t.Fatal("failed to configure temporary database")
	}
	opts.MaxConns = 2
	opts.ConnConfig.Password, opts.ConnConfig.User = input.Secret, input.User
	opts.ConnConfig.RuntimeParams = map[string]string{"search_path": "pg_catalog", "statement_timeout": "8000", "lock_timeout": "6000"}
	db, err := pgxpool.NewWithConfig(ctx, opts)
	if err != nil {
		t.Fatal("failed to open temporary database")
	}
	defer db.Close()
	var eligible bool
	err = db.QueryRow(ctx, `SELECT current_user=$1 AND current_database()='postgres'
    AND inet_server_addr()='127.0.0.1' AND inet_server_port()=4556
    AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls
    AND NOT has_table_privilege('main.accounts','UPDATE')
    AND NOT has_column_privilege('main.accounts','password_hash','SELECT')
    AND NOT has_table_privilege('main.sessions','INSERT,UPDATE')
    AND NOT has_table_privilege('ops.audit','UPDATE,DELETE')
    AND to_regclass('public.import_batch') IS NOT NULL
    FROM pg_roles WHERE rolname=current_user`, input.User).Scan(&eligible)
	if err != nil || !eligible {
		t.Fatal("unverified synthetic writer")
	}
	type outcome struct {
		Status string
		Result Result
	}
	results := make(chan outcome, len(input.Attempt))
	start := make(chan struct{})
	for _, r := range input.Attempt {
		go func() {
			<-start
			res, err := Change(ctx, db, r)
			var status string
			switch {
			case err == nil:
				status = "ok"
			case errors.Is(err, ErrInvalid):
				status = "invalid"
			case errors.Is(err, ErrUnauthenticated):
				status = "session"
			case errors.Is(err, ErrForbidden):
				status = "forbidden"
			case errors.Is(err, ErrNotFound):
				status = "missing"
			case errors.Is(err, ErrConflict):
				status = "conflict"
			case errors.Is(err, ErrUnavailable):
				status = "unavailable"
			default:
				status = "unknown"
			}
			results <- outcome{status, res}
		}()
	}
	close(start)
	out := make([]outcome, len(input.Attempt))
	for i := range out {
		out[i] = <-results
	}
	buf, err := json.Marshal(out)
	if err != nil {
		t.Fatal("invalid fixture outcome")
	}
	fmt.Println("ROLE_OUTCOMES", string(buf))
}
