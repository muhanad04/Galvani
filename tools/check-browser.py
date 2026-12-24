#!/usr/bin/env python3
"""Run the browser suites against a built Galvani HTML file, several at a time.

    python tools/check-browser.py                  # build, then every suite
    python tools/check-browser.py rack24 menus24   # build, then only these
    python tools/check-browser.py --html old.html  # check an existing build

Browsers come from Playwright's own install (python -m playwright install
chromium firefox) unless --chrome or --firefox names an executable. Logs and
screenshots go to proof/. Suites are independent processes, so they can overlap;
--jobs limits how many browsers run at once.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
HTML, CHROME, FIREFOX, PROOF = object(), object(), object(), object()
C = ["--chrome", CHROME]
# Longest first, so a slow suite never starts alone at the end. A colon names one
# independent group of a suite that is too long to run in one piece.
SUITES = {
    "release28-browser": [HTML, *C, "--proof", PROOF],
    "release29-browser": [HTML, *C, "--proof", PROOF],
    "workbench32-browser": [HTML, *C, "--proof", PROOF],
    "transformer-browser": [HTML, *C, "--proof", PROOF],
    "ui27-browser": [HTML, *C, "--proof", PROOF],
    "drawing25-browser:divider": [HTML, *C, "--proof", PROOF, "--only", "divider,rc"],
    "drawing25-browser:commission": [HTML, *C, "--proof", PROOF, "--only", "commission,parallel"],
    "drawing25-browser:edge": [HTML, *C, "--proof", PROOF, "--only", "edge"],
    "drawing25-browser:small": [HTML, *C, "--proof", PROOF, "--only", "phone,art"],
    "physics26-browser": [HTML, *C, "--proof", PROOF],
    "operator26-browser": [HTML, *C, "--proof", PROOF],
    "e2e": [HTML, *C],
    "labs22": [HTML, *C],
    "labs23": [HTML, *C],
    "rack24:build": [HTML, *C, "--proof", PROOF, "--only", "geo,menus,edits,layouts"],
    "rack24:measure": [HTML, *C, "--proof", PROOF, "--only", "measure,picker,gestures,carryover"],
    "rack24:analyse": [HTML, *C, "--proof", PROOF, "--only", "spectrum,commissioning,phasor,mobile"],
    "menus24": [HTML, *C],
    "extra21": [HTML, *C],
    "navigation_and_power": [HTML, *C],
    "troubleshooting22": [HTML, *C],
    "controls27-browser": [HTML, *C],
    "equipment-art25-browser": [HTML, *C, "--proof", PROOF],
    "phase-supply28-browser": [HTML, *C, "--proof", PROOF],
    "polish31-browser": [HTML, *C, "--proof", PROOF],
    "preview26-browser": [HTML, *C, "--proof", PROOF],
    "print25-browser": [HTML, *C, "--proof", PROOF],
    "notebook26_browser": [HTML, "--chromium", CHROME, "--proof", PROOF],
    "synchroscope24-browser": [HTML, *C],
    "vector24-browser": [HTML, *C],
    "step-overlay23": [HTML, "--bin", CHROME],
    "gestures21": [HTML],
    "spectrum24-browser": [HTML],
    "workbench32-browser:firefox": [HTML, "--browser", "firefox", "--firefox", FIREFOX, "--proof", PROOF],
    # These speak WebDriver BiDi to a stock Firefox; Playwright's build does not answer them.
    "firefox24": [HTML],
    "firefox25": [HTML],
}


def installed(name):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        path = Path(getattr(p, name).executable_path)
    if path.is_file():
        return str(path)
    # Another Playwright (npm, for instance) may have installed a newer revision.
    found = sorted(path.parents[1].parent.glob(f"{name}-*/*/{path.name}"), key=lambda f: f.stat().st_mtime)
    return str(found[-1]) if found else None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("suites", nargs="*", metavar="suite", help="suite names; default is all")
    p.add_argument("--html", type=Path, help="existing build to check; default rebuilds Open_Galvani.html")
    p.add_argument("--chrome")
    p.add_argument("--firefox", help="a stock Firefox; also enables the firefox24 and firefox25 suites")
    p.add_argument("--jobs", type=int, default=min(4, max(1, (os.cpu_count() or 2) // 2)))
    p.add_argument("--timeout", type=int, default=240, help="seconds allowed per suite")
    a = p.parse_args()
    chosen = [n for n in SUITES if not a.suites or n in a.suites or n.split(":")[0] in a.suites]
    unknown = {n for n in a.suites if not any(n in (c, c.split(":")[0]) for c in chosen)}
    if unknown:
        p.error("unknown suite: " + ", ".join(sorted(unknown)))
    if not a.html:
        subprocess.run([sys.executable, "tools/build.py"], cwd=ROOT, check=True)
    html = (a.html or ROOT / "Open_Galvani.html").resolve()
    chrome = a.chrome or installed("chromium")
    firefox = a.firefox or installed("firefox")
    if not chrome:
        p.error("no Chromium; run: python -m playwright install chromium")
    proof = ROOT / "proof"
    proof.mkdir(exist_ok=True)
    env = dict(os.environ, CHROME_BIN=chrome, CHROMIUM_BIN=chrome, PYTHONUTF8="1")
    if firefox:
        env["FIREFOX_BIN"] = firefox

    def run(name):
        if name.startswith("firefox") and not a.firefox or name.endswith(":firefox") and not firefox:
            return name, "SKIPPED", 0.0
        slug = name.replace(":", "-")
        shots = proof / slug
        shutil.rmtree(shots, ignore_errors=True)
        words = {id(HTML): str(html), id(CHROME): chrome, id(FIREFOX): firefox, id(PROOF): str(shots)}
        args = [words.get(id(x), x) for x in SUITES[name]]
        start = time.monotonic()
        with (proof / f"{slug}.log").open("w", encoding="utf-8") as log:
            try:
                rc = subprocess.run([sys.executable, f"tests/{name.split(':')[0]}.py", *args], cwd=ROOT, env=env,
                                    stdout=log, stderr=subprocess.STDOUT, timeout=a.timeout).returncode
            except subprocess.TimeoutExpired:
                rc = "timeout"
        return name, "passed" if rc == 0 else f"FAILED ({rc})", time.monotonic() - start

    failed = 0
    with ThreadPoolExecutor(a.jobs) as pool:
        for job in as_completed([pool.submit(run, n) for n in chosen]):
            name, status, seconds = job.result()
            failed += status.startswith("FAILED")
            print(f"{seconds:6.1f}s  {status:12} {name}", flush=True)
    if "firefox24" in chosen and not a.firefox:
        print("firefox24 and firefox25 need a stock Firefox: pass --firefox PATH.")
    print(f"{failed} failed. Logs: {proof}" if failed else "All browser suites passed.")
    return int(bool(failed))


if __name__ == "__main__":
    sys.exit(main())
