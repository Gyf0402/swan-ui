"""Exercise only the disposable site started by this script, with headless Chromium.

Run after the frontend build. --screenshots keeps public, signed-out views only.
"""
import argparse
import os
import re
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[3]
LOCALES = {
    "zh": ("组件库", "下一页"),
    "en": ("Components", "Next"),
    "ko": ("컴포넌트", "다음"),
    "ja": ("コンポーネント", "次へ"),
    "tr": ("Bileşenler", "Sonraki"),
}
CARDS = ".sw-gallery .sw-body > .sw-grid > article[data-id]"
INVALID = "/api/gallery?page=0"
DETAIL = "/components/switch"


@contextmanager
def fixture():
    """Accept a single loopback origin from our own child. Drain logs without replaying them."""
    allowed = set("path pathext systemroot windir comspec home userprofile appdata localappdata "
                  "temp tmp tmpdir gopath gomodcache gocache".split())
    child = subprocess.Popen(
        ["node", "backend/tools/fixture/run.mjs", "--site"], cwd=ROOT,
        env={k: v for k, v in os.environ.items() if k.lower() in allowed},
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    ready = Queue()

    def read_output():
        for line in child.stdout:
            match = re.fullmatch(rb"SWAN_SITE_URL=(http://127\.0\.0\.1:([1-9][0-9]{3,4}))", line.rstrip(b"\r\n"))
            if match and 1024 <= int(match[2]) <= 65535:
                ready.put(match[1].decode("ascii"))
        ready.put(None)

    output = Thread(target=read_output, daemon=True)
    output.start()
    origin = None
    try:
        try:
            origin = ready.get(timeout=180)
        except Empty:
            raise RuntimeError("Local site did not report readiness within three minutes") from None
        if not origin or child.poll() is not None:
            raise RuntimeError("Local site failed to start. Check the frontend build and fixture prerequisites.")
        yield origin
    finally:
        # Enter lets the fixture stop the HTTP servers and remove the temporary databases.
        try:
            child.stdin.write(b"\n")
            child.stdin.close()
        except BrokenPipeError:
            pass
        status = child.wait(timeout=90)
        output.join(timeout=5)
        child.stdout.close()
        if status and origin:
            raise RuntimeError("Local site fixture exited unsuccessfully")


def new_page(browser, origin, errors, *, mobile=False, dark=False):
    context = browser.new_context(
        base_url=origin, accept_downloads=False, reduced_motion="reduce",
        viewport={"width": 390, "height": 844} if mobile else {"width": 1440, "height": 960},
        is_mobile=mobile, has_touch=mobile, color_scheme="dark" if dark else "light",
    )
    context.set_default_timeout(15000)

    def local_only(route):
        if route.request.url.startswith(origin + "/"):
            return route.continue_()
        errors.append("blocked off-site request")
        route.abort()

    def block_socket(socket):
        errors.append("blocked websocket")
        socket.close()

    expected = {(origin + INVALID, 400), (origin + DETAIL, 404)}

    def response_status(response):
        if response.status >= 400 and (response.url, response.status) not in expected:
            errors.append(f"unexpected {response.status} on {response.request.resource_type}")

    def browser_error(event):
        # Error text and stacks can contain request data. Only report the type and React code.
        react = re.search(r"Minified React error #([0-9]+)", event.error.message)
        name = event.error.name
        label = name if re.fullmatch("[a-zA-Z]{1,32}", name) else "error"
        errors.append("React #" + react[1] if react else "browser " + label)

    # Playwright's service_workers="block" reads navigator.serviceWorker even in opaque
    # sandboxed previews, which throws SecurityError. Block registration at its prototype.
    context.add_init_script("""if (globalThis.ServiceWorkerContainer) {
        Object.defineProperty(ServiceWorkerContainer.prototype, "register", {
            value: async () => { throw new Error("Service workers disabled for the local fixture") }
        })
    }""")
    context.on("serviceworker", lambda _: errors.append("unexpected service worker"))
    context.route("**/*", local_only)
    context.route_web_socket("**/*", block_socket)
    context.on("response", response_status)
    context.on("weberror", browser_error)
    return context.new_page()


def open_page(page, path, status=200):
    response = page.goto(path, wait_until="domcontentloaded")
    assert response and response.status == status, path
    assert response.header_value("x-swan-handler") == "node", path


def layout(page, theme):
    expect(page.locator("html")).to_have_attribute("data-theme", theme)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "horizontal overflow"


def check_go(response, status=200):
    assert response.status == status, response.status
    assert response.header_value("x-swan-handler") == "go", "expected Go handler"
    assert "application/json" in response.header_value("content-type")
    return response.json()


def home(page, shots):
    with page.expect_response("/api/publication") as publication:
        open_page(page, "/")
    expect(page.locator('head meta[name="swan-site-demo"]')).to_have_attribute("content", "1")
    assert publication.value.json()["demo"] is True, "missing demo mode"
    expect(page.locator(".home-hero h1")).to_contain_text("从一个按钮")
    expect(page.locator("html[data-entered]")).to_have_count(1)
    layout(page, "light")
    if shots:
        page.screenshot(path=shots / "home.png", animations="disabled")
    # The public roadmap has no UI caller. Use the browser's guarded origin without credentials.
    for path, status in (("/api/roadmap", 200), (INVALID, 400)):
        with page.expect_response(path) as info:
            page.evaluate("""async path => {
                const result = await fetch(path, {credentials:'omit', redirect:'error',
                                                  signal:AbortSignal.timeout(10000)})
                await result.arrayBuffer()
            }""", path)
        body = check_go(info.value, status)
        if status == 200:
            assert isinstance(body, list) and body
            assert all(set(row) == {"name", "status"} and row["name"].strip()
                       and row["status"] in {"active", "planned", "done"} for row in body)
        else:
            assert set(body) == {"error"} and body["error"]
    print("PASS home, demo mode, Go roadmap and invalid gallery page")


def gallery_response(number):
    def matches(response):
        url = urlsplit(response.url)
        query = parse_qs(url.query)
        return (url.path == "/api/gallery" and query.get("page") == [str(number)]
                and query.get("group") == ["all"] and query.get("sort") == ["featured"])
    return matches


def check_cards(page, response, number):
    data = check_go(response)
    ids = [row["id"] for row in data["items"]]
    assert data["page"] == number and len(set(ids)) == len(ids) > 0
    assert len(ids) == min(24, data["total"] - (number - 1) * 24)
    # A failed browse can silently fall back to the frontend's own catalog.
    cards = page.locator(CARDS)
    expect(cards.first).to_have_attribute("data-id", ids[0])
    expect(cards.first).to_be_visible()
    expect(cards).to_have_count(len(ids))
    assert cards.evaluate_all("rows => rows.map(card => card.dataset.id)") == ids
    return data, set(ids)


def catalog(page, locale, shots):
    heading, next_label = LOCALES[locale]
    # Listen before opening the first page. The UI can prefetch page two before the click.
    with page.expect_response(gallery_response(2)) as second:
        with page.expect_response(gallery_response(1)) as first:
            if locale == "zh":
                page.locator(".home-slide [role=slider]").press("End")
            else:
                open_page(page, f"/{locale}/components")
        expect(page.locator("html")).to_have_attribute("lang", locale)
        expect(page.locator(".sw-gallery h1")).to_have_text(heading)
        one, ids = check_cards(page, first.value, 1)
        layout(page, "light" if locale == "zh" else "dark")
        if shots:
            page.screenshot(path=shots / f"catalog-{locale}.png", animations="disabled")
        page.locator(".sw-pages").get_by_role("button", name=next_label, exact=True).click()
    expect(page).to_have_url(re.compile(r"[?&]page=2(?:&|$)"))
    two, following = check_cards(page, second.value, 2)
    assert ids.isdisjoint(following) and one["total"] == two["total"] >= len(ids) + len(following)
    assert one["revision"] == two["revision"]
    layout(page, "light" if locale == "zh" else "dark")
    print(f"PASS {locale} Go catalog and next page")


def popular_search(page, locale):
    prefix = "" if locale == "zh" else "/" + locale
    with page.expect_response("/api/popular") as reply:
        open_page(page, prefix + "/components?q=button&group=glass&sort=popular")
    response = reply.value
    rank = check_go(response)
    assert response.header_value("cache-control") == "no-store"
    assert isinstance(rank, list) and rank and all(isinstance(item, str) for item in rank)
    assert len(set(rank)) == len(rank) and "button" in rank
    expect(page.locator(CARDS + '[data-id="button"]')).to_be_visible()
    expect(page).to_have_url(re.compile(r"[?&]sort=popular(?:&|$)"))
    page.wait_for_function("""({selector, rank}) => {
        const ids = Array.from(document.querySelectorAll(selector), el => el.dataset.id);
        const order = ids.map(id => rank.includes(id) ? rank.indexOf(id) : rank.length);
        return ids.includes('button') && order.every((value,i) => !i || value >= order[i-1]);
    }""", arg={"selector": CARDS, "rank": rank})
    assert page.locator(CARDS).count() <= 24
    layout(page, "light" if locale == "zh" else "dark")
    print(f"PASS {locale} search uses Go public rank and displays matching cards")


def ai_search(page, published, *, retry=False):
    # Drop a single overview request in this page only, then use the real retry control.
    if retry:
        page.route("/api/ai/overview", lambda route: route.abort(), times=1)
    open_page(page, "/docs/ai")
    if retry:
        page.locator(".sai-error").get_by_role("button").click()
    expect(page.locator(".sai-sources button").first).to_be_visible()
    with page.expect_response("**/api/ai/search?*") as result:
        page.locator(".sai-directory input").fill("switch")
    assert result.value.status == 200 and result.value.header_value("x-swan-handler") == "node"
    assert any(row["id"] == "switch" for row in result.value.json()["items"]) == published
    results = page.locator(".sai-results")
    expect(results).to_have_attribute("aria-busy", "false")
    expect(results.locator('a[href$="/switch"]')).to_have_count(int(published))
    if retry:
        page.locator(".ai-studio-shell").scroll_into_view_if_needed()
        expect(page.get_by_test_id("ai-delivery-studio")).to_be_visible()


def setup_feedback(page):
    # Keep the clipboard entirely in memory, even when the test fails.
    page.evaluate("""() => {
        window.writes = []
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
            writeText: () => new Promise((resolve, reject) => writes.push({resolve, reject})),
        }})
    }""")
    page.locator(".sai-debug").click()
    setup = page.locator(".sai-config")
    copy = setup.locator(".sai-config-copy")
    status = setup.locator('[role="status"]')
    copy.click()
    page.evaluate("writes[0].resolve()")
    expect(status).not_to_have_text("")
    page.evaluate("""() => {
        const setup = document.querySelector('.sai-config')
        window.stale = false
        new MutationObserver(() => {
            if (setup.querySelector('pre').textContent.includes('mcpServers') &&
                setup.querySelector('[role=status]').textContent) stale = true
        }).observe(setup, {childList:true, subtree:true, characterData:true})
    }""")
    codex = setup.get_by_role("radio", name="Codex")
    cursor = setup.get_by_role("radio", name="Cursor")
    codex.focus()
    page.keyboard.press("ArrowRight")
    expect(cursor).to_be_focused()
    expect(status).to_have_text("")
    assert not page.evaluate("stale"), "stale copy result on first Cursor render"
    copy.click()
    codex.click()
    page.evaluate("writes[1].reject(new Error('simulated'))")
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    expect(status).to_have_text("")
    page.evaluate("delete navigator.clipboard")


def submit(page, control, path, method="POST"):
    with page.expect_response(lambda r: urlsplit(r.url).path == path and r.request.method == method) as info:
        control.click()
    assert info.value.ok and info.value.header_value("x-swan-handler") == "node", f"{method} {path} failed"


def logout(page, profile):
    page.locator(profile).click()
    submit(page, page.get_by_role("menuitem", name="退出登录", exact=True), "/api/logout")


def creator(page):
    open_page(page, "/dashboard?lang=zh#saved")
    submit(page, page.get_by_role("button", name="体验创作者工作台", exact=True), "/api/login")
    expect(page.locator(".ws-me h1")).to_have_text("演示创作者")
    layout(page, "light")
    page.locator(".ws-theme").click()
    layout(page, "dark")
    with page.expect_response(gallery_response(1)) as first:
        page.locator('.ws-top a[href="/components"]').click()
    check_cards(page, first.value, 1)
    dashboard = page.get_by_role("button", name="工作台", exact=True)
    expect(dashboard).to_be_visible()
    bookmark = page.locator('article[data-id="switch"] .sw-caption button[aria-pressed]')
    expect(bookmark).to_have_attribute("aria-pressed", "false")
    submit(page, bookmark, "/api/state", "PATCH")
    expect(bookmark).to_have_attribute("aria-pressed", "true")
    dashboard.click()
    expect(page).to_have_url("/dashboard")
    saved = page.locator('.ws-collection article[data-id="switch"]')
    expect(saved).to_be_visible()
    layout(page, "dark")
    submit(page, saved.locator('button[aria-pressed=true]'), "/api/desk", "PATCH")
    expect(saved).to_have_count(0)
    logout(page, ".ws-user")
    expect(page.get_by_role("button", name="登录", exact=True)).to_be_visible()
    print("PASS creator demo, theme switch, save, persisted workspace, unsave and logout")


def check_detail(page, published, name):
    if not published:
        # JS stays enabled. Let the router hydrate the 404 at the original URL.
        open_page(page, DETAIL, 404)
        page.bring_to_front()
        page.wait_for_load_state("load")
        expect(page.locator("main[data-not-found]")).to_be_visible()
        # wait_for_function's dynamic eval is denied by the standalone document's CSP.
        assert page.evaluate("""async () => {
            const deadline = performance.now() + 15000
            while (window.$_TSR && performance.now() < deadline)
                await new Promise(resolve => setTimeout(resolve, 50))
            return !window.$_TSR
        }"""), "404 hydration did not finish"
        expect(page).to_have_url(DETAIL)
        page.locator("main[data-not-found]").get_by_role("link").click()
        expect(page.locator(".home-hero h1")).to_be_visible()
        return
    with page.expect_response("/api/publication"):
        open_page(page, DETAIL)
    expect(page.locator(".sw-detail h1")).to_have_text(name)
    with page.expect_response(gallery_response(1)) as first:
        page.locator('.sw-content > a[href="/components"]').click()
    _, ids = check_cards(page, first.value, 1)
    assert "switch" in ids


def folded_navigation(admin):
    def visible_focus(link):
        expect(link).to_be_focused()
        expect(link).to_be_in_viewport(ratio=1)
        assert link.evaluate("""link => {
            const menu = link.closest('nav').getBoundingClientRect()
            const row = link.getBoundingClientRect()
            const style = getComputedStyle(link)
            const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
            return row.top - ring >= menu.top && row.bottom + ring <= menu.bottom
        }"""), "menu link or focus ring clipped"

    current = admin.locator('#ops-navigation a[href="#settings"]')
    current.click()
    expect(admin.locator(".ops-config")).to_be_visible()
    desktop = admin.viewport_size
    try:
        admin.set_viewport_size({"width": 768, "height": 320})
        trigger = admin.get_by_role("button", name="展开菜单", exact=True)
        trigger.focus()
        offset = admin.evaluate("() => { scrollTo({top: 120, behavior: 'instant'}); return scrollY }")
        assert offset > 0
        admin.keyboard.press("Enter")
        visible_focus(current)
        assert admin.evaluate("scrollY") == offset
        admin.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        assert admin.evaluate("scrollY") == offset, "closing the menu moved the page"

        # After rotation, reveal the focused link without returning to the current page.
        admin.set_viewport_size({"width": 390, "height": 844})
        admin.keyboard.press("Space")
        expect(current).to_be_focused()
        # Select a different row. The last two links share one grid row.
        for _ in range(4):
            admin.keyboard.press("Shift+Tab")
        middle = admin.locator('#ops-navigation a[href="#quality"]')
        visible_focus(middle)
        admin.set_viewport_size({"width": 667, "height": 220})
        visible_focus(middle)
        assert admin.evaluate("scrollY") == offset
        # Repeated tiny resizes used to move the document up one pixel each.
        admin.set_viewport_size({"width": 667, "height": 320})
        for _ in range(5):
            admin.keyboard.press("Shift+Tab")
        first = admin.locator('#ops-navigation a[href="#overview"]')
        visible_focus(first)
        for height in (319, 318, 317, 312):
            admin.set_viewport_size({"width": 667, "height": height})
            admin.evaluate("() => new Promise(resolve => requestAnimationFrame(resolve))")
            visible_focus(first)
            assert admin.evaluate("scrollY") == offset, "resizing moved the page"
        admin.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        assert admin.evaluate("scrollY") == offset
    finally:
        admin.set_viewport_size(desktop)


def publication(admin, visitor):
    open_page(admin, "/admin")
    submit(admin, admin.get_by_role("button", name="以演示站长身份体验"), "/api/login")
    expect(admin.locator(".ops-profile-name")).to_have_text("演示站长")
    expect(admin.locator(".ops-demo")).to_have_text("演示环境")
    search = admin.locator(".ops-grid-search input")

    # Split the browser's text edit from its input event so the initial rows
    # arrive between them, without depending on response or typing speed.
    def before_rows(route):
        assert route.request.method == "GET"
        search.evaluate("el => { el.focus(); el.setRangeText('s', 0, 0, 'end') }")
        route.continue_()

    admin.route("/api/admin/resources?*", before_rows, times=1)
    admin.locator('#ops-navigation a[href="#resources"]').click()
    expect(admin.get_by_role("table", name="资源", exact=True)).to_be_visible()
    expect(search).to_have_value("s")
    expect(search).to_be_focused()
    search.dispatch_event("input")
    with admin.expect_response("**/api/admin/resources?*q=switch*"):
        search.press_sequentially("witch")
    expect(search).to_have_value("switch")
    name = admin.locator('.ops-grid-id a[href="/components/switch"] strong').inner_text()
    row = admin.locator("tbody tr").filter(has=admin.get_by_text(name, exact=True))
    for published in (False, True):
        action, reverse = ("上架", "下架") if published else ("下架", "上架")
        row.get_by_role("button", name=action, exact=True).click()
        confirm = admin.get_by_role("button", name="确认" + action, exact=True)
        submit(admin, confirm, "/api/admin/resources", "PATCH")
        expect(row.get_by_role("button", name=reverse, exact=True)).to_be_visible()
        with visitor.expect_response(gallery_response(1)) as first:
            open_page(visitor, "/components")
        data, ids = check_cards(visitor, first.value, 1)
        assert ("switch" in ids) == published
        if published:
            assert data["total"] == hidden_total + 1 and data["revision"] > hidden_revision
        else:
            hidden_total, hidden_revision = data["total"], data["revision"]
        ai_search(visitor, published)
        check_detail(visitor, published, name)
    folded_navigation(admin)
    logout(admin, ".ops-profile")
    expect(admin.get_by_role("button", name="以演示站长身份体验")).to_be_visible()
    print("PASS operator demo, unpublish and restore across Go catalog, AI search and public detail")


def run(origin, shots):
    errors = []
    with sync_playwright() as playwright, playwright.chromium.launch(
        headless=True,
        # Deny redirects outside this exact port as well as ordinary route interceptions.
        args=["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
              "--proxy-server=http://blocked.invalid", f"--proxy-bypass-list=<-loopback>;{origin}"],
    ) as browser:
        visitor = new_page(browser, origin, errors)
        home(visitor, shots)
        catalog(visitor, "zh", shots)
        popular_search(visitor, "zh")
        for locale in ("en", "ko", "ja", "tr"):
            mobile = new_page(browser, origin, errors, mobile=True, dark=True)
            catalog(mobile, locale, shots)
            popular_search(mobile, locale)
            mobile.context.close()
        ai_search(visitor, True, retry=True)
        setup_feedback(visitor)
        print("PASS AI search and retry after an interrupted request")
        author = new_page(browser, origin, errors)
        creator(author)
        author.context.close()
        operator = new_page(browser, origin, errors)
        publication(operator, visitor)
        operator.context.close()
        visitor.context.close()
    assert not errors, errors


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", action="store_true")
    args = parser.parse_args()
    output = Path(tempfile.mkdtemp(prefix=".tmp-browser-", dir=Path(__file__).parent)) if args.screenshots else None
    if output:
        print("Public screenshots in", output.relative_to(ROOT))
    with fixture() as base:
        print("Started isolated site fixture")
        run(base, output)
    print("PASS browser checks and fixture shutdown")
