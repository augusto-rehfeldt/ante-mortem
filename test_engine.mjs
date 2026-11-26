// node test_engine.mjs — offline, seeded checks of the rules, plus a bot that plays whole descents.
import { test as nodeTest } from 'node:test';
const test = process.env.AM_NO_TESTS ? () => {} : nodeTest; // tools/tune.mjs borrows the bot without running the suite
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from './engine.mjs';
import { FAVORS, RELICS, FOES, ZONES, GODS, HANDS, RITES, RARITY, FINISHES, ENH, MARKS, URNS, LIBATIONS, NEW_ART_WANTED } from './data.mjs';

const C = (str) => str.split(' ').map((t, i) => { const m = /^(\d+|[JQKA])([SHDC])(\w*)$/.exec(t); return { id: 100 + i, r: { J: 11, Q: 12, K: 13, A: 14 }[m[1]] || +m[1], s: m[2], enh: m[3] || null }; });
const type = (str, gap) => E.evaluate(C(str), gap).type;
const fresh = (seed = 7, opts = {}) => E.newRun(opts.meta || E.newMeta(), { seed, ...opts });
// A fight with a chosen hand against chosen foes.
function fight(s, hand, foes = ['shade']) {
  E.enter(s, 0);
  s.c.hand = C(hand); s.c.swing = 0;
  s.c.foes = foes.map((k) => ({ k, n: k, hp: 1e6, max: 1e6, wind: 0, windMax: FOES[k].wind, dmg: 5, coin: 1, trait: FOES[k].trait || null, boss: !!FOES[k].boss, st: {} }));
  s.c.judge = s.c.sleep = false; s.c.scorch = null; s.c.aegis = 0;
  return s.c;
}
const ids = (c, n) => c.hand.slice(0, n).map((k) => k.id);

test('hand types', () => {
  assert.equal(type('KS'), 'high'); assert.equal(type('KS KH'), 'pair'); assert.equal(type('KS KH 3D 3C 9S'), 'twopair');
  assert.equal(type('KS KH KD'), 'three'); assert.equal(type('5S 6H 7D 8C 9S'), 'straight'); assert.equal(type('AS 2H 3D 4C 5S'), 'straight');
  assert.equal(type('10S JH QD KC AS'), 'straight'); assert.equal(type('QS KH AD 2C 3S'), 'pair'.replace('pair', 'high'));
  assert.equal(type('2S 6S 7S 8S KS'), 'flush'); assert.equal(type('KS KH KD 3C 3S'), 'full'); assert.equal(type('KS KH KD KC 3S'), 'four');
  assert.equal(type('5S 6S 7S 8S 9S'), 'sflush'); assert.equal(type('KS KH KD KC KS'), 'five');
  assert.equal(type('2S 6S 7S 8S KHwine'), 'flush', 'a wine-dark card joins any flush');
  assert.equal(type('5S 6H 8D 9C 10S'), 'high'); assert.equal(type('5S 6H 8D 9C 10S', true), 'straight', "Ariadne's Thread skips one rank");
  assert.deepEqual(E.evaluate(C('KS 9H 9D 2C')).scoring.map((c) => c.r), [9, 9], 'only the pair scores');
});

test('scoring: base, mastery, glazes, grave goods and favors', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C');
  let x = E.score(s, c.hand.slice(0, 2), c.foes[0]);
  assert.deepEqual([x.type, x.might, x.wrath, x.total], ['pair', 12 + 20, 2, 64]);
  s.levels.pair = 3; x = E.score(s, c.hand.slice(0, 2), c.foes[0]);
  assert.deepEqual([x.might, x.wrath], [12 + 24 + 20, 4]);
  s.levels = {}; s.relics = ['collar']; assert.equal(E.score(s, c.hand.slice(2, 5), c.foes[0]).total, (32 + 27) * 3 * 3);
  s.relics = []; s.favors = [{ id: 'z_pass', lvl: 2 }]; assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).wrath, 2 + 8);
  s.favors = []; c.hand[0].enh = 'ember'; c.hand[1].enh = 'bronze'; x = E.score(s, c.hand.slice(0, 2), c.foes[0]);
  assert.deepEqual([x.might, x.xw, x.total], [57, 1.5, 171]);
});

test('playing a hand hurts the target, refills the hand and needs recovery', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C');
  const x = E.play(s, ids(c, 2), 0);
  assert.equal(c.foes[0].hp, 1e6 - x.total); assert.equal(c.hand.length, 8); assert.ok(c.swing > 0);
  assert.equal(E.play(s, ids(c, 1), 0), false, 'still recovering');
  E.step(s, 1.2); assert.ok(E.play(s, ids(c, 1), 0));
  assert.equal(E.play(s, [c.hand[0].id, c.hand[0].id], 0), false, 'no card twice');
});

test('strikes land when the wind-up closes; dash dodges; aegis blocks; charm softens', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C');
  const hp = s.hp; E.step(s, FOES.shade.wind + 0.01); assert.equal(s.hp, hp - 5);
  c.foes[0].wind = FOES.shade.wind - 0.2; assert.ok(E.dash(s)); E.step(s, 0.3); assert.equal(s.hp, hp - 5, 'dodged');
  assert.equal(E.dash(s), false, 'one Dash a fight');
  c.aegis = 1; c.dashT = 0; c.foes[0].wind = FOES.shade.wind; E.step(s, 0.01); assert.equal(s.hp, hp - 5, 'blocked'); assert.equal(c.aegis, 0);
  c.foes[0].st.charm = 5; c.foes[0].wind = FOES.shade.wind; E.step(s, 0.01); assert.equal(s.hp, hp - 5 - 4, 'charmed strike is 30% weaker');
});

test('discards are limited and redraw', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'), n = c.discards;
  assert.ok(E.discard(s, ids(c, 5))); assert.equal(c.hand.length, 8); assert.equal(c.discards, n - 1);
  c.discards = 0; assert.equal(E.discard(s, ids(c, 1)), false);
});

test('clearing a room pays its door, then offers new doors; the zone ends with shop and Warden', () => {
  const s = fresh(11);
  assert.equal(s.doors.length, 3); assert.ok(s.doors.every((d) => d.kind === 'favor'), 'the first doors are all favors');
  const god = s.doors[0].god; E.enter(s, 0);
  for (const f of s.c.foes) f.hp = 1; s.c.swing = 0; while (s.phase === 'combat') { s.c.swing = 0; E.play(s, [s.c.hand[0].id], s.c.foes.findIndex((f) => f.hp > 0)); }
  assert.equal(s.phase, 'reward'); assert.equal(s.rewards[0].god, god); assert.equal(s.rewards[0].options.length, 3);
  const id = s.rewards[0].options[0].id; E.claim(s, 0);
  assert.deepEqual(s.favors, [{ id, lvl: 1 }]); assert.equal(s.phase, 'doors'); assert.equal(s.depth, 1);
  s.room = 4; E.claim; s.rewards = []; s.phase = 'reward'; s.rewards = [{ kind: 'obols', amount: 5, options: [] }]; E.claim(s);
  assert.deepEqual(s.doors, [{ kind: 'shop' }]); E.enter(s, 0); assert.equal(s.phase, 'shop'); E.leaveShop(s);
  assert.equal(s.doors[0].kind, 'boss'); E.enter(s, 0); assert.ok(s.c.foes[0].boss); assert.equal(s.c.foes[0].k, 'minos');
});

