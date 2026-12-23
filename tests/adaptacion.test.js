import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { generateLevel, makeRng, playBot } from '../src/engine.js';
import { newSkill, nextTarget, updateSkill } from '../src/skill.js';

function career(botSkill, secPerShot, seed, games = 26) {
  const rng = makeRng(seed);
  let skill = newSkill();
  const out = [];
  for (let n = 1; n <= games; n++) {
    const level = generateLevel({ seed: seed * 1000 + n, target: nextTarget(skill, n), tries: 6 });
    const r = playBot(level, botSkill, rng);
    skill = updateSkill(skill, { ...r, activeMs: secPerShot * 1000 * r.shots, helps: 0, parShots: level.stats.shots, difficulty: level.difficulty });
    out.push({ d: level.difficulty, won: r.won });
  }
  const tail = out.slice(-14);
  return { d: tail.reduce((s, x) => s + x.d, 0) / tail.length, wins: tail.filter((x) => x.won).length / tail.length };
}

if (!isMainThread) {
  const [skill, sec, seed] = workerData;
  parentPort.postMessage(career(skill, sec, seed));
} else {
  // Un hilo por carrera: tres jugadores simulados, tres carreras cada uno.
  const one = (...data) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: data }).once('message', ok).once('error', no));
  const run = async (skill, sec) => {
    const rs = await Promise.all([1, 2, 3].map((seed) => one(skill, sec, seed)));
    const avg = (k) => +(rs.reduce((a, r) => a + r[k], 0) / rs.length).toFixed(2);
    return { dificultad: avg('d'), gana: avg('wins') };
  };

  test('principiante, medio y experto reciben dificultades distintas y ganan la mayoría', async () => {
    const [novice, mid, pro] = await Promise.all([run(0.12, 7), run(0.45, 4), run(0.85, 2.5)]);
    console.log({ principiante: novice, medio: mid, experto: pro });
    assert.ok(novice.dificultad + 6 < mid.dificultad && mid.dificultad + 6 < pro.dificultad);
    for (const p of [novice, mid, pro]) assert.ok(p.gana >= 0.6);
  });

  test('perder baja el objetivo del siguiente', () => {
    const s = { ...newSkill(), rating: 50 };
    const lost = updateSkill(s, { won: false, done: 0.4, shots: 20, hits: 6, low: 1, activeMs: 1, helps: 0, parShots: 25, difficulty: 40 });
    assert.ok(nextTarget(lost, 5) < nextTarget(s, 5) - 5);
  });

  test('entre dos victorias, la mejor jugada sube más', () => {
    const s = { ...newSkill(), rating: 30 };
    const base = { won: true, done: 1, shots: 20, hits: 14, low: 0.5, activeMs: 60000, helps: 0, parShots: 20, difficulty: 25 };
    const top = updateSkill(s, base).rating;
    for (const worse of [{ hits: 7 }, { shots: 40 }, { low: 1 }, { activeMs: 400000 }, { helps: 3 }, { revived: true }]) assert.ok(updateSkill(s, { ...base, ...worse }).rating < top, JSON.stringify(worse));
  });
}
