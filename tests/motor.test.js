import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, generateLevel, makeRng, trace, neighbors, isCell, cellPos, playBot, COLS, ROWS, LINE_ROW, COLORS, WILD, BOMB, WORLD_W, MIN_ANGLE } from '../src/engine.js';

const levels = [];
for (const target of [4, 25, 50, 75]) for (let i = 0; i < 6; i++) levels.push(generateLevel({ seed: target * 100 + i, target, tries: 4 }));
const board = (rows, per = 5) => {
  const grid = Array(COLS * ROWS).fill(-1);
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') grid[r * COLS + c] = Number(ch); }));
  return { seed: 7, grid, per };
};
const UP = Math.PI / 2;

test('todos los niveles se ganan repitiendo la partida grabada', () => {
  for (const l of levels) {
    const g = new Game(l);
    for (const [a, swap] of l.solution) { assert.equal(g.status, 'jugando'); if (swap) assert.ok(g.swap()); g.shoot(a); }
    assert.equal(g.status, 'ganado');
  }
});

test('tablero inicial: nada suelto, nada pasado de la línea, colores válidos', () => {
  for (const l of levels) {
    const g = new Game(l);
    assert.ok(g.lowest() < LINE_ROW - 1);
    const hold = new Set(l.grid.flatMap((c, i) => (c >= 0 && i < COLS ? [i] : [])));
    for (const i of hold) for (const j of neighbors(i)) if (l.grid[j] >= 0) hold.add(j);
    l.grid.forEach((c, i) => { assert.ok(c >= -1 && c < COLORS); if (c >= 0) assert.ok(isCell(i) && hold.has(i)); });
  }
});

test('jugando al azar: nunca queda un grupo suelto, la bola cae en un lugar libre y el lanzador solo da colores presentes', () => {
  const rng = makeRng(3);
  for (const l of levels) for (let n = 0; n < 4; n++) {
    const g = new Game(l);
    while (g.status === 'jugando') {
      const p = g.present();
      assert.ok(p[g.cur] && p[g.next]);
      if (rng() < 0.05) g.special = rng.pick([WILD, BOMB]);
      const before = g.count();
      const free = g.grid.slice();
      const r = g.shoot(MIN_ANGLE + rng() * (Math.PI - 2 * MIN_ANGLE));
      assert.ok(r.cell >= 0 && free[r.cell] === -1);
      assert.equal(g.count(), before + 1 - r.popped.length - r.fallen.length);
      const hold = new Set([...g.grid.keys()].filter((i) => i < COLS && g.grid[i] >= 0));
      for (const i of hold) for (const j of neighbors(i)) if (g.grid[j] >= 0) hold.add(j);
      assert.equal(hold.size, g.count());
      assert.ok([...g.grid].every((c) => c < COLORS));
    }
  }
});

test('el recorrido rebota dentro de las paredes y termina donde se pega', () => {
  const rng = makeRng(5);
  for (const l of levels) for (let n = 0; n < 60; n++) {
    const t = trace(l.grid, n % 3, MIN_ANGLE + rng() * (Math.PI - 2 * MIN_ANGLE));
    for (const p of t.points) assert.ok(p.x > 0.499 && p.x < WORLD_W - 0.499);
    const end = t.points.at(-1);
    const c = cellPos(t.cell, n % 3);
    assert.ok(Math.hypot(end.x - c.x, end.y - c.y) < 0.75);
  }
});

test('tres iguales explotan y lo que quedaba colgando se cae', () => {
  const g = new Game(board(['...000...', '...12...', '...1.....']));
  g.cur = 0;
  g.grid[COLS + 3] = g.grid[COLS + 4] = -1; // hueco para llegar a la fila de ceros
  g.grid[2 * COLS + 3] = -1;
  const r = g.shoot(UP);
  assert.equal(r.popped.length, 4);
  assert.equal(g.status, 'ganado');
  const h = new Game(board(['....00...', '....1....', '....1....']));
  h.cur = 0;
  const t = [...Array(160).keys()].map((n) => MIN_ANGLE + (n / 160) * 2.7).find((a) => { const c = h.clone(); c.cur = 0; return c.shoot(a).popped.length === 3; });
  const f = h.shoot(t);
  assert.equal(f.fallen.length, 2);
});

test('el techo baja solo por tiros errados, y perder es llegar a la línea', () => {
  const g = new Game(board(['012345012'], 3));
  let drops = 0;
  let n = 0;
  while (g.status === 'jugando' && n++ < 200) {
    const miss = g.left;
    const r = g.shoot(UP);
    if (r.missed) assert.equal(r.lowered, miss === 1); else assert.equal(g.left, miss);
    if (r.lowered) drops++;
    assert.equal(g.drop, drops);
  }
  const t = new Game(board(['012345012'], 3));
  t.timed = true;
  for (let i = 0; i < 4; i++) t.shoot(UP);
  assert.equal(t.drop, 0);
  while (t.status === 'jugando') t.lower();
  assert.ok(t.lowest() >= LINE_ROW);
});

test('ayudas: Petardo, Comodín, Crique y Seguir', () => {
  const g = new Game(board(['012345012', '01234501']));
  g.special = BOMB;
  const r = g.shoot(UP);
  assert.ok(r.popped.length > 4 && !r.missed);
  const w = new Game(board(['112233445', '........']));
  w.special = WILD;
  const s = w.shoot(UP);
  assert.ok(s.popped.length >= 3 && !s.missed);
  assert.equal(w.raise(), false);
  w.drop = 2;
  assert.ok(w.raise());
  assert.equal(w.drop, 1);
  const l = new Game(board(['012345012']));
  l.drop = LINE_ROW;
  l.judge();
  assert.equal(l.status, 'perdido');
  l.revive();
  assert.equal(l.status, 'jugando');
});

test('cambiar la bola dos veces deja todo igual, y la secuencia es la misma para dos jugadores', () => {
  const a = new Game(levels[9]);
  const b = new Game(levels[9]);
  const { cur, next } = a;
  if (a.swap()) a.swap();
  assert.deepEqual([a.cur, a.next], [cur, next]);
  for (const [ang, swap] of levels[9].solution) { for (const g of [a, b]) { if (swap) g.swap(); g.shoot(ang); } assert.deepEqual([a.cur, a.next], [b.cur, b.next]); }
});

test('guardar y cargar sigue la misma partida; un guardado roto se rechaza', () => {
  const l = levels[12];
  const a = new Game(l);
  l.solution.slice(0, 5).forEach(([ang, swap]) => { if (swap) a.swap(); a.shoot(ang); });
  const b = new Game(l).load(JSON.parse(JSON.stringify(a.save())));
  assert.deepEqual(b.save(), a.save());
  assert.deepEqual([b.cur, b.next], [a.cur, a.next]);
  for (const bad of [{ grid: [] }, { drop: 99 }, { status: 'x' }, { grid: Array(COLS * ROWS).fill(-1) }, { left: -2 }]) assert.throws(() => new Game(l).load({ ...a.save(), ...bad }));
});

test('la misma semilla arma el mismo nivel', () => {
  assert.deepEqual(generateLevel({ seed: 77, target: 35, tries: 4 }), generateLevel({ seed: 77, target: 35, tries: 4 }));
});

test('las formas varían y no se repiten las últimas', () => {
  const avoid = ['lleno', 'punta', 'cueva'];
  const used = new Set();
  for (let i = 0; i < 14; i++) { const l = generateLevel({ seed: 900 + i, target: 20, avoid, tries: 1 }); used.add(l.shape); assert.ok(!avoid.includes(l.shape)); }
  assert.ok(used.size >= 6);
});
