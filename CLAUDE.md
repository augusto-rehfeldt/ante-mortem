# Ante Mortem

Read README.md first. Original game: never add assets, names, characters or look-alike art from existing games.

- Rules live in `engine.mjs` + `data.mjs` and stay pure, seeded and JSON-serialisable (the whole descent, fights included, is saved as JSON
  when a turn ends and on every screen change). The page only calls the engine and drains `s.ev`. Test first in `test_engine.mjs`.
- Balance: `TUNE` in engine.mjs; measure with `node tools/tune.mjs`. The suite's bot plays perfect hands and wins about half of fresh
  descents.
- Verify the page headless only: `python -B shot.py` (screenshots in `artifacts/`, console errors fail it). Never
  open a visible browser window for a test. Audio levels: `python -B tools/listen.py`.
- Desktop window: `app.pyw` (pywebview, port 8792, saves in %LOCALAPPDATA%/AnteMortem); `python -B app.pyw --check`
  runs it hidden. Shortcut `Ante Mortem.lnk` here and on the Desktop.
- Fights are turn-based on a beat clock: time passes only while `c.swing > 0` after a hand (`handCost`), then foes whose
  wind fills strike (`FOES.hits` = several in a row). `TUNE.tempo` scales foe speed and damage together. The pace
  setting is only animation speed. Data texts write durations as `5s`; data.mjs rewrites them to beats.
- Look: 8-bit Attic. The page shows the low-resolution sprites in `assets/px`, made from the paintings in `assets/art` by
  `python -B tools/pixel_art.py` (free; run it after any new art). Pixel type: Jersey 10 (display) and VT323 (text, clear digits).
  The PIXEL LAYER at the end of style.css overrides the painted look: square corners, hard shadows. Sprites are pixelated but motion is smooth:
  animate only transform and opacity (no blur, drop-shadow chains or animated box-shadow), write the DOM per frame only through `setT`/`setS`,
  and keep `python -B tools/perf.py` passing (main thread within a 144 Hz frame on a CPU slowed fourfold).
  Effects are drawn on a 320x180 canvas scaled up unsmoothed.
- Art: `tools/gen_art.py` spends image quota; run it only when asked or when art is missing.
- The server sends `Cache-Control: no-store` and app.pyw clears the WebView2 HTTP/code caches at start (never Local Storage):
  a window once ran old cached modules against new ones and failed to load.
