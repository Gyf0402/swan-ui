package compiler

import (
	"strings"
	"testing"
)

func TestResultValidation(t *testing.T) {
	const head = `{"version":1,"kind":"studio","requestId":"a","revision":2,"message":{"type":"result",`
	const ok = head + `"status":"ok","artifact":{"code":"synthetic","styles":""}}}`
	const issue = head + `"status":"issue","issue":{"kind":"syntax","file":"Main.tsx","line":1,"column":8,"message":"hint"}}}`
	got, err := parseResult([]byte(ok), "a", 2)
	if err != nil || got != (Artifact{Code: "synthetic"}) {
		t.Fatal("expected a valid result")
	}
	for input, want := range map[string]error{
		issue:                             ErrInvalid,
		head + `"status":"busy"}}`:        ErrBusy,
		head + `"status":"timeout"}}`:     ErrTimeout,
		head + `"status":"unavailable"}}`: ErrUnavailable,
	} {
		if artifact, err := parseResult([]byte(input), "a", 2); err != want || artifact != (Artifact{}) {
			t.Fatalf("expected %v, got %v", want, err)
		}
	}
	for _, input := range []string{
		"", ok + ok, ok[:len(ok)-1],
		strings.Replace(ok, "synthetic", "\xff", 1),
		strings.Replace(ok, `"version":1`, `"version":2`, 1),
		strings.Replace(ok, `"revision":2`, `"revision":9007199254740992`, 1),
		strings.Replace(ok, "studio", "snapshot", 1),
		strings.Replace(ok, "result", "dependency", 1),
		strings.Replace(ok, "requestId", "requestID", 1),
		strings.Replace(ok, `"code"`, `"code":"first","code"`, 1),
		strings.Replace(ok, `"styles":""`, `"styles":null`, 1),
		strings.Replace(ok, `"styles":""`, `"extra":""`, 1),
		strings.Replace(ok, `"styles":""`, `"styles":{}`, 1),
		strings.Replace(issue, "Main.tsx", "other.tsx", 1),
		strings.Replace(issue, "syntax", "unknown", 1),
		strings.Replace(issue, `"line":1`, `"line":0`, 1),
		strings.Replace(issue, "hint", strings.Repeat("字", 241), 1),
		head + `"status":"busy","issue":{}}}`,
	} {
		if artifact, err := parseResult([]byte(input), "a", 2); err != ErrUnavailable || artifact != (Artifact{}) {
			t.Fatal("invalid result was not rejected")
		}
	}
}
