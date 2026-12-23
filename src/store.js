// Guardado en este dispositivo: jugadores, opciones y partida a medio jugar.
import { newSkill } from './skill.js';

const KEY = 'desorden-disparado.v1'; // nombre propio: Combinalos vive en el mismo dominio
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

const newPlayer = (n) => ({
  id: uid(), name: '', fallback: `Jugador ${n}`, avatar: (n - 1) % 9, level: 1, wins: 0, points: 0, bestStreak: 0,
  duelWins: 0, duelLosses: 0, daily: '', skill: newSkill(), current: null, seen: {}, shapes: [],
});

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && raw.players?.length) return raw;
  } catch { /* guardado roto o bloqueado: se arranca de cero */ }
  const p = newPlayer(1);
  return { active: p.id, players: [p], rivals: {}, day: null, options: { music: true, sfx: true, vibration: true } };
}

export const db = load();
let timer = 0;
export function saveNow() {
  clearTimeout(timer);
  timer = 0;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sin espacio o modo privado: se juega igual */ }
}
export function save() { if (!timer) timer = setTimeout(saveNow, 250); }
addEventListener('pagehide', saveNow);

export const me = () => db.players.find((p) => p.id === db.active) || db.players[0];
export const nameOf = (p) => p.name || p.fallback || 'Jugador';
export function addPlayer() {
  const p = newPlayer(db.players.length + 1);
  db.players.push(p);
  db.active = p.id;
  save();
  return p;
}
