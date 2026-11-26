"""Measures what the synthesised audio actually puts out, in a headless browser: python -B tools/listen.py
Prints RMS and peak for every music scene and every effect, and flags silence or clipping."""
import functools
import http.server
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent

PAGE = """async () => {
  const A = await import('/audio.mjs');
  class Tap extends AudioContext { constructor() { super(); this.an = super.createAnalyser(); this.an.fftSize = 2048; this.an.connect(super.destination); window.TAPAN = this.an; } get destination() { return this.an; } }
  const audio = A.createAudio(Tap); audio.unlock(); audio.volume({ master: 0.8, music: 0.6, sfx: 0.8 });
  audio.sfx('click'); await new Promise((r) => setTimeout(r, 300)); const an = window.TAPAN;
  const buf = new Float32Array(2048), out = [];
  // timers are throttled in a headless page; message-channel turns are not
  const turn = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = r; ch.port2.postMessage(0); }), wait = async (ms) => { const end = performance.now() + ms; while (performance.now() < end) await turn(); };
  const measure = async (ms) => { let peak = 0, sum = 0, n = 0; const end = performance.now() + ms; while (performance.now() < end) { an.getFloatTimeDomainData(buf); for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; } await new Promise((r) => setTimeout(r, 40)); } return [Math.sqrt(sum / n), peak]; };
  for (const [scene, zone] of [['title', 0], ['hub', 0], ['doors', 0], ['shop', 0], ['combat', 0], ['combat', 1], ['combat', 2], ['combat', 3], ['boss', 3], ['dead', 0], ['won', 0]]) { audio.music(scene, { zone }); await new Promise((r) => setTimeout(r, 1800)); const [rms, peak] = await measure(3500); out.push(['music ' + scene + ' ' + zone, rms, peak]); }
  audio.music(null); await new Promise((r) => setTimeout(r, 2500));
  let again = false;
  for (let i = 0; i < A.SFX.length; i++) { const name = A.SFX[i]; audio.sfx(name); let peak = 0, sum = 0, n = 0; const end = performance.now() + 600; while (performance.now() < end) { an.getFloatTimeDomainData(buf); for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; } await turn(); } if (peak < 0.004 && !again) { again = true; i--; } else { again = false; out.push(['sfx ' + name, Math.sqrt(sum / n), peak]); } await wait(400); }
  for (const bed of A.BEDS) { audio.ambience(bed); await new Promise((r) => setTimeout(r, 2600)); const [rms, peak] = await measure(2500); out.push(['bed ' + bed, rms, peak]); }
  return out; }"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def log_message(self, *args):
        pass


def main():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    bad = 0
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--mute-audio', '--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page()
        pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/tools/blank.html')
        for name, rms, peak in pg.evaluate(PAGE):
            flag = 'SILENT' if peak < 0.004 else 'CLIPS' if peak > 0.98 else ''
            bad += bool(flag)
            print(f'{name:22} rms {rms:.4f}  peak {peak:.3f}  {flag}')
        b.close()
    srv.shutdown()
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
