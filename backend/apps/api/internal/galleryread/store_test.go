package galleryread

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const empty = `{"revision":0,"hidden":[],"picks":[],"rank":[],"works":[]}`

// Exercise the pgx text codec without connecting to a database.
type stubReader struct {
	calls   int
	ctx     context.Context
	query   string
	args    []any
	payload string
	err     error
	cancel  context.CancelFunc
}

func (db *stubReader) QueryRow(ctx context.Context, query string, args ...any) pgx.Row {
	db.calls++
	db.ctx, db.query, db.args = ctx, query, args
	return db
}

func (db *stubReader) Scan(dest ...any) error {
	if db.cancel != nil {
		db.cancel()
	}
	if err := pgtype.NewMap().Scan(pgtype.TextOID, pgtype.TextFormatCode, []byte(db.payload), dest[0]); err != nil {
		return err
	}
	return db.err
}

func stampFor(payload string, revision int64, refresh string) []byte {
	return fmt.Appendf(nil, `{"generation":9007199254740991,"revision":%d,"sha256":"%x","refreshIn":%s}`,
		revision, sha256.Sum256([]byte(payload)), refresh)
}

func TestReadBindsEveryStampAndPreservesPayload(t *testing.T) {
	const revision = int64(1<<53 - 2)
	const body = `{ "works":[{"draft":true,"extra":"<测试>\u007d"}],"rank":[], "picks":[],"hidden":[],"revision":9007199254740990`
	const payload = body + "}\n"
	db := &stubReader{payload: payload}
	s := &Store{db: db}
	ctx := t.Context()
	args := []any{int64(1<<53 - 1), revision, fmt.Sprintf("%x", sha256.Sum256([]byte(payload)))}
	for i, refresh := range []string{"null", "0", "9007199254740991"} {
		got, err := s.Read(ctx, stampFor(payload, revision, refresh))
		if err != nil || !json.Valid(got) || string(got) != body+`,"refreshIn":`+refresh+"}\n" {
			t.Fatal("read changed publication bytes or used a stale countdown")
		}
		if db.calls != i+1 || db.ctx != ctx || db.query != currentSQL || !reflect.DeepEqual(db.args, args) {
			t.Fatal("expected a fresh lookup bound to the publisher's exact release")
		}
	}
}

func TestRejectInvalidStampBeforeQuery(t *testing.T) {
	db := &stubReader{payload: empty}
	s := &Store{db: db}
	valid := string(stampFor(empty, 0, "null"))
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(empty)))
	edit := func(from, to string) string { return strings.Replace(valid, from, to, 1) }
	for i, bad := range []string{
		"", "null", "[]", valid + "{}", valid + "x", valid[:len(valid)-1],
		valid + strings.Repeat(" ", maxStamp+1-len(valid)),
		edit("{", `{"other":0,`), edit("{", `{"generation":1,`),
		edit("{", `{"\u0072evision":0,`), edit("{", `{"refreshIn":null,`),
		edit(`"revision":0,`, ""), edit(`,"refreshIn":null`, ""),
		edit(`"generation"`, `"Generation"`), edit(`"sha256"`, `"sha"`),
		edit("9007199254740991", "0"), edit("9007199254740991", "9007199254740992"),
		edit("9007199254740991", `"1"`), edit("9007199254740991", "true"),
		edit(":0,", ":-1,"), edit(":0,", ":null,"), edit(":0,", ":1e0,"),
		edit(":0,", ":9007199254740992,"), edit(":0,", `:"0",`),
		edit(digest, strings.ToUpper(digest)), edit(digest, digest[:63]),
		edit(digest, digest+"0"), edit(digest, "g"+digest[1:]), edit(`"`+digest+`"`, "0"),
		edit("null", "-1"), edit("null", "9007199254740992"), edit("null", "1.1"),
		edit("null", `"10"`), edit("null", "false"), edit("null", "{}"),
	} {
		if got, err := s.Read(t.Context(), []byte(bad)); err != unavailable || got != nil || db.calls != 0 {
			t.Fatalf("invalid stamp %d was accepted or queried", i)
		}
	}
}

func TestRejectInvalidPayloadEvenWithMatchingHash(t *testing.T) {
	db := &stubReader{}
	s := &Store{db: db}
	edit := func(from, to string) string { return strings.Replace(empty, from, to, 1) }
	for i, bad := range []string{
		"", "null", "[]", empty + "{}", empty[:len(empty)-1],
		edit("0", "1"), edit("0", "null"), edit("0", `"0"`),
		edit("{", `{"revision":0,`), edit("{", `{"refreshIn":42,`),
		edit(`"picks":[],`, ""), edit("rank", "Rank"), edit("[]", "null"),
		edit(`"works":[]`, `"works":{}`), edit("[]", "[\"\xff\"]"),
	} {
		db.payload = bad
		if got, err := s.Read(t.Context(), stampFor(bad, 0, "null")); err != unavailable || got != nil {
			t.Fatalf("invalid payload %d was returned", i)
		}
	}
}

func TestReadLimitsIncludeCountdown(t *testing.T) {
	const refresh = "9007199254740991"
	padding := maxState - len(empty) - len(`,"refreshIn":`) - len(refresh)
	db := &stubReader{payload: empty + strings.Repeat(" ", padding)}
	s := &Store{db: db}
	stamp := stampFor(db.payload, 0, refresh)
	stamp = append(stamp, strings.Repeat(" ", maxStamp-len(stamp))...)
	if got, err := s.Read(t.Context(), stamp); err != nil || len(got) != maxState || !json.Valid(got) {
		t.Fatal("valid publication at the byte limit was rejected")
	}
	db.payload += " "
	if got, err := s.Read(t.Context(), stampFor(db.payload, 0, refresh)); got != nil || err != unavailable {
		t.Fatal("oversized publication returned")
	}
}

func TestReadNeverFallsBack(t *testing.T) {
	db := &stubReader{payload: empty}
	s := &Store{db: db}
	stamp := stampFor(empty, 0, "null")
	if _, err := s.Read(t.Context(), stamp); err != nil {
		t.Fatal("initial release unavailable")
	}
	reject := func(ctx context.Context, store *Store) {
		t.Helper()
		if got, err := store.Read(ctx, stamp); got != nil || err != unavailable {
			t.Fatal("read returned stale content or disclosed failure details")
		}
	}
	reject(t.Context(), New(nil))
	db.payload += " " // Valid JSON, same revision, different bytes.
	reject(t.Context(), s)
	db.payload = empty
	for _, err := range []error{pgx.ErrNoRows, context.DeadlineExceeded, errors.New("internal query detail")} {
		db.err = err
		reject(t.Context(), s)
	}
	db.err = nil
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	db.cancel = cancel
	reject(ctx, s)
	calls := db.calls
	reject(ctx, s)
	if db.calls != calls {
		t.Fatal("canceled request reached the database")
	}
}
