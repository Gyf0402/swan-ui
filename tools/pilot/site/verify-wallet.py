"""Exercise wallet renewal, stale reads and an account change on a private loopback fixture."""
import runpy
import traceback
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

commerce = runpy.run_path(str(Path(__file__).with_name("verify-commerce.py")))
site = commerce["site"]
market = commerce["MARKET"]
path = "/dashboard?lang=zh#wallet"


def settle(page):
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))")


def focus(page):
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")


def matches(page, data):
    spending = data["spending"]
    return page.evaluate("""({suffixes,spent,net,until}) => {
      const rows=[...document.querySelectorAll('.wallet-entry')];
      const text=s=>document.querySelector(s)?.textContent.trim();
      const expiry=text('.wallet-brand .sp-valid');
      return {
        totals:text('.sp-numbers > div:first-child dd')===spent &&
               text('.sp-numbers > div:last-child dd')===net,
        rows:rows.length===suffixes.length && suffixes.every(suffix=>rows.some(row=>
          row.textContent.includes('#'+suffix) && row.querySelector('.wallet-state[data-state="paid"]'))),
        membership:until ? !!expiry && expiry.includes(new Date(until).toLocaleDateString('zh')) : !expiry,
        closed:!document.querySelector('.wallet-receipt,.sp-checkout')
      }
    }""", dict(suffixes=[o["id"][-8:] for o in data["orders"]],
               spent=commerce["money"](spending["spent"]), net=commerce["money"](spending["netSpent"]),
               until=data["memberUntil"]))


def check(origin, page, errors):
    owner = commerce["actor"](page, origin)
    first = owner("/api/login", preview="creator")["user"]
    initial = owner(market)
    assert initial["settings"]["paymentMode"] == "demo" and initial["settings"]["realPayments"] is False
    assert initial["orders"] == [] and not initial["membership"]["active"]
    phase = {"old": None, "replays": 0, "payments": 0, "hold": False}
    held = []

    def route_market(route):
        req = route.request
        if req.method == "POST" and req.post_data_json.get("action") == "pay":
            phase["payments"] += 1
        if req.method == "GET" and phase["old"] is not None:
            phase["replays"] += 1
            return route.fulfill(status=200, json=phase["old"])
        return route.fallback()

    def route_desk(route):
        if phase["hold"] and route.request.method == "GET":
            held.append(route)
            return
        return route.fallback()

    def read(r):
        return r.request.method == "GET" and r.url == origin + market

    def pay(r):
        return r.request.method == "POST" and r.url == origin + market and r.request.post_data_json.get("action") == "pay"

    page.route(origin + market, route_market)
    page.route(origin + "/api/desk**", route_desk)
    site["open_page"](page, path)
    page.bring_to_front()
    plan = page.locator(".sp-plans button").first
    expect(plan).to_be_enabled()
    assert all(matches(page, initial).values())
    before = initial
    for number in (1, 2):
        plan.click()
        confirm = page.locator(".sp-checkout .sp-confirm")
        expect(confirm).to_be_enabled()
        with page.expect_response(pay) as payment:
            confirm.click()
        result = payment.value
        assert result.status == 200 and result.header_value("x-swan-handler") == "node"
        paid = result.json()
        assert len(paid["orders"]) == number and paid["memberUntil"] > before["memberUntil"]
        assert paid["membership"]["active"] and all(o["kind"] == "plan" and o["state"] == "paid" for o in paid["orders"])
        assert paid["spending"]["spent"] > before["spending"]["spent"]
        done = page.locator(".wallet-result-action button")
        expect(done).to_be_focused()
        expect(page.locator(".wallet-receipt")).to_be_visible()
        phase["old"] = before
        with page.expect_response(read) as stale:
            done.click()
        assert stale.value.status == 200 and stale.value.json() == before
        expect(page.locator(".wallet-receipt")).to_have_count(0)
        settle(page)
        assert all(matches(page, paid).values())
        phase["old"] = None
        with page.expect_response(read) as real:
            focus(page)
        assert real.value.status == 200
        before = real.value.json()
        assert before["spending"] == paid["spending"]
        expect(page.locator(".wallet-entry")).to_have_count(number)
        settle(page)
        assert all(matches(page, before).values())
    assert phase["payments"] == 2 and phase["replays"] >= 2
    print("PASS first membership and renewal retained through two stale reads")
    assert not errors

    # The second API client shares the wallet page's disposable browser context.
    # Hold the desk read until the original wallet GET has reached the real site.
    other = commerce["actor"](page, origin)
    second = other("/api/login", preview="operator")["user"]
    assert second["id"] != first["id"]
    empty = other(market)
    assert not empty["orders"] and not empty["membership"]["active"]
    phase["hold"] = True
    with page.expect_response(read) as old_read:
        focus(page)
    old = old_read.value
    assert old.request.header_value("X-Swan-Account") == first["id"]
    assert old.status == 409 and old.json().get("error")
    assert errors == ["unexpected 409 on fetch"]
    errors.pop()
    assert held
    phase["hold"] = False
    with page.expect_response(read) as next_read:
        for route in held:
            route.fallback()
    new = next_read.value
    assert new.status == 200
    assert new.request.header_value("X-Swan-Account") == second["id"]
    expect(page.locator(".ws-me h1")).to_contain_text(second["name"])
    expect(plan).to_be_enabled()
    settle(page)
    assert all(matches(page, empty).values())
    assert not errors
    other("/api/logout")
    print("PASS stale workspace rejected and new account displays its own wallet")


def run(origin):
    errors = []
    with sync_playwright() as pw, pw.chromium.launch(headless=True, args=[
        "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
        "--proxy-server=http://blocked.invalid", f"--proxy-bypass-list=<-loopback>;{origin}",
    ]) as browser:
        page = site["new_page"](browser, origin, errors, dark=True)
        go = page.request.get(origin + "/api/roadmap", max_redirects=0)
        try:
            assert go.status == 200 and go.headers["x-swan-handler"] == "go"
        finally:
            go.dispose()
        check(origin, page, errors)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    try:
        with site["fixture"]() as origin:
            run(origin)
    except Exception as exc:
        lines = [f.lineno for f in traceback.extract_tb(exc.__traceback__) if f.filename == __file__]
        raise SystemExit(f"FAIL wallet check at lines {lines[-3:]} ({type(exc).__name__})") from None
    print("PASS wallet check and fixture shutdown")
