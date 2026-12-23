"""RLC damping comparison in the exact offline app; optionally save proof."""
import argparse
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("html")
p.add_argument("--browser", default="chromium", choices=["chromium", "firefox"])
p.add_argument("--bin")
p.add_argument("--shot")
a = p.parse_args()

with sync_playwright() as w:
    engine = getattr(w, a.browser)
    opts = {"executable_path": a.bin} if a.bin else {}
    if a.browser == "chromium":
        opts["args"] = ["--no-sandbox"]
    with engine.launch(**opts) as b:
        context = b.new_context(viewport={"width": 1440, "height": 1000}, offline=True)
        page = context.new_page()
        errors, network = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        page.goto(Path(a.html).resolve().as_uri())
        page.select_option("#exercise-select", "step23-rlc")
        page.locator("#power-toggle").click()
        opener = page.locator("#g23-board-step")
        run = page.locator("[data-step=run]")
        pin = page.locator("[data-step=pin]")
        opener.click()
        page.locator("[data-step=duration]").fill("2")
        run.click()
        expect(page.locator("[data-step=b-summary]")).to_contain_text(re.compile(r"11\.6[0-5]? V"), timeout=5000)
        pin.click()
        page.keyboard.press("Escape")
        page.locator('[data-component-id="R1"] .gb-handle').click()
        resistance = page.locator("#inspector").get_by_label("Resistance", exact=True)
        resistance.fill("200")
        resistance.press("Enter")
        opener.click()
        expect(page.locator("[data-step=csv]")).to_be_disabled()
        run.click()
        expect(page.locator(".gt23-reference")).to_have_count(2)
        expect(page.locator("[data-step=b-summary]")).to_contain_text("10 V")
        if a.shot:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=a.shot, animations="disabled")
        page.locator("[data-step=duration]").fill("3")
        expect(page.locator("[data-step=csv]")).to_be_disabled()
        run.click()
        expect(page.locator(".gt23-reference")).to_have_count(0)
        assert not errors and not network, (errors, network)
        print("The wired board changes from about 11.62 V peak to 10 V after 100→200 Ω. "
              "Reference overlays only within the same wiring and window; stale CSV is disabled.")
