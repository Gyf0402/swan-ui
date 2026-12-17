package identityread

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

const (
	handle = "0123456789abcdefabcd"
	page   = "/api/creator?id=" + handle
)

func fixture(viewer string) Snapshot {
	resources := []string{"studio", "glass"}
	return Snapshot{
		Revision: 11, Viewer: viewer,
		Accounts: map[string]Account{
			"member-id":   {Name: "个人账号", Resources: resources},
			"owner-id":    {Name: "站长", Owner: true, Resources: resources},
			"follower-id": {Name: "读者", Resources: resources},
			"former-id":   {Disabled: true, Owner: true},
			"staff-id": {Name: "运营", Resources: resources, Roles: []string{"finance", "support"},
				Permissions: []string{"dashboard.read", "finance.read", "support.read"}},
		},
		Profiles: map[string]Profile{
			handle: {Owner: "member-id", Nickname: "公开昵称", Theme: "lagoon", Visibility: "public",
				EmptyPortfolio: true, Avatar: true, Updated: 1710000000001,
				Followers: []string{"former-id", "follower-id", "unknown-id", "follower-id"}},
		},
	}
}

func fixed(s Snapshot) Reader {
	return func(context.Context) (Snapshot, error) { return s, nil }
}

func get(t *testing.T, read Reader, path string, want int) string {
	t.Helper()
	r := httptest.NewRequestWithContext(t.Context(), "GET", path, nil)
	// These hints cannot elevate a guest, select an account or confer ownership.
	r.Header.Set("X-Swan-Account", "member-id")
	r.Header.Set("Cookie", "swan_demo=owner-id")
	r.Header.Set("Authorization", "owner-id")
	w := httptest.NewRecorder()
	read.ServeHTTP(w, r)
	if w.Code != want || w.Header().Get("Cache-Control") != "no-store" ||
		w.Header().Get("Content-Type") != "application/json; charset=utf-8" ||
		w.Header().Values("Set-Cookie") != nil || !json.Valid(w.Body.Bytes()) {
		t.Fatalf("unexpected response (status %d, want %d)", w.Code, want)
	}
	body := w.Body.String()
	if want == 503 && body != `{"error":"服务暂时不可用，请稍后重试"}` ||
		want == 404 && body != `{"error":"创作者未公开主页或已停用。"}` {
		t.Fatal("unexpected error detail")
	}
	return body
}

func TestCurrentAccount(t *testing.T) {
	for _, viewer := range []string{"", "former-id", "missing-id"} {
		if get(t, fixed(fixture(viewer)), "/api/me", 200) != `{"user":null}` {
			t.Fatal("inactive viewer retained an identity")
		}
	}
	for _, tc := range []struct {
		id, role           string
		roles, permissions []string
	}{
		{"member-id", "", []string{}, []string{}},
		{"owner-id", "owner", []string{"owner"}, []string{"*"}},
		{"staff-id", "editor", []string{"finance", "support"}, []string{"dashboard.read", "finance.read", "support.read"}},
	} {
		body := get(t, fixed(fixture(tc.id)), "/api/me", 200)
		var result struct {
			User struct {
				ID, Role           string
				Staff              bool
				Roles, Permissions []string
			}
			State struct{ Resources []string }
		}
		if json.Unmarshal([]byte(body), &result) != nil || result.User.ID != tc.id ||
			result.User.Role != tc.role || result.User.Staff != (tc.role != "") ||
			!reflect.DeepEqual(result.User.Roles, tc.roles) || !reflect.DeepEqual(result.User.Permissions, tc.permissions) ||
			!reflect.DeepEqual(result.State.Resources, []string{"studio", "glass"}) ||
			(tc.role == "" && strings.Contains(body, `"role":`)) {
			t.Fatal("incorrect account projection")
		}
	}
}

