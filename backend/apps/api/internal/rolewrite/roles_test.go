package rolewrite

import (
	"slices"
	"strings"
	"testing"
)

const testDigest = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestRequest(t *testing.T) {
	input := []string{"auditor", "finance", "reviewer", "support", "editor"}
	original := slices.Clone(input)
	got, err := (Request{testDigest, "  user_1-a\t", 2, input}).normalize()
	if err != nil || got.Target != "user_1-a" || !slices.Equal(input, original) ||
		!slices.Equal(got.Roles, []string{"editor", "reviewer", "finance", "support", "auditor"}) {
		t.Fatal("expected canonical order without modifying the caller's slice")
	}
	got, err = (Request{testDigest, strings.Repeat("a", 128), maxSafeInteger, []string{}}).normalize()
	if err != nil || got.Roles == nil || len(got.Roles) != 0 {
		t.Fatal("expected an explicit empty array")
	}
	for _, digest := range []string{"", "raw", strings.ToUpper(testDigest), testDigest + "0", testDigest[:63]} {
		if _, err := (Request{digest, "user", 1, []string{}}).normalize(); err != ErrUnauthenticated {
			t.Error("accepted malformed digest")
		}
	}
	for i, req := range []Request{
		{testDigest, "  ", 0, []string{}},
		{testDigest, "account name", 0, []string{}},
		{testDigest, "a' OR true", 0, []string{}},
		{testDigest, strings.Repeat("a", 129), 0, []string{}},
		{testDigest, "user", -1, []string{}},
		{testDigest, "user", maxSafeInteger + 1, []string{}},
		{testDigest, "user", 0, nil},
		{testDigest, "user", 0, []string{"owner"}},
		{testDigest, "user", 0, []string{"EDITOR"}},
		{testDigest, "user", 0, []string{"support", "support"}},
		{testDigest, "user", 0, append(original, "finance")},
	} {
		if _, err := req.normalize(); err != ErrInvalid {
			t.Errorf("invalid request %d returned %v", i, err)
		}
	}
}

func TestMemberDetail(t *testing.T) {
	for _, tc := range []struct {
		name     string
		member   member
		previous int64
		next     []string
		detail   string
		err      error
	}{
		{"owner", member{base: "owner"}, 0, []string{"editor"}, "", ErrForbidden},
		{"disabled", member{disabled: true}, 0, []string{}, "", ErrConflict},
		{"first version mismatch", member{}, 1, []string{}, "", ErrConflict},
		{"stale unchanged", member{roles: "[]", revision: 3}, 2, []string{}, "", ErrConflict},
		{"unsafe increment", member{roles: "[]", revision: maxSafeInteger}, maxSafeInteger, []string{"auditor"}, "", ErrConflict},
		{"unassigned", member{}, 0, []string{}, "", nil},
		{"explicit empty", member{base: "editor", roles: "[]", revision: 2}, 2, []string{}, "", nil},
		{"malformed explicit", member{base: "editor", roles: "{}", revision: 2}, 2, []string{}, "", nil},
		{"ignore unknown persisted IDs", member{roles: `["owner",2,1e999,null,"support","finance","support"]`, revision: 3},
			3, []string{"finance", "support"}, "", nil},
		{"convert legacy", member{base: "editor"}, 0, []string{"editor"}, "旧版运营身份 → 内容编辑；已撤销现有登录", nil},
		{"remove legacy", member{base: "editor"}, 0, []string{}, "旧版运营身份 → 无团队角色；已撤销现有登录", nil},
		{"new grant", member{}, 0, []string{"reviewer", "auditor"}, "无团队角色 → 审核员、只读审计；已撤销现有登录", nil},
		{"remove explicit", member{base: "editor", roles: `["support","finance"]`, revision: 4}, 4,
			[]string{}, "财务、客服 → 无团队角色；已撤销现有登录", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			detail, err := tc.member.detail(Request{Previous: tc.previous, Roles: tc.next})
			if detail != tc.detail || err != tc.err {
				t.Errorf("got %q, %v", detail, err)
			}
		})
	}
}
