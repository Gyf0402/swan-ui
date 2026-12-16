"""Offline browser acceptance for the Swan UI AI delivery studio and local library.

The test serves the built static site on loopback and answers /api/ai/* entirely in
Playwright. External HTTP(S), WebSocket and beacon requests are blocked and asserted
to be zero. It never opens a real library, account database or external service.
"""
from __future__ import annotations

import argparse
import io
import json
import mimetypes
import re
import threading
import urllib.parse
import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PUBLIC = ROOT / "liquid-glass" / ".output" / "public"
DEFAULT_OUTPUT = ROOT / "prototype" / ".tmp"
LOCALES = {
    "zh": ("/docs/ai", "AI 交付工作台"),
    "en": ("/en/docs/ai", "AI handoff workspace"),
    "ko": ("/ko/docs/ai", "AI 전달 작업 공간"),
    "ja": ("/ja/docs/ai", "AI 引き渡しワークスペース"),
    "tr": ("/tr/docs/ai", "Yapay zekâ teslim alanı"),
}


class StaticSite:
    """Small read-only server with real extensionless routes, no project backend."""

    def __init__(self, public: Path):
        self.public = public.resolve()
        handler = partial(SiteHandler, directory=str(self.public))
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def base(self) -> str:
        return f"http://127.0.0.1:{self.server.server_address[1]}"

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=4)


class SiteHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, **mimetypes.types_map, ".js": "text/javascript", ".mjs": "text/javascript"}

    def log_message(self, *_):
        pass

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        raw = urllib.parse.unquote(parsed.path)
        if raw.startswith("/api/") or "\x00" in raw or "\\" in raw:
            return self.send_error(404)
        relative = raw.lstrip("/")
        base = Path(self.directory).resolve()
        candidates = [base / relative]
        if raw.endswith("/"):
            candidates.append(base / relative / "index.html")
        elif Path(relative).suffix == "":
            candidates.extend([base / (relative + ".html"), base / relative / "index.html"])
        for candidate in candidates:
            resolved = candidate.resolve()
            if resolved.is_relative_to(base) and resolved.is_file():
                data = resolved.read_bytes()
                kind = self.extensions_map.get(resolved.suffix.lower(), "application/octet-stream")
                self.send_response(200)
                self.send_header("Content-Type", kind + ("; charset=utf-8" if kind.startswith("text/") else ""))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                    pass
                return
        self.send_error(404)

    def do_HEAD(self):
        return self.do_GET()

    def do_POST(self):
        return self.send_error(405)


ITEMS = [
    {
        "id": "button",
        "title": "GlassButton",
        "source": "glass",
        "description": "Refracting glass button with keyboard and reduced-motion support.",
        "path": "/docs/button",
        "files": ["docs/button.md", "r/button.json", "src/controls/glass-button.tsx"],
        "file": "docs/button.md",
        "entryFile": "src/controls/glass-button.tsx",
        "registryPath": "/r/button.json",
        "exportName": "GlassButton",
        "author": "Bilal Abdullah Gürşen",
        "license": "MIT",
        "url": "https://github.com/bilalgursen/liquid-glass",
        "dependencies": {"@base-ui/react": "^1.0.0", "clsx": "^2.1.0"},
        "sourceAvailable": True,
    },
    {
        "id": "21st-demo",
        "title": "Signal Waveform",
        "source": "21st",
        "description": "Waveform component with draggable amplitude.",
        "path": "/components/21st?item=21st-demo",
        "files": ["src/Signal.tsx", "styles/wave.css"],
        "file": "src/Signal.tsx",
        "entryFile": "src/Signal.tsx",
        "author": "Sample Author",
        "originalAuthor": "A. Maker",
        "changes": "Adapted for local AI delivery.",
        "license": "MIT",
        "url": "https://demo.invalid/signal?token=private#debug",
        "dependencies": {"motion": "^12.1.0", "react": "^19.0.0"},
        "sourceAvailable": True,
    },
]
FILES = {
    ("button", "docs/button.md"): "# GlassButton\n\nUpstream Liquid Glass UI component.\n",
    ("button", "r/button.json"): '{"name":"GlassButton","dependencies":{"@base-ui/react":"^1.0.0"}}\n',
    ("button", "src/controls/glass-button.tsx"): "export function GlassButton(){ return <button>Glass</button> }\n",
    ("21st-demo", "src/Signal.tsx"): "export function Signal(){ return <canvas aria-label=\"Signal\" /> }\n",
    ("21st-demo", "styles/wave.css"): ".signal { display:block; color:oklch(.6 .2 240) }\n",
}


