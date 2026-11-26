// Game data for Ante Mortem: hands, favors of the gods, grave goods, foes, zones, rites, decks and spoken lines.
// Hooks are pure functions looked up by id, so the run state stays plain JSON.
export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_GLYPH = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_NAME = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankName = (r) => RANK_NAME[r] || String(r);
export const rankMight = (r) => (r === 14 ? 12 : Math.min(r, 10));

// m: might, w: wrath, lm/lw: gained per mastery level
export const HANDS = {
  high: { n: 'High Card', m: 6, w: 1, lm: 8, lw: 1 },
  pair: { n: 'Pair', m: 12, w: 2, lm: 12, lw: 1 },
  twopair: { n: 'Two Pair', m: 22, w: 2, lm: 16, lw: 1 },
  three: { n: 'Three of a Kind', m: 32, w: 3, lm: 18, lw: 2 },
  straight: { n: 'Straight', m: 36, w: 4, lm: 24, lw: 2 },
  flush: { n: 'Flush', m: 40, w: 4, lm: 22, lw: 2 },
  full: { n: 'Full House', m: 48, w: 5, lm: 26, lw: 2 },
  four: { n: 'Four of a Kind', m: 70, w: 7, lm: 30, lw: 3 },
  sflush: { n: 'Straight Flush', m: 110, w: 9, lm: 40, lw: 4 },
  five: { n: 'Five of a Kind', m: 140, w: 12, lm: 45, lw: 4 },
};
export const HAND_ORDER = ['high', 'pair', 'twopair', 'three', 'straight', 'flush', 'full', 'four', 'sflush', 'five'];

export const ENH = {
  bronze: { n: 'Bronze', d: '+25 Might when scored' },
  laurel: { n: 'Laurel', d: '+3 Wrath when scored' },
  ember: { n: 'Ember', d: '×1.5 Wrath when scored' },
  gilded: { n: 'Gilded', d: '+2 obols when scored' },
  wine: { n: 'Wine-dark', d: 'Counts as every suit' },
  iron: { n: 'Iron', d: '+8 Might for every card still held in hand when it scores' },
  obsidian: { n: 'Obsidian', d: '×2 Wrath when scored, and you lose 3 Life (never the last one)' },
  salt: { n: 'Salt', d: 'Scores twice, but only in hands of three cards or fewer' },
  asphodel: { n: 'Asphodel', d: 'The first time it is played in a room it returns to your hand instead of the discard pile' },
};

// Marks: a second, independent stamp on a card (card.mark, next to card.enh). Sold only in Plutus' urns.
export const MARKS = {
  owl: { n: 'Owl', d: 'This card scores twice' },
  coin: { n: 'Coin', d: '+3 obols when it scores' },
  poppy: { n: 'Poppy', d: 'Heal 2 Life when it is discarded' },
  spindle: { n: 'Spindle', d: 'If it is still in your hand when a room is cleared, +1 maximum Life' },
};

export const GODS = {
  zeus: { n: 'Zeus', title: 'Lord of the Sky', color: '#f2c94c', hail: ['A mortal who bluffs Death himself. I will stake a thunderbolt on that.', 'Play high, little shade. The sky is watching.', 'My brother keeps a tight house. Break it.'] },
  poseidon: { n: 'Poseidon', title: 'Earth-Shaker', color: '#3fb6c9', hail: ['Every river down there owes me its water. Take some of the tide with you.', 'Hold one suit as the sea holds one colour.', 'Ha! Wash them off the table.'] },
  apollo: { n: 'Apollo', title: 'Far-Shooter', color: '#ffd98a', hail: ['Order is beautiful. Five in a row, each note after the last.', 'I have seen how this hand ends. Mostly.', 'Let there be a little light where you are going.'] },
  ares: { n: 'Ares', title: 'Bane of Mortals', color: '#d6402b', hail: ['You bleed already and still you raise. Good.', 'Hit them. Then hit what is left.', 'Cards. Spears. The same game.'] },
  athena: { n: 'Athena', title: 'Grey-Eyed', color: '#9fb4a8', hail: ['Courage is common. Timing is rare. Learn when to step aside.', 'A small hand played well beats a great hand played late.', 'I favour those who think first.'] },
  aphrodite: { n: 'Aphrodite', title: 'Laughter-Loving', color: '#e46a8e', hail: ['Even the dead have hearts, darling. Play to them.', 'Kings and queens do so love being looked at.', 'Be charming. It disarms them terribly.'] },
  hermes: { n: 'Hermes', title: 'Guide of Souls', color: '#e8a04a', hail: ['I walked you down here myself. Seems fair to help you back up.', 'Quick now. Faster than that.', 'Tricks are just skill nobody caught.'] },
  dionysus: { n: 'Dionysus', title: 'Twice-Born', color: '#9a5fb0', hail: ['I came back from down there once. Easy. Drink first.', 'A full house is the only proper kind.', 'Let the suits blur a little. Much better.'] },
};

const face = (r) => r >= 11 && r <= 13;
const isSuit = (c, s) => c.enh === 'wine' || c.s === s;
const suitMax = (cards) => Math.max(...SUITS.map((s) => cards.filter((c) => isSuit(c, s)).length));
const pct = (x) => Math.round(x * 100) + '%';

