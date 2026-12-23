// Todo el sonido se sintetiza acá: no hay archivos para descargar.
import { db } from './store.js';

let ctx = null;
let out = null;
let musicGain = null;
let noise = null;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  out = ctx.createGain();
  out.gain.value = 0.8;
  out.connect(comp);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(comp);
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setTimeout(startMusic, 400);
}
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

function tone(freq, { at = 0, dur = 0.2, vol = 0.2, type = 'sine', to = 0 } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function hiss({ at = 0, dur = 0.05, vol = 0.2, freq = 2500, q = 1.2 } = {}) {
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = noise;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.2, dur + 0.02);
}
const marimba = (f, at = 0, vol = 0.22) => { tone(f, { at, dur: 0.42, vol }); tone(f * 4, { at, dur: 0.09, vol: vol * 0.35 }); };
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1568, 1760];

const SOUNDS = {
  disparar: () => { tone(300, { dur: 0.13, vol: 0.26, type: 'triangle', to: 760 }); hiss({ dur: 0.07, vol: 0.22, freq: 1500 }); },
  rebotar: () => { tone(520, { dur: 0.05, vol: 0.12, type: 'triangle', to: 420 }); },
  pegar: () => { hiss({ dur: 0.04, vol: 0.4, freq: 1500, q: 2 }); tone(330, { dur: 0.08, vol: 0.18, to: 240 }); },
  // Una burbuja por bola, y la escala arranca más arriba con la racha.
  explotar: ({ n, streak }) => {
    for (let i = 0; i < Math.min(n, 9); i++) {
      const at = i * Math.min(0.038, 0.42 / n);
      const f = SCALE[Math.min(i + Math.min(streak - 1, 4), SCALE.length - 1)];
      hiss({ at, dur: 0.03, vol: 0.32, freq: 2600 + i * 200, q: 2 });
      tone(f, { at, dur: 0.13, vol: 0.17, to: f * 1.35 });
    }
    marimba(SCALE[Math.min(streak - 1, 6)] / 2, 0.02, 0.16);
  },
  caer: (n) => { for (let i = 0; i < Math.min(n, 8); i++) marimba(SCALE[8 - i], 0.22 + i * 0.055, 0.15); },
  piso: (n) => { if (n < 10) tone(190 + n * 12, { dur: 0.07, vol: 0.16, to: 95 }); },
  techo: () => { tone(120, { dur: 0.3, vol: 0.42, type: 'triangle', to: 62 }); hiss({ at: 0.12, dur: 0.16, vol: 0.45, freq: 320 }); },
  crique: () => { for (let i = 0; i < 5; i++) { hiss({ at: i * 0.075, dur: 0.035, vol: 0.4, freq: 2100, q: 5 }); tone(210 + i * 50, { at: i * 0.075, dur: 0.06, vol: 0.16, type: 'triangle' }); } },
  petardo: () => { hiss({ dur: 0.36, vol: 1, freq: 420, q: 0.5 }); hiss({ dur: 0.09, vol: 0.7, freq: 3000 }); tone(150, { dur: 0.32, vol: 0.5, to: 38 }); },
  cambiar: () => { tone(560, { dur: 0.07, vol: 0.15, type: 'triangle', to: 760 }); tone(760, { at: 0.06, dur: 0.07, vol: 0.13, type: 'triangle', to: 560 }); },
  cargar: () => { marimba(880); marimba(1318.5, 0.08); },
  nopuede: () => { tone(170, { dur: 0.11, vol: 0.3, type: 'triangle', to: 120 }); },
  boton: () => { tone(640, { dur: 0.06, vol: 0.14, type: 'triangle', to: 880 }); },
  aviso: () => { tone(440, { dur: 0.12, vol: 0.2, type: 'triangle' }); tone(440, { at: 0.16, dur: 0.12, vol: 0.2, type: 'triangle' }); },
  perder: () => { [392, 349.23, 311.13, 261.63].forEach((f, i) => tone(f, { at: i * 0.17, dur: 0.34, vol: 0.2, type: 'triangle' })); },
  ganar: () => { [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5].forEach((f, i) => marimba(f, i * 0.1, 0.26)); },
  cuenta: () => { marimba(523.25, 0, 0.3); },
  largada: () => { marimba(1046.5, 0, 0.34); marimba(1318.5, 0.05, 0.25); },
};
export function sfx(name, arg) { if (ctx && db.options.sfx && ctx.state === 'running') SOUNDS[name](arg); }
export function buzz(pattern) { if (db.options.vibration && navigator.vibrate) navigator.vibrate(pattern); }

export function applyMusic() {
  if (ctx) musicGain.gain.setTargetAtTime(db.options.music ? 0.2 : 0, ctx.currentTime, 0.4);
}

// Vals criollo en guitarra: cuerda pulsada (Karplus-Strong) escrita en un buffer que se repite.
function startMusic() {
  const rate = 22050;
  const beat = 60 / 138 / 2; // corchea; compás de 6
  const chords = [
    [48, 55, 60, 64], [48, 55, 60, 64], [43, 55, 59, 65], [43, 55, 59, 65],
    [43, 55, 59, 62], [43, 55, 59, 65], [48, 55, 60, 64], [48, 55, 60, 64],
    [45, 57, 60, 64], [45, 57, 60, 64], [41, 57, 60, 65], [41, 57, 60, 65],
    [48, 55, 60, 64], [43, 55, 59, 65], [48, 55, 60, 64], [43, 55, 59, 62],
  ];
  // Una nota por negra; 0 es silencio.
  const melody = [
    76, 0, 79, 76, 74, 72, 74, 0, 77, 74, 0, 0, 71, 0, 74, 77, 76, 74, 76, 0, 72, 67, 0, 0,
    72, 0, 76, 81, 79, 76, 77, 0, 81, 77, 0, 0, 79, 76, 72, 74, 71, 67, 72, 0, 0, 0, 0, 0,
  ];
  const len = Math.floor(chords.length * 6 * beat * rate);
  const buf = ctx.createBuffer(1, len, rate);
  const d = buf.getChannelData(0);
  const pluck = (midi, step, vol, secs) => {
    const period = Math.round(rate / (440 * 2 ** ((midi - 69) / 12)));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
    for (let i = 1; i < period; i++) ring[i] = 0.5 * (ring[i] + ring[i - 1]);
    const start = Math.floor((step * beat + Math.random() * 0.008) * rate);
    const n = Math.floor(secs * rate);
    for (let i = 0, p = 0; i < n; i++) {
      const q = (p + 1) % period;
      const v = ring[p];
      ring[p] = 0.4975 * (ring[p] + ring[q]);
      d[(start + i) % len] += v * vol * Math.min(1, (n - i) / 800);
      p = q;
    }
  };
  chords.forEach((c, bar) => {
    const s = bar * 6;
    pluck(c[0], s, 0.5, 1.3);
    for (const at of [2, 4]) [1, 2, 3].forEach((v) => pluck(c[v], s + at + v * 0.05, 0.13, 0.5));
    for (let i = 0; i < 3; i++) { const m = melody[bar * 3 + i]; if (m) pluck(m, s + i * 2, 0.26, 1.3); }
  });
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(musicGain);
  src.start();
  applyMusic();
}
