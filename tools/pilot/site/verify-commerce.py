"""Compare a synthetic order in three browser sessions on a disposable --site.

After the site build, run python -B -X utf8 -u tools/pilot/site/verify-commerce.py
with the same Playwright Chromium installation as verify-browser.py.
"""
import runpy
import secrets
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

site = runpy.run_path(str(Path(__file__).with_name("verify-browser.py")))
MARKET = "/api/market"
BUSINESS = "/api/admin/business"
CHINA = timezone(timedelta(hours=8))


def actor(page, origin):
    # The API client shares only this browser context's temporary session.
    account = None

    def request(path, http=200, **data):
        nonlocal account
        headers = {"Origin": origin, "Sec-Fetch-Site": "same-origin"}
        method = "GET"
        if data or path == "/api/logout":
            method = "PATCH" if path.startswith("/api/admin/") else "POST"
            if account:
                headers["X-Swan-Account"] = account
        response = page.request.fetch(
            origin + path, method=method, headers=headers, data=data if method != "GET" else None,
            max_redirects=0, timeout=12000,
        )
        try:
            assert response.status == http and response.headers["x-swan-handler"] == "node"
            result = response.json()
            if http >= 400:
                assert result["error"]
            if path in ("/api/login", "/api/register"):
                account = result["user"]["id"]
            return result
        finally:
            response.dispose()

    return request


def publish(admin, seller, page):
    # Use the fixture's policy and restore closed registration even if creation fails.
    policy = seller("/api/policy")
    before = admin(BUSINESS)
    assert policy["demo"] is True and before["demo"] is True and before["live"] is False
    settings = before["settings"]
    assert settings["paymentMode"] == "demo" and settings["realPayments"] is False and settings["share"] == 80
    path = "/api/admin/settings"
    old = admin(path)
    assert not old["registration"] and not old.get("inviteOnly") and not old.get("analytics")
    try:
        admin(path, **{**old, "registration": True, "previousMode": "closed"})
        seller("/api/register", name="演练新作者", password=secrets.token_hex(24), consent=policy["version"])
    finally:
        restored = admin(path, **{**old, "previousMode": "open"})
        assert not restored["registration"]
    profile = seller("/api/network", action="profile", nickname="演练新作者", theme="iris")["profile"]
    badge = seller("/api/network", action="apply", proof="https://portfolio.example/", note="演练")["badge"]
    admin("/api/admin/badges", action="approve", handle=profile["handle"],
          updated=badge["updated"], reason="演练")
    work = dict(title="分成演练卡片", category="cards", kind="component", format="code", price=1999,
                origin="original", credit=profile["nickname"], description="仅用于临时演练",
                code="export const demo = true", license="reference", rights=True)
    cover = page.evaluate("""() => {
        const canvas = document.createElement('canvas')
        canvas.width = 160
        canvas.height = 100
        return canvas.toDataURL()
    }""")
    item = seller("/api/studio", action="submit", work=work, cover=cover)
    admin("/api/admin/review", action="approve", id=item["id"], version=item["version"])
    return item["id"], before["reconciliation"]["totals"]


def check_dates(page, order):
    # These two local calendars differ by one day at the same instant.
    clock = page.context.new_cdp_session(page)
    try:
        for zone, hours in (("Pacific/Honolulu", -10), ("Pacific/Kiritimati", 14)):
            clock.send("Emulation.setTimezoneOverride", {"timezoneId": zone})
            refresh(page, "/dashboard?lang=zh#wallet")
            stamp = datetime.fromtimestamp(order["created"] / 1000, timezone(timedelta(hours=hours)))
            row = page.locator(".wallet-entry").filter(has_text="#" + order["id"][-8:])
            expect(row.locator(".wallet-info p")).to_contain_text(
                f"{stamp.month}月{stamp.day}日 {stamp:%H:%M}")
    finally:
        clock.detach()


def refresh(page, path):
    if not page.url.endswith(path):
        site["open_page"](page, path)
        return
    response = page.reload(wait_until="domcontentloaded")
    assert response and response.status == 200 and response.header_value("x-swan-handler") == "node"


def money(fen, fixed=False):
    value = f"{fen // 100:,}.{fen % 100:02}"
    return "¥" + (value if fixed else value.rstrip("0").rstrip("."))


def same(row, **expected):
    assert all(row[key] == value for key, value in expected.items())


def one(rows, key):
    result, = [row for row in rows if row["id"] == key]
    return result