// slot: play | discard | dash | call | passive. One favor per slot (passives are unlimited).
// Hooks: score(ctx,l,s) while a hand is counted; play(s,ctx,l,api) after it lands; discard(s,cards,l,api);
// dash(s,l,api); dodge(s,l,api,striker) on a dodged or blocked strike; call(s,l,api,target); room(s,l); take(s,l,api); mod(l).
export const FAVORS = {
  z_play: { god: 'zeus', slot: 'play', n: 'Thunderclap', d: (l) => 'Hands of a Pair or better arc ' + pct(0.2 + 0.15 * l) + ' of their damage to every other foe.',
    play(s, ctx, l, api) { if (ctx.type !== 'high') for (const f of api.others(ctx.target)) api.hit(f, ctx.total * (0.2 + 0.15 * l), 'bolt'); } },
  z_dash: { god: 'zeus', slot: 'dash', n: 'Skyfall', d: (l) => 'Dashing charges the sky: your next hand also falls as bolts on every foe, for ' + pct(0.3 + 0.2 * l) + ' of its damage.',
    dash(s) { s.c.sky = true; }, play(s, ctx, l, api) { if (!s.c.sky) return; s.c.sky = false; for (const f of api.foes()) api.hit(f, ctx.total * (0.3 + 0.2 * l), 'bolt'); } },
  z_call: { god: 'zeus', slot: 'call', n: 'Wrath of Olympus', d: (l) => 'Invocation: lightning strikes every foe for ' + pct(3 + 1.5 * l) + ' of your Momentum.',
    call(s, l, api) { for (const f of api.foes()) api.hit(f, api.pow() * (3 + 1.5 * l), 'bolt'); } },
  z_pass: { god: 'zeus', slot: 'passive', n: 'Royal Blood', d: (l) => 'Each scoring King or Ace gives +' + (2 + l) + ' Wrath.',
    score(ctx, l) { ctx.wrath += (2 + l) * ctx.scoring.filter((c) => c.r >= 13).length; } },

  p_play: { god: 'poseidon', slot: 'play', n: 'Riptide', d: (l) => 'Hands with 3 or more cards of one suit throw the target\'s wind-up back ' + pct(0.25 + 0.15 * l) + '. A Flush throws back every foe. Wardens resist by half.',
    play(s, ctx, l, api) { if (suitMax(ctx.cards) < 3) return; const fl = ctx.type === 'flush' || ctx.type === 'sflush'; for (const f of fl ? api.foes() : [ctx.target]) api.push(f, 0.25 + 0.15 * l); } },
  p_disc: { god: 'poseidon', slot: 'discard', n: 'Undertow', d: (l) => 'Each card you discard drags every wind-up back ' + pct(0.03 + 0.02 * l) + ' (Wardens half).',
    discard(s, cards, l, api) { for (const f of api.foes()) api.push(f, (0.03 + 0.02 * l) * cards.length); } },
  p_call: { god: 'poseidon', slot: 'call', n: 'Deluge', d: (l) => 'Invocation: a wave resets every wind-up, stuns for ' + (3 + l) + 's and hits for 150% of your Momentum. Wardens resist by half.',
    call(s, l, api) { for (const f of api.foes()) { api.push(f, 1); api.st(f, 'stun', 3 + l); api.hit(f, api.pow() * 1.5, 'wave'); } } },
  p_pass: { god: 'poseidon', slot: 'passive', n: 'Spring Tide', d: (l) => 'Flushes gain +' + 40 * l + ' Might and +' + 3 * l + ' Wrath.',
    score(ctx, l) { if (ctx.type === 'flush' || ctx.type === 'sflush') { ctx.might += 40 * l; ctx.wrath += 3 * l; } } },

  a_play: { god: 'apollo', slot: 'play', n: 'Golden Mean', d: (l) => 'Straights count ×' + (1.5 + 0.5 * l) + ' Wrath. In other hands, each pair of neighbouring ranks gives +' + 8 * l + ' Might.',
    score(ctx, l) { if (ctx.type === 'straight' || ctx.type === 'sflush') { ctx.xw *= 1.5 + 0.5 * l; return; }
      const r = [...new Set(ctx.cards.map((c) => c.r))].sort((a, b) => a - b); let n = 0; for (let i = 1; i < r.length; i++) if (r[i] - r[i - 1] === 1) n++; ctx.might += 8 * l * n; } },
  a_disc: { god: 'apollo', slot: 'discard', n: 'Paean', d: (l) => 'Discarding heals ' + l + ' Life for every 2 cards (at least ' + l + ').',
    discard(s, cards, l, api) { api.heal(l * Math.max(1, Math.floor(cards.length / 2))); } },
  a_call: { god: 'apollo', slot: 'call', n: 'Sunburst', d: (l) => 'Invocation: blinds every foe (their next ' + (l > 1 ? '2 strikes miss' : 'strike misses') + ') and burns for 200% of your Momentum.',
    call(s, l, api) { for (const f of api.foes()) { f.st.miss = (f.st.miss || 0) + (l > 1 ? 2 : 1); api.hit(f, api.pow() * 2, 'sun'); } } },
  a_pass: { god: 'apollo', slot: 'passive', n: 'Foresight', d: (l) => '+1 hand size' + (l > 1 ? ' and +' + (l - 1) + ' discard' + (l > 2 ? 's' : '') + ' each room.' : '.'),
    mod: (l) => ({ hand: 1, discards: l - 1 }) },

  r_play: { god: 'ares', slot: 'play', n: 'Bloodletting', d: (l) => 'Your hands open a wound that bleeds out another ' + pct(0.2 + 0.15 * l) + ' of their damage over a few seconds.',
    play(s, ctx, l, api) { api.bleed(ctx.target, ctx.total * (0.2 + 0.15 * l)); } },
  r_dash: { god: 'ares', slot: 'dash', n: 'War Cry', d: (l) => 'After a dash your next hand counts ×' + (1.5 + 0.5 * l) + ' Wrath.',
    dash(s, l) { s.c.next.rush = 1.5 + 0.5 * l; } },
  r_call: { god: 'ares', slot: 'call', n: 'Slaughter', d: (l) => 'Invocation: one blow on your target for ' + pct(5 + 2 * l) + ' of your Momentum.',
    call(s, l, api, t) { api.hit(t, api.pow() * (5 + 2 * l), 'blood'); } },
  r_pass: { god: 'ares', slot: 'passive', n: 'Price of War', d: (l) => '×' + (1.25 + 0.25 * l) + ' Wrath while you are at half Life or less.',
    score(ctx, l, s) { if (s.hp * 2 <= s.maxHp) ctx.xw *= 1.25 + 0.25 * l; } },

  t_dash: { god: 'athena', slot: 'dash', n: 'Counsel', d: (l) => 'Each strike you dodge or block fills ' + 10 * l + '% of your Invocation and earns a discard (up to ' + (1 + l) + ' discards each room).',
    dodge(s, l) { const c = s.c; s.gauge = Math.min(100, s.gauge + 10 * l); if ((c.counsel || 0) < 1 + l) { c.counsel = (c.counsel || 0) + 1; c.discards++; } } },
  t_disc: { god: 'athena', slot: 'discard', n: 'Stratagem', d: (l) => '+' + l + ' discard' + (l > 1 ? 's' : '') + ' each room and one more card in hand.', mod: (l) => ({ discards: l, hand: 1 }) },
  t_play: { god: 'athena', slot: 'play', n: 'Answering Blow', d: (l) => 'After you dodge or block a strike, your next hand counts ×' + (1.5 + 0.5 * l) + ' Wrath.',
    dodge(s, l) { s.c.next.rip = 1.5 + 0.5 * l; } },
  t_call: { god: 'athena', slot: 'call', n: 'Parthenos', d: (l) => 'Invocation: gain an Aegis (it blocks one strike) and heal ' + 2 * l + ' Life.',
    call(s, l, api) { s.c.aegis += 1; api.heal(2 * l); } },
  t_pass: { god: 'athena', slot: 'passive', n: 'Shield Wall', d: (l) => 'High Card and Pair hands gain +' + 20 * l + ' Might and +' + l + ' Wrath. Each room starts with an Aegis.',
    score(ctx, l) { if (ctx.type === 'high' || ctx.type === 'pair') { ctx.might += 20 * l; ctx.wrath += l; } }, room(s) { s.c.aegis = Math.max(s.c.aegis, 1); } },

  h_play: { god: 'aphrodite', slot: 'play', n: 'Lovelorn', d: (l) => 'Each scoring ♥ gives +' + (1 + l) + ' Wrath and Charms the target for 6s (it deals a quarter less).',
    score(ctx, l) { ctx.wrath += (1 + l) * ctx.scoring.filter((c) => isSuit(c, 'H')).length; },
    play(s, ctx, l, api) { if (ctx.scoring.some((c) => isSuit(c, 'H'))) api.st(ctx.target, 'charm', 6); } },
  h_disc: { god: 'aphrodite', slot: 'discard', n: 'Parting Kiss', d: (l) => 'Each ♥ you discard heals ' + l + ' Life.',
    discard(s, cards, l, api) { const n = cards.filter((c) => isSuit(c, 'H')).length; if (n) api.heal(n * l); } },
  h_call: { god: 'aphrodite', slot: 'call', n: 'Enthral', d: (l) => 'Invocation: your target misses its next 2 strikes and takes ×1.5 damage for ' + (6 + 2 * l) + 's.',
    call(s, l, api, t) { t.st.miss = (t.st.miss || 0) + 2; api.st(t, 'vuln', 6 + 2 * l); } },
  h_pass: { god: 'aphrodite', slot: 'passive', n: 'Courtship', d: (l) => 'Each scoring Jack, Queen or King gives +' + (10 + 10 * l) + ' Might.',
    score(ctx, l) { ctx.might += (10 + 10 * l) * ctx.scoring.filter((c) => face(c.r)).length; } },

  m_pass: { god: 'hermes', slot: 'passive', n: 'Quick Hands', d: (l) => 'Your hands take a fifth less time, and a hand played before any foe has struck since your last one counts ×' + (1.3 + 0.2 * l).toFixed(1) + ' Wrath.', mod: () => ({ swing: 0.8 }),
    score(ctx, l, s) { if (s.c.handsPlayed > 0 && !s.c.struck) ctx.xw *= 1.3 + 0.2 * l; } },
  m_dash: { god: 'hermes', slot: 'dash', n: 'Fleet Foot', d: (l) => 'One more Dash each fight, and a Dash covers ' + (0.3 * l).toFixed(1) + 's more after the strike it dodges.', mod: (l) => ({ dashes: 1, dashWin: 0.3 * l }) },
  m_play: { god: 'hermes', slot: 'play', n: 'Second Strike', d: (l) => 'Hands of up to three cards strike again for ' + pct(0.5 + 0.25 * l) + '.',
    play(s, ctx, l, api) { if (ctx.n <= 3) api.hit(ctx.target, ctx.total * (0.5 + 0.25 * l), 'swift'); } },
  m_disc: { god: 'hermes', slot: 'discard', n: 'Sleight', d: (l) => 'Every discard slips ' + (1 + l) + ' obols into your purse.', discard(s, cards, l) { s.obols += 1 + l; } },
  m_call: { god: 'hermes', slot: 'call', n: 'Swift Hand', d: (l) => 'Invocation: +' + (1 + l) + ' discards, and your next ' + (2 + l) + ' hands strike twice.',
    call(s, l) { s.c.discards += 1 + l; s.c.twice = (s.c.twice || 0) + 2 + l; s.c.swing = 0; } },

  d_pass: { god: 'dionysus', slot: 'passive', n: 'Old Cask', d: (l) => 'Taking this level turns ' + (4 + 2 * l) + ' plain cards in your deck Wine-dark (they count as every suit).',
    take(s, l, api) { const pool = s.deck.filter((c) => !c.enh); for (let i = 0; i < 4 + 2 * l && pool.length; i++) pool.splice(api.int(pool.length), 1)[0].enh = 'wine'; } },
  d_play: { god: 'dionysus', slot: 'play', n: 'Revel', d: (l) => 'Two Pair and Full House count ×' + (1.15 + 0.2 * l).toFixed(2) + ' Wrath and leave the target in a Stupor for 3s (40% slower).',
    score(ctx, l) { if (ctx.type === 'twopair' || ctx.type === 'full') ctx.xw *= 1.15 + 0.2 * l; },
    play(s, ctx, l, api) { if (ctx.type === 'twopair' || ctx.type === 'full') api.st(ctx.target, 'stupor', 3); } },
  d_disc: { god: 'dionysus', slot: 'discard', n: 'Libation', d: (l) => 'Each card you discard pours +' + l + ' Wrath into your next hand.', discard(s, cards, l) { s.c.next.wrath += l * cards.length; } },
  d_dash: { god: 'dionysus', slot: 'dash', n: 'Stagger', d: (l) => 'Dashing leaves every foe in a Stupor for ' + (2 + l) + 's.', dash(s, l, api) { for (const f of api.foes()) api.st(f, 'stupor', 2 + l); } },
  d_call: { god: 'dionysus', slot: 'call', n: 'Bacchanal', d: (l) => 'Invocation: every foe falls into a Stupor for ' + (4 + 2 * l) + 's and you heal ' + (4 + 3 * l) + ' Life.',
    call(s, l, api) { for (const f of api.foes()) api.st(f, 'stupor', 4 + 2 * l); api.heal(4 + 3 * l); } },
};