test('favors: one per slot, levels, and the slots they change', () => {
  const s = fresh();
  E.takeFavor(s, 'z_play'); E.takeFavor(s, 'p_play'); assert.deepEqual(s.favors.map((f) => f.id), ['p_play'], 'a new play favor replaces the old');
  E.takeFavor(s, 'p_play'); assert.equal(s.favors[0].lvl, 2);
  E.takeFavor(s, 'z_pass'); E.takeFavor(s, 'a_pass'); assert.equal(s.favors.length, 3); assert.equal(E.mods(s).hand, 9);
  E.takeFavor(s, 't_disc'); assert.equal(E.mods(s).discards, 4);
  E.takeFavor(s, 'd_pass'); assert.equal(s.deck.filter((c) => c.enh === 'wine').length, 6);
});

test('favor effects in a fight', () => {
  let s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C', ['shade', 'shade']);
  s.favors = [{ id: 'z_play', lvl: 1 }]; let x = E.play(s, ids(c, 2), 0);
  assert.equal(c.foes[1].hp, 1e6 - Math.round(x.total * 0.35), 'thunderclap arcs');
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'r_dash', lvl: 1 }, { id: 't_dash', lvl: 1 }];
  s.favors = [{ id: 'r_dash', lvl: 1 }]; c.swing = 0; c.dashes = 1; assert.ok(E.dash(s)); assert.ok(c.swing > 0, 'a Dash takes the turn'); E.step(s, c.swing); x = E.play(s, ids(c, 2), 0); assert.equal(x.xw, 2); E.step(s, 2); assert.equal(E.play(s, ids(c, 1), 0).xw, 1, 'the rush is spent');
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'r_play', lvl: 1 }]; x = E.play(s, ids(c, 2), 0);
  const before = c.foes[0].hp; E.step(s, 1); assert.ok(before - c.foes[0].hp >= Math.floor(x.total * 0.07) - 1, 'the wound bleeds');
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'z_call', lvl: 1 }];
  assert.equal(E.call(s), false, 'the call needs a full gauge'); s.gauge = 100; assert.ok(E.call(s)); assert.equal(s.gauge, 0); assert.ok(c.foes[0].hp < 1e6);
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'p_disc', lvl: 1 }]; c.foes[0].wind = 2; E.discard(s, ids(c, 4)); assert.ok(c.foes[0].wind < 2);
});

test('Wardens bend the rules', () => {
  let s = fresh(), c = fight(s, 'KS KH QS QH 9S 2H 3D 5C'); c.judge = true;
  const a = E.play(s, ids(c, 2), 0); E.step(s, 0.01); c.swing = 0; c.hand = C('QS QH 4D'); const b = E.play(s, ids(c, 2), 0);
  assert.equal(a.xw, 1); assert.equal(b.xw, 0.5, 'Minos halves a repeated hand type');
  s = fresh(); c = fight(s, 'KS KH 9D'); c.scorch = 'S'; assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).might, 12 + 10, 'the scorched suit adds no might');
  c.wheelT = 0.1; E.step(s, 0.2); assert.notEqual(c.scorch, 'S', 'the wheel turns');
  s = fresh(3); E.enter(s, 0); s.c.sleep = true; s.c.foes.forEach((f) => { f.hp = 1e6; }); for (let i = 0; i < 6; i++) { s.c.swing = 0; E.play(s, s.c.hand.slice(0, 5).map((k) => k.id)); }
  assert.ok(s.c.hand.some((k) => k.down), 'Hypnos deals cards face down');
  s = fresh(); c = fight(s, 'KS KH 9D', ['hades']); c.foes[0].hp = c.foes[0].max = 100; c.foes[0].trait = 'house'; s.obols = 12;
  c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(s.obols, 7, 'the House collects');
  s.levels.pair = 1; E.play(s, ids(c, 2), 0); assert.ok(c.phase2); assert.equal(c.foes.length, 3, 'he calls his oathbreakers');
});

test('foe traits', () => {
  for (const [k, check] of [['lampad', (s, c) => c.hand.some((x) => x.lock > 0)], ['oneiros', (s, c) => c.hand.some((x) => x.down)], ['tantalus', (s, c) => c.hand.find((x) => x.r === 13).lock > 0], ['danaid', (s, c) => c.discards === E.mods(s).discards - 1]]) {
    const s = fresh(), c = fight(s, 'KS 8H 9D 9C 9S 2H 3D 5C', [k]); c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.ok(check(s, c), k);
  }
  const s = fresh(), c = fight(s, 'KS 8H', ['empusa']); c.foes[0].hp = 500; c.foes[0].max = 1000; c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(c.foes[0].hp, 580);
  c.hand[0].lock = 3; assert.equal(E.play(s, [c.hand[0].id]), false, 'a locked card cannot be played');
});

test('shop: buy, the five-slot limit, sell, forget a card', () => {
  const s = fresh(5); s.room = 4; s.phase = 'reward'; s.rewards = [{ kind: 'obols', amount: 500, options: [] }]; E.claim(s); E.enter(s, 0);
  const it = s.shop.items; assert.equal(it.filter((x) => x.t === 'relic').length, 3);
  assert.ok(E.buy(s, 0)); assert.equal(E.buy(s, 0), false, 'sold'); assert.deepEqual(s.relics, [it[0].id]);
  s.relics = ['fare', 'seeds', 'pebble', 'thread', it[0].id]; E.buy(s, 1, 2); assert.equal(s.relics[2], it[1].id); assert.equal(s.relics.length, 5);
  const n = s.deck.length, o = s.obols; assert.ok(E.buy(s, it.findIndex((x) => x.t === 'draught'), s.deck[0].id)); assert.equal(s.deck.length, n - 1);
  assert.ok(E.buy(s, it.findIndex((x) => x.t === 'offering'))); assert.equal(s.deck.length, n); assert.ok(s.obols < o);
  assert.equal(E.buy(s, it.findIndex((x) => x.t === 'nectar')), false, 'no nectar at full life');
  const before = s.obols; E.sell(s, 0); assert.equal(s.obols, before + Math.floor(RELICS.fare.cost / 2)); assert.equal(s.relics.length, 4);
  s.obols = 0; assert.equal(E.buy(s, 2), false, 'cannot afford');
});

test('rites, decks, second wind and the end of a descent', () => {
  const meta = E.newMeta(); meta.ostraka = 500;
  for (const id of ['vigor', 'wind', 'purse', 'discard', 'hand', 'dash']) assert.ok(E.buyRite(meta, id), id);
  assert.equal(meta.ostraka, 500 - 10 - 40 - 10 - 30 - 100 - 60);
  assert.ok(E.buyDeck(meta, 'soldier')); assert.equal(E.buyDeck(meta, 'soldier'), false);
  let s = E.newRun(meta, { seed: 2 }); assert.deepEqual([s.maxHp, s.obols, s.secondWind], [78, 10, 1]);
  const m = E.mods(s); assert.deepEqual([m.hand, m.discards, m.dashes], [9, 4, 2]);
  const c = fight(s, 'KS'); c.foes[0].dmg = 999; c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01);
  assert.equal(s.phase, 'combat'); assert.equal(s.hp, Math.ceil(78 * 0.4), 'second wind');
  c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(s.phase, 'dead');
  s.depth = 7; s.stats.wardens = 1; const o = meta.ostraka; assert.equal(E.endRun(meta, s), 24); assert.equal(E.endRun(meta, s), 0, 'counted once'); assert.equal(meta.ostraka, o + 24);
  s = E.newRun(meta, { seed: 2, deck: 'soldier' }); assert.equal(s.deck.length, 40); assert.deepEqual(s.relics, ['bident']);
  s = E.newRun(meta, { seed: 2, deck: 'poet' }); assert.equal(s.deck.filter((k) => k.enh === 'wine').length, 8);
  for (const id in RITES) assert.equal(RITES[id].cost.length, RITES[id].max, id);
});

