// Ante Mortem page: screens, the real-time fight loop, input, saves. All rules live in engine.mjs.
import * as E from './engine.mjs';
import * as D from './data.mjs';
import { createFx } from './fx.mjs';
import { createAudio } from './audio.mjs';

const $ = (q) => document.querySelector(q);
function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.'), el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.filter(Boolean).join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'on') for (const [e, f] of Object.entries(v)) el.addEventListener(e, f);
    else if (k === 'html') el.innerHTML = v; else if (k === 'style') el.style.cssText = v; else if (k === 'tip') { if (v) el.dataset.tip = v; }
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k != null && k !== false) el.append(k);
  return el;
}
const ICONS = {
  urn: '<path d="M9 3h6M10 3v2c-3 2-5 5-5 8 0 4 3 7 7 8 4-1 7-4 7-8 0-3-2-6-5-8V3M5 11h14M7 8l-3 1v3M17 8l3 1v3"/>', libation: '<path d="M5 4h14c0 6-3 9-7 9S5 10 5 4zM12 13v6M8 20h8M9 7h6"/>',
  obols: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>', scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2zM9 9h7M9 13h7"/>',
  forge: '<path d="M9 3h6M10 3c0 3-4 5-4 10 0 4 3 7 6 8 3-1 6-4 6-8 0-5-4-7-4-10M7 8c-2 0-3 2-2 4M17 8c2 0 3 2 2 4"/>', spring: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  heart: '<circle cx="12" cy="14" r="7"/><path d="M10 7 9 3l3 2 3-2-1 4"/>', nectar: '<path d="M4 6h16c0 5-3 8-8 8s-8-3-8-8zM12 14v5M8 20h8"/>', draught: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 14c1 2 4 2 5 0"/>',
  shop: '<path d="M4 8c6-4 14-2 16 6-3-2-6-1-8 2-2 3-6 3-8 1 3-1 4-4 0-9z"/>', offering: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 9v6M9 12h6"/>',
  relic: '<path d="M12 3l8 6-3 11H7L4 9z"/><path d="M12 8v7"/>', pause: '<path d="M8 5v14M16 5v14"/>', help: '<path d="M9 9a3 3 0 1 1 4 3c-1 .6-1 1.4-1 2M12 18v.5"/>',
};
const icon = (k) => h('span', { html: '<svg class="icon" viewBox="0 0 24 24">' + ICONS[k] + '</svg>' }).firstChild;
const GREEK = { zeus: 'Ζ', poseidon: 'Πο', apollo: 'Απ', ares: 'Αρ', athena: 'Αθ', aphrodite: 'Αφ', hermes: 'Ερ', dionysus: 'Δι', charon: 'Χ', lachesis: 'Λ', plutus: 'Πλ', hero: 'Ψ', hades: 'Αι' };
const SLOT = { play: 'Strike', discard: 'Discard', dash: 'Dash', call: 'Invocation', passive: 'Passive' };
const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M' : n >= 1e5 ? Math.round(n / 1e3) + 'k' : Math.round(n).toLocaleString('en-US'));
const store = { get(k, d) { try { const v = localStorage.getItem('antemortem.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { if (v == null) localStorage.removeItem('antemortem.' + k); else localStorage.setItem('antemortem.' + k, JSON.stringify(v)); } catch { /* private window: play without saving */ } } };

const put = (...kids) => { const tip = document.querySelector('#tip'); if (tip) tip.hidden = true; /* a tooltip never outlives the screen it described */ screen.replaceChildren(...kids.flat().filter(Boolean)); };
const ART = new Set(), fx = createFx($('#fx')), audio = createAudio(), screen = $('#screen'), stage = $('#stage');
const G = { meta: Object.assign(E.newMeta(), store.get('meta', {})), set: Object.assign({ master: 0.8, music: 0.45, sfx: 0.85, pace: 0.7, shake: true, calm: false }, store.get('set', {})), s: null, view: 'title', sel: [], target: 0, sort: 'rank', paused: false, cards: new Map(), foeEls: [], pend: 0, shake: 0, coach: null, tallyUntil: 0, deck: 'mourner', stake: 0, scale: 1, timers: [] };
// The whole descent is saved, fights included, so leaving mid-fight or mid-death changes nothing.
const DESKTOP = new URLSearchParams(location.search).has('desktop'); // opened by app.pyw
const saveMeta = () => store.set('meta', G.meta), saveRun = () => { if (G.s && !G.s.ended) store.set('run', G.s); };
const sfx = (n, o) => audio.sfx(n, o);
const later = (ms, f) => { const t = setTimeout(() => { G.timers = G.timers.filter((x) => x !== t); f(); }, G.set.calm ? ms * 0.6 : ms); G.timers.push(t); return t; };
const artUrl = (k) => 'assets/px/' + k + '.png'; // pixel sprites made from assets/art by tools/pixel_art.py
// Suits are drawn as 9x9 pixel marks so they stay crisp at any size.
const SUIT_BITS = {'S':['....#....','...###...','..#####..','.#######.','#########','#########','.##.#.##.','....#....','..#####..'],'H':['.##...##.','####.####','#########','#########','#########','.#######.','..#####..','...###...','....#....'],'D':['....#....','...###...','..#####..','.#######.','#########','.#######.','..#####..','...###...','....#....'],'C':['...###...','..#####..','..#####..','.##.#.##.','#########','#########','.##.#.##.','....#....','..#####..']};
// one path of merged row runs, with a hairline stroke of its own colour so no seams show when a card is tilted or scaled
const suitPx = (s) => '<svg class="suit" viewBox="0 0 9 9" shape-rendering="crispEdges" fill="currentColor" stroke="currentColor" stroke-width=".12"><path d="' + SUIT_BITS[s].map((row, y) => [...row.matchAll(/#+/g)].map((m) => 'M' + m.index + ' ' + y + 'h' + m[0].length + 'v1h-' + m[0].length + 'z').join('')).join('') + '"/></svg>';
function tondo(key, style = 'red') { return ART.has(key) ? h('div.tondo', null, h('img', { src: artUrl(key), alt: '', draggable: 'false' })) : h('div.tondo.fb.' + style, null, GREEK[key] || key[0].toUpperCase() + key[1]); }
function setBg(key, tint, amb, zone = '') { stage.dataset.zone = zone; /* each river colours the panels its own way */ const sig = key + tint + amb; if (G.bgSig === sig) return; G.bgSig = sig; /* same place: leave the scene and its drifting motes alone */ const bg = $('#bg'); bg.className = key; bg.style.backgroundImage = ART.has(key) ? 'url(' + artUrl(key) + ')' : ''; stage.style.setProperty('--tint', tint || '#3fb6c9'); fx.ambient(amb); }
// Restarts a CSS animation without forcing a layout: the class comes off now and goes back on two frames later.
const replay = (el, cls) => { el.classList.remove(cls); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add(cls))); };
function floater(x, y, text, cls = '') { const el = h('div.fl.' + cls.split(' ').join('.'), { style: 'left:' + x + 'px;top:' + y + 'px' }, text); $('#float').append(el); setTimeout(() => el.remove(), 1050); }
function banner(text, sub, cls = '') { const b = $('#banner'); b.classList.remove('note'); b.replaceChildren(h('div.b.' + cls, null, sub ? h('small', null, sub) : null, text)); }
function shake(n) { if (G.set.shake && !G.set.calm) G.shake = Math.min(26, Math.max(G.shake, n)); }
function swap(build) { const c = $('#curtain'); c.classList.add('on'); G.timers.forEach(clearTimeout); G.timers = []; setTimeout(() => { $('#banner').replaceChildren(); $('#float').replaceChildren(); fx.clear(); screen.classList.remove('still'); build(); c.classList.remove('on'); }, 330); }
// An in-place redraw (a purchase, a choice) must not replay entrances: `still` marks it.
// True the first time something is met, in any descent; introductions play only then.
function firstTime(key) { const seen = G.meta.seen || (G.meta.seen = {}); if (seen[key]) return false; seen[key] = true; saveMeta(); return true; }
const still = (draw) => { screen.classList.add('still'); draw(); };
function type(el, text) { if (screen.classList.contains('still')) { el.textContent = text; return; } let i = 0; el.textContent = ''; const t = setInterval(() => { el.textContent = text.slice(0, i += 2); if (i >= text.length) clearInterval(t); }, 22); el.onclick = () => { clearInterval(t); el.textContent = text; }; }

function cardEl(k, cls = '') {
  const rk = D.rankName(k.r), gl = D.SUIT_GLYPH[k.s], court = k.r >= 11 && k.r <= 13 ? 'court_' + 'jqk'[k.r - 11] : null;
  const corner = rk + '<small>' + suitPx(k.s) + '</small>';
  const tip = (k.enh ? '<b>' + D.ENH[k.enh].n + '</b>' + D.ENH[k.enh].d : '') + (k.enh && k.mark ? '<br>' : '') + (k.mark ? '<b>' + D.MARKS[k.mark].n + ' mark</b>' + D.MARKS[k.mark].d + '.' : '');
  return h('div.card.' + k.s + (k.enh ? '.' + k.enh : '') + (k.mark ? '.marked' : '') + cls, tip ? { tip } : null,
    h('div.face', null, h('span.rk', { html: corner }), h('div.pip', null, court ? (ART.has(court) ? h('img', { src: artUrl(court), alt: '' }) : h('span.court', null, rk)) : h('span', { html: suitPx(k.s) })), h('span.rk.b', { html: corner }), k.enh ? h('span.glaze', null, D.ENH[k.enh].n) : null, k.mark ? h('span.mark.' + k.mark, null, D.MARKS[k.mark].n[0]) : null), h('div.back'));
}
const favTip = (f) => { const F = D.FAVORS[f.id]; return '<b>' + F.n + '</b>' + F.d(f.lvl) + '<br><i>' + D.GODS[F.god].n + ' · ' + SLOT[F.slot] + ' · level ' + f.lvl + '</i>'; };
const handTip = (k, s) => { const H = D.HANDS[k], l = s.levels[k] || 1; return H.n + ' · level ' + l + ' · ' + (H.m + (l - 1) * H.lm) + ' Might × ' + (H.w + (l - 1) * H.lw) + ' Wrath'; };

// ---------------------------------------------------------------- title and shore
function showTitle() {
  G.view = 'title'; setBg('bg_title', '#3fb6c9', 'firefly'); audio.music('title');
  const run = store.get('run', null);
  put(h('div.center.title', { style: 'inset:0' },
    h('div', null,
      h('div.logo', null, [...'ANTE MORTEM'].map((ch, i) => h('span', { style: 'animation-delay:' + i * 55 + 'ms' }, ch === ' ' ? ' ' : ch))),
      h('div.rule'), h('div.sub', null, 'A hand of cards against the House of the Dead'),
      h('div.menu', null,
        run ? h('button.btn', { on: { click: () => { sfx('click'); G.s = run; swap(() => { showRun(); if (G.s.phase === 'combat') openPause(); }); } } }, 'Continue the descent') : null,
        h('button.btn', { on: { click: () => { sfx('click'); swap(showHub); } } }, G.meta.runs ? 'To the shore' : 'Begin'),
        h('button.btn.ghost', { on: { click: () => openHelp() } }, 'How to play'), h('button.btn.ghost', { on: { click: () => openOptions() } }, 'Options'),
        DESKTOP ? h('button.btn.ghost', { on: { click: () => window.pywebview.api.quit() } }, 'Quit the game') : null)),
    h('div.foot', null, 'An original game. Greek myth belongs to everyone; the art, music and rules here were made for this.')));
}

function showHub() {
  const m = G.meta; G.view = 'hub'; G.s = null; setBg('bg_hub', '#3fb6c9', 'firefly'); audio.music('hub');
  if (!m.decks.includes(G.deck)) G.deck = 'mourner';
  G.stake = Math.min(G.stake, m.stakeMax);
  const line = (who) => { const a = D.LINES[who], i = m.talk[who] || 0; return a[Math.min(i, 1 + ((i - 1) % (a.length - 1) + (a.length - 1)) % (a.length - 1))] || a[0]; };
  const cl = h('span'), ll = h('span');
  const render = () => put(
    h('div.top', null, h('div.track', null, h('span.zone', null, 'The Shore', h('small', null, 'where the ferry waits'))), h('div.purse', { tip: '<b>Ostraka</b>Shards of your broken descents. Lachesis accepts them.' }, h('span.shard'), h('span.num', null, String(m.ostraka))), h('button.iconbtn', { on: { click: openPause }, 'aria-label': 'Menu' }, icon('pause'))),
    h('div.hub', null,
      h('div.panel.band.col.enter', null,
        h('div.speaker', { style: '--g:#3fb6c9' }, tondo('charon'), h('div.say', null, h('span.who', null, 'Charon', h('small', null, 'the ferryman')), cl)),
        h('div.decks', null, Object.entries(D.DECKS).map(([k, d]) => { const own = m.decks.includes(k); return h('button.deckopt' + (G.deck === k ? '.on' : '') + (own ? '' : '.lockd'), { on: { click: (ev) => { if (own) { G.deck = k; sfx('select'); const me = ev.currentTarget; for (const b of me.parentNode.children) b.classList.toggle('on', b === me); return; /* choosing redraws nothing */ } else if (E.buyDeck(m, k)) { G.deck = k; sfx('buy'); saveMeta(); } else { sfx('error'); return; } still(render); } } }, h('b', null, d.n), d.d, own ? null : h('div.c', { style: 'margin-top:4px;font-weight:700' }, h('span.shard'), String(d.cost))); })),
        m.stakeMax ? h('div.row', { style: 'justify-content:flex-start' }, 'Wager', h('div.seg', { style: 'flex:1' }, Array.from({ length: m.stakeMax + 1 }, (_, i) => h('button' + (G.stake === i ? '.on' : ''), { tip: i ? 'Foes have ' + 20 * i + '% more health and strike ' + 15 * i + '% harder. Ostraka earned +' + 50 * i + '%.' : 'The first wager.', on: { click: (ev) => { G.stake = i; sfx('select'); for (const b of ev.currentTarget.parentNode.children) b.classList.toggle('on', b === ev.currentTarget); } } }, i ? '×' + (i + 1) : 'Plain')))) : null,
        h('div', { style: 'flex:1' }), m.last ? h('p', { style: 'margin:0;font-style:italic;color:var(--bone)' }, m.last) : null,
        h('div.stats', null, h('span', null, 'Descents ', h('b', null, String(m.runs))), h('span', null, 'Deepest room ', h('b', null, String(m.best))), h('span', null, 'Debts cleared ', h('b', null, String(m.wins))), h('button.cxb', { on: { click: openCodex }, tip: '<b>Codex</b>Everything you have found below: grave goods, finishes, glazes, marks, libations and the dead.' }, 'Codex ', h('b', null, (() => { const c = Object.values(E.codex(m)); return c.reduce((a, x) => a + x.found, 0) + '/' + c.reduce((a, x) => a + x.total, 0); })()))),
        store.get('run', null) ? h('p', { style: 'margin:0;font-size:14px;color:#f08a78' }, 'A descent is still in progress (Continue, on the title). Boarding again abandons it.') : null,
        h('button.btn', { style: 'font-size:26px;padding:12px', on: { click: startRun } }, 'Board the ferry', h('span.key', null, 'Enter'))),
      h('div.panel.band.col.enter', { style: 'animation-delay:.08s' },
        h('div.speaker', { style: '--g:#c9a6e8' }, tondo('lachesis'), h('div.say', null, h('span.who', null, 'Lachesis', h('small', null, 'who measures the thread')), ll)),
        h('div.rites', null, Object.entries(D.RITES).map(([k, r]) => { const l = m.rites[k] || 0, c = E.riteCost(m, k); return h('button.rite' + (c == null ? '.max' : ''), { disabled: c == null || m.ostraka < c, on: { click: () => { if (E.buyRite(m, k)) { sfx('level'); saveMeta(); still(render); } } } }, h('span', null, h('b', null, r.n, h('small', null, r.max > 1 ? ' ' + l + '/' + r.max : l ? ' ✓' : '')), r.d), h('span.c', null, c == null ? 'woven' : [h('span.shard'), String(c)])); })),
        h('div', { style: 'flex:1' }), h('p', { style: 'font-size:14px;color:var(--dim);margin:0' }, 'Every descent ends on this shore. What you earn below in shards stays with you.'))));
  const on = D.LINES.charonOn[m.lastBy];
  render(); type(cl, on && firstTime('charon_' + m.lastBy) ? on : line('charon')); type(ll, line('lachesis'));
  m.talk.charon = (m.talk.charon || 0) + 1; m.talk.lachesis = (m.talk.lachesis || 0) + 1; saveMeta();
}
function startRun() {
  // one press boards: the shore already says a descent in progress will be abandoned
  sfx('door'); const seed = +new URLSearchParams(location.search).get('seed') || (Date.now() % 2147483647);
  G.s = E.newRun(G.meta, { seed, deck: G.deck, stake: G.stake }); store.set('run', null);
  swap(() => { showRun(); if (firstTime('intro') && !G.meta.runs) introLines(); });
}
function introLines() { $('#overlay').hidden = false; $('#overlay').replaceChildren(h('div.modal.lines', { style: 'background:none' }, D.LINES.intro.map((t) => h('p', null, t)), h('div.row', { style: 'margin-top:20px;animation:fade 1s 3.6s both' }, h('button.btn', { on: { click: closeOverlay } }, 'Deal')))); }

// ---------------------------------------------------------------- a descent: shared chrome
function topBar() {
  const s = G.s, z = D.ZONES[s.zone];
  const steps = []; for (let i = 0; i <= D.ROOMS_PER_ZONE + 1; i++) { const cur = s.phase === 'combat' || s.phase === 'shop' ? s.room - (s.phase === 'shop' ? 1 : 0) : s.room; steps.push(h('span.step' + (i === D.ROOMS_PER_ZONE ? '.shop' : i > D.ROOMS_PER_ZONE ? '.boss' : '') + (i < cur ? '.done' : i === cur ? '.now' : ''), { tip: i === D.ROOMS_PER_ZONE ? "Plutus' counting-house" : i > D.ROOMS_PER_ZONE ? 'Warden: ' + D.FOES[z.boss].n : 'Room ' + (i + 1) })); }
  G.lifeEl = h('i'); G.lifeLag = h('i.lag'); G.lifeTx = h('span'); G.pipsEl = h('div.pips'); G.obolEl = h('span.num');
  return h('div.top', null,
    h('div.life', { tip: '<b>Life</b>At zero the river takes you back to the shore.' }, h('div.bar', null, G.lifeLag, G.lifeEl, G.lifeTx)), G.pipsEl,
    h('div.track', null, h('span.zone', null, z.n, h('small', null, z.sub + (s.stake ? ' · Wager ×' + (s.stake + 1) : ''))), steps),
    h('div.purse', { tip: '<b>Obols</b>Coin of the dead. Plutus sells grave goods for it.' }, h('span.obol'), G.obolEl),
    h('button.iconbtn', { on: { click: openHelp }, 'aria-label': 'How to play' }, icon('help')), h('button.iconbtn', { on: { click: openPause }, 'aria-label': 'Pause' }, icon('pause')));
}
function syncTop() {
  const s = G.s, r = Math.max(0, s.hp / s.maxHp);
  const sx = 'scaleX(' + r.toFixed(3) + ')'; setS(G.lifeEl, 'transform', sx); setS(G.lifeLag, 'transform', sx); setT(G.lifeTx, Math.max(0, s.hp) + ' / ' + s.maxHp); setT(G.obolEl, String(s.obols));
  const pips = (s.c && s.phase === 'combat' ? s.c.aegis : 0) + ':' + s.secondWind;
  if (G.pipsEl.dataset.k !== pips) { G.pipsEl.dataset.k = pips; G.pipsEl.replaceChildren(...Array.from({ length: s.secondWind }, () => h('span.wind2', { tip: '<b>One More Hand</b>At zero Life you rise once at 40%.' })), ...Array.from({ length: s.c && s.phase === 'combat' ? s.c.aegis : 0 }, () => h('span.aegis', { tip: '<b>Aegis</b>Blocks the next strike.' }))); }
  const low = s.phase === 'combat' && r < 0.3 && s.hp > 0; if (low !== G.lowOn) { G.lowOn = low; $('#vignette').classList.toggle('low', low); }
}
function sidePanels(sellable) {
  const s = G.s, bySlot = (sl) => s.favors.find((f) => D.FAVORS[f.id].slot === sl);
  const fav = (f, tag) => h('div.slot.full', { tip: favTip(f), style: '--g:' + D.GODS[D.FAVORS[f.id].god].color }, tondo(D.FAVORS[f.id].god), tag ? h('span.tag', null, tag) : null, f.lvl > 1 ? h('span.lv', null, String(f.lvl)) : null);
  const pips = (n) => h('span.pips', null, [1, 2, 3].map((l) => h('i' + (l <= n ? '.on' : ''))));
  const L = h('div.panel.band.side.l', null, h('h4', null, 'Favors'),
    h('div.frows', null, [['play', 'Strike'], ['discard', 'Discard'], ['dash', 'Dash'], ['call', 'Invoke']].map(([sl, n]) => { const f = bySlot(sl), F = f && D.FAVORS[f.id];
      return f ? h('div.frow.full', { tip: favTip(f), style: '--g:' + D.GODS[F.god].color }, tondo(F.god), h('div.ft', null, h('small', null, n), h('b', null, F.n)), pips(f.lvl))
        : h('div.frow', { tip: '<b>' + n + ' favor</b>Empty. A god may fill it.' }, h('span.hole'), h('div.ft', null, h('small', null, n), h('i', null, 'empty'))); })),
    h('div.passives', null, s.favors.filter((f) => D.FAVORS[f.id].slot === 'passive').map((f) => fav(f))),
    h('div.mom', { tip: '<b>Momentum</b>The weight of your recent hands (a running average of their damage). Bolts, invocations and other blows that favors strike on their own are a share of it.' }, 'Momentum ', G.momEl = h('b.num', null, fmt(s.power))));
  G.goodEls = [];
  const R = h('div.panel.band.side.r', null, h('h4', null, 'Grave goods'),
    h('div.goods', null, Array.from({ length: Math.max(E.MAX_RELICS, s.relics.length + (E.relicSlots(s) < E.MAX_RELICS ? 0 : 0)) }, (_, i) => { const k = s.relics[i], fin = k && E.finOf(s, k);
      const el = k ? h('div.good.full' + (fin ? '.fin.fin_' + fin : ''), { draggable: 'true', style: '--g:' + rar(k).color + (fin ? ';--f:' + D.FINISHES[fin].color : ''), tip: goodTip(k) + '<br><i>' + (s.relics.length > 1 ? 'Drag to reorder: goods work left to right. ' : '') + (sellable ? 'Click to sell for ' + Math.floor(E.relicPrice(k, fin) / 2) + ' obols.' : '') + '</i>',
        on: { click: sellable ? () => { E.sell(s, i); sfx('sell'); saveRun(); showRun(true); } : () => {}, dragstart: (ev) => { G.dragGood = i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i)); el.classList.add('drag'); $('#tip').hidden = true; }, dragend: () => { G.dragGood = null; el.classList.remove('drag'); } } },
        ART.has('g_' + k) ? h('img', { src: artUrl('g_' + k), alt: '', draggable: 'false' }) : h('span.disp', null, k[0].toUpperCase() + k.slice(1, 3)), h('span.ord', null, String(i + 1)), fin ? h('span.fb', null, D.FINISHES[fin].n[0]) : null) : h('div.good');
      if (k) { el.addEventListener('dragover', (ev) => { if (G.dragGood != null && G.dragGood !== i) { ev.preventDefault(); el.classList.add('over'); } }); el.addEventListener('dragleave', () => el.classList.remove('over'));
        el.addEventListener('drop', (ev) => { ev.preventDefault(); const from = G.dragGood; G.dragGood = null; if (from != null && E.moveRelic(s, from, i)) { sfx('select'); saveRun(); refreshPanels(); } }); }
      G.goodEls.push(el); return el; })),
    h('div.piles', null, G.drawEl = h('button.pile', { on: { click: () => openDeck() } }, h('b', null, String(s.deck.length)), 'deck'), G.discEl = h('button.pile', { on: { click: () => openDeck() } }, h('b', null, '0'), 'played')));
  // always on screen: what each hand is worth now, and every power you carry (full texts: P)
  G.handRows = {};
  const HT = h('div.mini.l', { tip: '<b>Hands</b>Level, then Might × Wrath before your cards and powers are counted. Mastery raises a level.' }, [...D.HAND_ORDER].reverse().map((k) => { const H = D.HANDS[k], l = s.levels[k] || 1; return G.handRows[k] = h('div.mr' + (l > 1 ? '.up' : ''), null, h('span', null, H.n), l > 1 ? h('small', null, 'lv ' + l) : null, h('b', null, (H.m + (l - 1) * H.lm) + ' × ' + (H.w + (l - 1) * H.lw))); }));
  const PW = h('div.mini.r', null, h('button.mh', { on: { click: openPowers } }, 'Your powers', h('span.key', null, 'P')),
    s.patron ? h('div.mr', { tip: '<b>Patron: ' + D.GODS[s.patron].n + '</b><span style="color:#9fdc8c">' + D.PATRONS[s.patron].boon + '</span><br><span style="color:#f08a78">' + D.PATRONS[s.patron].bane + '</span>', style: 'color:' + D.GODS[s.patron].color }, pic(s.patron), h('span', null, D.GODS[s.patron].n), h('small', null, 'patron')) : null,
    s.favors.map((f) => { const F = D.FAVORS[f.id]; return h('div.mr', { tip: favTip(f), style: 'color:' + D.GODS[F.god].color }, pic(F.god), h('span', null, F.n), h('small', null, SLOT[F.slot] + (f.lvl > 1 ? ' · lv ' + f.lvl : ''))); }),
    s.relics.map((k) => h('div.mr', { tip: goodTip(k), style: 'color:' + rar(k).color }, pic('g_' + k), h('span', null, D.RELICS[k].n), h('small', null, (D.RELICS[k].now && D.RELICS[k].now(s)) || rar(k).n.toLowerCase()))),
    (s.buffs || []).map((b) => h('div.mr.buff', { tip: '<b>' + D.LIBATIONS[b.id].n + '</b>' + D.LIBATIONS[b.id].d }, h('i.ico.cup', null, icon('libation')), h('span', null, D.LIBATIONS[b.id].n), h('small', null, b.rooms + (b.rooms > 1 ? ' rooms' : ' room')))),
    s.favors.length + s.relics.length ? null : h('div.mr.wrap', null, h('small', null, 'None yet: gods and the condemned give them.')));
  if (s.favors.length + s.relics.length + (s.buffs || []).length > 9) PW.classList.add('dense');
  G.sellable = sellable; return (G.panels = [L, R, HT, PW]);
}
// Where you stand: a Warden's hall, the counting-house, Orphne's alcove, or the river itself.
function placeBg(s) {
  const z = D.ZONES[s.zone], key = s.phase === 'shop' ? 'bg_shop' : s.phase === 'combat' && s.c && s.c.foes[0] && s.c.foes[0].boss ? 'bg_w_' + z.key : s.phase === 'reward' && s.rewards[0] && s.rewards[0].kind === 'wager' ? 'bg_orphne' : '';
  return key && ART.has(key) ? key : 'bg_' + z.key;
}
function showRun(instant) {
  const s = G.s; G.view = 'run'; G.paused = false; if (instant) screen.classList.add('still');
  if (s.patron === undefined) s.patron = s.favors[0] ? D.FAVORS[s.favors[0].id].god : null; // a descent saved before patrons: its first god, without the one-time price
  const z = D.ZONES[s.zone]; setBg(placeBg(s), z.tint, ['mist', 'ember', 'petal', 'wisp'][s.zone], z.key);
  if (s.phase === 'dead' || s.phase === 'won') return showEnd();
  saveRun(); noteFound();
  ({ doors: showDoors, reward: showReward, shop: showShop, combat: buildCombat })[s.phase](instant);
  syncTop();
}

// ---------------------------------------------------------------- codex
// Whatever you hold, face or are offered is entered in the Codex the first time it is seen.
function noteFound() {
  const s = G.s, m = G.meta; if (!s) return; let n = 0; const see = (kind, key) => { if (key && E.discover(m, kind, key)) n++; };
  for (const k of s.relics) { see('goods', k); see('finishes', E.finOf(s, k)); }
  for (const c of s.deck) { see('glazes', c.enh); see('marks', c.mark); }
  for (const b of s.buffs || []) see('libations', b.id);
  if (s.c) for (const f of s.c.foes) see('foes', f.k);
  const offer = (o) => { if (!o) return; if (o.t === 'relic' || (!o.t && D.RELICS[o.id])) { see('goods', o.id); see('finishes', o.fin); } else if (o.t === 'libation') see('libations', o.id); };
  if (s.shop) { (s.shop.items || []).forEach(offer); if (s.shop.pick && s.shop.pick.kind === 'goods') (s.shop.pick.options || []).forEach(offer); }
  if (s.rewards && s.rewards[0] && s.rewards[0].kind === 'relic') s.rewards[0].options.forEach(offer);
  if (n) saveMeta();
  return n;
}
const CODEX_KINDS = [['goods', 'Grave goods', D.RELICS, (k) => 'g_' + k], ['finishes', 'Finishes', D.FINISHES], ['glazes', 'Glazes', D.ENH], ['marks', 'Marks', D.MARKS], ['libations', 'Libations', D.LIBATIONS], ['foes', 'The dead', D.FOES, (k) => k]];
function openCodex() {
  sfx('click'); const m = G.meta, cx = E.codex(m), all = Object.values(cx).reduce((a, x) => a + x.found, 0), tot = Object.values(cx).reduce((a, x) => a + x.total, 0);
  modal('Codex · ' + all + ' of ' + tot + ' found', h('div.codex', null, CODEX_KINDS.map(([kind, title, set, art]) => h('section', null,
    h('h4', null, title, h('small', null, cx[kind].found + ' / ' + cx[kind].total)),
    h('div.cxg', null, Object.entries(set).map(([k, v]) => { const got = m.found && m.found[kind] && m.found[kind][k], col = v.color || (v.rare && D.RARITY[v.rare] ? D.RARITY[v.rare].color : 'var(--clay-hi)');
      return got ? h('div.cx.got', { style: '--g:' + col, tip: '<b>' + v.n + '</b>' + (v.rare && D.RARITY[v.rare] ? '<span style="color:' + col + '">' + D.RARITY[v.rare].n + '</span><br>' : '') + (typeof v.d === 'string' ? v.d : v.tip || (kind === 'foes' ? 'Met below.' : '')) }, art && ART.has(art(k)) ? h('img', { src: artUrl(art(k)), alt: '', draggable: 'false' }) : h('b', null, v.n.slice(0, 2)), h('span', null, v.n))
        : h('div.cx', { tip: '<b>Not yet found</b>' + ({ goods: 'Sold by Plutus, or taken from the condemned and the Wardens.', finishes: 'A rare make of grave good: urns and the condemned hold more of them.', glazes: 'Fired onto a card at the kiln or drawn from an urn.', marks: 'Stamped on a card from an Urn of Marks.', libations: 'Poured in the counting-house.', foes: 'Somewhere further down.' })[kind] }, h('b', null, '?'), h('span', null, '???')); }))))),
    h('div.row', null, h('button.btn', { on: { click: closeOverlay } }, 'Close')));
}

// ---------------------------------------------------------------- doors
const ORPHNE = '#b98cff';
const blow = (f) => f.dmg + ((G.s.patron && D.PATRONS[G.s.patron].hurt) || 0); // what one strike really costs you, patron's bane included
function doorFace(d) {
  if (d.kind === 'favor') { const g = D.GODS[d.god], P = D.PATRONS[d.god], open = !G.s.patron;
    return { g: g.color, art: tondo(d.god), n: g.n, d: open ? null : g.title, more: open ? [h('div.boon', null, P.boon), h('div.bane', null, P.bane)] : null,
      tip: '<b>' + g.n + ', ' + g.title + '</b>Favors: ' + P.dom + '.' + (open ? '<br><span style="color:#9fdc8c">As patron: ' + P.boon + '</span><br><span style="color:#f08a78">' + P.bane + '</span>' : G.s.patron === d.god ? '<br>Your patron.' : '') }; }
  if (d.kind === 'wager') return { g: ORPHNE, art: tondo('orphne'), n: 'Orphne', d: 'The lamp-keeper offers a wager' };
  if (d.kind === 'boss') { const f = D.FOES[d.foe]; return { g: '#e0503c', art: tondo(d.foe, 'black'), n: f.n, d: f.title + ', Warden of ' + D.ZONES[G.s.zone].n, tip: '<b>' + f.n + '</b>' + f.tip }; }
  if (d.kind === 'shop') return { g: '#e0ad45', art: tondo('plutus'), n: 'Plutus', d: 'His counting-house: spend your obols before the Warden' };
  const col = { obols: '#e0ad45', scroll: '#dccfb6', forge: '#e2622b', spring: '#7fd4e4', heart: '#d5493a' }[d.kind];
  return { g: col, art: h('div.glyph', null, icon(d.kind)), n: D.DOORS[d.kind].n, d: D.DOORS[d.kind].d };
}
function showDoors() {
  const s = G.s, z = D.ZONES[s.zone]; audio.music('doors', { zone: s.zone });
  const doorsAt = performance.now(); const pickDoor = (i, el) => { if (G.busy || performance.now() - doorsAt < 350) return; G.busy = true; sfx('door'); [...el.parentNode.children].forEach((x) => x.classList.add(x === el ? 'picked' : 'gone')); later(420, () => { G.busy = false; E.enter(s, i); swap(showRun); }); };
  const title = s.doors[0].kind === 'boss' ? ['The Warden waits', 'No other door leads on.'] : s.doors[0].kind === 'shop' ? ['A lamp in the dark', 'Someone is counting coins.'] : !s.patron && s.doors.every((d) => d.kind === 'favor') ? ['Choose your patron', 'The first god you follow marks the whole descent, with a boon and a bane.'] : ['Choose a door', 'Each shows what waits beyond the fight.'];
  put(topBar(), ...sidePanels(),
    h('div.center', null, h('h2.enter', null, title[0], h('small', null, title[1])),
      h('div.doors', null, s.doors.map((d, i) => { const f = doorFace(d); const C = d.elite ? D.FOES[z.elite] : null; const el = h('button.door.enter' + (f.more ? '.pat' : '') + (C ? '.cond' : ''), { tip: C ? '<b>' + C.n + ', condemned</b>' + C.tip : f.tip, style: '--g:' + f.g + ';animation-delay:' + (0.1 + i * 0.09) + 's', on: { click: () => pickDoor(i, el), mouseenter: () => sfx('hover') } }, h('div.arch'), h('div.in', null, f.art, h('div.nm', null, f.n), f.d ? h('div.ds', null, f.d) : null, f.more, C ? h('div.spoil', null, h('b', null, 'Condemned'), h('span', null, 'Guard: ' + C.n), h('span.plus', null, pic('g_' + (Object.keys(D.RELICS).find((k) => ART.has('g_' + k)) || '')), '+ a grave good')) : null), h('span.k', null, String(i + 1))); return el; }))));
}

// ---------------------------------------------------------------- rewards
function relicSlotPrompt(done) {
  const s = G.s; $('#overlay').hidden = false;
  $('#overlay').replaceChildren(h('div.panel.band.modal', null, h('h3', null, 'Your hands are full'), h('p', null, 'Choose one grave good to leave behind.'),
    h('div.offer', null, s.relics.map((k, i) => (E.finOf(s, k) === 'unburied' ? null : h('button.panel.opt', { style: 'width:170px;min-height:170px', on: { click: () => { closeOverlay(); done(i); } } }, pic('g_' + k), h('div.nm', null, D.RELICS[k].n), h('div.ds', { style: 'font-size:14px', html: D.RELICS[k].d + finLine(E.finOf(s, k)) }))))),
    h('div.row', null, h('button.btn.ghost', { on: { click: closeOverlay } }, 'Keep them all'))));
}
// What a reward just gave, as [title, detail]; numbers go in the detail (the display face has no usable digits).
function gained(s, r, i) {
  const o = r.options[i];
  if (r.options.length && !o) return ['Passed', '+8 obols'];
  if (r.kind === 'favor') { const own = s.favors.find((f) => f.id === o.id); return [D.FAVORS[o.id].n, D.GODS[r.god].n + (own ? ' raises it to level ' + (own.lvl + 1) : s.patron ? ' grants a favor' : ' is your patron now, and grants a favor')]; }
  if (r.kind === 'wager') return [D.WAGERS[o.id].n, 'A wager struck with Orphne'];
  if (r.kind === 'scroll') { const H = D.HANDS[o.hand], l = (s.levels[o.hand] || 1) + 1; return [H.n, 'Mastered to level ' + l + ': Might ' + (H.m + (l - 1) * H.lm) + ' × Wrath ' + (H.w + (l - 1) * H.lw)]; }
  if (r.kind === 'forge') { const c = s.deck.find((k) => k.id === o.card); return [D.ENH[o.enh].n, 'Your ' + ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[c.r] || c.r) + { S: '♠', H: '♥', D: '♦', C: '♣' }[c.s] + ' is glazed: ' + D.ENH[o.enh].d]; }
  if (r.kind === 'relic') return [D.RELICS[o.id].n, 'Grave good taken'];
  return [r.title, r.kind === 'obols' ? '+' + r.amount + ' obols' : r.kind === 'spring' ? '+' + r.amount + ' Life' : '+10 maximum Life'];
}
function announce(title, detail) { banner(title, detail); $('#banner').classList.add('note'); later(1900, () => $('#banner').replaceChildren()); }
function showReward(instant) {
  const s = G.s, r = s.rewards[0], shown = performance.now(); audio.music('doors', { zone: s.zone });
  const take = (i) => { if (performance.now() - shown < 650) return; /* a click meant for the fight must not choose */ const say = gained(s, r, i); const go = (arg) => { if (i < 0) sfx('pass'); else if (r.kind === 'favor') { sfx(s.patron ? 'favor' : 'patron'); const god = r.god; later(260, () => sfx('g_' + god)); } else sfx(r.kind === 'relic' ? 'relic' : r.kind === 'wager' ? 'wager' : r.kind === 'scroll' ? 'level' : r.kind === 'obols' ? 'coin' : r.kind === 'spring' || r.kind === 'heart' ? 'heal' : r.kind === 'forge' ? 'glaze' : 'buy'); E.claim(s, i, arg); G.s.ev.length = 0; swap(() => { showRun(); announce(...say); }); }; if (r.kind === 'relic' && i >= 0 && E.relicSlots(s) >= E.MAX_RELICS && r.options[i].fin !== 'unburied') relicSlotPrompt(go); else go(0); };
  let head, opts, pact = null; if (!instant) sfx('offer');
  if (r.kind === 'wager') {
    const say = h('span'), a = D.LINES.orphne; if (G.orphAt !== s.seed + ':' + s.depth) { G.orphAt = s.seed + ':' + s.depth; const n = G.meta.talk.orphne || 0; G.orphLine = n ? a[1 + (n - 1) % (a.length - 1)] : a[0]; G.meta.talk.orphne = n + 1; saveMeta(); }
    head = h('div.speaker.enter', { style: '--g:' + ORPHNE }, tondo('orphne'), h('div.say', null, h('span.who', null, 'Orphne', h('small', null, 'keeper of the lamps')), say)); type(say, G.orphLine);
    opts = r.options.map((o, i) => { const W = D.WAGERS[o.id]; return h('button.panel.band.opt.enter', { style: '--g:' + ORPHNE + ';animation-delay:' + (0.15 + i * 0.08) + 's', on: { click: () => take(i) } }, h('div.kind', null, 'Wager'), h('div.nm', null, W.n), h('div.ds', null, o.hand ? W.d.replace('The hand you have played most', D.HANDS[o.hand].n) : W.d)); });
  } else if (r.kind === 'favor') {
    if (!s.patron) { const P = D.PATRONS[r.god]; pact = h('div.pact.enter', null, h('b', null, D.GODS[r.god].n + ' becomes your patron. '), h('span.boon', null, P.boon + ' '), h('span.bane', null, P.bane)); }
    const g = D.GODS[r.god], say = h('span');
    head = h('div.speaker.enter', { style: '--g:' + g.color }, tondo(r.god), h('div.say', null, h('span.who', null, g.n, h('small', null, g.title)), say)); if (firstTime('god_' + r.god)) later(200, () => type(say, r.hail)); else say.textContent = r.hail; // a god is introduced once
    opts = r.options.map((o, i) => { const F = D.FAVORS[o.id]; return h('button.panel.band.opt.enter', { style: '--g:' + g.color + ';animation-delay:' + (0.15 + i * 0.08) + 's', on: { click: () => take(i) } }, h('div.kind', null, F.slot === 'passive' ? 'Passive' : SLOT[F.slot] + ' favor'), h('div.nm', null, F.n), h('div.lvp', null, [1, 2, 3].map((l) => h('i' + (l <= o.lvl ? '.on' : '')))), h('div.ds', null, F.d(o.lvl)), o.lvl > 1 ? h('div.warn', { style: 'color:var(--gold)' }, 'Raises it to level ' + o.lvl) : null, o.replaces ? h('div.warn', null, 'Replaces ' + D.FAVORS[o.replaces].n + (s.favors.find((f) => f.id === o.replaces).lvl > 1 ? ' (its levels are lost)' : '')) : null); });
  } else {
    head = h('h2.enter', null, r.title, h('small', null, { scroll: 'Raise one hand type by a level.', forge: 'One card from your deck takes a glaze.', relic: 'Grave goods work for the rest of the descent. You can carry five.', obols: 'Left on the eyes of someone who no longer needs them.', spring: 'Not Lethe. This one you may drink.', heart: 'Six seeds. Eat them all.' }[r.kind]));
    if (r.kind === 'scroll') opts = r.options.map((o, i) => { const H = D.HANDS[o.hand], l = s.levels[o.hand] || 1; return h('button.panel.band.opt.enter', { style: 'animation-delay:' + i * 0.08 + 's', on: { click: () => take(i) } }, h('div.kind', null, 'Level ' + l + ' → ' + (l + 1)), h('div.nm', null, H.n), h('div.ds', null, 'Might ' + (H.m + (l - 1) * H.lm) + ' → ', h('b', null, String(H.m + l * H.lm)), h('br'), 'Wrath ' + (H.w + (l - 1) * H.lw) + ' → ', h('b', null, String(H.w + l * H.lw)))); });
    else if (r.kind === 'forge') opts = r.options.map((o, i) => { const c = s.deck.find((k) => k.id === o.card); return h('button.panel.band.opt.enter', { style: 'animation-delay:' + i * 0.08 + 's', on: { click: () => take(i) } }, cardEl({ ...c, enh: o.enh }, '.static'), h('div.nm', null, D.ENH[o.enh].n), h('div.ds', null, D.ENH[o.enh].d)); });
    else if (r.kind === 'relic') opts = r.options.map((o, i) => relicOpt(o.id, i, () => take(i), undefined, o.fin));
    else opts = [h('button.panel.band.opt.enter', { style: '--g:' + doorFace(r).g, on: { click: () => take(0) } }, h('div.glyph', null, icon(r.kind)), h('div.nm.num', null, r.kind === 'obols' ? '+' + r.amount + ' obols' : r.kind === 'spring' ? '+' + r.amount + ' Life' : '+10 maximum Life'), h('div.ds'), h('span.btn', null, 'Take'))];
  }
  put(topBar(), ...sidePanels(), h('div.center', null, head, pact, h('div.offer', null, opts),
    r.options.length ? h('div.row', null, r.kind === 'favor' && s.rerolls > 0 ? h('button.btn.ghost', { on: { click: () => { E.rerollReward(s); sfx('reroll'); showRun(true); } } }, 'Ask again (' + s.rerolls + ')') : null, h('button.btn.ghost', { on: { click: () => take(-1) } }, 'Pass for 8 obols')) : null));
}
const pic = (key) => (ART.has(key) ? h('img.ico', { src: artUrl(key), alt: '', draggable: 'false' }) : h('i.ico'));
// The four side panels redrawn in place (a good was moved): nothing else on the screen is touched.
function refreshPanels() { const old = G.panels || []; const nw = sidePanels(G.sellable); old.forEach((o, i) => { if (o && o.isConnected && nw[i]) o.replaceWith(nw[i]); }); G.roSig = ''; G.shownType = null; G.wake = performance.now(); }
const rar = (k) => D.RARITY[D.RELICS[k].rare] || D.RARITY.common;
// A grave good's full text: rarity, effect, and its running count when it keeps one.
const finLine = (fin) => (fin && D.FINISHES[fin] ? '<br><span style="color:' + D.FINISHES[fin].color + '">' + D.FINISHES[fin].n + '.</span> ' + D.FINISHES[fin].d : '');
const goodTip = (k, fin = G.s ? E.finOf(G.s, k) : null) => { const R = D.RELICS[k], now = R.now && G.s ? R.now(G.s) : ''; return '<b>' + R.n + '</b><span style="color:' + rar(k).color + '">' + rar(k).n + '</span><br>' + R.d + finLine(fin) + (now ? '<br><i>Now: ' + now + '</i>' : ''); };
function relicOpt(id, i, click, cost, fin) {
  const R = D.RELICS[id], s = G.s;
  const T = D.RARITY[R.rare] || D.RARITY.common, F = fin ? D.FINISHES[fin] : null;
  return h('button.panel.band.opt.enter.r_' + (R.rare || 'common') + (F ? '.fin.fin_' + fin : ''), { style: '--g:' + T.color + (F ? ';--f:' + F.color : '') + ';animation-delay:' + i * 0.07 + 's', disabled: cost != null && (s.obols < cost || s.relics.includes(id)), on: { click } }, h('div.kind', { style: 'color:' + T.color }, cost != null && s.relics.includes(id) ? 'Already yours' : T.n + ' grave good'), F ? h('div.finb', null, F.n) : null, ART.has('g_' + id) ? h('div.glyph.art', null, h('img', { src: artUrl('g_' + id), alt: '', draggable: 'false' })) : h('div.glyph.disp', null, id[0].toUpperCase() + id.slice(1, 3)), h('div.nm', null, R.n), h('div.ds', null, R.d, F ? h('span.find', null, F.d) : null), cost != null ? h('div.cost' + (s.obols < cost ? '.no' : ''), null, h('span.obol'), String(cost)) : null);
}

// ---------------------------------------------------------------- shop
const cardName = (k) => [k.enh && D.ENH[k.enh].n, D.rankName(k.r) + D.SUIT_GLYPH[k.s], k.mark && '· ' + D.MARKS[k.mark].n].filter(Boolean).join(' ');
const cardText = (k) => [k.enh && D.ENH[k.enh].d + '.', k.mark && D.MARKS[k.mark].n + ' mark: ' + D.MARKS[k.mark].d + '.'].filter(Boolean).join(' ');
// An urn bought from Plutus stands open until one of its three things is kept, or it is left.
function showUrn() {
  const s = G.s, p = s.shop.pick, U = D.URNS[p.kind];
  const done = (i, arg, say) => { if (E.pickUrn(s, i, arg)) { sfx(i < 0 ? 'pass' : p.kind === 'scrolls' ? 'level' : p.kind === 'goods' ? 'relic' : p.kind === 'marks' ? 'glaze' : 'buy'); saveRun(); showRun(true); if (say) announce(...say); } else sfx('error'); };
  const opts = p.options.map((o, i) => {
    const tile = (kind, art, name, text, click, color) => h('button.panel.band.opt.enter', { style: (color ? '--g:' + color + ';' : '') + 'animation-delay:' + i * 0.08 + 's', on: { click } }, h('div.kind', color ? { style: 'color:' + color } : null, kind), art, h('div.nm', null, name), h('div.ds', null, text));
    if (p.kind === 'cards') return tile('Card', cardEl(o.card, '.static'), cardName(o.card), cardText(o.card), () => done(i, 0, [cardName(o.card), 'Added to your deck']));
    if (p.kind === 'scrolls') { const H = D.HANDS[o.hand], l = s.levels[o.hand] || 1; return tile('Level ' + l + ' → ' + (l + 1), h('div.glyph', null, icon('scroll')), H.n, 'Might ' + (H.m + (l - 1) * H.lm) + ' → ' + (H.m + l * H.lm) + ', Wrath ' + (H.w + (l - 1) * H.lw) + ' → ' + (H.w + l * H.lw), () => done(i, 0, [H.n, 'Mastered to level ' + (l + 1)])); }
    if (p.kind === 'goods') return relicOpt(o.id, i, () => { const go = (slot) => done(i, slot, [D.RELICS[o.id].n, 'Grave good taken']); if (E.relicSlots(s) >= E.MAX_RELICS && o.fin !== 'unburied') relicSlotPrompt(go); else go(0); }, undefined, o.fin);
    const M = D.MARKS[o.mark]; return tile('Mark', h('span.mark.big.' + o.mark, null, M.n[0]), M.n, M.d + '.', () => { const ask = (title) => openDeck((id) => { const k = s.deck.find((c) => c.id === id), nm = D.rankName(k.r) + D.SUIT_GLYPH[k.s];
      if (k.mark && k.mark !== o.mark && G.restamp !== id) { G.restamp = id; sfx('warn'); return ask('Your ' + nm + ' bears the ' + D.MARKS[k.mark].n + ' mark. Pick it again to replace it, or pick another card.'); } // a mark is never overwritten unasked
      G.restamp = null; done(i, id, [M.n + ' mark', 'Stamped on your ' + nm]); }, title); G.restamp = null; ask('Stamp the ' + M.n + ' on which card?'); });
  });
  put(topBar(), ...sidePanels(true), h('div.center', null, h('h2.enter', null, U.n, h('small', null, U.d)), h('div.offer', null, opts), h('div.row', null, h('button.btn.ghost', { on: { click: () => done(-1) } }, 'Leave the urn'))));
}
function showShop(instant) {
  const s = G.s; audio.music('shop'); setBg(placeBg(s), '#e0ad45', 'firefly', D.ZONES[s.zone].key);
  if (s.shop.pick) return showUrn();
  const say = h('span'), i0 = G.meta.talk.plutus || 0;
  const buy = (i, arg) => { const it = s.shop.items[i], go = (a) => { if (E.buy(s, i, a)) { sfx(it.t === 'nectar' ? 'heal' : it.t === 'scroll' ? 'level' : it.t === 'draught' ? 'forget' : it.t === 'urn' ? 'offer' : it.t === 'libation' ? 'heal' : 'buy'); saveRun(); showRun(true); if (it.t === 'libation') announce(D.LIBATIONS[it.id].n, D.LIBATIONS[it.id].d); if (it.t === 'scroll' && D.HANDS[it.hand]) announce(D.HANDS[it.hand].n, 'Mastered to level ' + s.levels[it.hand]); } else sfx('error'); }; if (it.t === 'relic' && E.relicSlots(s) >= E.MAX_RELICS && it.fin !== 'unburied') relicSlotPrompt(go); else if (it.t === 'draught') openDeck((id) => go(id)); else go(arg); };
  const item = (it, i) => {
    if (it.sold) return h('div.opt.sold');
    if (it.t === 'relic') return relicOpt(it.id, i, () => buy(i), it.cost, it.fin);
    const meta = { scroll: ['Mastery', D.HANDS[it.hand] && D.HANDS[it.hand].n, it.hand && 'Raise ' + D.HANDS[it.hand].n + ' to level ' + ((s.levels[it.hand] || 1) + 1) + '.'], offering: ['Offering', it.card && cardName(it.card), it.card && 'Add this card to your deck. ' + cardText(it.card)], nectar: ['Nectar', 'A cup of nectar', 'Heal 25 Life.'], urn: it.t === 'urn' ? ['Urn', D.URNS[it.kind].n, D.URNS[it.kind].d] : 0, libation: it.t === 'libation' ? ['Libation', D.LIBATIONS[it.id].n, D.LIBATIONS[it.id].d] : 0, draught: ['Lethe', 'Draught of Lethe', s.deck.length > E.MIN_DECK ? 'Forget one card: remove it from your deck.' : 'Your deck is too thin to forget more (' + E.MIN_DECK + ' cards).'] }[it.t];
    return h('button.panel.band.opt.enter.t_' + it.t, { style: 'animation-delay:' + i * 0.05 + 's', disabled: s.obols < it.cost || (it.t === 'nectar' && s.hp >= s.maxHp) || (it.t === 'draught' && s.deck.length <= E.MIN_DECK), on: { click: () => buy(i) } }, h('div.kind', null, meta[0]), it.t === 'offering' ? cardEl(it.card, '.static.small') : h('div.glyph', null, icon(it.t)), h('div.nm' + (it.t === 'offering' ? '.num' : ''), null, meta[1]), h('div.ds', null, meta[2]), h('div.cost' + (s.obols < it.cost ? '.no' : ''), null, h('span.obol'), String(it.cost)));
  };
  put(topBar(), ...sidePanels(true), h('div.center', null,
    h('div.speaker.shopk' + (instant ? '' : '.enter'), { style: '--g:#e0ad45' }, tondo('plutus'), h('div.say', null, h('span.who', null, 'Plutus', h('small', null, 'keeper of buried wealth')), say)),
    h('div.shopgrid', null, s.shop.items.slice(0, 3).map(item)), h('div.shopgrid.sm', null, s.shop.items.slice(3, 7).map((it, i) => item(it, i + 3))), h('div.shopgrid.sm', null, s.shop.items.slice(7).map((it, i) => item(it, i + 7))),
    h('div.row', null, h('button.btn.ghost', { disabled: s.obols < s.shop.reroll, on: { click: () => { if (E.rerollShop(s)) { sfx('reroll'); saveRun(); showRun(true); } } } }, 'New wares · ', h('span.obol'), String(s.shop.reroll)), h('button.btn', { on: { click: () => { sfx('door'); E.leaveShop(s); swap(showRun); } } }, 'Go on to the Warden', h('span.key', null, 'Enter')))));
  const line = D.LINES.plutus[i0 % D.LINES.plutus.length];
  if (instant) say.textContent = line; else { type(say, line); G.meta.talk.plutus = i0 + 1; saveMeta(); }
}

// ---------------------------------------------------------------- the fight
const HAND_Y = 492, sorted = () => { const all = G.s.c.hand, a = all.filter((k) => !k.down); if (G.sort === 'rank') a.sort((x, y) => y.r - x.r || x.s.localeCompare(y.s)); else a.sort((x, y) => x.s.localeCompare(y.s) || y.r - x.r); return [...a, ...all.filter((k) => k.down)]; }; // unseen cards sit at the end, in the order they came
const foeX = (i, n) => 640 + (i - (n - 1) / 2) * Math.min(250, 780 / n), foeY = (f) => (f.boss ? 162 : 150);
const COACH = ['Choose up to five cards that make a <b>poker hand</b>, then <b>Strike</b>. Might × Wrath is the blow. Only the cards that form the hand count.', 'Fights go in <b>turns</b>; the order is listed on the right. A hand takes a few beats (fewer cards, fewer beats). Meanwhile the ring around each foe fills, and when it closes, it strikes. <b>Dash</b> instead of striking to let the next strike miss you: once each fight, so keep it for the blow that matters.', '<b>Discard</b> to draw fresh cards. Discarding takes no time, and nothing moves until you strike: look as long as you like.'];
function buildCombat() {
  const s = G.s, c = s.c, boss = c.foes[0].boss;
  audio.music(boss ? 'boss' : 'combat', { zone: s.zone });
  G.cards = new Map(); G.foeEls = []; G.sel = []; G.target = 0; G.targets = [0]; G.aimAll = true; G.wake = performance.now(); G.pend = 0; G.tallyUntil = 0; G.dirty = 2; G.fresh = performance.now(); s.ev.length = 0;
  G.foesBox = h('div.foes'); G.handBox = h('div.hand');
  G.ro = { box: h('div.readout'), ht: h('div.ht'), m: h('span.m', { tip: '<b>Might</b>The hand\'s base plus the rank of every scoring card.' }), w: h('span.w', { tip: '<b>Wrath</b>The hand\'s multiplier, with everything your favors and grave goods add or multiply.' }), eq: h('span.eq'), notes: h('div.notes') };
  G.ro.box.append(G.ro.ht, h('div.calc', null, G.ro.m, '×', G.ro.w, G.ro.eq), G.ro.notes);
  const act = (cls, label, key, fn, tip) => { const cool = h('span.cool'), b = h('button.btn.act.' + cls, { tip, on: { click: fn } }, h('span.lb', null, label), h('span.key', null, key), cool); b.cool = cool; b.lb = b.firstChild; return b; };
  G.bt = { play: act('play', 'Strike', 'Enter', doPlay, 'Play the chosen cards as a hand against your target.'), disc: act('disc', 'Discard', 'D', doDiscard, 'Throw the chosen cards away and draw new ones.'), dash: act('dash', 'Dash', 'Space', doDash, '<b>Dash</b>Step aside instead of striking: time runs on to the next strike, and it misses you. It takes your turn. Once each fight, unless something gives you more.') };
  const cf = E.callFavor(s); if (cf) G.bt.call = act('call', 'Invoke', 'F', doCall, favTip(cf) + '<br><i>The gauge fills with every hand you play, faster the more cards score.</i>'); else delete G.bt.call;
  const rule = boss ? h('div.rule-chip', null, D.FOES[c.foes[0].k].tip) : null; G.ruleEl = rule;
  put(topBar(), G.foesBox, rule, G.ro.box, G.handBox, ...sidePanels(),
    h('div.acts', null, Object.values(G.bt), G.bt.all = h('button.btn.ghost.allf', { style: 'height:46px', hidden: true, tip: '<b>Aim at every foe</b>The blow is shared equally between the foes you aim at. Every turn starts aimed at all of them. Click a foe to drop it, click again to add it back; right-click aims at it alone.', on: { click: aimAll } }, 'All foes', h('span.key', null, 'A')), h('button.btn.ghost', { style: 'height:46px', on: { click: toggleSort } }, 'Sort', h('span.key', null, 'S'))));
  if (boss) G.bossK = c.foes[0].k;
  if (boss && c.t < 1) { const k = c.foes[0].k, F = D.FOES[k], W = D.LINES.wardens[k]; // the full entrance once ever; afterwards only a line across the table
    if (firstTime('warden_' + k)) { later(250, () => { banner(F.n, F.title, 'red'); sfx('boss'); shake(10); }); if (W) later(1900, () => quote(W.first)); }
    else if (W) { const n = G.meta.talk['w_' + k] || 0; G.meta.talk['w_' + k] = n + 1; saveMeta(); later(350, () => quote(W.again[n % W.again.length])); } }
  if (!G.meta.seen.coach) { G.coach = 0; showCoach(); }
  syncCombat(0);
}
document.addEventListener('mouseover', (e) => { const o = e.target.closest && e.target.closest('.opt'); if (o && o !== G.hov && !o.disabled) sfx('hover'); G.hov = o; });
// Aiming: every new turn starts aimed at all foes; a click on a foe drops it or adds it back (one always stays), a right click takes it alone.
// The blow is shared equally between the foes chosen.
const liveFoes = () => G.s.c.foes.map((f, i) => (f.hp > 0 ? i : -1)).filter((i) => i >= 0);
function aim(i, only) { const f = G.s.c.foes[i]; if (!f || f.hp <= 0) return; const t = G.targets;
  if (only) G.targets = [i]; else if (t.includes(i)) { if (t.length < 2) { sfx('error'); return; } G.targets = t.filter((k) => k !== i); } else G.targets = [...t, i].sort((a, b) => a - b);
  G.target = G.targets[0]; G.aimAll = false; G.dirty = 2; sfx(G.targets.includes(i) ? 'select' : 'deselect'); } // an aim chosen while the dead move is kept for your turn
// What each chosen foe will take from a split hand: one figure when they all take the same, else one per foe in order.
function splitText(s, cards) { const n = G.targets.length, each = G.targets.map((i) => Math.round(E.score(s, cards, s.c.foes[i]).total / n)); return each.every((v) => v === each[0]) ? fmt(each[0]) + ' each' : each.map(fmt).join(' / '); }
function aimAll() { const live = liveFoes(); if (live.length < 2) return; G.targets = G.targets.length === live.length ? [G.targets[0]] : live; G.target = G.targets[0]; G.dirty = 2; sfx('combo'); }
function quote(text) { document.querySelector('.quote')?.remove(); const el = h('div.quote', null, '“' + text + '”'); screen.append(el); setTimeout(() => el.remove(), 4200); }
function showCoach() {
  document.querySelector('.coach')?.remove();
  if (G.coach == null) return;
  if (G.coach >= COACH.length) { G.coach = null; G.meta.seen.coach = true; saveMeta(); return; }
  screen.append(h('div.panel.band.coach', null, h('div', { html: COACH[G.coach] }), h('button.btn', { on: { click: () => { sfx('click'); G.coach++; showCoach(); } } }, G.coach < COACH.length - 1 ? 'Next' : 'Deal me in')));
}
function makeFoeEl(f, i) {
  const F = D.FOES[f.k], C = 2 * Math.PI * 47, ring = h('span', { html: '<svg class="ring" viewBox="0 0 100 100"><circle class="rt" cx="50" cy="50" r="47"/><circle class="rv" cx="50" cy="50" r="47" stroke-dasharray="' + C + '"/></svg>' }).firstChild;
  const o = { hp: f.hp, bar: h('i'), tx: h('span'), sts: h('div.sts'), cd: h('small'), rv: ring.querySelector('.rv'), C, sig: '' };
  o.el = h('div.foe' + (f.boss ? '.boss' : ''), { on: { click: () => aim(i), contextmenu: (ev) => { ev.preventDefault(); aim(i, true); } } },
    h('div.ringbox', null, ring, tondo(f.k === 'danaid' ? 'danaids' : f.k, 'black')), h('div.nm', null, F.n, o.cd), h('div.hp', null, o.bar, o.tx), o.sts);
  o.el.style.left = foeX(i, G.s.c.foes.length) + 'px'; G.foesBox.append(o.el);
  return o;
}
// The order of turns, top first. Rows marked safe are strikes the Dash covers.
function syncTimeline(s) {
  const c = s.c, at = performance.now(); if (!G.tl || !screen.contains(G.tl)) { screen.append(G.tl = h('div.timeline')); G.tlSig = ''; G.tlAt = 0; }
  if (at - G.tlAt < 90 && !G.dirty) return; G.tlAt = at; // the order of turns is worked out a dozen times a second, not every frame
  const cover = c.dashT, list = E.timeline(s, 7, G.sel.length || 5), first = c.dashes > 0 && c.swing <= 0 ? list.find((x) => x.who !== 'you') : null, could = first ? first.t + E.mods(s).dashWin : -1;
  const sig = JSON.stringify([list, cover > 0 ? cover.toFixed(1) : 0, could]); if (sig === G.tlSig) return; G.tlSig = sig;
  G.tl.replaceChildren(h('div.tlh', null, c.swing > 0 ? 'The dead move' : 'Your turn'), ...list.map((x, i) => {
    const you = x.who === 'you', F = you ? null : D.FOES[c.foes[x.who].k], safe = !you && x.t <= cover, may = !you && !safe && first && x.t >= first.t && x.t <= could;
    return h('div.tlr' + (you ? '.you' : '') + (i ? '' : '.next') + (safe ? '.safe' : ''), null, h('b', null, you ? 'You' : F.n + (F.hits ? ' ×' + F.hits : '')), h('small', null, safe ? 'dodged' : may ? 'Dash dodges it' : x.t < 0.05 ? 'now' : '+' + x.t.toFixed(1))); }));
}
// Per-frame writes go through these: an unchanged text or style is never written again (a rewritten text node costs a layout).
const setT = (el, t) => { if (el.__t !== t) el.textContent = el.__t = t; };
const setS = (el, p, v) => { if (el['__' + p] !== v) el.style[p] = el['__' + p] = v; };
function syncCombat(dt) {
  const s = G.s, c = s.c, n = c.foes.length, now = performance.now();
  syncTimeline(s);
  if (G.handRows && G.shownType !== G.curType) { G.shownType = G.curType; for (const k in G.handRows) G.handRows[k].classList.toggle('cur', k === G.curType); }
  if (G.aimAll && c.swing <= 0) { G.aimAll = false; G.targets = liveFoes(); } // your turn again: aimed at everyone until you choose
  G.targets = G.targets.filter((i) => c.foes[i] && c.foes[i].hp > 0); if (!G.targets.length) { const k = c.foes.findIndex((f) => f.hp > 0); if (k >= 0) G.targets = [k]; } if (G.targets.length) G.target = G.targets[0];
  if (G.bt.all) { const n = c.foes.filter((f) => f.hp > 0).length; G.bt.all.hidden = n < 2; G.bt.all.classList.toggle('on', n > 1 && G.targets.length === n); }
  c.foes.forEach((f, i) => {
    const o = G.foeEls[i] || (G.foeEls[i] = makeFoeEl(f, i)); { const x = foeX(i, n); if (o.x !== x) o.el.style.left = (o.x = x) + 'px'; }
    if (o.dead) return;
    const hits = D.FOES[f.k].hits ? '×' + D.FOES[f.k].hits : '';
    if (o.wm !== f.windMax) { o.wm = f.windMax; const F = D.FOES[f.k]; o.el.dataset.tip = '<b>' + F.n + '</b>Strikes for ' + blow(f) + (hits && ' ' + hits) + ' every ' + o.wm.toFixed(1) + ' beats.' + (F.tip ? '<br><i>' + F.tip + '</i>' : ''); }
    setT(o.cd, '⚔ ' + blow(f) + hits + ' · ' + (f.st.stun > 0 ? 'stunned' : 'in ' + Math.max(0, f.windMax - f.wind).toFixed(1)));
    if (o.crowd !== (n > 1)) o.el.classList.toggle('crowd', o.crowd = n > 1);
    if (!G.pend) o.hp += (f.hp - o.hp) * Math.min(1, dt * 12 + (dt ? 0 : 1));
    setS(o.bar, 'transform', 'scaleX(' + Math.max(0, Math.min(1, o.hp / f.max)).toFixed(3) + ')'); setT(o.tx, fmt(Math.max(0, Math.ceil(o.hp))));
    setS(o.rv, 'strokeDashoffset', (o.C * (1 - Math.min(1, f.wind / f.windMax))).toFixed(1));
    const danger = f.hp > 0 && f.windMax - f.wind < 0.75 && !(f.st.stun > 0);
    if (danger && !o.danger) sfx('warn', { pitch: i * 2 }); if (o.danger !== danger) o.el.classList.toggle('danger', danger); o.danger = danger;
    { const tg = G.targets.includes(i) && f.hp > 0; if (o.tg !== tg) o.el.classList.toggle('target', o.tg = tg); }
    const st = ['bleed', 'charm', 'stupor', 'stun', 'vuln'].filter((k) => f.st[k] > 0).concat(f.st.miss > 0 ? ['miss'] : []), sig = st.join();
    if (sig !== o.sig) { o.sig = sig; o.sts.replaceChildren(...st.map((k) => h('span.st.' + k, null, { bleed: 'bleeding', charm: 'charmed', stupor: 'stupor', stun: 'stunned', vuln: 'exposed', miss: 'blinded' }[k]))); o.el.classList.toggle('stun', f.st.stun > 0); o.el.classList.toggle('stupor', f.st.stupor > 0); }
  });
  // hand
  const ids = new Set(c.hand.map((k) => k.id));
  for (const [id, el] of G.cards) if (!ids.has(id)) { el.remove(); G.cards.delete(id); G.dirty = 1; }
  G.sel = G.sel.filter((id) => ids.has(id) && !(c.hand.find((k) => k.id === id).lock > 0));
  let born = 0;
  for (const k of c.hand) if (!G.cards.has(k.id)) { const el = cardEl(k); el.style.cssText = 'left:1090px;top:560px;transform:rotate(24deg) scale(.6);opacity:0'; el.addEventListener('click', () => toggleCard(k.id)); el.dataset.sig = ''; G.handBox.append(el); G.cards.set(k.id, el); G.dirty = 2; if (now - G.fresh > 400) later(born++ * 45, () => sfx('deal', { pitch: born })); }
  const sig = c.hand.map((k) => k.id + (k.down ? 'd' : '') + (k.lock > 0 ? 'l' : '')).join() + G.sel.join() + G.sort + c.scorch;
  if (sig !== G.handSig) { G.handSig = sig; G.dirty = Math.max(G.dirty, 1); }
  if (G.dirty) {
    if (G.dirty === 2) G.dirty = 1; else {
      G.dirty = 0; const a = sorted(), m = (a.length - 1) / 2, sp = Math.min(104, 740 / Math.max(1, a.length - 1));
      a.forEach((k, i) => { const el = G.cards.get(k.id), sel = G.sel.includes(k.id); el.style.cssText = 'left:' + (640 + (i - m) * sp - 48) + 'px;top:' + (HAND_Y + Math.abs(i - m) ** 2 * 1.7 - (sel ? 40 : 0)) + 'px;transform:rotate(' + (i - m) * 2.1 + 'deg);z-index:' + (10 + i); el.classList.toggle('sel', sel); if (k.lock > 0 && !el.classList.contains('locked')) sfx('lock'); el.classList.toggle('locked', k.lock > 0); el.classList.toggle('down', !!k.down); el.classList.toggle('scorched', !!c.scorch && k.s === c.scorch && k.enh !== 'wine'); });
    }
  }
  // readout
  const ro = G.ro, cards = G.sel.map((id) => c.hand.find((k) => k.id === id));
  const roSig = G.sel.join() + '|' + G.targets.join() + '|' + s.phase + '|' + (c.swing > 0) + '|' + G.handSig;
  if (now > G.tallyUntil && (roSig !== G.roSig || now - (G.roAt || 0) > 250)) { G.roSig = roSig; G.roAt = now;
    if (cards.length && s.phase === 'combat') {
      const hidden = cards.some((k) => k.down), x = E.score(s, cards, c.foes[G.target]);
      ro.box.classList.add('on'); ro.ht.replaceChildren(hidden ? 'Unseen cards' : D.HANDS[x.type].n, hidden ? '' : h('small', null, 'level ' + (s.levels[x.type] || 1) + (x.judged ? ' · judged: half' : '')));
      G.curType = hidden ? null : x.type; setT(ro.m, hidden ? '?' : fmt(x.might)); setT(ro.w, hidden ? '?' : wr(x.wrath * x.xw)); setT(ro.eq, hidden ? '= ?' : '= ' + fmt(x.total)); ro.notes.textContent = (G.targets.length > 1 && !hidden ? 'Split between ' + G.targets.length + ' foes: ' + splitText(s, cards) + '  ·  ' : '') + 'Takes ' + E.handCost(G.s, G.sel.length).toFixed(1) + ' beats' + (hidden || !x.notes.length ? '' : '  ·  ' + noteText(x.notes));
    } else { G.curType = null; ro.box.classList.remove('on'); ro.ht.textContent = ''; ro.notes.textContent = ''; }
  }
  // buttons
  const m = E.mods(s), bt = G.bt, live = s.phase === 'combat';
  bt.play.disabled = !live || !cards.length || c.swing > 0; setS(bt.play.cool, 'transform', 'scaleX(' + Math.min(1, c.swing / m.swing).toFixed(3) + ')');
  bt.disc.disabled = !live || !cards.length || c.discards <= 0; setT(bt.disc.lb, 'Discard ' + c.discards);
  { const left = c.dashes == null ? m.dashes : c.dashes; bt.dash.disabled = !live || left <= 0 || c.swing > 0; setS(bt.dash.cool, 'transform', 'scaleX(0)'); if (bt.dash.lb) setT(bt.dash.lb, left > 0 ? 'Dash ' + left : 'Dash spent'); bt.dash.classList.toggle('ready', left > 0); }
  { const k = s.c, now = { k, rdy: s.gauge >= 100 && !!bt.call, dr: false, ae: k.aegis }, was = G.snd; // sounds for things that just became true
    if (was && was.k === k) { if (now.rdy && !was.rdy) sfx('ready'); if (now.dr && !was.dr) sfx('dashready'); if (now.ae > was.ae) sfx('aegis'); } G.snd = now; }
  if (bt.call) { bt.call.disabled = !live || s.gauge < 100; setS(bt.call.cool, 'transform', 'scaleX(' + (1 - s.gauge / 100).toFixed(3) + ')'); bt.call.classList.toggle('full', s.gauge >= 100); }
  setT(G.drawEl.firstChild, String(c.draw.length)); setT(G.discEl.firstChild, String(c.disc.length)); setT(G.momEl, fmt(s.power));
  if (G.ruleEl && c.scorch && G.ruleSig === (G.ruleSig = c.scorch + Math.ceil(c.wheelT))) { /* unchanged */ }
  else if (G.ruleEl && c.scorch) G.ruleEl.innerHTML = 'The wheel scorches <b class="' + c.scorch + '" style="color:' + { S: '#ddd', H: '#f0627a', D: '#f29a55', C: '#6fc7b5' }[c.scorch] + '">' + D.SUIT_GLYPH[c.scorch] + '</b> for ' + Math.ceil(c.wheelT) + ' beats: those cards add no Might.';
  else if (G.ruleEl && c.judge && c.lastType && G.ruleEl.dataset.k !== c.lastType) { G.ruleEl.dataset.k = c.lastType; G.ruleEl.innerHTML = D.FOES.minos.tip + '<br><b>Last hand: ' + D.HANDS[c.lastType].n + '</b>'; }
  syncTop();
}
const noteText = (notes) => notes.map((n) => n.n + ' ' + [n.m ? (n.m > 0 ? '+' : '') + n.m + ' Might' : '', n.w ? (n.w > 0 ? '+' : '') + n.w + ' Wrath' : '', n.x !== 1 ? '×' + Math.round(n.x * 100) / 100 : ''].filter(Boolean).join(' ')).join('  ·  ');
const wr = (w) => (w >= 1000 ? fmt(w) : (Math.round(w * 10) / 10).toString());
function toggleCard(id) {
  const c = G.s.c, k = c.hand.find((x) => x.id === id); if (!k || G.s.phase !== 'combat') return;
  if (k.lock > 0) return sfx('error');
  if (G.sel.includes(id)) { G.sel = G.sel.filter((x) => x !== id); sfx('deselect'); } else if (G.sel.length < 5) { G.sel.push(id); sfx('select', { pitch: G.sel.length * 2 }); } else sfx('error');
}
function toggleSort() { G.sort = G.sort === 'rank' ? 'suit' : 'rank'; sfx('click'); }
const halted = () => G.paused || G.coach != null || !$('#overlay').hidden, flowing = () => !!(G.s && G.s.c && (G.s.c.swing > 0 || G.pend > 0));
function doPlay() { if (halted() || flowing() || !G.sel.length) return; if (E.play(G.s, G.sel, G.targets)) { G.aimAll = true; G.sel = []; drain(); } else sfx('error'); }
function doDiscard() { if (halted() || flowing() || !G.sel.length) return; if (E.discard(G.s, G.sel)) { G.sel = []; drain(); } else sfx('error'); }
function doDash() { if (halted() || flowing()) return; if (E.dash(G.s)) drain(); else sfx('error'); }
function doCall() { if (halted() || flowing()) return; if (E.call(G.s, G.target)) drain(); else sfx('error'); }

function ghost(id) { const el = G.cards.get(id); if (!el) return null; G.cards.delete(id); el.classList.add('ghost'); el.classList.remove('sel', 'down'); return el; }
function playAnim(e) {
  const els = e.ids.map(ghost).filter(Boolean), n = els.length, sc = new Set(e.scoring), step = G.set.calm ? 40 : 72, o = G.foeEls[e.i], f = G.s.c.foes[e.i];
  sfx('play'); if (e.judged) later(220, () => sfx('judged'));
  els.forEach((el, i) => { el.style.cssText = 'left:' + (640 + (i - (n - 1) / 2) * 92 - 48) + 'px;top:' + (HAND_Y - 86) + 'px;transform:scale(.86);z-index:' + (30 + i); if (!sc.has(e.ids[i])) el.classList.add('dim'); });
  const ro = G.ro, k = e.scoring.length, T = 130 + k * step; G.tallyUntil = performance.now() + T + 650;
  ro.box.classList.add('on'); ro.ht.replaceChildren(D.HANDS[e.type].n, h('small', null, 'level ' + (G.s.levels[e.type] || 1) + (e.judged ? ' · judged: half' : ''))); ro.m.textContent = '0'; ro.w.textContent = '0'; ro.eq.textContent = ''; ro.notes.textContent = noteText(e.notes || []);
  let j = 0;
  e.ids.forEach((id, i) => { if (!sc.has(id)) return; const my = ++j; later(110 + my * step, () => { els[i] && els[i].classList.add('pop'); sfx('tick', { pitch: my * 2 }); ro.m.textContent = fmt(e.might * my / k); ro.w.textContent = wr(e.wrath * e.xw * my / k); for (const x of [ro.m, ro.w]) { replay(x, 'bump'); } }); });
  later(T + 60, () => { const tier = ['straight', 'flush', 'full', 'four', 'sflush', 'five'].indexOf(e.type); if (tier >= 0 && !e.judged) sfx('combo', { pitch: tier * 2 }); ro.eq.textContent = '= ' + fmt(e.total); replay(ro.eq, 'bump');
    els.forEach((el, i) => { el.style.cssText = 'left:' + (foeX(e.i, G.s.c.foes.length) - 48) + 'px;top:' + (foeY(f) - 20) + 'px;transform:scale(.25) rotate(' + (i * 40 - 80) + 'deg);opacity:0;z-index:30'; }); later(260, () => els.forEach((el) => el.remove())); });
  if (G.goodEls) G.s.relics.forEach((r, i) => { if (D.RELICS[r].score) later(140 + i * 50, () => { const g = G.goodEls[i]; if (g) { replay(g, 'proc'); } }); });
  return T + 190;
}
const DELAYED = new Set(['hit', 'kill', 'status', 'push', 'clear', 'heal', 'phase']);
function drain() { G.wake = performance.now();
  const s = G.s; if (!s || !s.ev.length) return;
  let delay = 0, gap = 0, chain = 1, again = false;
  for (const e of s.ev.splice(0)) {
    if (e.t === 'play') { delay = playAnim(e); continue; }
    if (e.t === 'again') { gap += 420; chain++; again = true; continue; } // a foe striking several times in a row: one blow after another
    if (['hurt', 'dodge', 'block', 'miss'].includes(e.t)) { if (!again) chain = 1; e.nth = chain; again = false; } // the blows of one chain are numbered: 2nd, 3rd
    const d = (delay && DELAYED.has(e.t) ? delay : 0) + gap;
    if (d) { G.pend++; later(d, () => { G.pend--; onEv(e); }); } else onEv(e);
  }
}
function onEv(e) {
  if (['hurt', 'dodge', 'block', 'miss'].includes(e.t)) G.hold = performance.now() + 430; // let each blow be seen before the next turn
  if (e.nth > 1 && e.i != null && G.foeEls[e.i]) { const X = foeX(e.i, G.s.c.foes.length); floater(X, 250, ['', '', 'Second strike', 'Third strike', 'Fourth strike'][e.nth] || 'Again', 'word again'); fx.slash(X - 20, 230, '255,120,90'); sfx('combo', { pitch: e.nth * 2 }); }
  const s = G.s, c = s.c, o = e.i != null ? G.foeEls[e.i] : null, f = e.i != null ? c.foes[e.i] : null, x = f ? foeX(e.i, c.foes.length) : 640, y = f ? foeY(f) : 300;
  if (e.t === 'hit' && o) { fx.slash(x + 30, y + 20, '255,236,190'); fx.burst(x, y, { n: 6, color: '255,200,61', shape: 'dot', size: 5, speed: 240, life: 0.4 });
    o.hp = Math.max(f.hp, o.hp - e.amt);
    if (e.tag === 'bleed') { if (Math.random() < 0.25) floater(x + 60 * (Math.random() - 0.5), y + 30, fmt(e.amt), 'bleed'); return; }
    const share = Math.min(1, e.amt / f.max), cls = (share > 0.4 ? 'huge ' : share > 0.15 ? 'big ' : '') + (e.tag !== 'hand' ? e.tag : '');
    floater(x + 50 * (Math.random() - 0.5), y - 30 * Math.random(), fmt(e.amt), cls.trim());
    replay(o.el, 'hit');
    fx.burst(x, y, { n: 8 + Math.min(40, share * 90), speed: 240 + share * 500, size: 6 + share * 10 }); shake(3 + share * 30); if (e.tag === 'swift') sfx('swift');
    if (e.tag === 'bolt') { fx.bolt(x + 200 * (Math.random() - 0.5), -10, x, y); sfx('bolt'); } else if (e.tag === 'wave') { fx.ring(x, y); sfx('wave'); } else if (e.tag === 'sun') { fx.sun(x, y); sfx('sun'); } else if (e.tag === 'blood') { fx.slash(x, y); sfx('blood'); } else if (e.tag === 'aegis') { fx.ring(x, y, '207,224,214', 90); sfx('block'); } else sfx(share > 0.3 ? 'bighit' : 'hit', { pitch: -share * 6 });
  } else if (e.t === 'kill' && o) { o.dead = true; o.hp = 0; o.bar.style.transform = 'scaleX(0)'; o.tx.textContent = '0'; o.el.classList.add('dead'); o.el.classList.remove('danger', 'target'); fx.burst(x, y, { n: 46, speed: 520, size: 13, life: 1.1 }); fx.burst(x, y, { n: 12, color: '224,173,69', shape: 'dot', size: 4, speed: 300, up: 160 }); sfx('kill'); shake(9); if (e.coin) later(180, () => { floater(x, y + 10, '+' + e.coin, 'coin'); sfx('coin'); }); }
  else if (e.t === 'hurt') { const v = $('#vignette'); v.classList.remove('dodge'); replay(v, 'hurt'); floater(372, 34, '−' + e.dmg, 'hurt'); shake(8 + e.dmg * 0.6); sfx('hurt'); if (f && f.trait === 'house') later(140, () => sfx('theft')); if (o) { replay(o.el, 'struck'); } fx.slash(640, 560, '224,80,60'); }
  else if (e.t === 'dodge' || e.t === 'block') { const v = $('#vignette'); v.classList.remove('hurt'); replay(v, 'dodge'); floater(640, 470, e.t === 'dodge' ? 'Dodged' : 'Blocked', 'word'); sfx(e.t); if (o) { replay(o.el, 'struck'); } if (e.t === 'block') fx.ring(640, 560, '207,224,214', 220); }
  else if (e.t === 'miss') { floater(x, y + 128, 'Blind strike', 'word small'); sfx('dodge', { pitch: -4 }); }
  else if (e.t === 'dash') { replay(G.handBox, 'dashing'); sfx('dash'); const t = getComputedStyle(stage).getPropertyValue('--tint'); fx.burst(640, 600, { n: 26, color: '160,230,240', shape: 'line', size: 18, speed: 700, grav: 0, life: 0.35 }); void t; }
  else if (e.t === 'discard') { sfx('discard'); e.ids.forEach((id, i) => { const el = ghost(id); if (el) { el.style.cssText += ';left:-140px;top:' + (600 + i * 12) + 'px;transform:rotate(-50deg) scale(.7);opacity:0'; later(320, () => el.remove()); } }); }
  else if (e.t === 'shuffle') sfx('shuffle');
  else if (e.t === 'push') { fx.ring(x, y, '63,182,201', 110); sfx('push'); }
  else if (e.t === 'status') { sfx({ charm: 'charm', vuln: 'expose' }[e.k] || 'stun'); floater(x, y + 128, { charm: 'Charmed', stupor: 'Stupor', stun: 'Stunned', vuln: 'Exposed' }[e.k] || e.k, 'word small'); }
  else if (e.t === 'heal') { floater(372, 34, '+' + e.n, 'heal'); sfx('heal'); fx.burst(166, 40, { n: 12, color: '127,201,122', shape: 'dot', size: 4, speed: 120, grav: -200, life: 0.9 }); }
  else if (e.t === 'revive') { banner('One More Hand', 'Not yet.'); sfx('revive'); fx.sun(640, 400, '224,173,69'); }
  else if (e.t === 'phase') { banner({ minos: 'The sentence doubles', ixion: 'The wheel spins faster', hypnos: 'Deeper sleep', hades: 'The House calls its debts' }[e.k] || 'The Warden turns', null, 'red'); sfx('phase'); shake(18); if (D.LINES.wardens[e.k]) later(900, () => quote(D.LINES.wardens[e.k].half)); if (e.k === 'hades') later(500, () => sfx('summon')); }
  else if (e.t === 'wheel') { sfx('wheel'); later(350, () => sfx('scorch')); floater(640, 350, 'The wheel turns', 'word'); }
  else if (e.t === 'call') { const F = D.FAVORS[e.id]; banner(F.n, D.GODS[e.god].n + ' answers'); sfx('call'); shake(14); fx.sun(640, 200, '224,173,69'); }
  else if (e.t === 'interest') { later(500, () => { floater(1090, 70, '+' + e.n + ' usury', 'heal'); sfx('coin'); }); }
  else if (e.t === 'toll') floater(170, 70, '-' + e.n + ' obsidian', 'hurt');
  else if (e.t === 'spindle') later(700, () => floater(170, 70, '+' + e.n + ' max Life', 'heal'));
  else if (e.t === 'spent') later(700, () => floater(1090, 440, D.LIBATIONS[e.id].n + ' runs dry', ''));
  else if (e.t === 'clear') { sfx('clear'); if (s.phase === 'won') { banner('The House folds', '“' + D.LINES.wardens.hades.fall + '”'); later(2300, () => swap(showEnd)); } else { banner(e.boss ? 'Warden fallen' : 'Room cleared', e.boss ? (D.LINES.wardens[G.bossK] ? '“' + D.LINES.wardens[G.bossK].fall + '”' : 'The river lets you pass.') : null); later(e.boss ? 2000 : 1250, () => swap(showRun)); } }
  else if (e.t === 'dead') { saveRun(); sfx('dead'); audio.music('dead'); shake(20); banner('Dealt out', null, 'red'); later(1900, () => swap(showEnd)); }
}

// ---------------------------------------------------------------- the end of a descent
function showEnd() {
  const s = G.s, won = s.phase === 'won', was = G.meta.stakeMax, gain = E.endRun(G.meta, s) || G.lastGain || 0; G.lastGain = gain; if (G.meta.stakeMax > was) G.newStake = true;
  G.meta.lastBy = won ? 'won' : s.stats.killer;
  G.meta.last = 'Last descent: ' + (won ? 'the debt was cleared' : (s.stats.killer ? 'fell to ' + s.stats.killer : 'abandoned') + ' in ' + D.ZONES[s.zone].n + ', after ' + s.depth + ' rooms') + '.'; saveMeta(); store.set('run', null);
  G.view = 'end'; $('#vignette').classList.remove('low'); audio.music(won ? 'won' : 'dead'); if (won) sfx('won');
  setBg(won ? 'bg_title' : 'bg_hub', won ? '#e0ad45' : '#3fb6c9', won ? 'firefly' : 'mist');
  const st = s.stats, mins = Math.floor(st.time / 60) + ':' + String(Math.floor(st.time % 60)).padStart(2, '0');
  put(h('div.center.' + (won ? 'won' : 'dead'), { style: 'inset:0' },
    h('h2.enter', null, won ? 'Debt cleared' : 'Dealt out', won ? null : h('small', null, (st.killer ? 'Struck down by ' + st.killer + ' in ' : 'Lost in ') + D.ZONES[s.zone].n + '. ' + D.LINES.death[G.meta.runs % D.LINES.death.length])),
    won ? h('div.lines', null, D.LINES.hadesWin.map((t) => h('p', null, t))) : null,
    h('div.panel.band.enter', { style: 'padding:28px 34px 18px;animation-delay:.3s' }, h('div.endstats', null,
      h('div', null, h('b', null, String(s.depth) + ' / ' + D.ZONES.length * 5), 'rooms cleared'), h('div', null, h('b', null, String(st.hands)), 'hands played'),
      h('div', null, h('b', null, fmt(st.best)), st.bestType ? 'best blow · ' + D.HANDS[st.bestType].n : 'best blow'), h('div', null, h('b', null, mins), 'in the fight'))),
    h('div.enter', { style: 'font-size:24px;animation-delay:.6s' }, h('span.shard'), h('b', null, '+' + gain), ' ostraka for Lachesis', G.newStake ? ' · a higher stake is open at the ferry' : ''),
    h('button.btn.enter', { style: 'font-size:24px;animation-delay:.9s', on: { click: () => { sfx('click'); G.newStake = false; swap(showHub); } } }, 'Wake on the shore', h('span.key', null, 'Enter'))));
}

// ---------------------------------------------------------------- overlays
function closeOverlay() { $('#overlay').hidden = true; $('#overlay').replaceChildren(); G.paused = false; }
function modal(title, ...kids) { G.paused = true; $('#overlay').hidden = false; $('#overlay').replaceChildren(h('div.panel.band.modal', null, h('h3', null, title), ...kids)); }
function openDeck(pick, title = 'Forget which card?') {
  const s = G.s; if (!s) return; const inPlay = s.c && s.phase === 'combat' ? new Set([...s.c.draw, ...s.c.hand].map((k) => k.id)) : null;
  modal(pick ? title : 'Your deck · ' + s.deck.length + ' cards', pick ? null : (inPlay ? h('p', { style: 'text-align:center;color:var(--dim)' }, 'Faded cards have already been played this room.') : null),
    h('div.deckgrid', null, D.SUITS.map((su) => h('div.line', null, s.deck.filter((k) => k.s === su).sort((a, b) => b.r - a.r).map((k) => { const el = cardEl(k, '.static.small' + (pick ? '.pickable' : '') + (inPlay && !inPlay.has(k.id) ? '.out' : '')); if (pick) el.addEventListener('click', () => { closeOverlay(); pick(k.id); }); return el; })))),
    h('div.row', null, h('button.btn', { on: { click: closeOverlay } }, pick ? 'Never mind' : 'Close')));
}
function handsTable() { const s = G.s || { levels: {} }; return h('table.hands', null, h('tr', null, h('th', null, 'Hand'), h('th', null, 'Level'), h('th', null, 'Might'), h('th', null, 'Wrath')), [...D.HAND_ORDER].reverse().map((k) => { const H = D.HANDS[k], l = s.levels[k] || 1; return h('tr', null, h('td', null, H.n), h('td.n', null, String(l)), h('td.n', null, String(H.m + (l - 1) * H.lm)), h('td.n', null, String(H.w + (l - 1) * H.lw))); })); }
function openPowers() {
  const s = G.s; if (!s) return; sfx('click');
  const row = (color, name, kind, text, art) => h('div.pw', { style: 'border-left-color:' + color }, art ? pic(art) : null, h('b', { style: 'color:' + color }, name), h('small', null, kind), h('div', null, text));
  modal('Your powers', h('div.help', null,
    h('div.pws', null, s.patron ? row(D.GODS[s.patron].color, D.GODS[s.patron].n, 'Your patron for this descent', D.PATRONS[s.patron].boon + ' ' + D.PATRONS[s.patron].bane, s.patron) : null, s.favors.map((f) => { const F = D.FAVORS[f.id]; return row(D.GODS[F.god].color, F.n, D.GODS[F.god].n + ' · ' + SLOT[F.slot] + ' · level ' + f.lvl, F.d(f.lvl), F.god); }),
      s.relics.map((k) => row(rar(k).color, D.RELICS[k].n, rar(k).n + ' grave good' + (D.RELICS[k].now ? ' · now ' + D.RELICS[k].now(s) : ''), D.RELICS[k].d, 'g_' + k)),
      (s.buffs || []).map((b) => row('#7fd4e4', D.LIBATIONS[b.id].n, 'Libation · ' + b.rooms + ' more room' + (b.rooms > 1 ? 's' : ''), D.LIBATIONS[b.id].d)),
      s.favors.length + s.relics.length ? null : h('p', null, 'Nothing yet. Doors marked with a god give favors; condemned rooms and Plutus give grave goods.')),
    h('div', null, handsTable())));
}
function openHelp() {
  sfx('click');
  modal('How to play', h('div.help', null,
    h('div', { html: '<b>The wager.</b> You died owing the House. Cross four rivers, beat each Warden, and the debt is void.<br><br><b>Strike.</b> Choose 1 to 5 cards and play them as a poker hand. Damage is <b>Might × Wrath</b>: the hand gives a base, each scoring card adds its rank as Might, and favors and grave goods add or multiply.<br><br><b>Turns.</b> Nothing moves until you strike. A hand takes beats (five cards about one, a single card about half); during them the ring of each foe fills, and when it closes the foe strikes, some of them two or three times in a row. The order of turns is listed on the right: quick hands, or slowed and stunned foes, give you several turns running. <b>Dash</b> takes your turn: time runs on to the next strike and it misses you (with anything landing just after). You have one Dash each fight unless a favor, a grave good or a rite gives more. Discards take no time, are few, and return each room.<br><br><b>Doors.</b> Each door shows its prize: a god\'s favor, coin, mastery, a glaze for a card, healing. Condemned rooms are harder and pay a grave good as well.<br><br><b>Favors</b> fill four slots (Strike, Discard, Dash, Invoke) or work passively. An <b>Invocation</b> needs its gauge, which fills with every hand. <b>Momentum</b> is the weight of your recent hands; bolts and invocations are a share of it. An <b>Aegis</b> blocks one strike.<br><br><b>Death</b> returns you to the shore with ostraka. Lachesis trades them for a longer thread.' }),
    h('div', null, handsTable(), h('p', { style: 'margin-top:12px', html: '<kbd>1</kbd>–<kbd>0</kbd> choose cards · <kbd>Enter</kbd> strike · <kbd>D</kbd> discard · <kbd>Space</kbd> dash · <kbd>F</kbd> invoke · <kbd>Tab</kbd> next target · <kbd>A</kbd> all foes · click a foe to drop or add it · <kbd>S</kbd> sort · <kbd>P</kbd> powers · <kbd>Esc</kbd> pause' }))),
    h('div.row', null, h('button.btn', { on: { click: closeOverlay } }, 'Close')));
}
function openOptions() {
  sfx('click'); const st = G.set, save = () => { store.set('set', st); applySettings(); };
  const slider = (k, label) => [h('label', { for: 'o_' + k }, label), h('input', { id: 'o_' + k, type: 'range', min: 0, max: 1, step: 0.05, value: st[k], on: { input: (e) => { st[k] = +e.target.value; save(); if (k === 'sfx') sfx('select'); } } })];
  const seg = (k, opts) => { const box = h('div.seg'); const draw = () => box.replaceChildren(...opts.map(([v, n]) => h('button' + (st[k] === v ? '.on' : ''), { on: { click: () => { st[k] = v; save(); sfx('click'); draw(); } } }, n))); draw(); return box; };
  modal('Options', h('div.opts', null, slider('master', 'Volume'), slider('music', 'Music'), slider('sfx', 'Effects'),
    h('span', null, 'Speed of the turns'), seg('pace', [[0.5, 'Slow'], [0.7, 'Measured'], [1, 'Quick']]),
    h('span', null, 'Screen shake'), seg('shake', [[true, 'On'], [false, 'Off']]), h('span', null, 'Motion'), seg('calm', [[false, 'Full'], [true, 'Reduced']])),
    h('div.row', null, h('button.btn', { on: { click: () => (G.view === 'run' ? openPause() : closeOverlay()) } }, 'Done')));
}
function openPause() {
  sfx('click'); let sure = false;
  const inRun = G.view === 'run', ab = h('button.btn.ghost', { on: { click: () => { if (!sure) { sure = true; ab.textContent = 'Really abandon? The descent ends here.'; return; } closeOverlay(); G.s.phase = 'dead'; G.s.stats.killer = null; swap(showEnd); } } }, 'Abandon the descent');
  modal(inRun ? 'Paused' : 'Menu', h('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:320px' },
    h('button.btn', { on: { click: () => { sfx('click'); closeOverlay(); } } }, inRun ? 'Resume' : 'Close'), h('button.btn.ghost', { on: { click: openOptions } }, 'Options'), h('button.btn.ghost', { on: { click: openHelp } }, 'How to play'), h('button.btn.ghost', { on: { click: openCodex } }, 'Codex'),
    inRun ? h('button.btn.ghost', { on: { click: () => openDeck() } }, 'View deck') : null, inRun ? ab : null,
    h('button.btn.ghost', { on: { click: () => { saveRun(); closeOverlay(); swap(showTitle); } } }, inRun ? 'Save and quit to the title' : 'To the title'),
    ...(DESKTOP ? [h('button.btn.ghost', { on: { click: () => { saveRun(); window.pywebview.api.minimize(); } } }, 'Minimise to the desktop', h('span.key', null, 'F9')), h('button.btn.ghost', { on: { click: () => { saveRun(); window.pywebview.api.quit(); } } }, 'Quit the game')] : [])));
}
function applySettings() { audio.volume({ master: G.set.master, music: G.set.music, sfx: G.set.sfx }); document.body.classList.toggle('calm', G.set.calm); fx.calm(G.set.calm); }

// ---------------------------------------------------------------- input and the loop
addEventListener('keydown', (e) => {
  audio.unlock(); if (e.repeat && e.key !== 'Tab') return;
  if (DESKTOP && window.pywebview && (e.key === 'F11' || e.key === 'F9')) { e.preventDefault(); saveRun(); window.pywebview.api[e.key === 'F9' ? 'minimize' : 'fullscreen'](); return; } // the desktop window
  if (e.altKey || e.ctrlKey || e.metaKey) return; // system shortcuts (Alt+Tab) are not ours
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, ov = !$('#overlay').hidden;
  if ((k === 'Enter' || k === ' ') && e.target.tagName === 'BUTTON') return; // the browser presses a focused button itself
  if (k === 'Escape') { e.preventDefault(); if (ov) closeOverlay(); else if (G.view !== 'title') openPause(); return; }
  if (ov) { if (k === 'Enter') { const b = $('#overlay .btn:not(.ghost)'); if (b) b.click(); } else if (+k >= 1) { const b = document.querySelectorAll('#overlay .opt')[+k - 1]; if (b) b.click(); } return; }
  if (G.view === 'hub' && k === 'Enter') return startRun();
  if (G.view === 'end' && k === 'Enter') return $('#screen .btn').click();
  if (G.view !== 'run' || !G.s) return;
  const s = G.s, n = k === '0' ? 9 : k === '-' ? 10 : +k - 1;
  if (k === 'p') return openPowers();
  if (s.phase === 'combat') {
    if (G.coach != null) { if (k === 'Enter' || k === ' ') { e.preventDefault(); $('.coach .btn').click(); } return; }
    if (k === ' ') { e.preventDefault(); doDash(); } else if (k === 'Enter' || k === 'e') doPlay(); else if (k === 'd') doDiscard(); else if (k === 'f') doCall(); else if (k === 's') toggleSort(); else if (k === 'a') aimAll();
    else if (k === 'Tab' || k === 'q') { e.preventDefault(); const f = s.c.foes; for (let i = 1; i <= f.length; i++) { const j = (G.target + i) % f.length; if (f[j].hp > 0) { G.target = j; G.targets = [j]; G.aimAll = false; sfx('select'); break; } } }
    else if (n >= 0 && n <= 10) { const a = sorted(); if (a[n]) toggleCard(a[n].id); }
    else if (k === 'Backspace') G.sel = [];
  } else if (n >= 0 && n <= 9) { const b = document.querySelectorAll('#screen .door, #screen .offer .opt, #screen .shopgrid .opt')[n]; /* 0 is the tenth ware */ if (b && !b.disabled) b.click(); }
  else if (k === 'Enter' && s.phase === 'shop') { const b = $('#screen .row .btn:not(.ghost)'); if (b) b.click(); } // nothing while an urn stands open: choose or leave it
});
addEventListener('pointerdown', () => audio.unlock());
addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // a clicked button must not keep the focus, or Enter would press it again
addEventListener('beforeunload', saveRun);
// the river's bed under the music, and a heartbeat when Life runs low
setInterval(() => { const s = G.s, run = s && !['hub', 'title', 'end'].includes(G.view); audio.ambience(run ? ['water', 'fire', 'mist', 'deep'][s.zone] || 'water' : 'water'); }, 500);
setInterval(() => { const s = G.s; if (s && s.phase === 'combat' && G.view !== 'end' && !halted() && s.hp > 0 && s.hp < s.maxHp * 0.3) sfx('low'); }, 1150);
addEventListener('mousemove', (e) => {
  const t0 = e.target.closest && e.target.closest('[data-tip]'), t = t0 && t0.classList.contains('down') ? null : t0, tip = $('#tip'); // an unseen card tells nothing
  if (t0 && t0.closest('.opt, .door.pat')) { tip.hidden = true; return; } // an offer or a patron door prints its own text: no popup repeating it
  if (!t) { tip.hidden = true; return; }
  if (tip.dataset.for !== t.dataset.tip) { tip.dataset.for = t.dataset.tip; tip.innerHTML = t.dataset.tip; }
  tip.hidden = false; const r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / G.scale, y = (e.clientY - r.top) / G.scale;
  tip.style.left = Math.min(1280 - tip.offsetWidth - 8, x + 16) + 'px'; tip.style.top = Math.min(720 - tip.offsetHeight - 8, y + 18) + 'px';
});
function fit() { G.scale = Math.min(innerWidth / 1280, innerHeight / 720); stage.style.transform = 'scale(' + G.scale + ')'; }
addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.suspend(); if (G.view === 'run' && G.s && G.s.phase === 'combat' && $('#overlay').hidden) openPause(); } else audio.resume(); });

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000), now0 = performance.now(); last = now;
  if (G.view === 'run' && G.s && G.s.c && screen.contains(G.foesBox)) {
    if (G.s.phase === 'combat' && !halted()) { const c = G.s.c, t = performance.now(); // time passes only while you recover from a hand: then the dead take their turns
      if (c.swing > 0 && !G.pend && t > (G.tallyUntil || 0) && t > (G.hold || 0)) { E.step(G.s, Math.min(c.swing, dt * 3 * G.set.pace)); drain(); }
      if (G.flowed && c.swing <= 0) saveRun(); G.flowed = c.swing > 0; } // saved when the turn comes back to you (and on every screen change)
    // nothing moves during your turn: after two quiet seconds the fight is left alone until an input or an event wakes it
    if (G.s.c.swing > 0 || G.pend || G.dirty > 0 || now - (G.wake || 0) < 2000) syncCombat(dt);
  }
  fx.frame(dt);
  if (G.shake > 0.3) { $('#shaker').style.transform = 'translate(' + (Math.random() - 0.5) * G.shake + 'px,' + (Math.random() - 0.5) * G.shake + 'px)'; G.shake *= Math.pow(0.002, dt); } else if (G.shake) { G.shake = 0; $('#shaker').style.transform = ''; }
  const P = G.perf || (G.perf = { n: 0, ms: 0, max: 0 }), cost = performance.now() - now0; P.n++; P.ms += cost; if (cost > P.max) P.max = cost; // AM.G.perf: what the game's own code costs per frame (tools/perf.py)
  requestAnimationFrame(frame);
}
const wake = () => { G.wake = performance.now(); };
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, wake, { passive: true });

async function boot() {
  try { for (const k of await (await fetch('assets/art/manifest.json', { cache: 'no-store' })).json()) ART.add(k); } catch { /* no artwork yet: drawn fallbacks */ }
  fit(); applySettings(); showTitle(); requestAnimationFrame(frame);
  window.AM = { G, E, D, drain, showRun, showHub, showTitle, showEnd, swap };
}
boot();