// Rarity of grave goods: offers roll a tier by weight (deep: how much the weight grows per river reached), then a good of that tier.
// A good costs its tier's price and sells for half.
export const RARITY = {
  common: { n: 'Common', color: '#b9ad94', cost: 18, weight: 60, deep: -0.15 },
  fine: { n: 'Fine', color: '#5fb0c9', cost: 25, weight: 28, deep: 0.1 },
  rare: { n: 'Rare', color: '#e0a33a', cost: 30, weight: 10, deep: 0.3 },
  storied: { n: 'Storied', color: '#d6402b', cost: 40, weight: 2, deep: 0.5 },
};
// Counters of grave goods that grow during the descent live in s.relicData[key] (reset when the good is taken again).
const got = (s, k) => (s.relicData && s.relicData[k]) || 0;
const bump = (s, k, n) => { (s.relicData ||= {})[k] = got(s, k) + n; };
const suitsShown = (cards) => Math.min(4, new Set(cards.filter((c) => c.enh !== 'wine').map((c) => c.s)).size + cards.filter((c) => c.enh === 'wine').length);
const titheX = (s) => 1 + Math.min(1, 0.1 * Math.floor(s.obols / 10));
const inRoom = (s) => s.c && !s.c.over;

// Grave goods: up to five carried. rare: a RARITY tier. now(s): optional short text of a good's current value.
// Hooks: score(ctx,s), play(s,ctx,api) after a hand lands, discard(s,cards,api), clear(s,api), kill(s,foe), dodge(s,foe) on a dodged or
// blocked strike, incoming(s,foe,k) before a strike lands (k: its place in the foe's run of blows; returns a damage factor, 0 = miss), mod, gap.
export const RELICS = {
  fare: { n: "Ferryman's Fare", rare: 'fine', d: '+1 Wrath for every 5 obols you hold (up to +10).', score(ctx, s) { ctx.wrath += Math.min(10, Math.floor(s.obols / 5)); } },
  seeds: { n: 'Six Seeds', rare: 'common', d: '+8 Might for each card left in your hand.', score(ctx) { ctx.might += 8 * ctx.held.length; } },
  pebble: { n: "Sisyphus' Pebble", rare: 'fine', d: '+2 Wrath for every hand already played this room.', score(ctx, s) { ctx.wrath += 2 * s.c.handsPlayed; } },
  thread: { n: "Ariadne's Thread", rare: 'common', d: 'Straights may skip one rank, and gain +3 Wrath.', gap: true, score(ctx) { if (ctx.type === 'straight' || ctx.type === 'sflush') ctx.wrath += 3; } },
  collar: { n: 'Three-Headed Collar', rare: 'rare', d: 'Three of a Kind counts ×3 Wrath.', score(ctx) { if (ctx.type === 'three') ctx.xw *= 3; } },
  cup: { n: 'Cup of Lethe', rare: 'fine', d: 'Your first hand in each room counts ×3 Wrath.', score(ctx, s) { if (s.c.handsPlayed === 0) ctx.xw *= 3; } },
  poplar: { n: 'Black Poplar', rare: 'fine', d: 'Each scoring ♠ or ♣ gives +2 Wrath.', score(ctx) { ctx.wrath += 2 * ctx.scoring.filter((c) => isSuit(c, 'S') || isSuit(c, 'C')).length; } },
  bloom: { n: 'Asphodel Bloom', rare: 'common', d: 'Pair and Two Pair gain +40 Might.', score(ctx) { if (ctx.type === 'pair' || ctx.type === 'twopair') ctx.might += 40; } },
  sieve: { n: "Danaid's Sieve", rare: 'common', d: 'Every discard this room adds +12 Might to all later hands.', discard(s) { s.c.sieve = (s.c.sieve || 0) + 12; }, score(ctx, s) { ctx.might += s.c.sieve || 0; } },
  fruit: { n: "Tantalus' Fruit", rare: 'fine', d: '+12 Wrath, but −1 hand size.', mod: { hand: -1 }, score(ctx) { ctx.wrath += 12; } },
  bough: { n: 'Golden Bough', rare: 'rare', d: 'Heal 4 Life whenever you clear a room.', clear(s, api) { api.heal(4); } },
  bident: { n: 'Bident Shard', rare: 'rare', d: '×1.75 Wrath against Wardens.', score(ctx) { if (ctx.target && ctx.target.boss) ctx.xw *= 1.75; } },
  lantern: { n: 'Ferry Lantern', rare: 'storied', d: '+1 hand size.', mod: { hand: 1 } },
  bones: { n: 'Knucklebones', rare: 'common', d: 'Each hand gains +1 to +10 Wrath, as the bones fall.', score(ctx, s) { ctx.wrath += s.c.dice; } },
  veil: { n: "Mourner's Veil", rare: 'common', d: '+4 Wrath for each empty grave-good slot.', score(ctx, s) { ctx.wrath += 4 * Math.max(0, 5 - s.relics.filter((k) => !(s.relicFin && FINISHES[s.relicFin[k]] && FINISHES[s.relicFin[k]].free)).length); } },
  tooth: { n: "Hound's Tooth", rare: 'rare', d: '×1.5 Wrath against foes at half health or less.', score(ctx) { if (ctx.target && ctx.target.hp * 2 <= ctx.target.max) ctx.xw *= 1.5; } },
  shawl: { n: 'Shawl of Night', rare: 'fine', d: 'One more Dash each fight.', mod: { dashes: 1 } },
  purse: { n: "Miser's Purse", rare: 'fine', d: '+5 obols whenever you clear a room.', clear(s) { s.obols += 5; } },
  serpents: { n: 'Twin Serpents', rare: 'rare', d: 'Two Pair and Full House count ×2 Wrath.', score(ctx) { if (ctx.type === 'twopair' || ctx.type === 'full') ctx.xw *= 2; } },
  lyre: { n: 'Orphic Lyre', rare: 'rare', d: 'Hands of five cards count ×1.5 Wrath.', score(ctx) { if (ctx.n === 5) ctx.xw *= 1.5; } },
  myrtle: { n: 'Myrtle Sprig', rare: 'common', d: 'Each scoring ♥ or ♦ gives +2 Wrath.', score(ctx) { ctx.wrath += 2 * ctx.scoring.filter((c) => isSuit(c, 'H') || isSuit(c, 'D')).length; } },
  tablet: { n: 'Curse Tablet', rare: 'common', d: 'Each 2, 3, 4 or 5 still held in your hand gives +3 Wrath.', score(ctx) { ctx.wrath += 3 * ctx.held.filter((c) => c.r <= 5).length; } },
  debt: { n: "Debtor's Token", rare: 'common', d: '+30 Might, but every hand you play costs 1 obol (nothing when your purse is empty).', score(ctx) { ctx.might += 30; }, play(s) { if (s.obols > 0) s.obols--; } },
  sandal: { n: "Guide's Sandal", rare: 'common', d: 'Each strike you dodge or block adds +2 Wrath to your later hands in that room.',
    dodge(s) { s.c.sandal = (s.c.sandal || 0) + 2; }, score(ctx, s) { ctx.wrath += s.c.sandal || 0; }, now: (s) => '+' + ((inRoom(s) && s.c.sandal) || 0) + ' Wrath this room' },
  oar: { n: 'Notched Oar', rare: 'fine', d: 'Gains +4 Might for every Pair or Two Pair you play while carrying it.',
    play(s, ctx) { if (ctx.type === 'pair' || ctx.type === 'twopair') bump(s, 'oar', 4); }, score(ctx, s) { ctx.might += got(s, 'oar'); }, now: (s) => '+' + got(s, 'oar') + ' Might' },
  scales: { n: 'Scales of Aeacus', rare: 'fine', d: 'Full House and Four of a Kind gain +60 Might and +4 Wrath.', score(ctx) { if (ctx.type === 'full' || ctx.type === 'four') { ctx.might += 60; ctx.wrath += 4; } } },
  pyre: { n: 'Pyre Kindling', rare: 'fine', d: 'Each card you discard burns the foe nearest to striking for 8% of your Momentum.',
    discard(s, cards, api) { const fs = api.foes(); if (fs.length) api.hit(fs.reduce((a, b) => (b.windMax - b.wind < a.windMax - a.wind ? b : a)), api.pow() * 0.08 * cards.length, 'sun'); } },
  clepsydra: { n: 'Clepsydra', rare: 'fine', d: "×1.5 Wrath while no foe's wind-up is past halfway.", score(ctx, s) { if (s.c.foes.every((f) => f.hp <= 0 || f.wind * 2 < f.windMax)) ctx.xw *= 1.5; } },
  ledger: { n: 'Ledger of Shades', rare: 'rare', d: 'Gains +1 Wrath for every room you clear while carrying it.',
    clear(s) { bump(s, 'ledger', 1); }, score(ctx, s) { ctx.wrath += got(s, 'ledger'); }, now: (s) => '+' + got(s, 'ledger') + ' Wrath' },
  reed: { n: "Ferryman's Reed", rare: 'rare', d: 'Hands of one or two cards count ×1.75 Wrath.', score(ctx) { if (ctx.n <= 2) ctx.xw *= 1.75; } },
  iris: { n: "Iris' Pitcher", rare: 'rare', d: 'A hand whose played cards show all four suits counts ×2 Wrath.', score(ctx) { if (suitsShown(ctx.cards) >= 4) ctx.xw *= 2; } },
  tithe: { n: 'Tithe Bowl', rare: 'rare', d: '×0.1 more Wrath for every 10 obols you hold (up to ×2).', score(ctx, s) { ctx.xw *= titheX(s); }, now: (s) => '×' + titheX(s).toFixed(1) + ' Wrath' },
  fetter: { n: 'Broken Fetter', rare: 'rare', d: 'When a foe strikes several times in a row, every blow after the first deals half damage.', incoming(s, f, k) { return k > 0 ? 0.5 : 1; } },
  cairn: { n: 'Cairn of the Fallen', rare: 'storied', d: 'Each foe you fell while carrying it adds ×0.03 Wrath to every hand.',
    kill(s) { bump(s, 'cairn', 1); }, score(ctx, s) { ctx.xw *= 1 + 0.03 * got(s, 'cairn'); }, now: (s) => '×' + (1 + 0.03 * got(s, 'cairn')).toFixed(2) + ' Wrath' },
  helm: { n: 'Helm of Darkness', rare: 'storied', d: 'Every third blow that would land on you misses instead.',
    incoming(s) { bump(s, 'helm', 1); return got(s, 'helm') % 3 === 0 ? 0 : 1; }, now: (s) => { const n = 3 - (got(s, 'helm') % 3); return n === 1 ? 'the next blow misses' : n + ' blows to the next miss'; } },
};
for (const r of Object.values(RELICS)) r.cost = RARITY[r.rare].cost;
// Finishes: a second, rarer axis than rarity. An offered good may carry one (fin); s.relicFin[key] keeps it once taken.
// weight: share among finished offers; cost: added to the good's price. score(ctx, s) runs right after the good's own effect; free: takes no slot.
export const FINISHES = {
  burnished: { n: 'Burnished', d: 'Polished by mourners: also +30 Might to every hand.', color: '#d9a441', weight: 5, cost: 6, score(ctx) { ctx.might += 30; } },
  inlaid: { n: 'Inlaid', d: 'Set with lapis: also +6 Wrath to every hand.', color: '#4f8fd6', weight: 4, cost: 8, score(ctx) { ctx.wrath += 6; } },
  votive: { n: 'Votive', d: 'Vowed to the Kindly Ones: also ×1.3 Wrath to every hand.', color: '#b56fd6', weight: 2, cost: 12, score(ctx) { ctx.xw *= 1.3; } },
  unburied: { n: 'Unburied', d: 'Never laid in a grave: takes no grave-good slot.', color: '#e8e4d8', weight: 1, cost: 10, free: true },
};
// New grave goods still waiting for their art (the page shows a glyph until g_<key> exists).
export const NEW_ART_WANTED = []; // keys of grave goods whose g_<key> art is not made yet (the page draws their initials meanwhile)

