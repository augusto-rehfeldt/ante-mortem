import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createAudio, SFX, SCENES } from './audio.mjs';

class Param {
  constructor(v = 0) { this.value = v; this.calls = []; }
  chk(t) { assert.ok(Number.isFinite(t) && t >= 0, 'bad time ' + t); }
  setValueAtTime(v, t) { assert.ok(Number.isFinite(v)); this.chk(t); this.calls.push(['set', v, t]); return this; }
  linearRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v)); this.chk(t); this.calls.push(['lin', v, t]); return this; }
  exponentialRampToValueAtTime(v, t) { assert.ok(Number.isFinite(v) && v > 0, 'exp ramp to ' + v); this.chk(t); this.calls.push(['exp', v, t]); return this; }
  setTargetAtTime(v, t, k) { assert.ok(Number.isFinite(v)); this.chk(t); this.calls.push(['tgt', v, t, k]); return this; }
  cancelScheduledValues(t) { this.calls.push(['cancel', t]); return this; }
}
function makeFake() {
  const log = { ctxs: [], nodes: [] };
  class Node {
    constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.disc = 0; this.conn = 0; log.nodes.push(this); }
    connect(d) { assert.ok(d, 'connect to nothing'); this.conn++; return d; }
    disconnect() { this.disc++; }
  }
  class Src extends Node {
    start(t = 0) { assert.equal(this.started, undefined, 'started twice'); assert.ok(Number.isFinite(t) && t >= 0); this.started = t; }
    stop(t = 0) { assert.notEqual(this.started, undefined, 'stop before start'); assert.ok(Number.isFinite(t)); this.stopped = t; }
  }
  class AC {
    constructor() {
      this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.calls = [];
      this.destination = new Node(this, 'dest'); log.ctxs.push(this);
    }
    resume() { this.calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
    suspend() { this.calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
    createOscillator() { const n = new Src(this, 'osc'); n.frequency = new Param(440); n.detune = new Param(0); n.type = 'sine'; return n; }
    createBufferSource() { const n = new Src(this, 'buf'); n.playbackRate = new Param(1); return n; }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
    createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); return n; }
    createDelay() { const n = new Node(this, 'delay'); n.delayTime = new Param(0); return n; }
    createConvolver() { return new Node(this, 'conv'); }
    createWaveShaper() { return new Node(this, 'shaper'); }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Param(0); return n; }
    createDynamicsCompressor() {
      const n = new Node(this, 'comp');
      for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0);
      return n;
    }
    createBuffer(ch, len) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { getChannelData: i => d[i] }; }
  }
  return { AC, log };
}
const sources = log => log.nodes.filter(n => n.kind === 'osc' || n.kind === 'buf');
const started = log => sources(log).filter(n => n.started !== undefined);
const alive = (log, base) => log.nodes.filter(n => !base.has(n) && n.kind !== 'dest' && n.disc === 0).length;

function setup() {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setInterval'] });
  const { AC, log } = makeFake(), audio = createAudio(AC);
  audio.unlock();
  const ctx = log.ctxs[0];
  const adv = sec => { for (let i = 0; i < Math.round(sec / .05); i++) { ctx.currentTime += .05; mock.timers.tick(50); } };
  return { audio, log, ctx, adv, base: new Set(log.nodes) };
}
const done = () => mock.timers.reset();
const allStopped = log => {
  for (const s of started(log)) assert.ok(s.stopped !== undefined && s.stopped >= s.started, 'source never stopped');
};

test('import has no side effects', async () => {
  const { AC, log } = makeFake();
  globalThis.AudioContext = AC;
  try {
    const m = await import('./audio.mjs?fresh');
    assert.equal(log.ctxs.length, 0);
    assert.equal(typeof m.createAudio, 'function');
    assert.deepEqual(m.SCENES, ['title', 'hub', 'doors', 'combat', 'boss', 'shop', 'dead', 'won']);
    assert.equal(log.ctxs.length, 0);
  } finally { delete globalThis.AudioContext; }
  assert.equal(SFX.length, 68);
  for (const n of ['select', 'tick', 'bighit', 'boss', 'won', 'level', 'revive', 'phase', 'warn']) assert.ok(SFX.includes(n), n);
});

