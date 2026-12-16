// Package gallery is an offline read-only comparison. It has no server entry
// point, database connections or access to a deployment's publication state.
package gallery

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
)

type labels map[string]string

type builtin struct {
	ID, Kind, Path, Category string
	Title, Topic             labels
	Related                  []string
}

type catalog struct {
	PageSize        int
	Categories      map[string]labels
	Entries         []builtin
	Curated, Recent []string
}

func (l labels) complete() bool {
	for _, lang := range []string{"zh", "en", "ja", "ko", "tr"} {
		if strings.TrimSpace(l[lang]) == "" {
			return false
		}
	}
	return true
}

func decode(raw []byte) (catalog, error) {
	var envelope struct {
		Version int
		SHA256  string
		Data    json.RawMessage
	}
	var data catalog
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return data, err
	}
	digest := sha256.Sum256(envelope.Data)
	if envelope.Version != 1 || hex.EncodeToString(digest[:]) != envelope.SHA256 {
		return data, errors.New("invalid catalog version or sha256")
	}
	if err := json.Unmarshal(envelope.Data, &data); err != nil {
		return data, err
	}
	if data.PageSize < 1 || len(data.Entries) == 0 || len(data.Categories) == 0 {
		return data, errors.New("empty catalog or invalid page size")
	}
	for key, names := range data.Categories {
		if key == "" || !names.complete() {
			return data, fmt.Errorf("invalid category %q", key)
		}
	}
	ids := make(map[string]bool)
	refs := append([]string{}, data.Curated...)
	refs = append(refs, data.Recent...)
	for _, row := range data.Entries {
		if row.ID == "" || ids[row.ID] || !row.Title.complete() || row.Path == "" {
			return data, fmt.Errorf("invalid or duplicate ID %q", row.ID)
		}
		switch row.Kind {
		case "glass", "community":
			if _, ok := data.Categories[row.Category]; !ok {
				return data, fmt.Errorf("missing category for %s", row.ID)
			}
		case "project":
			if !row.Topic.complete() {
				return data, fmt.Errorf("missing topic for %s", row.ID)
			}
		case "scene":
		default:
			return data, fmt.Errorf("unknown kind %q", row.Kind)
		}
		ids[row.ID] = true
		refs = append(refs, row.Related...)
	}
	for _, id := range refs {
		if !ids[id] {
			return data, fmt.Errorf("missing reference %q", id)
		}
	}
	return data, nil
}

// The publisher supplies only public summaries and already evaluated grants.
// No source files, account data or policy rules belong to the catalog.
type publication struct {
	Revision                           *int
	Hidden, AIGrants, AISources, Sites []string
	LibraryEnabled, MotionEnabled      bool
	Works                              []work
	Library                            []snapshot
	Rank, Picks                        []string
	RefreshIn                          *int
}

type work struct {
	Description string `json:"description"`
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Title       string `json:"title"`
	Category    string `json:"category"`
	Published   int64  `json:"published"`
	AI          bool   `json:"ai"`
	Origin      string `json:"origin"`
	License     string `json:"license"`
	Price       int    `json:"price"`
}

type snapshot struct {
	ID         string  `json:"id"`
	Title      string  `json:"title"`
	Category   string  `json:"category"`
	ImportedAt int64   `json:"importedAt"`
	Count      int     `json:"count"`
	Image      bool    `json:"image"`
	Tile       *string `json:"tile"`
	Issue      string  `json:"issue,omitempty"`
}

type item struct {
	ID               string    `json:"id"`
	Work             *work     `json:"work,omitempty"`
	Snapshot         *snapshot `json:"snapshot,omitempty"`
	source, category string
	added            int64
}

type index struct {
	catalog
	publication
	rows        []item
	related, ai []string
	cache       map[filter]grid
}

// Only the current generation is reachable. Even when revision is unchanged,
// replacing a catalog, source, grant or tile invalidates every sorted page.
type Gallery struct {
	mu       sync.Mutex
	current  *index
	revision int
}

func (g *Gallery) Replace(manifest, state []byte) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.current = nil // Failed refreshes must never expose the last successful index.
	data, err := decode(manifest)
	if err != nil {
		return err
	}
	next := &index{catalog: data, cache: make(map[filter]grid)}
	if err = json.Unmarshal(state, &next.publication); err != nil {
		return err
	}
	if next.Revision == nil || next.Hidden == nil || *next.Revision < g.revision {
		return errors.New("missing or outdated publication state")
	}
	g.revision = *next.Revision
	hidden := positions(next.Hidden)
	grants := positions(next.AIGrants)
	aiSources := positions(next.AISources)
	seen := make(map[string]bool)
	include := func(id string, ai bool) bool {
		if id == "" || seen[id] {
			err = fmt.Errorf("invalid or duplicate publication ID %q", id)
			return false
		}
		seen[id] = true
		if _, blocked := hidden[id]; blocked {
			return false
		}
		next.related = append(next.related, id)
		if ai {
			next.ai = append(next.ai, id)
		}
		return true
	}
	for _, row := range next.Entries {
		if include(row.ID, true) && (row.Kind == "glass" || row.Kind == "community") {
			next.rows = append(next.rows, item{ID: row.ID, source: row.Kind, category: row.Category})
		}
	}
	for i := range next.Works {
		w := &next.Works[i]
		_, ai := grants[w.ID]
		if include(w.ID, ai) && w.Kind == "component" {
			next.rows = append(next.rows, item{ID: w.ID, Work: w, source: "creator", category: w.Category, added: w.Published})
		}
	}
	if next.LibraryEnabled {
		_, ai := aiSources["21st"]
		for i := range next.Library {
			s := &next.Library[i]
			if include(s.ID, ai) {
				next.rows = append(next.rows, item{ID: s.ID, Snapshot: s, source: "21st", category: s.Category, added: s.ImportedAt})
			}
		}
	}
	if next.MotionEnabled {
		_, ai := aiSources["motionsites"]
		for _, id := range next.Sites {
			include(id, ai)
		}
	}
	if err != nil {
		return err
	}
	g.current = next
	return nil
}
