// Local, read-only comparison with prototype/server.mjs. See LICENSE and docs/pilot/53.md.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
)

type entry struct {
	Name   string `json:"name"`
	Status string `json:"status"`
}

func failure(message string) map[string]string {
	return map[string]string{"error": message}
}

// JSON keys must match case-sensitively. Decoding directly into a struct would
// accept "Name" in place of "name". Ignore extra fields, including large numbers.
func project(file string) (int, any) {
	data, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		return 503, failure("请先运行 npm run build 生成页面")
	}
	data = bytes.TrimPrefix(data, []byte("\uFEFF"))
	if err != nil || !json.Valid(data) {
		return 500, failure("服务暂时不可用，请稍后重试")
	}
	invalid := failure("进展清单暂时不可用")
	var rows []map[string]json.RawMessage
	if json.Unmarshal(data, &rows) != nil || len(rows) == 0 {
		return 503, invalid
	}
	result := make([]entry, len(rows))
	for i, row := range rows {
		e := &result[i]
		if json.Unmarshal(row["name"], &e.Name) != nil || json.Unmarshal(row["status"], &e.Status) != nil {
			return 503, invalid
		}
		// ECMAScript String.trim also removes BOM, but not U+0085.
		if strings.Trim(e.Name, "\t\n\v\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF") == "" {
			return 503, invalid
		}
		switch e.Status {
		case "done", "active", "planned":
		default:
			return 503, invalid
		}
	}
	return 200, result
}

func handler(file string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		status, body := 404, any(failure("未找到页面"))
		if r.Host != "127.0.0.1:4553" && r.Host != "localhost:4553" {
			status, body = 403, failure("请使用本站地址访问")
		} else if r.Method == http.MethodGet && r.URL.EscapedPath() == "/api/roadmap" {
			status, body = project(file)
		}
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			var buf bytes.Buffer
			enc := json.NewEncoder(&buf)
			enc.SetEscapeHTML(false)
			_ = enc.Encode(body)
			_, _ = w.Write(bytes.TrimSuffix(buf.Bytes(), []byte("\n")))
		}
	}
}

func main() {
	file := flag.String("file", "../../../prototype/roadmap.json", "read-only roadmap JSON")
	flag.Parse()
	ln, err := net.Listen("tcp4", "127.0.0.1:4553")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("http://127.0.0.1:4553/api/roadmap")
	server := &http.Server{Handler: handler(*file), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 15 * time.Second}
	log.Fatal(server.Serve(ln))
}
