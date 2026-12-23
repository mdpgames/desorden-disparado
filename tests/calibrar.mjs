// Cuánto acierta el generador: node tests/calibrar.mjs
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { generateLevel } from '../src/engine.js';
if (isMainThread) {
  const out = await Promise.all([5, 12, 20, 30, 40, 50, 60, 70, 80].map((t) => new Promise((ok) => new Worker(new URL(import.meta.url), { workerData: t }).once('message', ok))));
  console.log(out.join('\n'));
} else {
  const t = workerData, R = 8, L = [0, 0, 0], s = { d: 0, n: 0, ms: 0, sh: 0, c: 0, per: 0 };
  let max = 0, over = 0; const shapes = new Set();
  for (let i = 0; i < R; i++) {
    const a = performance.now(); const l = generateLevel({ seed: t * 1000 + i, target: t }); s.ms += performance.now() - a;
    s.d += l.difficulty; over = Math.max(over, l.difficulty - t); max = Math.max(max, Math.abs(l.difficulty - t)); s.n += l.grid.filter((c) => c >= 0).length; s.sh += l.stats.shots; s.c += l.colors; s.per += l.per; l.stats.loss.forEach((x, j) => { L[j] += x; }); shapes.add(l.shape);
  }
  const m = (v, d = 1) => (v / R).toFixed(d);
  parentPort.postMessage(`pedido ${t} medido ${m(s.d)} error máx ${max.toFixed(0)} (de más ${over.toFixed(0)}) bolas ${m(s.n, 0)} colores ${m(s.c)} errados ${m(s.per)} tiros ${m(s.sh, 0)} pierden ${L.map((x) => m(x, 2)).join('/')} ms ${m(s.ms, 0)} formas ${shapes.size}`);
}