// ---- a bot that plays the way a decent player would
// Fights are in turns: the bot acts whenever it is its turn. dashP: how often it remembers to dash before a strike.
export function bot(seed, meta = E.newMeta(), opts = {}, trace = null, { dashP = 0.8 } = {}) {
  const s = E.newRun(meta, { seed, ...opts });
  let guard = 0;
  while (s.phase !== 'dead' && s.phase !== 'won') {
    assert.ok(++guard < 400000, 'the descent ends');
    s.ev.length = 0;
    if (s.phase === 'doors') { if (trace) trace.push([s.depth, Math.round(s.power), s.hp, s.stats.hands, s.stats.time]); const i = s.doors.findIndex((d) => d.kind === 'spring'); E.enter(s, s.hp < s.maxHp * 0.5 && i >= 0 ? i : E.int(s, s.doors.length)); }
    else if (s.phase === 'reward') E.claim(s, 0, 0);
    else if (s.phase === 'shop') {
      s.shop.items.forEach((it, i) => {
        if (it.t === 'urn') { if (E.buy(s, i)) E.pickUrn(s, it.kind === 'goods' && E.relicSlots(s) >= 5 ? -1 : 0, it.kind === 'marks' ? s.deck[0].id : 0) || E.pickUrn(s, -1); } // keeps the first thing in an urn
        else if (it.t === 'nectar' ? s.hp < s.maxHp * 0.6 : it.t === 'relic' ? E.relicSlots(s) < 5 || it.fin === 'unburied' : it.t === 'scroll' || it.t === 'libation') E.buy(s, i);
      });
      E.leaveShop(s);
    } else {
      const c = s.c;
      if (c.swing > 0) { E.step(s, 0.05); continue; } // the dead move until the next turn
      let ti = 0; c.foes.forEach((f, i) => { if (f.hp > 0 && (c.foes[ti].hp <= 0 || f.windMax - f.wind < c.foes[ti].windMax - c.foes[ti].wind)) ti = i; });
      { const nx = E.timeline(s).find((x) => x.who !== 'you'); // the one Dash is kept for a strike that would land before the next hand is done, once hurt or facing a Warden
      if (c.dashes > 0 && c.swing <= 0 && !c.aegis && nx && nx.t <= E.handCost(s, 5) && !(c.foes[nx.who].st.miss > 0) && (s.hp < s.maxHp * 0.6 || c.foes[nx.who].boss) && E.rand(s) < dashP && E.dash(s)) continue; }
      if (s.gauge >= 100) E.call(s, ti);
      const b = s.phase === 'combat' && E.bestHand(s, ti);
      if (b) {
        const weak = ['high', 'pair'].includes(b.type) && b.total < c.foes[ti].hp;
        const junk = weak && c.discards > 0 ? c.hand.filter((k) => !b.scoring.includes(k) && !(k.lock > 0)).sort((x, y) => x.r - y.r).slice(0, 5) : [];
        if (junk.length) E.discard(s, junk.map((k) => k.id));
        else { assert.ok(Number.isFinite(b.total), 'finite damage'); E.play(s, b.cards.map((k) => k.id), ti); }
      }
    }
  }
  return s;
}

// ---- grave-good rarity, new goods, glazes, marks, urns, libations, interest
const clear = (s) => { for (const f of s.c.foes) f.hp = Math.min(f.hp, 1); while (s.phase === 'combat') { s.c.swing = 0; E.play(s, [s.c.hand[0].id], s.c.foes.findIndex((f) => f.hp > 0)); } };
const shop = (seed, obols = 500) => { const s = fresh(seed); s.room = 4; s.phase = 'reward'; s.rewards = [{ kind: 'obols', amount: obols, options: [] }]; E.claim(s); E.enter(s, 0); return s; };

test('grave goods: rarity is weighted and seeded, deeper rivers lean to better tiers, cost follows tier', () => {
  for (const [k, r] of Object.entries(RELICS)) { assert.ok(RARITY[r.rare], k); assert.equal(r.cost, RARITY[r.rare].cost, k); }
  const count = (zone, boost = 0) => { const s = fresh(3), n = { common: 0, fine: 0, rare: 0, storied: 0 }; s.zone = zone; for (let i = 0; i < 4000; i++) n[RELICS[E.sampleRelics(s, 1, boost)[0]].rare]++; return n; };
  const z0 = count(0), z3 = count(3), urn = count(0, 2);
  assert.ok(z0.common > z0.fine && z0.fine > z0.rare && z0.rare > z0.storied && z0.storied > 0, JSON.stringify(z0));
  assert.ok(z0.storied < 4000 * 0.04, 'storied goods are very seldom: ' + z0.storied);
  assert.ok(z3.common < z0.common && z3.rare > z0.rare && z3.storied > z0.storied, 'deeper rivers lean to better goods ' + JSON.stringify(z3));
  assert.ok(urn.rare > z0.rare && urn.storied > z0.storied, 'a grave urn rolls better');
  assert.deepEqual(E.sampleRelics(fresh(9), 3), E.sampleRelics(fresh(9), 3), 'seeded');
  const s = fresh(); s.relics = ['fare', 'seeds']; const o = E.sampleRelics(s, 3); assert.equal(new Set(o).size, 3); assert.ok(!o.some((k) => s.relics.includes(k)));
  s.relics = Object.keys(RELICS).slice(0, -2); assert.equal(E.sampleRelics(s, 3).length, 2, 'only what is left is offered');
  const sh = shop(5); for (const it of sh.shop.items.filter((x) => x.t === 'relic')) assert.equal(it.cost, E.relicPrice(it.id, it.fin), 'tier price plus the finish');
  const b = sh.obols; E.sell(sh, 0); sh.relics = ['lantern']; E.sell(sh, 0); assert.equal(sh.obols, b + RARITY.storied.cost / 2, 'sold for half');
});