def approve(page, item, amount, payout=False):
    if payout:
        page.locator(".pc-tabs button").filter(has_text="结算申请").click()
    row = page.locator(".pc-orders section").filter(has_text="#" + item[-8:])
    row.get_by_role("button", name="复核" if payout else "处理退款").click()
    form = page.locator(".pc-form")
    expect(form.locator(".pc-review strong")).to_have_text(money(amount))
    form.locator('[data-field="action"]').click()
    page.get_by_role("option", name="同意").click()
    form.locator('textarea[name="reason"]').fill("演练复核")
    site["submit"](page, form.get_by_role("button", name="确认处理"), BUSINESS, "PATCH")
    expect(form).to_have_count(0)


def confirm(page, form, amount):
    form.locator('[name="amount"]').fill(amount)
    form.locator('[name="note"]').fill("演练申请")
    with page.expect_response(lambda r: r.url.endswith(MARKET) and r.request.method == "POST") as response:
        form.locator('button[type="submit"]').click()
    assert response.value.status == 200 and response.value.header_value("x-swan-handler") == "node"
    expect(form).to_have_count(0)
    return response.value.request.post_data_json


def check_wallet(wallet, order):
    sale, state = order["id"], order["state"]
    requested, refunded = order["requested"], order["refunded"]
    refresh(wallet, "/dashboard?lang=zh#wallet")
    entry = wallet.locator(".wallet-entry").filter(has_text="#" + sale[-8:])
    expect(entry.locator(".wallet-state")).to_have_attribute("data-state", state)
    expect(entry.locator("strong")).to_have_text(money(1999))
    expect(wallet.locator(".sp-numbers > div:first-child dd")).to_have_text(money(1999))
    expect(wallet.locator(".sp-numbers > div:nth-child(2) dd").first).to_have_text(money(refunded))
    if requested or refunded:
        expect(entry.locator(".wallet-adjustments")).to_contain_text(money(505))
    expect(wallet.locator(".sp-numbers > div:last-child dd")).to_have_text(money(order["netPrice"]))


def check_income(income, sold, author, staff):
    balance = author["balance"]
    pending, settled = balance["pending"], balance["settled"]
    parts = [balance[key] for key in ("withdrawable", "hold", "pending", "settled")]
    refresh(income, "/dashboard?lang=zh#income")
    expect(income.locator('[data-amount="balance"]')).to_have_text(money(balance["available"], True))
    expect(income.locator('[data-amount="earned"]')).to_have_text(money(balance["earned"], True))
    expect(income.locator(".earn-part dd")).to_have_text(
        [money(n, True) for n in parts])
    expect(income.locator(".earn-split dd")).to_have_text(
        [money(n, True) for n in (1999, 400 + sold["refundCut"], settled)])
    stamp = datetime.fromtimestamp(sold["paid"] / 1000, CHINA)
    line = income.locator('.earn-item[data-entry="sale"]')
    expect(line).to_have_attribute("data-day", stamp.date().isoformat())
    expect(line.locator(".earn-name small")).to_contain_text(stamp.strftime("%Y/%m/%d %H:%M"))
    expect(line.locator("strong")).to_have_text("+¥19.99")
    expect(income.locator('[data-entry="fee"] strong')).to_have_text("−¥4.00")
    if sold["refundCut"]:
        expect(income.locator('[data-entry="refund"] strong')).to_have_text("−¥4.03")
    if pending or settled:
        payout, = author["payouts"]
        status = "done" if settled else "pending"
        same(one(staff["payouts"], payout["id"]), state=status, amount=1096, seller=sold["seller"])
        item = income.locator('[data-entry="payout"]')
        expect(item.locator("i")).to_have_attribute("data-state", status)
        expect(item.locator("strong")).to_have_text("−¥10.96" if settled else "¥10.96")


def check_business(desk, sold, totals):
    sale, requested = sold["id"], sold["requested"]
    refresh(desk, "/admin#manage/business")
    expect(desk.locator(".pc-totals dd")).to_have_text([
        f'{totals["completed"]:,}', money(totals["net"]),
        money(totals["creatorEarnings"]), money(totals["platformShare"]),
    ])
    desk.locator(".pc-tabs button").filter(has_text="模拟订单").click()
    row = desk.locator(".pc-orders section").filter(has_text="#" + sale[-8:])
    created = datetime.fromtimestamp(sold["created"] / 1000, CHINA)
    expect(row).to_contain_text(created.strftime("%Y/%m/%d %H:%M"))
    expect(row.locator(".pc-state")).to_have_text("退款审核中" if requested else "已支付")
    expect(row.locator("strong")).to_contain_text(money(requested or sold["netPrice"]))
    desk.locator(".pc-tabs button").filter(has_text="对账中心").click()
    for label, key in [("退款冻结", "hold"), ("待结算", "pendingPayouts"), ("已结算", "settledPayouts")]:
        cell = desk.locator(".pc-report dl div").filter(has=desk.get_by_text(label, exact=True))
        expect(cell.locator("dd")).to_have_text(money(totals[key]))
    if requested:
        desk.locator(".pc-tabs button").filter(has_text="退款审核").click()