test('no-op with AC undefined', () => {
  const a = createAudio(undefined);
  a.unlock(); a.volume({ master: .5 }); a.music('title'); a.music('combat', { zone: 2 }); a.music(null);
  a.sfx('select'); a.sfx('nope'); a.suspend(); a.resume();
});

test('no-op before unlock', () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setInterval'] });
  const { AC, log } = makeFake(), a = createAudio(AC);
  a.volume({ music: .2 }); a.music('hub'); a.sfx('select'); a.suspend(); a.resume();
  assert.equal(log.ctxs.length, 0);
  assert.equal(log.nodes.length, 0);
  mock.timers.tick(1000);
  assert.equal(log.nodes.length, 0);
  done();
});

test('pre-unlock music request starts at unlock', () => {
  const { AC, log } = makeFake(), a = createAudio(AC);
  mock.timers.enable({ apis: ['setInterval'] });
  a.music('hub'); a.unlock();
  assert.ok(started(log).length > 0);
  done();
});

test('every sfx plays, creates nodes, stops them', () => {
  assert.equal(SFX.length, new Set(SFX).size);
  for (const name of SFX) {
    const { audio, log, adv, base } = setup();
    const n0 = log.nodes.length;
    audio.sfx(name);
    assert.ok(log.nodes.length > n0, name + ' made no nodes');
    audio.sfx(name, { pitch: 7, gain: .5 });
    audio.sfx(name, { pitch: NaN, gain: NaN });
    adv(7);
    allStopped(log);
    assert.equal(alive(log, base), 0, name + ' leaked nodes');
    done();
  }
});

test('unknown sfx name does not throw', () => {
  const { audio, log } = setup();
  const n0 = log.nodes.length;
  for (const n of ['nope', '', undefined, null, 'constructor', '__proto__', 'toString', 42]) audio.sfx(n);
  assert.equal(log.nodes.length, n0);
  done();
});

test('every scene x zone schedules notes', () => {
  for (const scene of SCENES) for (let zone = 0; zone < 4; zone++) {
    const { audio, log, adv } = setup();
    audio.music(scene, { zone });
    adv(.3);
    const early = started(log).length;
    adv(6);
    assert.ok(started(log).length > early, scene + zone + ' scheduled nothing more');
    audio.music(null); adv(4);
    allStopped(log);
    done();
  }
});

test('same scene+zone is a no-op, new zone crossfades', () => {
  const { audio, log, adv } = setup();
  audio.music('combat', { zone: 1 }); adv(1);
  const n = log.nodes.length;
  audio.music('combat', { zone: 1 });
  assert.equal(log.nodes.length, n);
  audio.music('combat', { zone: 2 });
  assert.ok(log.nodes.length > n);
  audio.music(null); adv(6);
  allStopped(log);
  done();
});

test('music(null) stops scheduling', () => {
  const { audio, log, adv, base } = setup();
  audio.music('combat', { zone: 1 }); adv(3);
  audio.music(null); adv(3);
  const n = started(log).length;
  adv(5);
  assert.equal(started(log).length, n);
  assert.equal(alive(log, base), 0);
  allStopped(log);
  done();
});

test('node count stays bounded over 60 s', () => {
  const { audio, log, adv, base } = setup();
  audio.music('boss', { zone: 3 });
  let max = 0;
  for (let s = 0; s < 60; s++) {
    audio.sfx(SFX[s % SFX.length]);
    if (s === 20) audio.music('doors');
    if (s === 40) audio.music('combat', { zone: 0 });
    adv(1);
    max = Math.max(max, alive(log, base));
  }
  assert.ok(max < 400, 'alive nodes peaked at ' + max);
  assert.ok(started(log).length > 500);
  audio.music(null); adv(6);
  allStopped(log);
  assert.equal(alive(log, base), 0);
  done();
});

test('volume ramps and clamps; suspend/resume reach the context', () => {
  const { audio, ctx, log } = setup();
  const g = log.nodes.filter(n => n.kind === 'gain' && n.gain.calls.length === 0);
  audio.volume({ master: 5, sfx: -1, music: NaN });
  const tg = log.nodes.filter(n => n.kind === 'gain').flatMap(n => n.gain.calls.filter(c => c[0] === 'tgt').map(c => c[1]));
  assert.ok(tg.includes(1) && tg.includes(0));
  assert.ok(g.length > 0);
  audio.suspend(); audio.resume();
  assert.deepEqual(ctx.calls.slice(-2), ['suspend', 'resume']);
  done();
});
