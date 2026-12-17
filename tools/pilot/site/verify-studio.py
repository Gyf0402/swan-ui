"""Run after the frontend build. Only the script's disposable site and in-memory files are used."""
import os
import runpy
import traceback
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


site = runpy.run_path(str(Path(__file__).with_name("verify-browser.py")))
PREVIEW = "/api/studio/preview"
FRAME = ".wl-live .wl-viewport iframe"
APP = """import Meter from './Meter'
import './meter.css'
export default function App() { return <Meter /> }"""
METER = """import { useState } from 'react'
const label: string = 'Dawn'
export default function Meter() {
  const [count, setCount] = useState(0)
  return <button className="meter" onClick={() => setCount(count + 1)}>{label} {count}</button>
}"""
CSS = ".meter { background-color: rgb(14, 70, 120); color: white; padding: 12px }"


def import_project(page, origin, errors):
    def read_or_preview(route):
        request = route.request
        if request.method == "GET" or (request.method == "POST" and
                                       request.url in (origin + "/api/login", origin + PREVIEW)):
            return route.fallback()  # Keep the shared context's exact-origin check.
        errors.append("unexpected write")
        route.abort()

    page.route("**/*", read_or_preview)
    site["open_page"](page, "/dashboard?lang=zh#saved")
    expect(page.locator('head meta[name="swan-site-demo"]')).to_have_attribute("content", "1")
    site["submit"](page, page.get_by_role("button", name="体验创作者工作台", exact=True), "/api/login")
    expect(page.locator(".ws-me h1")).to_have_text("演示创作者")
    page.locator(".ws-publish").click()  # Opens the empty editor. No save or publication.
    expect(page.locator("#we-snippet")).to_be_empty()
    with page.expect_file_chooser() as chooser:
        page.get_by_role("button", name="导入文件", exact=True).click()
    files = {"Meter.tsx": METER, "meter.css": CSS, "App.tsx": APP}
    with page.expect_response(origin + PREVIEW) as preview:
        chooser.value.set_files([{"name": name, "mimeType": "text/plain", "buffer": code.encode()}
                                 for name, code in files.items()])
    assert preview.value.status == 200 and preview.value.header_value("x-swan-handler") == "node"
    expect(page.locator(".wl-entry bdi")).to_have_text("App.tsx")
    expect(page.locator(".wl-files .wl-file")).to_have_count(len(files))


def preview_button(page, label, color="rgb(14, 70, 120)"):
    revision = page.locator(".wl-versions").get_attribute("data-edit-revision")
    assert revision and revision.isdigit()
    state = page.locator(".wl-live .wl-state")
    expect(state).to_have_attribute("data-stage", "ready", timeout=30000)
    expect(state).to_have_attribute("data-preview-revision", revision)
    expect(page.locator(".wl-older, .wl-diagnostic")).to_have_count(0)
    frame = page.locator(FRAME)
    expect(frame).to_be_visible()
    expect(frame).to_have_attribute("sandbox", "allow-scripts")
    expect(frame).to_have_attribute("referrerpolicy", "no-referrer")
    assert frame.evaluate("el => !el.inert && el.hasAttribute('srcdoc') && !el.hasAttribute('src')")
    button = page.frame_locator(FRAME).get_by_role("button")
    expect(button).to_be_visible()
    assert button.evaluate("() => self.origin === 'null' && location.href === 'about:srcdoc'")
    expect(button).to_have_text(label)
    expect(button).to_have_css("background-color", color)
    return button


def select_file(page, name):
    page.locator(".wl-files").get_by_title(name, exact=True).click()
    return page.get_by_role("textbox", name=name, exact=True)


def repair_syntax(page):
    select_file(page, "Meter.tsx").fill(METER.replace("'Dawn'", ";"))
    select_file(page, "App.tsx")
    diagnostic = page.locator(".wl-diagnostic[role=alert]")
    expect(diagnostic.locator("b")).to_have_text("编译错误", timeout=30000)
    expect(diagnostic.locator("code")).to_have_text("Meter.tsx · 行 2")
    expect(page.locator(FRAME)).to_have_count(0)
    diagnostic.get_by_role("button", name="定位错误").click()
    editor = page.get_by_role("textbox", name="Meter.tsx", exact=True)
    expect(editor).to_be_focused()
    assert editor.evaluate("el => el.value.slice(el.selectionStart, el.selectionEnd) === 'const label: string = ;'")
    editor.fill(METER.replace("Dawn", "Noon"))
    preview_button(page, "Noon 0")


def rapid_edits(page):
    # Delay delivery of one real, decoded result. The next response can overtake it
    # even if the first fetch has already finished before the editor can abort it.
    gate = page.evaluate_handle("""path => {
        const json = Response.prototype.json
        const arrived = Promise.withResolvers(), resume = Promise.withResolvers()
        Response.prototype.json = async function() {
            if (this.url !== location.origin + path) return json.call(this)
            Response.prototype.json = json
            const result = await json.call(this)
            arrived.resolve(this.ok && !!result.token)
            await resume.promise
            return result
        }
        return {ready: arrived.promise, release: resume.resolve}
    }""", PREVIEW)
    editor = page.get_by_role("textbox", name="Meter.tsx", exact=True)
    editor.fill(METER.replace("Dawn", "Afternoon"))
    assert gate.evaluate("""gate => Promise.race([gate.ready,
        new Promise(resolve => setTimeout(() => resolve(false), 30000))])""")
    expect(page.locator(".wl-older")).to_be_visible()
    expect(page.locator(FRAME + "[inert]")).to_have_count(1)
    expect(page.locator(".wl-capture")).to_be_disabled()
    editor.fill(METER.replace("Dawn", "Dusk"))
    select_file(page, "meter.css").fill(CSS.replace("14, 70, 120", "90, 34, 123"))
    select_file(page, "Meter.tsx").fill(METER.replace("Dawn", "Night"))
    color = "rgb(90, 34, 123)"
    preview_button(page, "Night 0", color).click()
    preview_button(page, "Night 1", color)
    gate.evaluate("""async gate => {
        gate.release()
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }""")
    gate.dispose()
    # An obsolete frame, or even a remount of the latest one, would lose the click.
    preview_button(page, "Night 1", color)


def run(origin):
    errors = []
    with sync_playwright() as playwright, playwright.chromium.launch(
        headless=True,
        args=["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
              "--proxy-server=http://blocked.invalid", f"--proxy-bypass-list=<-loopback>;{origin}"],
    ) as browser:
        for mobile in (False, True):
            page = site["new_page"](browser, origin, errors, mobile=mobile)
            try:
                import_project(page, origin, errors)
                preview_button(page, "Dawn 0").click()
                preview_button(page, "Dawn 1")
                site["layout"](page, "light")
                print("PASS", "mobile" if mobile else "desktop", "creator import, TSX dependency, CSS and interaction")
                if not mobile:
                    repair_syntax(page)
                    print("PASS syntax error, source selection and recovery")
                    rapid_edits(page)
                    print("PASS rapid edits and out-of-order preview completion")
            finally:
                page.context.close()
            assert not errors


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    for key in ("DEBUG", "DEBUG_FILE", "PWDEBUG"):
        os.environ.pop(key, None)
    try:
        with site["fixture"]() as base:
            run(base)
    except Exception as error:
        # Playwright assertion details may contain source, rendered markup or session data.
        line = [frame.lineno for frame in traceback.extract_tb(error.__traceback__) if frame.filename == __file__]
        raise SystemExit(f"FAIL studio browser check at line {line[-1]} ({type(error).__name__})") from None
    print("PASS studio browser checks and fixture shutdown")
