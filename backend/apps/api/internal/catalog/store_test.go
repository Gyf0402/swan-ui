package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"

	"github.com/jackc/pgx/v5"
)

// Script pgx results without a connection. PostgreSQL enforces visibility in
// the view. These tests cover the reader's bindings, scans and error handling.
type fakeReader struct {
	calls int
	ctx   context.Context
	sql   string
	args  []any
	rows  pgx.Rows
	row   pgx.Row
	err   error
}

func (db *fakeReader) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	db.calls++
	db.ctx, db.sql, db.args = ctx, sql, args
	return db.rows, db.err
}

func (db *fakeReader) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	db.calls++
	db.ctx, db.sql, db.args = ctx, sql, args
	return db.row
}

type scanRow func(...any) error

func (f scanRow) Scan(dest ...any) error { return f(dest...) }

type listRows struct {
	pgx.Rows
	items  []Resource
	err    error
	closed bool
}

func (r *listRows) Next() bool          { return len(r.items) != 0 }
func (r *listRows) Close()              { r.closed = true }
func (r *listRows) Err() error          { return r.err }
func (r *listRows) RawValues() [][]byte { return make([][]byte, 3) }
func (r *listRows) Scan(dest ...any) error {
	item := r.items[0]
	r.items = r.items[1:]
	*dest[0].(*string), *dest[1].(*string), *dest[2].(*int64) = item.ID, item.Title, item.Revision
	return nil
}

func TestList(t *testing.T) {
	ctx := t.Context()
	rows := &listRows{items: []Resource{{"alpha", "One", 9}, {"beta", "Two", 2}}}
	db := &fakeReader{rows: rows}
	s := &Store{db: db}
	for _, page := range [][2]int{{-1, 0}, {0, 0}, {MaxLimit + 1, 0}, {1, -1}, {1, MaxOffset + 1}} {
		if _, err := s.List(ctx, page[0], page[1]); !errors.Is(err, ErrInvalidPage) || db.calls != 0 {
			t.Fatalf("invalid page reached database: %v", page)
		}
	}
	got, err := s.List(ctx, MaxLimit, MaxOffset)
	if err != nil || !rows.closed || db.ctx != ctx || db.sql != listSQL || !reflect.DeepEqual(db.args, []any{MaxLimit, MaxOffset}) {
		t.Fatalf("page query failed: %v", err)
	}
	body, err := json.Marshal(got)
	if err != nil || string(body) != `[{"id":"alpha","title":"One","revision":9},{"id":"beta","title":"Two","revision":2}]` {
		t.Fatalf("unexpected metadata: %s", body)
	}
	db.rows = &listRows{}
	if empty, err := s.List(ctx, 1, 0); err != nil || empty == nil || len(empty) != 0 {
		t.Fatal("empty page must serialize to []")
	}
}

func TestListDiscardsPartialPage(t *testing.T) {
	rows := &listRows{items: []Resource{{"alpha", "One", 9}}, err: context.Canceled}
	db := &fakeReader{rows: rows}
	s := &Store{db: db}
	if got, err := s.List(t.Context(), 2, 0); got != nil || !errors.Is(err, context.Canceled) || !rows.closed {
		t.Fatal("partial page or unclosed rows after read failure")
	}
	db.err = context.DeadlineExceeded
	if got, err := s.List(t.Context(), 2, 0); got != nil || !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal("query failure suppressed")
	}
}

func TestSource(t *testing.T) {
	ctx := t.Context()
	const entry = "export default function Demo(){return null}"
	want := Resource{"demo", "Demo", 1 << 35}
	var scanErr error
	db := &fakeReader{row: scanRow(func(dest ...any) error {
		*dest[0].(*string), *dest[1].(*string) = want.ID, want.Title
		*dest[2].(*int64), *dest[3].(*string) = want.Revision, entry
		return scanErr
	})}
	s := &Store{db: db}
	got, text, err := s.Source(ctx, want.ID)
	if err != nil || got != want || text != entry || db.ctx != ctx || db.sql != sourceSQL || !reflect.DeepEqual(db.args, []any{want.ID}) {
		t.Fatal("source query did not return the matching revision")
	}
	for _, tc := range []struct{ result, wantErr error }{
		{pgx.ErrNoRows, ErrNotFound},
		{context.Canceled, context.Canceled},
	} {
		scanErr = tc.result
		r, source, err := s.Source(ctx, want.ID)
		if !errors.Is(err, tc.wantErr) || r != (Resource{}) || source != "" {
			t.Fatal("failed source read must withhold metadata and source")
		}
	}
}

func TestCanDeliverAlwaysChecksCurrentPermission(t *testing.T) {
	ctx := t.Context()
	db := &fakeReader{}
	s := &Store{db: db}
	for i, tc := range []struct {
		revision int64
		allowed  bool
		err      error
	}{
		{6, true, nil},
		{6, false, nil}, // Revocation or superseded revision.
		{7, true, nil},
		{7, true, context.DeadlineExceeded},
	} {
		db.row = scanRow(func(dest ...any) error {
			*dest[0].(*bool) = tc.allowed
			return tc.err
		})
		ok, err := s.CanDeliver(ctx, "demo", tc.revision)
		if ok != (tc.allowed && tc.err == nil) || !errors.Is(err, tc.err) {
			t.Fatal("incorrect decision on permission check")
		}
		if db.calls != i+1 || db.ctx != ctx || db.sql != canDeliverSQL || !reflect.DeepEqual(db.args, []any{"demo", tc.revision}) {
			t.Fatal("permission check must bind both id and revision on every call")
		}
	}
}
