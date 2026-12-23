// Mide cómo jugaste y elige la dificultad del nivel siguiente. Todo queda guardado en el perfil.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const SPREAD = 14;
const COMFORT = 0.72; // rendimiento que buscamos: se gana casi siempre, con algún apuro
const WAVE = [0, 3, -3, 6, -5]; // respiro y pico, para que no sea una rampa pareja

export const newSkill = () => ({ rating: 24, games: 0, lossStreak: 0, winStreak: 0, history: [] });

// r: { won, revived, abandoned, done, shots, hits, low, activeMs, helps, parShots, difficulty }
// low: hasta dónde llegaron las bolas, 0 es el techo y 1 la línea. parShots: tiros del bot medio.
export function performance01(r) {
  if (!r.won) return clamp(0.32 * r.done, 0, 0.32);
  const shots = Math.max(1, r.shots);
  const aim = clamp(((r.hits / shots) - 0.25) / 0.5, 0, 1); // puntería: tiros que explotan sobre el total
  const errors = clamp((shots - r.hits) / Math.max(5, r.parShots * 0.8), 0, 1);
  const calm = 1 - clamp((r.low - 0.5) / 0.5, 0, 1);
  const speed = clamp(4 / Math.max(1, r.activeMs / 1000 / shots), 0, 1);
  const p = 0.5 + 0.17 * aim + 0.13 * (1 - errors) + 0.13 * calm + 0.07 * speed - 0.05 * r.helps;
  return clamp(p, 0.35, r.revived ? 0.45 : 1);
}

export const expected01 = (rating, difficulty) => 1 / (1 + Math.exp((difficulty - rating) / SPREAD));

export function updateSkill(skill, r) {
  const perf = performance01(r);
  const exp = expected01(skill.rating, r.difficulty);
  // Al principio aprende rápido quién sos; después se mueve de a poco.
  const k = 14 + 22 / (1 + skill.games / 4);
  const weight = r.abandoned ? 0.5 : 1;
  const rating = clamp(skill.rating + clamp(k * (perf - exp) * weight, -12, 12), 0, 110);
  const entry = { d: Math.round(r.difficulty), p: +perf.toFixed(2), r: +rating.toFixed(1), won: r.won ? 1 : 0 };
  return {
    rating,
    games: skill.games + 1,
    lossStreak: r.won ? 0 : skill.lossStreak + 1,
    winStreak: r.won ? skill.winStreak + 1 : 0,
    history: [...skill.history, entry].slice(-40),
  };
}

export function nextTarget(skill, levelNumber) {
  const base = skill.rating - SPREAD * Math.log(COMFORT / (1 - COMFORT));
  const wave = skill.lossStreak ? 0 : WAVE[levelNumber % WAVE.length];
  const relief = 7 * Math.min(3, skill.lossStreak);
  return clamp(base + wave - relief, 3, 76); // más de 76 el generador ya no lo logra de forma pareja
}