def check_receipt(wallet, sale, initial, errors):
    """Use a real demo payment. Only the two subsequent wallet reads are simulated."""
    mode = "normal"
    payments = 0

    def intercept(route):
        nonlocal payments, mode
        req = route.request
        if req.method == "POST" and req.post_data_json.get("action") == "pay":
            payments += 1
        if req.method == "GET" and mode != "normal":
            fault, mode = mode, "normal"
            if fault == "offline":
                return route.fulfill(status=503, json={"error": "Fixture temporarily offline"})
            return route.fulfill(status=200, json=initial)
        return route.fallback()

    def read(status):
        return wallet.expect_response(lambda r: r.url.endswith(MARKET)
                                      and r.request.method == "GET" and r.status == status)

    wallet.route("**/api/market", intercept)
    try:
        site["open_page"](wallet, "/dashboard?lang=zh#wallet")
        wallet.bring_to_front()
        row = wallet.locator(".wallet-entry").filter(has_text="#" + sale[-8:])
        pay = row.get_by_role("button", name="确认模拟支付", exact=True)
        pay.click()
        confirm = wallet.locator(".sp-checkout .sp-confirm")
        expect(confirm).to_be_enabled()
        with wallet.expect_response(lambda r: r.url.endswith(MARKET) and r.request.method == "POST") as paid:
            confirm.evaluate("b => { b.click(); b.click() }")
        assert paid.value.status == 200
        expect(wallet.locator(".wallet-total dd")).to_contain_text(money(1999))
        done = wallet.locator(".wallet-result-action button")
        expect(done).to_be_focused()
        receipt = wallet.locator(".wallet-receipt").element_handle()
        assert not errors
        mode = "offline"
        with read(503):
            wallet.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(wallet.locator(".swan-wallet .uc-pending button")).to_be_attached()
        assert mode == "normal" and errors == ["unexpected 503 on fetch"]
        errors.pop()  # The fixture's one deliberately failed read.
        assert receipt.evaluate("node => node.isConnected")
        with read(200):
            wallet.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(row.locator(".wallet-state")).to_have_attribute("data-state", "paid")
        assert receipt.evaluate("node => node === document.querySelector('.wallet-receipt')")
        expect(done).to_be_focused()
        mode = "stale"
        with read(200) as stale:
            done.click()
        assert stale.value.json() == initial and mode == "normal"
        wallet.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        expect(wallet.locator(".wallet-receipt")).to_have_count(0)
        expect(row.locator(".wallet-state")).to_have_attribute("data-state", "paid")
        expect(pay).to_have_count(0)
        expect(wallet.locator(".sp-numbers > div:first-child dd")).to_have_text(money(1999))
        expect(wallet.locator(".sp-numbers > div:last-child dd")).to_have_text(money(1999))
        assert payments == 1
    finally:
        wallet.unroute("**/api/market", intercept)
    print("PASS one payment and one receipt across retry and stale wallet reads")