func TestCreatorViewerIsolation(t *testing.T) {
	s := fixture("")
	initial := fixture("")
	t.Run("concurrent", func(t *testing.T) {
		for _, id := range []string{"", "member-id", "owner-id", "former-id", "follower-id"} {
			t.Run("viewer", func(t *testing.T) {
				t.Parallel()
				request := s
				request.Viewer = id
				body := get(t, fixed(request), page, 200)
				var result struct {
					Mine, Following  bool
					Followers        int
					Nickname, Avatar string
				}
				if json.Unmarshal([]byte(body), &result) != nil || result.Mine != (id == "member-id") ||
					result.Following != (id == "follower-id") || result.Followers != 1 ||
					result.Nickname != "公开昵称" || result.Avatar != "/api/avatar/"+handle+"?v=1710000000001" ||
					strings.Contains(body, "-id") || strings.Contains(body, "个人账号") {
					t.Fatal("wrong audience or private account fields")
				}
			})
		}
	})
	if !reflect.DeepEqual(s, initial) {
		t.Fatal("snapshot changed during reads")
	}
	p := s.Profiles[handle]
	p.Visibility, p.Avatar = "hidden", false
	s.Profiles[handle] = p
	s.Revision++
	for _, viewer := range []string{"", "owner-id", "follower-id", "former-id"} {
		s.Viewer = viewer
		get(t, fixed(s), page, 404)
	}
	s.Viewer = "member-id"
	if !strings.Contains(get(t, fixed(s), page, 200), `"avatar":""`) {
		t.Fatal("unexpected avatar")
	}
	s.Accounts[s.Viewer] = Account{Disabled: true}
	get(t, fixed(s), page, 404)
}

func TestDiscardStaleResultsAndRecover(t *testing.T) {
	for _, tc := range []struct {
		name, path string
		change     func(*Snapshot)
	}{
		{"revision", page, func(s *Snapshot) { s.Revision++ }},
		{"logout", "/api/me", func(s *Snapshot) { s.Viewer = "" }},
		{"account-switch", page, func(s *Snapshot) { s.Viewer = "owner-id" }},
		{"disabled", "/api/me", func(s *Snapshot) { s.Accounts[s.Viewer] = Account{Disabled: true} }},
		{"role-revoked", "/api/me", func(s *Snapshot) {
			s.Accounts[s.Viewer] = Account{Name: "运营", Resources: []string{"studio", "glass"}}
		}},
		{"hidden", page, func(s *Snapshot) {
			p := s.Profiles[handle]
			p.Visibility = "hidden"
			s.Profiles[handle] = p
		}},
		{"avatar-changed", page, func(s *Snapshot) {
			p := s.Profiles[handle]
			p.Updated++
			s.Profiles[handle] = p
		}},
		{"read-error", page, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			read := Reader(func(context.Context) (Snapshot, error) {
				calls++
				s := fixture("staff-id")
				if calls == 2 {
					if tc.change == nil {
						return s, errors.New("sensitive diagnostic")
					}
					tc.change(&s)
				}
				return s, nil
			})
			get(t, read, tc.path, 503)
			get(t, read, tc.path, 200)
			if calls != 4 {
				t.Fatal("expected a fresh pair of reads per request")
			}
		})
	}
}

func TestInvalidInputsFailClosed(t *testing.T) {
	get(t, nil, page, 503)
	get(t, fixed(Snapshot{}), "/api/me", 503)
	s := fixture("staff-id")
	p := s.Profiles[handle]
	p.EmptyPortfolio = false
	s.Profiles[handle] = p
	get(t, fixed(s), page, 503)
	for _, patch := range []func(*Account){
		func(a *Account) { a.Permissions = []string{"*"} },
		func(a *Account) { a.Permissions = nil },
		func(a *Account) { a.Roles = nil },
		func(a *Account) { a.Roles = []string{"owner"} },
	} {
		a := fixture("staff-id").Accounts["staff-id"]
		patch(&a)
		s.Accounts[s.Viewer] = a
		get(t, fixed(s), "/api/me", 503)
	}
}

func TestScope(t *testing.T) {
	read := Reader(func(context.Context) (Snapshot, error) {
		t.Fatal("unhandled path reached the source")
		return Snapshot{}, nil
	})
	for _, tc := range []struct{ method, path string }{
		{"POST", "/api/me"}, {"HEAD", page}, {"PATCH", page}, {"GET", "/api/me?role=owner"},
		{"GET", "/api/creator?id=community"}, {"GET", "/api/creator?id=work:test"},
		{"GET", page + "&id=" + handle}, {"GET", "/api/creator?id=" + strings.ToUpper(handle)},
		{"GET", "/api/creator"}, {"GET", "/api/%6de"},
	} {
		w := httptest.NewRecorder()
		read.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
		if w.Code != 404 || tc.method == "HEAD" && w.Body.Len() != 0 {
			t.Fatal("unexpected route")
		}
	}
}
