"""Exercise live catalog cards and manual device previews on a temporary synthetic site."""
import argparse
import runpy
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

site = runpy.run_path(str(Path(__file__).with_name("verify-browser.py")))
GRID = "/components?group=glass"
FRAME = "iframe[data-swan-card]"
POPUP = '[role=menu], [role=dialog], [role=listbox], [data-glass-toast]'


def browse(page):
    site["open_page"](page, GRID)
    expect(page.locator('article[data-id="switch"] img[data-glass-poster]')).to_be_attached()
    expect(page.locator(FRAME)).to_have_count(0)
    page.evaluate("""() => {
        window.probe = {esc: 0, moved: 0, peak: 0}
        addEventListener('keydown', e => {
            if (!e.isTrusted && e.key === 'Escape') probe.esc++
        }, true)
        addEventListener('focusin', e => {
            if (probe.anchor && e.target !== probe.anchor) probe.moved++
        }, true)
        new MutationObserver(() => {
            probe.peak = Math.max(probe.peak, document.querySelectorAll('iframe[data-swan-card]').length)
        }).observe(document.body, {childList:true, subtree:true})
    }""")


def center(page, slug):
    page.mouse.move(3, 3)
    item = page.locator(f'article[data-id="{slug}"]')
    item.evaluate("el => el.scrollIntoView({block:'center', behavior:'instant'})")
    expect(item.locator("[data-glass-poster]")).to_be_attached()
    return item


def play(page, slug):
    item = center(page, slug)
    page.evaluate("""() => {
        probe.anchor = null
        document.querySelector('[role="search"] input').focus({preventScroll:true})
        probe.anchor = document.activeElement
        probe.moved = 0
    }""")
    item.hover(position={"x": 65, "y": 65})
    frame = item.locator(FRAME)
    expect(frame).to_be_visible()
    expect(item.locator('.sw-playing[data-phase="ready"]')).to_be_visible(timeout=15000)
    assert frame.evaluate("""frame =>
        !!(frame.contentDocument.documentElement.inert && frame.closest('[inert]') && frame.title)
    """)
    return frame.content_frame


def leave(page):
    assert page.evaluate("""() => probe.peak === 1 && !probe.esc && !probe.moved &&
        document.activeElement === probe.anchor && !document.documentElement.hasAttribute('data-sweep')""")
    page.mouse.move(3, 3)
    expect(page.locator(FRAME)).to_have_count(0)


def verify_cards(page):
    browse(page)
    writes = []
    page.on("request", lambda r: writes.append(r.method) if
            r.method not in ("GET", "HEAD") or urlsplit(r.url).path.startswith("/api/") else None)
    switch = play(page, "switch").locator('[role="switch"]').first
    expect(switch).to_be_visible()
    first = switch.get_attribute("aria-checked")
    expect(switch).not_to_have_attribute("aria-checked", first, timeout=6000)
    leave(page)
    # Moving away immediately cancels the pending preview.
    page.evaluate("probe.peak = 0")
    center(page, "checkbox").hover(position={"x": 65, "y": 65})
    page.mouse.move(3, 3)
    page.wait_for_timeout(520)
    assert page.evaluate("probe.peak") == 0
    for slug in ["menu", "dropdown-menu", "popover", "dialog", "select", "toast"]:
        frame = play(page, slug)
        panel = frame.locator(POPUP).first
        expect(panel).to_be_visible(timeout=7000)
        # Ignore the opening spring, then check the settled panel, not just
        # the iframe border. A centered menu must not lose its top item.
        page.wait_for_timeout(470)
        assert panel.evaluate("""el => {
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 &&
                r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
        }"""), slug
        expect(page.locator('dialog[open], [role=dialog], [data-glass-toast]')).to_have_count(0)
        leave(page)
    thumb = play(page, "slide-to-confirm").locator('[role="slider"]')
    expect(thumb).to_have_attribute("data-state", "success", timeout=11000)
    leave(page)
    assert not writes, "a demo made a business request"
    field = page.locator('[role="search"] input').first
    field.fill("按钮")
    play(page, "button-group")
    page.wait_for_timeout(2600)
    expect(field).to_have_value("按钮")
    leave(page)
    print("PASS first hover, cancellation, overlay bounds, focus, slide and search")


def verify_keyboard(page):
    browse(page)
    item = center(page, "checkbox")
    item.locator("h3 a").focus()
    page.keyboard.press("Tab")
    assert item.evaluate("el => el.contains(document.activeElement)")
    expect(item.locator(FRAME)).to_have_count(1)
    page.keyboard.press("Escape")
    expect(page.locator(FRAME)).to_have_count(0)
    page.emulate_media(reduced_motion="reduce")
    center(page, "switch").hover(position={"x": 60, "y": 60})
    page.wait_for_timeout(600)
    expect(page.locator(FRAME)).to_have_count(0)
    print("PASS keyboard, Escape and reduced motion")


def verify_device(page):
    site["open_page"](page, "/components/switch")
    phone = page.locator('.sw-width [role="radio"]').last
    phone.click()
    device = page.locator('iframe[data-swan-device]')
    expect(device).to_be_visible()
    expect(page.locator(FRAME)).to_have_count(0)
    control = device.content_frame.locator('[role="switch"]').first
    expect(control).to_be_visible(timeout=15000)
    initial = control.get_attribute("aria-checked")
    page.wait_for_timeout(1500)
    expect(control).to_have_attribute("aria-checked", initial)
    control.click()
    expect(control).not_to_have_attribute("aria-checked", initial)
    page.locator('.sw-width [role="radio"]').first.click()
    expect(device).to_have_count(0)
    print("PASS device preview stays manual and interactive")


def run(name):
    with site["fixture"]() as origin, sync_playwright() as pw:
        options = {"headless": True, "proxy": {"server": "http://127.0.0.1:9", "bypass": "127.0.0.1"}}
        if name == "chromium":
            options["args"] = ["--disable-background-networking",
                               "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
        with getattr(pw, name).launch(**options) as browser:
            errors = []
            print("Testing", name, browser.version)
            for check in (verify_cards, verify_keyboard, verify_device):
                page = site["new_page"](browser, origin, errors, dark=check == verify_keyboard)
                page.emulate_media(reduced_motion="no-preference")
                check(page)
                page.context.close()
            assert not errors, errors
    print("PASS", name, "and fixture shutdown")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=["chromium", "firefox", "webkit"], default="chromium")
    run(parser.parse_args().browser)
