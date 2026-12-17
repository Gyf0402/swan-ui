"""Run only the two local synthetic pages. No project, account or URL inputs."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import secrets
import sys
from threading import Thread

from playwright.sync_api import expect, sync_playwright


HERE = Path(__file__).resolve().parent
SESSION = "pilot=synthetic"


class Handler(BaseHTTPRequestHandler):
    timeout = 3

    def log_message(self, *_):
        pass

    def do_GET(self):
        site = self.server
        if self.path not in site.paths or self.headers.get("Host") != site.authority:
            self.send_error(404)
            return
        if site.preview:
            clean = not any(name in self.headers for name in ("Cookie", "Authorization", "Referer"))
        else:
            clean = self.headers.get("Cookie") == SESSION
        site.checks.append(clean)
        nonce = secrets.token_hex(20)
        html = site.template.replace("__NONCE__", nonce).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", site.policy.replace("__NONCE__", nonce))
        self.end_headers()
        self.wfile.write(html)


class Site(ThreadingHTTPServer):
    daemon_threads = False  # server_close joins request handlers, including idle connections.

    def __init__(self, ip, preview=False):
        super().__init__((ip, 0), Handler)
        self.authority = f"{ip}:{self.server_port}"
        self.origin = "http://" + self.authority
        self.preview = preview
        self.paths = ("/",) if preview else ("/review", "/author")
        self.checks = []

    @contextmanager
    def serving(self):
        thread = Thread(target=self.serve_forever, args=(0.05,))
        thread.start()
        try:
            yield
        finally:
            self.shutdown()
            thread.join()


def configure(host, preview):
    host.template = (HERE / "host.html").read_text("utf-8").replace("__PREVIEW__", preview.origin)
    preview.template = (HERE / "preview.html").read_text("utf-8").replace("__HOST__", host.origin)
    base = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'nonce-__NONCE__'; "
    host.policy = base + f"worker-src 'none'; frame-ancestors 'none'; frame-src {preview.origin}"
    preview.policy = base + (
        "connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; "
        f"img-src data:; frame-ancestors {host.origin}"
    )


def check_frame(page, host, preview):
    page.goto(host.origin + "/review")
    expect(page.locator("output")).to_have_text("Awaiting review")
    expect(page.locator("iframe")).to_have_count(0)
    assert not preview.checks
    with page.expect_response(lambda r: r.url.split("#")[0] == preview.origin + "/") as response:
        page.locator("#run").click()
    expect(page.locator("output")).to_have_text("Ready r1")
    element = page.locator("iframe")
    expect(element).to_have_attribute("sandbox", "allow-scripts")
    expect(element).to_have_attribute("referrerpolicy", "no-referrer")
    frame = element.element_handle().content_frame()
    expect(frame.locator("button")).to_be_visible()
    expect(frame.locator("button")).to_have_text("Sample r1")
    assert frame.evaluate("[location.origin, self.origin, document.referrer]") == [preview.origin, "null", ""]
    assert frame.locator("img").evaluate("async img => { await img.decode(); return img.naturalWidth }") == 12
    nonce = frame.locator("script").evaluate("script => script.nonce")
    directives = response.value.header_value("content-security-policy").split("; ")
    assert nonce and set(directives) == {
        "default-src 'none'", "base-uri 'none'", "form-action 'none'", f"script-src 'nonce-{nonce}'",
        "connect-src 'none'", "frame-src 'none'", "worker-src 'none'", "object-src 'none'",
        "img-src data:", f"frame-ancestors {host.origin}",
    }
    # Both samples refer to the temporary preview host. CSP should reject them before routing.
    frame.evaluate("""() => {
      window.blocks = []
      document.addEventListener('securitypolicyviolation', e => blocks.push(e.effectiveDirective))
      new Image().src = '/sample.png'
      fetch('/sample.json').catch(() => {})
    }""")
    frame.wait_for_function("blocks.length >= 2")
    assert sorted(frame.evaluate("blocks")) == ["connect-src", "img-src"]


def track_tasks(page):
    # Observe the browser APIs independently of the host's pending-task variable.
    page.evaluate("""() => {
      const timers = new Set(), handlers = new Set()
      const start = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window)
      const listen = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window)
      window.setTimeout = (fn, delay) => {
        const id = start(() => { timers.delete(id); fn() }, delay)
        timers.add(id)
        return id
      }
      window.clearTimeout = id => { timers.delete(id); clear(id) }
      window.addEventListener = (type, fn, ...args) => {
        if (type === 'message') handlers.add(fn)
        listen(type, fn, ...args)
      }
      window.removeEventListener = (type, fn, ...args) => {
        if (type === 'message') handlers.delete(fn)
        remove(type, fn, ...args)
      }
      window.live = () => [timers.size, handlers.size]
    }""")


def check_messages(page, host):
    page.goto(host.origin + "/author")
    expect(page.locator("output")).to_have_text("Ready r1")
    track_tasks(page)
    old = page.locator("iframe").element_handle().content_frame()
    page.evaluate("edit('hold')")
    expect(page.locator("iframe").first).to_have_attribute("inert", "")
    current = page.locator("iframe").last.element_handle().content_frame()
    expect(current.locator("button")).to_have_text("Sample r2")
    ready = current.evaluate("({...notice, type: 'ready'})")
    stale = old.evaluate("({...notice, type: 'ready'})")
    assert ready["token"] != stale["token"]
    # Use ordinary postMessage delivery. Change one field at a time, including the sending window.
    for sender, message in (
        (old, stale), (old, ready), (page, ready),
        (current, dict(ready, task=stale["task"])),
        (current, dict(ready, revision=stale["revision"])),
        (current, dict(ready, token=stale["token"])),
        (current, dict(ready, channel="other")),
        (current, dict(ready, type="other")),
    ):
        page.evaluate("""() => {
          window.delivered = false
          window.onmessage = () => { window.delivered = true; window.onmessage = null }
        }""")
        sender.evaluate("([msg, origin]) => parent.postMessage(msg, origin)", [message, host.origin])
        page.wait_for_function("window.delivered")
        expect(page.locator("output")).to_have_text("Loading r2")
        assert page.evaluate("live()") == [1, 1]
    current.evaluate("([msg, origin]) => parent.postMessage(msg, origin)", [ready, host.origin])
    expect(page.locator("output")).to_have_text("Ready r2")
    expect(page.locator("iframe")).to_have_count(1)
    expect(current.locator("button")).to_be_visible()
    assert old.is_detached() and page.evaluate("live()") == [0, 0]


def check_recovery(page, preview):
    retry = page.get_by_role("button", name="Retry preview")
    for revision, (scenario, expected) in enumerate((
        ("hold", "Timed out"), ("hold", "Cancelled"),
        ("quota", "Component too large"), ("denied", "Permission required"),
    ), 3):
        requests = len(preview.checks)
        if scenario == "denied":
            page.evaluate("() => { permitted = false; edit() }")
        else:
            page.evaluate("mode => edit(mode)", scenario)
        if scenario == "hold":
            expect(page.frame_locator("iframe").last.locator("button")).to_have_text(f"Sample r{revision}")
            if expected == "Timed out":
                page.clock.fast_forward(12001)
            else:
                page.locator("#cancel").click()
        expect(page.locator("output")).to_have_text(expected)
        expect(page.locator("iframe")).to_have_count(0)
        assert page.evaluate("live()") == [0, 0]
        if scenario == "denied":
            retry.click()
            expect(page.locator("output")).to_have_text(expected)
            expect(page.locator("iframe")).to_have_count(0)
            assert len(preview.checks) == requests
            page.evaluate("permitted = true")
        retry.click()
        expect(page.locator("output")).to_have_text(f"Ready r{revision}")
        expect(page.frame_locator("iframe").locator("button")).to_have_text(f"Sample r{revision}")
        assert page.evaluate("live()") == [0, 0]

    page.evaluate("edit('hold')")
    expect(page.frame_locator("iframe").last.locator("button")).to_have_text("Sample r7")
    assert page.evaluate("live()") == [1, 1]
    page.evaluate("unmount()")
    assert page.evaluate("live()") == [0, 0]
    page.clock.fast_forward(12001)
    expect(page.locator("main, iframe")).to_have_count(0)
    assert len(page.frames) == 1 and page.evaluate("pending === undefined && visible === undefined")


def run(context, host, preview):
    errors = []
    allowed = {site.origin + path for site in (host, preview) for path in site.paths}

    def local_only(route):
        request = route.request
        if request.method == "GET" and request.resource_type == "document" and request.url.split("#")[0] in allowed:
            return route.continue_()
        errors.append("Unexpected request")
        route.abort()

    context.route("**/*", local_only)
    context.set_default_timeout(6000)
    context.add_cookies([{"name": "pilot", "value": "synthetic", "url": host.origin + "/", "httpOnly": True}])
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.install()
    check_frame(page, host, preview)
    check_messages(page, host)
    check_recovery(page, preview)
    assert not errors, errors
    assert len(host.checks) == 2 and all(host.checks)
    assert preview.checks and all(preview.checks)
    assert not context.cookies(preview.origin + "/")
    assert not context.service_workers


def main():
    with Site("127.0.0.1") as host, Site("127.0.0.2", preview=True) as preview:
        configure(host, preview)
        with host.serving(), preview.serving(), sync_playwright() as p:
            with p.chromium.launch(headless=True, chromium_sandbox=True) as browser:
                with browser.new_context() as context:
                    run(context, host, preview)
                    version = browser.version
    assert not browser.is_connected() and host.fileno() == preview.fileno() == -1
    print(f"PASS Chromium {version} | session, sandbox, CSP, messages, recovery, teardown")


if __name__ == "__main__":
    if len(sys.argv) != 1 or not __debug__:
        raise SystemExit("Run python tools/pilot/preview-isolation/run.py without options or arguments.")
    main()
