// Ante Mortem audio: every sound is synthesised with Web Audio (no assets, no deps).
// Importing has no side effects; nothing touches AudioContext before unlock().

const mtof = m => 440 * 2 ** ((m - 69) / 12);
const MODES = {
  phryg: [0, 1, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10], dom: [0, 1, 4, 5, 7, 8, 10],
  lyd: [0, 2, 4, 6, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10],
};
const midi = (cfg, d) => cfg.root + 12 * Math.floor(d / 7) + MODES[cfg.mode][((d % 7) + 7) % 7];
const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const rng = a => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
// 1e-4 floor: exponential ramps cannot start or end at 0
const env = (p, t, a, pk, d) => {
  p.setValueAtTime(1e-4, t);
  p.linearRampToValueAtTime(Math.max(pk, 1e-4), t + a);
  p.exponentialRampToValueAtTime(1e-4, t + Math.max(d, a + .01));
};

// Voice kit: t0 = absolute start, p = pitch ratio, g = gain. Every voice stops itself and is tracked for disconnect.
function kit(c, dest, t0, p, g, nb, track) {
  const bq = (type, f, to, q, T, d) => {
    const b = c.createBiquadFilter();
    b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, T);
    if (to) b.frequency.exponentialRampToValueAtTime(to, T + d);
    return b;
  };
  const k = {
    osc(type, f, t, d, pk, o = {}) {
      const T = t0 + t, os = c.createOscillator(), gn = c.createGain(), ns = [os, gn];
      os.type = type; os.frequency.setValueAtTime(f * p, T);
      if (o.to) os.frequency.exponentialRampToValueAtTime(o.to * p, T + d);
      if (o.det) os.detune.value = o.det;
      let out = os;
      if (o.lp) { out = bq('lowpass', o.lp, o.lpTo, .7, T, d); os.connect(out); ns.push(out); }
      out.connect(gn); gn.connect(dest);
      env(gn.gain, T, o.a ?? .004, pk * g, d);
      os.start(T); os.stop(T + d + .05); track(T + d + .1, ns);
    },
    nz(t, d, pk, o = {}) {
      const T = t0 + t, s = c.createBufferSource(), gn = c.createGain();
      const b = bq(o.type || 'bandpass', (o.f || 1000) * p, o.to && o.to * p, o.q ?? 1, T, d);
      s.buffer = nb; s.loop = true; s.connect(b); b.connect(gn); gn.connect(dest);
      env(gn.gain, T, o.a ?? .004, pk * g, d);
      s.start(T, Math.random() * .5); s.stop(T + d + .05); track(T + d + .1, [s, b, gn]);
    },
    // lyre: bright saw that darkens fast + octave triangle
    pl(f, t, d, pk, br = 1) {
      k.osc('sawtooth', f, t, d, pk, { a: .003, lp: Math.min(f * 7 * br, 9000), lpTo: Math.max(f * 1.2, 80) });
      k.osc('triangle', f * 2, t, d * .5, pk * .35, { a: .003 });
    },
    dum: (t, v) => { k.osc('sine', 130, t, .25, v * .9, { to: 52 }); k.nz(t, .06, v * .25, { type: 'lowpass', f: 600 }); },
    tek: (t, v) => { k.nz(t, .07, v * .5, { f: 2200, q: 1.5 }); k.osc('triangle', 330, t, .05, v * .15, { to: 250 }); },
    cym: (t, v) => { k.nz(t, .25, v * .25, { f: 8000, q: .8 }); k.osc('sine', 5300, t, .35, v * .08); k.osc('sine', 7100, t, .25, v * .06); },
  };
  return k;
}

const bell = (k, f, t, d, pk, r = [1, 2.76, 5.4, 8.9]) => r.forEach((x, i) => k.osc('sine', f * x, t, d / (1 + i * .6), pk / (1 + i * .9)));
const gong = (k, f, d, pk, r) => r.forEach((x, i) => k.osc('sine', f * x, 0, d * (1 - i * .08), pk / (1 + i * .5), { a: .01, to: f * x * .985 }));
const coin = (k, t, m = 1) => { k.osc('sine', 1568 * m, t, .12, .2); k.osc('sine', 2093 * m, t + .07, .4, .22); k.osc('triangle', 4186 * m, t + .07, .15, .04); };
const lyre = (k, notes, step, pk, d) => notes.forEach((m, i) => k.pl(mtof(m), i * step, d, pk));

