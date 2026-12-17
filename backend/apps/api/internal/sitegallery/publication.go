package sitegallery

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	maxState       = 2 << 20
	maxWork        = 64 << 10
	maxWorks       = 4096
	maxSafeInteger = 1<<53 - 1
)

// The public edition returned by studio.index(). Keep optional false/zero
// values, and never forward arbitrary JSON from a record to the browser.
type work struct {
	ID              string  `json:"id"`
	Creator         string  `json:"creator"`
	Published       int64   `json:"published"`
	Kind            string  `json:"kind"`
	Origin          string  `json:"origin"`
	Title           string  `json:"title"`
	Description     string  `json:"description"`
	Credit          string  `json:"credit"`
	Author          string  `json:"author"`
	Category        string  `json:"category"`
	Tags            string  `json:"tags"`
	Source          string  `json:"source"`
	Changes         string  `json:"changes"`
	Format          string  `json:"format"`
	License         string  `json:"license"`
	AI              bool    `json:"ai"`
	Picture         bool    `json:"picture"`
	Hidden          bool    `json:"hidden"`
	Certified       *bool   `json:"certified,omitempty"`
	Price           *int    `json:"price,omitempty"`
	Included        *bool   `json:"included,omitempty"`
	OriginalLicense *string `json:"originalLicense,omitempty"`
	OriginalEdition *int64  `json:"originalEdition,omitempty"`
}

type publication struct {
	Revision *int     `json:"revision"`
	Hidden   []string `json:"hidden"`
	Picks    []string `json:"picks"`
	Rank     []string `json:"rank"`
	Works    []work   `json:"works"`
}

// A revision covers publication changes. Editorial order, rankings and
// badges can change independently. Only the countdown may tick during a read.
type version struct {
	revision int
	digest   [sha256.Size]byte
}

type snapshot struct {
	publication
	RefreshIn *int `json:"refreshIn"`
	version   version
}

var unavailable = errors.New("gallery publication unavailable")

func (h *handler) load(ctx context.Context) (*snapshot, error) {
	raw, err := h.source(ctx)
	if err != nil || ctx.Err() != nil || len(raw) > maxState || !utf8.Valid(raw) {
		return nil, unavailable
	}
	var input struct {
		publication
		Works     []json.RawMessage `json:"works"`
		RefreshIn json.RawMessage   `json:"refreshIn"`
	}
	var refresh *int
	if json.Unmarshal(raw, &input) != nil ||
		input.Revision == nil || *input.Revision < 0 || int64(*input.Revision) > maxSafeInteger ||
		input.Hidden == nil || input.Picks == nil || input.Rank == nil ||
		input.Works == nil || len(input.Works) > maxWorks ||
		json.Unmarshal(input.RefreshIn, &refresh) != nil ||
		refresh != nil && (*refresh < 0 || int64(*refresh) > maxSafeInteger) {
		return nil, unavailable
	}
	for _, list := range [][]string{input.Hidden, input.Picks, input.Rank} {
		if slices.Contains(list, "") {
			return nil, unavailable
		}
	}
	p := input.publication
	// Discovery combines a feature and editorial picks, in first-seen order.
	seen := make(map[string]bool, len(input.Picks))
	p.Picks = slices.DeleteFunc(p.Picks, func(id string) bool {
		duplicate := seen[id]
		seen[id] = true
		return duplicate
	})
	p.Works = make([]work, 0, len(input.Works))
	for _, row := range input.Works {
		var candidate struct {
			work
			Status          string
			Draft, Disabled bool
		}
		if len(row) > maxWork || json.Unmarshal(row, &candidate) != nil {
			return nil, unavailable
		}
		w := candidate.work
		if w.Hidden || candidate.Disabled || candidate.Draft || w.Published <= 0 ||
			candidate.Status != "" && candidate.Status != "published" || w.Kind != "component" {
			continue
		}
		if !strings.HasPrefix(w.ID, "sw-") || !h.categories[w.Category] || w.Published > maxSafeInteger {
			return nil, unavailable
		}
		p.Works = append(p.Works, w)
	}
	data, err := json.Marshal(p)
	if err != nil {
		return nil, unavailable
	}
	return &snapshot{p, refresh, version{*p.Revision, sha256.Sum256(data)}}, nil
}

// read never holds a lock across a source call. A delayed read cannot undo
// a newer observation, even when the delayed call is a delivery recheck.
func (h *handler) read(ctx context.Context, expected *snapshot) (*snapshot, error) {
	h.mu.Lock()
	before := h.current
	h.mu.Unlock()
	if ctx.Err() != nil || expected != nil && before != expected.version {
		return nil, unavailable
	}

	state, err := h.load(ctx)
	h.mu.Lock()
	defer h.mu.Unlock()
	if err != nil || ctx.Err() != nil {
		if h.current == before {
			// Keep the revision floor while invalidating any read in flight.
			h.current.digest = [sha256.Size]byte{}
		}
		return nil, unavailable
	}
	next := state.version
	if next.revision < h.current.revision {
		return nil, unavailable
	}
	if next.revision == h.current.revision && h.current != before && h.current != next {
		// Conflicting concurrent reads at one revision have no reliable
		// ordering. Require a fresh read before committing either result.
		h.current.digest = [sha256.Size]byte{}
		return nil, unavailable
	}
	h.current = next
	return state, nil
}
