"""Serves Ante Mortem and opens it in the default browser: python play.py [port]"""
import functools
import http.server
import pathlib
import sys
import webbrowser


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def log_message(self, *args):
        pass

    def end_headers(self):
        # the game is updated in place: a window must never mix cached old modules with new ones
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8791
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=str(pathlib.Path(__file__).resolve().parent)))
    print(f'Ante Mortem at http://127.0.0.1:{port}  (Ctrl+C stops)')
    webbrowser.open(f'http://127.0.0.1:{port}')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
