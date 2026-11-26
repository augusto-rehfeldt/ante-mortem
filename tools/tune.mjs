// node tools/tune.mjs unit growth [runs] [dashP] [hurt] [zone,zone,zone,zone] — bot results for a health curve: wins, and per room the hands it took
import * as E from '../engine.mjs';
process.env.NODE_TEST_CONTEXT = 'skip';
const { bot } = await import('../test_engine.mjs');
const [unit, growth, N = 60] = process.argv.slice(2).map(Number);
E.TUNE.unit = unit; E.TUNE.growth = growth; if (process.argv[6]) E.TUNE.hurt = +process.argv[6]; if (process.argv[7]) E.TUNE.zone = process.argv[7].split(',').map(Number);
const pow = {}, hp = {}, hands = {}; let wins = 0, depth = 0, time = 0;
for (let i = 0; i < N; i++) { const tr = []; const s = bot(500 + i, E.newMeta(), {}, tr, { dashP: +process.argv[5] || 0.8 }); wins += s.phase === 'won'; depth += s.depth; time += s.stats.time;
  let last = null; for (const [d, p, h, n] of tr) { (pow[d] ||= []).push(p); (hp[d] ||= []).push(h); if (last && d === last[0] + 1) (hands[last[0]] ||= []).push(n - last[1]); last = [d, n]; } }
const avg = (a, f = 0) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(f);
console.log('unit', unit, 'growth', growth, 'wins', wins + '/' + N, 'depth', (depth / N).toFixed(1), 'min', (time / N / 60).toFixed(1));
console.log('power', Object.keys(pow).map((d) => d + ':' + avg(pow[d])).join(' '));
console.log('hp   ', Object.keys(hp).map((d) => d + ':' + avg(hp[d]) + '(' + hp[d].length + ')').join(' '));
console.log('hands', Object.keys(hands).map((d) => d + ':' + avg(hands[d], 1)).join(' '));