test('new grave goods', () => {
  let s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C');
  const sc = (n, from = 0) => E.score(s, c.hand.slice(from, from + n), c.foes[0]), base = sc(2);
  s.relics = ['myrtle']; assert.equal(sc(2).wrath, base.wrath + 2, 'one scoring heart');
  s.relics = ['tablet']; assert.equal(sc(2).wrath, base.wrath + 9, 'three low cards held');
  s.relics = ['reed']; assert.equal(sc(2).xw, 1.75); assert.equal(sc(3, 2).xw, 1, 'three cards are too many');
  s.relics = ['scales']; let x = sc(5); assert.equal(x.type, 'full'); s.relics = []; assert.deepEqual([x.might - sc(5).might, x.wrath - sc(5).wrath], [60, 4]);
  s.relics = ['tithe']; s.obols = 35; assert.equal(sc(1).xw, 1.3); assert.equal(RELICS.tithe.now(s), '×1.3 Wrath'); s.obols = 900; assert.equal(sc(1).xw, 2, 'capped');
  s.relics = ['clepsydra']; c.foes[0].wind = 0; assert.equal(sc(1).xw, 1.5); c.foes[0].wind = c.foes[0].windMax * 0.6; assert.equal(sc(1).xw, 1, 'a foe past halfway');
  c.hand = C('KS 9H 4D 2C 7S 8S'); s.relics = ['iris']; assert.equal(sc(4).xw, 2, 'four suits shown'); assert.equal(E.score(s, [c.hand[0], c.hand[1], c.hand[2], c.hand[4]], c.foes[0]).xw, 1);
  c.hand[4].enh = 'wine'; assert.equal(E.score(s, [c.hand[0], c.hand[1], c.hand[2], c.hand[4]], c.foes[0]).xw, 2, 'wine-dark fills a missing suit');
  // debt: Might for coin
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.relics = ['debt']; s.obols = 3; assert.equal(sc(2).might, base.might + 30); E.play(s, ids(c, 2), 0); assert.equal(s.obols, 2);
  s.obols = 0; c.swing = 0; E.play(s, ids(c, 1), 0); assert.equal(s.obols, 0, 'an empty purse pays nothing');
  // oar grows with pairs and shows it
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.relics = ['oar']; E.play(s, ids(c, 2), 0); c.swing = 0; c.hand = C('QS QH 7D 7C 4S'); E.play(s, ids(c, 4), 0);
  assert.equal(s.relicData.oar, 8); assert.equal(RELICS.oar.now(s), '+8 Might'); c.swing = 0; c.hand = C('QS QH'); assert.equal(sc(2).might, 12 + 20 + 8);
  // ledger and cairn grow as rooms are cleared and foes fall
  s = fresh(); fight(s, 'KS KH 9D', ['shade', 'shade']); s.relics = ['ledger', 'cairn']; clear(s);
  assert.equal(s.relicData.ledger, 1); assert.equal(s.relicData.cairn, 2); assert.equal(RELICS.cairn.now(s), '×1.06 Wrath'); assert.equal(RELICS.ledger.now(s), '+1 Wrath');
  c = fight(s, 'KS KH'); x = sc(2); assert.equal(x.wrath, 2 + 1); assert.ok(Math.abs(x.xw - 1.06) < 1e-9);
  s.phase = 'shop'; s.shop = { items: [{ t: 'relic', id: 'ledger', cost: 1 }], reroll: 5 }; s.relics = []; s.obols = 5; assert.ok(E.buy(s, 0)); assert.equal(s.relicData.ledger, undefined, 'taken again, it starts over');
  // sandal: dodged strikes feed later hands this room
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.relics = ['sandal']; c.foes[0].wind = c.foes[0].windMax - 0.1; E.dash(s); E.step(s, 0.2);
  assert.equal(c.sandal, 2); assert.equal(sc(2).wrath, base.wrath + 2); assert.equal(RELICS.sandal.now(s), '+2 Wrath this room');
  // fetter halves the later blows of a run; helm makes every third landing blow miss
  s = fresh(); c = fight(s, 'KS KH', ['spartos']); s.relics = ['fetter']; let hp = s.hp; c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(hp - s.hp, 5 + 3);
  s = fresh(); c = fight(s, 'KS KH'); s.relics = ['helm']; hp = s.hp; for (let i = 0; i < 3; i++) { c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); }
  assert.equal(hp - s.hp, 10, 'the third blow missed'); assert.ok(s.ev.some((e) => e.t === 'miss')); assert.equal(RELICS.helm.now(s), '3 blows to the next miss');
  // pyre burns the foe nearest to striking on a discard
  s = fresh(); c = fight(s, 'KS KH 9D 9C', ['shade', 'shade']); s.relics = ['pyre']; c.foes[1].wind = c.foes[1].windMax - 0.5; E.discard(s, ids(c, 2));
  assert.equal(c.foes[0].hp, 1e6); assert.equal(1e6 - c.foes[1].hp, Math.round(s.power * 0.16));
});

test('new glazes: Iron, Obsidian, Salt, Asphodel, from every source', () => {
  let s = fresh(), c = fight(s, 'KSiron KH 9D 9C 9S 2H 3D 5C'); assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).might, 12 + 20 + 8 * 6, 'iron: +8 per held card');
  s = fresh(); c = fight(s, 'KSobsidian KH 9D 9C'); let x = E.score(s, c.hand.slice(0, 2), c.foes[0]); assert.equal(x.xw, 2); let hp = s.hp;
  E.play(s, ids(c, 2), 0); assert.equal(s.hp, hp - 3); assert.ok(s.ev.some((e) => e.t === 'toll' && e.n === 3));
  s.hp = 2; c.swing = 0; c.hand = C('KSobsidian KH'); E.play(s, ids(c, 2), 0); assert.equal(s.hp, 1, 'never the last point of Life');
  s = fresh(); c = fight(s, 'KSsalt KH 9D 9C'); assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).might, 12 + 30, 'salt scores twice in a small hand');
  assert.equal(E.score(s, c.hand.slice(0, 4), c.foes[0]).might, 22 + 38, 'but not in a hand of four');
  s = fresh(); c = fight(s, 'KSasphodel KH 9D 9C'); const id = c.hand[0].id; E.play(s, ids(c, 2), 0);
  assert.ok(c.hand.some((k) => k.id === id), 'asphodel springs back'); assert.ok(!c.disc.some((k) => k.id === id)); assert.ok(s.ev.some((e) => e.t === 'return'));
  c.swing = 0; E.play(s, [id], 0); assert.ok(c.disc.some((k) => k.id === id), 'only once a room');
  // the kiln, the offering and the Poet's deck can all produce them
  const kiln = new Set(), offer = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const k = fresh(seed); k.doors = [{ kind: 'forge' }]; E.enter(k, 0); clear(k); for (const o of k.rewards[0].options) kiln.add(o.enh);
    offer.add(shop(seed).shop.items.find((it) => it.t === 'offering').card.enh);
  }
  for (const e of ['iron', 'obsidian', 'salt', 'asphodel']) { assert.ok(ENH[e], e); assert.ok(kiln.has(e), 'kiln ' + e); assert.ok(offer.has(e), 'offering ' + e); }
  assert.equal(fresh(1, { deck: 'poet' }).deck.filter((k) => k.enh === 'asphodel').length, 1);
});

test('marks: Owl, Coin, Poppy, Spindle', () => {
  let s = fresh(), c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C');
  c.hand[0].mark = 'owl'; assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).might, 12 + 30, 'owl scores twice');
  c.hand[0].enh = 'salt'; assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).might, 12 + 40, 'salt and owl stack');
  c.hand[0].enh = null; c.hand[0].mark = 'coin'; const o = s.obols; E.play(s, ids(c, 2), 0); assert.equal(s.obols, o + 3);
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.hp = 50; c.hand[2].mark = 'poppy'; c.hand[3].mark = 'poppy'; E.discard(s, [c.hand[2].id, c.hand[3].id]); assert.equal(s.hp, 54);
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S'); c.hand[3].mark = 'spindle'; const m = s.maxHp, h = s.hp; clear(s); assert.equal(s.maxHp, m + 1); assert.equal(s.hp, h + 1); assert.ok(s.ev.some((e) => e.t === 'spindle'));
  s = fresh(); s.deck[0].mark = 'owl'; E.enter(s, 0); assert.equal([...s.c.draw, ...s.c.hand].find((k) => k.id === s.deck[0].id).mark, 'owl', 'marks go into every room');
  assert.deepEqual(Object.keys(MARKS), ['owl', 'coin', 'poppy', 'spindle']);
});

