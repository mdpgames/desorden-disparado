// Dibuja el tablero, el lanzador y la puntería en un canvas. Solo pide cuadros cuando algo se mueve.
import { BALLS, asset } from './data.js';
import { COLS, RH, WORLD_W, WORLD_H, LINE_Y, LINE_ROW, LAUNCH, MIN_ANGLE, WILD, BOMB, cellPos, trace, neighbors } from './engine.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const easeOut = (t) => 1 - (1 - t) ** 3;
const backOut = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const SPEED = 21; // bolas por segundo
const NEXT = { x: LAUNCH.x - 2.2, y: LAUNCH.y + 0.3, s: 0.8 };
const BEAM = 1.072; // alto de la viga del techo: el que le toca por su dibujo, sin aplastarla

const load = (path) => { const i = new Image(); i.src = asset(path); return i; };
const balls = BALLS.map(({ file }) => load(`arte/bolas/${file}.webp`));
const pieces = Object.fromEntries(['techo', 'flecha', 'base'].map((n) => [n, load(`arte/piezas/${n}.webp`)]));
const poses = Object.fromEntries(['apunta', 'festeja', 'triste'].map((n) => [n, load(`arte/mascota/${n}.webp`)]));
export const imagesReady = Promise.all([...balls, ...Object.values(pieces), ...Object.values(poses)].map((i) => i.decode().catch(() => {})));

export class BoardView {
  // on: { fire(angle), swap(), low(), help() }
  constructor(canvas, on) {
    Object.assign(this, { canvas, on, ctx: canvas.getContext('2d'), tweens: [], actors: [], parts: [], floats: [], frame: 0, frames: 0, locked: false, angle: Math.PI / 2, aiming: false, mood: 'apunta' });
    this.listen();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  setGame(game, { deal = true } = {}) {
    Object.assign(this, { game, tweens: [], actors: [], parts: [], floats: [], aiming: false, angle: Math.PI / 2, mood: 'apunta', nudge: null, rowIn: null, slide: 1, wobble: 0, queued: null });
    this.grid = Int8Array.from(game.grid);
    this.drop = game.drop;
    this.meter = null;
    this.locked = false;
    this.resize();
    if (deal && !still.matches) {
      this.locked = true;
      this.rowIn = 0;
      this.tween(620, (t) => { this.rowIn = t * 14; }, 0, () => { this.rowIn = null; this.locked = false; });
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
    const u = Math.min(84, (w - 4) / (WORLD_W + 0.16), h / (WORLD_H + BEAM));
    const spare = h - (WORLD_H + BEAM) * u;
    this.ox = (w - WORLD_W * u) / 2;
    this.oy = BEAM * u + spare * 0.4;
    if (u !== this.u || dpr !== this.spriteDpr) { this.u = u; this.makeSprites(); }
    this.paint();
  }
  makeSprites() {
    this.spriteDpr = this.dpr;
    const px = Math.ceil(this.u * this.dpr);
    const small = (img, w, h, flip) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * this.dpr));
      c.height = Math.max(1, Math.round(h * this.dpr));
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      if (flip) { x.translate(c.width, 0); x.scale(-1, 1); }
      if (img.naturalWidth) x.drawImage(img, 0, 0, c.width, c.height);
      return c;
    };
    const { u } = this;
    this.sprites = balls.map((i) => small(i, px / this.dpr, px / this.dpr));
    const fit = (img, h) => [img, ((h * img.naturalWidth) / (img.naturalHeight || 1)) || 1, h];
    this.beam = small(pieces.techo, (WORLD_W + 0.16) * u, BEAM * u);
    this.arrow = small(...fit(pieces.flecha, 1.55 * u));
    this.base = small(pieces.base, 2.7 * u, (2.7 * u * pieces.base.naturalHeight) / (pieces.base.naturalWidth || 1) || 1);
    this.pets = Object.fromEntries(Object.entries(poses).map(([k, i]) => [k, small(...fit(i, 2.15 * u), true)]));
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

