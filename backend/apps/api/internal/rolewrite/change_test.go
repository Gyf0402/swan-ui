package rolewrite

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Exercise transaction control without a DSN or an external test database.
// The pilot harness separately runs the statements against migration 001.
type step struct {
	sql    string
	args   []any
	values []any
	err    error
}

func (s step) Scan(dest ...any) error {
	if s.err != nil {
		return s.err
	}
	if len(dest) != len(s.values) {
		return errors.New("unexpected scan")
	}
	for i, v := range s.values {
		reflect.ValueOf(dest[i]).Elem().Set(reflect.ValueOf(v))
	}
	return nil
}

type fixture struct {
	pgx.Tx
	t         *testing.T
	steps     []step
	beginErr  error
	commitErr error
	committed bool
	aborted   bool
}

func (f *fixture) BeginTx(_ context.Context, opts pgx.TxOptions) (pgx.Tx, error) {
	if opts.IsoLevel != pgx.ReadCommitted {
		f.t.Fatal("rechecks need fresh snapshots")
	}
	return f, f.beginErr
}

func (f *fixture) QueryRow(_ context.Context, sql string, args ...any) pgx.Row {
	f.t.Helper()
	if len(f.steps) == 0 {
		f.t.Fatal("unexpected statement")
	}
	s := f.steps[0]
	f.steps = f.steps[1:]
	if !strings.Contains(sql, s.sql) || !reflect.DeepEqual(args, s.args) {
		f.t.Fatalf("unexpected statement or arguments for %s", s.sql)
	}
	return s
}

func (f *fixture) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	s := f.QueryRow(ctx, sql, args...).(step)
	if s.err != nil {
		return pgconn.CommandTag{}, s.err
	}
	return pgconn.NewCommandTag(s.values[0].(string)), nil
}

func (f *fixture) Commit(context.Context) error {
	f.committed = f.commitErr == nil
	return f.commitErr
}

func (f *fixture) Rollback(context.Context) error {
	f.aborted = !f.committed
	return nil
}

func (f *fixture) check(r Request, want Result, wantErr error) {
	f.t.Helper()
	got, err := change(f.t.Context(), f, r)
	if got != want || err != wantErr || len(f.steps) != 0 ||
		f.committed != (wantErr == nil) || f.aborted != (wantErr != nil) {
		f.t.Fatalf("result %+v, matched error %v, committed %v, rollback %v, remaining statements %d",
			got, err == wantErr, f.committed, f.aborted, len(f.steps))
	}
}

func TestRejectedBeforeTransaction(t *testing.T) {
	r := Request{testDigest, "staff", 0, []string{}}
	if got, err := Change(t.Context(), nil, r); got != (Result{}) || err != ErrUnavailable {
		t.Error("nil pool")
	}
	if got, err := change(t.Context(), nil, Request{}); got != (Result{}) || err != ErrUnauthenticated {
		t.Error("invalid credentials reached database")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if got, err := change(ctx, nil, r); got != (Result{}) || err != ErrUnavailable {
		t.Error("canceled request reached database")
	}
	f := fixture{t: t, beginErr: errors.New("private driver diagnostic")}
	if got, err := change(t.Context(), &f, r); got != (Result{}) || err != ErrUnavailable {
		t.Error("begin error leaked")
	}
}

func TestOwnerAndNoOp(t *testing.T) {
	locked := step{sql: "FROM ops.settings WHERE id=1 FOR UPDATE", values: []any{int64(7)}}
	session := step{sql: "s.expires>stamp.ms", args: []any{testDigest}, values: []any{"chief", "站长", true, int64(1234)}}
	target := step{sql: "LEFT JOIN ops.staff_access", args: []any{"staff"}, values: []any{"成员", "user", false, int64(4), `["editor","support"]`}}
	r := Request{testDigest, "staff", 4, []string{"support", "editor"}}
	expired := step{sql: session.sql, args: session.args, err: pgx.ErrNoRows}
	denied := step{sql: session.sql, args: session.args, values: []any{"other", "成员", false, int64(1234)}}
	missing := step{sql: target.sql, args: target.args, err: pgx.ErrNoRows}
	self := r
	self.Target = "chief"
	for _, tc := range []struct {
		name  string
		r     Request
		steps []step
		want  Result
		err   error
	}{
		{"missing settings", r, []step{{sql: locked.sql, err: pgx.ErrNoRows}}, Result{}, ErrUnavailable},
		{"expired", r, []step{locked, expired}, Result{}, ErrUnauthenticated},
		{"non-owner or suspended", r, []step{locked, denied}, Result{}, ErrForbidden},
		{"self", self, []step{locked, session}, Result{}, ErrForbidden},
		{"missing user", r, []step{locked, session, missing}, Result{}, ErrNotFound},
		{"no changes", r, []step{locked, session, target, session}, Result{Revision: 4}, nil},
		{"expired during read", r, []step{locked, session, target, expired}, Result{}, ErrUnauthenticated},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			f := fixture{t: t, steps: tc.steps}
			f.check(tc.r, tc.want, tc.err)
		})
	}
}

