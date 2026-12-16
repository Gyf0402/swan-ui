"""Playwright smoke tests for the in-memory editor fixture (see run.mjs)."""
from pathlib import Path
import json
import sys
import zipfile
from playwright.sync_api import sync_playwright, expect

ROOT = "http://127.0.0.1:4559/"
ERRORS = []
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if OUT:
    OUT.mkdir(parents=True, exist_ok=True)


def shot(page, name):
    if OUT:
        page.screenshot(path=OUT / (name + ".png"), animations="disabled")


def check_width(page):
    overflows = page.evaluate("""() => {
      const nodes = document.querySelectorAll('.we-page,.we-workspace,.wl-toolbar,.wl-status,.wl-versions,.we-footer,dialog[open],button:not(.wl-file)')
      return [...nodes, document.documentElement].filter(el=>{
        const rect=el.getBoundingClientRect()
        return rect.width>0&&(rect.left<-1||rect.right>innerWidth+1)
      }).map(el=>[el.className,el.getBoundingClientRect().toJSON()])
    }""")
    assert not overflows, overflows


def open_editor(context, route="?lang=en#new"):
    page = context.new_page()
    page.on("pageerror", lambda error: ERRORS.append(str(error)))
    page.goto(ROOT + route)
    page.locator("#we-snippet").wait_for(timeout=10000)
    return page


def run():
    with sync_playwright() as p, p.chromium.launch(headless=True) as browser:
        context = browser.new_context(viewport={"width": 1440, "height": 950}, reduced_motion="reduce")
        context.set_default_timeout(7000)
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(ROOT) else route.abort())
        page = open_editor(context)
        check_width(page)
        work_id = lifecycle(context, page)
        conflicts(context, page, work_id)
        preview_failures(context, page, work_id)
        assert not ERRORS, ERRORS


def click(page, text):
    page.get_by_role("button", name=text, exact=True).click()


def ready(page, text):
    state = page.locator(".wl-state")
    expect(state).to_have_attribute("data-stage", "ready")
    expect(page.frame_locator(".wl-viewport iframe").locator("button")).to_have_text(text)
    current = page.locator(".wl-versions").get_attribute("data-edit-revision")
    assert state.get_attribute("data-preview-revision") == current


def save(page, status=200):
    with page.expect_response(lambda r: r.url == ROOT + "api/studio" and r.request.post_data_json.get("action") == "save") as info:
        page.locator('.we-buttons [value="save"]').click()
    result = info.value
    assert result.status == status, result.status
    if status == 409:
        expect(page.locator("dialog[open]")).to_be_visible()
        return
    version = result.json()["version"]
    expect(page.locator(".wl-saves [data-version]")).to_have_attribute("data-version", str(version))
    return result.json()["id"]


def read(page, work_id, public=False):
    endpoint = "community" if public else "studio"
    return page.request.get(ROOT + "api/" + endpoint + "?item=" + work_id).json()


def source(label):
    return 'import "./theme.css"\nexport default function Card(){\n  return <button>' + label + '</button>\n}'


def project(label):
    return {"swanStudio": 1, "entry": "Card.tsx", "files": [
        {"path": "index.html", "content": "<button>Index</button>"},
        {"path": "Card.tsx", "content": source(label)},
        {"path": "theme.css", "content": "button{padding:14px 22px;border:0;border-radius:32px;color:white;background:#2557cc}\r\n"},
    ]}


def download(page, zip_file=False):
    with page.expect_download() as info:
        page.locator(".wl-download").nth(int(zip_file)).click()
    download = info.value
    return {"name": download.suggested_filename, "mimeType": "application/zip" if zip_file else "application/json",
            "buffer": download.path().read_bytes()}


def lifecycle(context, page):
    uploads = [{"name": row["path"], "mimeType": "text/plain", "buffer": row["content"].encode()}
               for row in project("Card")["files"]]
    page.locator("[data-project]").set_input_files(uploads)
    ready(page, "Index")
    page.locator('.wl-file[title="Card.tsx"]').click()
    click(page, "Set as entry")
    editor = page.locator("#we-snippet")
    editor.fill(source("First"))
    ready(page, "First")
    work_id = save(page)
    assert json.loads(read(page, work_id)["code"]) == project("First")
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    shot(page, "desktop")
    print("PASS import, change entry, edit, compile, save v1")

    # Force a late response that ignores AbortSignal. Release it only after
    # the newer runtime has reported ready.
    page.evaluate("""() => {
      const real = window.fetch
      window.fetch = async (url, init) => {
        if(url!='/api/studio/preview'||!init.body.includes('Delayed'))return real(url,init)
        const response = await real(url, {...init,signal:undefined})
        await new Promise(resolve=>window.releaseOld=resolve)
        return response
      }
    }""")
    editor.fill(source("Delayed"))
    page.wait_for_function("!!window.releaseOld")
    expect(page.locator(".wl-state")).to_have_attribute("data-stage", "loading")
    expect(page.locator(".wl-older")).to_be_visible()
    expect(page.locator(".wl-capture")).to_be_disabled()
    shot(page, "stale")
    editor.fill(source("Typing"))
    editor.fill(source("Latest"))
    ready(page, "Latest")
    page.evaluate("window.releaseOld()")
    save(page)
    ready(page, "Latest")
    public = page.evaluate("""async id => (await fetch('/fixture/approve?item='+id,{
        method:'POST',body:'{}',headers:{'x-swan-account':'pilot'}
      })).json()""", work_id)
    assert json.loads(public["code"]) == project("Latest")
    page.reload()
    ready(page, "Latest")
    click(page, "Version history")
    click(page, "Restore this code")
    ready(page, "First")
    expect(page.locator(".wl-versions")).to_contain_text("Restored from v1")
    save(page)
    assert read(page, work_id, public=True) == public
    assert json.loads(read(page, work_id)["code"]) == project("First")
    print("PASS out-of-order response, history restore, published edition unchanged")

    for zipped in (False, True):
        data = download(page, zipped)
        if zipped:
            from io import BytesIO
            with zipfile.ZipFile(BytesIO(data["buffer"])) as archive:
                assert json.loads(archive.read("SWAN-PROJECT.txt"))["entry"] == "Card.tsx"
                for item in project("First")["files"]:
                    assert archive.read(item["path"]).decode() == item["content"]
        else:
            assert json.loads(data["buffer"]) == project("First")
        new = open_editor(context)
        new.locator("[data-project]").set_input_files(data)
        if zipped:
            new.locator("dialog[open] footer button").last.click()
        ready(new, "First")
        assert json.loads(download(new)["buffer"]) == project("First")
        new.close()
    print("PASS JSON and ZIP export/re-import, exact entry, contents and line endings")
    return work_id