const FX = {
  select: k => { k.osc('triangle', 520, 0, .07, .28, { to: 380 }); k.nz(0, .03, .15, { f: 1800, q: 2 }); },
  deselect: k => { k.osc('triangle', 380, 0, .07, .24, { to: 260 }); k.nz(0, .03, .1, { f: 1200, q: 2 }); },
  deal: k => { k.nz(0, .14, .22, { f: 3200, to: 1100, q: .8, a: .02 }); k.nz(0, .02, .15, { f: 900 }); },
  play: k => { k.nz(0, .38, .3, { f: 350, to: 3200, q: .9, a: .12 }); k.osc('sine', 200, 0, .32, .1, { to: 640, a: .1 }); },
  tick: k => { k.osc('sine', 880, 0, .1, .24); k.osc('triangle', 1760, 0, .05, .08); },
  hit: k => { k.nz(0, .09, .42, { f: 3500, q: .8 }); k.osc('sine', 170, 0, .2, .5, { to: 60 }); k.osc('triangle', 1300, 0, .06, .15, { to: 800 }); },
  bighit: k => {
    k.nz(0, .4, .5, { type: 'lowpass', f: 2500, to: 200 }); k.nz(0, .12, .35, { type: 'highpass', f: 4000 });
    k.osc('sine', 120, 0, .55, .75, { to: 32 }); k.osc('sawtooth', 95, 0, .35, .25, { to: 40, lp: 500 });
    k.osc('triangle', 1100, .01, .08, .18, { to: 600 });
  },
  kill: k => {
    for (let i = 0; i < 9; i++) k.nz(i * .025, .08 + .04 * (i % 3), .22, { f: 3500 + i * 700, q: 3 });
    k.nz(0, .14, .35, { type: 'highpass', f: 3000 }); k.osc('sine', 140, 0, .3, .5, { to: 45 });
  },
  hurt: k => { k.osc('sine', 95, 0, .32, .65, { to: 48 }); k.nz(0, .2, .3, { type: 'lowpass', f: 450, to: 120 }); },
  dodge: k => { k.nz(0, .28, .2, { f: 600, to: 3600, q: .7, a: .08 }); k.osc('sine', 500, 0, .22, .05, { to: 1100, a: .07 }); },
  block: k => {
    [[1320, .5, .26], [1980, .35, .15], [2790, .25, .08], [3700, .15, .05]].forEach(([f, d, v]) => k.osc('sine', f, 0, d, v));
    k.nz(0, .03, .2, { type: 'highpass', f: 5000 });
  },
  dash: k => { k.nz(0, .2, .3, { f: 800, to: 4800, q: .7, a: .04 }); k.osc('sawtooth', 160, 0, .15, .06, { to: 500, lp: 900 }); },
  discard: k => { k.nz(0, .22, .2, { f: 2600, to: 700, q: .8, a: .02 }); k.osc('triangle', 300, 0, .12, .1, { to: 150 }); },
  shuffle: k => { for (let i = 0; i < 7; i++) k.nz(i * .045, .07, .12, { f: 2200 + (i % 3) * 500, q: .7, a: .01 }); },
  coin: k => coin(k, 0),
  buy: k => { coin(k, 0); coin(k, .09, 1.26); k.osc('sine', 210, 0, .12, .2, { to: 120 }); },
  error: k => { k.osc('triangle', 150, 0, .13, .4, { to: 105, lp: 500 }); k.nz(0, .05, .2, { type: 'lowpass', f: 500 }); },
  click: k => { k.osc('sine', 1200, 0, .03, .2); k.nz(0, .015, .1, { f: 3000 }); },
  hover: k => k.osc('sine', 1800, 0, .035, .04),
  door: k => {
    k.nz(0, 1.1, .5, { type: 'lowpass', f: 200, to: 90, a: .2 }); k.osc('sawtooth', 58, 0, 1.1, .3, { to: 40, lp: 220, a: .15 });
    k.osc('sine', 70, .85, .3, .5, { to: 38 }); k.nz(.85, .12, .25, { type: 'lowpass', f: 500 });
  },
  favor: k => {
    [392, 494, 587, 784].forEach((f, i) => { k.osc('sine', f, i * .05, 1.6, .1, { a: .4, det: -6 }); k.osc('sine', f, i * .05, 1.6, .1, { a: .4, det: 6 }); });
    k.osc('sine', 2349, .3, 1.2, .04, { a: .4 }); k.osc('sine', 3136, .45, 1, .03, { a: .4 });
  },
  bolt: k => {
    k.nz(0, .06, .6, { type: 'highpass', f: 2500 }); k.nz(.01, 1.3, .6, { type: 'lowpass', f: 350, to: 80, a: .03 });
    k.osc('sawtooth', 75, 0, .9, .3, { to: 30, lp: 300 });
  },
  wave: k => { k.nz(0, 1, .3, { f: 350, to: 1600, q: .6, a: .45 }); k.nz(.1, .9, .15, { type: 'highpass', f: 2500, a: .4 }); },
  sun: k => { bell(k, 1319, 0, 1.1, .22, [1, 2, 3, 4.2, 5.4]); k.nz(0, .15, .2, { type: 'highpass', f: 6000 }); k.osc('sine', 2637, 0, .6, .1); },
  blood: k => { k.nz(0, .16, .35, { f: 2600, to: 600, q: .9 }); k.nz(.02, .25, .22, { type: 'lowpass', f: 900, a: .03 }); k.osc('sine', 220, 0, .16, .25, { to: 100 }); },
  heal: k => { lyre(k, [72, 76, 79], .12, .22, .7); k.osc('sine', 1568, .24, .8, .05, { a: .15 }); },
  call: k => {
    [130, 196, 261].forEach((f, i) => k.osc('sawtooth', f, 0, 1.2, .16, { a: .6, det: i * 5, lp: 300, lpTo: 2400 }));
    k.osc('sine', 100, .65, .6, .7, { to: 38 }); k.nz(.65, .5, .4, { type: 'lowpass', f: 1400, to: 150 });
  },
  warn: k => { k.osc('square', 700, 0, .07, .1, { to: 1000, lp: 2500 }); k.osc('square', 900, .09, .07, .12, { to: 1300, lp: 2500 }); },
  wheel: k => {
    k.osc('sawtooth', 110, 0, .45, .12, { to: 190, lp: 700 }); k.nz(0, .45, .12, { f: 900, to: 300, q: 4, a: .1 });
    k.nz(.3, .7, .25, { f: 1200, to: 3500, q: .5, a: .25 });
  },
  lock: k => { k.osc('sine', 95, 0, .16, .65, { to: 50 }); k.nz(0, .08, .4, { type: 'lowpass', f: 700 }); k.osc('triangle', 320, 0, .06, .15, { to: 210 }); },
  phase: k => gong(k, 110, 2.6, .3, [1, 1.59, 2.14, 2.65, 3.6]),
  boss: k => {
    gong(k, 65, 4.8, .4, [1, 1.52, 2, 2.6, 3.2, 4.1, 5.4]);
    k.osc('sine', 40, 0, 3, .4, { to: 32, a: .1 }); k.nz(0, 3, .2, { type: 'lowpass', f: 400, to: 100, a: .3 });
  },
  clear: k => { lyre(k, [67, 65, 64], .15, .22, .6); [52, 59, 64].forEach(m => k.pl(mtof(m), .3, 1, .18)); },
  dead: k => [220, 196, 165].forEach((f, i) => { bell(k, f, i * .7, 2, .3, [1, 2.4, 4]); k.osc('sine', f / 2, i * .7, .5, .25, { to: f / 2.2 }); }),
  won: k => {
    [[64, 71], [69, 76], [71, 78], [76, 83]].forEach((ch, i) => ch.forEach(m => k.osc('sawtooth', mtof(m), i * .3, i === 3 ? 1.6 : .45, .1, { a: .05, lp: 1900, lpTo: 900 })));
    [88, 83, 76].forEach((m, i) => k.pl(mtof(m), .9 + i * .1, 1, .15));
  },
  revive: k => {
    k.osc('sine', 300, 0, .5, .2, { to: 900, a: .1 }); [72, 79, 84].forEach((m, i) => k.pl(mtof(m), .2 + i * .11, .8, .2));
    k.nz(.2, .5, .1, { type: 'highpass', f: 6000, a: .1 });
  },
  // choosing a reward: the offer opens, then each kind of gift answers in its own voice
  offer: k => { lyre(k, [64, 69, 71, 76], .06, .09, .9); k.nz(0, .5, .05, { type: 'bandpass', f: 3000, a: .2 }); },
  patron: k => { gong(k, 98, 2.6, .22, [1, 2.02, 2.99, 4.2]); [55, 62, 67, 74, 79].forEach((m, i) => { k.osc('sine', mtof(m), .08 + i * .07, 2, .08, { a: .3, det: -5 }); k.osc('sine', mtof(m), .08 + i * .07, 2, .08, { a: .3, det: 5 }); }); bell(k, 1568, .5, 1.4, .08); },
  relic: k => { k.osc('triangle', 196, 0, .25, .25, { to: 150, lp: 900 }); k.nz(0, .05, .25, { type: 'bandpass', f: 1800 }); bell(k, 660, .03, 1.1, .16, [1, 2.4, 3.9, 6.1]); coin(k, .22, .84); },
  wager: k => { k.nz(0, .09, .35, { type: 'highpass', f: 3500 }); k.nz(.08, .7, .22, { type: 'bandpass', f: 700, to: 300, a: .05 }); k.osc('sine', 147, .1, 1.2, .16, { a: .1 }); k.osc('sine', 220.5, .1, 1.2, .1, { a: .1 }); k.pl(mtof(62), .16, .9, .14); k.pl(mtof(68), .3, .9, .12); },
  pass: k => { k.osc('sine', 330, 0, .22, .1, { to: 220, a: .02 }); k.nz(0, .18, .06, { type: 'lowpass', f: 900 }); coin(k, .12, .75); },
  g_zeus: k => { lyre(k, [62, 69, 74, 81], .07, .14, 1); k.nz(.1, 1, .16, { type: 'lowpass', f: 240, to: 70, a: .1 }); },
  g_poseidon: k => { lyre(k, [57, 64, 69, 72], .09, .14, 1.1); k.nz(0, 1.2, .14, { type: 'lowpass', f: 400, to: 1400, a: .5 }); },
  g_apollo: k => { lyre(k, [72, 76, 79, 84, 88], .055, .13, .9); bell(k, 2637, .3, .8, .05); },
  g_ares: k => { lyre(k, [50, 53, 57], .1, .16, .9); k.osc('sawtooth', 73, 0, .5, .16, { to: 55, lp: 420 }); k.nz(0, .06, .2, { type: 'bandpass', f: 1200 }); },
  g_athena: k => { lyre(k, [64, 71, 76], .1, .14, 1.1); bell(k, 988, .28, 1.1, .1, [1, 2.4, 3.9, 6.1]); },
  g_aphrodite: k => { [67, 71, 74, 78, 83].forEach((m, i) => k.osc('sine', mtof(m), i * .08, 1.1, .08, { a: .12 })); lyre(k, [79, 83], .2, .08, .8); },
  g_hermes: k => { lyre(k, [76, 79, 83, 86, 91], .035, .13, .6); coin(k, .2, 1.12); },
  g_dionysus: k => { lyre(k, [60, 63, 67, 70], .09, .14, 1); k.osc('sine', mtof(48), 0, 1.1, .1, { a: .1, det: 14 }); k.osc('sine', mtof(48), 0, 1.1, .1, { a: .1, det: -14 }); },
  level: k => { [76, 79, 83, 88].forEach((m, i) => k.pl(mtof(m), i * .07, .7, .2)); bell(k, 1976, .28, .9, .15); },
  // ---- second set: statuses, rule turns, shop and shore
  push: k => { k.nz(0, .4, .4, { type: 'lowpass', f: 500, to: 1900, a: .08 }); k.osc('sine', 300, 0, .3, .2, { to: 110 }); },
  stun: k => { k.osc('sine', 1200, 0, .28, .22, { to: 520 }); k.osc('sine', 1210, .09, .28, .16, { to: 500 }); bell(k, 1760, 0, .5, .12); },
  charm: k => { lyre(k, [79, 83, 86], .07, .16, .6); k.osc('sine', 1319, .2, .7, .06, { a: .1 }); },
  expose: k => { k.nz(0, .07, .4, { type: 'highpass', f: 4500 }); k.osc('triangle', 900, 0, .22, .25, { to: 280 }); },
  aegis: k => { bell(k, 660, 0, 1.2, .26, [1, 1.5, 2.76, 4.1]); k.nz(0, .09, .2, { type: 'highpass', f: 5000 }); },
  ready: k => { lyre(k, [64, 71, 76], .06, .2, .7); bell(k, 1319, .2, .9, .14); },
  dashready: k => { k.osc('sine', 1175, 0, .08, .16); k.osc('sine', 1568, .06, .14, .16); },
  summon: k => { k.osc('sawtooth', 55, 0, 1.1, .3, { to: 82, a: .35, lp: 260, lpTo: 900 }); k.nz(0, 1, .25, { type: 'lowpass', f: 200, to: 1200, a: .5 }); k.osc('sine', 41, .1, .9, .4, { a: .2 }); },
  theft: k => { coin(k, 0, 1); coin(k, .09, .84); coin(k, .18, .7); k.osc('sine', 180, 0, .2, .2, { to: 90 }); },
  judged: k => { for (const t of [0, .17]) { k.osc('sine', 150, t, .16, .6, { to: 58 }); k.nz(t, .05, .35, { type: 'lowpass', f: 900 }); k.osc('triangle', 420, t, .05, .18, { to: 260 }); } },
  reroll: k => { for (let i = 0; i < 7; i++) { k.nz(i * .045, .035, .3, { f: 1400 + (i * 733) % 1900, q: 5 }); k.osc('triangle', 600 + (i * 211) % 500, i * .045, .03, .12); } },
  sell: k => { coin(k, 0, .75); coin(k, .11, 1); },
  glaze: k => { k.nz(0, .6, .22, { type: 'highpass', f: 5200, a: .06 }); k.osc('sine', 880, .05, .5, .12, { to: 1320, a: .1 }); bell(k, 2093, .4, .9, .14); },
  forget: k => { k.osc('sine', 660, 0, 1.2, .16, { to: 196, a: .2 }); k.osc('sine', 990, .05, 1.1, .07, { to: 294, a: .2 }); k.nz(.1, 1, .16, { type: 'lowpass', f: 1000, to: 180, a: .3 }); },
  low: k => { k.osc('sine', 72, 0, .15, .7, { to: 44 }); k.osc('sine', 66, .2, .17, .45, { to: 40 }); },
  combo: k => { lyre(k, [64, 68, 71, 76], .055, .22, .7); bell(k, 1319, .24, 1, .16); k.nz(.2, .3, .08, { type: 'highpass', f: 7000, a: .05 }); },
  swift: k => { k.nz(0, .09, .4, { f: 4500, to: 1500, q: .9 }); k.osc('triangle', 1500, 0, .09, .22, { to: 700 }); },
  scorch: k => { k.nz(0, .55, .32, { type: 'lowpass', f: 1900, to: 280, a: .05 }); for (let i = 0; i < 5; i++) k.nz(.05 + i * .08, .03, .28, { f: 2600 + i * 500, q: 6 }); },
};
export const SFX = Object.keys(FX);
// River beds: looping noise layers [filter, hertz, level, swell rate]
const AMB = {
  water: [['lowpass', 420, .5, .13], ['bandpass', 1500, .2, .31]],
  fire: [['lowpass', 260, .6, .2], ['highpass', 3800, .05, 7.3], ['bandpass', 1900, .1, 3.1]],
  mist: [['bandpass', 520, .35, .09], ['bandpass', 880, .15, .17]],
  deep: [['lowpass', 210, 1.3, .11], ['bandpass', 640, .2, .07]],
};
export const BEDS = Object.keys(AMB);
export const SCENES = ['title', 'hub', 'doors', 'combat', 'boss', 'shop', 'dead', 'won'];

