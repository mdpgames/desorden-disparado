// Dibuja el tablero, el lanzador y la puntería en un canvas. Solo pide cuadros cuando algo se mueve.
import { BALLS, asset } from './data.js';
import { COLS, RH, WORLD_W, WORLD_H, LINE_Y, LINE_ROW, LAUNCH, MIN_ANGLE, WILD, BOMB, cellPos, trace, neighbors } from './engine.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const easeOut = (t) => 1 - (1 - t) ** 3;
const backOut = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const spring = (t, turns = 2.5) => Math.sin(t * Math.PI * 2 * turns) * Math.exp(-4.5 * t) * (1 - t); // va y vuelve hasta quedarse quieto
const mix = (a, b, k) => a + (b - a) * k;
const SPEED = 21; // bolas por segundo
const NEXT = { x: LAUNCH.x - 2.05, y: LAUNCH.y + 0.36, s: 0.82 };
const OVER = 0.2; // cuánto sobresale el toldo de cada lado
const FLOOR = WORLD_H - 0.04;
const HALO = 1.4; // el dibujo de cada bola incluye su sombra
const INK = '#4a2e3a';
const FONT = '"Lilita One", sans-serif';

const load = (path) => { const i = new Image(); i.src = asset(path); return i; };
const balls = BALLS.map(({ file }) => load(`arte/bolas/${file}.webp`));
const pieces = Object.fromEntries(['techo', 'horqueta', 'base'].map((n) => [n, load(`arte/piezas/${n}.webp`)]));
const poses = Object.fromEntries(['apunta', 'festeja', 'triste'].map((n) => [n, load(`arte/mascota/${n}.webp`)]));
export const imagesReady = Promise.all([...balls, ...Object.values(pieces), ...Object.values(poses)].map((i) => i.decode().catch(() => {})));
const tall = (img, w) => (w * (img.naturalHeight || 1)) / (img.naturalWidth || 1); // alto que le toca por su dibujo
const beamTall = () => tall(pieces.techo, WORLD_W + OVER * 2);

export class BoardView {
  // on: { fire(angle), swap(), low(), bounce(), thud(n) }
  constructor(canvas, on) {
    Object.assign(this, { canvas, on, ctx: canvas.getContext('2d'), tweens: [], actors: [], parts: [], rings: [], floats: [], frame: 0, frames: 0, locked: false, angle: Math.PI / 2, aiming: false, mood: 'apunta' });
    this.listen();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  setGame(game, { deal = true } = {}) {
    Object.assign(this, { game, tweens: [], actors: [], parts: [], rings: [], floats: [], aiming: false, angle: Math.PI / 2, mood: 'apunta', wave: null, rowIn: null, slide: 1, kick: 0, hop: 0, shake: 0, sag: 0, queued: null });
    this.grid = Int8Array.from(game.grid);
    this.drop = game.drop;
    this.meter = null;
    this.locked = false;
    this.resize();
    if (deal && !still.matches) {
      this.locked = true;
      this.rowIn = 0;
      this.tween(820, (t) => { this.rowIn = t * 17; }, 0, () => { this.rowIn = null; this.locked = false; });
      this.tween(700, (t) => { this.sag = spring(t, 2) * 0.35; }, 0, () => { this.sag = 0; });
    }
  }

  // ---------------------------------------------------------- medidas

  resize() {
    const c = this.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2.5, devicePixelRatio || 1);
    if (this.w !== w || this.h !== h || this.dpr !== dpr) {
      Object.assign(this, { w, h, dpr });
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    this.beamH = beamTall();
    const u = Math.min(84, w / (WORLD_W + OVER * 2), h / (WORLD_H + this.beamH));
    const spare = h - (WORLD_H + this.beamH) * u;
    this.ox = (w - WORLD_W * u) / 2;
    this.oy = this.beamH * u + spare * 0.4;
    if (u !== this.u || dpr !== this.spriteDpr) { this.u = u; this.makeSprites(); }
    this.paint();
  }
  makeSprites() {
    this.spriteDpr = this.dpr;
    const { u, dpr } = this;
    // Cada dibujo se achica una sola vez, con su sombra blanda incluida.
    const small = (img, w, pad = 0, drop = 0) => {
      const h = tall(img, w);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((w + pad * 2) * dpr));
      c.height = Math.max(1, Math.round((h + pad * 2) * dpr));
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      if (drop) Object.assign(x, { shadowColor: 'rgba(70,30,70,.38)', shadowBlur: drop * 1.5 * dpr, shadowOffsetY: drop * dpr });
      if (img.naturalWidth) x.drawImage(img, pad * dpr, pad * dpr, w * dpr, h * dpr);
      return Object.assign(c, { w: w + pad * 2, h: h + pad * 2, pad });
    };
    this.sprites = balls.map((i) => small(i, u, ((HALO - 1) / 2) * u, 0.07 * u));
    this.beam = small(pieces.techo, (WORLD_W + OVER * 2) * u);
    this.fork = small(pieces.horqueta, 1.62 * u);
    this.base = small(pieces.base, 2.25 * u);
    this.pets = Object.fromEntries(Object.entries(poses).map(([k, i]) => [k, small(i, (2.6 * u * i.naturalWidth) / (i.naturalHeight || 1) || 1)]));
  }
  px(x) { return this.ox + x * this.u; }
  py(y) { return this.oy + y * this.u; }

