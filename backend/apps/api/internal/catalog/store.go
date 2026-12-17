// Package catalog reads the currently published subset of the resource catalog.
package catalog

import (
	"context"
	_ "embed"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	MaxLimit  = 100
	MaxOffset = 100_000
)

var (
	ErrNotFound    = errors.New("resource not found")
	ErrInvalidPage = errors.New("invalid catalog page")
)

// Embed one sqlc named query per file. pgx executes these statements directly.
var (
	//go:embed queries/list.sql
	listSQL string

	//go:embed queries/source.sql
	sourceSQL string

	//go:embed queries/can_deliver.sql
	canDeliverSQL string
)

// Resource contains only metadata suitable for public responses.
type Resource struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Revision int64  `json:"revision"`
}

type reader interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

type Store struct {
	db reader
}

// New uses a caller-owned pool with SELECT on swan.published_resources.
func New(pool *pgxpool.Pool) *Store {
	return &Store{db: pool}
}

func (s *Store) List(ctx context.Context, limit, offset int) ([]Resource, error) {
	if limit < 1 || limit > MaxLimit || offset < 0 || offset > MaxOffset {
		return nil, ErrInvalidPage
	}
	rows, err := s.db.Query(ctx, listSQL, limit, offset)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Resource])
}

// Source returns the entry separately to keep it out of serialized metadata.
// An absent resource and an unauthorized one are indistinguishable.
func (s *Store) Source(ctx context.Context, id string) (Resource, string, error) {
	var r Resource
	var source string
	err := s.db.QueryRow(ctx, sourceSQL, id).Scan(&r.ID, &r.Title, &r.Revision, &source)
	if errors.Is(err, pgx.ErrNoRows) {
		return Resource{}, "", ErrNotFound
	}
	if err != nil {
		return Resource{}, "", err
	}
	return r, source, nil
}

// CanDeliver rechecks permission and the exact revision in one fresh statement.
// Call it immediately before serving a compiled result, including on cache hits.
func (s *Store) CanDeliver(ctx context.Context, id string, revision int64) (bool, error) {
	var allowed bool
	if err := s.db.QueryRow(ctx, canDeliverSQL, id, revision).Scan(&allowed); err != nil {
		return false, err
	}
	return allowed, nil
}
