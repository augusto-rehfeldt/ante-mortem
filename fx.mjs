// Canvas effects over the stage: ambient motes per river, shard bursts, lightning, rings, rays and slashes.
export function createFx(canvas) {
  // drawn at a quarter of the stage's size and scaled up unsmoothed, so every effect lands on the same chunky pixels as the sprites
  const g = canvas.getContext('2d'), W = 1280, H = 720, Q = W / canvas.width, snap = (v) => Math.round(v / Q) * Q;
  let parts = [], bolts = [], rings = [], rays = [], kind = null, acc = 0, calm = false;
  const R = Math.random, rnd = (a, b) => a + R() * (b - a);
  const AMB = {
    mist: () => ({ x: rnd(0, W), y: rnd(380, H), vx: rnd(-14, 14), vy: rnd(-6, 2), life: rnd(5, 9), size: rnd(40, 110), color: '63,182,201', a: 0.05, shape: 'glow' }),
    firefly: () => ({ x: rnd(0, W), y: rnd(200, H), vx: rnd(-10, 10), vy: rnd(-12, 4), life: rnd(3, 6), size: rnd(2, 4), color: '120,230,240', a: 0.8, shape: 'dot', tw: rnd(2, 6) }),
    ember: () => ({ x: rnd(0, W), y: H + 10, vx: rnd(-20, 20), vy: rnd(-90, -40), life: rnd(3, 6), size: rnd(1.5, 4), color: '255,' + Math.round(rnd(110, 190)) + ',50', a: 0.9, shape: 'dot', tw: rnd(4, 9) }),
    petal: () => ({ x: rnd(0, W), y: -10, vx: rnd(-25, 10), vy: rnd(22, 50), life: rnd(8, 13), size: rnd(4, 8), color: '196,150,225', a: 0.6, shape: 'petal', rot: rnd(0, 6), vr: rnd(-2, 2) }),
    wisp: () => ({ x: rnd(0, W), y: H + 10, vx: rnd(-8, 8), vy: rnd(-50, -20), life: rnd(4, 8), size: rnd(2, 5), color: '130,230,140', a: 0.7, shape: 'dot', tw: rnd(1, 4) }),
  };
  const RATE = { mist: 5, firefly: 5, ember: 14, petal: 5, wisp: 8 };
  function burst(x, y, { n = 14, color = '201,106,50', speed = 260, size = 7, shape = 'shard', life = 0.8, grav = 520, up = 0 } = {}) {
    if (calm) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), v = rnd(0.3, 1) * speed; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: rnd(0.5, 1) * life, size: rnd(0.5, 1) * size, color, a: 1, shape, rot: rnd(0, 6), vr: rnd(-9, 9), g: grav }); }
  }
  const bolt = (x1, y1, x2, y2, color = '255,230,128') => bolts.push({ x1, y1, x2, y2, color, life: 0.28 });
  const ring = (x, y, color = '63,182,201', r = 150) => rings.push({ x, y, color, r, life: 0.5 });
  const sun = (x, y, color = '255,217,138') => rays.push({ x, y, color, life: 0.6 });
  const slash = (x, y, color = '240,98,78') => { for (let i = 0; i < 3; i++) parts.push({ x: x - 60 + i * 14, y: y - 50 + i * 10, vx: 520, vy: 430, life: 0.2, size: 46 - i * 8, color, a: 1, shape: 'line', rot: 0.69, vr: 0, g: 0 }); };
  function frame(dt) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(1 / Q, 0, 0, 1 / Q, 0, 0);
    if (kind && !calm) { acc += dt * RATE[kind]; while (acc > 1) { acc--; const p = AMB[kind](); p.max = p.life; p.amb = true; parts.push(p); } }
    g.globalCompositeOperation = 'lighter';
    parts = parts.filter((p) => (p.life -= dt) > 0);
    for (const p of parts) {
      p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.vr) p.rot += p.vr * dt;
      const k = p.amb ? Math.sin(Math.PI * (1 - p.life / p.max)) : Math.min(1, p.life * 3), al = p.a * k * (p.tw ? 0.6 + 0.4 * Math.sin(p.life * p.tw) : 1);
      g.fillStyle = g.strokeStyle = 'rgba(' + p.color + ',' + al.toFixed(3) + ')';
      if (p.shape === 'glow') { const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size); gr.addColorStop(0, 'rgba(' + p.color + ',' + al.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + p.color + ',0)'); g.fillStyle = gr; g.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2); }
      else if (p.shape === 'dot') { const d = Q * Math.max(1, Math.round(p.size / 2.5)); g.fillRect(snap(p.x), snap(p.y), d, d); }
      else { g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        if (p.shape === 'line') { g.lineWidth = 8; g.beginPath(); g.moveTo(-p.size, 0); g.lineTo(p.size, 0); g.stroke(); }
        else if (p.shape === 'petal') { g.beginPath(); g.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, 7); g.fill(); }
        else { g.restore(); g.globalCompositeOperation = 'source-over'; const d = Q * Math.max(1, Math.round(p.size / 3)); g.fillRect(snap(p.x), snap(p.y), d, d); g.globalCompositeOperation = 'lighter'; g.save(); } // shards are square chips
        g.restore(); }
    }
    bolts = bolts.filter((b) => (b.life -= dt) > 0);
    for (const b of bolts) {
      g.shadowBlur = 0; g.shadowColor = 'rgb(' + b.color + ')';
      for (const [w, c] of [[12, 'rgba(' + b.color + ',' + (b.life * 2.4).toFixed(2) + ')'], [4, 'rgba(255,255,255,' + (b.life * 3.4).toFixed(2) + ')']]) {
        g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(b.x1, b.y1);
        for (let i = 1; i < 9; i++) { const t = i / 9; g.lineTo(b.x1 + (b.x2 - b.x1) * t + rnd(-26, 26), b.y1 + (b.y2 - b.y1) * t + rnd(-10, 10)); }
        g.lineTo(b.x2, b.y2); g.stroke();
      }
      g.shadowBlur = 0;
    }
    rings = rings.filter((r) => (r.life -= dt) > 0);
    for (const r of rings) { const t = 1 - r.life / 0.5; g.lineWidth = 8; g.strokeStyle = 'rgba(' + r.color + ',' + (1 - t).toFixed(2) + ')'; g.beginPath(); g.arc(r.x, r.y, 30 + r.r * t, 0, 7); g.stroke(); }
    rays = rays.filter((r) => (r.life -= dt) > 0);
    for (const r of rays) { const t = 1 - r.life / 0.6; g.fillStyle = 'rgba(' + r.color + ',' + (0.5 * (1 - t)).toFixed(2) + ')'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + t; g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x + Math.cos(a - 0.07) * 900, r.y + Math.sin(a - 0.07) * 900); g.lineTo(r.x + Math.cos(a + 0.07) * 900, r.y + Math.sin(a + 0.07) * 900); g.fill(); } }
    g.globalCompositeOperation = 'source-over';
  }
  return { frame, burst, bolt, ring, sun, slash, ambient(k) { kind = k; }, calm(v) { calm = v; }, clear() { parts = parts.filter((p) => p.amb); bolts = []; rings = []; rays = []; } };
}
