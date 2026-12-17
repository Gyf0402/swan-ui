// Package identityread projects the synthetic identity batch. It has no
// authentication or persistence layer and is not mounted on either server.
package identityread

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
)

// Snapshot belongs to one request. Its provider resolves the current viewer
// (empty after logout or expiry) and effective grants. It must supply immutable
// data and advance Revision on any change, including revocation and recovery.
type Snapshot struct {
	Revision uint64
	Viewer   string
	Accounts map[string]Account
	Profiles map[string]Profile // public handle -> profile
}

// Account models the initial desk only. The provider retains all private
// account fields and the role policy. Only an owner gets a wildcard.
type Account struct {
	Name               string
	Disabled, Owner    bool
	Roles, Permissions []string
	Resources          []string
}

// Profile covers the basic profile from the identity batch. The provider
// must explicitly confirm that no portfolio data needs to be rendered.
type Profile struct {
	Owner, Nickname, Theme, Bio, URL  string
	Visibility                        string
	Avatar, Certified, EmptyPortfolio bool
	Updated                           int64
	Followers                         []string // account IDs
}

// Reader gets a fresh view from a trusted source, never from HTTP headers.
type Reader func(context.Context) (Snapshot, error)

var creatorPath = regexp.MustCompile(`^/api/creator\?id=([a-f0-9]{20})$`)

// ServeHTTP accepts only the two literal request forms under comparison.
// Community, work detail, other methods and alternate queries are out of scope.
func (read Reader) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	target := creatorPath.FindStringSubmatch(r.RequestURI)
	if r.Method != http.MethodGet || (r.RequestURI != "/api/me" && target == nil) {
		w.WriteHeader(http.StatusNotFound)
		if r.Method != http.MethodHead {
			_, _ = w.Write([]byte(`{"error":"未找到页面"}`))
		}
		return
	}
	handle := ""
	if target != nil {
		handle = target[1]
	}
	status, body := read.checked(r.Context(), handle)
	if status == 0 {
		status, body = http.StatusServiceUnavailable, []byte(`{"error":"服务暂时不可用，请稍后重试"}`)
	}
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

// Buffer before rechecking. Comparing the actual projection also catches
// inconsistent snapshots that accidentally reuse a revision.
func (read Reader) checked(ctx context.Context, handle string) (int, []byte) {
	if read == nil || ctx.Err() != nil {
		return 0, nil
	}
	first, err := read(ctx)
	if err != nil || first.Revision == 0 || first.Accounts == nil {
		return 0, nil
	}
	status, body := first.project(handle)
	if status == 0 || ctx.Err() != nil {
		return 0, nil
	}
	last, err := read(ctx)
	if err != nil || last.Revision != first.Revision || last.Viewer != first.Viewer || last.Accounts == nil {
		return 0, nil
	}
	code, current := last.project(handle)
	if ctx.Err() != nil || code != status || !bytes.Equal(current, body) {
		return 0, nil
	}
	return status, body
}

func (s Snapshot) active(id string) bool {
	a, ok := s.Accounts[id]
	return id != "" && ok && !a.Disabled
}

func (s Snapshot) project(handle string) (int, []byte) {
	viewer := s.Viewer
	if !s.active(viewer) {
		viewer = ""
	}
	if handle == "" {
		if viewer == "" {
			return http.StatusOK, []byte(`{"user":null}`)
		}
		return s.Accounts[viewer].me(viewer)
	}
	if s.Profiles == nil {
		return 0, nil
	}
	p, ok := s.Profiles[handle]
	if !ok || !s.active(p.Owner) || (p.Visibility == "hidden" && p.Owner != viewer) {
		return http.StatusNotFound, []byte(`{"error":"创作者未公开主页或已停用。"}`)
	}
	if !p.EmptyPortfolio || p.Nickname == "" || (p.Visibility != "public" && p.Visibility != "hidden") {
		return 0, nil
	}
	avatar := ""
	if p.Avatar {
		if p.Updated <= 0 {
			return 0, nil
		}
		avatar = "/api/avatar/" + handle + "?v=" + strconv.FormatInt(p.Updated, 10)
	}
	followers := make(map[string]bool)
	for _, id := range p.Followers {
		if s.active(id) {
			followers[id] = true
		}
	}
	empty := []string{}
	return okJSON(map[string]any{
		"handle": handle, "nickname": p.Nickname, "theme": p.Theme, "bio": p.Bio, "url": p.URL,
		"certified": p.Certified, "avatar": avatar, "cover": "",
		"growth": map[string]any{"cover": "", "layout": "editorial", "pinned": empty,
			"skills": empty, "links": empty, "visibility": p.Visibility},
		"followers": len(followers), "works": 0, "workItems": empty, "albums": empty,
		"relations":   map[string]any{"remixes": empty, "derived": empty},
		"collections": empty, "challengeEntries": empty, "mine": viewer == p.Owner, "following": followers[viewer],
	})
}

func (a Account) me(id string) (int, []byte) {
	if a.Name == "" || len(a.Resources) == 0 {
		return 0, nil
	}
	roles, permissions := []string{}, []string{}
	user := map[string]any{"id": id, "name": a.Name}
	if a.Owner {
		user["role"], roles, permissions = "owner", []string{"owner"}, []string{"*"}
	} else if len(a.Roles) > 0 || len(a.Permissions) > 0 {
		if len(a.Roles) == 0 || len(a.Permissions) == 0 {
			return 0, nil
		}
		for _, role := range a.Roles {
			switch role {
			case "editor", "reviewer", "finance", "support", "auditor":
			default:
				return 0, nil
			}
		}
		for _, permission := range a.Permissions {
			if permission == "" || permission == "*" {
				return 0, nil
			}
		}
		user["role"], roles, permissions = "editor", a.Roles, a.Permissions
	}
	user["roles"], user["permissions"], user["staff"] = roles, permissions, len(roles) != 0
	return okJSON(map[string]any{
		"user": user,
		"state": map[string]any{"saved": []string{}, "recent": []string{}, "resources": a.Resources,
			"preferences": map[string]bool{}},
	})
}

func okJSON(v any) (int, []byte) {
	body, err := json.Marshal(v)
	if err != nil {
		return 0, nil
	}
	return http.StatusOK, body
}
