package compiler

import (
	"bytes"
	"encoding/json"
	"io"
	"unicode/utf8"
)

const (
	entry       = "Main.tsx"
	maxSource   = 1 << 20
	maxRequest  = 2 << 20 // JSON bytes, excluding the line feed
	maxResponse = 4 << 20
)

func positive(n int64) bool { return n > 0 && n <= 1<<53-1 }

func compileFrame(id string, revision, deadline int64, source string) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	err := enc.Encode(map[string]any{
		"version": 1, "kind": "studio", "requestId": id, "revision": revision,
		"message": map[string]any{
			"type": "compile", "deadlineMs": deadline, "entry": entry,
			"files":        []map[string]string{{"path": entry, "content": source}},
			"dependencies": []string{},
		},
	})
	if err != nil || buf.Len() > maxRequest+1 {
		return nil, ErrInvalid
	}
	return buf.Bytes(), nil
}

// The v1 result grammar only contains objects, strings and positive integers.
// Read keys with Decoder.Token because struct decoding accepts case aliases
// and duplicate names. Bound depth and width before allocating children.
type object map[string]any

func readObject(dec *json.Decoder, depth int) object {
	if depth == 0 {
		return nil
	}
	obj := object{}
	for dec.More() {
		key, _ := dec.Token()
		name, ok := key.(string)
		if !ok || obj[name] != nil || len(obj) == 5 {
			return nil
		}
		value, _ := dec.Token()
		switch v := value.(type) {
		case string:
			obj[name] = v
		case json.Number:
			n, err := v.Int64()
			if err != nil || !positive(n) {
				return nil
			}
			obj[name] = n
		case json.Delim:
			if v != '{' {
				return nil
			}
			child := readObject(dec, depth-1)
			if child == nil {
				return nil
			}
			obj[name] = child
		default:
			return nil
		}
	}
	if end, _ := dec.Token(); end != json.Delim('}') {
		return nil
	}
	return obj
}

func parseResult(line []byte, id string, revision int64) (Artifact, error) {
	if !utf8.Valid(line) {
		return Artifact{}, ErrUnavailable
	}
	dec := json.NewDecoder(bytes.NewReader(line))
	dec.UseNumber()
	if start, _ := dec.Token(); start != json.Delim('{') {
		return Artifact{}, ErrUnavailable
	}
	frame := readObject(dec, 3)
	if _, err := dec.Token(); err != io.EOF || len(frame) != 5 || frame["version"] != int64(1) ||
		frame["kind"] != "studio" || frame["requestId"] != id || frame["revision"] != revision {
		return Artifact{}, ErrUnavailable
	}
	message, _ := frame["message"].(object)
	if message["type"] != "result" {
		return Artifact{}, ErrUnavailable
	}
	switch message["status"] {
	case "ok":
		artifact, _ := message["artifact"].(object)
		code, hasCode := artifact["code"].(string)
		styles, hasStyles := artifact["styles"].(string)
		if len(message) == 3 && len(artifact) == 2 && hasCode && hasStyles {
			return Artifact{Code: code, Styles: styles}, nil
		}
	case "issue":
		issue, _ := message["issue"].(object)
		if len(message) == 3 && validIssue(issue) {
			return Artifact{}, ErrInvalid
		}
	case "busy":
		if len(message) == 2 {
			return Artifact{}, ErrBusy
		}
	case "timeout":
		if len(message) == 2 {
			return Artifact{}, ErrTimeout
		}
	}
	return Artifact{}, ErrUnavailable
}

func validIssue(issue object) bool {
	_, hasLine := issue["line"].(int64)
	_, hasColumn := issue["column"].(int64)
	text, hasText := issue["message"].(string)
	if len(issue) != 5 || issue["file"] != entry || !hasLine || !hasColumn || !hasText || utf8.RuneCountInString(text) > 240 {
		return false
	}
	switch issue["kind"] {
	case "syntax", "module", "dynamic", "unsafe", "remote", "large", "failed":
		return true
	}
	return false
}
