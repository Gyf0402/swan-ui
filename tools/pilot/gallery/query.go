package gallery

import (
	"cmp"
	"encoding/json"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

type filter struct {
	group, category, order string
	preview                bool
}

type grid struct {
	Items    []item         `json:"items"`
	Counts   map[string]int `json:"counts"`
	Sources  map[string]int `json:"sources"`
	Previews int            `json:"previews"`
	Quiet    bool           `json:"quiet"`
}

func positions(ids []string) map[string]int {
	m := make(map[string]int, len(ids))
	for i, id := range ids {
		m[id] = i
	}
	return m
}

func position(m map[string]int, id string, fallback int) int {
	if i, ok := m[id]; ok {
		return i
	}
	return fallback
}

func readiness(s *snapshot) int {
	if s.Image || s.Tile != nil && *s.Tile != "" {
		return 0
	}
	if s.Issue != "" || s.Count == 0 {
		return 2
	}
	return 1
}

func (x *index) build(f filter) grid {
	g := grid{Items: []item{}, Counts: map[string]int{}, Sources: map[string]int{"all": 0, "glass": 0, "community": 0, "creator": 0, "21st": 0}}
	popular := positions(x.Rank)
	ranked := false
	for _, row := range x.rows {
		g.Sources["all"]++
		g.Sources[row.source]++
		if f.group != "all" && f.group != row.source {
			continue
		}
		match := f.category == "" || f.category == row.category
		if f.group == "21st" {
			if readiness(row.Snapshot) == 0 {
				if match {
					g.Previews++
				}
			} else if f.preview {
				continue
			}
		}
		g.Counts[row.category]++
		if match {
			g.Items = append(g.Items, row)
			if _, ok := popular[row.ID]; ok {
				ranked = true
			}
		}
	}
	g.Quiet = f.order == "popular" && len(g.Items) > 0 && !ranked
	latest := f.order == "latest"
	order := positions(x.Curated)
	if latest {
		order = positions(x.Recent)
	}
	slices.SortStableFunc(g.Items, func(a, b item) int {
		if f.order == "popular" {
			score := position(popular, a.ID, len(x.Rank)) - position(popular, b.ID, len(x.Rank))
			if score != 0 {
				return score
			}
		}
		if latest {
			if diff := cmp.Compare(b.added, a.added); diff != 0 {
				return diff
			}
			if a.Work != nil || b.Work != nil {
				if a.Work != nil && b.Work != nil {
					return 0
				}
				if a.Work != nil {
					return -1
				}
				return 1
			}
		}
		if a.Snapshot != nil && b.Snapshot != nil {
			if f.order == "featured" {
				return readiness(a.Snapshot) - readiness(b.Snapshot)
			}
			return 0
		}
		if a.Snapshot != nil || b.Snapshot != nil {
			if (a.Snapshot != nil) == latest {
				return -1
			}
			return 1
		}
		return position(order, a.ID, len(order)) - position(order, b.ID, len(order))
	})
	if f.order != "featured" {
		return g
	}
	if f.group == "all" {
		start := slices.IndexFunc(g.Items, func(row item) bool { return row.Snapshot != nil })
		if start >= x.PageSize {
			promoted := slices.Clone(g.Items[start:min(start+6, len(g.Items))])
			g.Items = slices.Delete(g.Items, start, start+len(promoted))
			g.Items = slices.Insert(g.Items, min(9, len(g.Items)), promoted...)
		}
		if f.category == "" {
			var works []item
			g.Items = slices.DeleteFunc(g.Items, func(row item) bool {
				if row.Work == nil || len(works) == 3 {
					return false
				}
				works = append(works, row)
				return true
			})
			g.Items = slices.Insert(g.Items, min(3, len(g.Items)), works...)
		}
	}
	picks := positions(x.Picks)
	slices.SortStableFunc(g.Items, func(a, b item) int {
		return position(picks, a.ID, 100) - position(picks, b.ID, 100)
	})
	return g
}

// Node uses Number(), then checks for a positive safe integer. Empty fields
// default to page one, while decimal exponents and integer radices are legal.
var decimal = regexp.MustCompile(`^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)
var radix = regexp.MustCompile(`^0(?:[xX][0-9a-fA-F]+|[bB][01]+|[oO][0-7]+)$`)

func pageNumber(value string) int64 {
	if value == "" {
		return 1
	}
	value = strings.Trim(value, " \t\r\n\v\f\u00a0\ufeff\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000")
	var n float64
	if decimal.MatchString(value) {
		n, _ = strconv.ParseFloat(value, 64)
	} else if radix.MatchString(value) {
		i, _ := strconv.ParseUint(value, 0, 64)
		n = float64(i)
	}
	if n < 1 || n > 9007199254740991 || math.Trunc(n) != n {
		return 0
	}
	return int64(n)
}

func (g *Gallery) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock()
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	send := func(status int, body any) {
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			_ = json.NewEncoder(w).Encode(body)
		}
	}
	fail := func(code int, message string) { send(code, map[string]string{"error": message}) }
	if r.URL.Path != "/api/gallery" {
		fail(404, "未找到页面")
		return
	}
	if r.Method != http.MethodGet {
		fail(405, "不支持此请求方式")
		return
	}
	origin, site := r.Header.Get("Origin"), r.Header.Get("Sec-Fetch-Site")
	if (origin != "" && origin != "http://"+r.Host) || (site != "" && site != "same-origin" && site != "none") {
		fail(403, "请从本站访问工作台")
		return
	}
	x := g.current
	if x == nil {
		fail(503, "目录暂时不可用")
		return
	}
	q, err := url.ParseQuery(strings.ReplaceAll(r.URL.RawQuery, ";", "%3B"))
	f := filter{group: cmp.Or(q.Get("group"), "all"), category: q.Get("category"), order: cmp.Or(q.Get("sort"), "featured")}
	f.preview = f.group == "21st" && q.Get("preview") == "1"
	page := pageNumber(q.Get("page"))
	_, known := x.Categories[f.category]
	if err != nil || page == 0 || (!known && f.category != "") ||
		!slices.Contains([]string{"all", "glass", "community", "creator", "21st"}, f.group) ||
		!slices.Contains([]string{"featured", "popular", "latest"}, f.order) {
		fail(400, "请选择有效的栏目、页码和排序方式。")
		return
	}
	result, ok := x.cache[f]
	if !ok {
		result = x.build(f)
		if len(x.cache) >= 36 {
			clear(x.cache)
		}
		x.cache[f] = result
	}
	total := len(result.Items)
	n := int(min(page, int64(1+max(0, total-1)/x.PageSize)))
	start := (n - 1) * x.PageSize
	result.Items = result.Items[start:min(start+x.PageSize, total)]
	var refresh *int
	if f.order == "featured" {
		refresh = x.RefreshIn
	}
	send(200, struct {
		grid
		Revision  int  `json:"revision"`
		Page      int  `json:"page"`
		Total     int  `json:"total"`
		RefreshIn *int `json:"refreshIn"`
	}{result, *x.Revision, n, total, refresh})
}
