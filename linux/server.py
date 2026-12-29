"""Serves the Keyloom page to this computer only, for as long as its browser window is open."""
import functools
import http.server
import os
import subprocess
import sys
import threading
from pathlib import Path

PORT = 47913  # Fixed, because the browser ties saved permissions to the address.
UI = Path(__file__).resolve().parent / "ui"
PROFILE = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "keyloom"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".woff2": "font/woff2",
        ".webmanifest": "application/manifest+json",
    }

    def log_message(self, *args):
        pass


def main():
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=UI))
        threading.Thread(target=server.serve_forever, daemon=True).start()
    except OSError:
        # Another Keyloom is probably serving already; its browser will just show one more window.
        pass
    PROFILE.mkdir(parents=True, exist_ok=True)
    return subprocess.call([
        sys.argv[1],
        f"--app=http://localhost:{PORT}/",
        f"--user-data-dir={PROFILE}",
        # Web Bluetooth is still behind this switch on Linux.
        "--enable-experimental-web-platform-features",
        "--no-first-run",
        "--no-default-browser-check",
    ])


if __name__ == "__main__":
    sys.exit(main())