test('shop urns: open, pick, skip, full slots; the shop waits for the choice', () => {
  const s = shop(5), it = s.shop.items;
  assert.equal(it.filter((x) => x.t === 'urn').length, 2); assert.equal(it.filter((x) => x.t === 'libation').length, 1);
  const open = (kind) => { s.shop.items.push({ t: 'urn', kind, cost: URNS[kind].cost }); const o = s.obols; assert.ok(E.buy(s, s.shop.items.length - 1)); assert.equal(s.obols, o - URNS[kind].cost); assert.equal(s.shop.pick.kind, kind); assert.equal(s.shop.pick.options.length, 3); return s.shop.pick; };
  let p = open('cards'); assert.ok(p.options.every((o) => o.card.enh || o.card.mark));
  assert.equal(E.buy(s, 0), false); assert.equal(E.rerollShop(s), false); assert.equal(E.leaveShop(s), false, 'the urn is still open');
  assert.equal(E.pickUrn(s, 7), false); assert.ok(s.shop.pick, 'a bad choice keeps it open');
  const n = s.deck.length, want = p.options[1].card; assert.ok(E.pickUrn(s, 1)); assert.equal(s.deck.length, n + 1); assert.equal(s.shop.pick, null);
  const got = s.deck[s.deck.length - 1]; assert.deepEqual([got.r, got.s, got.enh, got.mark], [want.r, want.s, want.enh, want.mark]);
  p = open('scrolls'); const hand = p.options[0].hand, lvl = s.levels[hand] || 1; assert.ok(E.pickUrn(s, 0)); assert.equal(s.levels[hand], lvl + 1);
  p = open('marks'); assert.equal(E.pickUrn(s, 0, -99), false, 'no such card'); assert.ok(E.pickUrn(s, 0, s.deck[3].id)); assert.equal(s.deck[3].mark, p.options[0].mark);
  s.relics = ['fare', 'seeds', 'pebble', 'thread', 'collar']; p = open('goods'); assert.ok(p.options.every((o) => RELICS[o.id] && !s.relics.includes(o.id)));
  assert.ok(E.pickUrn(s, 0, 2)); assert.equal(s.relics[2], p.options[0].id); assert.equal(s.relics.length, 5, 'full slots: the chosen slot is replaced');
  open('cards'); const n2 = s.deck.length; assert.ok(E.pickUrn(s, -1)); assert.equal(s.deck.length, n2, 'skipped'); assert.equal(s.shop.pick, null);
  assert.equal(E.pickUrn(s, 0), false, 'nothing open');
  const ob = s.obols, rr = s.shop.reroll, keep = s.shop.items.filter((x) => ['scroll', 'offering', 'nectar', 'draught'].includes(x.t));
  assert.ok(E.rerollShop(s)); assert.equal(s.obols, ob - rr); assert.equal(s.shop.reroll, rr + 3, 'rerolls still grow dearer');
  assert.deepEqual(s.shop.items.filter((x) => ['scroll', 'offering', 'nectar', 'draught'].includes(x.t)), keep, 'only goods, urns and the libation change');
  assert.deepEqual(s.shop.items.map((x) => x.t), ['relic', 'relic', 'relic', 'scroll', 'offering', 'nectar', 'draught', 'urn', 'urn', 'libation']);
  assert.ok(E.leaveShop(s));
});

test('libations: bought, applied, counted down by rooms cleared', () => {
  const s = shop(5); s.relics = [];
  const add = (id) => { s.shop.items.push({ t: 'libation', id, cost: LIBATIONS[id].cost }); assert.ok(E.buy(s, s.shop.items.length - 1), id); };
  const m0 = E.mods(s); for (const id of ['honey', 'kykeon', 'ram', 'styx', 'unmixed']) add(id);
  const m1 = E.mods(s); assert.deepEqual([m1.hand, m1.discards], [m0.hand + 1, m0.discards + 1]); assert.ok(Math.abs(m1.swing - Math.max(0.35, m0.swing * 0.8)) < 1e-9);
  add('ram'); assert.deepEqual(s.buffs, [{ id: 'honey', rooms: 3 }, { id: 'kykeon', rooms: 3 }, { id: 'ram', rooms: 4 }, { id: 'styx', rooms: 3 }, { id: 'unmixed', rooms: 2 }], 'a second cup lasts longer');
  s.buffs.find((b) => b.id === 'ram').rooms = 2;
  E.leaveShop(s); E.enter(s, 0); assert.equal(s.c.aegis, 1, 'the first strike is blocked'); assert.equal(s.c.discards, m1.discards); assert.equal(s.c.hand.length, m1.hand);
  const x = E.score(s, s.c.hand.slice(0, 1), s.c.foes[0]); assert.ok(Math.abs(x.xw - 1.3) < 1e-9, String(x.xw)); assert.ok(x.notes.some((n) => n.n === "Ram's Blood"));
  clear(s); assert.deepEqual(s.buffs.map((b) => b.rooms), [2, 2, 1, 2, 1]);
  const again = () => { s.phase = 'doors'; s.doors = [{ kind: 'obols' }]; E.enter(s, 0); clear(s); };
  again(); assert.deepEqual(s.buffs.map((b) => b.id), ['honey', 'kykeon', 'styx']); assert.ok(s.ev.some((e) => e.t === 'spent' && e.id === 'ram'));
  again(); assert.deepEqual(s.buffs, []); s.relics = []; const m2 = E.mods(s); assert.deepEqual([m2.hand, m2.discards, m2.swing], [m0.hand, m0.discards, m0.swing]);
});

test('interest: +1 obol per 5 held when a room is cleared, at most 5', () => {
  for (const [held, n] of [[4, 0], [12, 2], [24, 4], [100, 5]]) {
    const s = fresh(); fight(s, 'KS KH'); s.c.foes[0].coin = 0; s.obols = held; clear(s);
    assert.equal(s.obols, held + n, 'held ' + held); const e = s.ev.find((x) => x.t === 'interest'); assert.deepEqual(e && e.n, n || undefined);
  }
});

test('a descent saved before rarity, marks, urns and libations still loads and plays', () => {
  const s = fresh(21); E.enter(s, 0); E.step(s, 1);
  const old = JSON.parse(JSON.stringify(s)); delete old.buffs; delete old.relicData; for (const k of [...old.deck, ...old.c.hand, ...old.c.draw]) delete k.mark;
  old.relics = ['ledger', 'oar', 'cairn', 'tithe', 'helm'];
  for (const k of old.relics) if (RELICS[k].now) assert.equal(typeof RELICS[k].now(old), 'string');
  assert.ok(E.mods(old).hand >= 4); for (let i = 0; i < 40 && old.phase === 'combat'; i++) { old.c.swing = 0; E.play(old, [old.c.hand[0].id], old.c.foes.findIndex((f) => f.hp > 0)); E.step(old, 0.5); }
  if (old.phase === 'combat') clear(old);
  assert.equal(old.phase, 'reward'); assert.equal(old.relicData.ledger, 1);
  const sh = shop(8), o = JSON.parse(JSON.stringify(sh)); delete o.buffs; delete o.relicData; delete o.shop.pick; o.shop.items = o.shop.items.filter((it) => it.t !== 'urn' && it.t !== 'libation');
  assert.ok(E.buy(o, 0)); assert.ok(E.rerollShop(o)); assert.equal(o.shop.items.filter((it) => it.t === 'urn').length, 2, 'an old shop gains urns on a reroll');
  const li = o.shop.items.findIndex((it) => it.t === 'libation'); assert.ok(E.buy(o, li)); assert.equal(o.buffs.length, 1); assert.ok(E.leaveShop(o));
});