func TestChangeAndRollback(t *testing.T) {
	const ms int64 = 1700000000123
	const name = "O'Neil"
	request := Request{testDigest, "staff", 0, []string{"support", "reviewer"}}
	roles := `["reviewer","support"]`
	session := step{sql: "clock_timestamp()", args: []any{testDigest}, values: []any{"chief", "站长", true, ms}}
	steps := []step{
		{sql: "FOR UPDATE", values: []any{int64(7)}},
		session,
		{sql: "LEFT JOIN ops.staff_access", args: []any{"staff"}, values: []any{name, "editor", false, int64(0), "[]"}},
		{sql: "AND role='editor' AND disabled=0", args: []any{"staff"}, values: []any{"UPDATE 1"}},
		{sql: "ON CONFLICT (account) DO NOTHING", args: []any{"staff", roles, "chief", ms}, values: []any{int64(1)}},
		{sql: "DELETE FROM main.sessions WHERE account=$1", args: []any{"staff"}, values: []any{"DELETE 2"}},
		{sql: "UPDATE ops.settings SET revision=revision+1", args: []any{int64(7)}, values: []any{"UPDATE 1"}},
		{sql: "INSERT INTO ops.audit", args: []any{"chief", "站长", name, "旧版运营身份 → 审核员、客服；已撤销现有登录", ms}, values: []any{int64(43)}},
		{sql: "INSERT INTO ops.role_journal", args: []any{int64(8), "staff", roles, int64(1), int64(43)}, values: []any{"INSERT 0 1"}},
		{sql: "NOT EXISTS (SELECT 1 FROM main.sessions", args: []any{"staff", name, int64(1), roles}, values: []any{true}},
		session,
	}
	t.Run("legacy conversion", func(t *testing.T) {
		f := fixture{t: t, steps: steps}
		f.check(request, Result{Revision: 1, Changed: true, Revoked: 2, AuditID: 43}, nil)
	})
	t.Run("explicit revocation", func(t *testing.T) {
		f := fixture{t: t, steps: []step{
			steps[0], session,
			{sql: "LEFT JOIN ops.staff_access", args: []any{"staff"}, values: []any{name, "user", false, int64(1), roles}},
			{sql: "WHERE account=$1 AND revision=$5", args: []any{"staff", "[]", "chief", ms, int64(1)}, values: []any{int64(2)}},
			steps[5], steps[6],
			{sql: "INSERT INTO ops.audit", args: []any{"chief", "站长", name, "审核员、客服 → 无团队角色；已撤销现有登录", ms}, values: []any{int64(44)}},
			{sql: "INSERT INTO ops.role_journal", args: []any{int64(8), "staff", "[]", int64(2), int64(44)}, values: []any{"INSERT 0 1"}},
			{sql: "NOT EXISTS (SELECT 1 FROM main.sessions", args: []any{"staff", name, int64(2), "[]"}, values: []any{true}},
			session,
		}}
		f.check(Request{testDigest, "staff", 1, []string{}}, Result{Revision: 2, Changed: true, Revoked: 2, AuditID: 44}, nil)
	})
	failure := errors.New("private driver diagnostic")
	for _, tc := range []struct {
		name   string
		index  int
		err    error
		values []any
		want   error
	}{
		{"session lookup failed", 1, failure, nil, ErrUnavailable},
		{"member lookup failed", 2, failure, nil, ErrUnavailable},
		{"stale revision", 2, nil, []any{name, "editor", false, int64(1), "[]"}, ErrConflict},
		{"editor conversion failed", 3, failure, nil, ErrUnavailable},
		{"editor suspended", 3, nil, []any{"UPDATE 0"}, ErrConflict},
		{"concurrent grant", 4, pgx.ErrNoRows, nil, ErrConflict},
		{"assignment failed", 4, failure, nil, ErrUnavailable},
		{"session delete failed", 5, failure, nil, ErrUnavailable},
		{"missing settings update", 6, nil, []any{"UPDATE 0"}, ErrUnavailable},
		{"audit unavailable", 7, failure, nil, ErrUnavailable},
		{"journal unavailable", 8, failure, nil, ErrUnavailable},
		{"no journal entry", 8, nil, []any{"INSERT 0 0"}, ErrUnavailable},
		{"extra journal entries", 8, nil, []any{"INSERT 0 2"}, ErrUnavailable},
		{"target recheck failed", 9, failure, nil, ErrUnavailable},
		{"target changed or sessions remain", 9, nil, []any{false}, ErrConflict},
		{"actor revoked during audit", 10, pgx.ErrNoRows, nil, ErrUnauthenticated},
		{"actor suspended during audit", 10, nil, []any{"chief", "站长", false, ms + 1}, ErrForbidden},
		{"actor changed during audit", 10, nil, []any{"other", "站长", true, ms + 1}, ErrForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			script := append([]step{}, steps[:tc.index+1]...)
			script[tc.index].err, script[tc.index].values = tc.err, tc.values
			f := fixture{t: t, steps: script}
			f.check(request, Result{}, tc.want)
		})
	}
	t.Run("commit failure", func(t *testing.T) {
		f := fixture{t: t, steps: steps, commitErr: failure}
		f.check(request, Result{}, ErrUnavailable)
	})
}
