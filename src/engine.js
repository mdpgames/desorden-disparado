// Motor puro de Desorden Disparado: tablero en panal, puntería, reglas, bots y armado de niveles.
// No toca el DOM: corre igual en la página, en el worker y en las pruebas de Node.
// Medidas en diámetros de bola. Las filas se cuentan desde el techo, que baja de a una.

export const COLS = 9;
export const ROWS = 14; // filas que guarda la grilla; en pantalla solo valen LINE_ROW
export const LINE_ROW = 11; // la primera fila que ya pisa la línea
export const COLORS = 6;
export const RH = Math.sqrt(3) / 2;
export const WORLD_W = COLS;
export const LINE_Y = (LINE_ROW - 1) * RH + 1.05;
export const LAUNCH = { x: COLS / 2, y: LINE_Y + 1.15 };
export const WORLD_H = LAUNCH.y + 0.95;
export const MIN_ANGLE = (10 * Math.PI) / 180;
export const HIT = 0.84; // menos que 1: la bola pasa por huecos justos, como espera quien apunta
export const WILD = 6; // Comodín
export const BOMB = 7; // Petardo
const CELLS = COLS * ROWS;

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (n) => Math.floor(next() * n);
  next.pick = (list) => list[next.int(list.length)];
  next.range = (lo, hi) => lo + (hi - lo) * next();
  // Campana con sumas y no con logaritmos: da idéntico en todos los navegadores (Nivel del día).
  next.gauss = () => (next() + next() + next() + next() + next() + next() - 3) * 1.4142;
  next.shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = next.int(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  return next;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------- panal

export const rowOf = (i) => Math.floor(i / COLS);
export const isCell = (i) => i >= 0 && i < CELLS && !(rowOf(i) % 2 && i % COLS === COLS - 1);
const X = new Float64Array(CELLS);
const Y = new Float64Array(CELLS);
const NEAR = [];
for (let i = 0; i < CELLS; i++) {
  const r = rowOf(i);
  X[i] = (i % COLS) + (r % 2 ? 1 : 0.5);
  Y[i] = r * RH + 0.5;
}
for (let i = 0; i < CELLS; i++) {
  const r = rowOf(i);
  const c = i % COLS;
  const s = r % 2 ? 0 : -1;
  NEAR[i] = !isCell(i) ? [] : [[r, c - 1], [r, c + 1], [r - 1, c + s], [r - 1, c + s + 1], [r + 1, c + s], [r + 1, c + s + 1]]
    .filter(([a, b]) => a >= 0 && a < ROWS && b >= 0 && b < COLS && isCell(a * COLS + b)).map(([a, b]) => a * COLS + b);
}
export const neighbors = (i) => NEAR[i];
export const cellPos = (i, drop = 0) => ({ x: X[i], y: Y[i] + drop * RH });

// Recorrido de una bola: rebota en las paredes y para contra otra bola o contra el techo.
// Con path = true devuelve también los puntos, para dibujar la línea y mover la bola.
export function trace(grid, drop, angle, path = true) {
  let x = LAUNCH.x;
  let y = LAUNCH.y;
  // fround borra la diferencia del último decimal entre navegadores.
  let dx = Math.fround(Math.cos(angle));
  const dy = -Math.fround(Math.sin(angle));
  const off = drop * RH;
  const top = off + 0.5;
  const points = path ? [{ x, y }] : null;
  let bounces = 0;
  let length = 0;
  for (;;) {
    let t = (top - y) / dy;
    let what = 1;
    const wall = dx > 0 ? (WORLD_W - 0.5 - x) / dx : dx < 0 ? (0.5 - x) / dx : Infinity;
    if (wall < t) { t = wall; what = 0; }
    for (let i = 0; i < CELLS; i++) {
      if (grid[i] < 0) continue;
      const cx = X[i] - x;
      const cy = Y[i] + off - y;
      const b = cx * dx + cy * dy;
      if (b <= 0 || b - HIT >= t) continue;
      const d2 = cx * cx + cy * cy - b * b;
      if (d2 >= HIT * HIT) continue;
      const hit = Math.max(0, b - Math.sqrt(HIT * HIT - d2));
      if (hit < t) { t = hit; what = 2; }
    }
    x += dx * t;
    y += dy * t;
    length += t;
    if (path) points.push({ x, y });
    if (what) break;
    dx = -dx;
    if (++bounces > 40) break;
  }
  // Se pega en el lugar libre más cercano que toque el techo u otra bola.
  let best = -1;
  let bestD = Infinity;
  const mid = Math.round((y - 0.5 - off) / RH);
  for (let r = Math.max(0, mid - 1); r <= Math.min(ROWS - 1, mid + 1); r++) {
    for (let c = 0; c < COLS - (r % 2); c++) {
      const i = r * COLS + c;
      if (grid[i] >= 0) continue;
      const d = (X[i] - x) ** 2 + (Y[i] + off - y) ** 2;
      if (d < bestD && (r === 0 || NEAR[i].some((j) => grid[j] >= 0))) { bestD = d; best = i; }
    }
  }
  return { points, cell: best, bounces, length };
}

const seen = new Uint8Array(CELLS);
function group(grid, start) {
  seen.fill(0);
  const out = [start];
  seen[start] = 1;
  for (let n = 0; n < out.length; n++) for (const j of NEAR[out[n]]) if (!seen[j] && grid[j] === grid[start]) { seen[j] = 1; out.push(j); }
  return out;
}
function loose(grid) {
  seen.fill(0);
  const hold = [];
  for (let c = 0; c < COLS; c++) if (grid[c] >= 0) { seen[c] = 1; hold.push(c); }
  for (let n = 0; n < hold.length; n++) for (const j of NEAR[hold[n]]) if (!seen[j] && grid[j] >= 0) { seen[j] = 1; hold.push(j); }
  const out = [];
  for (let i = COLS; i < CELLS; i++) if (grid[i] >= 0 && !seen[i]) out.push(i);
  return out;
}

const PERMS = new Map();
// Bola número n de una semilla: un orden fijo de colores; vale el primero que siga en el tablero.
function colorFor(seed, n, present) {
  const key = seed * 4096 + (n % 4096);
  let order = PERMS.get(key);
  if (!order) {
    if (PERMS.size > 6000) PERMS.clear();
    order = makeRng((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0).shuffle([0, 1, 2, 3, 4, 5]);
    PERMS.set(key, order);
  }
  return order.find((c) => present[c]) ?? order[0];
}

// ---------------------------------------------------------------- partida

export class Game {
  constructor(level) {
    this.level = level;
    this.grid = Int8Array.from(level.grid);
    this.drop = 0;
    this.per = level.per; // tiros errados que aguanta el techo
    this.left = level.per;
    this.timed = false; // en el Duelo el techo baja por tiempo
    this.serial = 2;
    this.a = 0; // número de la bola actual
    this.b = 1; // y de la siguiente
    this.special = null;
    this.status = 'jugando';
    this.total = this.count();
    this.fix();
  }
  clone() {
    const g = Object.create(Game.prototype);
    Object.assign(g, this);
    g.grid = this.grid.slice();
    return g;
  }
  save() {
    const { drop, left, serial, a, b, status } = this;
    return { grid: Array.from(this.grid), drop, left, serial, a, b, status };
  }
  load(s) {
    const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    if (!Array.isArray(s.grid) || s.grid.length !== CELLS || s.grid.some((c, i) => !Number.isInteger(c) || c < -1 || c >= COLORS || (c >= 0 && !isCell(i)))
      || !whole(s.drop, LINE_ROW) || !whole(s.left, this.per) || !whole(s.a, 1e6) || !whole(s.b, 1e6) || !whole(s.serial, 1e6)
      || !['jugando', 'ganado', 'perdido'].includes(s.status)) throw new Error('guardado roto');
    const { drop, left, serial, a, b, status } = s;
    Object.assign(this, { grid: Int8Array.from(s.grid), drop, left, serial, a, b, status });
    if (this.count() === 0 && status !== 'ganado') throw new Error('tablero vacío');
    this.fix();
    return this;
  }
  count() { let n = 0; for (const c of this.grid) if (c >= 0) n++; return n; }
  get done() { return clamp(1 - this.count() / this.total, 0, 1); }
  present() {
    const p = [0, 0, 0, 0, 0, 0];
    for (const c of this.grid) if (c >= 0) p[c] = 1;
    return p;
  }
  // El lanzador solo da colores que siguen en el tablero.
  fix() {
    const p = this.present();
    this.cur = colorFor(this.level.seed, this.a, p);
    this.next = colorFor(this.level.seed, this.b, p);
  }
  get loaded() { return this.special ?? this.cur; }
  swap() {
    if (this.status !== 'jugando' || this.special !== null || this.cur === this.next) return false;
    [this.a, this.b] = [this.b, this.a];
    [this.cur, this.next] = [this.next, this.cur];
    return true;
  }
  // La fila más baja con bolas, contada en pantalla.
  lowest() {
    for (let i = CELLS - 1; i >= 0; i--) if (this.grid[i] >= 0) return rowOf(i) + this.drop;
    return -1;
  }

  shoot(angle) {
    if (this.status !== 'jugando') return null;
    const t = trace(this.grid, this.drop, angle);
    const { grid } = this;
    const ball = this.loaded;
    const special = this.special;
    const { cell } = t;
    let popped = [];
    let color = ball;
    if (special === BOMB) {
      popped = [cell];
      for (let i = 0; i < CELLS; i++) if (grid[i] >= 0 && (X[i] - X[cell]) ** 2 + (Y[i] - Y[cell]) ** 2 < 4.1) popped.push(i);
    } else if (special === WILD) {
      const groups = [...new Set(NEAR[cell].map((j) => grid[j]).filter((c) => c >= 0))].map((c) => {
        grid[cell] = c;
        const g = group(grid, cell);
        grid[cell] = -1;
        return { c, g };
      }).sort((p, q) => q.g.length - p.g.length);
      const good = groups.filter(({ g }) => g.length >= 3);
      popped = [...new Set(good.flatMap(({ g }) => g))];
      if (!good.length) color = groups[0]?.c ?? this.cur;
    } else {
      grid[cell] = ball;
      popped = group(grid, cell);
      if (popped.length < 3) popped = [];
      grid[cell] = -1;
    }
    const kinds = {};
    const take = (i) => { kinds[i] = i === cell && grid[i] < 0 ? ball : grid[i]; grid[i] = -1; };
    let fallen = [];
    if (popped.length) {
      popped.forEach(take);
      fallen = loose(grid);
      fallen.forEach(take);
    } else grid[cell] = color;

    const missed = !popped.length && special === null;
    let lowered = false;
    if (missed && !this.timed && --this.left <= 0) { this.drop++; this.left = this.per; lowered = true; }
    if (special === null) { this.a = this.b; this.b = this.serial++; }
    this.special = null;
    this.judge();
    if (this.status === 'jugando') this.fix();
    return { ...t, ball, color, popped, fallen, kinds, missed, lowered };
  }
  judge() {
    const low = this.lowest();
    this.status = low < 0 ? 'ganado' : low >= LINE_ROW ? 'perdido' : 'jugando';
  }
  lower() { // Duelo
    if (this.status !== 'jugando') return;
    this.drop++;
    this.judge();
  }
  raise() { // Crique
    if (this.status !== 'jugando' || !this.drop) return false;
    this.drop--;
    this.left = this.per;
    return true;
  }
  // Seguir después de perder: el techo sube del todo y se van las bolas de más abajo.
  revive() {
    this.drop = 0;
    this.left = this.per;
    const out = [];
    for (let i = COLS * 6; i < CELLS; i++) if (this.grid[i] >= 0) { out.push({ i, k: this.grid[i] }); this.grid[i] = -1; }
    this.judge();
    this.fix();
    return out;
  }
}

// ---------------------------------------------------------------- bots

const ANGLES = Array.from({ length: 75 }, (_, i) => MIN_ANGLE + ((Math.PI - 2 * MIN_ANGLE) * i) / 74);

// skill de 0 a 1: pulso, cuánto del tablero mira, si usa rebotes y si cambia la bola.
export function botMove(g, skill, rng) {
  const { grid, drop } = g;
  const spots = new Map();
  for (const a of ANGLES) {
    const t = trace(grid, drop, a, false);
    if (t.cell < 0 || (t.bounces && rng() > skill * 1.1)) continue;
    const s = spots.get(t.cell);
    if (s && s.last === t.bounces) s.list.push(a); else if (!s || s.list.length < 2) spots.set(t.cell, { list: [a], last: t.bounces });
  }
  // Tamaño de cada grupo del tablero, una sola vez por jugada.
  const comp = new Int16Array(CELLS).fill(-1);
  const comps = [];
  for (let i = 0; i < CELLS; i++) if (grid[i] >= 0 && comp[i] < 0) { const m = group(grid, i); m.forEach((j) => { comp[j] = comps.length; }); comps.push(m); }
  const balls = g.special !== null || g.cur === g.next || rng() > 0.15 + skill * 0.85 ? [g.cur] : [g.cur, g.next];
  let best = null;
  for (const [cell, { list }] of spots) {
    if (rng() > 0.45 + skill * 0.6) continue; // jugadas que no ve
    const low = rowOf(cell) + drop;
    for (const ball of balls) {
      let size = 1;
      let touch = 0;
      const ids = [];
      for (const j of NEAR[cell]) {
        if (grid[j] < 0) continue;
        if (grid[j] === ball) { if (!ids.includes(comp[j])) { ids.push(comp[j]); size += comps[comp[j]].length; } } else touch++;
      }
      let v;
      if (size >= 3) {
        const gone = ids.flatMap((k) => comps[k]);
        const old = grid[gone[0]];
        gone.forEach((j) => { grid[j] = -1; });
        const fall = loose(grid).length;
        gone.forEach((j) => { grid[j] = old; });
        v = 12 + size * 2 + fall * (1 + skill * 3) + low * 0.6;
      } else v = (size === 2 ? 5 : 0) - touch * 0.8 - low * (0.3 + skill * 0.5) - (low >= LINE_ROW - 1 ? 25 * skill : 0);
      v += rng.gauss() * (1 - skill) * 7;
      if (list.length === 1) v -= skill * 2.5; // hueco muy justo
      if (!best || v > best.v) best = { v, a: list[list.length >> 1], swap: ball !== g.cur };
    }
  }
  if (!best) best = { a: rng.pick(ANGLES), swap: false };
  return { a: clamp(best.a + rng.gauss() * 0.062 * (1 - skill) * (1 - skill * 0.3), MIN_ANGLE, Math.PI - MIN_ANGLE), swap: best.swap };
}

const MAX_SHOTS = 170;
export function playBot(level, skill, rng, record = null) {
  const g = new Game(level);
  let shots = 0;
  let hits = 0;
  let low = g.lowest();
  while (g.status === 'jugando' && shots < MAX_SHOTS) {
    const m = botMove(g, skill, rng);
    if (m.swap) g.swap();
    const r = g.shoot(m.a);
    record?.push(m);
    shots++;
    if (!r.missed) hits++;
    low = Math.max(low, g.lowest());
  }
  return { won: g.status === 'ganado', shots, hits, low: Math.min(1, low / LINE_ROW), done: g.done, drops: g.drop };
}

// ---------------------------------------------------------------- niveles

// Cada forma dice si hay bola en (u, v): u de -1 a 1 a lo ancho, v de 0 (techo) a 1 (abajo).
const SHAPES = {
  lleno: () => true,
  punta: (u, v) => Math.abs(u) <= 1.12 - v,
  cueva: (u, v) => Math.abs(u) >= v * 0.95 - 0.25,
  columnas: (u, v) => v < 0.2 || Math.abs(Math.sin((u + 1) * Math.PI * 1.5)) > 0.62,
  rombo: (u, v) => v < 0.12 || Math.abs(u) + Math.abs(v - 0.5) * 1.5 <= 0.95,
  olas: (u, v) => v <= 0.72 + 0.3 * Math.sin(u * 5.2),
  escalera: (u, v) => v <= 0.45 + 0.55 * ((u + 1) / 2),
  islas: (u, v) => v < 0.16 || (Math.abs(u) > 0.42 ? v < 0.95 : v < 0.55),
  arco: (u, v) => v < 0.3 || Math.abs(u) > 0.62,
  dientes: (u, v) => v <= 1 - Math.abs(((u + 1) * 1.5) % 1 - 0.5) * 1.5,
  corazon: (u, v) => v < 0.14 || (v < 0.5 ? Math.abs(Math.abs(u) - 0.45) < 0.5 : Math.abs(u) < 1.9 * (1.02 - v)),
  puente: (u, v) => Math.abs(u) > 0.7 || (v > 0.3 && v < 0.75) || v < 0.14,
  farol: (u, v) => Math.abs(u) < 0.2 || (v > 0.3 && Math.abs(u) < 0.75) || v < 0.14,
  ajedrez: (u, v) => v < 0.18 || (Math.floor((u + 1) * 2.25) + Math.floor(v * 3)) % 2 === 0,
};
export const SHAPE_NAMES = Object.keys(SHAPES);

// Dibujos de color. Devuelven un número que después se pasa a color.
const PAINTS = {
  franjas: (r) => r >> 1,
  rayas: (r, c) => c >> 1,
  diagonal: (r, c) => (c + (r >> 1)) >> 1,
  espejo: (r, c, x) => Math.floor(Math.abs(x - COLS / 2) / 1.4) + (r >> 1),
  aros: (r, c, x) => Math.floor(Math.sqrt((x - COLS / 2) ** 2 + (r * 0.87) ** 2) / 1.5),
  zigzag: (r, c) => (c + (r % 4 < 2 ? r % 4 : 4 - (r % 4)) + (r >> 2) * 2) >> 1,
};

function buildBoard({ rows, colors, clump, shape, paint }, rng) {
  const grid = new Int8Array(CELLS).fill(-1);
  const inside = SHAPES[shape];
  for (let i = 0; i < rows * COLS; i++) {
    if (isCell(i) && inside((X[i] - COLS / 2) / (COLS / 2 - 0.5), rowOf(i) / Math.max(1, rows - 1))) grid[i] = 0;
  }
  loose(grid).forEach((i) => { grid[i] = -1; });
  const names = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, colors);
  const draw = PAINTS[paint];
  const turn = rng.int(6);
  for (let i = 0; i < CELLS; i++) {
    if (grid[i] < 0) continue;
    const r = rowOf(i);
    if (draw) grid[i] = names[(draw(r, i % COLS, X[i]) + turn) % colors];
    else {
      const near = NEAR[i].filter((j) => j < i && grid[j] >= 0);
      grid[i] = near.length && rng() < clump ? grid[rng.pick(near)] : rng.pick(names);
    }
    if (draw && rng() > 0.62 + clump * 0.4) grid[i] = rng.pick(names);
  }
  return grid;
}

export function measure(level, seed, rounds = 14) {
  const rng = makeRng(seed);
  const stat = [0.12, 0.45, 0.85].map((skill) => {
    const s = { loss: 0, low: 0, shots: 0, hits: 0 };
    for (let n = 0; n < rounds; n++) {
      const r = playBot(level, skill, rng);
      s.loss += r.won ? 0 : 1;
      s.low += r.low;
      s.shots += r.shots;
      s.hits += r.hits / r.shots;
    }
    for (const k in s) s[k] /= rounds;
    return s;
  });
  const [n, m, p] = stat;
  // Perder pesa casi todo; el largo y el apuro separan los niveles que nadie pierde.
  const soft = clamp((m.shots - 8) / 42, 0, 1) * 0.6 + clamp((n.low - 0.45) / 0.55, 0, 1) * 0.4;
  const difficulty = clamp(100 * (0.3 * soft + 0.28 * n.loss + 0.27 * m.loss + 0.15 * p.loss), 0, 100);
  return { difficulty, stats: { loss: stat.map((s) => +s.loss.toFixed(2)), shots: Math.round(m.shots), hits: +m.hits.toFixed(2), low: +m.low.toFixed(2) } };
}

// Una partida ganada y grabada: es la prueba de que el nivel se puede ganar.
export function solve(level, rng, tries = 10) {
  for (let n = 0; n < tries; n++) {
    const moves = [];
    if (playBot(level, n ? 0.97 : 1, rng, moves).won) return moves.map(({ a, swap }) => [a, swap ? 1 : 0]);
  }
  return null;
}

// spec: { seed, target, avoid, budget } — budget en ms; sin budget el resultado depende solo de la semilla.
// Revisa un nivel que llega de afuera (guardado o rival). Devuelve una copia limpia o null.
export function cleanLevel(l) {
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!l || !int(l.seed, 0, 2 ** 32) || !int(l.per, 1, 20) || !Array.isArray(l.grid) || l.grid.length !== CELLS) return null;
  if (!l.grid.every((c, i) => int(c, -1, COLORS - 1) && (c < 0 || (isCell(i) && rowOf(i) < LINE_ROW - 1)))) return null;
  const grid = Int8Array.from(l.grid);
  if (!grid.some((c) => c >= 0) || loose(grid).length) return null;
  return { seed: l.seed, per: l.per, grid: Array.from(grid), difficulty: Number(l.difficulty) || 30, period: clamp(Number(l.period) || 22, 8, 60) };
}

