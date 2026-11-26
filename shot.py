"""Plays Ante Mortem in a headless browser and saves artifacts/shot_*.png. python -B shot.py; prints console errors and failed checks."""
import functools
import http.server
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / 'artifacts'


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def log_message(self, *args):
        pass


def serve():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# State set-ups used by the tour: a strong mid-descent build, so the busy screens are exercised.
BUILD = """(zone) => { const { G, E } = AM, s = G.s; s.zone = zone; s.room = 1; s.depth = zone * 5 + 1; s.obols = 137;
  for (const id of ['z_play', 'p_disc', 't_dash', 'z_call', 'h_pass', 'a_pass', 'r_pass']) E.takeFavor(s, id); E.takeFavor(s, 'z_play');
  s.relics = ['collar', 'cup', 'bones', 'lyre']; s.levels = { pair: 3, three: 2, flush: 2 }; s.gauge = 100; s.secondWind = 1;
  s.deck[3].enh = 'ember'; s.deck[20].enh = 'gilded'; s.deck[30].enh = 'wine'; s.deck[40].enh = 'laurel'; s.deck[45].enh = 'bronze';
  s.phase = 'doors'; s.rewards = []; s.doors = [{ kind: 'favor', god: 'ares' }, { kind: 'forge', elite: true }, { kind: 'spring' }]; AM.showRun(); }"""


# One step of an automatic player that goes through the real buttons and keys; returns where it is.
BOT = """() => { const { G, E } = AM, s = G.s, key = (k) => dispatchEvent(new KeyboardEvent('keydown', { key: k })), q = (x) => document.querySelector(x);
  if (G.view === 'end') return 'end'; if (G.view === 'hub') { key('Enter'); return 'hub'; } if (G.view !== 'run' || !s) return G.view;
  if (q('#curtain.on') || G.busy) return 'wait';
  if (!q('#overlay').hidden) { const b = q('#overlay .opt, #overlay .card.pickable, #overlay .btn'); if (b) b.click(); return 'overlay'; }
  if (s.phase === 'doors') { const d = [...document.querySelectorAll('#screen .door')], e = d.findIndex((x) => x.querySelector('.elite')), i = e >= 0 ? e : Math.floor(Math.random() * d.length); if (d[i]) d[i].click(); return 'doors'; }
  if (s.phase === 'reward') { const o = document.querySelectorAll('#screen .offer .opt'); if (o.length) o[Math.floor(Math.random() * o.length)].click(); return 'reward'; }
  if (s.phase === 'shop' && s.shop.pick) { const o = document.querySelectorAll('#screen .offer .opt'); (Math.random() < 0.85 && o.length ? o[Math.floor(Math.random() * o.length)] : q('#screen .row .btn')).click(); return 'urn'; }
  if (s.phase === 'shop') { s.obols = Math.max(s.obols, 60); const o = [...document.querySelectorAll('#screen .shopgrid .opt:not(:disabled):not(.sold)')]; window.SHOPN = (window.SHOPN || 0) + 1; if (o.length && SHOPN % 7) o[Math.floor(Math.random() * o.length)].click(); else { SHOPN = 0; q('#screen .row .btn:not(.ghost)').click(); } return 'shop'; }
  if (s.phase === 'combat') { const c = s.c; s.hp = s.maxHp; if (!c.eased) { c.eased = true; for (const f of c.foes) f.hp = Math.ceil(f.hp * 0.25); }
    if (G.coach != null) { key('Enter'); return 'coach'; }
    if (c.dashes > 0 && c.swing <= 0 && c.foes.some((f) => f.hp > 0 && f.windMax - f.wind < 0.8)) { key(' '); return 'combat'; }
    if (s.gauge >= 100) key('f');
    if (c.swing <= 0) { if (c.discards > 0 && Math.random() < 0.15) { G.sel = c.hand.filter((k) => !(k.lock > 0)).slice(0, 3).map((k) => k.id); key('d'); } else { G.aimAll = false; G.targets = [G.target]; const b = E.bestHand(s, G.target); if (b) { G.sel = b.cards.map((k) => k.id); key('Enter'); } } }
    return 'combat'; }
  return s.phase; }"""


