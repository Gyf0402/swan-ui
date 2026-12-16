"""Capture the published Liquid Glass demos in an isolated, offline Chromium.

Run python tools/glass-posters.py after building liquid-glass. Requires the
project's Node runtime, Pillow, Playwright and Playwright Chromium. Use
--public PATH for a saved static build and --sheet PATH.png to review the set.
The checked-in frames use Pillow 11.3.0 and Playwright 1.60.0 on Windows.
"""

import argparse
import io
import json
import re
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


SITE = Path(__file__).resolve().parents[1] / "liquid-glass"
OUTPUT = SITE / "src/site/collection/glass-posters"
ORIGIN = "http://127.0.0.1:4372"  # Synthetic origin only. No server is started.
LOCALES = {"zh": "zh-CN", "en": "en-US", "ja": "ja-JP", "ko": "ko-KR", "tr": "tr-TR"}
THEMES = ("light", "dark")
WIDTH, HEIGHT, SCALE = 504, 315, 2
COLUMNS = 3
NOW = datetime.fromisoformat("2026-12-16T07:30:00+08:00")

# Keep the site's actual .sw-sample sizes, transforms and background. The
# live gallery adds chrome, rounded corners and a border around the poster.
STAGE = f"""
body:has(.sw-grid) :not(.sw-grid,.sw-grid *,:has(.sw-grid)),
.sw-card > :not(.sw-cover), .sw-cover::after, .sw-cover > :not(.sw-poster,.sw-sample) {{
  display: none !important;
}}
.sw-gallery .sw-grid {{
  position: fixed !important; inset: 2px auto auto 2px !important;
  grid-template-columns: repeat({COLUMNS},{WIDTH}px) !important;
  grid-auto-rows: {HEIGHT}px !important; gap: 0 !important;
}}
.sw-cover[data-kind=glass] {{ border-radius: 0 !important; aspect-ratio: 1.6 !important; }}
"""


def catalog():
    # Use the actual public list. Unreleased demos also exist in the source.
    result = subprocess.check_output([
        "node", "--experimental-strip-types", "--input-type=module", "-e",
        "import {CATALOG} from './src/docs/content.ts';"
        "console.log(JSON.stringify(Object.fromEntries(CATALOG.map(d=>[d.slug,d.hero]))))",
    ], cwd=SITE)
    items = json.loads(result)
    if len(items) != 21 or len(set(items.values())) != len(items) or not all(
        re.fullmatch(r"[a-z0-9-]+", name) for name in items.values()
    ):
        raise ValueError("Check the published demo list before updating the posters")
    return items


def local_only(route, public, page_path):
    url = urlsplit(route.request.url)
    if f"{url.scheme}://{url.netloc}" != ORIGIN:
        return route.abort()
    if url.path == page_path:
        return route.fulfill(path=public / (page_path[1:] + ".html"))
    if url.path.startswith(("/assets/", "/fonts/")):
        asset = (public / url.path[1:]).resolve()
        if asset.is_relative_to(public) and asset.is_file():
            return route.fulfill(path=asset)
    # The gallery's offline fallback reads only the bundled catalog.
    return route.fulfill(status=404)


