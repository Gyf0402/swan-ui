package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestRoadmap(t *testing.T) {
	file := filepath.Join(t.TempDir(), "roadmap.json")
	serve := handler(file)
	check := func(method, path string, want int, body string) {
		t.Helper()
		req := httptest.NewRequest(method, "http://127.0.0.1:4553"+path, nil)
		rec := httptest.NewRecorder()
		serve.ServeHTTP(rec, req)
		if rec.Code != want || rec.Body.String() != body ||
			rec.Header().Get("Content-Type") != "application/json; charset=utf-8" ||
			rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: %d, %s, %s", method, path, rec.Code, rec.Body, rec.Header())
		}
	}
	write := func(raw string) {
		t.Helper()
		if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
	}
	const path = "/api/roadmap"
	check("GET", path, 503, `{"error":"请先运行 npm run build 生成页面"}`)
	check("POST", path, 404, `{"error":"未找到页面"}`)
	check("HEAD", path, 404, "")
	check("GET", "/api/me", 404, `{"error":"未找到页面"}`)
	write("[")
	check("GET", path, 500, `{"error":"服务暂时不可用，请稍后重试"}`)
	for _, invalid := range []string{
		"[]", "null", "{}", "[null]",
		`[{"Name":"a","status":"done"}]`, `[{"name":"x","status":"bad"}]`,
		`[{"name":"\ufeff　","status":"active"}]`, `[{"name":5,"status":"done"}]`,
	} {
		write(invalid)
		check("GET", path, 503, `{"error":"进展清单暂时不可用"}`)
	}
	write("\uFEFF" + `[{"status":"planned","name":" B & <x> ","n":8},{"name":"A","status":"done"}]`)
	check("GET", path+"?q=1", 200, `[{"name":" B & <x> ","status":"planned"},{"name":"A","status":"done"}]`)
	write(`[{"status":"active","name":"C"}]`)
	check("GET", path, 200, `[{"name":"C","status":"active"}]`)
}