def item_for(asset: dict, *, file: str | None = None, limit: int = 50000, offset: int = 0) -> dict:
    selected = file if file is not None else asset["file"]
    content = FILES[(asset["id"], selected)]
    return {
        **asset,
        "files": list(asset["files"]),
        "file": selected,
        "content": content[offset : offset + limit],
        "offset": offset,
        "total": len(content),
    }


def json_response(route, body, status: int = 200):
    return route.fulfill(status=status, content_type="application/json; charset=utf-8", body=json.dumps(body, ensure_ascii=False))


class NetworkGuard:
    def __init__(self, base: str, mode: str = "online"):
        self.base = base
        self.mode = mode
        self.external: list[str] = []
        self.api: list[str] = []
        self.item_requests = 0
        self.file_requests: list[str] = []
        self.account_board_exports: list[dict] = []

    def install(self, context):
        context.route("**/*", self.handle)

    def handle(self, route):
        request = route.request
        raw = request.url
        if raw.startswith(("data:", "blob:", "about:")):
            return route.continue_()
        parsed = urllib.parse.urlsplit(raw)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin != self.base:
            self.external.append(raw)
            return route.abort()
        path = parsed.path
        query = {key: values[-1] for key, values in urllib.parse.parse_qs(parsed.query).items()}
        if path.startswith("/api/"):
            self.api.append(path + ("?" + parsed.query if parsed.query else ""))
        if path in ("/api/visit", "/api/engagement"):
            return route.fulfill(status=204, body="")
        if path == "/api/ai/overview":
            if self.mode == "offline":
                return json_response(route, {"error": "unavailable"}, 503)
            return json_response(
                route,
                {
                    "total": len(ITEMS),
                    "counts": {"glass": 1, "project": 0, "community": 0, "21st": 1, "motionsites": 0, "inspiration": 0},
                    "mcp": self.base + "/mcp",
                    "publicMcp": None,
                },
            )
        if path == "/api/ai/search":
            if self.mode == "offline":
                return json_response(route, {"error": "unavailable"}, 503)
            source = query.get("source", "all")
            found = [item for item in ITEMS if source == "all" or item["source"] == source]
            if query.get("q"):
                found = [item for item in found if query["q"].lower() in (item["title"] + " " + item["description"]).lower()]
            offset = int(query.get("offset", "0"))
            limit = int(query.get("limit", "5"))
            return json_response(
                route,
                {"total": len(found), "items": [{k: item[k] for k in ("id", "source", "path", "title", "description")} for item in found[offset : offset + limit]]},
            )
        if path == "/api/ai/item":
            self.item_requests += 1
            if self.mode == "offline":
                return json_response(route, {"error": "unavailable"}, 503)
            asset = next((item for item in ITEMS if item["id"] == query.get("id")), None)
            if not asset:
                return json_response(route, {"error": "not found"}, 404)
            if query.get("file") is not None and (asset["id"], query["file"]) not in FILES:
                return json_response(route, {"error": "not found"}, 404)
            return json_response(route, item_for(asset, file=query.get("file"), limit=int(query.get("limit", "12000")), offset=int(query.get("offset", "0"))))
        if path == "/api/ai/file":
            if self.mode == "offline":
                return json_response(route, {"error": "unavailable"}, 503)
            key = (query.get("id"), query.get("file"))
            if key not in FILES:
                return json_response(route, {"error": "not found"}, 404)
            self.file_requests.append(query.get("id", "") + ":" + query.get("file", ""))
            return route.fulfill(
                status=200,
                headers={
                    "Content-Type": "text/plain; charset=utf-8",
                    "Content-Disposition": 'attachment; filename="source.txt"',
                    "Cache-Control": "no-store",
                },
                body=FILES[key],
            )
        if path == "/api/ai/access":
            return json_response(route, {"21st": True, "motionsites": True})
        if path == "/api/desk":
            if self.mode != "account":
                return json_response(route, {"user": None})
            return json_response(
                route,
                {
                    "user": {"id": "acct-demo", "name": "演示用户"},
                    "saved": ["button", "21st-demo", "hidden-item"],
                    "folders": [
                        {"id": "folder-1", "name": "导航", "items": ["button", "21st-demo", "hidden-item"]},
                    ],
                    "records": [
                        {"id": "button", "title": "GlassButton", "source": "glass", "path": "/docs/button"},
                        {"id": "21st-demo", "title": "Signal Waveform", "source": "21st", "path": "/components/21st?item=21st-demo"},
                        {"id": "hidden-item", "title": "Hidden Resource", "source": "creator", "path": "/community?item=hidden-item"},
                    ],
                },
            )
        if path == "/api/boards":
            if self.mode != "account":
                return json_response(route, {"error": "not found"}, 404)
            if request.method == "GET":
                return json_response(
                    route,
                    {
                        "boards": [
                            {"id": "board-1", "title": "会员中心", "counts": {"ready": 2, "locked": 1}},
                        ],
                    },
                )
            if request.method == "POST":
                body = json.loads(request.post_data or "{}")
                self.account_board_exports.append(
                    {
                        "account": request.headers.get("x-swan-account"),
                        "body": body,
                    }
                )
                return json_response(
                    route,
                    {
                        "format": "swan-ui.project-board/v1",
                        "manifest": {
                            "resources": [
                                {
                                    "id": "button",
                                    "title": "GlassButton",
                                    "source": "glass",
                                    "author": "Bilal Abdullah Gürşen",
                                    "license": "MIT",
                                    "path": "/docs/button",
                                    "note": "GlassButton primary CTA",
                                    "sectionTitle": "Actions",
                                },
                                {
                                    "id": "21st-demo",
                                    "title": "Signal Waveform",
                                    "source": "21st",
                                    "author": "Sample Author",
                                    "license": "MIT",
                                    "path": "/components/21st?item=21st-demo",
                                    "note": "Keep waveform keys reachable",
                                    "sectionTitle": "Detail",
                                },
                                {
                                    "id": "hidden-item",
                                    "title": "Hidden Resource",
                                    "source": "creator",
                                    "path": "/community?item=hidden-item",
                                    "sectionTitle": "Private",
                                },
                            ],
                            "skipped": {"locked": 1},
                        },
                    },
                )
            return json_response(route, {"error": "method"}, 405)
        if path.startswith("/api/"):
            return json_response(route, {"error": "not mocked"}, 404)
        if request.method != "GET":
            return route.abort()
        return route.continue_()