// ---- music definitions: sd = seconds per eighth, g = metre groups, dr = [dum, tek, cymbal, ghost] levels
const G7 = [3, 2, 2], G5 = [3, 2], ARP = [2, 2, -2, -2, 3, -3, 1, -1];
const BASE = {
  root: 52, mode: 'phryg', g: G7, sd: .3, ph: 'AaBA', prog: [0], dens: .5, lo: -2, hi: 7, st: [-2, -1, -1, 1, 1, 2],
  oct: 1, lyre: .5, drone: 0, di: 2, bass: 0, dr: null, rev: .3, br: 1, ld: 2,
};
const HUB = { sd: .26, prog: [0, 5, 3, 4], dens: .8, st: ARP, lyre: .45, drone: .35, rev: .35, br: .8, ld: 4 };
const SCN = {
  title: { sd: .36, ph: 'AaBA-', prog: [0, 0, 3, 0, 0], dens: .4, lyre: .55, drone: .55, rev: .65, br: .7, ld: 5 },
  hub: HUB,
  doors: { ...HUB, seed: 'hub', sd: .23, dr: [.4, 0, 0, 0], drone: .45, br: .9, rev: .4, ld: 3 },
  shop: { root: 55, mode: 'lyd', g: G5, sd: .16, prog: [0, 2, 4, 0], dens: .75, st: ARP, bass: .4, dr: [0, .3, .2, .1], rev: .2, br: 1.2, ld: 2.5 },
  dead: { sd: .5, lament: [7, 6, 5, 3, 2, 1, 0], ph: 'A', drone: .5, di: 6, lyre: .55, rev: .6, br: .6, ld: 3 },
  won: { mode: 'lyd', sd: .4, prog: [0, 4, 5, 0], chord: 1, dens: .35, drone: .4, rev: .55, br: 1.1, ld: 3 },
};
const COMBAT = { ph: 'AAaB', dens: .7, lyre: .4, ld: 1.6 };
const ZONES = [
  { root: 52, sd: .17, br: .55, rev: .2, drone: .18, bass: .55, dr: [.7, .5, .3, .15] }, // cold, hollow
  { root: 50, mode: 'dom', sd: .13, br: 1.3, rev: .08, dens: .8, bass: .6, dr: [.75, .6, .35, .3] }, // fiery, fast
  { root: 57, mode: 'dor', sd: .2, br: .9, rev: .65, drone: .25, oct: 2, dens: .55, bass: .4, ld: 3, dr: [.5, .35, .2, .05] }, // dreamy
  { root: 45, sd: .19, br: .45, rev: .2, drone: .3, dens: .6, bass: .9, dbl: 1, dr: [.9, .5, .2, .1] }, // dark, heavy
];
function conf(scene, zone) {
  let o = SCN[scene];
  if (!o) {
    o = { ...COMBAT, ...ZONES[zone], seed: 'combat' };
    if (scene === 'boss') o = { ...o, mode: 'dom', sd: o.sd * .85, dr: [.95, .7, .45, .4], dbl: 1, bass: .9, dens: .85, lyre: .5, drone: Math.max(o.drone, .3) };
  }
  return { ...BASE, ...o };
}
const motif = (r, n, c, d = 0) => Array.from({ length: n }, (_, i) => {
  if (i && r() > c.dens) return null;
  if (i) d = Math.min(c.hi, Math.max(c.lo, d + c.st[r() * c.st.length | 0]));
  return d;
});
const vary = (m, r) => m.map((x, i) => i >= m.length - 3 && x != null && r() < .7 ? x + [-1, 1, 2][r() * 3 | 0] : x);