def check(desk, income, wallet, admin, seller, buyer, sku, base, errors):
    def order():
        result = buyer(MARKET, action="order", sku=sku, expected=1999)
        same(result, demo=True, price=1999, cut=1599)
        return result["id"]

    cancelled = order()
    for _ in range(2):
        buyer(MARKET, action="cancel", id=cancelled)
    sale = order()
    buyer(MARKET, http=400, action="pay", id=sale, confirmDemo=False)
    initial = buyer(MARKET)
    assert one(initial["orders"], cancelled)["state"] == "cancelled"
    assert one(initial["orders"], sale)["state"] == "pending"
    assert initial["spending"]["spent"] == seller(MARKET)["balance"]["earned"] == 0
    assert admin(BUSINESS)["reconciliation"]["totals"] == base
    check_receipt(wallet, sale, initial, errors)
    buyer(MARKET, action="pay", id=sale, confirmDemo=True)  # Server-side idempotence.

    def compare(refunded=0, hold=0, pending=0, settled=0):
        # Round twice in fen. A 1599 share on 1999 paid reverses 1599 * 505 // 1999 = 403.
        requested = 505 if hold else 0
        cut = 403 if refunded else 0
        net, earned = 1999 - refunded, 1599 - cut
        available = earned - hold - pending - settled
        state = "refunding" if hold else "paid"
        user, author, staff = buyer(MARKET), seller(MARKET), admin(BUSINESS)
        report = staff["reconciliation"]
        assert report["ok"] and len(author["sales"]) == 1
        same(user["spending"], spent=1999, refunded=refunded, pendingRefund=requested, netSpent=net)
        for rows in (user["orders"], author["sales"], staff["orders"]):
            same(one(rows, sale), sku=sku, state=state, price=1999, cut=1599, requested=requested,
                 requestedCut=hold, refunded=refunded, refundCut=cut, netPrice=net, netCut=earned)
        same(author["balance"], earned=earned, platformFee=net-earned, hold=hold, pending=pending,
             settled=settled, available=available, withdrawable=available)
        same(author["statement"], paid=1999, reversed=cut, fees=net-earned, refunded=refunded)
        delta = {key: value - base[key] for key, value in report["totals"].items()}
        same(delta, completed=1, gross=1999, net=net, refunded=refunded, creatorEarnings=earned,
             platformShare=net-earned, hold=hold, pendingPayouts=pending, settledPayouts=settled)

        sold = one(staff["orders"], sale)
        # Compare deltas for the synthetic sale, but display the site's full statement.
        check_wallet(wallet, one(user["orders"], sale))
        check_income(income, sold, author, staff)
        check_business(desk, sold, report["totals"])
        print(f"PASS refreshed views (fen) refunded={refunded} hold={hold} pending={pending} settled={settled}")
        return author


    compare()
    refund = wallet.get_by_role("button", name="申请退款")
    refund.click()
    form = wallet.locator("form.wallet-form")
    expect(form.locator('[name="amount"]')).to_have_value("19.99")
    form.get_by_role("button", name="取消").click()
    assert one(buyer(MARKET)["orders"], sale)["state"] == "paid"
    buyer(MARKET, http=400, action="refund", id=sale, amount=2000, note="演练")
    refund.click()
    retry = confirm(wallet, form, "5.05")
    same(retry, id=sale, action="refund", amount=505)
    buyer(MARKET, **retry)
    compare(hold=403)
    approve(desk, sale, 505)
    admin(BUSINESS, http=409, action="approve", type="refund", id=sale, reason="演练复核")
    compare(refunded=505)
    seller(MARKET, http=409, action="withdraw", amount=1197)
    income.get_by_role("button", name="按金额申请").click()
    retry = confirm(income, income.locator(".earn-form"), "10.96")
    same(retry, action="withdraw", amount=1096)
    assert retry["requestId"]
    seller(MARKET, **retry)
    seller(MARKET, http=409, **{**retry, "amount": 1097})
    payout, = compare(refunded=505, pending=1096)["payouts"]
    same(payout, amount=1096, state="pending")
    approve(desk, payout["id"], 1096, payout=True)
    admin(BUSINESS, http=409, action="approve", type="payout", id=payout["id"], reason="演练复核")
    seller(MARKET, **retry)
    done, = compare(refunded=505, settled=1096)["payouts"]
    same(done, id=payout["id"], amount=1096, state="done")
    check_dates(wallet, one(buyer(MARKET)["orders"], sale))
    print("PASS buyer local dates on consecutive days for one instant")


def run(origin):
    errors = []
    with sync_playwright() as playwright, playwright.chromium.launch(
        headless=True,
        args=["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
              "--proxy-server=http://blocked.invalid", f"--proxy-bypass-list=<-loopback>;{origin}"],
    ) as browser:
        desk = site["new_page"](browser, origin, errors)
        income = site["new_page"](browser, origin, errors)
        wallet = site["new_page"](browser, origin, errors, mobile=True, dark=True)
        admin, seller, buyer = (actor(page, origin) for page in (desk, income, wallet))
        operator = admin("/api/login", preview="operator")["user"]
        customer = buyer("/api/login", preview="creator")["user"]
        assert operator["role"] == "owner" and not customer["staff"]
        sku, base = publish(admin, seller, income)
        print("PASS fresh author and approved demo work")
        check(desk, income, wallet, admin, seller, buyer, sku, base, errors)
        for send in (buyer, seller, admin):
            send("/api/logout")
        assert not errors


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so browser assertions are enabled.")
    try:
        with site["fixture"]() as origin:
            run(origin)
    except Exception as error:
        # Errors can contain temporary session or order data. Report only the failing line and type.
        lines = [f.lineno for f in traceback.extract_tb(error.__traceback__) if f.filename == __file__]
        raise SystemExit(f"FAIL commerce check at lines {lines[-3:]} ({type(error).__name__})") from None
    print("PASS commerce check and fixture shutdown")