test('a descent is deterministic and survives a JSON round trip', () => {
  const a = bot(42), b = bot(42);
  assert.deepEqual(a, b);
  const s = fresh(9); E.enter(s, 0); E.step(s, 1); const t = JSON.parse(JSON.stringify(s));
  for (const x of [s, t]) { E.play(x, [x.c.hand[0].id], 0); E.step(x, 3); E.dash(x); E.step(x, 3); }
  assert.deepEqual(JSON.parse(JSON.stringify(s)), t);
});

test('critic findings stay fixed', () => {
  // a god with nothing left to teach, or a fully glazed deck, pays a purse instead of an empty choice
  let s = fresh(11); const god = s.doors[0].god; for (const id in FAVORS) if (FAVORS[id].god === god) s.favors.push({ id, lvl: 3 });
  E.enter(s, 0); for (const f of s.c.foes) f.hp = 1; while (s.phase === 'combat') { s.c.swing = 0; E.play(s, [s.c.hand[0].id], s.c.foes.findIndex((f) => f.hp > 0)); }
  assert.equal(s.rewards[0].kind, 'obols'); const o = s.obols; assert.ok(E.claim(s, 0)); assert.ok(s.obols > o);
  // a wound drains away instead of being refreshed for ever
  s = fresh(); let c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'r_play', lvl: 1 }]; E.play(s, ids(c, 2), 0); s.favors = [];
  for (let i = 0; i < 200; i++) E.step(s, 0.1); assert.ok(!(c.foes[0].st.bleed > 0), 'the bleed ends');
  // a dash can never cover its own recharge
  s = fresh(); s.favors = [{ id: 'm_dash', lvl: 3 }]; s.relics = ['shawl']; s.base.dashes = 1; const m = E.mods(s); assert.equal(m.dashes, 4, JSON.stringify(m));
  // Quick Hands rewards tempo; Swift Hand makes hands strike twice
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'm_pass', lvl: 1 }];
  assert.equal(E.play(s, ids(c, 1), 0).xw, 1); E.step(s, 1.5); assert.equal(E.score(s, c.hand.slice(0, 1), c.foes[0]).xw, 1.5); E.step(s, 12); assert.ok(c.struck); assert.equal(E.score(s, c.hand.slice(0, 1), c.foes[0]).xw, 1, 'too slow');
  s = fresh(); c = fight(s, 'KS KH 9D 9C 9S 2H 3D 5C'); s.favors = [{ id: 'm_call', lvl: 1 }]; s.gauge = 100; E.call(s); const x = E.play(s, ids(c, 2), 0); assert.equal(c.foes[0].hp, 1e6 - 2 * x.total);
  // the House hits harder when the purse is empty
  s = fresh(); c = fight(s, 'KS', ['hades']); c.foes[0].trait = 'house'; s.obols = 2; const hp = s.hp; c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(hp - s.hp, 8); assert.equal(s.obols, 0);
  // every Warden turns at half health; Minos' sentence becomes a quarter
  s = fresh(); c = fight(s, 'KS KH QS QH 9S 2H 3D 5C', ['minos']); c.judge = true; c.foes[0].hp = c.foes[0].max = 100; const w = c.foes[0].windMax;
  E.play(s, ids(c, 2), 0); assert.ok(c.phase2); assert.ok(c.foes[0].windMax < w); c.swing = 0; c.hand = C('QS QH 4D'); assert.equal(E.play(s, ids(c, 2), 0).xw, 0.25);
  // the score explains itself
  s = fresh(); c = fight(s, 'KS KH 9D'); s.relics = ['bloom']; assert.deepEqual(E.score(s, c.hand.slice(0, 2), c.foes[0]).notes, [{ n: 'Asphodel Bloom', m: 40, w: 0, x: 1 }]);
  // stakes are capped and pay more
  const meta = E.newMeta(); meta.stakeMax = 5; s = E.newRun(meta, { seed: 1, stake: 5 }); s.phase = 'won'; s.depth = 20; s.stats.wardens = 4;
  assert.equal(E.endRun(meta, s), (40 + 40 + 40) * 3.5); assert.equal(meta.stakeMax, 5);
});

test('a hand split between several foes', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 4C'); while (c.foes.length < 3) c.foes.push({ ...c.foes[0], st: { ...c.foes[0].st } });
  c.foes.forEach((f) => { f.hp = f.max = 100000; });
  const one = E.score(s, c.hand.slice(0, 2), c.foes[0]).total, ctx = E.play(s, c.hand.slice(0, 2).map((k) => k.id), [0, 2, 2, 9]);
  assert.equal(ctx.total, one); const share = Math.round(one / 2);
  assert.deepEqual(c.foes.map((f) => 100000 - f.hp), [share, 0, share], 'each chosen foe takes an equal share, the rest none');
  assert.equal(s.ev.find((e) => e.t === 'play').split, 2);
});

test('a split hand scores each foe on its own, and a good cannot be owned twice', () => {
  const s = fresh(), c = fight(s, 'KS KH 9D 4C'); c.foes.push({ ...c.foes[0], st: {} }); c.foes.forEach((f) => { f.max = 100000; f.hp = 100000; }); c.foes[0].hp = 40000; s.relics.push('tooth');
  const a = E.score(s, c.hand.slice(0, 2), c.foes[0]).total, b = E.score(s, c.hand.slice(0, 2), c.foes[1]).total; assert.ok(a > b, "the Hound's Tooth bites the wounded foe only");
  E.play(s, c.hand.slice(0, 2).map((k) => k.id), [0, 1]);
  assert.equal(40000 - c.foes[0].hp, Math.round(a / 2)); assert.equal(100000 - c.foes[1].hp, Math.round(b / 2));
  const s2 = fresh(7); s2.phase = 'shop'; s2.obols = 99; s2.relics = ['fare']; s2.shop = { reroll: 5, pick: null, items: [{ t: 'relic', id: 'fare', cost: 18 }] };
  assert.equal(E.buy(s2, 0), false); assert.equal(s2.obols, 99);
});