// Plutus' urns: buying one opens it (s.shop.pick) and you keep one of three things inside.
export const URNS = {
  cards: { n: "Potter's Urn", d: 'Three glazed or marked cards: add one to your deck.', cost: 9 },
  scrolls: { n: "Scribe's Urn", d: 'Three hand types: raise one by a level.', cost: 12 },
  goods: { n: 'Grave Urn', d: 'Three grave goods, likelier to be rare: keep one.', cost: 16 },
  marks: { n: "Stamper's Urn", d: 'Three marks: stamp one on a card of your deck.', cost: 10 },
};

// Libations bought from Plutus: timed blessings kept in s.buffs = [{ id, rooms }], one room less each time a room is cleared.
// Hooks: mod, score(ctx,s), room(s) when a fight starts.
export const LIBATIONS = {
  honey: { n: 'Milk and Honey', d: '+1 hand size for the next 3 rooms.', rooms: 3, cost: 12, mod: { hand: 1 } },
  kykeon: { n: 'Kykeon', d: '+1 discard each room for the next 3 rooms.', rooms: 3, cost: 10, mod: { discards: 1 } },
  styx: { n: 'Water of the Styx', d: 'For the next 3 rooms, the first strike against you in each room is blocked.', rooms: 3, cost: 10, room(s) { s.c.aegis += 1; } },
  ram: { n: "Ram's Blood", d: '×1.3 Wrath for the next 2 rooms.', rooms: 2, cost: 14, score(ctx) { ctx.xw *= 1.3; } },
  unmixed: { n: 'Unmixed Wine', d: 'Your hands take a fifth less time for the next 2 rooms.', rooms: 2, cost: 10, mod: { swing: 0.8 } },
};

