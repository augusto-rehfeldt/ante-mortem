"""Measures what the game's own code costs per frame, headless, on a CPU throttled to a slow machine.

python -B tools/perf.py [throttle=4]   # prints mean and worst milliseconds per frame, idle and while the dead move
"""
import functools
import http.server
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from play import Handler  # noqa: E402


def main():
    rate = float(sys.argv[1]) if len(sys.argv) > 1 else 4
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--mute-audio'])
        page = browser.new_page(viewport={'width': 1280, 'height': 720})
        page.goto(f'http://127.0.0.1:{server.server_address[1]}/?seed=7')
        page.wait_for_function('window.AM')
        page.evaluate("AM.G.meta.seen = { coach: true, intro: true }; AM.G.meta.runs = 1; AM.showHub()")
        page.keyboard.press('Enter')
        page.wait_for_function("AM.G.s && AM.G.s.phase === 'doors'", timeout=8000)
        page.wait_for_timeout(700)
        page.keyboard.press('1')
        page.wait_for_function("AM.G.s.phase === 'combat'", timeout=8000)
        cdp = page.context.new_cdp_session(page)
        cdp.send('Performance.enable')
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': rate})

        def metrics():
            return {m['name']: m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
        page.wait_for_timeout(1500)

        def sample(label, ms):
            page.evaluate('AM.G.perf = { n: 0, ms: 0, max: 0 }')
            m0 = metrics()
            page.wait_for_timeout(ms)
            perf, m1 = page.evaluate('AM.G.perf'), metrics()
            per = {k: 1000 * (m1[k] - m0[k]) / max(1, perf['n']) for k in ('ScriptDuration', 'RecalcStyleDuration', 'LayoutDuration')}
            perf['whole'] = sum(per.values())
            print('    whole main thread per frame: ' + ', '.join(f'{k[:-8].lower()} {v:.2f} ms' for k, v in per.items()) + f"; layouts {m1['LayoutCount'] - m0['LayoutCount']:.0f}, style recalcs {m1['RecalcStyleCount'] - m0['RecalcStyleCount']:.0f}")
            print(f"{label}: {perf['ms'] / max(1, perf['n']):.3f} ms/frame mean, {perf['max']:.2f} ms worst, {perf['n']} frames")
            return perf

        sample('your turn, idle   ', 4000)
        page.evaluate("AM.G.s.c.foes.forEach(f => { f.hp = f.max = 1e7; }); AM.G.s.hp = AM.G.s.maxHp = 9999; AM.G.s.c.swing = 30")
        flow = sample('the dead move      ', 4000)
        browser.close()
    budget = 1000 / 144
    print(f'budget at 144 Hz: {budget:.2f} ms; CPU throttled x{rate:g}')
    if flow['whole'] > budget:
        raise SystemExit('script, style and layout together cost more than a 144 Hz frame')


if __name__ == '__main__':
    main()
