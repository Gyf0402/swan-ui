package main

import (
	"encoding/json"
	"reflect"
	"regexp"
	"strconv"
	"testing"

	"github.com/ithtelab/swan-ui/backend/apps/api/internal/identityread"
)

func TestFixedBatch(t *testing.T) {
	rows := exercise()
	if len(rows) != 16 || !reflect.DeepEqual(rows, exercise()) {
		t.Fatal("incomplete or unstable observations")
	}
	raw, err := json.Marshal(rows)
	if err != nil || regexp.MustCompile(`(?i)[a-f0-9]{20}|[0-9]{13}|cookie|session|_desk|停用主页|其他成员`).Match(raw) {
		t.Fatal("unexpected fixture data")
	}
	seen := map[string]bool{}
	var missing int
	for i, row := range rows {
		if seen[row.Scenario] || row.Version != 1 || row.Method != "GET" || row.Identity == "" {
			t.Fatal("unexpected observation metadata")
		}
		seen[row.Scenario] = true
		if i < 4 {
			if row.Route != "/api/me" || row.Query != nil || row.Status != 200 {
				t.Fatal("unexpected account observation")
			}
			continue
		}
		if row.Route != "/api/creator" || row.Query["id"] == "" {
			t.Fatal("missing profile target")
		}
		if row.Status == 404 {
			missing++
			continue
		}
		if row.Status != 200 || row.Body["handle"] != row.Query["id"] || row.Body["mine"] != (row.Identity == "author") {
			t.Fatal("incorrect profile projection")
		}
	}
	if missing != 5 {
		t.Fatal("unexpected denial count")
	}
	for rank, index := range []int{6, 14, 15} {
		if rows[index].Body["avatar"] != "/api/avatar/profile-author?v=t"+strconv.Itoa(rank) {
			t.Fatal("avatar version mismatch")
		}
	}
}

func TestNormalizeRequiresExactIdentityAndMonotonicVersions(t *testing.T) {
	var history versions
	wrong := observation{Identity: "author", Status: 200, Body: map[string]any{"user": map[string]any{"id": "other"}}}
	if history.normalize(&wrong, "", identityread.Snapshot{}) {
		t.Fatal("account substitution hidden by normalization")
	}
	check := func(revision uint64, stamp, observed int64) bool {
		view := identityread.Snapshot{Revision: revision,
			Profiles: map[string]identityread.Profile{authorHandle: {Updated: stamp}}}
		row := observation{Identity: "guest", Status: 200, Body: map[string]any{
			"mine": false, "handle": authorHandle, "avatar": "/api/avatar/" + authorHandle + "?v=" + strconv.FormatInt(observed, 10),
		}}
		return history.normalize(&row, authorHandle, view)
	}
	const now = 1720000000000
	if !check(1, now, now) || !check(1, now, now) || check(1, now+1, now+1) ||
		check(2, now, now) || check(2, now+1, now) || check(3, now+2, now+2) ||
		!check(2, now+1, now+1) || check(1, now, now) || !check(3, now+2, now+2) {
		t.Fatal("avatar version history was not preserved")
	}
}

func TestNormalizeRejectsHiddenProfileForSiteOwner(t *testing.T) {
	view := identityread.Snapshot{Revision: 1,
		Profiles: map[string]identityread.Profile{authorHandle: {Visibility: "hidden", Updated: 1700000000000}}}
	row := observation{Identity: "owner", Status: 200, Body: map[string]any{
		"mine": false, "handle": authorHandle, "avatar": "/api/avatar/" + authorHandle + "?v=1700000000000",
	}}
	var history versions
	if history.normalize(&row, authorHandle, view) {
		t.Fatal("hidden profile escaped the report boundary")
	}
}