// hp: share of the room's health unit; dmg: share of the zone's strike; wind: seconds between strikes.
export const FOES = {
  shade: { n: 'Restless Shade', hp: 0.7, dmg: 0.8, wind: 6.5, coin: 3 },
  spartos: { n: 'Spartos', hp: 1.2, dmg: 0.85, wind: 9.4, coin: 4, hits: 2, tip: 'Spear, then shield: two strikes in a row.' },
  harpy: { n: 'Harpy', hp: 0.5, dmg: 0.4, wind: 4.5, coin: 3, hits: 2, tip: 'Rakes twice in a row.' },
  lampad: { n: 'Lampad', hp: 0.8, dmg: 1, wind: 6.3, coin: 4, trait: 'sear', tip: 'Her torch sears a card shut for 6s when she strikes.' },
  ker: { n: 'Ker', hp: 1.3, dmg: 1.6, wind: 10, coin: 5 },
  empusa: { n: 'Empusa', hp: 0.9, dmg: 1, wind: 6.9, coin: 4, trait: 'drain', tip: 'Drinks back health when her strike lands.' },
  oneiros: { n: 'Oneiros', hp: 0.7, dmg: 0.8, wind: 5.8, coin: 4, trait: 'veil', tip: 'His strike turns one of your cards face down.' },
  lamia: { n: 'Lamia', hp: 1.2, dmg: 0.55, wind: 7.5, coin: 5, hits: 3, tip: 'Coils and bites three times in a row.' },
  lotus: { n: 'Lotus-Eater', hp: 2.2, dmg: 2.4, wind: 13.8, coin: 6 },
  oathbreaker: { n: 'Oathbreaker', hp: 1, dmg: 0.65, wind: 6.3, coin: 5, hits: 2, tip: 'Strikes twice in a row.' },
  gorgon: { n: 'Gorgon', hp: 0.9, dmg: 1, wind: 7.5, coin: 5, trait: 'sear', tip: 'Her gaze turns a card to stone for 6s when she strikes.' },
  eurynomos: { n: 'Eurynomos', hp: 1.6, dmg: 1.8, wind: 10.6, coin: 6, trait: 'drain', tip: 'Feeds: heals when his strike lands.' },
  sisyphus: { n: 'Sisyphus', hp: 3.2, dmg: 1.5, wind: 7.5, coin: 15, elite: true, trait: 'boulder', tip: 'The boulder rolls back: he heals 10% each time his strike lands.' },
  tantalus: { n: 'Tantalus', hp: 2.8, dmg: 1.3, wind: 6.3, coin: 15, elite: true, trait: 'grasp', tip: 'Keeps your best out of reach: his strike locks your highest card.' },
  danaid: { n: 'Danaid', hp: 1.1, dmg: 0.9, wind: 6.3, coin: 5, elite: true, trait: 'thief', tip: 'Her leaking jar costs you a discard when she strikes.' },
  minos: { n: 'Minos', title: 'Judge of the Dead', hp: 6, dmg: 1.6, wind: 7.5, coin: 25, boss: true, trait: 'judge', tip: 'Judgement: a hand type played twice in a row deals half. Below half health he quickens and the sentence is a quarter.' },
  ixion: { n: 'Ixion', title: 'Bound to the Wheel', hp: 7, dmg: 1.5, wind: 6.3, coin: 30, boss: true, trait: 'wheel', tip: 'The wheel scorches one suit at a time: those cards add no Might. Below half health it spins faster.' },
  hypnos: { n: 'Hypnos', title: 'Lord of Sleep', hp: 7.5, dmg: 1.4, wind: 6.9, coin: 35, boss: true, trait: 'sleep', tip: 'Drowsy: many of the cards you draw arrive face down. Below half health, more of them.' },
  hades: { n: 'Hades', title: 'The House', hp: 9, dmg: 1.8, wind: 6.9, coin: 0, boss: true, trait: 'house', tip: 'The House always collects: each strike takes 5 obols, and hits half again as hard when you cannot pay. At half health he calls his oathbreakers and quickens.' },
};

