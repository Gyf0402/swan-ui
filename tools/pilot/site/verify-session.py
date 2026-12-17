"""Exercise same-origin forms with real browser policies, on a new synthetic --site only."""
import argparse
import runpy
import secrets
import traceback
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

site = runpy.run_path(str(Path(__file__).with_name("verify-browser.py")))


def page_for(browser, origin, errors):
    page = site["new_page"](browser, origin, errors)

    def watch(request):
        if request.method not in ("POST", "PATCH"):
            return
        # Compare the actual headers, never print session or request values.
        if request.header_value("origin") != origin:
            errors.append("wrong origin on local write")
        if request.header_value("referer") not in (None, origin + "/"):
            errors.append("unexpected referrer on local write")

    page.on("request", watch)
    return page


def registration(admin, enabled):
    form = admin.locator(".ops-config")
    toggle = form.locator(".ops-switch").first
    toggle.locator("label").click()
    button = form.get_by_role("button", name="保存配置", exact=True)
    with admin.expect_response(lambda r: urlsplit(r.url).path == "/api/admin/settings"
                               and r.request.method == "PATCH") as saved:
        button.click()
    assert saved.value.ok and saved.value.json()["registration"] == enabled
    expect(button).to_be_disabled()


def exercise(browser, origin):
    errors = []
    admin = page_for(browser, origin, errors)
    guest = page_for(browser, origin, errors)
    site["open_page"](admin, "/admin?test=local#settings")
    site["submit"](admin, admin.get_by_role("button", name="以演示站长身份体验"), "/api/login")
    expect(admin.locator(".ops-demo")).to_have_text("演示环境")
    expect(admin.locator(".ops-config")).to_be_visible()
    registration(admin, True)
    try:
        response = guest.goto("/components?login=1&test=local#private", wait_until="domcontentloaded")
        assert response.ok and response.header_value("referrer-policy") == "no-referrer"
        guest.get_by_role("button", name="注册账号", exact=True).click()
        guest.locator('input[name="username"]').fill("本地复查" + secrets.token_hex(4))
        guest.locator('input[name="password"]').fill(secrets.token_hex(18))
        guest.locator('.swan-consent input').check()
        site["submit"](guest, guest.get_by_role("button", name="注册并登录", exact=True), "/api/register")
        expect(guest).to_have_url("/dashboard")
        expect(guest.locator(".ws-me h1")).to_be_visible()
    finally:
        admin.bring_to_front()
        registration(admin, False)
    assert not errors
    print("PASS registration, both settings changes and document privacy")
    guest.bring_to_front()
    guest.locator('.ws-top a[href="/components"]').click()
    expect(guest.get_by_role("button", name="工作台", exact=True)).to_be_visible()
    bookmark = guest.locator('article[data-id="switch"] .sw-caption button[aria-pressed]')
    site["submit"](guest, bookmark, "/api/state", "PATCH")
    expect(bookmark).to_have_attribute("aria-pressed", "true")
    guest.get_by_role("button", name="工作台", exact=True).click()
    saved = guest.locator('.ws-collection article[data-id="switch"]')
    expect(saved).to_be_visible()
    site["submit"](guest, saved.locator('button[aria-pressed=true]'), "/api/desk", "PATCH")
    expect(saved).to_have_count(0)
    site["logout"](guest, ".ws-user")
    print("PASS favorite, workspace change and logout")
    admin.bring_to_front()
    site["folded_navigation"](admin)
    site["logout"](admin, ".ops-profile")
    expect(admin.get_by_role("button", name="以演示站长身份体验")).to_be_visible()
    assert not errors
    print("PASS operator login, menu, logout and same-origin requests")


def run(name):
    with site["fixture"]() as origin, sync_playwright() as pw:
        options = {"headless": True, "proxy": {"server": "http://127.0.0.1:9", "bypass": "127.0.0.1"}}
        if name == "chromium":
            options["args"] = ["--disable-background-networking",
                               "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
        with getattr(pw, name).launch(**options) as browser:
            print("Testing", name, browser.version)
            exercise(browser, origin)
    print("PASS", name, "and fixture shutdown")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=["chromium", "firefox", "webkit"], default="chromium")
    try:
        run(parser.parse_args().browser)
    except Exception as error:
        lines = [frame.lineno for frame in traceback.extract_tb(error.__traceback__)
                 if Path(frame.filename).parent == Path(__file__).resolve().parent]
        raise SystemExit(f"FAIL browser compatibility at lines {lines[-4:]} ({type(error).__name__})") from None