  // ---------------------------------------------------------- puntería

  listen() {
    const c = this.canvas;
    let press = null;
    const at = (e) => { const b = c.getBoundingClientRect(); return { x: (e.clientX - b.left - this.ox) / this.u, y: (e.clientY - b.top - this.oy) / this.u }; };
    const low = (p) => p.y > LINE_Y + 0.25;
    const aim = (p) => {
      if (low(p)) { this.stopAim(); return; }
      this.setAngle(Math.atan2(LAUNCH.y - p.y, p.x - LAUNCH.x));
    };
    c.addEventListener('pointerdown', (e) => {
      if (!this.game || !e.isPrimary || e.button > 0) return;
      const p = at(e);
      press = { from: p, low: low(p), trail: [] };
      try { c.setPointerCapture(e.pointerId); } catch { /* puntero de prueba */ }
      if (!press.low) { aim(p); press.trail.push({ t: e.timeStamp, a: this.angle }); }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.game || !e.isPrimary || (!press && e.pointerType !== 'mouse')) return;
      aim(at(e));
      if (press && this.aiming) press.trail.push({ t: e.timeStamp, a: this.angle });
    });
    c.addEventListener('pointerup', (e) => {
      if (!press || !e.isPrimary) return;
      const was = press;
      press = null;
      const p = at(e);
      if (low(p)) {
        this.stopAim();
        if (!was.low) return; // volvió abajo a propósito: tiro cancelado
        if (p.x > NEXT.x - 0.8 && p.x < LAUNCH.x + 1.2) this.on.swap(); else this.on.low();
        return;
      }
      // Al levantar el dedo la yema rueda y corre la puntería: vale el ángulo de un instante antes.
      let { angle } = this;
      if (e.pointerType !== 'mouse') {
        const calm = was.trail.filter((s) => s.t <= e.timeStamp - 60).at(-1);
        if (calm && Math.abs(calm.a - angle) < 0.05) angle = calm.a;
      }
      if (e.pointerType !== 'mouse') this.stopAim();
      this.on.fire(angle);
    });
    c.addEventListener('pointercancel', () => { press = null; this.stopAim(); });
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !press) this.stopAim(); });
  }
  setAngle(a) {
    if (a < -Math.PI / 2) a = Math.PI; // abajo a la izquierda
    this.angle = Math.min(Math.PI - MIN_ANGLE, Math.max(MIN_ANGLE, a));
    this.aiming = true;
    this.paint();
  }
  stopAim() { if (this.aiming) { this.aiming = false; this.paint(); } }

  // ---------------------------------------------------------- animación

  tween(dur, step, delay = 0, done) {
    const t = { start: performance.now() + delay, dur: still.matches ? Math.min(dur, 120) : dur, step, done };
    this.tweens.push(t);
    this.paint();
    return t;
  }
  jolt(size) { if (!still.matches) this.tween(280, (t) => { this.shake = size * (1 - t) ** 2; }, 0, () => { this.shake = 0; }); }

  // La partida ya resolvió el tiro; acá se cuenta con movimiento.
  shot(r, { land, end }) {
    this.locked = true;
    const { points } = r;
    const legs = points.slice(1).map((p, n) => Math.hypot(p.x - points[n].x, p.y - points[n].y));
    const total = legs.reduce((a, b) => a + b, 0) || 0.01;
    const lively = !still.matches;
    const fly = { k: r.ball, x: points[0].x, y: points[0].y, dir: -this.angle, sx: 1, sy: 1 };
    this.actors.push(fly);
    // La horqueta retrocede, el carpincho acompaña y entra la bola siguiente.
    this.slide = 0;
    this.tween(260, (t) => { this.slide = lively ? backOut(t) : t; }, 40, () => { this.slide = 1; });
    if (lively) this.tween(420, (t) => { this.kick = t < 0.12 ? t / 0.12 : Math.cos((t - 0.12) * 11) * Math.exp(-5 * (t - 0.12)); }, 0, () => { this.kick = 0; });
    let bounced = 0;
    let puffed = 0;
    let hitAt = -1;
    this.tween((total / SPEED) * 1000, (t) => {
      let d = t * total;
      const gone = d;
      let n = 0;
      while (n < legs.length - 1 && d > legs[n]) d -= legs[n++];
      const a = points[n];
      const b = points[n + 1];
      const k = legs[n] ? Math.min(1, d / legs[n]) : 1;
      fly.x = mix(a.x, b.x, k);
      fly.y = mix(a.y, b.y, k);
      if (n > bounced) { bounced = n; hitAt = gone; this.on.bounce(); if (lively) this.crumbs(a.x + (a.x < COLS / 2 ? -0.45 : 0.45), a.y, BALLS[r.ball].tint, 4, 0.6); }
      if (!lively) return;
      // Se estira en la dirección del tiro y se aplasta un instante contra la pared.
      const near = hitAt >= 0 ? Math.max(0, 1 - (gone - hitAt) / 0.9) : 0;
      if (near) Object.assign(fly, { dir: 0, sx: 1 - 0.26 * near, sy: 1 + 0.2 * near });
      else { const go = Math.min(1, gone / 0.8); Object.assign(fly, { dir: Math.atan2(b.y - a.y, b.x - a.x), sx: 1 + 0.16 * go, sy: 1 - 0.12 * go }); }
      if (gone - puffed > 0.55) { puffed = gone; const back = Math.min(0.7, d); this.parts.push({ x: fly.x - ((b.x - a.x) / (legs[n] || 1)) * back, y: fly.y - ((b.y - a.y) / (legs[n] || 1)) * back, vx: 0, vy: 0, g: 0, r: 0.2, c: BALLS[r.ball].tint, t0: performance.now(), life: 260, puff: 1 }); }
    }, 0, () => {
      this.remove(fly);
      this.land(r, end, Math.atan2(fly.y - points.at(-2).y, fly.x - points.at(-2).x));
      land();
    });
  }
  // La onda del choque: las vecinas se corren y vuelven como un resorte, y las de atrás un poco menos.
  ripple(cell, dir, power = 1) {
    const at = cellPos(cell, this.drop);
    const wave = new Map([[cell, { nx: Math.cos(dir), ny: Math.sin(dir), amp: 0.1 * power, wait: 0, self: 1 }]]);
    let ring = [cell];
    for (const [amp, wait] of [[0.15, 0.03], [0.08, 0.1], [0.04, 0.17]]) {
      const next = [];
      for (const i of ring) for (const j of neighbors(i)) {
        if (wave.has(j)) continue;
        const p = cellPos(j, this.drop);
        const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
        wave.set(j, { nx: (p.x - at.x) / d, ny: (p.y - at.y) / d, amp: amp * power, wait });
        next.push(j);
      }
      ring = next;
    }
    this.wave = wave;
    this.tween(560, (t) => { if (this.wave === wave) this.waveT = t; }, 0, () => { if (this.wave === wave) this.wave = null; });
    this.waveT = 0;
  }
  land(r, end, dir) {
    const { game } = this;
    const { drop } = this;
    const quick = still.matches;
    this.grid = Int8Array.from(game.grid);
    const many = r.popped.length + r.fallen.length;
    if (!quick) {
      this.ripple(r.cell, dir, r.ball === BOMB ? 2 : 1);
      const p = cellPos(r.cell, drop);
      if (!r.popped.length) this.crumbs(p.x + Math.cos(dir) * 0.4, p.y + Math.sin(dir) * 0.4, BALLS[r.ball].tint, 5, 0.5);
      if (r.ball === BOMB) { this.jolt(0.3); this.ring(p.x, p.y, 2.6, '#ffd873', 420); } else if (many >= 6) this.jolt(Math.min(0.2, many * 0.012));
    }
    const step = r.ball === BOMB ? 12 : Math.min(46, 460 / Math.max(1, r.popped.length));
    r.popped.forEach((i, n) => {
      const p = cellPos(i, drop);
      const a = { k: r.kinds[i], ...p };
      this.actors.push(a);
      if (quick) { this.tween(120, (t) => { a.a = 1 - t; }, 0, () => this.remove(a)); return; }
      // Se encoge, se infla y revienta en miguitas.
      this.tween(190, (t) => { a.s = t < 0.45 ? 1 - 0.2 * Math.sin((t / 0.45) * Math.PI * 0.5) : mix(0.8, 1.3, easeOut((t - 0.45) / 0.55)); }, n * step, () => {
        this.remove(a);
        const { tint } = BALLS[a.k];
        this.crumbs(p.x, p.y, tint, r.popped.length > 9 ? 6 : 10);
        this.ring(p.x, p.y, 0.95, tint);
      });
    });
    const after = r.popped.length * step + 60;
    r.fallen.forEach((i, n) => {
      const p = cellPos(i, drop);
      const a = { k: r.kinds[i], ...p };
      this.actors.push(a);
      if (quick) { this.tween(120, (t) => { a.a = 1 - t; }, 0, () => this.remove(a)); return; }
      // Cae girando, rebota en el piso y se deshace.
      const vx = (Math.random() - 0.5) * 2.6;
      const spin = (Math.random() - 0.5) * 5;
      const far = FLOOR - 0.5 - p.y;
      const G = 34;
      const up = 2.2 + Math.random() * 1.6;
      const down = (up + Math.sqrt(up * up + 2 * G * far)) / G;
      const hop = 0.26 + Math.random() * 0.1;
      const secs = down + hop;
      const vb = (G * hop) / 2;
      let hit = false;
      const wait = after + Math.min(260, n * 24) + Math.random() * 40;
      this.tween(secs * 1000, (t) => {
        const s = t * secs;
        a.x = Math.min(COLS - 0.5, Math.max(0.5, p.x + vx * s));
        a.rot = spin * s;
        if (s < down) { a.y = p.y - up * s + (G / 2) * s * s; return; }
        const b = s - down;
        a.y = FLOOR - 0.5 - vb * b + (G / 2) * b * b;
        const flat = Math.max(0, 1 - b / 0.09);
        Object.assign(a, { dir: 0, sx: 1 + 0.3 * flat, sy: 1 - 0.3 * flat });
        if (flat) a.y += 0.15 * flat;
        if (!hit) { hit = true; this.on.thud(n); }
      }, wait, () => { this.remove(a); this.crumbs(a.x, FLOOR - 0.4, BALLS[a.k].tint, r.fallen.length > 12 ? 4 : 8, 0.8); });
    });
    if (r.missed) { this.meter = 1; this.tween(420, (t) => { this.meter = 1 - backOut(t); }, 0, () => { this.meter = null; }); }
    const finish = () => { this.locked = false; end(); };
    if (r.lowered) this.moveCeiling(140, finish); else this.tween(1, () => {}, r.popped.length ? Math.min(after, 260) : 40, finish);
    this.paint();
  }
  remove(a) { const n = this.actors.indexOf(a); if (n >= 0) this.actors.splice(n, 1); }
  // El toldo se mueve hasta donde dice la partida y queda colgando un instante.
  moveCeiling(delay, done) {
    const from = this.drop;
    const to = this.game.drop;
    this.tween(300, (t) => { this.drop = mix(from, to, still.matches ? 1 : backOut(t)); }, delay, () => {
      this.drop = to;
      if (!still.matches) {
        this.jolt(to > from ? 0.12 : 0.05);
        this.tween(520, (t) => { this.sag = spring(t, 2) * 0.3; }, 0, () => { this.sag = 0; });
        if (to > from) for (let x = 0.5; x < COLS; x += 1) this.crumbs(x, to * RH + 0.05, '#fbe6cf', 2, 0.4);
      }
      if (done) done();
    });
  }
  swap() {
    this.slide = -1;
    this.tween(240, (t) => { this.slide = -1 + t; }, 0, () => { this.slide = 1; });
  }
  // La bola nueva entra en la horqueta con un rebote: Petardo y Comodín.
  pop() { if (still.matches) { this.paint(); return; } this.tween(320, (t) => { this.puff = spring(t, 1.5) * 0.5; }, 0, () => { this.puff = 0; }); }
  // Bolas que se van fuera de un tiro: Seguir.
  scatter(list) {
    const { drop } = this;
    this.grid = Int8Array.from(this.game.grid);
    list.forEach(({ i, k }) => {
      const p = cellPos(i, drop);
      const a = { k, ...p };
      this.actors.push(a);
      const vx = (Math.random() - 0.5) * 8;
      this.tween(560 + Math.random() * 160, (t) => { a.x = p.x + vx * t; a.y = p.y - 3 * t + 9 * t * t; a.rot = vx * t; }, 0, () => { this.remove(a); if (!still.matches) this.crumbs(a.x, a.y, BALLS[k].tint, 6); });
    });
    this.moveCeiling(150);
  }
  say(text, x, y, big) { this.floats.push({ text, x, y, t0: performance.now(), big, tilt: big ? (Math.random() - 0.5) * 0.14 : 0 }); this.paint(); }
  feel(mood, ms = 1100) {
    this.mood = mood;
    const token = (this.moodToken = {});
    if (mood === 'festeja' && !still.matches) this.tween(900, (t) => { this.hop = Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t); }, 0, () => { this.hop = 0; });
    if (ms) this.tween(1, () => {}, ms, () => { if (this.moodToken === token) this.mood = this.danger ? 'triste' : 'apunta'; });
  }
  // Miguitas de plastilina.
  crumbs(x, y, color, n, force = 1) {
    const t0 = performance.now();
    if (this.parts.length > 170) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (1.5 + Math.random() * 4.5) * force;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * force, g: 16, r: 0.06 + Math.random() * 0.1, c: color, t0, life: 380 + Math.random() * 320, flat: 0.7 + Math.random() * 0.3, tilt: Math.random() * 3 });
    }
  }
  ring(x, y, size, color, life = 280) { this.rings.push({ x, y, size, c: color, life, t0: performance.now() }); }
  confetti() {
    if (still.matches) return;
    const t0 = performance.now();
    for (let i = 0; i < 90; i++) this.parts.push({ x: Math.random() * COLS, y: -1 - Math.random() * 5, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, g: 2.4, r: 0.1 + Math.random() * 0.13, c: BALLS[i % 6].tint, t0, life: 2400, flat: 0.6 + Math.random() * 0.4, tilt: Math.random() * 3, turn: (Math.random() - 0.5) * 8 });
    this.paint();
  }

  paint() { if (!this.frame) this.frame = requestAnimationFrame((t) => this.draw(t)); }

  // ---------------------------------------------------------- dibujo

  draw(now) {
    this.frame = 0;
    if (!this.game || !this.sprites || !this.w) return;
    this.frames++;
    const run = this.tweens;
    this.tweens = [];
    const keep = [];
    for (const t of run) {
      if (now < t.start) { keep.push(t); continue; }
      const p = Math.min(1, (now - t.start) / t.dur);
      t.step(p);
      if (p < 1) keep.push(t);
      else if (t.done) t.done();
    }
    this.tweens = keep.concat(this.tweens);
    if (!this.game) return;

    const c = this.ctx;
    const { u, game } = this;
    this.danger = game.lowest() >= LINE_ROW - 2;
    if (this.mood !== 'festeja') this.mood = this.danger ? 'triste' : 'apunta';
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    if (this.shake > 0.004) c.translate((Math.random() - 0.5) * this.shake * u, (Math.random() - 0.5) * this.shake * u);
    this.drawTray(c);
    if (this.aiming && !this.locked && game.status === 'jugando') this.drawAim(c);

    const off = this.drop * RH;
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] < 0) continue;
      const p = cellPos(i);
      let { x } = p;
      let y = p.y + off;
      const look = {};
      if (this.rowIn !== null) {
        const t = Math.min(1, Math.max(0, (this.rowIn - Math.floor(i / COLS) - (i % COLS) * 0.22) / 4));
        if (t <= 0) continue;
        look.s = backOut(t);
        y -= (1 - easeOut(t)) * 1.2;
      }
      const w = this.wave?.get(i);
      if (w) {
        const t = Math.max(0, (this.waveT - w.wait) / (1 - w.wait));
        const k = spring(t, 1.6) * w.amp * 1.6;
        x += w.nx * k;
        y += w.ny * k;
        const q = w.self ? (t < 0.12 ? t / 0.12 : Math.exp(-6 * (t - 0.12)) * Math.cos((t - 0.12) * 20)) * 0.24 : k;
        Object.assign(look, { dir: Math.atan2(w.ny, w.nx), sx: 1 - q, sy: 1 + q * 0.75 });
      }
      this.ball(c, this.grid[i], x, y, look);
    }
    this.drawAwning(c);
    this.drawLauncher(c);
    for (const a of this.actors) this.ball(c, a.k, a.x, a.y, a);
    this.drawFx(c, now);
    if (this.tweens.length || this.parts.length || this.rings.length || this.floats.length) this.paint();
  }

  // s: tamaño; dir, sx, sy: aplastar o estirar en una dirección; rot: giro; a: transparencia.
  ball(c, k, x, y, { s = 1, a = 1, dir = 0, sx = 1, sy = 1, rot = 0 } = {}) {
    if (a <= 0 || s <= 0) return;
    const d = this.u * HALO * s;
    c.globalAlpha = a;
    if (sx === 1 && sy === 1 && !rot) c.drawImage(this.sprites[k], this.px(x) - d / 2, this.py(y) - d / 2, d, d);
    else {
      c.save();
      c.translate(this.px(x), this.py(y));
      c.rotate(dir);
      c.scale(sx, sy);
      c.rotate(rot - dir);
      c.drawImage(this.sprites[k], -d / 2, -d / 2, d, d);
      c.restore();
    }
    c.globalAlpha = 1;
  }

  // La bandeja hundida donde se juega, y la línea roja.
  drawTray(c) {
    const { u } = this;
    const x0 = this.px(0);
    const w = WORLD_W * u;
    const head = this.py(-this.beamH * 0.6);
    const y = this.py(LINE_Y);
    c.fillStyle = 'rgba(116,72,128,.2)';
    c.beginPath();
    c.roundRect(x0, head, w, y - head, [0, 0, u * 0.3, u * 0.3]);
    c.fill();
    const side = Math.max(3, u * 0.1);
    c.fillStyle = 'rgba(255,244,230,.55)';
    for (const x of [x0 - side, x0 + w]) { c.beginPath(); c.roundRect(x, head, side, y - head, side / 2); c.fill(); }
    // La línea: rollitos de plastilina coral. Con peligro se juntan y engordan.
    const n = 15;
    const gap = w / n;
    const fat = u * (this.danger ? 0.17 : 0.11);
    const len = gap * (this.danger ? 0.92 : 0.62);
    for (let i = 0; i < n; i++) {
      const x = x0 + gap * (i + 0.5) - len / 2;
      c.fillStyle = this.danger ? '#a82a24' : '#c04a40';
      c.beginPath(); c.roundRect(x, y - fat / 2 + fat * 0.22, len, fat, fat / 2); c.fill();
      c.fillStyle = this.danger ? '#e5463a' : '#e56a5c';
      c.beginPath(); c.roundRect(x, y - fat / 2, len, fat, fat / 2); c.fill();
    }
  }
  // El toldo. Cuando baja, la lona se desenrolla: se ve cuántas filas bajó.
  drawAwning(c) {
    const { u, beam } = this;
    const x = this.px(-OVER);
    const head = this.py(-this.beamH);
    const top = this.py(this.drop * RH - this.beamH);
    const more = top - head;
    if (more > 0.5) {
      // Un paño por fila, a su tamaño real: la textura no se estira.
      const row = RH * u;
      const k = beam.height / beam.h;
      for (let y = top + u * 0.12; y > head; y -= row) {
        const cut = Math.max(0, head - (y - row));
        c.drawImage(beam, 0, (beam.h * 0.09 + cut) * k, beam.width, (row - cut) * k, x, y - row + cut, beam.w, row - cut);
      }
      for (let y = top; y > head + u * 0.2; y -= RH * u) {
        const g = c.createLinearGradient(0, y - u * 0.16, 0, y + u * 0.04);
        g.addColorStop(0, 'rgba(110,40,60,0)');
        g.addColorStop(1, 'rgba(110,40,60,.3)');
        c.fillStyle = g;
        c.fillRect(x, y - u * 0.16, beam.w, u * 0.2);
      }
    }
    const h = beam.h * (1 + (this.sag || 0));
    const shade = c.createLinearGradient(0, top + h * 0.8, 0, top + h + u * 0.35);
    shade.addColorStop(0, 'rgba(90,40,80,.26)');
    shade.addColorStop(1, 'rgba(90,40,80,0)');
    c.fillStyle = shade;
    c.fillRect(this.px(0), top + h * 0.8, WORLD_W * u, h * 0.2 + u * 0.35);
    c.drawImage(beam, x, top, beam.w, h);
  }

  drawAim(c) {
    const { game, u } = this;
    const t = trace(this.grid, this.drop, this.angle);
    let gap = 1;
    let left = t.points.slice(1).reduce((s, b, n) => s + Math.hypot(b.x - t.points[n].x, b.y - t.points[n].y), 0);
    const all = left;
    for (let n = 1; n < t.points.length; n++) {
      const a = t.points[n - 1];
      const b = t.points[n];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      for (; gap < len - (n === t.points.length - 1 ? 0.55 : 0); gap += 0.42) {
        const r = u * mix(0.075, 0.12, (left - gap) / all);
        const x = this.px(mix(a.x, b.x, gap / len));
        const y = this.py(mix(a.y, b.y, gap / len));
        c.fillStyle = 'rgba(90,45,85,.45)';
        c.beginPath(); c.arc(x, y + r * 0.45, r * 1.12, 0, 7); c.fill();
        c.fillStyle = '#fff6e6';
        c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
      gap = Math.max(0, gap - len);
      left -= len;
    }
    const p = cellPos(t.cell, this.drop);
    this.ball(c, game.loaded, p.x, p.y, { s: 0.92, a: 0.5 });
    c.strokeStyle = '#fff6e6';
    c.lineWidth = Math.max(2, u * 0.07);
    c.beginPath();
    c.arc(this.px(p.x), this.py(p.y), u * 0.46, 0, 7);
    c.stroke();
  }

  drawLauncher(c) {
    const { game, u, base, fork } = this;
    const x = this.px(LAUNCH.x);
    const y = this.py(LAUNCH.y);
    const floor = this.py(FLOOR);
    const kick = this.kick || 0;
    const shadow = (cx, w) => { c.fillStyle = 'rgba(100,50,80,.22)'; c.beginPath(); c.ellipse(cx, floor - u * 0.03, w, u * 0.1, 0, 0, 7); c.fill(); };
    // El carpincho, a la derecha.
    const pet = this.pets[this.mood];
    const cx = Math.min(this.px(WORLD_W + OVER * 0.6) - pet.w / 2, this.px(7.75));
    const jump = (this.hop || 0) * 0.55;
    shadow(cx, pet.w * 0.4 * (1 - jump * 0.6));
    const fat = kick * 0.06 - jump * 0.1;
    c.drawImage(pet, cx - (pet.w * (1 + fat)) / 2, floor - pet.h * (1 - fat) - jump * u, pet.w * (1 + fat), pet.h * (1 - fat));
    shadow(x, base.w * 0.55);
    c.drawImage(base, x - base.w / 2, floor - base.h, base.w, base.h);
    if (game.status === 'jugando' && this.slide >= 0) shadow(this.px(NEXT.x), u * 0.36);
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 2 - this.angle);
    c.translate(0, kick * 0.2 * u);
    c.scale(1 + kick * 0.07, 1 - kick * 0.09);
    c.drawImage(fork, -fork.w / 2, 0.68 * u - fork.h, fork.w, fork.h);
    c.restore();
    if (game.status === 'jugando') {
      const puff = this.puff || 0;
      const held = { sx: 1 + puff, sy: 1 - puff };
      if (this.slide < 0) { // cambio: se cruzan
        const k = easeOut(this.slide + 1);
        this.ball(c, game.next, mix(LAUNCH.x, NEXT.x, k), mix(LAUNCH.y, NEXT.y, k) + Math.sin(k * Math.PI) * 0.25, { s: mix(1, NEXT.s, k), rot: -k * 3 });
        this.ball(c, game.loaded, mix(NEXT.x, LAUNCH.x, k), mix(NEXT.y, LAUNCH.y, k) - Math.sin(k * Math.PI) * 0.9, { s: mix(NEXT.s, 1, k), rot: k * Math.PI * 2 });
      } else {
        const k = this.slide;
        this.ball(c, game.next, NEXT.x, NEXT.y, { s: NEXT.s * k });
        this.ball(c, game.loaded, mix(NEXT.x, LAUNCH.x, k), mix(NEXT.y, LAUNCH.y, k) - Math.sin(Math.min(1, k) * Math.PI) * 0.5, { s: mix(NEXT.s, 1, k), rot: (1 - k) * -3, ...held });
      }
      this.drawSwap(c);
    }
    this.drawMeter(c);
  }
  // Dos flechitas entre la bola siguiente y la actual.
  drawSwap(c) {
    const { u } = this;
    c.save();
    c.translate(this.px(LAUNCH.x - 1.3), this.py(LAUNCH.y + 0.28));
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1.8, u * 0.07);
    c.lineCap = c.lineJoin = 'round';
    for (const d of [1, -1]) {
      c.beginPath();
      c.moveTo(-0.16 * u * d, -0.11 * u * d);
      c.lineTo(0.16 * u * d, -0.11 * u * d);
      c.moveTo(0.06 * u * d, -0.21 * u * d);
      c.lineTo(0.16 * u * d, -0.11 * u * d);
      c.lineTo(0.06 * u * d, -0.01 * u * d);
      c.stroke();
    }
    c.restore();
  }
  // Cuánto falta para que baje el techo: tiros errados, o segundos en el Duelo.
  drawMeter(c) {
    const { game, u } = this;
    const x = this.px(1);
    const y = this.py(LINE_Y + 0.55);
    const n = game.timed ? this.seconds ?? 0 : game.left;
    const hot = game.timed ? n <= 5 : n <= 1;
    // Un toldito con su flecha hacia abajo.
    const w = 1.3 * u;
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#fff0da' : '#dc564a';
      c.beginPath();
      c.roundRect(x - w / 2 + (w / 5) * i, y - 0.3 * u, w / 5 + 0.5, 0.3 * u, [i ? 0 : u * 0.08, i < 4 ? 0 : u * 0.08, u * 0.12, u * 0.12]);
      c.fill();
    }
    const down = (this.meter || 0) * 0.16 * u;
    c.fillStyle = c.strokeStyle = hot ? '#c8372d' : INK;
    c.lineJoin = 'round';
    c.lineWidth = u * 0.09;
    c.beginPath();
    c.moveTo(x - 0.16 * u, y + 0.12 * u + down);
    c.lineTo(x + 0.16 * u, y + 0.12 * u + down);
    c.lineTo(x, y + 0.27 * u + down);
    c.closePath();
    c.fill();
    c.stroke();
    const s = 1 + (this.meter || 0) * 0.5;
    c.save();
    c.translate(x, y + 0.86 * u);
    c.scale(s, s);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `${u * (game.timed ? 0.82 : 1.05)}px ${FONT}`;
    c.lineWidth = u * 0.14;
    c.strokeStyle = 'rgba(255,246,230,.9)';
    const text = game.timed ? `${n}s` : String(n);
    c.strokeText(text, 0, 0);
    c.fillText(text, 0, 0);
    c.restore();
  }

  drawFx(c, now) {
    const { u } = this;
    this.rings = this.rings.filter((r) => now - r.t0 < r.life);
    for (const r of this.rings) {
      const k = Math.max(0, (now - r.t0) / r.life);
      c.globalAlpha = 1 - k;
      c.strokeStyle = r.c;
      c.lineWidth = u * 0.2 * (1 - k);
      c.beginPath();
      c.arc(this.px(r.x), this.py(r.y), u * r.size * (0.35 + 0.65 * easeOut(k)), 0, 7);
      c.stroke();
    }
    this.parts = this.parts.filter((p) => now - p.t0 < p.life);
    for (const p of this.parts) {
      const t = Math.max(0, now - p.t0) / 1000;
      const k = Math.max(0, (now - p.t0) / p.life);
      const x = this.px(p.x + p.vx * t);
      const y = this.py(p.y + p.vy * t + (p.g / 2) * t * t);
      const r = p.r * u * (p.puff ? 1 - k : Math.min(1, (1 - k) * 2.5));
      if (r < 0.3) continue;
      c.globalAlpha = p.puff ? 0.55 * (1 - k) : 1;
      c.fillStyle = p.c;
      c.beginPath();
      c.ellipse(x, y, r, r * (p.flat || 1), (p.tilt || 0) + (p.turn || 0) * t, 0, 7);
      c.fill();
      if (p.puff || r < 1.6) continue;
      c.fillStyle = 'rgba(255,255,255,.35)';
      c.beginPath(); c.arc(x - r * 0.28, y - r * 0.3, r * 0.42, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    this.floats = this.floats.filter((f) => now - f.t0 < (f.big ? 1150 : 850));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const f of this.floats) {
      const k = Math.max(0, (now - f.t0) / (f.big ? 1150 : 850));
      const s = still.matches ? 1 : (f.big ? 1 : 0.9) * (k < 0.22 ? backOut(k / 0.22) : 1 + spring(Math.min(1, (k - 0.22) * 2), 1) * 0.12) * (k > 0.8 ? 1 - ((k - 0.8) / 0.2) ** 2 : 1);
      if (s <= 0.02) continue;
      const size = f.big ? Math.min(60, u * 1.35) : Math.max(22, u * 0.74);
      c.save();
      c.font = `${size}px ${FONT}`;
      const half = c.measureText(f.text).width / 2 + 8;
      c.translate(Math.min(this.w - half, Math.max(half, this.px(f.x))), this.py(f.y) - easeOut(k) * u * 0.7);
      c.rotate(f.tilt);
      c.scale(s, s);
      c.lineWidth = size * 0.26;
      c.strokeStyle = '#5b2f56';
      c.strokeText(f.text, 0, size * 0.05);
      c.fillStyle = f.big ? '#ffd35c' : '#fff6e6';
      c.fillText(f.text, 0, 0);
      c.restore();
    }
  }
}
export { WILD, BOMB };