def conflicts(context, page, work_id):
    route = "?lang=en&theme=dark#edit=" + work_id
    other = open_editor(context, route)
    other.set_viewport_size({"width": 375, "height": 812})
    field = other.locator("#we-snippet")
    expect(field).to_have_value(source("First"))
    page.locator("#we-snippet").fill(source("Remote"))
    save(page)
    field.fill(source("Local"))
    save(other, 409)
    expect(field).to_have_value(source("Local"))
    shot(other, "conflict")
    check_width(other)
    click(other, "Keep editing")
    field.fill(source("Local copy"))
    assert json.loads(download(other)["buffer"]) == project("Local copy")
    click(other, "Draft conflict")
    other.route("**/api/studio", lambda route: route.fulfill(status=503, json={"error": "temporary"}), times=1)
    click(other, "Save a copy")
    expect(other.locator("dialog [role=alert]")).to_be_visible()
    expect(field).to_have_value(source("Local copy"))
    with other.expect_response(lambda r: r.url == ROOT + "api/studio") as info:
        click(other, "Save a copy")
    request = info.value.request.post_data_json
    assert request["action"] == "save" and "id" not in request and "version" not in request
    copy_id = info.value.json()["id"]
    other.wait_for_url(ROOT + "?lang=en&theme=dark#edit=" + copy_id)
    assert copy_id != work_id
    assert json.loads(read(other, copy_id)["code"]) == project("Local copy")
    assert json.loads(read(page, work_id)["code"]) == project("Remote")
    other.close()

    other = open_editor(context, route)
    other.set_viewport_size({"width": 375, "height": 812})
    field = other.locator("#we-snippet")
    page.locator("#we-snippet").fill(source("Remote update"))
    save(page)
    field.fill(source("Second conflict"))
    save(other, 409)
    click(other, "Reload latest")
    other.route("**/api/studio?item=*", lambda route: route.fulfill(status=503, json={"error": "temporary"}), times=1)
    click(other, "Discard edits and reload")
    expect(other.locator("dialog [role=alert]")).to_be_visible()
    expect(field).to_have_value(source("Second conflict"))
    click(other, "Discard edits and reload")
    expect(field).to_have_value(source("Remote update"))
    ready(other, "Remote update")
    assert other.evaluate("!sessionStorage.getItem('swan:studio:pilot:work:'+location.hash.split('=')[1])")
    other.close()
    print("PASS two-window 409, local edit/export, failed and successful copy, failed and successful reload")


def preview_failures(context, page, work_id):
    small = open_editor(context, "?lang=zh&theme=dark#edit=" + work_id)
    small.set_viewport_size({"width": 375, "height": 812})
    ready(small, "Remote update")
    field = small.locator("#we-snippet")
    for status, label in ((429, "编译服务繁忙"), (503, "预览暂不可用")):
        small.route("**/api/studio/preview", lambda route: route.fulfill(status=status, json={"error": "temporary"}), times=1)
        field.fill(source(str(status)))
        expect(small.locator(".wl-diagnostic")).to_contain_text(label)
        check_width(small)
        small.locator(".wl-versions").evaluate("el=>el.scrollIntoView({block:'center'})")
        shot(small, "narrow-" + str(status))
        save(small)
        assert json.loads(read(page, work_id)["code"]) == project(str(status))
        assert json.loads(download(small)["buffer"]) == project(str(status))
        click(small, "重试预览")
        ready(small, str(status))
        check_width(small)
    assert json.loads(read(small, work_id, public=True)["code"]) == project("Latest")
    small.locator(".we-workspace").evaluate("el=>el.scrollIntoView({block:'start'})")
    shot(small, "narrow-ready")
    small.close()
    print("PASS narrow dark preview, 429/503, save and export while unavailable, retry latest")

    passive = open_editor(context)
    passive.route("**/api/studio/preview", lambda route: route.fulfill(status=503, json={"error": "temporary"}), times=1)
    passive.locator("#we-snippet").fill("<button>Passive</button>")
    click(passive, "Retry preview")
    expect(passive.frame_locator(".we-stage iframe").locator("button")).to_have_text("Passive")
    passive.close()
    print("PASS passive HTML retry")
    for lang in ("zh", "en", "ko", "ja", "tr"):
        test = open_editor(context, "?lang=" + lang + "&theme=dark#edit=" + work_id)
        test.set_viewport_size({"width": 320, "height": 768})
        ready(test, "503")
        check_width(test)
        test.close()
    print("PASS editor and controls fit 320px in zh, en, ko, ja and tr")


if __name__ == "__main__":
    run()