export const ZONES = [
  { key: 'acheron', n: 'Acheron', sub: 'River of Woe', foes: ['shade', 'spartos', 'harpy'], elite: 'sisyphus', boss: 'minos', strike: 4, tint: '#3fb6c9' },
  { key: 'phlegethon', n: 'Phlegethon', sub: 'River of Fire', foes: ['lampad', 'ker', 'empusa'], elite: 'tantalus', boss: 'ixion', strike: 6, tint: '#e2622b' },
  { key: 'lethe', n: 'Lethe', sub: 'River of Forgetting', foes: ['oneiros', 'lamia', 'lotus'], elite: 'danaid', boss: 'hypnos', strike: 8, tint: '#a98bd6' },
  { key: 'styx', n: 'Styx', sub: 'River of Oaths', foes: ['oathbreaker', 'gorgon', 'eurynomos'], elite: 'sisyphus', boss: 'hades', strike: 9, tint: '#6fbf73' },
];
export const ROOMS_PER_ZONE = 4; // fights before the counting-house and the Warden

export const DOORS = {
  favor: { n: 'Favor', d: 'A god offers a favor' },
  obols: { n: 'Obols', d: 'A purse of coin' },
  scroll: { n: 'Mastery', d: 'Raise one hand type' },
  forge: { n: 'Kiln', d: 'Fire one card with a glaze' },
  spring: { n: 'Spring', d: 'Heal 35% Life' },
  heart: { n: 'Pomegranate', d: '+10 maximum Life' },
  wager: { n: 'Lamplight', d: 'Orphne offers a wager' },
};