def wait_studio(page):
    # Hydration and the workflow above the studio can shift its placeholder.
    # Keep it in view until IntersectionObserver loads the actual studio.
    page.wait_for_function(
        """() => {
            const shell = document.querySelector('.ai-studio-shell')
            if (!shell) return false
            if (shell.dataset.aiStudio === 'failed') throw new Error('AI studio failed to load')
            if (shell.querySelector('[data-testid=ai-delivery-studio]')) return true
            const {top, bottom} = shell.getBoundingClientRect()
            if (top >= innerHeight || bottom <= 0)
                shell.scrollIntoView({block: 'center', behavior: 'instant'})
            return false
        }""",
        polling=200,
        timeout=30000,
    )
    expect(page.locator("[data-testid=ai-delivery-studio]")).to_be_visible(timeout=30000)
    page.wait_for_function("() => !document.querySelector('.ais-loading')", timeout=10000)


def choose_swan(page, field: str, value: str, count: int | None = None):
    """Open the actual SDK picker, including its portalled option list."""
    trigger = page.locator(field + " .swan-choice")
    trigger.click()
    options = page.locator(".swan-options-list:visible .swan-option")
    if count is not None:
        expect(options).to_have_count(count)
    option = page.locator(f'.swan-options-list:visible .swan-option[data-value="{value}"]')
    expect(option).to_be_visible()
    label = option.inner_text().strip()
    option.click()
    expect(trigger.locator(".swan-choice-text")).to_have_text(label)
    expect(option).not_to_be_visible()


def align_for_screenshot(section):
    # Align the section below the sticky header even if a child input already
    # has focus and the section only partially intersects the viewport.
    section.evaluate(
        "element => element.scrollIntoView({block: 'start', behavior: 'instant'})"
    )


