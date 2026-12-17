package gallery

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"runtime"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
)

const revisionPath = "/api/gallery?group=all&sort=featured&page=1"

type revisionState struct {
	name string
	raw  []byte
}

type revisionExpected map[string]map[string][]byte

func revisionJSON(t *testing.T, state publication) []byte {
	t.Helper()
	raw, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func revisionNumber(value int) *int {
	return &value
}

func revisionFixture(t *testing.T) ([]byte, []revisionState, revisionExpected) {
	t.Helper()
	file := filepath.Join(t.TempDir(), "catalog.json")
	runNode(t, "manifest.mjs", file)
	manifest := read(t, file)
	data, err := decode(manifest)
	if err != nil {
		t.Fatal(err)
	}
	category := "buttons"
	if _, ok := data.Categories[category]; !ok {
		t.Fatal("manifest has no buttons category")
	}
	hiddenID := data.Entries[0].ID
	works := []work{
		{ID: "sw-revision-a", Title: "Revision A", Description: "Synthetic", Category: category,
			Kind: "component", Published: 10, AI: true, Origin: "original", License: "MIT"},
		{ID: "sw-revision-b", Title: "Revision B", Description: "Synthetic", Category: category,
			Kind: "component", Published: 11, AI: true, Origin: "original", License: "MIT"},
	}
	library := []snapshot{
		{ID: "21st-revision-a", Title: "Revision A", Category: category, ImportedAt: 10, Count: 1, Image: true},
		{ID: "21st-revision-b", Title: "Revision B", Category: category, ImportedAt: 11, Count: 1, Image: true},
	}
	states := []revisionState{
		{"A", revisionJSON(t, publication{
			Revision: revisionNumber(1), Hidden: []string{}, AIGrants: []string{"sw-revision-a"},
			AISources: []string{"21st"}, LibraryEnabled: true, MotionEnabled: false,
			Works: works, Library: library, Rank: []string{}, Picks: []string{},
		})},
		{"B", revisionJSON(t, publication{
			Revision: revisionNumber(2), Hidden: []string{hiddenID, "sw-revision-b"},
			AIGrants: []string{"sw-revision-b"}, AISources: []string{}, LibraryEnabled: true,
			MotionEnabled: false, Works: works, Library: []snapshot{library[1], library[0]},
			Rank: []string{}, Picks: []string{},
		})},
		{"C", revisionJSON(t, publication{
			Revision: revisionNumber(2), Hidden: []string{}, AIGrants: []string{"sw-revision-a"},
			AISources: []string{"21st"}, LibraryEnabled: true, MotionEnabled: false,
			Works: works, Library: []snapshot{library[1]}, Rank: []string{}, Picks: []string{},
		})},
	}
	paths := []string{
		revisionPath,
		"/api/gallery?group=all&sort=latest&page=2",
		"/api/gallery?group=creator&sort=latest&page=1",
		"/api/gallery?group=21st&sort=featured&page=1",
	}
	expected := make(revisionExpected)
	for _, state := range states {
		var g Gallery
		if err := g.Replace(manifest, state.raw); err != nil {
			t.Fatalf("%s: %v", state.name, err)
		}
		expected[state.name] = make(map[string][]byte)
		for _, path := range paths {
			status, body := revisionServe(&g, path)
			if status != http.StatusOK {
				t.Fatalf("%s %s: status %d", state.name, path, status)
			}
			expected[state.name][path] = body
		}
	}
	return manifest, states, expected
}

func revisionServe(g *Gallery, path string) (int, []byte) {
	rec := httptest.NewRecorder()
	g.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec.Code, slices.Clone(rec.Body.Bytes())
}

func revisionAI(g *Gallery) []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.current == nil {
		return nil
	}
	return slices.Clone(g.current.ai)
}

func revisionMatch(body []byte, expected revisionExpected, path string, allowA bool) bool {
	return (allowA && bytes.Equal(body, expected["A"][path])) ||
		bytes.Equal(body, expected["B"][path]) || bytes.Equal(body, expected["C"][path])
}