// Relative levels set from measurements (tools/listen.py): interface sounds and impacts were below the music.
const MIX = { select: 2, deselect: 2, deal: 3, tick: 2, warn: 3, click: 2.5, hover: 4, dodge: 3, dash: 3, discard: 3, shuffle: 2.5, error: 1.8, play: 1.8, wheel: 2, blood: 1.6, hit: 1.5, kill: 1.3, hurt: 1.4, block: 1.3, bolt: 1.1, wave: 1.6, boss: 0.7, phase: 0.8, push: 1.8, reroll: 2.5, swift: 2, scorch: 3, dashready: 1.8, summon: 0.8 };

export function createAudio(AC = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let c, bus, nb, timer = 0, cur = null, want = null, paused = false, live = [], old = [], amb = null;
  const vol = { master: .8, music: .55, sfx: .9 };
  const track = (end, nodes) => { const e = { end, nodes }; live.push(e); return e; };
  const disc = ns => ns.forEach(n => { try { n.disconnect(); } catch {} });
  const sweep = () => {
    const now = c.currentTime;
    live = live.filter(e => e.end >= now || (disc(e.nodes), false));
  };
  const call = m => { try { c[m]?.()?.catch?.(() => {}); } catch {} };
  const hold = (g, t) => g.cancelAndHoldAtTime ? g.cancelAndHoldAtTime(t) : g.cancelScheduledValues(t);

  function build() {
    c = new AC();
    const mk = v => { const g = c.createGain(); g.gain.value = v; return g; };
    const comp = c.createDynamicsCompressor();
    Object.entries({ threshold: -16, knee: 18, ratio: 6, attack: .004, release: .25 }).forEach(([k, v]) => { comp[k].value = v; });
    bus = { master: mk(vol.master), music: mk(vol.music), sfx: mk(vol.sfx), rvM: mk(vol.music), rvS: mk(.1), rvOut: mk(.7) };
    const conv = c.createConvolver(), sr = c.sampleRate || 44100, len = Math.floor(sr * 2.2), ir = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    conv.buffer = ir;
    nb = c.createBuffer(1, Math.floor(sr * 1.5), sr);
    const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    bus.music.connect(bus.master); bus.sfx.connect(bus.master); bus.sfx.connect(bus.rvS);
    bus.rvS.connect(conv); bus.rvM.connect(conv); conv.connect(bus.rvOut); bus.rvOut.connect(bus.master);
    bus.master.connect(comp); comp.connect(c.destination);
  }

  // Aulos-like reed drone: root + fifth, two detuned saws each, slow vibrato
  function drone(s, now) {
    const { cfg } = s, g = c.createGain(), fl = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 350 + cfg.br * 650; lfo.frequency.value = 4.6; lg.gain.value = 5;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(cfg.drone * .09, now + cfg.di);
    fl.connect(g); g.connect(s.sg); lfo.connect(lg); lfo.start(now);
    const srcs = [lfo], nodes = [g, fl, lg, lfo];
    for (const m of [cfg.root - 12, cfg.root - 5]) for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      lg.connect(o.detune); o.connect(fl); o.start(now); srcs.push(o); nodes.push(o);
    }
    const e = track(Infinity, nodes); e.srcs = srcs; return e;
  }

  function start(scene, zone, key) {
    const cfg = conf(scene, zone), now = c.currentTime, r = rng(hash(cfg.seed || scene) + zone);
    const sg = c.createGain(), rs = c.createGain(), n = cfg.g.reduce((a, b) => a + b);
    sg.gain.setValueAtTime(0, now); sg.gain.linearRampToValueAtTime(1, now + 1.5);
    rs.gain.value = cfg.rev; sg.connect(bus.music); sg.connect(rs); rs.connect(bus.rvM);
    const A = motif(r, n, cfg), B = motif(r, n, cfg, 2), gs = {};
    let p = 0; cfg.g.forEach((w, gi) => { gs[p] = gi; p += w; });
    const s = { cfg, key, sg, rs, r, n, gs, mot: { A, a: vary(A, r), B }, t: now + .06, i: 0, bar: -1 };
    if (cfg.drone) s.dr = drone(s, now);
    return s;
  }

  function close(s, now) {
    hold(s.sg.gain, now); s.sg.gain.setTargetAtTime(0, now, .4);
    s.until = now + 1.7;
    if (s.dr) { s.dr.srcs.forEach(o => { try { o.stop(s.until); } catch {} }); s.dr.end = s.until + .1; }
    old.push(s);
  }

  function step(s) {
    const { cfg, r } = s, i = s.i % s.n, gi = s.gs[i], t = s.t, k = kit(c, s.sg, t, 1, 1, nb, track);
    if (i === 0) s.bar++;
    const sh = cfg.prog[s.bar % cfg.prog.length], d = s.mot[cfg.ph[s.bar % cfg.ph.length]]?.[i];
    const note = (deg, dur, pk, br = cfg.br, oct = cfg.oct) => k.pl(mtof(midi(cfg, deg) + 12 * oct), 0, dur, pk, br);
    if (cfg.lament) {
      if (s.bar === 0 && cfg.lament[i] != null) {
        note(cfg.lament[i], cfg.sd * 3, cfg.lyre * (.26 + i * .01));
        if (i === cfg.lament.length - 1) note(0, cfg.sd * 8, .2, .4, cfg.oct - 1);
      }
    } else if (d != null) {
      note(sh + d, cfg.sd * cfg.ld, cfg.lyre * (gi != null ? .3 : .22));
      if (cfg.dbl) note(sh + d, cfg.sd * cfg.ld, cfg.lyre * .18, cfg.br * .6, cfg.oct - 1);
    }
    if (cfg.chord && gi != null) [0, 4].forEach(x => note(sh + x, cfg.sd * cfg.g[gi] * 1.8, .12, cfg.br, cfg.oct - 1));
    if (cfg.bass && gi != null) {
      const m = midi(cfg, sh + (gi % 2 ? 4 : 0)) - 12;
      k.pl(mtof(m), 0, cfg.sd * 2.2, cfg.bass * (gi ? .2 : .28), .35);
      if (cfg.dbl) k.osc('sine', mtof(m - 12), 0, cfg.sd * 2.5, cfg.bass * .3);
    }
    if (cfg.dr) {
      const [dm, tk, cy, gh] = cfg.dr;
      if (gi != null) {
        if (gi % 2 === 0) dm && k.dum(0, dm * (gi ? .65 : 1)); else tk && k.tek(0, tk);
        if (cy && (gi === 0 || r() < .4)) k.cym(0, cy);
      } else if (gh && r() < gh) k.tek(0, tk * .4);
    }
    s.i++; s.t += cfg.sd;
  }

  function tick() {
    if (!c) return;
    sweep();
    const now = c.currentTime;
    for (let j = old.length; j--;) if (old[j].until < now) { disc([old[j].sg, old[j].rs]); old.splice(j, 1); }
    const s = cur;
    if (s && !paused) {
      if (s.t < now - .3) s.t = now + .05; // woke from a stall: resync instead of bursting
      for (let n = 0; s.t < now + .2 && n < 64; n++) step(s);
    }
    if (!cur && !old.length && !live.length) { clearInterval(timer); timer = 0; }
  }
  const ensureTimer = () => { if (!timer) timer = setInterval(tick, 50); };

  const api = {
    unlock() {
      if (!AC) return;
      if (!c) { try { build(); } catch { c = null; return; } }
      if (c.state === 'suspended' && !paused) call('resume');
      if (want) { const w = want; want = null; api.music(w.scene, { zone: w.zone }); }
    },
    volume(v = {}) {
      for (const k of ['master', 'music', 'sfx']) if (Number.isFinite(v[k])) vol[k] = Math.min(1, Math.max(0, v[k]));
      if (!c) return;
      const now = c.currentTime;
      [['master', 'master'], ['music', 'music'], ['sfx', 'sfx'], ['music', 'rvM']].forEach(([k, b]) => bus[b].gain.setTargetAtTime(vol[k], now, .05));
    },
    music(scene, { zone = 0 } = {}) {
      if (!AC || (scene != null && !SCENES.includes(scene))) return;
      const z = scene === 'combat' || scene === 'boss' ? Math.min(3, Math.max(0, zone | 0)) : 0;
      if (!c) { want = scene == null ? null : { scene, zone: z }; return; }
      const key = scene == null ? null : scene + z;
      if (key === (cur ? cur.key : null)) return;
      if (cur) close(cur, c.currentTime);
      cur = key ? start(scene, z, key) : null;
      ensureTimer(); tick();
    },
    sfx(name, { pitch = 0, gain = 1 } = {}) {
      if (!c || !Object.hasOwn(FX, name)) return;
      sweep();
      FX[name](kit(c, bus.sfx, c.currentTime + .005, 2 ** ((Number.isFinite(pitch) ? pitch : 0) / 12), (Number.isFinite(gain) ? Math.max(0, gain) : 1) * (MIX[name] || 1), nb, track));
      ensureTimer();
    },
    // A quiet looping bed under the music (water, fire, mist, deep) on the effects volume; null stops it.
    ambience(kind) {
      if (!c || (kind != null && !Object.hasOwn(AMB, kind)) || (amb ? amb.kind : null) === kind) return;
      const now = c.currentTime;
      if (amb) { hold(amb.g.gain, now); amb.g.gain.linearRampToValueAtTime(0, now + 1.2); amb.srcs.forEach(x => { try { x.stop(now + 1.3); } catch {} }); track(now + 1.5, amb.nodes); amb = null; }
      if (kind == null) return;
      const g = c.createGain(), srcs = [], nodes = [g];
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(.25, now + 2); g.connect(bus.sfx);
      for (const [type, f, lvl, rate] of AMB[kind]) {
        const s = c.createBufferSource(), b = c.createBiquadFilter(), lg = c.createGain(), lfo = c.createOscillator(), ld = c.createGain();
        s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = .8; lg.gain.value = lvl; lfo.frequency.value = rate; ld.gain.value = lvl * .6;
        s.connect(b); b.connect(lg); lg.connect(g); lfo.connect(ld); ld.connect(lg.gain); s.start(now, Math.random()); lfo.start(now);
        srcs.push(s, lfo); nodes.push(s, b, lg, lfo, ld);
      }
      amb = { kind, g, srcs, nodes };
    },
    suspend() { paused = true; if (c) call('suspend'); },
    resume() { paused = false; if (c) call('resume'); },
  };
  return api;
}
