// Command swan-identity runs the fixed synthetic identity batch in memory.
// It takes no input and emits only the normalized v1 observations.
package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"

	"github.com/ithtelab/swan-ui/backend/apps/api/internal/identityread"
)

const (
	authorHandle   = "abcdef0123456789abcd"
	disabledHandle = "123456789abcdef01234"
	missingHandle  = "00000000000000000000"
)

type observation struct {
	Version  int               `json:"version"`
	Scenario string            `json:"scenario"`
	Identity string            `json:"identity"`
	Method   string            `json:"method"`
	Route    string            `json:"route"`
	Status   int               `json:"status"`
	Query    map[string]string `json:"query,omitempty"`
	Body     map[string]any    `json:"body"`
}

type versions struct {
	revision uint64
	stamp    int64
}

func main() {
	if len(os.Args) != 1 {
		os.Exit(1)
	}
	rows := exercise()
	if len(rows) != 16 || json.NewEncoder(os.Stdout).Encode(rows) != nil {
		os.Exit(1)
	}
}

func exercise() []observation {
	resources := []string{"glass", "studio"}
	view := identityread.Snapshot{
		Revision: 1,
		Accounts: map[string]identityread.Account{
			"author":   {Name: "作者登录名", Resources: resources},
			"other":    {Name: "其他成员", Resources: resources},
			"owner":    {Name: "站长", Owner: true, Resources: resources},
			"disabled": {Name: "停用成员", Disabled: true, Resources: resources},
		},
		Profiles: map[string]identityread.Profile{
			disabledHandle: {Owner: "disabled", Nickname: "停用主页", Visibility: "public", EmptyPortfolio: true},
		},
	}
	profile := identityread.Profile{
		Owner: "author", Nickname: "蓝屿", Theme: "iris", Visibility: "public",
		Avatar: true, Updated: 1700000000000, EmptyPortfolio: true,
	}
	view.Profiles[authorHandle] = profile
	var rows []observation
	var history versions
	record := func(phase, handle string, actors ...string) bool {
		for _, actor := range actors {
			view.Viewer = actor
			if actor == "guest" {
				view.Viewer = ""
			}
			row, ok := history.observe(view, phase, actor, handle)
			if !ok {
				return false
			}
			rows = append(rows, row)
		}
		return true
	}
	if !record("me", "", "guest", "author", "owner", "disabled") ||
		!record("disabled-profile", disabledHandle, "guest") ||
		!record("missing-profile", missingHandle, "guest") ||
		!record("public", authorHandle, "guest", "author", "other", "owner", "disabled") {
		return nil
	}
	for _, visibility := range []string{"hidden", "public"} {
		view.Revision++
		profile.Visibility = visibility
		profile.Updated++
		view.Profiles[authorHandle] = profile
		if visibility == "hidden" {
			if !record("hidden", authorHandle, "guest", "other", "owner", "author") {
				return nil
			}
		} else if !record("republished", authorHandle, "guest") {
			return nil
		}
	}
	return rows
}

func (history *versions) observe(view identityread.Snapshot, phase, actor, handle string) (observation, bool) {
	path := "/api/me"
	if handle != "" {
		path = "/api/creator?id=" + handle
	}
	r := httptest.NewRequest(http.MethodGet, path, nil)
	w := httptest.NewRecorder()
	read := identityread.Reader(func(context.Context) (identityread.Snapshot, error) { return view, nil })
	read.ServeHTTP(w, r)
	row := observation{Version: 1, Scenario: phase + "-" + actor, Identity: actor,
		Method: r.Method, Route: r.URL.Path, Status: w.Code}
	response := w.Result()
	defer response.Body.Close()
	header := response.Header
	if header.Get("Content-Type") != "application/json; charset=utf-8" || header.Get("Cache-Control") != "no-store" ||
		header.Values("Set-Cookie") != nil || json.Unmarshal(w.Body.Bytes(), &row.Body) != nil {
		return observation{}, false
	}
	ok := history.normalize(&row, handle, view)
	return row, ok
}

// Only replace known, verified fixture IDs and the exact current avatar URL.
// An old URL must fail before the phase labels could hide a stale revision.
func (history *versions) normalize(row *observation, handle string, view identityread.Snapshot) bool {
	if handle == "" {
		if row.Status != http.StatusOK {
			return false
		}
		if row.Identity == "guest" || row.Identity == "disabled" {
			user, exists := row.Body["user"]
			return exists && user == nil && len(row.Body) == 1
		}
		user, ok := row.Body["user"].(map[string]any)
		if !ok || user["id"] != row.Identity {
			return false
		}
		user["id"] = "account-" + row.Identity
		return true
	}
	alias := map[string]string{authorHandle: "profile-author", disabledHandle: "profile-disabled", missingHandle: "profile-missing"}[handle]
	if alias == "" {
		return false
	}
	row.Query = map[string]string{"id": alias}
	if handle != authorHandle || (view.Profiles[handle].Visibility == "hidden" && row.Identity != "author") {
		return row.Status == http.StatusNotFound && len(row.Body) == 1 && row.Body["error"] == "创作者未公开主页或已停用。"
	}
	updated := view.Profiles[handle].Updated
	stamp := strconv.FormatInt(updated, 10)
	if row.Status != http.StatusOK || row.Body["mine"] != (row.Identity == "author") || row.Body["handle"] != handle ||
		len(stamp) != 13 || row.Body["avatar"] != "/api/avatar/"+handle+"?v="+stamp {
		return false
	}
	switch view.Revision {
	case history.revision:
		if updated != history.stamp {
			return false
		}
	case history.revision + 1:
		if updated <= history.stamp {
			return false
		}
		history.revision, history.stamp = view.Revision, updated
	default:
		return false
	}
	row.Body["handle"] = alias
	row.Body["avatar"] = "/api/avatar/" + alias + "?v=t" + strconv.FormatUint(view.Revision-1, 10)
	return true
}
