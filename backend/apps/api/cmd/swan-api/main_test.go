package main

import (
	"net"
	"testing"
)

func TestRunRejectsInvalidOrUnavailableAddress(t *testing.T) {
	t.Setenv("SWAN_API_LISTEN", ":77")
	t.Setenv("SWAN_API_PROBE_TIMEOUT", "500ms")
	t.Setenv("SWAN_API_DRAIN_TIMEOUT", "1s")
	if run() {
		t.Fatal("invalid address was accepted")
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	t.Setenv("SWAN_API_LISTEN", ln.Addr().String())
	if run() {
		t.Fatal("listener is in use")
	}
}
