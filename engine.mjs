// Ante Mortem rules: pure, seeded and JSON-serialisable. The page (ui.mjs) only calls these and drains s.ev.
import { SUITS, HANDS, HAND_ORDER, ENH, MARKS, GODS, FAVORS, RELICS, RARITY, FINISHES, FOES, ZONES, ROOMS_PER_ZONE, RITES, DECKS, rankMight, PATRONS, WAGERS, URNS, LIBATIONS } from './data.mjs';

export const MAX_RELICS = 5, MAX_STAKE = 5, MIN_DECK = 20;
export const TUNE = { unit: 240, growth: 1.23, tempo: 0.55, hurt: 2.4, zone: [1.15, 1.35, 1.1, 0.8] }; // unit: health of one foe share in the first room, growing by `growth` per room cleared (a room takes 3-5 hands, a Warden 6-8); tempo: foes act this much sooner for this much of the damage, so turns alternate; hurt: scales every strike, set so that perfect play wins about half of first descents

// ---- seeded randomness kept in the state
export function rand(s) { s.rng = (s.rng + 0x6D2B79F5) | 0; let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
export const int = (s, n) => Math.floor(rand(s) * n);
const pick = (s, a) => a[int(s, a.length)];
function shuffle(s, a) { for (let i = a.length - 1; i > 0; i--) { const j = int(s, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function sample(s, a, n) { return shuffle(s, [...a]).slice(0, n); }
function weighted(s, pairs) { let t = pairs.reduce((x, p) => x + p[1], 0) * rand(s); for (const p of pairs) { t -= p[1]; if (t < 0) return p[0]; } return pairs[pairs.length - 1][0]; }

// ---- what survives between descents
export function newMeta() { return { ostraka: 0, rites: {}, decks: ['mourner'], runs: 0, wins: 0, best: 0, stakeMax: 0, talk: {}, seen: {}, found: emptyFound() }; }
// ---- the Codex: what has ever been seen or taken. The page calls discover(); endRun records what a descent ended with.
const CODEX = { goods: RELICS, finishes: FINISHES, glazes: ENH, marks: MARKS, libations: LIBATIONS, foes: FOES };
const emptyFound = () => Object.fromEntries(Object.keys(CODEX).map((k) => [k, {}]));
// True only the first time kind/key is recorded; false for a known or unknown entry. Metas saved before the Codex gain meta.found here.
export function discover(meta, kind, key) {
  if (!CODEX[kind] || !Object.prototype.hasOwnProperty.call(CODEX[kind], key)) return false;
  const f = ((meta.found ||= emptyFound())[kind] ||= {}); if (f[key]) return false;
  f[key] = true; return true;
}
export const codex = (meta) => Object.fromEntries(Object.entries(CODEX).map(([k, set]) => [k, { found: Object.keys(set).filter((x) => meta.found && meta.found[k] && meta.found[k][x]).length, total: Object.keys(set).length }]));
export function riteCost(meta, id) { const l = meta.rites[id] || 0; return l >= RITES[id].max ? null : RITES[id].cost[l]; }
export function buyRite(meta, id) { const c = riteCost(meta, id); if (c == null || meta.ostraka < c) return false; meta.ostraka -= c; meta.rites[id] = (meta.rites[id] || 0) + 1; return true; }
export function buyDeck(meta, id) { if (meta.decks.includes(id) || meta.ostraka < DECKS[id].cost) return false; meta.ostraka -= DECKS[id].cost; meta.decks.push(id); return true; }
export function endRun(meta, s) {
  if (s.ended) return 0; s.ended = true;
  const won = s.phase === 'won', gain = Math.round((s.depth * 2 + s.stats.wardens * 10 + (won ? 40 : 0)) * (1 + 0.5 * s.stake));
  for (const k of s.relics) { discover(meta, 'goods', k); if (s.relicFin && s.relicFin[k]) discover(meta, 'finishes', s.relicFin[k]); }
  for (const c of s.deck) { if (c.enh) discover(meta, 'glazes', c.enh); if (c.mark) discover(meta, 'marks', c.mark); }
  meta.ostraka += gain; meta.runs++; meta.best = Math.max(meta.best, s.depth);
  if (won) { meta.wins++; meta.stakeMax = Math.min(MAX_STAKE, Math.max(meta.stakeMax, s.stake + 1)); }
  return gain;
}

// ---- a descent
export function newRun(meta, { seed = 1, deck = 'mourner', stake = 0 } = {}) {
  const r = meta.rites, s = {
    seed, rng: seed | 0, deckKey: deck, stake, patron: null, zone: 0, room: 0, depth: 0, phase: 'doors',
    maxHp: 70 + 8 * (r.vigor || 0), hp: 0, obols: 10 * (r.purse || 0), secondWind: r.wind || 0, rerolls: r.reroll || 0,
    base: { hand: r.hand || 0, discards: r.discard || 0, dashes: r.dash ? 1 : 0 },
    deck: [], nextId: 1, favors: [], relics: [], relicFin: {}, relicData: {}, buffs: [], levels: {}, power: 60, gauge: 0, doors: [], rewards: [], shop: null, c: null, ev: [],
    stats: { hands: 0, best: 0, bestType: null, dmg: 0, kills: 0, rooms: 0, wardens: 0, time: 0, killer: null },
  };
  for (const su of SUITS) for (let rk = 2; rk <= 14; rk++) if (!(deck === 'soldier' && rk <= 4)) s.deck.push({ id: s.nextId++, r: rk, s: su, enh: null });
  if (deck === 'soldier') { s.relics.push('bident'); s.maxHp -= 10; }
  if (deck === 'poet') { const p = sample(s, s.deck, 12); p.forEach((c, i) => { c.enh = i < 8 ? 'wine' : i < 11 ? 'laurel' : 'asphodel'; }); s.base.discards -= 1; }
  s.hp = s.maxHp;
  makeDoors(s);
  return s;
}

export function mods(s) {
  // dashes: Dashes each fight (one as standard); dashWin: beats a Dash still covers after the strike it dodges
  const m = { hand: 8, discards: 3, swing: 1.1, dashes: 1, dashWin: 0.3 };
  const add = (o) => { if (!o) return; m.hand += o.hand || 0; m.discards += o.discards || 0; m.swing *= o.swing || 1; m.dashes += o.dashes || 0; m.dashWin += o.dashWin || 0; };
  for (const f of s.favors) add(FAVORS[f.id].mod && FAVORS[f.id].mod(f.lvl));
  for (const k of s.relics) add(RELICS[k].mod);
  if (s.patron) add(PATRONS[s.patron].mod);
  for (const b of s.buffs || []) add(LIBATIONS[b.id].mod);
  add(s.base);
  m.hand = Math.max(4, m.hand); m.discards = Math.max(0, m.discards); m.swing = Math.max(0.35, m.swing);
  m.dashes = Math.max(0, m.dashes); m.dashWin = Math.max(0, m.dashWin);
  return m;
}

// ---- poker
export function evaluate(cards, gap = false) {
  const n = cards.length; if (!n) return null;
  const by = {}; for (const c of cards) (by[c.r] ||= []).push(c);
  const groups = Object.values(by).sort((a, b) => b.length - a.length || b[0].r - a[0].r);
  const flush = n === 5 && SUITS.some((su) => cards.every((c) => c.enh === 'wine' || c.s === su));
  let straight = false;
  if (n === 5 && groups.length === 5) { const r = cards.map((c) => c.r).sort((a, b) => a - b), span = (q) => q[4] - q[0] <= (gap ? 5 : 4); straight = span(r) || (r[4] === 14 && span([1, ...r.slice(0, 4)])); }
  const g0 = groups[0].length, g1 = groups[1] ? groups[1].length : 0;
  if (g0 === 5) return { type: 'five', scoring: cards };
  if (straight && flush) return { type: 'sflush', scoring: cards };
  if (g0 === 4) return { type: 'four', scoring: groups[0] };
  if (g0 === 3 && g1 === 2) return { type: 'full', scoring: cards };
  if (flush) return { type: 'flush', scoring: cards };
  if (straight) return { type: 'straight', scoring: cards };
  if (g0 === 3) return { type: 'three', scoring: groups[0] };
  if (g0 === 2 && g1 === 2) return { type: 'twopair', scoring: [...groups[0], ...groups[1]] };
  if (g0 === 2) return { type: 'pair', scoring: groups[0] };
  return { type: 'high', scoring: [groups[0][0]] };
}

// Counts a hand without changing anything: damage = floor(might × wrath × xw).
export function score(s, cards, target) {
  const c = s.c, e = evaluate(cards, s.relics.some((k) => RELICS[k].gap)), h = HANDS[e.type], lvl = s.levels[e.type] || 1;
  const ctx = { type: e.type, cards, scoring: e.scoring, n: cards.length, held: c.hand.filter((k) => !cards.includes(k)), might: h.m + (lvl - 1) * h.lm, wrath: h.w + (lvl - 1) * h.lw, xw: 1, coins: 0, toll: 0, target };
  for (const k of e.scoring) for (let t = 1 + (k.enh === 'salt' && cards.length <= 3 ? 1 : 0) + (k.mark === 'owl' ? 1 : 0); t > 0; t--) { // Salt and Owl score a card again
    if (!(c.scorch && k.s === c.scorch && k.enh !== 'wine')) ctx.might += rankMight(k.r) + (k.enh === 'bronze' ? 25 : k.enh === 'iron' ? 8 * ctx.held.length : 0);
    if (k.enh === 'laurel') ctx.wrath += 3; else if (k.enh === 'ember') ctx.xw *= 1.5; else if (k.enh === 'gilded') ctx.coins += 2; else if (k.enh === 'obsidian') { ctx.xw *= 2; ctx.toll += 3; }
    if (k.mark === 'coin') ctx.coins += 3;
  }
  // notes: what each source added, in the order it was applied, for the breakdown under the readout. From here on every source
  // works on the Wrath so far (ew): its additions first, then its multiplier, so a ×Wrath after a +Wrath multiplies it and not before.
  ctx.notes = []; let ew = ctx.wrath * ctx.xw;
  const noted = (n, f) => { const m = ctx.might, w = ctx.wrath, x = ctx.xw; f(); if (ctx.might !== m || ctx.wrath !== w || ctx.xw !== x) { ew = (ew + ctx.wrath - w) * (ctx.xw / x); ctx.notes.push({ n, m: ctx.might - m, w: ctx.wrath - w, x: ctx.xw / x }); } };
  for (const f of s.favors) if (FAVORS[f.id].score) noted(FAVORS[f.id].n, () => FAVORS[f.id].score(ctx, f.lvl, s));
  for (const k of s.relics) { // strictly left to right; a good's finish right after the good itself
    if (RELICS[k].score) noted(RELICS[k].n, () => RELICS[k].score(ctx, s));
    const F = FINISHES[finOf(s, k)]; if (F && F.score) noted(RELICS[k].n + ' (' + F.n + ')', () => F.score(ctx, s));
  }
  if (s.patron && PATRONS[s.patron].score) noted(GODS[s.patron].n + ' (patron)', () => PATRONS[s.patron].score(ctx, s));
  for (const b of s.buffs || []) if (LIBATIONS[b.id].score) noted(LIBATIONS[b.id].n, () => LIBATIONS[b.id].score(ctx, s));
  if (c.next.wrath) noted('Libation', () => { ctx.wrath += c.next.wrath; });
  if (c.next.rush) noted('War Cry', () => { ctx.xw *= c.next.rush; });
  if (c.next.rip) noted('Answering Blow', () => { ctx.xw *= c.next.rip; });
  if (c.judge && c.lastType === e.type) { noted('Judgement', () => { ctx.xw *= c.phase2 ? 0.25 : 0.5; }); ctx.judged = true; }
  if (Math.abs(ew - ctx.wrath * ctx.xw) > 1e-9 * Math.max(1, Math.abs(ew))) ctx.wrath = ew / ctx.xw; // order mattered: wrath × xw is the Wrath applied
  ctx.total = Math.max(1, Math.floor(ctx.might * ew));
  return ctx;
}

// The strongest hand in reach against a target (used by tests and the practice hint).
export function bestHand(s, ti = 0) {
  const c = s.c, pool = c.hand.filter((k) => !(k.lock > 0)), t = c.foes[ti] && c.foes[ti].hp > 0 ? c.foes[ti] : c.foes.find((f) => f.hp > 0);
  let best = null;
  const rec = (i, cur) => {
    if (cur.length) { const x = score(s, cur, t); if (!best || x.total > best.total) best = x; }
    if (cur.length === 5) return;
    for (let j = i; j < pool.length; j++) rec(j + 1, [...cur, pool[j]]);
  };
  rec(0, []);
  return best;
}

// ---- combat helpers
const alive = (s) => s.c.foes.filter((f) => f.hp > 0);
function heal(s, n) { const b = s.hp; s.hp = Math.min(s.maxHp, s.hp + Math.round(n)); if (s.hp > b) s.ev.push({ t: 'heal', n: s.hp - b }); }
function hit(s, f, amt, tag) {
  if (f.hp <= 0) return;
  amt = Math.max(1, Math.round(amt * (f.st.vuln > 0 ? 1.5 : 1)));
  f.hp -= amt; s.stats.dmg += amt; s.ev.push({ t: 'hit', i: s.c.foes.indexOf(f), amt, tag });
  if (f.hp <= 0) { f.hp = 0; s.obols += f.coin; s.stats.kills++; s.ev.push({ t: 'kill', i: s.c.foes.indexOf(f), coin: f.coin }); for (const k of s.relics) if (RELICS[k].kill) RELICS[k].kill(s, f); return; }
  if (f.boss && !s.c.phase2 && f.hp * 2 <= f.max) { // every Warden turns at half health
    s.c.phase2 = true; f.windMax *= f.trait === 'house' ? 0.75 : 0.8; f.wind = 0;
    if (f.trait === 'house') for (let i = 0; i < 2; i++) s.c.foes.push(makeFoe(s, 'oathbreaker', 0.8));
    if (f.trait === 'wheel') s.c.wheelT = Math.min(s.c.wheelT, 5);
    s.ev.push({ t: 'phase', k: f.k });
  }
}
function makeApi(s) {
  return {
    foes: () => alive(s), others: (t) => alive(s).filter((f) => f !== t), hit: (f, a, tag) => hit(s, f, a, tag), heal: (n) => heal(s, n),
    push(f, fr) { if (f.hp <= 0) return; f.wind = Math.max(0, f.wind - fr * (f.boss ? 0.5 : 1) * f.windMax); s.ev.push({ t: 'push', i: s.c.foes.indexOf(f) }); },
    st(f, k, sec) { if (f.hp <= 0) return; f.st[k] = Math.max(f.st[k] || 0, k === 'stun' && f.boss ? sec / 2 : sec); s.ev.push({ t: 'status', i: s.c.foes.indexOf(f), k }); },
    bleed(f, amount) { if (f.hp > 0) f.st.bleed = (f.st.bleed || 0) + amount; }, // a pool that drains, so it always wears off
    pow: () => s.power, int: (n) => int(s, n),
  };
}
function makeFoe(s, k, hpMul = 1) {
  const F = FOES[k], unit = TUNE.unit * TUNE.growth ** s.depth * (1 + 0.2 * s.stake), hp = Math.round(unit * F.hp * hpMul * (F.boss ? 1 : TUNE.zone[s.zone] || 1)); // zone: the purse is fattest in the second river, so its rooms are sturdier
  return { k, n: F.n, hp, max: hp, wind: rand(s) * 0.35 * F.wind * TUNE.tempo, windMax: Math.round(F.wind * TUNE.tempo * 100) / 100, dmg: Math.max(1, Math.round(ZONES[s.zone].strike * (1 + 0.15 * s.stake) * F.dmg * TUNE.tempo * TUNE.hurt)), coin: F.coin, trait: F.trait || null, boss: !!F.boss, elite: !!F.elite, st: {} };
}
function draw(s) {
  const c = s.c, size = mods(s).hand;
  while (c.hand.length < size) {
    if (!c.draw.length) { if (!c.disc.length) break; c.draw = shuffle(s, c.disc); c.disc = []; s.ev.push({ t: 'shuffle' }); }
    const k = c.draw.pop();
    if (c.sleep && c.hand.filter((x) => x.down).length < (c.phase2 ? 5 : 3) && rand(s) < (c.phase2 ? 0.5 : 0.35)) k.down = true;
    c.hand.push(k);
  }
}
function settle(s) { if (s.phase === 'combat' && !alive(s).length) win(s); }

function startCombat(s, door) {
  const z = ZONES[s.zone];
  let keys;
  if (door.kind === 'boss') keys = [z.boss];
  else if (door.elite) keys = z.elite === 'danaid' ? ['danaid', 'danaid', 'danaid'] : [z.elite, pick(s, z.foes)];
  else keys = Array.from({ length: s.depth === 0 ? 2 : 2 + (rand(s) < 0.45 ? 1 : 0) }, () => pick(s, z.foes));
  const foes = keys.map((k) => makeFoe(s, k)), trait = foes[0].boss ? foes[0].trait : null;
  s.c = { door, foes, draw: shuffle(s, s.deck.map((k) => ({ ...k }))), hand: [], disc: [], discards: mods(s).discards, swing: 0.5, dashes: mods(s).dashes, dashCd: 0, dashT: 0, aegis: 0, t: 0,
    next: { wrath: 0 }, handsPlayed: 0, lastType: null, dice: 1 + int(s, 10), judge: trait === 'judge', sleep: trait === 'sleep', scorch: trait === 'wheel' ? pick(s, SUITS) : null, wheelT: 8, phase2: false };
  s.phase = 'combat';
  for (const f of s.favors) if (FAVORS[f.id].room) FAVORS[f.id].room(s, f.lvl);
  if (s.patron && PATRONS[s.patron].room) PATRONS[s.patron].room(s);
  for (const b of s.buffs || []) if (LIBATIONS[b.id].room) LIBATIONS[b.id].room(s);
  draw(s);
  s.ev.push({ t: 'start' });
}

function strike(s, f, n = 0) { // n: the blow's place in the foe's run of strikes
  const c = s.c, i = c.foes.indexOf(f), api = makeApi(s);
  f.wind = 0;
  if (f.st.miss > 0) { f.st.miss--; s.ev.push({ t: 'miss', i }); return; }
  if (c.dashT > 0 || c.aegis > 0) {
    const blocked = !(c.dashT > 0);
    if (blocked) c.aegis--;
    s.ev.push({ t: blocked ? 'block' : 'dodge', i });
    for (const fv of s.favors) if (FAVORS[fv.id].dodge) FAVORS[fv.id].dodge(s, fv.lvl, api, f);
    for (const k of s.relics) if (RELICS[k].dodge) RELICS[k].dodge(s, f);
    return;
  }
  let fac = 1; for (const k of s.relics) if (RELICS[k].incoming) fac *= RELICS[k].incoming(s, f, n);
  if (!fac) { s.ev.push({ t: 'miss', i }); return; }
  let broke = false;
  if (f.trait === 'house') { broke = s.obols < 5; s.obols = Math.max(0, s.obols - 5); }
  const dmg = Math.max(1, Math.round(f.dmg * fac * (f.st.charm > 0 ? 0.75 : 1) * (broke ? 1.5 : 1))) + Math.round(((s.patron && PATRONS[s.patron].hurt) || 0) * fac); // the patron's bane rides on the blow, halved or annulled with it
  s.hp -= dmg; s.stats.killer = f.n; s.ev.push({ t: 'hurt', i, dmg });
  const open = c.hand.filter((k) => !(k.lock > 0));
  if (f.trait === 'sear' && open.length) pick(s, open).lock = 6;
  if (f.trait === 'grasp' && open.length) open.reduce((a, b) => (b.r > a.r ? b : a)).lock = 8;
  if (f.trait === 'veil') { const up = c.hand.filter((k) => !k.down); if (up.length) pick(s, up).down = true; }
  if (f.trait === 'thief') c.discards = Math.max(0, c.discards - 1);
  if (f.trait === 'drain') f.hp = Math.min(f.max, f.hp + Math.round(f.max * 0.08));
  if (f.trait === 'boulder') f.hp = Math.min(f.max, f.hp + Math.round(f.max * 0.1));
  if (s.hp <= 0) {
    if (s.secondWind > 0) { s.secondWind--; s.hp = Math.ceil(s.maxHp * 0.4); for (const g of c.foes) g.wind = 0; s.ev.push({ t: 'revive' }); }
    else { s.hp = 0; s.phase = 'dead'; s.ev.push({ t: 'dead' }); }
  }
}

export function step(s, dt) {
  if (s.phase !== 'combat') return;
  const c = s.c; c.t += dt; s.stats.time += dt;
  c.swing = Math.max(0, c.swing - dt); c.dashCd = Math.max(0, c.dashCd - dt); c.dashT = Math.max(0, c.dashT - dt);
  for (const k of c.hand) if (k.lock > 0) k.lock = Math.max(0, k.lock - dt);
  if (c.scorch) { c.wheelT -= dt; if (c.wheelT <= 0) { c.wheelT = c.phase2 ? 5 : 8; c.scorch = pick(s, SUITS.filter((x) => x !== c.scorch)); s.ev.push({ t: 'wheel', suit: c.scorch }); } }
  for (const f of [...c.foes]) {
    if (f.hp <= 0) continue;
    if (f.st.bleed > 0) { const out = Math.min(f.st.bleed, (f.st.bleed / 2 + 1) * dt); f.st.bleed -= out; f.acc = (f.acc || 0) + out; if (f.acc >= 1) { const d = Math.floor(f.acc); f.acc -= d; hit(s, f, d, 'bleed'); } if (f.hp <= 0) continue; }
    for (const k of ['charm', 'stupor', 'stun', 'vuln']) if (f.st[k] > 0) f.st[k] = Math.max(0, f.st[k] - dt);
    f.wind += dt * (f.st.stun > 0 ? 0 : f.st.stupor > 0 ? 0.6 : 1);
    if (f.wind >= f.windMax) { c.struck = true; for (let k = 0, n = FOES[f.k].hits || 1; k < n && s.phase === 'combat' && f.hp > 0; k++) { if (k) s.ev.push({ t: 'again', i: c.foes.indexOf(f) }); strike(s, f, k); } }
    if (s.phase !== 'combat') return;
  }
  settle(s);
}

const handCards = (s, ids) => { const cards = ids.map((id) => s.c.hand.find((k) => k.id === id)); return cards.length && cards.length <= 5 && new Set(ids).size === ids.length && cards.every((k) => k && !(k.lock > 0)) ? cards : null; };
function toDiscard(s, cards) { const c = s.c; c.hand = c.hand.filter((k) => !cards.includes(k)); for (const k of cards) { delete k.down; delete k.lock; c.disc.push(k); } }

// Beats a hand of n cards takes: small hands are quick, so several can land before a foe moves.
export const handCost = (s, n) => Math.round(mods(s).swing * (0.5 + 0.1 * n) * 100) / 100;
// Who acts next: [{ who: 'you' | foe index, t: beats from now }], assuming every hand costs what a hand of n cards does.
export function timeline(s, len = 8, n = 5) {
  if (s.phase !== 'combat') return [];
  const c = s.c, out = [], cost = handCost(s, n);
  for (let k = 0; k < len; k++) out.push({ who: 'you', t: c.swing + k * cost });
  c.foes.forEach((f, i) => {
    if (f.hp <= 0) return;
    let t = 0, w = f.wind, stun = f.st.stun || 0, stupor = f.st.stupor || 0;
    for (let k = 0; k < len; k++) { // walk through stun and stupor to each strike
      let need = f.windMax - w;
      if (stun > 0) { t += stun; stupor = Math.max(0, stupor - stun); stun = 0; }
      if (stupor > 0) { const slow = Math.min(stupor, need / 0.6); t += slow; need -= slow * 0.6; stupor -= slow; }
      t += Math.max(0, need); w = 0; out.push({ who: i, t });
    }
  });
  return out.sort((a, b) => a.t - b.t || (a.who === 'you' ? -1 : 1)).slice(0, len);
}

export function play(s, ids, ti = 0) {
  if (s.phase !== 'combat' || s.c.swing > 0) return false;
  const c = s.c, cards = handCards(s, ids); if (!cards) return false;
  // ti: one foe, or several to split the blow between (each takes an equal share of the total)
  let ts = [...new Set([].concat(ti))].map((i) => c.foes[i]).filter((f) => f && f.hp > 0); if (!ts.length) ts = [alive(s)[0]];
  const t = ts[0], ctx = score(s, cards, t), api = makeApi(s), shares = new Map(ts.map((f) => [f, f === t ? ctx.total : score(s, cards, f).total])); // bonuses against one kind of foe count for that foe only
  if (ts.length > 1) for (const f of ts) shares.set(f, Math.round(shares.get(f) / ts.length));
  s.ev.push({ t: 'play', split: ts.length, ids, scoring: ctx.scoring.map((k) => k.id), type: ctx.type, might: ctx.might, wrath: ctx.wrath, xw: ctx.xw, total: ctx.total, i: c.foes.indexOf(t), judged: !!ctx.judged, notes: ctx.notes });
  c.next = { wrath: 0 }; c.lastType = ctx.type; c.lastPlayT = c.t; c.handsPlayed++; c.dice = 1 + int(s, 10);
  s.power = s.power * 0.75 + ctx.total * 0.25; s.obols += ctx.coins;
  const toll = Math.min(ctx.toll, s.hp - 1); if (toll > 0) { s.hp -= toll; s.ev.push({ t: 'toll', n: toll }); } // Obsidian costs Life, never the last point
  s.stats.hands++; (s.stats.count ||= {})[ctx.type] = (s.stats.count[ctx.type] || 0) + 1; if (ctx.total > s.stats.best) { s.stats.best = ctx.total; s.stats.bestType = ctx.type; }
  if (s.favors.some((f) => FAVORS[f.id].slot === 'call')) s.gauge = Math.min(100, s.gauge + 4 + 4 * ctx.scoring.length);
  for (const f of ts) hit(s, f, shares.get(f), 'hand');
  if (c.twice > 0) { c.twice--; for (const f of ts) if (f.hp > 0) hit(s, f, shares.get(f), 'swift'); }
  for (const f of s.favors) if (FAVORS[f.id].play) FAVORS[f.id].play(s, ctx, f.lvl, api);
  for (const k of s.relics) if (RELICS[k].play) RELICS[k].play(s, ctx, api);
  toDiscard(s, cards);
  const back = cards.filter((k) => k.enh === 'asphodel' && !k.rose); // Asphodel springs back once a room (the room's copies of the deck carry the flag)
  if (back.length) { c.disc = c.disc.filter((k) => !back.includes(k)); for (const k of back) { k.rose = true; c.hand.push(k); } s.ev.push({ t: 'return', ids: back.map((k) => k.id) }); }
  draw(s);
  c.swing = handCost(s, cards.length); c.struck = false;
  settle(s);
  return ctx;
}

export function discard(s, ids) {
  if (s.phase !== 'combat' || s.c.discards <= 0) return false;
  const c = s.c, cards = handCards(s, ids); if (!cards) return false;
  c.discards--; s.ev.push({ t: 'discard', ids });
  const api = makeApi(s);
  for (const f of s.favors) if (FAVORS[f.id].discard) FAVORS[f.id].discard(s, cards, f.lvl, api);
  for (const k of s.relics) if (RELICS[k].discard) RELICS[k].discard(s, cards, api);
  const poppy = cards.filter((k) => k.mark === 'poppy').length; if (poppy) heal(s, 2 * poppy);
  toDiscard(s, cards); draw(s); settle(s);
  return true;
}

// A Dash is a turn: instead of a hand you step aside, time runs on to the next strike, and it (with anything in the moments after) misses.
// Once a fight as standard (mods.dashes).
export function dash(s) {
  if (s.phase !== 'combat' || s.c.swing > 0) return false;
  const c = s.c, m = mods(s), api = makeApi(s);
  if (c.dashes == null) c.dashes = m.dashes; // a fight saved before Dashes were counted
  if (c.dashes <= 0) return false;
  const next = timeline(s, 8).find((x) => x.who !== 'you'), wait = (next ? next.t : 0) + 0.05;
  c.dashes--; c.dashT = wait + m.dashWin; c.swing = wait; s.ev.push({ t: 'dash', left: c.dashes, wait });
  for (const f of s.favors) if (FAVORS[f.id].dash) FAVORS[f.id].dash(s, f.lvl, api);
  settle(s);
  return true;
}

export const callFavor = (s) => s.favors.find((f) => FAVORS[f.id].slot === 'call');
export function call(s, ti = 0) {
  const f = callFavor(s);
  if (s.phase !== 'combat' || !f || s.gauge < 100) return false;
  const c = s.c, t = c.foes[ti] && c.foes[ti].hp > 0 ? c.foes[ti] : alive(s)[0];
  s.gauge = 0; s.ev.push({ t: 'call', god: FAVORS[f.id].god, id: f.id });
  FAVORS[f.id].call(s, f.lvl, makeApi(s), t);
  settle(s);
  return true;
}

// ---- rooms, doors and rewards
function win(s) {
  const c = s.c, door = c.door, api = makeApi(s);
  s.depth++; s.room++; s.stats.rooms++; c.over = true;
  for (const k of s.relics) if (RELICS[k].clear) RELICS[k].clear(s, api);
  if (s.patron && PATRONS[s.patron].clear) PATRONS[s.patron].clear(s, api);
  s.rewards = [];
  s.ev.push({ t: 'clear', boss: door.kind === 'boss' });
  const spun = c.hand.filter((k) => k.mark === 'spindle').length; if (spun) { s.maxHp += spun; s.hp += spun; s.ev.push({ t: 'spindle', n: spun }); }
  if (s.buffs && s.buffs.length) { for (const b of s.buffs) if (!--b.rooms) s.ev.push({ t: 'spent', id: b.id }); s.buffs = s.buffs.filter((b) => b.rooms > 0); }
  const usury = Math.min(5, Math.floor(s.obols / 5)); if (usury > 0) { s.obols += usury; s.ev.push({ t: 'interest', n: usury }); } // the dead pay usury
  if (door.kind === 'boss') {
    s.stats.wardens++;
    if (s.zone === ZONES.length - 1) { s.phase = 'won'; return; }
    heal(s, s.maxHp * 0.3); s.zone++; s.room = 0;
    s.rewards.push(relicReward(s, 'The Warden falls'));
  } else {
    s.rewards.push(makeReward(s, door));
    if (door.elite) s.rewards.push(relicReward(s, 'Spoils of the condemned'));
  }
  s.phase = 'reward';
}
// Grave goods on offer: a tier by weight (shifting toward better tiers in deeper rivers; boost counts as rivers more), then a good of it.
export const tierWeight = (s, t, boost = 0) => RARITY[t].weight * Math.max(0.1, 1 + RARITY[t].deep * (s.zone + boost));
export function sampleRelics(s, n, boost = 0) {
  const out = [];
  while (out.length < n) {
    const pool = Object.keys(RELICS).filter((k) => !s.relics.includes(k) && !out.includes(k)); if (!pool.length) break;
    const t = weighted(s, Object.keys(RARITY).filter((t) => pool.some((k) => RELICS[k].rare === t)).map((t) => [t, tierWeight(s, t, boost)]));
    out.push(pick(s, pool.filter((k) => RELICS[k].rare === t)));
  }
  return out;
}
// Finishes on offered goods: about 1 in 9 on the shelf, better in urns and spoils (rich), a little better at each stake.
function rollFin(s, rich) { return rand(s) < (rich ? 0.2 : 1 / 9) + 0.01 * s.stake ? weighted(s, Object.keys(FINISHES).map((f) => [f, FINISHES[f].weight])) : null; }
const offerGood = (s, id, rich) => { const fin = rollFin(s, rich); return fin ? { id, fin } : { id }; };
export const finOf = (s, k) => (s.relicFin && s.relicFin[k]) || null;
// Grave-good slots in use: Unburied goods take none.
export const relicSlots = (s) => s.relics.filter((k) => !(FINISHES[finOf(s, k)] && FINISHES[finOf(s, k)].free)).length;
// Full price of a good with its finish; it sells for half of it.
export const relicPrice = (id, fin) => RELICS[id].cost + ((FINISHES[fin] && FINISHES[fin].cost) || 0);
function relicReward(s, title) { return { kind: 'relic', title, options: sampleRelics(s, 3).map((id) => offerGood(s, id, true)) }; }
function favorOptions(s, god) {
  const all = Object.keys(FAVORS).filter((id) => FAVORS[id].god === god).map((id) => {
    const own = s.favors.find((f) => f.id === id), slot = FAVORS[id].slot, other = !own && slot !== 'passive' && s.favors.find((f) => FAVORS[f.id].slot === slot);
    return { id, lvl: own ? own.lvl + 1 : 1, replaces: other ? other.id : null };
  }).filter((o) => o.lvl <= 3);
  const out = []; let pool = all.map((o) => [o, o.replaces ? 0.4 : 1]);
  while (out.length < 3 && pool.length) { const o = weighted(s, pool); out.push(o); pool = pool.filter((p) => p[0] !== o); }
  return out;
}
function makeReward(s, door) {
  const k = door.kind, purse = (title) => ({ kind: 'obols', title, amount: 22 + 3 * s.depth, options: [] });
  if (k === 'favor' && !favorOptions(s, door.god).length) return purse(GODS[door.god].n + ' has nothing left to teach you');
  if (k === 'forge' && s.deck.every((c) => c.enh)) return purse('Every card is already glazed');
  if (k === 'favor') return { kind: k, god: door.god, title: GODS[door.god].n + ', ' + GODS[door.god].title, hail: pick(s, GODS[door.god].hail), options: favorOptions(s, door.god) };
  if (k === 'scroll') return { kind: k, title: 'Mastery', options: sample(s, HAND_ORDER.slice(0, 8), 3).map((hand) => ({ hand })) };
  if (k === 'forge') return { kind: k, title: 'The Kiln', options: sample(s, s.deck.filter((c) => !c.enh), 3).map((c) => ({ card: c.id, enh: pick(s, Object.keys(ENH)) })) };
  if (k === 'obols') return purse('A purse of obols');
  if (k === 'wager') { const most = Object.entries(s.stats.count || {}).sort((a, b) => b[1] - a[1])[0]; const open = Object.keys(WAGERS).filter((id) => WAGERS[id].can(s) && (id !== 'echo' || mods(s).discards > 0)); // Echo costs a discard: none left, no Echo
    if (!open.length) return purse('Orphne has nothing to trade');
    return { kind: k, title: 'Orphne, keeper of the lamps', options: sample(s, open, 3).map((id) => (id === 'echo' ? { id, hand: most ? most[0] : 'pair' } : { id })) }; }
  if (k === 'spring') return { kind: k, title: 'A clear spring', amount: Math.round(s.maxHp * 0.35), options: [] };
  return { kind: 'heart', title: 'Pomegranate', amount: 10, options: [] };
}
export function takeFavor(s, id) {
  const own = s.favors.find((f) => f.id === id), F = FAVORS[id];
  if (own) own.lvl++;
  else { if (F.slot !== 'passive') s.favors = s.favors.filter((f) => FAVORS[f.id].slot !== F.slot); s.favors.push({ id, lvl: 1 }); }
  if (F.take) F.take(s, own ? own.lvl : 1, { int: (n) => int(s, n) });
}
// slot: the index in s.relics to replace when all five slots are full (an Unburied good there gives way to the first good that takes a slot).
function addRelic(s, id, slot = 0, fin = null) {
  if (s.relicData) delete s.relicData[id];
  const fins = (s.relicFin ||= {}), free = FINISHES[fin] && FINISHES[fin].free;
  if (!free && relicSlots(s) >= MAX_RELICS) {
    let i = Math.max(0, Math.min(slot | 0, s.relics.length - 1)); if (FINISHES[finOf(s, s.relics[i])] && FINISHES[finOf(s, s.relics[i])].free) i = s.relics.findIndex((k) => !(FINISHES[finOf(s, k)] && FINISHES[finOf(s, k)].free));
    delete fins[s.relics[i]]; s.relics.splice(i, 1, id);
  } else s.relics.push(id);
  if (fin && FINISHES[fin]) fins[id] = fin; else delete fins[id];
}
// Reorders the grave goods (their order is the order they score in). Allowed in any phase.
export function moveRelic(s, from, to) {
  const n = s.relics.length; if (![from, to].every((x) => Number.isInteger(x) && x >= 0 && x < n)) return false;
  s.relics.splice(to, 0, s.relics.splice(from, 1)[0]); return true;
}

// i: option index, or -1 to pass (8 obols instead). arg: grave-good slot to replace when all five are full.
export function claim(s, i = 0, arg = 0) {
  if (s.phase !== 'reward' || !s.rewards.length) return false;
  const r = s.rewards[0], o = r.options[i];
  if (r.options.length && !o) s.obols += 8;
  else if (r.kind === 'favor') { takeFavor(s, o.id); if (!s.patron) { s.patron = r.god; const P = PATRONS[r.god]; if (P.take) P.take(s, { int: (n) => int(s, n) }); } } // the first god to back you is your patron
  else if (r.kind === 'wager') WAGERS[o.id].take(s, { int: (n) => int(s, n) }, o);
  else if (r.kind === 'scroll') s.levels[o.hand] = (s.levels[o.hand] || 1) + 1;
  else if (r.kind === 'forge') s.deck.find((c) => c.id === o.card).enh = o.enh;
  else if (r.kind === 'relic') addRelic(s, o.id, arg, o.fin);
  else if (r.kind === 'obols') s.obols += r.amount;
  else if (r.kind === 'spring') heal(s, r.amount);
  else if (r.kind === 'heart') { s.maxHp += r.amount; heal(s, r.amount); }
  s.rewards.shift();
  if (!s.rewards.length) makeDoors(s);
  return true;
}
export function rerollReward(s) {
  const r = s.rewards[0];
  if (s.phase !== 'reward' || !r || r.kind !== 'favor' || s.rerolls <= 0) return false;
  s.rerolls--; r.options = favorOptions(s, r.god); return true;
}

function makeDoors(s) {
  s.phase = 'doors';
  if (s.room === ROOMS_PER_ZONE) { s.doors = [{ kind: 'shop' }]; return; }
  if (s.room > ROOMS_PER_ZONE) { s.doors = [{ kind: 'boss', foe: ZONES[s.zone].boss }]; return; }
  const gods = shuffle(s, Object.keys(GODS)), doors = [], n = s.depth === 0 ? 3 : 2 + (rand(s) < 0.5 ? 1 : 0);
  const kinds = [['favor', 5], ['obols', 2], ['scroll', 2], ['forge', 2], ['wager', 1.3], ['spring', s.hp < s.maxHp * 0.6 ? 2 : 0.4], ['heart', 1]];
  while (doors.length < n) {
    const kind = s.depth === 0 ? 'favor' : weighted(s, kinds);
    if (kind !== 'favor' && doors.some((d) => d.kind === kind)) continue;
    doors.push(kind === 'favor' ? { kind, god: gods.pop() } : { kind });
  }
  if (s.forceElite || (s.room >= 2 && rand(s) < 0.4)) pick(s, doors).elite = true;
  s.forceElite = false;
  s.doors = doors;
}
export function enter(s, i = 0) {
  if (s.phase !== 'doors' || !s.doors[i]) return false;
  const door = s.doors[i];
  if (door.kind === 'shop') { s.room++; makeShop(s); s.phase = 'shop'; } else startCombat(s, door);
  return true;
}

// ---- Plutus' counting-house
// Items: relic, scroll, offering, nectar, draught, then two urns { t: 'urn', kind, cost } and a libation { t: 'libation', id, cost }.
// A bought urn opens as s.shop.pick = { kind, options }; until pickUrn settles it, nothing else is bought and the shop cannot be left.
function wares(s) {
  return [
    ...sampleRelics(s, 3).map((id) => { const o = offerGood(s, id, false); return { t: 'relic', ...o, cost: relicPrice(id, o.fin) }; }),
    ...sample(s, Object.keys(URNS), 2).map((kind) => ({ t: 'urn', kind, cost: URNS[kind].cost })),
    ((id) => ({ t: 'libation', id, cost: LIBATIONS[id].cost }))(pick(s, Object.keys(LIBATIONS))),
  ];
}
function makeShop(s) {
  const w = wares(s), base = sample(s, s.deck, 1)[0];
  s.shop = { reroll: 5, pick: null, items: [
    ...w.slice(0, 3),
    { t: 'scroll', hand: pick(s, HAND_ORDER.slice(0, 8)), cost: 12 },
    { t: 'offering', card: { r: base.r, s: base.s, enh: pick(s, Object.keys(ENH)) }, cost: 10 },
    { t: 'nectar', cost: 10 }, { t: 'draught', cost: 8 },
    ...w.slice(3),
  ] };
}
function urnOptions(s, kind) {
  if (kind === 'scrolls') return sample(s, HAND_ORDER.slice(0, 8), 3).map((hand) => ({ hand }));
  if (kind === 'goods') return sampleRelics(s, 3, 2).map((id) => offerGood(s, id, true));
  if (kind === 'marks') return sample(s, Object.keys(MARKS), 3).map((mark) => ({ mark }));
  return Array.from({ length: 3 }, () => { const x = rand(s); return { card: { r: 2 + int(s, 13), s: pick(s, SUITS), enh: x < 0.75 ? pick(s, Object.keys(ENH)) : null, mark: x > 0.45 ? pick(s, Object.keys(MARKS)) : null } }; });
}
// arg: the slot to replace for a grave good when full, or the card id to forget for the draught.
export function buy(s, i, arg) {
  const it = s.phase === 'shop' && !s.shop.pick && s.shop.items[i];
  if (!it || it.sold || s.obols < it.cost) return false;
  if (it.t === 'relic') { if (s.relics.includes(it.id)) return false; addRelic(s, it.id, arg || 0, it.fin); } // an urn may have given it meanwhile
  else if (it.t === 'scroll') s.levels[it.hand] = (s.levels[it.hand] || 1) + 1;
  else if (it.t === 'offering') s.deck.push({ id: s.nextId++, ...it.card });
  else if (it.t === 'nectar') { if (s.hp >= s.maxHp) return false; heal(s, 25); }
  else if (it.t === 'draught') { const k = s.deck.findIndex((c) => c.id === arg); if (k < 0 || s.deck.length <= MIN_DECK) return false; s.deck.splice(k, 1); }
  else if (it.t === 'urn') s.shop.pick = { kind: it.kind, options: urnOptions(s, it.kind) };
  else if (it.t === 'libation') { const L = LIBATIONS[it.id], b = (s.buffs ||= []).find((x) => x.id === it.id); if (b) b.rooms += L.rooms; else s.buffs.push({ id: it.id, rooms: L.rooms }); }
  s.obols -= it.cost;
  if (it.t === 'nectar' || it.t === 'draught') it.cost += 4; else it.sold = true;
  return true;
}
// Keeps one thing from an opened urn. i: option index, or -1 to leave it all. arg: the card id to stamp (marks), or the slot to
// replace when five grave goods are carried (goods). False, with the urn still open, for a bad index or card.
export function pickUrn(s, i, arg) {
  const p = s.phase === 'shop' && s.shop && s.shop.pick; if (!p) return false;
  if (i === -1) { s.shop.pick = null; return true; }
  const o = p.options[i]; if (!o) return false;
  if (p.kind === 'cards') s.deck.push({ id: s.nextId++, ...o.card });
  else if (p.kind === 'scrolls') s.levels[o.hand] = (s.levels[o.hand] || 1) + 1;
  else if (p.kind === 'goods') addRelic(s, o.id, arg || 0, o.fin);
  else if (p.kind === 'marks') { const k = s.deck.find((c) => c.id === arg); if (!k) return false; k.mark = o.mark; }
  s.shop.pick = null;
  return true;
}
export function sell(s, i) { const k = s.relics[i]; if (s.phase !== 'shop' || !k) return false; s.obols += Math.floor(relicPrice(k, finOf(s, k)) / 2); if (s.relicFin) delete s.relicFin[k]; s.relics.splice(i, 1); return true; }
// New wares: grave goods, urns and the libation; the rest of the stall stays as it is. Each reroll costs 3 more.
export function rerollShop(s) {
  if (s.phase !== 'shop' || s.shop.pick || s.obols < s.shop.reroll) return false;
  s.obols -= s.shop.reroll; s.shop.reroll += 3;
  const w = wares(s), keep = s.shop.items.filter((it) => !['relic', 'urn', 'libation'].includes(it.t));
  s.shop.items = [...w.slice(0, 3), ...keep, ...w.slice(3)];
  return true;
}
export function leaveShop(s) { if (s.phase !== 'shop' || s.shop.pick) return false; s.shop = null; makeDoors(s); return true; }