test('a patron and a wager', () => {
  // the first favor claimed makes its god the patron, with boon and bane; later gods do not replace it
  let s = fresh(3); s.phase = 'reward'; s.rewards = [{ kind: 'favor', god: 'hermes', options: [{ id: 'm_disc', lvl: 1 }] }, { kind: 'favor', god: 'zeus', options: [{ id: 'z_pass', lvl: 1 }] }];
  const hp = s.maxHp, ob = s.obols, sw = E.mods(s).swing; E.claim(s, 0);
  assert.equal(s.patron, 'hermes'); assert.equal(s.maxHp, hp - 10); assert.equal(s.obols, ob + 15); assert.ok(Math.abs(E.mods(s).swing - sw * 0.8) < 1e-9);
  E.claim(s, 0); assert.equal(s.patron, 'hermes'); assert.equal(s.maxHp, hp - 10);
  s = fresh(); let c = fight(s, 'KS KH 9D'); s.patron = 'ares'; assert.equal(E.score(s, c.hand.slice(0, 2), c.foes[0]).xw, 1.2);
  const d = c.foes[0].dmg, h0 = s.hp; c.foes[0].wind = c.foes[0].windMax; E.step(s, 0.01); assert.equal(h0 - s.hp, d + 2, 'the bane of Ares');
  // a wager is a trade, struck through the reward
  s = fresh(5); s.phase = 'reward'; s.stats.count = { flush: 4, pair: 2 }; s.rewards = [{ kind: 'wager', options: [{ id: 'echo', hand: 'flush' }] }];
  const dis = E.mods(s).discards; E.claim(s, 0); assert.equal(s.levels.flush, 3); assert.equal(E.mods(s).discards, dis - 1); assert.equal(s.phase, 'doors');
  s.base.discards = -9; s.doors = [{ kind: 'wager' }]; E.enter(s, 0); s.c.foes.forEach((f) => { f.hp = 0; }); E.play(s, [s.c.hand[0].id]); if (s.phase === 'reward' && s.rewards[0].kind === 'wager') assert.ok(!s.rewards[0].options.some((o) => o.id === 'echo'), 'no Echo without a discard to pay'); s.phase = 'reward'; s.rewards = [{ kind: 'wager', options: [{ id: 'blood' }] }];
  const o2 = s.obols, h2 = s.hp; E.claim(s, 0); assert.equal(s.obols, o2 + 45); assert.equal(s.hp, h2 - 8); assert.equal(s.phase, 'doors');
});

test('grave goods score left to right and can be reordered', () => {
  const s = fresh(), c = fight(s, 'KS KH KD 4C 2S'), hand = c.hand.slice(0, 3), sc = () => E.score(s, hand, c.foes[0]);
  s.relics = []; const base = sc();
  s.relics = ['fruit', 'collar']; const a = sc(); s.relics = ['collar', 'fruit']; const b = sc();
  assert.equal(a.total, Math.floor(base.might * (base.wrath + 12) * 3)); assert.equal(b.total, Math.floor(base.might * (base.wrath * 3 + 12)));
  assert.ok(a.total > b.total, '+Wrath then ×Wrath beats the reverse');
  assert.equal(a.total, Math.floor(a.might * a.wrath * a.xw)); assert.equal(b.total, Math.floor(b.might * b.wrath * b.xw), 'the readout still multiplies out');
  assert.deepEqual(a.notes.map((n) => n.n), ["Tantalus' Fruit", 'Three-Headed Collar']); assert.deepEqual(b.notes.map((n) => n.n), ['Three-Headed Collar', "Tantalus' Fruit"]);
  assert.ok(E.moveRelic(s, 1, 0)); assert.deepEqual(s.relics, ['fruit', 'collar']); assert.equal(sc().total, a.total, 'moving back restores the order');
  for (const [f, t] of [[0, 2], [-1, 0], [0.5, 1], [2, 0], ['0', 1]]) assert.equal(E.moveRelic(s, f, t), false, f + '>' + t);
  s.phase = 'combat'; assert.ok(E.moveRelic(s, 0, 1), 'any phase');
});

