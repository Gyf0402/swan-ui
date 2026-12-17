package rolewrite

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type database interface {
	BeginTx(context.Context, pgx.TxOptions) (pgx.Tx, error)
}

// Change uses the caller's restricted pilot pool. Only return committed
// results and fixed errors, never driver diagnostics or account data.
func Change(ctx context.Context, db *pgxpool.Pool, request Request) (Result, error) {
	if db == nil {
		return Result{}, ErrUnavailable
	}
	return change(ctx, db, request)
}

func change(ctx context.Context, db database, request Request) (Result, error) {
	r, err := request.normalize()
	if err != nil {
		return Result{}, err
	}
	if ctx.Err() != nil {
		return Result{}, ErrUnavailable
	}
	tx, err := db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return Result{}, ErrUnavailable
	}
	defer tx.Rollback(ctx)

	// This singleton serializes pilot role writers, including two first
	// grants without a staff_access row. Read the session and target in
	// fresh statements after waiting, using the server clock for expiry.
	var settings int64
	if tx.QueryRow(ctx, `SELECT revision FROM ops.settings WHERE id=1 FOR UPDATE`).Scan(&settings) != nil {
		return Result{}, ErrUnavailable
	}
	actor, ms, err := owner(ctx, tx, r.Digest)
	if err != nil {
		return Result{}, err
	}
	if actor.id == r.Target {
		return Result{}, ErrForbidden
	}
	m, err := lookup(ctx, tx, r.Target)
	if err != nil {
		return Result{}, err
	}
	detail, err := m.detail(r)
	if err != nil {
		return Result{}, err
	}
	result := Result{Revision: m.revision}
	if detail != "" {
		result, err = persist(ctx, tx, r, m, actor, detail, settings, ms)
		if err != nil {
			return Result{}, err
		}
	}

	// A fixture administrator can revoke the session while a write waits
	// on the audit table. Re-read even on a no-op, with a new clock sample.
	current, _, err := owner(ctx, tx, r.Digest)
	if err != nil {
		return Result{}, err
	}
	if current != actor {
		return Result{}, ErrForbidden
	}
	if ctx.Err() != nil || tx.Commit(ctx) != nil {
		return Result{}, ErrUnavailable
	}
	return result, nil
}

type identity struct{ id, name string }

func owner(ctx context.Context, tx pgx.Tx, digest string) (identity, int64, error) {
	var actor identity
	var allowed bool
	var ms int64
	err := tx.QueryRow(ctx, `
		SELECT a.id, a.name, coalesce(p.role='owner' AND p.disabled=0, false), stamp.ms
		FROM main.sessions s JOIN main.accounts a ON a.id=s.account
		LEFT JOIN ops.people p ON p.id=a.id
		CROSS JOIN (SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms) stamp
		WHERE s.digest=$1 AND s.expires>stamp.ms`, digest).Scan(&actor.id, &actor.name, &allowed, &ms)
	if errors.Is(err, pgx.ErrNoRows) {
		return identity{}, 0, ErrUnauthenticated
	}
	if err != nil {
		return identity{}, 0, ErrUnavailable
	}
	// Migration 001 enforces a unique owner with a partial unique index.
	if !allowed {
		return identity{}, 0, ErrForbidden
	}
	return actor, ms, nil
}

func lookup(ctx context.Context, tx pgx.Tx, id string) (member, error) {
	var m member
	err := tx.QueryRow(ctx, `
		SELECT a.name, coalesce(p.role,'user'), coalesce(p.disabled,0)<>0,
		       coalesce(s.revision,0), coalesce(s.roles::text,'[]')
		FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id
		LEFT JOIN ops.staff_access s ON s.account=a.id
		WHERE a.id=$1`, id).Scan(&m.name, &m.base, &m.disabled, &m.revision, &m.roles)
	if errors.Is(err, pgx.ErrNoRows) {
		return member{}, ErrNotFound
	}
	if err != nil {
		return member{}, ErrUnavailable
	}
	return m, nil
}

func persist(ctx context.Context, tx pgx.Tx, r Request, m member, actor identity, detail string, settings, ms int64) (Result, error) {
	if m.base == "editor" {
		tag, err := tx.Exec(ctx, `
			UPDATE ops.people SET role='user' WHERE id=$1 AND role='editor' AND disabled=0`, r.Target)
		if err != nil {
			return Result{}, ErrUnavailable
		}
		if tag.RowsAffected() != 1 {
			return Result{}, ErrConflict
		}
	}
	raw, err := json.Marshal(r.Roles)
	if err != nil {
		return Result{}, ErrInvalid
	}
	roles := string(raw)
	var row pgx.Row
	if r.Previous == 0 {
		row = tx.QueryRow(ctx, `
			INSERT INTO ops.staff_access(account, roles, revision, assigned_by, assigned_at)
			VALUES ($1,$2,1,$3,$4) ON CONFLICT (account) DO NOTHING RETURNING revision`,
			r.Target, roles, actor.id, ms)
	} else {
		row = tx.QueryRow(ctx, `
			UPDATE ops.staff_access SET roles=$2, revision=revision+1, assigned_by=$3, assigned_at=$4
			WHERE account=$1 AND revision=$5 RETURNING revision`, r.Target, roles, actor.id, ms, r.Previous)
	}
	var result Result
	err = row.Scan(&result.Revision)
	if errors.Is(err, pgx.ErrNoRows) {
		return Result{}, ErrConflict
	}
	if err != nil || result.Revision != r.Previous+1 {
		return Result{}, ErrUnavailable
	}
	sessions, err := tx.Exec(ctx, `DELETE FROM main.sessions WHERE account=$1`, r.Target)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	result.Revoked = sessions.RowsAffected()
	tag, err := tx.Exec(ctx, `UPDATE ops.settings SET revision=revision+1 WHERE id=1 AND revision=$1`, settings)
	if err != nil || tag.RowsAffected() != 1 {
		return Result{}, ErrUnavailable
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO ops.audit("actorId", actor, action, target, detail, time)
		VALUES ($1,$2,'变更团队角色',$3,$4,$5) RETURNING id`,
		actor.id, actor.name, m.name, detail, ms).Scan(&result.AuditID)
	if err != nil || result.AuditID < 1 {
		return Result{}, ErrUnavailable
	}
	// The disposable pilot exports this narrow journal for replay. Bind
	// each committed settings revision to one member revision and audit.
	tag, err = tx.Exec(ctx, `
		INSERT INTO ops.role_journal (revision, target, roles, member_revision, audit_id)
		VALUES ($1,$2,$3,$4,$5)`, settings+1, r.Target, roles, result.Revision, result.AuditID)
	if err != nil || tag.RowsAffected() != 1 {
		return Result{}, ErrUnavailable
	}
	// Refuse a partial revocation or a concurrent target suspension.
	var complete bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM main.accounts a LEFT JOIN ops.people p ON p.id=a.id
			JOIN ops.staff_access s ON s.account=a.id
			WHERE a.id=$1 AND a.name=$2 AND coalesce(p.disabled,0)=0 AND coalesce(p.role,'user')='user'
			  AND s.revision=$3 AND s.roles::text=$4
		) AND NOT EXISTS (SELECT 1 FROM main.sessions WHERE account=$1)`,
		r.Target, m.name, result.Revision, roles).Scan(&complete)
	if err != nil {
		return Result{}, ErrUnavailable
	}
	if !complete {
		return Result{}, ErrConflict
	}
	result.Changed = true
	return result, nil
}