def descend(pg, ev, check):
    """A whole descent through the page itself, sped up and unkillable, to exercise every river, Warden and screen."""
    ev("AM.G.set.pace = 3; AM.G.set.calm = true; AM.G.set.shake = false; AM.G.meta.seen.coach = true")
    seen = set()
    for _ in range(4000):
        where = ev(BOT)
        seen.add(where)
        if where == 'end':
            if 'combat' in seen:
                break
            pg.keyboard.press('Enter')
        pg.wait_for_timeout(70)
    check(ev("AM.G.s.phase") == 'won', 'the automatic descent beats the House (ended in zone %s, room %s)' % (ev('AM.G.s.zone'), ev('AM.G.s.depth')))
    check({'doors', 'reward', 'shop', 'combat'} <= seen, 'every kind of screen was visited: %s' % sorted(seen))
    check(ev('AM.G.meta.wins') == 1 and ev('AM.G.meta.stakeMax') == 1 and ev("localStorage.getItem('antemortem.run')") is None, 'the win is recorded and a higher stake opens')


def run():
    OUT.mkdir(exist_ok=True)
    srv = serve()
    url = f'http://127.0.0.1:{srv.server_address[1]}/index.html?seed=77'
    errs, fails = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--mute-audio'])
        pg = b.new_page(viewport={'width': 1280, 'height': 720})
        pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        ev = pg.evaluate

        def shot(name, wait=700):
            pg.wait_for_timeout(wait)
            pg.screenshot(path=str(OUT / f'shot_{name}.png'))
            hit = pg.evaluate("""() => { const R = (e) => e.getBoundingClientRect(), side = [...document.querySelectorAll('#screen .side, #screen .mini')].map(R);
                for (const e of document.querySelectorAll('#screen .speaker, #screen .offer > *, #screen .door, #screen .shopgrid > *')) { const a = R(e); if (!a.width) continue;
                  if (side.some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)) return e.className; } return ''; }""")
            if hit:
                fails.append(f'{name}: "{hit}" covers the side panels')
            off = pg.evaluate("""() => { for (const b of document.querySelectorAll('#screen button, #overlay:not([hidden]) button')) { const r = b.getBoundingClientRect(); if (r.width && (r.bottom > innerHeight + 1 || r.top < -1 || r.right > innerWidth + 1 || r.left < -1)) return (b.textContent || b.className).slice(0, 40); } return ''; }""")
            over = pg.evaluate("""() => { const ro = document.querySelector('#screen .readout.on .ht'); if (!ro || !window.AM || !AM.G.foeEls) return ''; const a = ro.getBoundingClientRect();
                for (const o of AM.G.foeEls) { if (!o || !o.bar || !o.bar.isConnected) continue; const b = o.bar.parentNode.getBoundingClientRect(); if (a.left < b.right && b.left < a.right && a.top < b.bottom - 1 && b.top < a.bottom) return Math.round(b.bottom - a.top) + 'px'; } return ''; }""")
            if over:
                fails.append(f'{name}: the reckoning covers a health bar by {over}')
            if off:
                fails.append(f'{name}: the button "{off}" is off the screen')

        def check(ok, what):
            if not ok:
                fails.append(what)

        pg.goto(url)
        pg.wait_for_function('window.AM')
        shot('01_title', 2200)
        pg.click('text=Begin')
        shot('02_shore', 1500)
        pg.keyboard.press('Enter')
        shot('03_intro', 4500)
        pg.click('button:has-text("Deal")')
        shot('04_doors', 900)
        check(ev('AM.G.s.doors.length') == 3, 'three first doors')
        pg.keyboard.press('1')
        shot('05_coach', 1200)
        for _ in range(3):
            pg.keyboard.press('Enter')
            pg.wait_for_timeout(150)
        check(ev('AM.G.coach') is None, 'coach dismissed')
        pg.wait_for_timeout(600)
        for k in '123':
            pg.keyboard.press(k)
        shot('06_fight_selected', 400)
        check(ev('AM.G.sel.length') == 3, 'three cards chosen with the keys')
        check(ev('AM.G.targets.length') == 2 and ev("document.querySelectorAll('.foe.target').length") == 2, 'a turn starts aimed at every foe and both are marked')
        check('Split between 2 foes' in ev("document.querySelector('#screen').textContent"), 'the readout says how the blow is shared')
        shot('06b_split', 500)
        check('url(' in ev("getComputedStyle(document.querySelector('.foe')).cursor") and 'url(' in ev("getComputedStyle(document.querySelector('.hand .card')).cursor"), 'a reticle over foes and the gold arrow over cards')
        pg.click('.foe >> nth=1')
        check(ev('AM.G.targets.join()') == '0', 'a click drops a foe')
        pg.click('.foe >> nth=0')
        check(ev('AM.G.targets.join()') == '0', 'the last foe aimed at stays')
        pg.click('.foe >> nth=1')
        check(ev('AM.G.targets.join()') == '0,1', 'a second click adds it back')
        pg.keyboard.press('a')
        check(ev('AM.G.targets.length') == 1, 'A narrows from all to one')
        pg.keyboard.press('a')
        check(ev('AM.G.targets.length') == 2, 'and A aims at all again')
        pg.click('.foe >> nth=1')
        hp = ev('AM.G.s.c.foes.map(f => f.hp).join()')
        pg.keyboard.press('Enter')
        shot('07_fight_tally', 260)
        shot('08_fight_hit', 420)
        check(ev('AM.G.s.c.foes.map(f => f.hp).join()') != hp, 'the hand hurt a foe')
        pg.wait_for_function('AM.G.s.c.swing <= 0 && !AM.G.pend', timeout=8000)
        check(ev('AM.G.s.c.t') > 0.5, 'the dead took their turn while the hand recovered')
        t0 = ev('AM.G.s.c.t')
        pg.wait_for_timeout(500)
        check(ev('AM.G.s.c.t') == t0, 'nothing moves during your turn')
        check(ev("document.querySelector('.timeline .tlh').textContent") == 'Your turn' and ev("document.querySelectorAll('.timeline .tlr').length") == 7, 'the turn order is listed')
        pg.keyboard.press(' ')
        shot('09_dash', 120)
        check(ev('AM.G.s.c.dashes') == 0 and ev('AM.G.s.c.dashT') > 0, 'the Dash is spent and covers the next strike')
        check(ev("document.querySelector('.act.dash').disabled") and 'spent' in ev("document.querySelector('.act.dash .lb').textContent"), 'the Dash button shows it is spent')
        ev('AM.G.s.c.dashT = 0; AM.G.s.c.foes.forEach(f => { f.wind = f.windMax - 0.9; }); AM.G.s.c.swing = 1.5')
        shot('10_danger', 300)
        shot('11_hurt', 320)
        ev('AM.G.s.c.foes.forEach(f => { f.hp = 1; }); AM.G.s.c.swing = 0')
        for _ in range(4):
            pg.keyboard.press('1')
            pg.keyboard.press('Enter')
            pg.wait_for_timeout(500)
            ev('AM.G.s.c && (AM.G.s.c.swing = 0)')
        shot('12_cleared', 100)
        pg.wait_for_function("AM.G.s.phase === 'reward'", timeout=8000)
        shot('13_favor', 1900)
        pg.keyboard.press('1')
        pg.wait_for_function("AM.G.s.phase === 'doors'", timeout=8000)
        check(ev('AM.G.s.favors.length') == 1, 'favor taken')
        ev(BUILD, 1)
        shot('14_doors_built', 900)
        ev("AM.G.s.rewards = [{ kind: 'scroll', title: 'Mastery', options: [{ hand: 'pair' }, { hand: 'flush' }, { hand: 'full' }] }, { kind: 'forge', title: 'The Kiln', options: [{ card: 4, enh: 'ember' }, { card: 14, enh: 'wine' }, { card: 28, enh: 'gilded' }] }, { kind: 'relic', title: 'Spoils of the condemned.', options: [{ id: 'seeds' }, { id: 'tooth' }, { id: 'serpents' }] }, { kind: 'spring', title: 'A clear spring', amount: 24, options: [] }]; AM.G.s.phase = 'reward'; AM.showRun()")
        for name in ('15_mastery', '16_kiln', '17_grave_good', '18_spring'):
            shot(name, 900)
            pg.keyboard.press('1')
            if name == '15_mastery':
                shot('15b_mastered', 750)
                check('Mastered to level' in ev("document.querySelector('#banner').textContent"), 'a mastery says which hand rose and to what')
                pg.wait_for_timeout(150)
            else:
                pg.wait_for_timeout(900)
        check(ev('AM.G.s.relics.length') == 5, 'grave good taken')
        pg.wait_for_function("AM.G.s.phase === 'doors'", timeout=8000)
        pg.keyboard.press('2')
        pg.wait_for_function("AM.G.s.phase === 'combat'", timeout=8000)
        pg.wait_for_timeout(1500)
        ev("AM.G.s.c.foes[0].st = { bleed: 4, bleedDps: 20, charm: 5 }; AM.G.s.c.hand[0].lock = 30; AM.G.s.c.hand[1].down = true")
        for k in '2345':
            pg.keyboard.press(k)
        shot('19_fight_phlegethon', 500)
        before = ev("document.querySelector('.readout .eq').textContent")
        check(ev("document.querySelectorAll('.side.r .good.full').length") == ev('AM.G.s.relics.length'), 'every grave good is shown')
        pg.drag_and_drop('.side.r .good.full >> nth=1', '.side.r .good.full >> nth=2')
        pg.wait_for_timeout(400)
        check(ev('AM.G.s.relics.slice(0, 3).join()') == 'collar,bones,cup', 'dragging a grave good moves it: %s' % ev('AM.G.s.relics.join()'))
        check(ev("document.querySelector('.readout .eq').textContent") != before, 'moving a grave good changes the reckoning (%s)' % before)
        check(ev("document.querySelectorAll('.hand .card').length") > 0 and ev("AM.G.s.phase") == 'combat', 'the fight is not rebuilt by it')
        ev("AM.G.s.relicFin = Object.assign(AM.G.s.relicFin || {}, { lyre: 'votive' }); 0")
        pg.drag_and_drop('.side.r .good.full >> nth=2', '.side.r .good.full >> nth=1')
        pg.wait_for_timeout(400)
        check(ev("!!document.querySelector('.side.r .good.fin_votive .fb')"), 'a finish is marked on its grave good')
        shot('19b_goods_moved', 200)
        pg.keyboard.press('Escape')
        pg.click('text=Codex')
        check(ev("document.querySelectorAll('.codex .cx.got').length") > 5 and ev("document.querySelectorAll('.codex .cx:not(.got)').length") > 5, 'the Codex lists what was found and hides the rest')
        shot('19c_codex', 400)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        if ev("!document.querySelector('#overlay').hidden"):
            pg.keyboard.press('Escape')
        pg.hover('.card.down')
        check(ev("getComputedStyle(document.querySelector('.card.down .face')).display") == 'none', 'an unseen card has no visible face, even hovered')
        check(ev('AM.G.cards.get(AM.G.s.c.hand.find(k => k.down).id) === [...document.querySelectorAll(".hand .card:not(.ghost)")].sort((a, b) => parseFloat(b.style.left) - parseFloat(a.style.left))[0]'), 'unseen cards sit at the end of the hand')
        pg.keyboard.press('f')
        shot('20_call', 350)
        pg.keyboard.press('Enter')
        shot('21_big_hit', 650)
        pg.keyboard.press('Escape')
        shot('22_pause', 500)
        pg.click('text=View deck')
        shot('23_deck', 500)
        pg.keyboard.press('Escape')
        pg.click('[aria-label="How to play"]')
        shot('24_help', 500)
        check(ev("[...document.querySelectorAll('#overlay button')].every(b => { const r = b.getBoundingClientRect(), m = document.querySelector('#overlay .modal').getBoundingClientRect(); return r.top >= m.top && r.bottom <= m.bottom && r.bottom <= innerHeight; })"), 'every button of the dialog is on screen')
        pg.keyboard.press('Escape')
        # Orphne: a lamp-lit door, three wagers, one struck
        ev("AM.G.s.c.foes.forEach(f => { f.hp = 0; }); AM.G.s.phase = 'doors'; AM.G.s.doors = [{ kind: 'wager' }, { kind: 'favor', god: 'zeus' }]; AM.showRun()")
        shot('24b_wager_door', 800)
        ev("AM.G.s.phase = 'reward'; AM.G.s.stats.count = { flush: 3 }; AM.G.s.rewards = [{ kind: 'wager', title: 'Orphne', options: [{ id: 'blood' }, { id: 'echo', hand: 'flush' }, { id: 'twins' }] }]; AM.showRun()")
        shot('24c_wager', 1500)
        pg.hover('.opt >> nth=0')
        check(ev("document.querySelector('#tip').hidden"), 'no popup repeats what an offer tile already says')
        check('Flush rises two levels' in ev("document.querySelector('#screen').textContent"), 'the Long Echo names the hand it raises')
        obols = ev('AM.G.s.obols')
        pg.keyboard.press('1')
        pg.wait_for_function("AM.G.s.phase === 'doors'", timeout=8000)
        check(ev('AM.G.s.obols') == obols + 45, 'Blood Money pays 45 obols')
        ev("AM.G.s.c.foes.forEach(f => { f.hp = 0; }); AM.G.s.phase = 'doors'; AM.G.s.room = 4; AM.G.s.doors = [{ kind: 'shop' }]; AM.showRun()")
        shot('25_shop_door', 800)
        pg.keyboard.press('1')
        shot('26_shop', 1800)
        check(ev("AM.G.s.shop.items.map(x => x.t).join()") == 'relic,relic,relic,scroll,offering,nectar,draught,urn,urn,libation', 'the counting-house sells goods, an offering, urns and a libation')
        ev("AM.G.s.obols += 60; const sh = AM.G.s.shop; sh.pick = { kind: 'cards', options: [{ card: { r: 14, s: 'S', enh: 'obsidian', mark: 'owl' } }, { card: { r: 9, s: 'H', enh: 'iron', mark: null } }, { card: { r: 5, s: 'D', enh: 'salt', mark: 'coin' } }] }; AM.showRun(true)")
        shot('26b_urn', 700)
        n = ev('AM.G.s.deck.length')
        pg.click('.offer .opt >> nth=0')
        check(ev('AM.G.s.deck.length') == n + 1 and ev('AM.G.s.shop.pick') is None, 'a card is kept from the urn')
        ev("AM.G.s.shop.pick = { kind: 'marks', options: [{ mark: 'owl' }, { mark: 'poppy' }, { mark: 'spindle' }] }; AM.showRun(true)")
        shot('26c_marks', 700)
        pg.click('.offer .opt >> nth=1')
        shot('26d_stamp', 600)
        pg.click('.deckgrid .card >> nth=0')
        check(ev("AM.G.s.deck.filter(k => k.mark === 'poppy').length") == 1 and ev('AM.G.s.shop.pick') is None, 'a mark is stamped on the chosen card')
        shot('26e_shop_after', 700)
        ev("AM.G.s.shop.pick = { kind: 'marks', options: [{ mark: 'owl' }, { mark: 'coin' }, { mark: 'spindle' }] }; AM.showRun(true)")
        pg.wait_for_timeout(300)
        pg.click('.offer .opt >> nth=0')
        pg.click('.deckgrid .card.marked >> nth=0')
        check(ev("AM.G.s.deck.filter(k => k.mark === 'poppy').length") == 1 and 'bears the Poppy mark' in ev("document.querySelector('#overlay').textContent"), 'a marked card is never overwritten unasked')
        shot('26f_restamp', 900)
        scrolled = ev("JSON.stringify([...document.querySelectorAll('*')].filter(e => e.scrollTop || e.scrollLeft).map(e => [e.id || e.className, e.scrollLeft, e.scrollTop, e.scrollWidth, e.scrollHeight, e.clientWidth, e.clientHeight]))")
        check(scrolled == '[]', 'nothing is scrolled out of place: ' + scrolled)
        pg.click('.deckgrid .card.marked >> nth=0')
        check(ev("AM.G.s.deck.filter(k => k.mark === 'owl').length") == 2 and ev("AM.G.s.deck.filter(k => k.mark === 'poppy').length") == 0, 'picking it again replaces the mark')
        pg.keyboard.press('Enter')
        shot('27_warden_door', 1200)
        pg.keyboard.press('1')
        shot('28_warden', 1500)
        shot('29_warden_fight', 2200)
        for z, name in ((2, '30_lethe'), (3, '31_styx')):
            ev("z => { const s = AM.G.s; s.c.foes.forEach(f => { f.hp = 0; }); s.zone = z; s.room = 5; s.depth = z * 5 + 4; s.phase = 'doors'; s.doors = [{ kind: 'boss', foe: AM.D.ZONES[z].boss }]; AM.E.enter(s, 0); AM.showRun(); }", z)
            shot(name, 3200)
        ev("AM.G.s.c.foes[0].hp = Math.floor(AM.G.s.c.foes[0].max / 2) + 1; AM.G.s.c.swing = 0")
        pg.keyboard.press('1')
        pg.keyboard.press('Enter')
        shot('32_house_calls', 1500)
        check(ev('AM.G.s.c.foes.length') == 3, 'Hades calls two oathbreakers')
        ev("AM.G.s.secondWind = 0; AM.G.s.hp = 1; AM.G.s.c.aegis = 0; AM.G.s.c.dashT = 0; AM.G.s.c.swing = 3; AM.G.s.c.foes.forEach(f => { f.st = {}; f.wind = f.windMax; })")
        shot('33_dealt_out', 900)
        pg.wait_for_function("AM.G.view === 'end'", timeout=8000)
        shot('34_end', 1800)
        check(ev('AM.G.meta.ostraka') > 0, 'ostraka earned')
        pg.keyboard.press('Enter')
        shot('35_shore_again', 1600)
        # leaving mid-fight resumes the same fight; a death survives a reload
        pg.keyboard.press('Enter')
        pg.wait_for_function("AM.G.s && AM.G.s.phase === 'doors'", timeout=8000)
        pg.wait_for_timeout(1000)
        pg.keyboard.press('1')
        pg.wait_for_function("AM.G.s.phase === 'combat'", timeout=8000)
        pg.wait_for_timeout(2500)
        foes = ev('AM.G.s.c.foes.map(f => f.k).join()')
        pg.reload()
        pg.wait_for_function('window.AM')
        pg.click('text=Continue the descent')
        pg.wait_for_function("AM.G.s && AM.G.s.phase === 'combat' && !document.querySelector('#curtain.on')", timeout=8000)
        shot('35b_resumed_fight', 700)
        check(ev('AM.G.s.c.foes.map(f => f.k).join()') == foes and ev('AM.G.s.c.t') > 0, 'a reload resumes the same fight where it was')
        check(ev("!document.querySelector('#overlay').hidden"), 'the resumed fight waits, paused')
        pg.keyboard.press('Escape')
        runs = ev('AM.G.meta.runs')
        ev("AM.G.s.secondWind = 0; AM.G.s.hp = 1; AM.G.s.c.aegis = 0; AM.G.s.c.dashT = 0; AM.G.s.c.swing = 3; AM.G.s.c.foes.forEach(f => { f.st = {}; f.wind = f.windMax; })")
        pg.wait_for_function("AM.G.s.phase === 'dead'", timeout=5000)
        pg.reload()
        pg.wait_for_function('window.AM')
        pg.click('text=Continue the descent')
        pg.wait_for_function("AM.G.view === 'end'", timeout=8000)
        check(ev('AM.G.meta.runs') == runs + 1, 'a death is counted even if the page is reloaded during it')
        pg.reload()
        pg.wait_for_function('window.AM')
        check(ev("!document.body.textContent.includes('Continue the descent')"), 'a finished descent cannot be continued')
        pg.click('text=To the shore')
        pg.wait_for_function("AM.G.view === 'hub'", timeout=8000)
        if '--tour' not in sys.argv:
            descend(pg, ev, check)
            shot('38_debt_cleared', 2500)
        pg.set_viewport_size({'width': 1920, 'height': 1080})
        shot('36_1080p', 500)
        pg.set_viewport_size({'width': 900, 'height': 720})
        shot('37_narrow', 500)
        b.close()
    srv.shutdown()
    for e in errs:
        print('CONSOLE', e)
    for f in fails:
        print('FAILED', f)
    print('shots in', OUT, '| console errors:', len(errs), '| failed checks:', len(fails))
    return 1 if errs or fails else 0


if __name__ == '__main__':
    sys.exit(run())