test('finishes: hooks in order, slots, offers, prices, old saves', () => {
  for (const [k, f] of Object.entries(FINISHES)) { assert.ok(f.n && f.d && /^#/.test(f.color), k); assert.ok(f.weight > 0 && f.cost > 0, k); }
  assert.ok(Object.values(FINISHES).every((f) => f.weight >= FINISHES.unburied.weight), 'unburied is the rarest');
  let s = fresh(), c = fight(s, 'KS KH KD 4C 2S');
  s.relics = ['bloom']; s.relicFin = { bloom: 'burnished' };
  assert.deepEqual(E.score(s, c.hand.slice(0, 2), c.foes[0]).notes, [{ n: 'Asphodel Bloom', m: 40, w: 0, x: 1 }, { n: 'Asphodel Bloom (Burnished)', m: 30, w: 0, x: 1 }]);
  s.relics = ['collar', 'bough', 'fruit']; s.relicFin = { collar: 'votive', bough: 'inlaid' }; const x = E.score(s, c.hand.slice(0, 3), c.foes[0]); s.relics = []; const b0 = E.score(s, c.hand.slice(0, 3), c.foes[0]);
  assert.deepEqual(x.notes.map((n) => n.n), ['Three-Headed Collar', 'Three-Headed Collar (Votive)', 'Golden Bough (Inlaid)', "Tantalus' Fruit"]);
  assert.equal(x.total, Math.floor(b0.might * (b0.wrath * 3 * 1.3 + 6 + 12)));
  s.relics = []; const h0 = E.score(s, c.hand.slice(0, 1), c.foes[0]).wrath; s.relics = ['veil']; s.relicFin = { veil: 'unburied' }; assert.equal(E.score(s, c.hand.slice(0, 1), c.foes[0]).wrath, h0 + 20, 'an unburied veil leaves all five slots empty');
  // slots: unburied goods take none; replacing skips them; selling returns half the full price
  s = fresh(); s.phase = 'shop'; s.obols = 500; s.relics = ['fare', 'seeds', 'pebble', 'thread', 'collar']; s.relicFin = { fare: 'unburied' };
  const shelf = (...items) => { s.shop = { reroll: 5, pick: null, items }; };
  assert.equal(E.relicSlots(s), 4);
  shelf({ t: 'relic', id: 'bloom', cost: 1 }); assert.ok(E.buy(s, 0)); assert.equal(s.relics.length, 6); assert.equal(E.relicSlots(s), 5);
  shelf({ t: 'relic', id: 'lyre', fin: 'inlaid', cost: 1 }); assert.ok(E.buy(s, 0, 0)); assert.ok(s.relics.includes('fare') && s.relics.includes('lyre') && !s.relics.includes('seeds'), s.relics.join());
  assert.equal(E.relicSlots(s), 5); assert.deepEqual(s.relicFin, { fare: 'unburied', lyre: 'inlaid' });
  shelf({ t: 'relic', id: 'reed', fin: 'unburied', cost: 1 }); assert.ok(E.buy(s, 0)); assert.equal(s.relics.length, 7); assert.equal(E.relicSlots(s), 5);
  shelf({ t: 'relic', id: 'tooth', cost: 1 }); assert.ok(E.buy(s, 0, s.relics.indexOf('lyre'))); assert.ok(!s.relics.includes('lyre')); assert.equal(s.relicFin.lyre, undefined, 'a replaced good drops its finish');
  let o = s.obols; assert.ok(E.sell(s, s.relics.indexOf('reed'))); assert.equal(s.obols, o + Math.floor((RELICS.reed.cost + FINISHES.unburied.cost) / 2)); assert.equal(s.relicFin.reed, undefined);
  assert.equal(E.relicPrice('reed', 'votive'), RELICS.reed.cost + FINISHES.votive.cost); assert.equal(E.relicPrice('reed'), RELICS.reed.cost);
  // offers: seeded, about 1 in 9 on the shelf, more at higher stakes, priced with the finish
  const rate = (stake) => { const t = fresh(11, { stake }); t.phase = 'shop'; t.obols = 1e9; t.shop = { reroll: 0, pick: null, items: [] }; const n = {}; let all = 0;
    for (let i = 0; i < 3000; i++) { t.shop.reroll = 0; E.rerollShop(t); for (const it of t.shop.items.filter((q) => q.t === 'relic')) { all++; if (it.fin) n[it.fin] = (n[it.fin] || 0) + 1; assert.equal(it.cost, E.relicPrice(it.id, it.fin)); } }
    return { r: Object.values(n).reduce((p, q) => p + q, 0) / all, n }; };
  const r0 = rate(0), r5 = rate(5);
  assert.ok(r0.r > 0.08 && r0.r < 0.15, 'shelf rate ' + r0.r); assert.ok(r5.r > r0.r, 'stakes help');
  for (const f of ['burnished', 'inlaid', 'votive']) assert.ok(r0.n.unburied < r0.n[f], JSON.stringify(r0.n));
  const spoils = []; for (let seed = 1; seed < 300; seed++) { const t = fresh(seed); fight(t, 'KS'); t.c.door = { kind: 'scroll', elite: true }; clear(t); spoils.push(...t.rewards.find((r) => r.kind === 'relic').options); }
  assert.ok(spoils.filter((q) => q.fin).length / spoils.length > 0.15, 'condemned spoils are richer');
  const t = fresh(3); fight(t, 'KS'); t.c.door = { kind: 'scroll', elite: true }; clear(t); const rr = t.rewards.find((r) => r.kind === 'relic'), q = rr.options.findIndex((p) => p.fin) ;
  if (q >= 0) { t.rewards = [rr]; E.claim(t, q); assert.equal(t.relicFin[rr.options[q].id], rr.options[q].fin, 'a claimed good keeps its finish'); }
  // a descent saved before finishes still loads, scores, buys and sells
  const old = JSON.parse(JSON.stringify(shop(8))); delete old.relicFin; old.relics = ['fare', 'lantern'];
  assert.equal(E.relicSlots(old), 2); assert.ok(E.buy(old, 0, 0)); assert.ok(E.sell(old, 0)); assert.ok(E.moveRelic(old, 0, 1));
});

test('the Codex: discover once, count, endRun records what a descent ended with', () => {
  const meta = E.newMeta(); assert.deepEqual(meta.found, { goods: {}, finishes: {}, glazes: {}, marks: {}, libations: {}, foes: {} });
  assert.ok(E.discover(meta, 'goods', 'fare')); assert.equal(E.discover(meta, 'goods', 'fare'), false, 'only the first time');
  assert.equal(E.discover(meta, 'goods', 'nothing'), false); assert.equal(E.discover(meta, 'nothing', 'fare'), false); assert.equal(E.discover(meta, 'goods', 'toString'), false);
  assert.ok(E.discover(meta, 'foes', Object.keys(FOES)[0])); assert.ok(E.discover(meta, 'libations', Object.keys(LIBATIONS)[0]));
  const cx = E.codex(meta); assert.deepEqual(cx.goods, { found: 1, total: Object.keys(RELICS).length }); assert.deepEqual(cx.finishes, { found: 0, total: Object.keys(FINISHES).length });
  assert.deepEqual(Object.keys(cx), ['goods', 'finishes', 'glazes', 'marks', 'libations', 'foes']); assert.equal(cx.foes.found, 1);
  const old = E.newMeta(); delete old.found; assert.equal(E.codex(old).goods.found, 0); assert.ok(E.discover(old, 'marks', 'owl')); assert.equal(E.codex(old).marks.found, 1);
  const s = fresh(); s.relics = ['fare', 'lyre']; s.relicFin = { lyre: 'votive' }; s.deck[0].enh = 'ember'; s.deck[1].mark = 'owl'; s.phase = 'dead';
  const m2 = E.newMeta(); delete m2.found; E.endRun(m2, s);
  assert.ok(m2.found.goods.fare && m2.found.goods.lyre && m2.found.finishes.votive && m2.found.glazes.ember && m2.found.marks.owl);
  assert.ok(E.newRun(E.newMeta(), { seed: 1 }).relicFin, 'a new descent keeps finishes');
});

test('balance: the bot gets deep, sometimes wins, and rites help', () => {
  const N = 100, runs = Array.from({ length: N }, (_, i) => bot(1000 + i));
  const wins = runs.filter((s) => s.phase === 'won').length, depth = runs.reduce((a, s) => a + s.depth, 0) / N;
  const strong = E.newMeta(); strong.rites = { vigor: 5, wind: 2, purse: 3, discard: 2, hand: 1, dash: 2, reroll: 3 };
  const wins2 = Array.from({ length: N }, (_, i) => bot(1000 + i, strong)).filter((s) => s.phase === 'won').length;
  console.log('bot: wins ' + wins + '/' + N + ', mean depth ' + depth.toFixed(1) + ' of ' + (ZONES.length * 5) + '; with all rites ' + wins2 + '/' + N + '; mean minutes ' + (runs.reduce((a, s) => a + s.stats.time, 0) / N / 60).toFixed(1));
  assert.ok(depth >= 9, 'a fresh shade usually reaches the second Warden');
  assert.ok(wins >= 30 && wins <= N * 0.65, 'a first descent is won about half the time by perfect play: ' + wins);
  assert.ok(wins2 > wins, 'rites make it easier');
});

test('data is complete: text for every level, art named for every face', () => {
  for (const [id, f] of Object.entries(FAVORS)) { assert.ok(GODS[f.god], id); for (const l of [1, 2, 3]) assert.ok(f.d(l).length > 10 && !/NaN|undefined/.test(f.d(l)), id); }
  for (const g in GODS) { const slots = Object.values(FAVORS).filter((f) => f.god === g).map((f) => f.slot); assert.ok(slots.length >= 4, g); assert.equal(new Set(slots.filter((x) => x !== 'passive')).size, slots.filter((x) => x !== 'passive').length, g + ' has one favor per slot'); }
  const art = new Set(JSON.parse(readFileSync(new URL('./tools/art.json', import.meta.url))).map((a) => a.key));
  for (const k of [...Object.keys(GODS), ...Object.keys(FOES).map((k) => (k === 'danaid' ? 'danaids' : k)), ...ZONES.map((z) => 'bg_' + z.key), 'charon', 'lachesis', 'plutus', 'hero', 'bg_hub', 'bg_title']) assert.ok(art.has(k), 'art for ' + k);
  for (const z of ZONES) for (const k of [...z.foes, z.elite, z.boss]) assert.ok(FOES[k], k);
  assert.equal(Object.keys(HANDS).length, 10);
  // grave goods: a tier, a text, art or a place on the list of art still wanted, and a readable current value
  const inFight = fresh(); fight(inFight, 'KS');
  for (const [k, r] of Object.entries(RELICS)) {
    assert.ok(/^[a-z]+$/.test(k) && RARITY[r.rare] && r.d.length > 10 && !/NaN|undefined/.test(r.d), k);
    assert.ok(art.has('g_' + k) || NEW_ART_WANTED.includes(k), 'art for g_' + k);
    if (r.now) for (const st of [fresh(), inFight]) { const t = r.now(st); assert.ok(typeof t === 'string' && t.length && !/NaN|undefined/.test(t), k); }
  }
  assert.ok(NEW_ART_WANTED.every((k) => RELICS[k] && !art.has('g_' + k)));
  for (const set of [ENH, MARKS, LIBATIONS, URNS, RARITY]) for (const [k, x] of Object.entries(set)) assert.ok(x.n && (set === RARITY ? x.color && x.cost > 0 && x.weight > 0 : x.d.length > 5), k);
  for (const [k, L] of Object.entries(LIBATIONS)) assert.ok(L.rooms > 0 && L.cost > 0 && (L.mod || L.score || L.room), k);
});
