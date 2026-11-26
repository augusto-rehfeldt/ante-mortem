"""Ante Mortem as a desktop window (pywebview on WebView2): pythonw app.pyw
python app.pyw --check   starts the server, loads the page files and exits without opening a window."""
import functools
import http.server
import os
import pathlib
import sys
import threading
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from play import Handler  # noqa: E402

PORT = 8792  # fixed: saves live in the page's origin, which includes the port
URL = f'http://127.0.0.1:{PORT}/'


def serve():
    """Starts the file server; a taken port means another window already serves the game."""
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Handler, directory=str(ROOT)))
    except OSError:
        return None
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def fetch(path):
    with urllib.request.urlopen(URL + path, timeout=5) as r:
        return r.read()


WINDOW = None  # not kept on Api: pywebview walks every public attribute of the js_api object, and a Window there hangs it


class Api:
    def fullscreen(self):
        WINDOW.toggle_fullscreen()

    def minimize(self):
        WINDOW.minimize()

    def quit(self):
        WINDOW.destroy()


def drop_cache(profile):
    """Removes the browser's HTTP and code caches (never the saves): an updated game must not run old modules."""
    import shutil
    for cache in pathlib.Path(profile).glob('EBWebView/*/*Cache*'):
        shutil.rmtree(cache, ignore_errors=True)


def main():
    global WINDOW
    check = '--check' in sys.argv
    serve()
    if b'Ante Mortem' not in fetch('index.html'):
        raise SystemExit(f'port {PORT} is serving something else')
    import webview
    data = pathlib.Path(os.environ.get('LOCALAPPDATA') or pathlib.Path.home()) / 'AnteMortem'
    data.mkdir(parents=True, exist_ok=True)
    api, seen = Api(), {}
    # --check uses the very same window, only hidden, with its own throwaway profile
    win = WINDOW = webview.create_window('Ante Mortem', URL + '?desktop', width=1296, height=759, min_size=(800, 480), background_color='#0c0a09',
                                             js_api=api, hidden=check, fullscreen=not check and '--windowed' not in sys.argv)

    def refocus():
        """After Alt+Tab back, Windows focuses the form, not the page inside it: hand the keyboard to the page."""
        form = win.native
        try:
            form.Activated += lambda *_: form.browser.webview.Focus()
            seen['focus'] = True
        except Exception as exc:
            seen['focus'] = repr(exc)

    win.events.shown += refocus

    def probe():
        import time
        end = time.time() + 25
        while time.time() < end and not seen.get('ok'):
            time.sleep(0.5)
            try:
                seen['ok'] = win.evaluate_js("!!(window.AM && window.pywebview && ['fullscreen', 'minimize', 'quit'].every((k) => typeof pywebview.api[k] === 'function') && [...document.querySelectorAll('#screen button')].some((b) => b.textContent === 'Quit the game'))")
                if not seen['ok']:  # say which part is missing
                    win.evaluate_js("window.__tried || (window.__tried = 1, import('./ui.mjs').catch((e) => { window.__err = String(e && e.stack || e); }))")
                    seen['why'] = win.evaluate_js("JSON.stringify({ AM: !!window.AM, api: !!window.pywebview && Object.keys(pywebview.api || {}), buttons: [...document.querySelectorAll('#screen button')].map((b) => b.textContent), err: window.__err || null })")
                seen['store'] = win.evaluate_js("(() => { try { localStorage.setItem('antemortem.probe', '1'); return localStorage.getItem('antemortem.probe'); } catch (e) { return String(e); } })()")
            except Exception as exc:  # the page may not be ready yet
                seen['err'] = repr(exc)
        win.destroy()

    profile = str(data / ('check' if check else 'profile'))
    drop_cache(profile)
    if check:
        webview.start(probe, private_mode=False, storage_path=profile)
        good = seen.get('ok') and seen.get('focus') is True
        print('ok: the game runs in a hidden desktop window' if good else 'FAILED', seen)
        raise SystemExit(0 if good else 1)
    webview.start(private_mode=False, storage_path=profile)  # keep localStorage (the saves) between sessions


if __name__ == '__main__':
    try:
        main()
    except Exception:  # pythonw has no console: leave the reason where it can be found
        import traceback
        log = pathlib.Path(os.environ.get('LOCALAPPDATA') or pathlib.Path.home()) / 'AnteMortem' / 'app.log'
        log.parent.mkdir(parents=True, exist_ok=True)
        log.write_text(traceback.format_exc(), encoding='utf-8')
        raise
