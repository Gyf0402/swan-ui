package gallery

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
)

func runNode(t *testing.T, args ...string) {
	t.Helper()
	cmd := exec.CommandContext(t.Context(), "node", args...)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("node %s: %v\n%s", args[0], err, output)
	}
}

func read(t *testing.T, file string) []byte {
	t.Helper()
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

type sample struct {
	Method, Path, Type string
	Headers            map[string]string
	Status             int
	Body               any
}

type batch struct {
	Name             string
	State            json.RawMessage
	Cases            []sample
	Related, Visible []string
	Localized        map[string]map[string][2]string
}

func compare(t *testing.T, g *Gallery, want sample) {
	t.Helper()
	response := httptest.NewRecorder()
	req := httptest.NewRequest(want.Method, want.Path, nil)
	for name, value := range want.Headers {
		req.Header.Set(name, value)
	}
	g.ServeHTTP(response, req)
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("response is cacheable")
	}
	contentType := response.Header().Get("Content-Type")
	if response.Code != want.Status || contentType != want.Type {
		t.Fatalf("%s %s: Go %d %q, Node %d %q", want.Method, want.Path, response.Code, contentType, want.Status, want.Type)
	}
	var got any
	if response.Body.Len() != 0 {
		if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
	}
	// JSON object order is immaterial. All arrays (including page items) and
	// their nested work/snapshot fields must match exactly, as must null vs [].
	if !reflect.DeepEqual(got, want.Body) {
		a, _ := json.Marshal(got)
		b, _ := json.Marshal(want.Body)
		i := 0
		for i < min(len(a), len(b)) && a[i] == b[i] {
			i++
		}
		start := max(0, i-40)
		t.Fatalf("%s %s: difference at byte %d\nGo   %.180s\nNode %.180s", want.Method, want.Path, i, a[start:], b[start:])
	}
}

func compareScope(t *testing.T, x *index, b batch) {
	t.Helper()
	for name, sets := range map[string][2][]string{"recommendations": {x.related, b.Related}, "AI": {x.ai, b.Visible}} {
		got, want := sets[0], sets[1]
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Fatalf("%s scope: Go %v, Node %v", name, got, want)
		}
	}
	for locale, rows := range b.Localized {
		prefix := "/" + locale
		if locale == "zh" {
			prefix = ""
		}
		for _, entry := range x.Entries {
			if rows[entry.ID] != [2]string{entry.Title[locale], prefix + entry.Path} {
				t.Fatalf("localized title/path mismatch for %s in %s", entry.ID, locale)
			}
		}
	}
}

func TestNodeParity(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "catalog.json")
	runNode(t, "manifest.mjs", file)
	manifest := read(t, file)
	runNode(t, "manifest.mjs", file)
	if !bytes.Equal(manifest, read(t, file)) {
		t.Fatal("manifest is not reproducible")
	}
	runNode(t, "oracle.mjs", dir)
	var batches []batch
	if err := json.Unmarshal(read(t, filepath.Join(dir, "oracle.json")), &batches); err != nil {
		t.Fatal(err)
	}
	if len(batches) < 9 {
		t.Fatal("incomplete reference scenarios")
	}
	var g Gallery
	for _, b := range batches {
		t.Run(b.Name, func(t *testing.T) {
			if err := g.Replace(manifest, b.State); err != nil {
				t.Fatal(err)
			}
			if len(b.Cases) == 0 {
				t.Fatal("missing samples")
			}
			for _, want := range b.Cases {
				compare(t, &g, want)
			}
			if b.Name != "http" {
				if b.Name == "enabled" && len(b.Localized) != 5 {
					t.Fatal("expected five locales")
				}
				compareScope(t, g.current, b)
			}
			t.Logf("%d responses, %d related IDs, %d AI IDs, %d locales", len(b.Cases), len(b.Related), len(b.Visible), len(b.Localized))
		})
	}
}

func pack(t *testing.T, data catalog) []byte {
	t.Helper()
	raw, err := json.Marshal(data)
	if err != nil {
		t.Fatal(err)
	}
	return fmt.Appendf(nil, `{"version":1,"sha256":"%x","data":%s}`, sha256.Sum256(raw), raw)
}

func TestCatalogSwitch(t *testing.T) {
	file := filepath.Join(t.TempDir(), "catalog.json")
	runNode(t, "manifest.mjs", file)
	first := read(t, file)
	data, err := decode(first)
	if err != nil {
		t.Fatal(err)
	}
	// Withdraw a real entry from the next build, keeping publication.revision
	// and stale editorial references fixed so an old sorted cache would leak it.
	const id = "sample-orbit-study"
	state := []byte(`{"revision":7,"hidden":[],"picks":["sample-orbit-study"]}`)
	data.Entries = slices.DeleteFunc(data.Entries, func(r builtin) bool { return r.ID == id })
	data.Recent = slices.DeleteFunc(data.Recent, func(key string) bool { return key == id })
	second := pack(t, data)
	var g Gallery
	check := func(raw, policy []byte, available bool) {
		t.Helper()
		if err := g.Replace(raw, policy); err != nil {
			t.Fatal(err)
		}
		for range 2 {
			rec := httptest.NewRecorder()
			g.ServeHTTP(rec, httptest.NewRequest("GET", "/api/gallery?group=community", nil))
			if rec.Code != 200 || bytes.Contains(rec.Body.Bytes(), []byte(id)) != available ||
				slices.Contains(g.current.related, id) != available || slices.Contains(g.current.ai, id) != available {
				t.Fatalf("expected %s visible=%v, got %s", id, available, rec.Body)
			}
		}
	}
	check(first, state, true)
	check(second, state, false)
	// An older build cannot override a publication withdrawal.
	check(first, []byte(`{"revision":8,"hidden":["sample-orbit-study"]}`), false)
	if err := g.Replace(first, state); err == nil || g.current != nil {
		t.Fatal("accepted an outdated publication")
	}
	state = []byte(`{"revision":9,"hidden":[]}`)
	check(first, state, true)
	for _, policy := range []string{"null", `{"revision":9}`, `{"hidden":[]}`, `{"revision":9,"hidden":[],"works":[{"id":"button"}]}`} {
		if err := g.Replace(first, []byte(policy)); err == nil || g.current != nil {
			t.Fatal("accepted invalid publication", policy)
		}
	}
	bad := slices.Clone(data.Entries)
	bad[0].Related = []string{"missing-target"}
	broken := data
	broken.Entries = bad
	duplicate := data
	duplicate.Entries = append(slices.Clone(data.Entries), data.Entries[0])
	for name, raw := range map[string][]byte{
		"digest":    bytes.Replace(first, []byte("button"), []byte("changed"), 1),
		"version":   bytes.Replace(first, []byte(`"version":1`), []byte(`"version":2`), 1),
		"reference": pack(t, broken), "duplicate": pack(t, duplicate), "truncated": first[:20],
	} {
		t.Run(name, func(t *testing.T) {
			check(first, state, true)
			if err := g.Replace(raw, state); err == nil {
				t.Fatal("bad input accepted")
			}
			rec := httptest.NewRecorder()
			g.ServeHTTP(rec, httptest.NewRequest("GET", "/api/gallery?group=community", nil))
			if rec.Code != 503 || g.current != nil {
				t.Fatal("served stale data after failed refresh")
			}
		})
	}
}
