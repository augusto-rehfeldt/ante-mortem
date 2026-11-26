# Ante Mortem

![Title screen](docs/title.png)

An original card-fighting roguelike: poker hands are your blows, traded in turns with the dead.
You died owing the House. Cross four rivers of the underworld (Acheron, Phlegethon, Lethe, Styx), beat the
Warden of each, and the debt is void. Every death returns you to the shore, a little stronger.

It joins two genres, the poker-hand score builder and the room-by-room underworld descent with favors from the
gods, with its own rules, names, art direction (Attic vase painting: red-figure gods, black-figure foes,
white-ground cards) and synthesised music. It uses no assets, names or characters from any other game.

| | |
|---|---|
| ![A fight on the river of fire](docs/fight.png) | ![A Warden in his hall](docs/warden.png) |
| ![Doors, with two condemned rooms](docs/doors.png) | ![The counting-house of Plutus](docs/shop.png) |

![The Codex](docs/codex.png)

No build step and no dependencies to play: plain ES modules, DOM and a small canvas for effects, WebAudio for every sound.

The first god whose favor you take becomes your **patron** for the descent (a boon and a bane, `PATRONS` in data.mjs, shown on the first doors).
Each turn starts aimed at all foes; clicking a foe drops or re-adds it, right-click aims at it alone, `A` toggles all; the total is shared equally (`play(s, ids, [i, j])`).
Grave goods have four rarities (`RARITY`: common, fine, rare, storied) and some keep a growing count (`s.relicData`). Cards can carry a glaze
(nine kinds, `ENH`) and a mark (`MARKS`). Plutus also sells **Urns** (keep one of three: cards, masteries, grave goods, marks; `pickUrn`) and
**Libations** (blessings for the next rooms, `s.buffs`); every 5 obols held pay 1 obol of usury per room, up to 5. Rooms take about 3-5 hands.
**Orphne**, keeper of the lamps, waits behind lamp-lit doors and trades rather than gives (`WAGERS`). Wardens speak (`LINES.wardens`);
full entrances and typed greetings play only the first time something is met (`meta.seen`). In-place redraws go through `still()` so nothing re-enters.

## Play

    python play.py            # in the browser: serves the folder and opens http://127.0.0.1:8791
    pythonw app.pyw           # as a desktop window (Windows, needs `pip install pywebview`)

The desktop window uses pywebview (WebView2) and opens full screen; `F11` toggles it, `F9` minimises it (the pause menu also has Minimise and Quit), and `pythonw app.pyw --windowed`
starts in a window. If it fails to start, the reason is in `%LOCALAPPDATA%/AnteMortem/app.log`. Its saves live in
`%LOCALAPPDATA%/AnteMortem`, separate from the browser's.

Any static server works (`python -m http.server`); the page needs one because it loads ES modules.

- **Strike**: choose 1 to 5 cards and play them as a poker hand. Damage is Might × Wrath. The hand type gives a
  base, each scoring card adds its rank as Might, and favors, grave goods and card glazes add or multiply.
- **Turns**: nothing moves until you strike. A hand takes beats (five cards about one, a single card about half);
  during them each foe's ring fills, and when it closes the foe strikes, some two or three times in a row. The
  order of turns is listed on screen: quick hands, or slowed and stunned foes, give you several turns running.
  **Dash** takes your turn and lets the next strike miss you; one each fight. Discards take no time.
- **Doors** show the prize of the next room: a god's favor (eight gods; one favor each for Strike, Discard, Dash
  and Invocation, plus passives; taking a favor again raises it to level 3 at most), obols, mastery of a hand type, a
  glaze for a card, a spring, a pomegranate. Condemned rooms are harder and also pay a grave good (five carried).
- Each river ends with Plutus' counting-house and a **Warden** who bends a rule: Minos halves a hand type played
  twice running, Ixion's wheel scorches a suit, Hypnos deals cards face down, Hades takes coin and calls help.
- **The shore**: ostraka earned by depth buy rites from Lachesis (life, one more hand, discards, hand size, dash,
  rerolls) and two more decks. Beating the House opens higher stakes.

Keys: `1`-`0` choose cards, `Enter` strike, `D` discard, `Space` dash, `F` invoke, `-` the 11th card, `Tab` next target, `S` sort,
`Esc` pause. Options: volumes, speed of the turns' animation, screen shake, reduced motion.
Progress (`antemortem.meta`), settings and a descent in progress (saved continuously, fights included) live in localStorage.

## Layout

