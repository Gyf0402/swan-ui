// Package rolewrite exercises role changes on the disposable PostgreSQL pilot.
package rolewrite

import (
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strings"
)

// Request carries a synthetic session digest. An explicit empty Roles slice
// revokes access. A missing or null slice is invalid.
type Request struct {
	Digest   string
	Target   string
	Previous int64
	Roles    []string
}

// Result refers to the member's revision. No-ops leave AuditID and Revoked zero.
type Result struct {
	Revision int64
	Changed  bool
	Revoked  int64
	AuditID  int64
}

var (
	ErrUnauthenticated = errors.New("invalid or expired session")
	ErrForbidden       = errors.New("role change forbidden")
	ErrInvalid         = errors.New("invalid role change")
	ErrNotFound        = errors.New("member not found")
	ErrConflict        = errors.New("role change conflict")
	ErrUnavailable     = errors.New("role change unavailable")

	digestFormat = regexp.MustCompile("^[a-f0-9]{64}$")
	idFormat     = regexp.MustCompile("^[A-Za-z0-9_-]{1,128}$")
)

const maxSafeInteger = 1<<53 - 1

// Keep the order and audit labels in sync with prototype/src/ops-roles.mjs.
var catalog = [...]struct{ id, label string }{
	{"editor", "内容编辑"},
	{"reviewer", "审核员"},
	{"finance", "财务"},
	{"support", "客服"},
	{"auditor", "只读审计"},
}

func ordered(ids []string) []string {
	out := make([]string, 0, len(catalog))
	for _, role := range catalog {
		if slices.Contains(ids, role.id) {
			out = append(out, role.id)
		}
	}
	return out
}

func (r Request) normalize() (Request, error) {
	if !digestFormat.MatchString(r.Digest) {
		return Request{}, ErrUnauthenticated
	}
	r.Target = strings.TrimSpace(r.Target)
	if !idFormat.MatchString(r.Target) || r.Previous < 0 || r.Previous > maxSafeInteger ||
		r.Roles == nil || len(r.Roles) > len(catalog) {
		return Request{}, ErrInvalid
	}
	next := ordered(r.Roles)
	if len(next) != len(r.Roles) { // unknown or duplicate
		return Request{}, ErrInvalid
	}
	r.Roles = next
	return r, nil
}

// Existing explicit data may contain obsolete or malformed entries. Only
// known IDs count, and an explicit row always shadows the legacy editor role.
func storedRoles(raw string) []string {
	var values []json.RawMessage
	if json.Unmarshal([]byte(raw), &values) != nil {
		return nil
	}
	var ids []string
	for _, item := range values {
		var id string
		if json.Unmarshal(item, &id) == nil && id != "" {
			ids = append(ids, id)
		}
	}
	return ordered(ids)
}

func roleText(ids []string) string {
	if len(ids) == 0 {
		return "无团队角色"
	}
	var labels []string
	for _, role := range catalog {
		if slices.Contains(ids, role.id) {
			labels = append(labels, role.label)
		}
	}
	return strings.Join(labels, "、")
}

type member struct {
	name, base string
	disabled   bool
	revision   int64
	roles      string
}

// An empty detail means there is no change. Even choosing "editor" for a
// legacy editor converts the base identity to an explicit assignment.
func (m member) detail(r Request) (string, error) {
	if m.base == "owner" {
		return "", ErrForbidden
	}
	if m.disabled || m.revision != r.Previous {
		return "", ErrConflict
	}
	before := "旧版运营身份"
	if m.revision != 0 || m.base != "editor" {
		prior := storedRoles(m.roles)
		if slices.Equal(prior, r.Roles) {
			return "", nil
		}
		before = roleText(prior)
	}
	if m.revision == maxSafeInteger {
		return "", ErrConflict
	}
	return before + " → " + roleText(r.Roles) + "；已撤销现有登录", nil
}