export function generateLevel({ seed, target = 20, avoid = [], budget = 0, tries = 9 }) {
  const rng = makeRng(seed);
  const t0 = Date.now();
  const shapes = SHAPE_NAMES.filter((s) => !avoid.includes(s));
  let push = 0; // corrige si los niveles vienen saliendo más fáciles o más difíciles que lo pedido
  let best = null;
  for (let n = 0; n < tries || !best; n++) {
    if (budget && best && Date.now() - t0 > budget) break;
    const k = clamp((target + push + rng.range(-5, 5)) / 100, 0, 1);
    const plan = {
      rows: clamp(Math.round(4 + k * 5 + rng.range(-0.8, 0.8)), 4, 9),
      colors: clamp(Math.round(3 + k * 4.2 + rng.range(-0.5, 0.5)), 3, COLORS),
      clump: clamp(0.72 - k * 0.55 + rng.range(-0.08, 0.08), 0.1, 0.8),
      shape: rng.pick(shapes),
      paint: rng() < 0.5 ? rng.pick(Object.keys(PAINTS)) : 'manchas',
      per: clamp(Math.round(9 - k * 6 + rng.range(-0.6, 0.6)), 3, 9),
    };
    if (n > 40) Object.assign(plan, { rows: 4, colors: 3, clump: 0.8, per: 9 });
    const level = { seed: rng.int(2 ** 31), grid: Array.from(buildBoard(plan, rng)), per: plan.per, shape: plan.shape, paint: plan.paint, colors: plan.colors, target };
    const solution = solve(level, rng);
    if (!solution) { push -= 4; continue; }
    Object.assign(level, { solution }, measure(level, rng.int(2 ** 31)));
    // Pasarse de difícil molesta más que quedarse corto.
    const miss = level.difficulty - target;
    const cost = miss > 0 ? miss * 1.5 : -miss;
    if (!best || cost < best.cost) best = { cost, level };
    if (cost < 2.5) break;
    push = clamp(push - miss * 0.45, -45, 45);
  }
  return best.level;
}