| File | Role |
|---|---|
| `engine.mjs` | The rules: pure, seeded, JSON-serialisable. `step(s, dt)` advances a fight's clock in beats (the page and the bot call it only while a hand's recovery `c.swing` runs, which is what makes turns); `timeline` lists who acts next; `play`, `discard`, `dash`, `call`, `enter`, `claim`, `buy` are the moves. `TUNE` holds the health curve |
| `data.mjs` | Hands, gods and favors, grave goods, foes, rivers, rites, decks, spoken lines; favor and grave-good hooks |
| `ui.mjs`, `style.css`, `index.html` | The page: one 1280×720 stage scaled to the window, screens, the fight loop, input, saves |
| `fx.mjs` | Canvas particles, lightning, rings, rays |
| `audio.mjs` | Synthesised music (modal lyre, reed drone, frame drum in 7/8 and 5/8) 55 effects and a looping bed per river (water, fire, mist, deep); no audio files |
| `assets/art/` | Generated artwork as WebP plus `manifest.json`; anything missing falls back to a drawn medallion |
| `tools/gen_art.py`, `tools/art.json` | Art prompts and generator (workspace AI suite, `gpt-image-2` on the openai-oauth sign-in) |
| `tools/tune.mjs` | `node tools/tune.mjs <unit> <growth> [runs]`: bot results for a health curve |
| `tools/listen.py` | Measures RMS and peak of every music scene and effect in a headless browser |
| `app.pyw` | Desktop window: serves the folder on port 8792 and opens it with pywebview. `python app.pyw --check` runs the game in a hidden window and exits |
| `shot.py` | Headless tour: screenshots of every screen to `artifacts/`, then a whole automatic descent through the real buttons |

## Checks

    node test_engine.mjs      # rules, Wardens, shop, rites, determinism, and 100 bot descents for balance
    node test_audio.mjs       # audio module against a fake AudioContext
    python -B shot.py         # headless browser tour + full descent (add --tour to skip the descent)
    python -B tools/listen.py # real audio output levels
    python -B app.pyw --check # the desktop window, hidden

`python -B check_workspace.py --project ante-mortem` from the workspace root runs the two node suites.

## Artwork

`python -B tools/gen_art.py` generates the images still missing (or the keys named on the command line) and
rewrites the manifest. It needs the openai-oauth proxy and spends image quota, so no check runs it.

## Order, finishes and the Codex

- Grave goods work left to right: a good that multiplies Wrath only multiplies what the goods before it added. Drag a good onto another to move it (`moveRelic`).
- A grave good is sometimes found in a finish (`FINISHES`: Burnished, Inlaid, Votive, Unburied) that adds its own bonus at the good's place in the order; Unburied takes no slot. Urns, the condemned and the Wardens hold more of them.
- The Codex (shore and pause menu) lists every grave good, finish, glaze, mark, libation and foe, hidden until first seen (`discover`, `codex`, `meta.found`).
- Smoothness: `python -B tools/perf.py` measures the page's own cost per frame on a CPU throttled fourfold, in a fight where the foes never stop striking; script, style and layout together must fit in a 144 Hz frame (6.9 ms).

## Dash, places and rivers

- A Dash is a turn: instead of a hand you step aside, time runs on to the next strike and it misses (with anything landing in the next 0.3 beats). One each fight (`mods.dashes`); Fleet Foot, the Shawl of Night and the Light Step rite each add one.
- Balance: `TUNE.zone` is `[1.15, 1.35, 1.1, 0.8]` (health of ordinary foes per river) with `hurt` 2.4; sweep with `node tools/tune.mjs 240 1.23 100 0.8 <hurt> <z,z,z,z>`.
- Places have their own backdrop: each Warden's hall (`bg_w_<river>`), the counting-house (`bg_shop`) and Orphne's alcove (`bg_orphne`); `placeBg` falls back to the river.
- Each river recolours the panels and has its own border pattern (`#stage[data-zone]` in style.css).
- The tour fails when a button leaves the screen, when the middle column covers a side panel, or when the reckoning covers a health bar.

## Credits

Design, rules, code, synthesised sound and music are original to this project. The artwork was generated for it with an image model
(prompts in `tools/art.json`) and reduced to pixel sprites by `tools/pixel_art.py`. Fonts, each under the SIL Open Font License:
Jersey 10, VT323, Caesar Dressing and GFS Neohellenic. Greek myth belongs to everyone.

Tests and tools need Node 20+ (`node test_engine.mjs`, `node test_audio.mjs`) and, for the headless tour, Python with Playwright (`python -B shot.py`).