def save_download(page, locator, filename: str, output: Path) -> Path:
    with page.expect_download(timeout=15000) as pending:
        locator.click()
    download = pending.value
    assert download.suggested_filename == filename, download.suggested_filename
    target = output / filename
    download.save_as(str(target))
    assert target.stat().st_size > 100
    return target


def run(base: str, output: Path):
    output.mkdir(parents=True, exist_ok=True)
    guard_summary = {}
    browser_errors: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        try:
            # 1. Main workflow: search, save, reorder, settings, attribution, copy, downloads, import/export.
            context = browser.new_context(viewport={"width": 1440, "height": 1080}, accept_downloads=True)
            context.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
            guard = NetworkGuard(base)
            guard.install(context)
            page = context.new_page()
            page.on("pageerror", lambda error: browser_errors.append(str(error)[:250]))
            page.goto(base + "/docs/ai", wait_until="domcontentloaded", timeout=45000)
            wait_studio(page)
            expect(page.locator("[data-testid=ai-library-empty]")).to_be_visible()

            search = page.locator(".sai-directory input").first
            search.fill("Signal")
            expect(page.locator(".sai-results .ai-result-save")).to_have_count(1, timeout=12000)
            expect(page.locator(".sai-results")).to_contain_text("Signal Waveform")
            page.locator(".sai-results .ai-result-save").first.click()
            expect(page.locator("[data-testid=ai-library-count]")).to_contain_text("1")
            search.fill("Glass")
            expect(page.locator(".sai-results .ai-result-save")).to_have_count(1, timeout=12000)
            expect(page.locator(".sai-results")).to_contain_text("GlassButton")
            page.locator(".sai-results .ai-result-save").first.click()
            expect(page.locator("[data-testid=ai-library-count]")).to_contain_text("2")
            entries = page.locator("[data-testid=ai-library-entry]")
            expect(entries).to_have_count(2)
            page.wait_for_timeout(500)
            titles = [entries.nth(i).locator(".ais-entry-title strong").inner_text() for i in range(2)]
            assert titles == ["GlassButton", "Signal Waveform"], titles
            page.get_by_role("button", name="上移 · Signal Waveform").click()
            titles = [entries.nth(i).locator(".ais-entry-title strong").inner_text() for i in range(2)]
            assert titles == ["Signal Waveform", "GlassButton"], titles
            page.get_by_role("button", name="置顶此资源 · GlassButton").click()
            expect(entries.first.locator(".ais-entry-title strong")).to_have_text("GlassButton")
            expect(entries.first).to_have_attribute("data-pinned", "true")

            entries.first.locator(".ais-entry-copy").click()
            page.locator("#ais-note-0").fill("保留键盘反馈和玻璃折射")
            page.locator("#ais-tags-0").fill("auth, glass, keyboard")
            page.get_by_role("button", name="保存备注与标签").click()
            expect(page.locator("[data-testid=ai-studio-notice]")).to_contain_text("备注与标签已保存")

            choose_swan(page, "#ais-target", "claude")
            choose_swan(page, "#ais-pm", "pnpm")
            page.locator("#ais-stack").fill("React 19, Next.js")
            page.locator("#ais-stack").press("Enter")
            page.locator("#ais-tokens").fill("--brand: #285fea\n--radius: 18px")
            page.locator("#ais-tokens").blur()
            page.locator("#ais-project-title").fill("会员中心改版")
            page.locator("#ais-project-notes").fill("先完成按钮，再核对波形振幅与键盘操作。")
            expect(page.locator("[data-testid=ai-delivery-count]")).to_have_text("2")
            expect(page.locator("[data-testid=ai-delivery-plan]")).to_contain_text("GlassButton")
            expect(page.locator("[data-testid=ai-delivery-plan]")).to_contain_text("Signal Waveform")
            expect(page.locator("[data-testid=ai-delivery-plan]")).to_contain_text("@base-ui/react")

            output_text = page.locator("[data-testid=ai-output-code]").inner_text()
            for expected in (
                "会员中心改版",
                "GlassButton",
                "Signal Waveform",
                "Sample Author",
                "A. Maker",
                "MIT",
                "Liquid Glass UI",
                "Bilal Abdullah Gürşen",
                "https://github.com/bilalgursen/liquid-glass",
                "--brand: #285fea",
                "AI 目标 · claude",
                "pnpm",
            ):
                assert expected in output_text, f"prompt missing {expected!r}"
            assert "token=private" not in output_text and "127.0.0.1" not in output_text, "unsafe or local URL leaked into cloud prompt"
            align_for_screenshot(page.locator(".ais-head"))
            page.wait_for_timeout(200)
            page.screenshot(path=str(output / "ai-studio-desktop.png"), full_page=False)

            page.locator(".ais-tab").first.focus()
            page.keyboard.press("ArrowRight")
            expect(page.locator(".ais-tab").nth(1)).to_have_attribute("aria-selected", "true")
            expect(page.locator("[data-testid=ai-output-code]")).to_contain_text("会员中心改版")
            page.keyboard.press("End")
            expect(page.locator(".ais-tab").nth(2)).to_have_attribute("aria-selected", "true")
            expect(page.locator("[data-testid=ai-output-code]")).to_contain_text('"schema": "swan-ai-delivery:1"')
            page.keyboard.press("Home")
            expect(page.locator(".ais-tab").first).to_have_attribute("aria-selected", "true")

            page.locator("[data-testid=ai-copy-prompt]").click()
            expect(page.locator("[data-testid=ai-studio-notice]")).to_contain_text("已复制到剪贴板")
            clipboard = page.evaluate("navigator.clipboard.readText()")
            assert "Bilal Abdullah Gürşen" in clipboard and "Signal Waveform" in clipboard
            assert "token=private" not in clipboard

            before_files = len(guard.file_requests)
            page.locator("[data-testid=ai-read-sources]").click()
            page.wait_for_function("() => document.querySelector('.ais-source-box')?.innerText.includes('含已读取源码')", timeout=15000)
            assert len(guard.file_requests) - before_files == 5, guard.file_requests[before_files:]

            md = save_download(page, page.get_by_role("button", name="下载 MD", exact=True), "swan-ai-delivery.md", output)
            markdown = md.read_text(encoding="utf-8")
            assert "Liquid Glass UI" in markdown and "已授权且完整的源码" in markdown and "Signal Waveform" in markdown
            js = save_download(page, page.get_by_role("button", name="下载 JSON", exact=True), "swan-ai-delivery.json", output)
            document = json.loads(js.read_text(encoding="utf-8"))
            assert document["schema"] == "swan-ai-delivery:1"
            assert len(document["items"]) == 2 and len(document["sources"]) == 5
            assert document["attribution"]["author"] == "Bilal Abdullah Gürşen"
            zpath = save_download(page, page.locator("[data-testid=ai-download-zip]"), "swan-ai-delivery.zip", output)
            with zipfile.ZipFile(zpath) as archive:
                assert archive.testzip() is None
                names = archive.namelist()
                for required in ("manifest.json", "README.md", "delivery-prompt.md", "ATTRIBUTION.md"):
                    assert required in names, names
                assert any(name.startswith("tasks/") for name in names)
                assert sum(name.startswith("component-files/") for name in names) == 5, names
                manifest = json.loads(archive.read("manifest.json"))
                assert manifest["attribution"]["project"] == "Liquid Glass UI"

            exported = save_download(page, page.get_by_role("button", name="导出 JSON", exact=True), "swan-ai-library.json", output)
            library_json = json.loads(exported.read_text(encoding="utf-8"))
            assert library_json["schema"] == "swan-ai-library:1"
            assert library_json["settings"]["target"] == "claude"
            assert library_json["items"][0]["note"] == "保留键盘反馈和玻璃折射"
            assert library_json["items"][0]["tags"] == ["auth", "glass", "keyboard"]

            page.reload(wait_until="domcontentloaded")
            wait_studio(page)
            expect(page.locator("[data-testid=ai-library-entry]")).to_have_count(2)
            expect(page.locator("#ais-target .swan-choice-text")).to_have_text("Claude Code")
            expect(page.locator("#ais-pm .swan-choice-text")).to_have_text("pnpm")
            expect(page.locator("[data-testid=ai-library-entry]").first).to_contain_text("GlassButton")
            expect(page.locator("[data-testid=ai-library-entry]").first).to_contain_text("Bilal Abdullah Gürşen")

            page.get_by_role("button", name="清空本机库", exact=True).click()
            page.get_by_role("button", name=re.compile(r"确认清空 2 项")).click()
            expect(page.locator("[data-testid=ai-library-empty]")).to_be_visible()
            page.get_by_role("button", name="导入", exact=True).click()
            page.get_by_label("粘贴 JSON").fill(exported.read_text(encoding="utf-8"))
            page.get_by_role("button", name="验证并导入").click()
            expect(page.locator("[data-testid=ai-library-entry]")).to_have_count(2)
            page.get_by_role("button", name="导入", exact=True).click()
            page.get_by_label("粘贴 JSON").fill('{"schema":"swan-ai-library:1","items":[{"id":"../bad"}],"settings":{}}')
            page.get_by_role("button", name="验证并导入").click()
            expect(page.locator("[data-testid=ai-import-panel] [role=alert]")).to_be_visible()
            expect(page.locator("[data-testid=ai-library-entry]")).to_have_count(2)
            page.get_by_role("button", name="取消", exact=True).click()

            expect(page.locator("[data-testid=ai-tool-cli]")).to_contain_text("Swan UI CLI")
            expect(page.locator("[data-testid=ai-tool-vscode]")).to_contain_text("Swan UI for VS Code")
            expect(page.locator("[data-testid=ai-tool-cli]")).to_contain_text(base)
            expect(page.locator("[data-testid=ai-tool-cli]")).to_contain_text("npm install -g")
            expect(page.locator("[data-testid=ai-tool-vscode]")).to_contain_text("swan-ui-ai-1.0.0.vsix")
            expect(page.locator("[data-testid=ai-attribution-note]")).to_contain_text("Liquid Glass UI")
            page.locator("[data-testid=ai-account-import-toggle]").click()
            expect(page.locator("[data-testid=ai-account-signed-out]")).to_be_visible()
            expect(page.locator("[data-testid=ai-account-signed-out]")).to_contain_text("还没有登录天鹅 UI")
            page.locator("[data-testid=ai-account-import-panel] [aria-label=关闭]").click()
            expect(page.locator("[data-testid=ai-account-import-panel]")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            assert not guard.external, guard.external
            guard_summary["main"] = {"api": len(guard.api), "files": len(guard.file_requests), "external": len(guard.external)}
            context.close()

            # 2. API unavailable: local library and tools still work without a fake connection state.
            offline = browser.new_context(viewport={"width": 1100, "height": 900})
            off_guard = NetworkGuard(base, "offline")
            off_guard.install(offline)
            seed = {"schema": "swan-ai-library:1", "items": [{"id": "offline-saved", "title": "Offline Saved", "source": "community", "author": "Local Author", "license": "MIT", "files": ["App.tsx"], "addedAt": "2026-12-15T00:00:00.000Z"}], "settings": {"target": "cursor", "packageManager": "npm"}}
            offline.add_init_script("try{if(location.protocol==='http:')localStorage.setItem('swan-ai-library:1'," + json.dumps(json.dumps(seed)) + ")}catch{}")
            opage = offline.new_page()
            opage.goto(base + "/docs/ai", wait_until="domcontentloaded")
            opage.wait_for_selector(".sai-error", timeout=30000)
            wait_studio(opage)
            expect(opage.locator(".sai-state")).to_contain_text("仅文档可用")
            expect(opage.locator("[data-testid=ai-library-entry]")).to_have_count(1)
            expect(opage.locator("[data-testid=ai-library-entry]")).to_contain_text("Offline Saved")
            expect(opage.locator("[data-testid=ai-tool-cli]")).to_be_visible()
            expect(opage.locator("[data-testid=ai-output-code]")).to_contain_text("Offline Saved")
            assert not off_guard.external
            guard_summary["offline"] = {"api": len(off_guard.api), "external": len(off_guard.external)}
            offline.close()

            # 3. Corrupt storage offers backup/recovery and never silently overwrites it.
            # Seed once for this origin, so a reload cannot recreate cleared data.
            damaged = "{not-json"
            corrupt = browser.new_context(
                viewport={"width": 900, "height": 800},
                accept_downloads=True,
                storage_state={"cookies": [], "origins": [
                    {"origin": base, "localStorage": [{"name": "swan-ai-library:1", "value": damaged}]},
                ]},
            )
            cguard = NetworkGuard(base)
            cguard.install(corrupt)
            cpage = corrupt.new_page()
            cpage.on("pageerror", lambda error: browser_errors.append(str(error)[:250]))
            cpage.goto(base + "/docs/ai", wait_until="domcontentloaded")
            wait_studio(cpage)
            cpage.wait_for_selector("[data-testid=ai-library-corrupt]", timeout=30000)
            expect(cpage.locator("[data-testid=ai-library-corrupt]")).to_contain_text("本机库数据无法读取")
            with cpage.expect_download(timeout=15000) as pending:
                cpage.get_by_role("button", name="导出原始数据", exact=True).click()
            backup = pending.value
            assert backup.suggested_filename == "swan-ai-library-raw-backup.json"
            assert backup.path().read_bytes() == damaged.encode("utf-8")
            assert cpage.evaluate("localStorage.getItem('swan-ai-library:1')") == damaged
            cpage.get_by_role("button", name="清空损坏数据并重建").click()
            expect(cpage.locator("[data-testid=ai-library-empty]")).to_be_visible()
            assert cpage.evaluate("localStorage.getItem('swan-ai-library:1')") is None
            cpage.reload(wait_until="domcontentloaded")
            wait_studio(cpage)
            expect(cpage.locator("[data-testid=ai-library-empty]")).to_be_visible()
            assert not cguard.external, cguard.external
            guard_summary["corrupt"] = {"api": len(cguard.api), "external": len(cguard.external)}
            corrupt.close()

            # 4. Quota failure is reported and not presented as a successful save.
            quota = browser.new_context(viewport={"width": 900, "height": 800})
            quota.add_init_script(
                "const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){"
                "if(k==='swan-ai-library:1')throw new DOMException('full','QuotaExceededError');return original.call(this,k,v)};"
            )
            qguard = NetworkGuard(base)
            qguard.install(quota)
            qpage = quota.new_page()
            qpage.goto(base + "/docs/ai", wait_until="domcontentloaded")
            wait_studio(qpage)
            qpage.evaluate("window.dispatchEvent(new CustomEvent('swan-ai:library-add',{detail:{requestId:'q1',id:'quota-item',title:'Quota Item',source:'community'}}))")
            expect(qpage.locator("[data-testid=ai-studio-notice]")).to_have_attribute("data-tone", "error")
            expect(qpage.locator("[data-testid=ai-library-count]")).to_contain_text("0")
            assert not qguard.external, qguard.external
            guard_summary["quota"] = {"api": len(qguard.api), "external": len(qguard.external)}
            quota.close()

            # 5. Account batches import saved folders and project boards through explicit clicks only.
            account = browser.new_context(viewport={"width": 390, "height": 900})
            aguard = NetworkGuard(base, "account")
            aguard.install(account)
            apage = account.new_page()
            apage.on("pageerror", lambda error: browser_errors.append(str(error)[:250]))
            apage.goto(base + "/docs/ai", wait_until="domcontentloaded", timeout=45000)
            wait_studio(apage)
            expect(apage.locator("[data-testid=ai-library-entry]")).to_have_count(0)
            apage.locator("[data-testid=ai-account-import-toggle]").click()
            expect(apage.locator("[data-testid=ai-account-import-panel]")).to_be_visible()
            choose_swan(apage, "[data-testid=ai-account-batch]", "folder:folder-1", count=3)
            apage.locator("[data-testid=ai-account-start]").click()
            expect(apage.locator("[data-testid=ai-account-result]")).to_contain_text("已加入或更新 2 项，跳过 1 项", timeout=15000)
            expect(apage.locator("[data-testid=ai-library-entry]")).to_have_count(2)
            expect(apage.locator("[data-testid=ai-library-list]")).to_contain_text("GlassButton")
            expect(apage.locator("[data-testid=ai-library-list]")).to_contain_text("Signal Waveform")
            assert "Hidden Resource" not in apage.locator("[data-testid=ai-library-list]").inner_text()

            apage.locator("[data-testid=ai-account-result] .ais-btn").first.click()
            expect(apage.locator("[data-testid=ai-account-batch]")).to_be_visible()
            choose_swan(apage, "[data-testid=ai-account-batch]", "board:board-1")
            apage.locator("[data-testid=ai-account-start]").click()
            expect(apage.locator("[data-testid=ai-account-result]")).to_contain_text("已加入或更新 2 项，跳过 2 项", timeout=15000)
            expect(apage.locator("[data-testid=ai-account-result]")).to_contain_text("另有 1 项因当前 AI 权限")
            assert len(aguard.account_board_exports) == 1, aguard.account_board_exports
            export = aguard.account_board_exports[0]
            assert export["account"] == "acct-demo", export
            assert export["body"]["action"] == "export" and export["body"]["id"] == "board-1", export
            assert export["body"]["locale"] == "zh", export
            assert export["body"]["origin"] == base, export
            glass_entry = apage.locator("[data-testid=ai-library-entry]").filter(has_text="GlassButton")
            expect(glass_entry).to_have_count(1)
            glass_entry.locator(".ais-entry-copy").click()
            expect(glass_entry.locator("textarea.ais-control")).to_have_value("GlassButton primary CTA")
            expect(glass_entry.locator("input.ais-control")).to_have_value("导航")
            assert apage.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            panel_overflow = apage.evaluate(
                "() => { const root=document.querySelector('[data-testid=ai-account-import-panel]');"
                "const r=root?.getBoundingClientRect(); return r ? {left:r.left,right:r.right,win:innerWidth}:null }"
            )
            assert panel_overflow and panel_overflow["left"] >= -1 and panel_overflow["right"] <= panel_overflow["win"] + 1, panel_overflow
            align_for_screenshot(apage.locator("[data-testid=ai-account-import-panel]"))
            apage.wait_for_timeout(200)
            apage.screenshot(path=str(output / "ai-account-batches-mobile.png"), full_page=False)
            assert not aguard.external, aguard.external
            guard_summary["account"] = {
                "api": len(aguard.api),
                "boardExports": len(aguard.account_board_exports),
                "external": len(aguard.external),
            }
            account.close()

            # 6. Five locales, keyboard focus movement and narrow dark mobile layout.
            for locale, (path, heading) in LOCALES.items():
                lc = browser.new_context(viewport={"width": 390, "height": 844} if locale != "zh" else {"width": 320, "height": 820})
                lguard = NetworkGuard(base)
                lguard.install(lc)
                lp = lc.new_page()
                lp.goto(base + path, wait_until="domcontentloaded", timeout=45000)
                wait_studio(lp)
                expect(lp.locator("#ais-heading")).to_have_text(heading)
                expect(lp.locator("[data-testid=ai-tool-cli]")).to_be_visible()
                expect(lp.locator("[data-testid=ai-tool-vscode]")).to_be_visible()
                if locale == "zh":
                    lp.evaluate("document.documentElement.dataset.theme='dark'")
                    lp.locator("#ais-target .swan-choice").focus()
                    lp.keyboard.press("Tab")
                    expect(lp.locator("#ais-pm .swan-choice")).to_be_focused()
                    align_for_screenshot(lp.locator(".ais-head"))
                    lp.wait_for_timeout(250)
                    lp.screenshot(path=str(output / "ai-studio-mobile-dark-320.png"), full_page=False)
                overflow = lp.evaluate(
                    "() => { const root=document.querySelector('[data-testid=ai-delivery-studio]');"
                    "return {doc:document.documentElement.scrollWidth,win:innerWidth,left:root.getBoundingClientRect().left,right:root.getBoundingClientRect().right} }"
                )
                assert overflow["doc"] <= overflow["win"] + 1, (locale, overflow)
                assert overflow["left"] >= -1 and overflow["right"] <= overflow["win"] + 1, (locale, overflow)
                assert not lguard.external, (locale, lguard.external)
                guard_summary[locale] = {"overflow": overflow, "external": len(lguard.external)}
                lc.close()
        finally:
            browser.close()
    assert not browser_errors, browser_errors
    report = {
        "ok": True,
        "base": base,
        "guards": guard_summary,
        "screenshots": ["ai-studio-desktop.png", "ai-studio-mobile-dark-320.png", "ai-account-batches-mobile.png"],
    }
    (output / "ai-browser-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base")
    parser.add_argument("--public", type=Path, default=DEFAULT_PUBLIC)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    if args.base:
        run(args.base.rstrip("/"), args.output)
    else:
        with StaticSite(args.public) as site:
            run(site.base, args.output)


if __name__ == "__main__":
    main()
