package sitegallery

import (
	"bytes"
	"compress/gzip"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// Match prototype/src/compression.mjs, including an explicit gzip;q=0
// overriding a wildcard, invalid quality values and repeated offers.
var quality = regexp.MustCompile(`^q\s*=\s*(0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$`)

func canGzip(accepted string) bool {
	var offered, allowed, wildcard bool
	for part := range strings.SplitSeq(strings.ToLower(accepted), ",") {
		name, params, _ := strings.Cut(part, ";")
		q, _, _ := strings.Cut(params, ";")
		q = strings.TrimSpace(q)
		ok := q == ""
		if match := quality.FindStringSubmatch(q); match != nil {
			value, _ := strconv.ParseFloat(match[1], 64)
			ok = value > 0
		}
		switch strings.TrimSpace(name) {
		case "gzip":
			offered, allowed = true, ok
		case "*":
			wildcard = ok
		}
	}
	return allowed || !offered && wildcard
}

type transfer struct {
	body       []byte
	vary, gzip bool
}

func encode(r *http.Request, body []byte) (transfer, error) {
	t := transfer{body: body, vary: len(body) >= 1536 && r.Header.Get("Range") == ""}
	if !t.vary || !canGzip(strings.Join(r.Header.Values("Accept-Encoding"), ",")) {
		return t, nil
	}
	var buf bytes.Buffer
	gz, err := gzip.NewWriterLevel(&buf, 4)
	if err != nil {
		return transfer{}, err
	}
	if _, err := gz.Write(body); err != nil {
		return transfer{}, err
	}
	if err := gz.Close(); err != nil {
		return transfer{}, err
	}
	return transfer{body: buf.Bytes(), vary: true, gzip: true}, nil
}