export const RITES = {
  vigor: { n: 'Longer Thread', d: '+8 maximum Life', max: 5, cost: [10, 20, 35, 50, 70], },
  wind: { n: 'One More Hand', d: 'Rise again at 40% Life, once per level each descent', max: 2, cost: [40, 120] },
  purse: { n: 'Coin Under the Tongue', d: '+10 starting obols', max: 3, cost: [10, 25, 45] },
  discard: { n: 'Practised Fingers', d: '+1 discard each room', max: 2, cost: [30, 80] },
  hand: { n: 'Wider Grasp', d: '+1 hand size', max: 1, cost: [100] },
  dash: { n: 'Light Step', d: 'One more Dash each fight', max: 1, cost: [60] },
  reroll: { n: 'Second Opinion', d: '+1 reroll of offered favors per descent', max: 3, cost: [15, 30, 50] },
};

export const DECKS = {
  mourner: { n: "Mourner's Deck", d: 'Fifty-two plain cards. What you were buried with.', cost: 0 },
  soldier: { n: "Soldier's Deck", d: 'No twos, threes or fours. Starts with a Bident Shard, but −10 Life.', cost: 60 },
  poet: { n: "Poet's Deck", d: 'Eight cards are Wine-dark, three wear Laurel and one is Asphodel, but −1 discard each room.', cost: 60 },
};

export const LINES = {
  intro: ['You died at the table with the winning hand still in your fingers.', 'The house you owed was not a mortal house.', 'Charon took your last coin, and dealt you in.'],
  charon: [
    'Fare is paid. Sit. The game down here is older than the gods who play it.',
    'Back on my shore already. The river remembers you now.',
    'Minos judges habits. Never show him the same hand twice running.',
    'They strike when the ring closes. Step aside a breath before, not after.',
    'Small hands, quickly, or a great hand, late. The dead argue about it all day.',
    'Ixion scorches a suit with each turn of the wheel. Keep more than one colour in hand.',
    'Sleep hides your cards. Play them anyway. A hidden king is still a king.',
    'The House takes coin with every blow, and takes it out of your hide once you cannot pay. Keep some back for him.',
    'I have ferried kings who played worse than you. Not many who played better.',
  ],
  lachesis: [
    'I measure the thread. Bring me shards of what you broke and I will measure again, kindlier.',
    'Every death adds a little to the length. Odd arithmetic, but mine.',
    'My sister spins, my sister cuts. I only decide how much. Only.',
    'You again. Good. Short threads make dull weaving.',
  ],
  plutus: [
    'Everything buried comes to me in the end. Rings, cups, the odd king. Have a look!',
    'Coin is just luck that learned to sit still.',
    'I cannot see who I sell to. Zeus saw to that. So I sell to everyone.',
    'Buy something. The Warden past that door does not give refunds.',
  ],
  orphne: [
    'Mind the wick. I am Orphne; I keep the lamps down here, and I keep a little book of bets. Care to be written in?',
    'You again, and still burning. Most go out by the second river. Sit, cut the deck.',
    'The gods give. I only trade. You will find my prices honest and my scales slightly not.',
    'Hades pays me in oil to keep these halls dim. I never said I would keep them dark.',
    'Charon counts coins, Lachesis counts thread. I count how often you take the worse deal. It is not often. Pity.',
    'One day you will walk out the front gate. Leave me a lamp when you do.',
  ],
  // What each Warden says: on first meeting, on later ones (in turn), at half health, and on falling.
  wardens: {
    minos: { first: 'State your name, your debts and your habits. I will find the rest in how you play.', again: ['Back in my court. The sentence has not changed; have you?', 'Repetition is a confession. Show me something new.', 'I have judged kings. You I merely recognise.'], half: 'Then I double the sentence.', fall: 'Acquitted. For today.' },
    ixion: { first: 'Round it goes! They bound me to the wheel, little shade. They never said I could not aim it.', again: ['It turns, you return. We are both on the wheel.', 'Pick a colour and pray it is not mine.', 'Still dizzy from last time?'], half: 'Faster. FASTER!', fall: 'Ah. It stopped. I had forgotten the quiet.' },
    hypnos: { first: 'Hush. You must be so tired, carrying all those cards. Set a few down. Face down.', again: ['You were dreaming of this room. You always are.', 'Sleep is only death, practising.', 'Lie back. I will hold your hand for you.'], half: 'Deeper now.', fall: 'Awake at last. How dreadful for you.' },
    hades: { first: 'So this is the one who owes me. Sit. In my house the dealer always collects.', again: ['You keep coming back to a table you cannot afford.', 'The debt has grown. I let it. I enjoy the interest.', 'My ferryman is fond of you. That is not a kindness.'], half: 'Oathbreakers! Collect what is mine.', fall: 'Paid in full.' },
  },
  // Charon, once, about how the last descent ended (by the name of what struck you down).
  charonOn: {
    Minos: 'Minos, was it. He does not punish bad hands. He punishes the same hand.',
    Ixion: 'The wheel got you. Carry two suits next time; it can only burn one.',
    Hypnos: 'Fell asleep at the table. Happens to the best of the dead.',
    Hades: 'You reached the House itself. He will pretend not to be impressed. He is.',
    won: 'I rowed you to the gate with a clean ledger, and you came back. Nobody comes back. Sit down, then.',
  },
  death: ['The river carries you back to the shore.', 'The ferry is waiting where it always waits.', 'The dead do not die. They only start over.'],
  hadesWin: ['Hades turns your last card over himself, and is quiet for a long time.', '"The debt is paid," says the House. "The gate is open. Or..." He slides the deck back across the table. "Double or nothing."'],
};

