#!/usr/bin/env python3
"""Serve only the Galvani source application, on this computer's loopback interface."""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".woff2": "font/woff2"}

    def send_head(self):
        if self.path != "/package.json":
            return super().send_head()
        # The native-module development path shares the release build ID.
        # Expose just that one value, not the root directory or full manifest.
        version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
        body = json.dumps({"version": version}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        return BytesIO(body)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8000)
    port = p.parse_args().port
    app = ROOT / "app"
    with ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(app))) as http:
        print(f"Galvani: http://127.0.0.1:{http.server_port}/ (Ctrl+C to stop)", flush=True)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