func TestRevisionSnapshots(t *testing.T) {
	manifest, states, expected := revisionFixture(t)
	paths := []string{
		revisionPath,
		"/api/gallery?group=all&sort=latest&page=2",
		"/api/gallery?group=creator&sort=latest&page=1",
		"/api/gallery?group=21st&sort=featured&page=1",
	}
	var g Gallery
	for _, state := range states {
		if err := g.Replace(manifest, state.raw); err != nil {
			t.Fatalf("%s: %v", state.name, err)
		}
		for _, path := range paths {
			status, body := revisionServe(&g, path)
			if status != http.StatusOK || !bytes.Equal(body, expected[state.name][path]) {
				t.Fatalf("%s %s: expected exact snapshot, got status %d", state.name, path, status)
			}
		}
	}

	var aiGallery Gallery
	if err := aiGallery.Replace(manifest, states[0].raw); err != nil {
		t.Fatal(err)
	}
	ai := revisionAI(&aiGallery)
	if !slices.Contains(ai, "sw-revision-a") || slices.Contains(ai, "sw-revision-b") ||
		!slices.Contains(ai, "21st-revision-a") || !slices.Contains(ai, "21st-revision-b") {
		t.Fatalf("state A AI scope: %v", ai)
	}
	if err := aiGallery.Replace(manifest, states[1].raw); err != nil {
		t.Fatal(err)
	}
	ai = revisionAI(&aiGallery)
	if slices.Contains(ai, "sw-revision-a") || slices.Contains(ai, "sw-revision-b") ||
		slices.Contains(ai, "21st-revision-a") || slices.Contains(ai, "21st-revision-b") {
		t.Fatalf("state B AI scope: %v", ai)
	}
	if err := aiGallery.Replace(manifest, states[2].raw); err != nil {
		t.Fatal(err)
	}
	ai = revisionAI(&aiGallery)
	if !slices.Contains(ai, "sw-revision-a") || slices.Contains(ai, "sw-revision-b") ||
		slices.Contains(ai, "21st-revision-a") || !slices.Contains(ai, "21st-revision-b") {
		t.Fatalf("state C AI scope: %v", ai)
	}
	if aiGallery.revision != 2 {
		t.Fatalf("same revision re-import changed revision to %d", aiGallery.revision)
	}
}

func TestRevisionFailures(t *testing.T) {
	manifest, states, expected := revisionFixture(t)
	// Change only the checksum so the catalog remains independently valid.
	var envelope struct{ SHA256 string }
	if err := json.Unmarshal(manifest, &envelope); err != nil {
		t.Fatal(err)
	}
	badManifest := bytes.Replace(manifest, []byte(envelope.SHA256), bytes.Repeat([]byte("0"), len(envelope.SHA256)), 1)
	if bytes.Equal(badManifest, manifest) {
		t.Fatal("failed to corrupt the catalog checksum")
	}
	cases := []struct {
		name            string
		manifest, state []byte
	}{
		{"digest", badManifest, states[2].raw},
		{"revision", manifest, states[0].raw},
		{"missing-state", manifest, []byte("{}")},
	}
	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			var g Gallery
			if err := g.Replace(manifest, states[2].raw); err != nil {
				t.Fatal(err)
			}
			if err := g.Replace(item.manifest, item.state); err == nil {
				t.Fatalf("%s accepted invalid input", item.name)
			}
			if g.current != nil {
				t.Fatalf("%s left a current index", item.name)
			}
			status, _ := revisionServe(&g, revisionPath)
			if status != http.StatusServiceUnavailable {
				t.Fatalf("%s served status %d", item.name, status)
			}
			if err := g.Replace(manifest, states[2].raw); err != nil {
				t.Fatalf("%s restore: %v", item.name, err)
			}
			status, body := revisionServe(&g, revisionPath)
			if status != http.StatusOK || !bytes.Equal(body, expected["C"][revisionPath]) {
				t.Fatalf("%s restore mismatch: status %d", item.name, status)
			}
		})
	}
}

type revisionGate struct {
	header         http.Header
	status         int
	body           bytes.Buffer
	entered, leave chan struct{}
	once           sync.Once
}

func (w *revisionGate) Header() http.Header {
	if w.header == nil {
		w.header = make(http.Header)
	}
	return w.header
}

func (w *revisionGate) WriteHeader(status int) {
	if w.status == 0 {
		w.status = status
	}
}

func (w *revisionGate) Write(p []byte) (int, error) {
	w.once.Do(func() { close(w.entered) })
	<-w.leave
	return w.body.Write(p)
}