// The first god whose favor you take is your patron for the whole descent: a boon and a bane, both stated on the door.
// dom: what the god's favors are about. Hooks: mod, score(ctx), room(s), clear(s, api), take(s, api); hurt adds to every strike taken.
export const PATRONS = {
  zeus: { dom: 'Lightning that leaps between foes; high cards', boon: 'Each scoring King or Ace gives +2 Wrath.', bane: '−8 maximum Life.',
    score(ctx) { ctx.wrath += 2 * ctx.scoring.filter((c) => c.r >= 13).length; }, take(s) { s.maxHp -= 8; s.hp = Math.min(s.hp, s.maxHp); } },
  poseidon: { dom: 'Throws foes back and stuns them; flushes', boon: 'One more card in hand.', bane: 'Your hands take a tenth longer.', mod: { hand: 1, swing: 1.1 } },
  apollo: { dom: 'Straights, healing and blinding light', boon: 'Straights count ×1.5 Wrath, and you heal 3 Life after every room.', bane: '−1 discard each room.',
    mod: { discards: -1 }, score(ctx) { if (ctx.type === 'straight' || ctx.type === 'sflush') ctx.xw *= 1.5; }, clear(s, api) { api.heal(3); } },
  ares: { dom: 'Bleeding wounds and single heavy blows', boon: 'Every hand counts ×1.2 Wrath.', bane: 'Every strike that lands on you hurts 2 more.', score(ctx) { ctx.xw *= 1.2; }, hurt: 2 },
  athena: { dom: 'Aegis, discards, answers to dodged strikes', boon: 'Each room starts with an Aegis that blocks one strike.', bane: 'A Dash covers only the strike it dodges, nothing after it.',
    mod: { dashWin: -0.3 }, room(s) { s.c.aegis = Math.max(s.c.aegis, 1); } },
  aphrodite: { dom: 'Hearts and face cards; charm weakens foes', boon: '+15 maximum Life, and each scoring ♥ gives +6 Might.', bane: 'Your hands take a tenth longer.',
    mod: { swing: 1.1 }, score(ctx) { ctx.might += 6 * ctx.scoring.filter((c) => isSuit(c, 'H')).length; }, take(s) { s.maxHp += 15; s.hp += 15; } },
  hermes: { dom: 'Speed: extra strikes, quick hands, coin', boon: 'Your hands take a fifth less time, and you gain 15 obols.', bane: '−10 maximum Life.',
    mod: { swing: 0.8 }, take(s) { s.obols += 15; s.maxHp -= 10; s.hp = Math.min(s.hp, s.maxHp); } },
  dionysus: { dom: 'Wine-dark cards, stupor, pairs', boon: '+1 discard each room, and four cards of your deck turn Wine-dark.', bane: 'Every strike that lands on you hurts 2 more.',
    mod: { discards: 1 }, hurt: 2, take(s, api) { const pool = s.deck.filter((c) => !c.enh); for (let i = 0; i < 4 && pool.length; i++) pool.splice(api.int(pool.length), 1)[0].enh = 'wine'; } },
};

// Orphne's wagers, offered behind a lamp-lit door: can(s) says whether one may be offered, take(s, api, option) strikes it.
export const WAGERS = {
  marrow: { n: 'Marrow for Reach', d: '−10 maximum Life. One more card in hand for the rest of the descent.', can: (s) => s.maxHp > 40 && s.base.hand < 2, take(s) { s.maxHp -= 10; s.hp = Math.min(s.hp, s.maxHp); s.base.hand += 1; } },
  ashes: { n: 'Ashes', d: 'Burn your five lowest plain cards. They will not be drawn again.', can: (s) => s.deck.length >= 30,
    take(s) { const low = s.deck.filter((c) => !c.enh).sort((a, b) => a.r - b.r).slice(0, 5); s.deck = s.deck.filter((c) => !low.includes(c)); } },
  blood: { n: 'Blood Money', d: 'Lose 8 Life now. Take 45 obols.', can: (s) => s.hp > 16, take(s) { s.hp -= 8; s.obols += 45; } },
  echo: { n: 'The Long Echo', d: 'The hand you have played most rises two levels. −1 discard each room from now on.', can: () => true, take(s, api, o) { s.levels[o.hand] = (s.levels[o.hand] || 1) + 2; s.base.discards -= 1; } },
  twins: { n: 'Twin Flames', d: 'Two Ember Kings join your deck. Lose 5 Life.', can: (s) => s.hp > 12, take(s) { for (const su of ['S', 'H']) s.deck.push({ id: s.nextId++, r: 13, s: su, enh: 'ember' }); s.hp -= 5; } },
  lamp: { n: 'Borrowed Light', d: 'Heal to full. One of the next doors is condemned: harder, and it pays a grave good.', can: (s) => s.hp < s.maxHp * 0.7, take(s) { s.hp = s.maxHp; s.forceElite = true; } },
};

// Durations are written as 5s in the texts above; the page shows them in beats, the unit of the turn order.
const beats = (t) => t.replace(/(\d)s\b/g, '$1 beats');
for (const f of Object.values(FAVORS)) { const d = f.d; f.d = (l) => beats(d(l)); }
for (const set of [RELICS, RITES, ENH, MARKS, LIBATIONS, URNS]) for (const x of Object.values(set)) if (typeof x.d === 'string') x.d = beats(x.d);
for (const f of Object.values(FOES)) if (f.tip) f.tip = beats(f.tip);
