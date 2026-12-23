#!/usr/bin/env python3
"""Rebuild the offline HTML, then archive only release source, notices and tests."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from build import ROOT, OUT, build, compiler

PACKAGE_VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.0", PACKAGE_VERSION):
    raise ValueError("Use a major.minor release and a zero npm patch version.")
VERSION = PACKAGE_VERSION.rsplit(".", 1)[0]
ARCHIVE_ROOT = f"Galvani-{VERSION}"
DELIVERY = ROOT / "delivery"
DEFAULT = DELIVERY / f"{ARCHIVE_ROOT}-source.zip"
PORTABLE = DELIVERY / f"Open_Galvani_{VERSION}.html"
ALLOWED = {
    "app": {".mjs", ".js", ".css", ".html", ".woff2", ".txt", ".md", ".svg", ".png", ".jpg", ".webp", ".avif"},
    "docs": {".md", ".txt", ".svg", ".webp"},
    "tests": {".mjs", ".js", ".json", ".py", ".md"},
    "tools": {".py", ".mjs"},
    "examples": {".svg", ".tex", ".pdf", ".md", ".json", ".csv", ".py"},
}


def sources():
    files = [ROOT / n for n in ("LICENSE", "README.md", "CHANGELOG.md", "ROADMAP.md", "CONTRIBUTING.md", "package.json", OUT.name)]
    # An optional local npm install is a build-tool convenience, not a source input.
    for directory, suffixes in ALLOWED.items():
        for f in sorted((ROOT / directory).rglob("*")):
            parts = f.relative_to(ROOT).parts
            if any(p.startswith(".") or p in ("__pycache__", "node_modules") for p in parts):
                continue
            if f.is_symlink():
                raise ValueError("Archive source must not be a symlink: " + str(f))
            if f.is_file() and (f.suffix in suffixes or f.name == "LICENSE"):
                files.append(f)
    return sorted(files, key=lambda p: p.relative_to(ROOT).as_posix())


def pack(output, esbuild=None):
    build(OUT, esbuild)
    output.parent.mkdir(parents=True, exist_ok=True)
    members = sources()
    with TemporaryDirectory(prefix=".galvani-pack-", dir=output.parent) as staging:
        draft = Path(staging) / output.name
        names = []
        with ZipFile(draft, "w", compression=ZIP_DEFLATED, compresslevel=9) as z:
            for src in members:
                name = ARCHIVE_ROOT + "/" + src.relative_to(ROOT).as_posix()
                if src.is_symlink():
                    raise ValueError("Archive source must not be a symlink: " + str(src))
                names.append(name)
                info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                z.writestr(info, src.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
        with ZipFile(draft) as z:
            if z.testzip() or z.namelist() != names or z.read(ARCHIVE_ROOT + "/" + OUT.name) != OUT.read_bytes():
                raise ValueError("Integrity failure in generated ZIP.")
        draft.replace(output)
    print(f"{output.name}: {len(members)} files; {output.stat().st_size:,} bytes; SHA-256 {hashlib.sha256(output.read_bytes()).hexdigest()}")


def verify(output, esbuild=None):
    # Only the release produced immediately above is extracted (never foreign ZIPs).
    # Do not depend on node_modules, hidden files, or PYTHONPATH in the checkout.
    binary = compiler(esbuild)[-1]
    with TemporaryDirectory(prefix="galvani-recovery-") as directory:
        base = Path(directory)
        with ZipFile(output) as z:
            z.extractall(base)
        checkout = base / ARCHIVE_ROOT
        copy = base / "round-trip.zip"
        subprocess.run([sys.executable, "-E", "tools/pack.py", "--output", str(copy),
                        "--esbuild", binary], check=True, cwd=checkout)
        if output.read_bytes() != copy.read_bytes():
            raise ValueError("The clean extraction did not reproduce the same archive.")
        subprocess.run(["node", "--test", "tests/*.test.mjs"], check=True, cwd=checkout)
    print("Fresh extraction passed: source tests and byte-for-byte release rebuild.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--esbuild", help="path to esbuild 0.25.12")
    p.add_argument("--output", type=Path, default=DEFAULT, help="source archive path; the default also stages the versioned portable HTML")
    p.add_argument("--verify", action="store_true", help="test a fresh extraction and compare its rebuilt archive byte for byte")
    a = p.parse_args()
    try:
        pack(a.output, a.esbuild)
        if a.verify:
            verify(a.output, a.esbuild)
        if a.output.resolve() == DEFAULT.resolve():
            PORTABLE.write_bytes(OUT.read_bytes())
            print(f"{PORTABLE.name}: same bytes as {OUT.name}")
    except (OSError, ValueError, subprocess.CalledProcessError) as e:
        sys.exit(str(e))