func TestRevisionSyncPoint(t *testing.T) {
	manifest, states, expected := revisionFixture(t)
	var g Gallery
	if err := g.Replace(manifest, states[0].raw); err != nil {
		t.Fatal(err)
	}
	gate := &revisionGate{entered: make(chan struct{}), leave: make(chan struct{})}
	requestDone := make(chan struct{})
	go func() {
		g.ServeHTTP(gate, httptest.NewRequest(http.MethodGet, revisionPath, nil))
		close(requestDone)
	}()
	select {
	case <-gate.entered:
	case <-requestDone:
		t.Fatal("request finished without writing a response")
	}
	// Check the lock while only the blocked reader can own it. Starting
	// a goroutine alone cannot prove that it has tried to acquire the lock.
	if g.mu.TryLock() {
		g.mu.Unlock()
		t.Error("request released the gallery lock before writing its response")
	}
	replaceStarted := make(chan struct{})
	replaceDone := make(chan error, 1)
	go func() {
		close(replaceStarted)
		replaceDone <- g.Replace(manifest, states[1].raw)
	}()
	<-replaceStarted
	select {
	case err := <-replaceDone:
		close(gate.leave)
		<-requestDone
		t.Fatalf("Replace finished while a response was paused: %v", err)
	default:
	}
	close(gate.leave)
	<-requestDone
	if err := <-replaceDone; err != nil {
		t.Fatal(err)
	}
	if gate.status != http.StatusOK || !bytes.Equal(gate.body.Bytes(), expected["A"][revisionPath]) {
		t.Fatalf("paused response was not a complete A snapshot: status %d", gate.status)
	}
	status, body := revisionServe(&g, revisionPath)
	if status != http.StatusOK || !bytes.Equal(body, expected["B"][revisionPath]) {
		t.Fatalf("new request did not see B: status %d", status)
	}
}

func TestRevisionConcurrentReads(t *testing.T) {
	manifest, states, expected := revisionFixture(t)
	paths := []string{
		revisionPath,
		"/api/gallery?group=all&sort=latest&page=2",
		"/api/gallery?group=creator&sort=latest&page=1",
		"/api/gallery?group=21st&sort=featured&page=1",
	}
	var g Gallery
	if err := g.Replace(manifest, states[0].raw); err != nil {
		t.Fatal(err)
	}
	start := make(chan struct{})
	errors := make(chan error, 1)
	report := func(format string, args ...any) {
		select {
		case errors <- fmt.Errorf(format, args...):
		default:
		}
	}
	var wg sync.WaitGroup
	var switched atomic.Bool
	wg.Add(1)
	go func() {
		defer wg.Done()
		<-start
		for i := 0; i < 240; i++ {
			state := states[1+i%2]
			if err := g.Replace(manifest, state.raw); err != nil {
				report("replace %s: %v", state.name, err)
				return
			}
			switched.Store(true)
			// No other writer can publish before this read. Each B/C pair
			// checks the same path after a same-revision re-import.
			path := paths[(i/2)%len(paths)]
			status, body := revisionServe(&g, path)
			if status != http.StatusOK || !bytes.Equal(body, expected[state.name][path]) {
				report("new request after %s %s: stale or mixed snapshot, status %d", state.name, path, status)
				return
			}
			runtime.Gosched()
		}
	}()
	for reader := 0; reader < 6; reader++ {
		wg.Add(1)
		go func(reader int) {
			defer wg.Done()
			<-start
			for i := 0; i < 120; i++ {
				path := paths[(reader+i)%len(paths)]
				// A is valid only for reads that may overlap the first switch.
				allowA := !switched.Load()
				status, body := revisionServe(&g, path)
				if status != http.StatusOK {
					report("reader %d %s: status %d", reader, path, status)
					return
				}
				if !revisionMatch(body, expected, path, allowA) {
					report("reader %d %s: stale or mixed snapshot", reader, path)
					return
				}
				runtime.Gosched()
			}
		}(reader)
	}
	close(start)
	wg.Wait()
	close(errors)
	for err := range errors {
		t.Fatal(err)
	}
	// The last of 240 alternating writes is C. Verify the exercised index.
	for _, path := range paths {
		status, body := revisionServe(&g, path)
		if status != http.StatusOK || !bytes.Equal(body, expected["C"][path]) {
			t.Fatalf("final request %s: expected C after concurrent reads, status %d", path, status)
		}
	}
}
