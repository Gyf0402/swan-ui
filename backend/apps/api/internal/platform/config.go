package platform

import (
	"errors"
	"net"
	"strconv"
	"time"
)

type Config struct {
	Address       string
	BodyBytes     int64
	HeaderTimeout time.Duration
	ReadTimeout   time.Duration
	WriteTimeout  time.Duration
	IdleTimeout   time.Duration
	ProbeTimeout  time.Duration
	DrainTimeout  time.Duration
}

// Only the listener and probe/drain policy are configurable at this stage.
func Load(get func(string) string) (Config, error) {
	c := Config{
		Address: "127.0.0.1:4288", BodyBytes: 16 << 10,
		HeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second,
		WriteTimeout: 10 * time.Second, IdleTimeout: 30 * time.Second,
		ProbeTimeout: 500 * time.Millisecond, DrainTimeout: 8 * time.Second,
	}
	if v := get("SWAN_API_LISTEN"); v != "" {
		c.Address = v
	}
	for key, dest := range map[string]*time.Duration{
		"SWAN_API_PROBE_TIMEOUT": &c.ProbeTimeout, "SWAN_API_DRAIN_TIMEOUT": &c.DrainTimeout,
	} {
		if value := get(key); value != "" {
			d, err := time.ParseDuration(value)
			if err != nil {
				return Config{}, errors.New("invalid duration for " + key)
			}
			*dest = d
		}
	}
	return c, c.validate()
}

func (c Config) validate() error {
	host, port, err := net.SplitHostPort(c.Address)
	p, e := strconv.ParseUint(port, 10, 16)
	if err != nil || e != nil || !net.ParseIP(host).IsLoopback() || strconv.FormatUint(p, 10) != port {
		return errors.New("expected a numeric loopback address and port")
	}
	if c.BodyBytes <= 0 || c.BodyBytes > 1<<20 {
		return errors.New("invalid request body budget")
	}
	if c.HeaderTimeout <= 0 || c.ReadTimeout < c.HeaderTimeout || c.WriteTimeout <= c.ReadTimeout || c.IdleTimeout <= 0 ||
		c.ProbeTimeout <= 0 || c.ProbeTimeout >= c.WriteTimeout-c.ReadTimeout ||
		c.DrainTimeout <= 0 || c.DrainTimeout > time.Minute {
		return errors.New("invalid server timeout policy")
	}
	return nil
}
