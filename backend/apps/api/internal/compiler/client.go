// Package compiler sends untrusted studio text to a dedicated local Node process.
package compiler

import (
	"bufio"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"time"
	"unicode/utf8"
)

const (
	queueSize = 2
	timeout   = 5 * time.Second
)

var (
	ErrBusy        = errors.New("compiler busy")
	ErrTimeout     = errors.New("compiler timed out")
	ErrInvalid     = errors.New("invalid compiler input")
	ErrUnavailable = errors.New("compiler unavailable")
)

// Artifact contains untrusted text. The API must never evaluate it.
type Artifact struct {
	Code   string `json:"code"`
	Styles string `json:"styles"`
}

// Client allows one exchange at a time. The active slot also protects worker
// replacement, so a cancelled request cannot interfere with the next one.
type Client struct {
	ctx      context.Context
	cancel   context.CancelFunc
	node     string
	script   string
	admitted chan struct{}
	active   chan struct{}
	worker   *worker
}

// New starts the compiler from a trusted absolute script path. The parent
// context controls its lifetime. The caller should also defer Close.
func New(ctx context.Context, script string) (*Client, error) {
	if !filepath.IsAbs(script) {
		return nil, ErrInvalid
	}
	info, err := os.Stat(script)
	if err != nil || !info.Mode().IsRegular() {
		return nil, ErrUnavailable
	}
	node, err := exec.LookPath("node")
	if err != nil || !filepath.IsAbs(node) {
		return nil, ErrUnavailable
	}
	lifetime, cancel := context.WithCancel(ctx)
	c := &Client{
		ctx: lifetime, cancel: cancel, node: node, script: script,
		admitted: make(chan struct{}, 1+queueSize), active: make(chan struct{}, 1),
	}
	if err := c.ensureWorker(); err != nil {
		cancel()
		return nil, err
	}
	return c, nil
}

// Close interrupts pending calls and waits for the worker to be reaped.
func (c *Client) Close() error {
	c.cancel()
	c.active <- struct{}{}
	defer func() { <-c.active }()
	if c.worker != nil {
		<-c.worker.done
		c.worker = nil
	}
	return nil
}

// Compile includes queue time in the deadline. A diagnostic maps to ErrInvalid.
// The caller retains ownership of authorization and revision freshness checks.
func (c *Client) Compile(ctx context.Context, revision int64, source string) (Artifact, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	if err := c.status(ctx); err != nil {
		return Artifact{}, err
	}
	if !positive(revision) || len(source) == 0 || len(source) > maxSource {
		return Artifact{}, ErrInvalid
	}
	select {
	case c.admitted <- struct{}{}:
		defer func() { <-c.admitted }()
	default:
		return Artifact{}, ErrBusy
	}
	select {
	case c.active <- struct{}{}:
		defer func() { <-c.active }()
	case <-ctx.Done():
		return Artifact{}, c.status(ctx)
	case <-c.ctx.Done():
		return Artifact{}, ErrUnavailable
	}
	if err := c.status(ctx); err != nil {
		return Artifact{}, err
	}
	if !utf8.ValidString(source) {
		return Artifact{}, ErrInvalid
	}
	id := rand.Text()
	deadline, _ := ctx.Deadline()
	line, err := compileFrame(id, revision, deadline.UnixMilli(), source)
	if err != nil {
		return Artifact{}, err
	}
	if err := c.ensureWorker(); err != nil {
		return Artifact{}, err
	}
	if err := c.status(ctx); err != nil {
		return Artifact{}, err
	}

	// With just one in-flight request, terminating the process on cancellation
	// also interrupts a blocked stdin write. No late result can cross sessions.
	w := c.worker
	stop := context.AfterFunc(ctx, w.kill)
	artifact, err := w.exchange(line, id, revision)
	if !stop() || err == ErrUnavailable {
		w.kill()
		<-w.done
		c.worker = nil
	}
	if status := c.status(ctx); status != nil {
		return Artifact{}, status
	}
	return artifact, err
}

func (c *Client) status(ctx context.Context) error {
	if c.ctx.Err() != nil {
		return ErrUnavailable
	}
	if ctx.Err() == context.Canceled {
		return context.Canceled
	}
	if deadline, _ := ctx.Deadline(); ctx.Err() != nil || time.Now().UnixMilli() >= deadline.UnixMilli() {
		return ErrTimeout
	}
	return nil
}

type worker struct {
	process *os.Process
	in      io.Writer
	out     *bufio.Reader
	done    chan struct{}
}

func (c *Client) ensureWorker() error {
	if c.worker != nil {
		select {
		case <-c.worker.done:
			c.worker = nil
		default:
			return nil
		}
	}
	cmd := exec.CommandContext(c.ctx, c.node, "--", c.script)
	cmd.Dir = filepath.Dir(c.script)
	// Non-nil, empty allowlist. os/exec adds only SYSTEMROOT on Windows.
	// Keep stderr disconnected so neither source nor diagnostics enter logs.
	cmd.Env = []string{}
	out, childOut, err := os.Pipe()
	if err != nil {
		return ErrUnavailable
	}
	defer childOut.Close()
	cmd.Stdout = childOut
	in, err := cmd.StdinPipe()
	if err != nil || cmd.Start() != nil {
		out.Close()
		return ErrUnavailable
	}
	w := &worker{
		process: cmd.Process, in: in, out: bufio.NewReaderSize(out, maxResponse+1),
		done: make(chan struct{}),
	}
	c.worker = w
	// Reap even an idle child immediately. Own the stdout pipe so Wait does
	// not race a read on Cmd.StdoutPipe. Worker exit ends the session.
	go func() {
		_ = cmd.Wait()
		_ = out.Close()
		close(w.done)
	}()
	return nil
}

func (w *worker) kill() {
	_ = w.process.Kill()
}

func (w *worker) exchange(line []byte, id string, revision int64) (Artifact, error) {
	if _, err := w.in.Write(line); err != nil {
		return Artifact{}, ErrUnavailable
	}
	result, err := w.out.ReadSlice('\n')
	if err != nil {
		return Artifact{}, ErrUnavailable
	}
	return parseResult(result, id, revision)
}
