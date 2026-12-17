// Package galleryread verifies the demo publisher's current PostgreSQL snapshot.
package galleryread

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strconv"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxStamp = 1 << 10
	maxState = 2 << 20
)

var (
	//go:embed queries/current.sql
	currentSQL string

	digestFormat = regexp.MustCompile("^[0-9a-f]{64}$")
	unavailable  = errors.New("gallery publication unavailable")
)

type reader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

type Store struct {
	db reader
}

// New uses the caller's read-only pool for the published gallery view.
func New(pool *pgxpool.Pool) *Store {
	if pool == nil {
		return &Store{}
	}
	return &Store{db: pool}
}

// Read always looks up the exact release authorized by this callback.
// sitegallery projects the work records and rechecks publication at delivery.
func (s *Store) Read(ctx context.Context, stamp []byte) ([]byte, error) {
	if s == nil || s.db == nil || ctx.Err() != nil || len(stamp) > maxStamp {
		return nil, unavailable
	}
	fields := object(stamp, "generation", "revision", "sha256", "refreshIn")
	generation, revision := safeInteger(fields["generation"]), safeInteger(fields["revision"])
	refresh := fields["refreshIn"]
	var digest string
	if generation < 1 || revision < 0 || string(refresh) != "null" && safeInteger(refresh) < 0 ||
		json.Unmarshal(fields["sha256"], &digest) != nil || !digestFormat.MatchString(digest) {
		return nil, unavailable
	}

	var payload []byte
	row := s.db.QueryRow(ctx, currentSQL, generation, revision, digest)
	const key = `,"refreshIn":`
	if row == nil || row.Scan(&payload) != nil || ctx.Err() != nil ||
		len(payload) == 0 || len(payload)+len(key)+len(refresh) > maxState {
		return nil, unavailable
	}
	sum := sha256.Sum256(payload)
	if hex.EncodeToString(sum[:]) != digest {
		return nil, unavailable
	}
	state := object(payload, "revision", "hidden", "picks", "rank", "works")
	if safeInteger(state["revision"]) != revision {
		return nil, unavailable
	}
	for _, name := range []string{"hidden", "picks", "rank", "works"} {
		if !bytes.HasPrefix(state[name], []byte("[")) {
			return nil, unavailable
		}
	}

	// Only the countdown is volatile. Preserve every byte of the verified
	// object, including whitespace and the original spelling of work fields.
	end := bytes.LastIndexByte(payload, '}')
	out := slices.Insert(payload, end, []byte(key+string(refresh))...)
	if ctx.Err() != nil {
		return nil, unavailable
	}
	return out, nil
}

// Decode exact, unique top-level names. Struct decoding would silently accept
// aliases and duplicate keys. json.Valid also excludes trailing JSON values.
func object(raw []byte, names ...string) map[string]json.RawMessage {
	if !utf8.Valid(raw) || !json.Valid(raw) {
		return nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	if start, _ := dec.Token(); start != json.Delim('{') {
		return nil
	}
	fields := make(map[string]json.RawMessage, len(names))
	for dec.More() {
		key, _ := dec.Token()
		name, ok := key.(string)
		var value json.RawMessage
		if !ok || !slices.Contains(names, name) || fields[name] != nil || dec.Decode(&value) != nil {
			return nil
		}
		fields[name] = value
	}
	if len(fields) != len(names) {
		return nil
	}
	return fields
}

// Return -1 for anything outside Node's nonnegative safe integer range.
func safeInteger(raw json.RawMessage) int64 {
	n, err := strconv.ParseUint(string(raw), 10, 53)
	if err != nil {
		return -1
	}
	return int64(n)
}