def capture(browser, public, items, locale, theme):
    path = ("" if locale == "zh" else "/" + locale) + "/components"
    rows = (len(items) + COLUMNS - 1) // COLUMNS
    context = browser.new_context(
        viewport={"width": COLUMNS * WIDTH + 4, "height": rows * HEIGHT + 4},
        device_scale_factor=SCALE, locale=LOCALES[locale], timezone_id="Asia/Shanghai",
        color_scheme=theme, reduced_motion="reduce", offline=True, service_workers="block",
    )
    try:
        context.route("**/*", lambda route: local_only(route, public, path))
        context.add_init_script("window.__SWAN_CAPTURE_POSTERS__ = true")
        page = context.new_page()
        page.clock.set_fixed_time(NOW)
        page.goto(ORIGIN + path + "?group=glass", wait_until="domcontentloaded")
        page.add_style_tag(content=STAGE)
        page.wait_for_function("""n => document.querySelectorAll(
            '.sw-card .sw-cover[data-kind=glass] .sw-sample > :first-child'
        ).length === n""", arg=len(items))
        page.evaluate("document.fonts.ready")
        # Each reel starts at an offset. Wait for the 09:00 sample and both
        # live glass cards to settle, even on a slow software renderer.
        page.wait_for_function("""day => {
          const selected = key => [...document.querySelectorAll(
            '[data-reel=' + key + '] [data-reel-drum]:not([data-reel-window]) [data-reel-item]'
          )].find(item => item.style.opacity === '1')?.textContent
          return selected('minute') === '00' && selected('day') === day &&
            document.querySelectorAll('.sw-card[data-id=card] [data-glass-ready]').length === 2
        }""", arg=str((NOW + timedelta(days=1)).day))
        page.evaluate("""async () => {
          await Promise.all(document.getAnimations().filter(a =>
            Number.isFinite(a.effect?.getTiming().iterations)).map(a => a.finished.catch(() => {})))
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }""")
        lang, scheme, boxes = page.evaluate("""() => [
          document.documentElement.lang, document.documentElement.dataset.theme,
          [...document.querySelectorAll('.sw-grid .sw-cover[data-kind=glass]')].map(el => {
            const {x,y,width,height} = el.getBoundingClientRect()
            return [el.closest('.sw-card').dataset.id,x,y,width,height]
          })
        ]""")
        if lang != locale or scheme != theme or sorted(b[0] for b in boxes) != sorted(items):
            raise ValueError(f"Wrong gallery for {locale}/{theme}")
        frame = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
        for i, (slug, x, y, w, h) in enumerate(boxes):
            if (x, y, w, h) != (2 + i % COLUMNS * WIDTH, 2 + i // COLUMNS * HEIGHT, WIDTH, HEIGHT):
                raise ValueError(f"Unexpected cover geometry for {slug}")
            tile = frame.crop((x * SCALE, y * SCALE, (x + w) * SCALE, (y + h) * SCALE))
            if max(hi - lo for lo, hi in tile.getextrema()) < 40:
                raise ValueError(f"Blank cover for {slug}/{locale}/{theme}")
            data = io.BytesIO()
            tile.save(data, "WEBP", quality=90, method=5)
            yield items[slug], data.getvalue()
    finally:
        context.close()


def contact_sheet(path, items, frames):
    sheet = Image.new("RGB", (COLUMNS * 536, 7 * 196), "#f7f7f8")
    draw = ImageDraw.Draw(sheet)
    for i, (slug, hero) in enumerate(items.items()):
        x, y = 12 + i % COLUMNS * 536, 8 + i // COLUMNS * 196
        draw.text((x, y), slug, fill="#212126")
        for j, theme in enumerate(THEMES):
            image = Image.open(io.BytesIO(frames[hero, theme, "zh"]))
            sheet.paste(image.resize((256, 160), Image.Resampling.LANCZOS), (x + j * 256, y + 18))
    sheet.save(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", type=Path, default=SITE / ".output/public")
    parser.add_argument("--sheet", type=Path)
    args = parser.parse_args()
    public = args.public.resolve(strict=True)
    items = catalog()
    frames, files = {}, {}
    with sync_playwright() as driver:
        browser = driver.chromium.launch()
        for locale in LOCALES:
            for theme in THEMES:
                print(f"Capturing {locale}/{theme}")
                for hero, data in capture(browser, public, items, locale, theme):
                    frames[hero, theme, locale] = data
        browser.close()

    # Materialize only a complete set. Equivalent locales share a single URL.
    for hero in items.values():
        for theme in THEMES:
            groups = {}
            for locale in LOCALES:
                groups.setdefault(frames[hero, theme, locale], []).append(locale)
            for data, locales in groups.items():
                files[f"{hero}.{theme}.{'-'.join(locales)}.webp"] = data
    if args.sheet:
        contact_sheet(args.sheet, items, frames)
    for name, data in files.items():
        (OUTPUT / name).write_bytes(data)
    for old in OUTPUT.glob("*.webp"):
        if old.name not in files and re.fullmatch(r"[a-z0-9-]+\.(light|dark)\.[a-z-]+\.webp", old.name):
            old.unlink()
    print(f"{len(frames)} frames, {len(files)} files, {sum(map(len, files.values())):,} bytes")


if __name__ == "__main__":
    main()
