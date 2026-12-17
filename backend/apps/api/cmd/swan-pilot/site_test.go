package main

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestSiteOnlyAcceptsOneCompleteControlFrame(t *testing.T) {
	auth := `{"port":50001,"user":"reader_0123456789abcdef","pass":"` + strings.Repeat("a", 64) + `"`
	key := strings.Repeat("b", 64)
	site := `,"node":50002,"feed":50003,"key":"` + key + `"`
	read := func(extra string) (fixture, bool) {
		return readFixture(bufio.NewReaderSize(strings.NewReader(auth+extra+"}\n"), 512))
	}
	f, ok := read(site)
	if !ok || f.node != 50002 || f.feed != 50003 || f.key != key {
		t.Fatal("complete frame required")
	}
	for i, bad := range []string{
		`,"feed":50003`, `,"node":50002,"feed":50003`, site + `,"key":"` + key + `"`, site + `,"node":50002`,
		strings.Replace(site, "50003", "50002", 1), strings.Replace(site, "50003", "50001", 1),
		strings.Replace(site, "50003", "0", 1), strings.Replace(site, "50003", "65536", 1),
		strings.Replace(site, "node", "Node", 1), strings.Replace(site, key, key[1:], 1),
		strings.Replace(site, key, strings.Repeat("a", 64), 1),
	} {
		if _, ok := read(bad); ok {
			t.Fatalf("bad control frame %d accepted", i)
		}
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (fn roundTrip) RoundTrip(req *http.Request) (*http.Response, error) { return fn(req) }

func TestSiteProjectionIsBoundedAndLocal(t *testing.T) {
	f := fixture{feed: 50003, key: strings.Repeat("a", 64)}
	for _, test := range []struct {
		path    string
		status  int
		content string
		size    int
		ok      bool
	}{
		{"/manifest", 200, "application/json", 2, true},
		{"/state", 200, "application/json", 2, true},
		{"/state", 503, "application/json", 2, false},
		{"/state", 200, "text/html", 2, false},
		{"/state", 200, "application/json", 0, false},
		{"/state", 200, "application/json", 2<<20 + 1, false},
		{"/manifest", 200, "application/json", 4<<20 + 1, false},
	} {
		client := &http.Client{Transport: roundTrip(func(req *http.Request) (*http.Response, error) {
			if req.URL.String() != "http://127.0.0.1:50003"+test.path || req.Method != "GET" ||
				req.Header.Get("X-Swan-Demo-Key") != f.key || len(req.Header) != 1 {
				t.Fatal("projection left the fixed channel")
			}
			return &http.Response{
				StatusCode: test.status, ContentLength: -1, Header: http.Header{"Content-Type": {test.content}},
				Body: io.NopCloser(strings.NewReader(strings.Repeat("x", test.size))),
			}, nil
		})}
		b, err := f.publication(context.Background(), client, test.path == "/manifest")
		if test.ok && (err != nil || len(b) != test.size) || !test.ok && (!errors.Is(err, unavailable) || b != nil) {
			t.Fatalf("unexpected result for %s %d size %d", test.path, test.status, test.size)
		}
	}
}
