# Takes pictures from a page of the game on this computer, for the scripts that finish them. The page
# takes them of the game's own things with the game's own renderer (src/proof) and sends each to
# http://127.0.0.1:8899/<its name>. It listens to this computer only, to one page, and for the
# pictures it was told of.
import http.server

PAGE = "http://localhost:5173"
PORT = 8899
MOST = 60_000_000  # bytes: far more than a picture is


def take(names, use, last=None):
    """Waits until every picture in `names` has come, or the one called `last`, and gives each to `use(name, bytes)`."""
    missing = {last} if last else set(names)

    class Desk(http.server.BaseHTTPRequestHandler):
        def answer(self, code):
            self.send_response(code)
            self.send_header("Access-Control-Allow-Origin", PAGE)
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_OPTIONS(self):
            self.answer(200)

        def do_POST(self):
            name, size = self.path.strip("/"), int(self.headers.get("Content-Length", 0))
            if name not in names or not 0 < size < MOST:
                return self.answer(400)
            use(name, self.rfile.read(size))
            self.answer(200)
            missing.discard(name)

        def log_message(self, *words):
            pass

    desk = http.server.HTTPServer(("127.0.0.1", PORT), Desk)
    while missing:
        desk.handle_request()