  // La partida ya resolvió el tiro; acá se cuenta con movimiento.
  shot(r, { land, end }) {
    this.locked = true;
    this.aimed = this.angle;
    const { points } = r;
    const legs = points.slice(1).map((p, n) => Math.hypot(p.x - points[n].x, p.y - points[n].y));
    const total = legs.reduce((a, b) => a + b, 0) || 0.01;
    const fly = { k: r.ball, x: points[0].x, y: points[0].y, s: 1, a: 1 };
    this.actors.push(fly);
    this.slide = 0;
    this.tween(200, (t) => { this.slide = easeOut(t); });
    let bounced = 0;
    this.tween((total / SPEED) * 1000, (t) => {
      let d = t * total;
      let n = 0;
      while (n < legs.length - 1 && d > legs[n]) d -= legs[n++];
      if (n > bounced) { bounced = n; this.on.bounce(); }
      const k = legs[n] ? Math.min(1, d / legs[n]) : 1;
      fly.x = points[n].x + (points[n + 1].x - points[n].x) * k;
      fly.y = points[n].y + (points[n + 1].y - points[n].y) * k;
    }, 0, () => {
      this.actors.splice(this.actors.indexOf(fly), 1);
      this.land(r, end);
      land();
    });
  }
  land(r, end) {
    const { game } = this;
    const drop = this.drop;
    this.grid = Int8Array.from(game.grid);
    const spot = cellPos(r.cell, drop);
    if (!still.matches) {
      const list = neighbors(r.cell).filter((i) => this.grid[i] >= 0);
      const n = (this.nudge = { list, x: spot.x, y: spot.y, k: 0 });
      this.tween(170, (t) => { n.k = Math.sin(t * Math.PI) * 0.09; }, 0, () => { if (this.nudge === n) this.nudge = null; });
    }
    const quick = still.matches;
    const step = r.ball === BOMB ? 0 : Math.min(38, 420 / Math.max(1, r.popped.length));
    r.popped.forEach((i, n) => {
      const p = cellPos(i, drop);
      const a = { k: r.kinds[i], ...p, s: 1, a: 1 };
      this.actors.push(a);
      this.tween(170, (t) => { a.s = quick ? 1 : 1 + t * 0.45; a.a = 1 - t * t; }, n * step, () => { this.remove(a); if (!quick) this.burst(p.x, p.y, BALLS[a.k].tint, r.popped.length > 9 ? 5 : 8); });
    });
    const after = r.popped.length * step + 60;
    r.fallen.forEach((i) => {
      const p = cellPos(i, drop);
      const a = { k: r.kinds[i], ...p, s: 1, a: 1 };
      this.actors.push(a);
      const vx = quick ? 0 : (Math.random() - 0.5) * 3;
      const vy = quick ? 0 : -1.5 - Math.random() * 2;
      const far = quick ? 1.2 : WORLD_H + 3 - p.y;
      const secs = (-vy + Math.sqrt(vy * vy + 2 * 30 * far)) / 30;
      this.tween(secs * 1000, (t) => { const s = t * secs; a.x = p.x + vx * s; a.y = p.y + vy * s + 15 * s * s; if (quick) a.a = 1 - t; }, after + Math.random() * 90, () => this.remove(a));
    });
    if (r.missed) { this.meter = 1; this.tween(420, (t) => { this.meter = 1 - t; }, 0, () => { this.meter = null; }); }
    const finish = () => { this.locked = false; end(); };
    if (r.lowered) this.moveCeiling(140, finish); else this.tween(1, () => {}, r.popped.length ? Math.min(after, 260) : 40, finish);
    this.paint();
  }
  remove(a) { const n = this.actors.indexOf(a); if (n >= 0) this.actors.splice(n, 1); }
  // El techo se mueve hasta donde dice la partida.
  moveCeiling(delay, done) {
    const from = this.drop;
    const to = this.game.drop;
    this.tween(300, (t) => { this.drop = from + (to - from) * (still.matches ? 1 : backOut(t)); }, delay, () => { this.drop = to; done && done(); });
  }
  swap() {
    this.slide = -1;
    this.tween(190, (t) => { this.slide = -1 + t; }, 0, () => { this.slide = 1; });
  }
  // Bolas que se van fuera de un tiro: Seguir.
  scatter(list) {
    const drop = this.drop;
    this.grid = Int8Array.from(this.game.grid);
    list.forEach(({ i, k }) => {
      const p = cellPos(i, drop);
      const a = { k, ...p, s: 1, a: 1 };
      this.actors.push(a);
      const vx = (Math.random() - 0.5) * 8;
      this.tween(700, (t) => { a.x = p.x + vx * t; a.y = p.y - 3 * t + 14 * t * t; if (t > 0.8) a.a = (1 - t) * 5; }, 0, () => this.remove(a));
    });
    this.moveCeiling(150);
  }
  say(text, x, y, big) { this.floats.push({ text, x, y, t0: performance.now(), big }); this.paint(); }
  feel(mood, ms = 1100) {
    this.mood = mood;
    this.moodUntil = ms;
    const token = (this.moodToken = {});
    if (ms) this.tween(1, () => {}, ms, () => { if (this.moodToken === token) this.mood = this.danger ? 'triste' : 'apunta'; });
  }
  burst(x, y, color, n) {
    const t0 = performance.now();
    if (this.parts.length > 140) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1.5 + Math.random() * 5;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, r: 0.05 + Math.random() * 0.09, c: i % 3 ? color : '#fff', t0, life: 380 + Math.random() * 260 });
    }
  }
  confetti() {
    if (still.matches) return;
    const colors = ['#75bfe8', '#ffffff', '#ffc928', '#d8342b'];
    const t0 = performance.now();
    for (let i = 0; i < 90; i++) this.parts.push({ x: Math.random() * COLS, y: -1 - Math.random() * 4, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 4, r: 0.1 + Math.random() * 0.1, c: colors[i % 4], t0, life: 2400, soft: 1 });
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
    this.drawFrame(c);
    if (this.aiming && !this.locked && game.status === 'jugando') this.drawAim(c);

    const off = this.drop * RH;
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] < 0) continue;
      const p = cellPos(i);
      let { x } = p;
      let y = p.y + off;
      let s = 1;
      if (this.rowIn !== null) { s = backOut(Math.min(1, Math.max(0, (this.rowIn - Math.floor(i / COLS)) / 4))); if (s <= 0) continue; }
      if (this.nudge?.list.includes(i)) {
        const dx = x - this.nudge.x;
        const dy = y - this.nudge.y;
        const d = Math.hypot(dx, dy) || 1;
        x += (dx / d) * this.nudge.k;
        y += (dy / d) * this.nudge.k;
      }
      this.ball(c, this.grid[i], x, y, s);
    }
    this.drawLauncher(c);
    for (const a of this.actors) this.ball(c, a.k, a.x, a.y, a.s, a.a);
    this.drawFx(c, now);
    if (this.tweens.length || this.parts.length || this.floats.length) this.paint();
  }

  ball(c, k, x, y, s = 1, a = 1) {
    if (a <= 0) return;
    const d = this.u * s;
    c.globalAlpha = a;
    c.drawImage(this.sprites[k], this.px(x) - d / 2, this.py(y) - d / 2, d, d);
    c.globalAlpha = 1;
  }

  drawFrame(c) {
    const { u } = this;
    const x0 = this.px(0);
    const x1 = this.px(WORLD_W);
    const head = this.py(-BEAM);
    const bottom = this.py(WORLD_H);
    c.fillStyle = 'rgba(3,12,30,.42)';
    c.fillRect(x0, head, x1 - x0, this.py(LINE_Y) - head);
    // El hueco que dejó el techo al bajar se llena con vigas: se ve cuántas filas bajó.
    const top = this.py(this.drop * RH) - BEAM * u;
    const wide = (WORLD_W + 0.16) * u;
    c.fillStyle = '#0a1a36';
    c.fillRect(x0 - 0.08 * u, head, wide, Math.max(0, top + 2 - head));
    for (let y = top - RH * u; y > head - 2; y -= RH * u) {
      c.fillStyle = '#12294a';
      c.fillRect(x0, y + 0.08 * u, x1 - x0, RH * u - 0.12 * u);
      c.fillStyle = '#b98a34';
      c.fillRect(x0, y + RH * u - 0.05 * u, x1 - x0, Math.max(1, 0.05 * u));
    }
    c.drawImage(this.beam, x0 - 0.08 * u, top, wide, BEAM * u);
    c.fillStyle = '#e0ab45';
    const e = Math.max(2, 0.07 * u);
    c.fillRect(x0 - e, head, e, bottom - head);
    c.fillRect(x1, head, e, bottom - head);
    c.fillRect(x0 - e, bottom - e, x1 - x0 + e * 2, e);
    // La línea.
    const y = this.py(LINE_Y);
    c.strokeStyle = this.danger ? '#ff4b38' : 'rgba(255,99,80,.75)';
    c.lineWidth = this.danger ? 4 : 2.5;
    c.setLineDash(this.danger ? [] : [u * 0.3, u * 0.2]);
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x1, y);
    c.stroke();
    c.setLineDash([]);
  }

  drawAim(c) {
    const { game, u } = this;
    const t = trace(this.grid, this.drop, this.angle);
    const { tint } = BALLS[game.loaded];
    c.fillStyle = tint;
    c.strokeStyle = 'rgba(8,20,44,.85)';
    c.lineWidth = 1.5;
    let gap = 0.85;
    for (let n = 1; n < t.points.length; n++) {
      const a = t.points[n - 1];
      const b = t.points[n];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      for (; gap < len - (n === t.points.length - 1 ? 0.55 : 0); gap += 0.42) {
        c.beginPath();
        c.arc(this.px(a.x + ((b.x - a.x) * gap) / len), this.py(a.y + ((b.y - a.y) * gap) / len), u * 0.085, 0, 7);
        c.stroke();
        c.fill();
      }
      gap = Math.max(0, gap - len);
    }
    const p = cellPos(t.cell, this.drop);
    this.ball(c, game.loaded, p.x, p.y, 0.94, 0.45);
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(this.px(p.x), this.py(p.y), u * 0.46, 0, 7);
    c.stroke();
  }

  drawLauncher(c) {
    const { game, u } = this;
    const x = this.px(LAUNCH.x);
    const y = this.py(LAUNCH.y);
    const w = this.base.width / this.dpr;
    const h = this.base.height / this.dpr;
    // El carpincho, a la derecha.
    const pet = this.pets[this.mood];
    const pw = pet.width / this.dpr;
    const ph = pet.height / this.dpr;
    const floor = this.py(WORLD_H - 0.08);
    c.drawImage(pet, Math.min(this.px(WORLD_W - 0.1) - pw, this.px(7.85) - pw / 2), floor - ph, pw, ph);
    c.drawImage(this.base, x - w / 2, this.py(WORLD_H - 0.08) - h, w, h);
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 2 - this.angle);
    const aw = this.arrow.width / this.dpr;
    c.drawImage(this.arrow, -aw / 2, -1.4 * u, aw, 1.55 * u);
    c.restore();
    c.fillStyle = '#081a38';
    c.beginPath();
    c.arc(x, y, u * 0.56, 0, 7);
    c.fill();
    c.lineWidth = Math.max(2, u * 0.07);
    c.strokeStyle = '#e0ab45';
    c.stroke();
    if (game.status === 'jugando') {
      const mix = (a, b, k) => a + (b - a) * k;
      if (this.slide < 0) { // cambio: se cruzan
        const k = this.slide + 1;
        this.ball(c, game.next, mix(LAUNCH.x, NEXT.x, k), mix(LAUNCH.y, NEXT.y, k) + Math.sin(k * Math.PI) * 0.3, mix(1, NEXT.s, k));
        this.ball(c, game.loaded, mix(NEXT.x, LAUNCH.x, k), mix(NEXT.y, LAUNCH.y, k) - Math.sin(k * Math.PI) * 0.4, mix(NEXT.s, 1, k));
      } else {
        const k = this.slide;
        this.ball(c, game.next, NEXT.x, NEXT.y, NEXT.s * k);
        this.ball(c, game.loaded, mix(NEXT.x, LAUNCH.x, k), mix(NEXT.y, LAUNCH.y, k), mix(NEXT.s, 1, k));
      }
      this.drawSwap(c);
    }
    this.drawMeter(c);
  }
  // Dos flechitas entre la bola siguiente y la actual.
  drawSwap(c) {
    const { u } = this;
    c.save();
    c.translate(this.px(LAUNCH.x - 1.57), this.py(LAUNCH.y + 0.3));
    c.strokeStyle = '#fff6e0';
    c.lineWidth = Math.max(1.6, u * 0.06);
    c.lineCap = c.lineJoin = 'round';
    for (const d of [1, -1]) {
      c.beginPath();
      c.moveTo(-0.17 * u * d, -0.11 * u * d);
      c.lineTo(0.17 * u * d, -0.11 * u * d);
      c.moveTo(0.07 * u * d, -0.21 * u * d);
      c.lineTo(0.17 * u * d, -0.11 * u * d);
      c.lineTo(0.07 * u * d, -0.01 * u * d);
      c.stroke();
    }
    c.restore();
  }
  // Cuánto falta para que baje el techo: tiros errados, o segundos en el Duelo.
  drawMeter(c) {
    const { game, u } = this;
    const x = this.px(1.05);
    const y = this.py(LINE_Y + 0.62);
    const n = game.timed ? this.seconds ?? 0 : game.left;
    const hot = game.timed ? n <= 5 : n <= 1;
    const color = hot ? '#ff6a57' : '#ffc928';
    c.fillStyle = color;
    c.fillRect(x - 0.62 * u, y - 0.32 * u, 1.24 * u, 0.17 * u);
    c.beginPath();
    c.moveTo(x - 0.26 * u, y - 0.03 * u);
    c.lineTo(x + 0.26 * u, y - 0.03 * u);
    c.lineTo(x, y + 0.27 * u);
    c.fill();
    const s = 1 + (this.meter || 0) * 0.45;
    c.save();
    c.translate(x, y + 0.85 * u);
    c.scale(s, s);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.font = `${u * (game.timed ? 0.66 : 0.86)}px "Alfa Slab One", serif`;
    c.lineWidth = u * 0.16;
    c.strokeStyle = '#081a38';
    const text = game.timed ? `${n}s` : String(n);
    c.strokeText(text, 0, 0);
    c.fillText(text, 0, 0);
    c.restore();
  }

  drawFx(c, now) {
    const { u } = this;
    this.parts = this.parts.filter((p) => now - p.t0 < p.life);
    for (const p of this.parts) {
      const t = Math.max(0, now - p.t0) / 1000;
      const k = (now - p.t0) / p.life;
      c.globalAlpha = Math.max(0, 1 - k * k);
      c.fillStyle = p.c;
      const r = p.r * u;
      const x = this.px(p.x + p.vx * t);
      const y = this.py(p.y + p.vy * t + (p.soft ? 1 : 7) * t * t);
      if (p.soft) c.fillRect(x - r, y - r * 0.6, r * 2, r * 1.2 * Math.cos(t * 6 + p.r * 90));
      else { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    }
    this.floats = this.floats.filter((f) => now - f.t0 < (f.big ? 1000 : 800));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const f of this.floats) {
      const k = Math.max(0, (now - f.t0) / (f.big ? 1000 : 800));
      const s = f.big ? backOut(Math.min(1, k * 5)) : 1;
      const size = f.big ? Math.min(46, u * 1.05) : Math.max(20, u * 0.62);
      c.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1;
      c.save();
      c.font = `${size}px "Alfa Slab One", serif`;
      const half = c.measureText(f.text).width / 2 + 8;
      c.translate(Math.min(this.w - half, Math.max(half, this.px(f.x))), this.py(f.y) - k * 24);
      c.scale(s, s);
      c.lineWidth = size * 0.24;
      c.strokeStyle = '#12294a';
      c.strokeText(f.text, 0, 0);
      c.fillStyle = f.big ? '#ffc928' : '#fff';
      c.fillText(f.text, 0, 0);
      c.restore();
    }
    c.globalAlpha = 1;
  }
}
export { WILD, BOMB };
