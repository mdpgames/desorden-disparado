// Ranking. Todo pasa por estas tres funciones, y ya son asíncronas.
// Para pasarlo a Firebase se escribe otro objeto con la misma forma y se cambia la última línea:
// ver documentos/FIREBASE.md. Las pantallas no se tocan.
import { db, save, nameOf } from './store.js';

const row = (p) => ({ id: p.id, name: nameOf(p), avatar: p.avatar, level: p.level, points: p.points, duelWins: p.duelWins });

const local = {
  // Lo que se muestra: jugadores de este dispositivo y rivales de duelo.
  async list(by) {
    const value = (p) => (by === 'duelos' ? p.duelWins : p.points);
    return [...db.players, ...Object.values(db.rivals)]
      .map((p) => ({ ...row(p), value: value(p), mine: p.id === db.active }))
      .sort((a, b) => b.value - a.value || b.level - a.level);
  },
  // Se llama cada vez que un jugador suma puntos o gana un duelo. Local no hace falta: ya está en el perfil.
  async submit(_player) {},
  async submitRival(r) {
    if (!r.id || db.players.some((p) => p.id === r.id)) return;
    db.rivals[r.id] = r;
    save();
  },
};

// Lo que llega de afuera se revisa entero antes de guardarlo.
export function cleanRival(r) {
  const int = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  return {
    id: String(r?.id || '').replace(/[^\w-]/g, '').slice(0, 32), name: String(r?.name || 'Rival').slice(0, 14), avatar: int(r?.avatar, 8),
    level: int(r?.level, 99999), points: int(r?.points, 1e9), duelWins: int(r?.duelWins, 99999), rating: int(r?.rating, 110),
  };
}
export { row as publicRow };
export const ranking = local;
