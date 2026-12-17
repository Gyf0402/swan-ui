package sitegallery

import (
	"encoding/json"
	"regexp"
)

// Every source in this sandbox publishes URL-safe resource IDs. Reject an
// inconsistent publication as a whole instead of silently changing its order.
var rankID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`)

func popular(p *snapshot) (transfer, error) {
	seen := make(map[string]bool, len(p.Rank))
	for _, id := range p.Hidden {
		seen[id] = true
	}
	for _, id := range p.Rank {
		if seen[id] || !rankID.MatchString(id) {
			return transfer{}, unavailable
		}
		seen[id] = true
	}
	body, err := json.Marshal(p.Rank)
	return transfer{body: body}, err
}
