"""Serve the Window Lights page from this PC and pass its /api requests on to FPP.

Usage (Windows):  py serve.py 192.168.1.50
       (Mac/Linux): python3 serve.py fpp.local

Then open http://localhost:8080 on this PC, or http://<this PC's IP>:8080 on a phone
on the same Wi-Fi. Press Ctrl+C to stop.

Why this exists: a browser won't let a page from one address control another device
unless that device allows it. Serving the page and relaying /api from the same address
avoids that, with nothing to install on the Pi.
"""
import http.server
import os
import sys
import urllib.error
import urllib.request

FPP = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("FPP_HOST", "fpp.local")
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8080
HERE = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def _proxy(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        url = f"http://{FPP}{self.path}"
        req = urllib.request.Request(url, data=body, method=self.command)
        if self.headers.get("Content-Type"):
            req.add_header("Content-Type", self.headers["Content-Type"])
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                code, ctype, data = r.status, r.headers.get("Content-Type", "application/json"), r.read()
        except urllib.error.HTTPError as e:
            code, ctype, data = e.code, e.headers.get("Content-Type", "text/plain"), e.read()
        except Exception as e:  # FPP unreachable, timeout, bad address
            code, ctype, data = 502, "text/plain", f"Could not reach FPP at {FPP}: {e}".encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/"):
            self._proxy()
        elif "/." in self.path:  # keep .git and other hidden files private
            self.send_error(404)
        else:
            super().do_GET()

    def do_POST(self):
        self._proxy() if self.path.startswith("/api/") else self.send_error(404)

    do_PUT = do_DELETE = do_POST

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/") and "fppd/status" not in self.path:
            sys.stderr.write("%s %s\n" % (self.command, self.path))


if __name__ == "__main__":
    print(f"Window Lights: http://localhost:{PORT}  ->  FPP at {FPP}")
    http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
