#!/usr/bin/env python3
"""Create Galvani's offline, dependency-free HTML. Requires esbuild 0.25.12."""
import argparse
import base64
import hashlib
import html
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = ROOT / "Open_Galvani.html"
ESBUILD = "0.25.12"
FLAGS = ["--bundle", "--minify", "--format=iife", "--platform=browser", "--charset=utf8",
         "--target=es2022", "--legal-comments=none", "--log-level=error"]
CSS = re.compile(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', re.I)
ENTRY = re.compile(r'<script\s+type="module"\s+src="([^"]+)"\s*>\s*</script>', re.I)
SCRIPT = re.compile(r'<script>(.*?)</script>', re.I | re.S)
URL = re.compile(r'url\(\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s()"\']+))\s*\)', re.I)


def local(base, relative):
    if relative.startswith(("/", "\\")) or ":" in relative or "\\" in relative:
        raise ValueError("Expected a local asset: " + relative)
    path = (base / relative).resolve()
    path.relative_to(APP)
    if not path.is_file():
        raise FileNotFoundError(path)
    return path


def inline_css(base, name):
    path = local(base, name)
    if path.suffix != ".css":
        raise ValueError("Expected CSS: " + name)
    text = path.read_text(encoding="utf-8")
    if re.search(r'@import\b|</style', text, re.I):
        raise ValueError("CSS imports or closing style tag in " + name)
    def replace(match):
        src = next(s for s in match.groups() if s is not None)
        if src.startswith(("data:", "#")):
            return match.group(0)
        asset = local(path.parent, src)
        types = {".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png",
                 ".avif": "image/avif", ".webp": "image/webp", ".jpg": "image/jpeg"}
        if asset.suffix.lower() not in types:
            raise ValueError("Unsupported asset type: " + str(asset))
        data = base64.b64encode(asset.read_bytes()).decode("ascii")
        return 'url("data:' + types[asset.suffix.lower()] + ';base64,' + data + '")'
    return URL.sub(replace, text)


def compiler(executable):
    # An npm install supplies the platform binary. The JS wrapper is portable
    # on Windows; npm may replace it with the native executable elsewhere.
    path = executable or os.environ.get("ESBUILD")
    npm = ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"
    if not path and npm.is_file():
        with npm.open("rb") as file:
            is_script = file.read(2) == b"#!"
        if is_script:
            return [shutil.which("node") or "node", str(npm)]
        return [str(npm)]
    path = path or shutil.which("esbuild")
    if not path:
        raise ValueError("Install esbuild 0.25.12 with npm install, set ESBUILD, or use --esbuild.")
    binary = Path(path) if Path(path).is_file() else Path(shutil.which(path) or path)
    if not binary.is_file():
        raise ValueError("Cannot find esbuild: " + path)
    binary = binary.resolve()
    with binary.open("rb") as file:
        header = file.readline(160)
    if binary.suffix in (".mjs", ".cjs", ".js") or (header.startswith(b"#!") and b"node" in header):
        return [shutil.which("node") or "node", str(binary)]
    return [str(binary)]


def build(destination=OUT, esbuild=None):
    cmd = compiler(esbuild)
    version = subprocess.check_output(cmd + ["--version"], cwd=ROOT, encoding="utf-8").strip()
    if version != ESBUILD:
        raise ValueError("Expected esbuild " + ESBUILD + ", found " + version + ".")
    template = (APP / "index.html").read_text(encoding="utf-8")
    entries = list(ENTRY.finditer(template))
    stylesheets = list(CSS.finditer(template))
    if len(entries) != 1 or not stylesheets:
        raise ValueError("Expected one application entry point and linked stylesheets.")
    entry = local(APP, entries[0].group(1))
    js = subprocess.check_output(cmd + [str(entry.relative_to(ROOT))] + FLAGS, cwd=ROOT).decode("utf-8")
    if re.search(r"</script", js, re.I):
        raise ValueError("Unexpected closing script tag in bundle.")
    inlined_styles = "\n\n".join(inline_css(APP, m.group(1)) for m in stylesheets)
    start = stylesheets[0].start()
    page = template[:start] + "<style>\n" + inlined_styles + "\n</style>" + CSS.sub("", template[start:])
    page = ENTRY.sub(lambda m: "<script>\n" + js + "</script>", page)
    # Keep license notices with the binary, not just the source distribution.
    notices = [("Galvani and solver kernel (MIT)", ROOT / "LICENSE")]
    notices += [("IBM Plex font: " + x.name, x) for x in sorted((APP / "assets").glob("*OFL*.txt"), key=lambda f: f.name)]
    if not notices[1:]:
        raise ValueError("Font license notices missing.")
    license_text = "\n\n".join(name + "\n\n" + p.read_text(encoding="utf-8") for name, p in notices)
    page = page.replace("</body>", '<template id="galvani-license-notices"><pre>' + html.escape(license_text) + '</pre></template>\n</body>')
    hashes = []
    for m in SCRIPT.finditer(page):
        digest = base64.b64encode(hashlib.sha256(m.group(1).encode("utf-8")).digest()).decode("ascii")
        hashes.append("'sha256-" + digest + "'")
    if not hashes or "Content-Security-Policy" in page or '<meta charset="utf-8">' not in page:
        raise ValueError("Unexpected source page structure.")
    policy = ("default-src 'none'; script-src " + " ".join(hashes)
              + "; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; "
              + "media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
    page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">', 1)
    data = page.encode("utf-8")
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(data)
    print(f"{destination.name}: {len(data):,} bytes; SHA-256 {hashlib.sha256(data).hexdigest()}")
    return destination


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--esbuild", help=f"path to esbuild {ESBUILD}")
    p.add_argument("--output", type=Path, default=OUT)
    a = p.parse_args()
    try:
        build(a.output, a.esbuild)
    except (OSError, ValueError, subprocess.CalledProcessError) as e:
        sys.exit(str(e))
