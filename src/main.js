import { Game, generateLevel, cleanLevel, makeRng, hashSeed, cellPos, LINE_ROW, LINE_Y, MIN_ANGLE, WILD, BOMB } from './engine.js';
import { nextTarget, updateSkill } from './skill.js';
import { THINGS, SHELVES, AVATARS, HELP, PUBLIC_URL, asset } from './data.js';
import { db, save, saveNow, me, nameOf, addPlayer } from './store.js';
import { ranking, cleanRival, publicRow } from './ranking.js';
import { unlockAudio, sfx, buzz, applyMusic } from './audio.js';
import { BoardView, imagesReady } from './board.js';
import { Link, makeCode, cleanCode } from './net.js';

const $ = (id) => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has('debug');
const TOUCH = matchMedia('(pointer: coarse)').matches;
const num = (n) => n.toLocaleString('es-AR');
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const avatarSrc = (n) => asset(`arte/avatares/${n}.webp`);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
}
const avatar = (n) => el('img', { className: 'avatar', src: avatarSrc(n), alt: '' });
const mascot = (pose) => el('img', { className: 'mascota', src: asset(`arte/mascota/${pose}.webp`), alt: '' });
const button = (text, style, onclick) => el('button', { className: `boton ${style}`, onclick }, text);

// ---------------------------------------------------------------- niveles en segundo plano

let worker = null;
const jobs = new Map();
try {
  worker = globalThis.DESORDEN_WORKER
    ? new Worker(URL.createObjectURL(new Blob([globalThis.DESORDEN_WORKER], { type: 'text/javascript' })))
    : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { jobs.get(data.id)?.(data.level); jobs.delete(data.id); };
  worker.onerror = () => { worker = null; for (const [, ok] of jobs) ok(null); jobs.clear(); };
} catch { worker = null; }
let jobId = 0;
async function buildLevel(spec) {
  if (worker) {
    const level = await new Promise((ok) => { jobs.set(++jobId, ok); worker.postMessage({ id: jobId, spec }); });
    if (level) return level;
  }
  return generateLevel(spec);
}

const specFor = (p) => ({ seed: newSeed(), target: nextTarget(p.skill, p.level), avoid: p.shapes || [], budget: 2500 });
let ready = null; // el próximo nivel ya armado, para que no haya espera
function prepareNext() {
  const p = me();
  const key = `${p.id}/${p.level}/${p.skill.games}`;
  if (ready?.key !== key) ready = { key, promise: buildLevel(specFor(p)) };
  return ready.promise;
}

// El Nivel del día sale solo de la fecha: sin límite de tiempo, para que a todos les toque el mismo.
let dayJob = null;
function prepareDay() {
  const day = today();
  if (db.day?.day === day && cleanLevel(db.day.level)) return Promise.resolve(db.day);
  if (dayJob?.day !== day) {
    dayJob = { day, promise: buildLevel({ seed: hashSeed(`dia-${day}`), target: 34, tries: 8 }).then((level) => { db.day = { day, level }; save(); return db.day; }) };
  }
  return dayJob.promise;
}

// ---------------------------------------------------------------- pantallas

let screen = 'inicio';
function show(name) {
  if (screen === 'inicio' && name !== 'inicio') history.pushState({ name }, '');
  screen = name;
  for (const s of document.querySelectorAll('.pantalla')) s.hidden = s.id !== name;
  if (name === 'inicio') drawHome();
}
function goHome() {
  if (duel) closeDuel();
  closeCard();
  $('conteo').hidden = true;
  if (S && !S.over) stash();
  S = null;
  view.game = null;
  show('inicio');
  if (history.state?.name) history.back();
}
addEventListener('popstate', () => { if (screen !== 'inicio') goHome(); });

function drawHome() {
  const p = me();
  $('btnPerfil').querySelector('img').src = avatarSrc(p.avatar);
  $('btnPerfil').querySelector('span').textContent = nameOf(p);
  $('btnJugar').querySelector('small').textContent = `Nivel ${p.level}`;
  const done = p.daily === today();
  $('btnDia').classList.toggle('hecho', done);
  $('btnDia').setAttribute('aria-disabled', done);
  $('btnDia').innerHTML = `<span>Nivel del día</span>${done ? '<svg><use href="#i-listo"/></svg>' : ''}`;
  if (!p.current) prepareNext();
  if (!done) prepareDay();
}

// Un toque al carpincho del inicio: se mueve como gelatina.
document.querySelector('.mascota-inicio').onclick = (e) => { e.target.classList.remove('toque'); void e.target.offsetWidth; e.target.classList.add('toque'); sfx('pegar'); };

let cardOpen = null;
function card(...kids) {
  $('tarjeta').replaceChildren(...kids.filter(Boolean));
  $('velo').hidden = false;
  fitCard();
  cardOpen = kids;
  $('tarjeta').querySelector('button, input')?.focus({ preventScroll: true });
}
// La tarjeta nunca lleva scroll: si no entra, se achica entera.
function fitCard() {
  const t = $('tarjeta');
  const room = $('velo').clientHeight - 24;
  t.style.scale = Math.min(1, room / t.offsetHeight);
}
new ResizeObserver(() => { if (cardOpen) fitCard(); }).observe($('velo'));
new ResizeObserver(() => { if (cardOpen) fitCard(); }).observe($('tarjeta'));
function closeCard() { $('velo').hidden = true; cardOpen = null; }

// Un renglón de aviso por pantalla. Con franja = true, la franja amarilla: algo no se puede y por qué.
let adviceTimer = 0;
const line = () => $(screen)?.querySelector('.aviso');
function advise(text, ms = 5000, franja = false) {
  clearTimeout(adviceTimer);
  const p = line();
  if (!p) return;
  p.classList.toggle('franja', franja && !!text);
  p.classList.toggle('ver', !!text);
  if (!text) return;
  p.textContent = text;
  if (ms) adviceTimer = setTimeout(() => { p.classList.remove('ver'); setTimeout(() => { if (!p.classList.contains('ver')) p.classList.remove('franja'); }, 250); if (S?.lesson) nextLesson(); }, ms);
}
function warn(text) { sfx('nopuede'); buzz(25); advise(text, 4000, true); }

// Cada regla se cuenta una sola vez, cuando pasa, y de a una: si llegan dos juntas, la segunda espera.
function teach(key, text) {
  const p = me();
  if (p.seen[key] || !S) return;
  p.seen[key] = 1;
  save();
  (S.lessons ||= []).push(text);
  if (!S.lesson) nextLesson();
}
function nextLesson() {
  const text = S?.lessons?.shift();
  if (S) S.lesson = !!text;
  if (text) advise(text, 6000);
}

// ---------------------------------------------------------------- partida

let S = null;
const view = new BoardView($('tablero'), {
  fire, swap: swapBall, bounce: () => sfx('rebotar'), thud: (n) => sfx('piso', n),
  low: () => { if (canPlay()) warn(TOUCH ? 'Para disparar, llevá el dedo hacia arriba y soltá.' : 'Para disparar, apuntá hacia arriba y hacé clic.'); },
});

function newSession(mode, level) {
  return {
    mode, level, game: new Game(level), score: 0, streak: 0, bestStreak: 0, help: { ...HELP },
    used: { petardo: 0, comodin: 0, crique: 0 }, shots: 0, hits: 0, low: 0, activeMs: 0, last: 0,
    revived: false, over: false,
  };
}

function openSession(session, opts) {
  S = session;
  S.game.timed = S.mode === 'duelo';
  closeCard();
  show('juego');
  $('versus').hidden = S.mode !== 'duelo';
  $('hudPuntos').hidden = $('hudBarra').parentNode.hidden = S.mode === 'duelo';
  $('hudTitulo').textContent = S.mode === 'nivel' ? `Nivel ${me().level}` : S.mode === 'dia' ? 'Nivel del día' : 'Duelo';
  advise('');
  view.setGame(S.game, opts);
  drawHud();
  if (!me().seen.disparar) advise(TOUCH ? 'Apoyá el dedo en el tablero y movelo para apuntar. Soltá para disparar.' : 'Mové el mouse para apuntar. Hacé clic para disparar.', 0);
}

let starting = false;
async function startLevel() {
  if (starting) return;
  starting = true;
  try {
    await imagesReady;
    const p = me();
    if (p.current && restore(p)) return;
    const slow = setTimeout(() => advise('Armando el nivel…', 0), 250);
    const level = await prepareNext();
    clearTimeout(slow);
    ready = null;
    p.shapes = [level.shape, ...(p.shapes || [])].slice(0, 3);
    openSession(newSession('nivel', level));
    stash();
  } finally { starting = false; }
}
async function startDaily() {
  if (me().daily === today()) { warn('Ya ganaste el Nivel del día. Mañana hay uno nuevo.'); return; }
  if (starting) return;
  starting = true;
  try {
    const slow = setTimeout(() => advise('Armando el Nivel del día…', 0), 250);
    await imagesReady;
    const { day, level } = await prepareDay();
    clearTimeout(slow);
    advise('');
    openSession(newSession('dia', level));
    S.day = day;
  } finally { starting = false; }
}

// Guarda el nivel a medio jugar: se puede cerrar la app y volver a la misma jugada.
function stash() {
  // Un nivel ya cobrado (ganado o perdido) no se vuelve a guardar: dejaría el siguiente vacío.
  if (!S || S.mode !== 'nivel' || S.closed) return;
  const { level, score, streak, bestStreak, help, used, shots, hits, low, activeMs, revived } = S;
  me().current = { level, score, streak, bestStreak, help, used, shots, hits, low, activeMs, revived, n: me().level, state: S.game.save() };
  save();
}
function restore(p) {
  try {
    const { state, n, level, ...rest } = p.current;
    // Guardado de un nivel anterior, ya ganado o roto: se descarta y se arma uno nuevo.
    if (n !== p.level || state.status === 'ganado' || !cleanLevel(level)) throw new Error('no sirve');
    const s = { ...newSession('nivel', level), ...rest };
    s.game.load(state);
    openSession(s, { deal: false });
    if (s.game.status === 'perdido') { s.over = true; loseCard(); }
    return true;
  } catch { p.current = null; save(); return false; }
}

// Un saltito cuando un número cambia.
function bump(node) { node.classList.remove('salta'); void node.offsetWidth; node.classList.add('salta'); }
function drawHud() {
  if (!S) return;
  const { game } = S;
  $('hudBarra').style.transform = `scaleX(${game.done})`;
  if ($('hudPuntos').textContent !== num(S.score)) bump($('hudPuntos'));
  $('hudPuntos').textContent = num(S.score);
  for (const [id, key] of [['btnPetardo', 'petardo'], ['btnComodin', 'comodin'], ['btnCrique', 'crique']]) {
    const b = $(id);
    b.setAttribute('aria-disabled', !S.help[key] || (key === 'crique' && !game.drop));
    b.classList.toggle('cargada', game.special !== null && game.special === SPECIAL[key]);
    b.querySelector('em').textContent = S.help[key];
  }
  if (S.mode === 'duelo') drawVersus();
  if (DEBUG) drawDebug();
}

const SPECIAL = { petardo: BOMB, comodin: WILD };
const canPlay = () => S && !S.over && !cardOpen && (S.mode !== 'duelo' || duel?.state === 'jugando');

function clockTap() {
  const now = performance.now();
  if (S.last) S.activeMs += Math.min(now - S.last, 20000); // dejar el teléfono en la mesa no cuenta
  S.last = now;
}

function fire(angle) {
  if (!canPlay()) return;
  if (view.locked) { view.queued = angle; return; } // un tiro en espera, para no perder el toque
  clockTap();
  const s = S;
  const { game } = s;
  const { special } = game;
  const r = game.shoot(angle);
  if (!r) return;
  me().seen.disparar = 1;
  if (line().classList.contains('ver') && !s.lesson) advise('');
  if (special !== null) {
    const key = special === BOMB ? 'petardo' : 'comodin';
    s.help[key]--;
    s.used[key]++;
  } else { s.shots++; if (!r.missed) s.hits++; }
  s.low = Math.max(s.low, Math.min(1, game.lowest() / LINE_ROW));
  let points = 0;
  if (r.popped.length) {
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    points = (r.popped.length * 10 + r.fallen.length * 30) * Math.min(s.streak, 5);
    s.score += points;
  } else if (r.missed) s.streak = 0;
  const { streak } = s;
  const won = game.status === 'ganado';
  if (game.status !== 'jugando') s.over = true;
  // Lo ganado se cobra ya, antes de la animación: si se cierra justo acá, no se pierde ni se repite.
  const prize = won && s.mode !== 'duelo' ? collect() : null;
  stash();
  if (s.mode === 'duelo') sendProgress();
  sfx('disparar');
  view.shot(r, {
    land: () => {
      if (S !== s) return;
      landed(s, r, special, points, streak);
      drawHud();
    },
    end: () => {
      if (S !== s) return;
      if (game.status !== 'jugando') {
        if (s.mode === 'duelo') duelBoardEnd(won);
        else setTimeout(() => { if (S === s) (won ? () => winCard(prize) : loseCard)(); }, won ? 750 : 450);
        return;
      }
      const { queued } = view;
      view.queued = null;
      if (queued !== null) fire(queued);
    },
  });
}

function landed(s, r, special, points, streak) {
  const { game } = s;
  const many = r.popped.length + r.fallen.length;
  if (special === BOMB) { sfx('petardo'); buzz(60); } else if (r.popped.length) { sfx('explotar', { n: r.popped.length, streak }); buzz(12); } else sfx('pegar');
  if (r.fallen.length) sfx('caer', r.fallen.length);
  if (points) {
    const p = cellPos(r.cell, view.drop);
    view.say(`+${num(points)}`, p.x, Math.min(p.y, LINE_Y - 1));
    const cheer = many >= 22 ? '¡Leyenda!' : many >= 14 ? '¡Golazo!' : many >= 9 ? '¡De una!' : streak > 1 ? `¡Racha x${Math.min(streak, 5)}!` : '';
    if (cheer && (many >= 9 || streak <= 5)) view.say(cheer, 4.5, 6.8, true);
    if (many >= 6) view.feel('festeja');
  }
  if (r.lowered) setTimeout(() => { sfx('techo'); buzz([20, 40, 20]); }, 160);
  if (s.mode === 'duelo') return;
  if (r.popped.length) teach('tres', 'Juntá 3 o más bolas del mismo color y explotan.');
  if (r.fallen.length) teach('caen', 'Las bolas que quedan sueltas se caen. Cada una suma 30 puntos.');
  if (r.missed && !r.lowered) teach('errado', `Tiro errado: no explotó nada. Con ${game.left} más, el techo baja 1 fila.`);
  if (r.lowered) teach('techo', `El techo bajó 1 fila. Baja cada ${game.per} tiros errados.`);
  if (game.status === 'jugando' && game.lowest() >= LINE_ROW - 2) {
    teach('linea', 'Cuidado con la línea roja: si una bola la toca, perdés.');
    if (r.missed) sfx('aviso');
  }
  if (s.shots >= 3 && game.cur !== game.next) teach('cambiar', 'Tocá el lanzador para cambiar la bola por la siguiente.');
}

function swapBall() {
  if (!canPlay() || view.locked) return;
  const { game } = S;
  if (game.special !== null) { warn(`Tenés cargado el ${game.special === BOMB ? 'Petardo' : 'Comodín'}. Tocá su botón para guardarlo.`); return; }
  if (!game.swap()) { warn('Las dos bolas son iguales. Disparala y después cambiás.'); return; }
  me().seen.cambiar = 1;
  sfx('cambiar');
  view.swap();
  stash();
}

function useHelp(key) {
  if (!canPlay() || view.locked) return;
  const { game } = S;
  const name = { petardo: 'Petardo', comodin: 'Comodín', crique: 'Crique' }[key];
  if (!S.help[key]) { warn(S.mode === 'duelo' ? `Ya usaste el ${name} en este duelo.` : `Ya usaste el ${name}. En el próximo nivel tenés más.`); return; }
  if (key === 'crique') {
    if (!game.raise()) { warn('El techo todavía no bajó. Usá el Crique cuando baje.'); return; }
    S.help.crique--;
    S.used.crique++;
    sfx('crique');
    view.locked = true;
    view.moveCeiling(0, () => { view.locked = false; });
    if (S.mode === 'duelo') duel.dropAt = performance.now() + S.level.period * 1000;
    else if (!me().seen.crique) teach('crique', 'El Crique subió el techo 1 fila.');
    stash();
  } else {
    game.special = game.special === SPECIAL[key] ? null : SPECIAL[key];
    sfx(game.special === null ? 'cambiar' : 'cargar');
    view.slide = 1;
    view.pop();
    if (game.special === BOMB) teach('petardo', 'El Petardo explota todas las bolas que tiene cerca. Apuntá y soltá.');
    if (game.special === WILD) teach('comodin', 'El Comodín toma el color de las bolas que toca. Tiralo contra 2 iguales.');
  }
  clockTap();
  drawHud();
}

function report(won, abandoned = false) {
  return {
    won, abandoned, revived: S.revived, done: S.game.done, shots: S.shots, hits: S.hits, low: S.low, activeMs: S.activeMs,
    helps: S.used.petardo + S.used.comodin + S.used.crique, parShots: S.level.stats?.shots || 25, difficulty: S.level.difficulty,
  };
}
function closeLoss(abandoned) {
  const p = me();
  if (S.mode !== 'nivel') return;
  S.closed = true;
  p.skill = updateSkill(p.skill, report(false, abandoned));
  p.current = null;
  ready = null;
  save();
}

// Suma lo ganado al perfil. Se llama una sola vez, en el momento de ganar.
function collect() {
  const p = me();
  const daily = S.mode === 'dia';
  S.closed = true;
  S.bonus = 500 + Math.round(S.level.difficulty) * 10;
  S.score += S.bonus;
  p.points += S.score;
  p.bestStreak = Math.max(p.bestStreak, S.bestStreak);
  let fresh = null;
  if (daily) p.daily = S.day;
  else {
    p.skill = updateSkill(p.skill, report(true));
    fresh = THINGS[p.wins] || null;
    p.level++;
    p.wins++;
    p.current = null;
    prepareNext();
  }
  saveNow();
  ranking.submit(publicRow(p));
  return { daily, fresh, next: p.level };
}
function winCard({ daily, fresh, next }) {
  view.confetti();
  view.feel('festeja', 0);
  sfx('ganar');
  buzz([30, 60, 30, 60, 60]);
  $('hudPuntos').textContent = num(S.score);
  const total = el('div', { className: 'total' }, '0');
  countUp(total, S.score);
  const full = fresh?.n === 5;
  card(
    mascot('festeja'),
    el('h2', {}, daily ? '¡Nivel del día ganado!' : `¡Nivel ${next - 1} ganado!`),
    el('div', {}, total, 'puntos'),
    el('div', { className: 'datos' }, el('div', {}, el('b', {}, `${S.shots ? Math.round((S.hits / S.shots) * 100) : 100} %`), 'Puntería'), el('div', {}, el('b', {}, `x${Math.max(1, Math.min(5, S.bestStreak))}`), 'Mejor racha')),
    fresh && el('div', { className: 'nueva' }, el('img', { src: asset(`arte/cosas/${fresh.file}.webp`), alt: '' }),
      el('div', {}, el('b', {}, fresh.name), full ? `¡Repisa completa: ${fresh.shelf.name}!` : `${fresh.shelf.name}: ${fresh.n + 1} de 6`)),
    daily ? button('Inicio', 'rojo', goHome) : button(`Jugar nivel ${next}`, 'rojo', startLevel),
    !daily && button('Inicio', 'crema', goHome),
  );
}
function countUp(node, to) {
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / 700));
    node.textContent = num(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function loseCard() {
  sfx('perder');
  buzz(120);
  const again = () => {
    if (S.mode === 'dia') { openSession({ ...newSession('dia', S.level), day: S.day }); return; }
    closeLoss();
    startLevel();
  };
  card(
    mascot('triste'),
    el('h2', {}, 'Perdiste'),
    el('p', {}, S.revived ? 'Una bola tocó la línea roja.' : 'Una bola tocó la línea roja. Tocá Seguir: el techo sube y se van las bolas de más abajo. Se puede 1 vez por nivel.'),
    !S.revived && button('Seguir', 'rojo', () => {
      S.revived = true;
      S.over = false;
      S.streak = 0;
      const out = S.game.revive();
      closeCard();
      sfx('crique');
      view.scatter(out);
      drawHud();
      stash();
    }),
    button('Reintentar', S.revived ? 'rojo' : 'crema', again),
    button('Inicio', 'crema', () => { if (S.mode === 'nivel') closeLoss(); goHome(); }),
  );
}

function pause() {
  if (!S || S.over || cardOpen) return;
  if (S.mode === 'duelo') {
    card(el('h2', {}, '¿Salís del Duelo?'), el('p', {}, 'El tiempo sigue corriendo.'), button('Seguir jugando', 'rojo', closeCard), button('Salir', 'crema', goHome));
    return;
  }
  clockTap();
  S.last = 0;
  card(
    el('h2', {}, 'Pausa'),
    button('Seguir jugando', 'rojo', closeCard),
    button('Reintentar', 'crema', () => {
      if (S.mode === 'dia') { openSession({ ...newSession('dia', S.level), day: S.day }); return; }
      if (S.shots) closeLoss(true); else { S.closed = true; me().current = null; }
      startLevel();
    }),
    button('Cómo se juega', 'crema', () => rules(pauseAgain)),
    button('Opciones', 'crema', () => options(pauseAgain)),
    button('Inicio', 'crema', goHome),
  );
}
const pauseAgain = () => { closeCard(); pause(); };

function rules(back) {
  card(
    el('h2', {}, 'Cómo se juega'),
    el('ol', { className: 'reglas' }, ...[
      `${TOUCH ? 'Mové el dedo para apuntar y soltá' : 'Mové el mouse para apuntar y hacé clic'} para disparar. La bola rebota en las paredes.`,
      'Juntá 3 o más bolas del mismo color y explotan. Las sueltas se caen y suman más.',
      'Tocá el lanzador para cambiar la bola por la siguiente.',
      'El número de abajo a la izquierda dice cuántos tiros errados faltan para que baje el techo.',
      'Ganás cuando no queda ninguna bola. Perdés si una bola toca la línea roja.',
    ].map((t) => el('li', {}, t))),
    button('Listo', 'rojo', back),
    button('Ayudas', 'crema', () => helpCard(back)),
  );
}
function helpCard(back) {
  const row = (img, name, text) => el('div', { className: 'nueva ayudita' }, el('img', { src: asset(img), alt: '' }), el('div', {}, el('b', {}, name), text));
  card(
    el('h2', {}, 'Ayudas'),
    row('arte/bolas/petardo.webp', 'Petardo', 'Explota todas las bolas que tiene cerca.'),
    row('arte/bolas/comodin.webp', 'Comodín', 'Toma el color de las bolas que toca.'),
    row('arte/piezas/crique.webp', 'Crique', 'Sube el techo 1 fila.'),
    el('p', {}, 'El número rojo del botón dice cuántas te quedan en el nivel.'),
    button('Listo', 'rojo', back),
    button('Cómo se juega', 'crema', () => rules(back)),
  );
}
function options(back = closeCard) {
  const toggle = (key, text, after) => {
    const input = el('input', { type: 'checkbox', checked: db.options[key] });
    input.setAttribute('role', 'switch');
    input.onchange = () => { db.options[key] = input.checked; save(); after?.(); sfx('boton'); };
    return el('label', { className: 'tacto' }, text, input);
  };
  card(
    el('h2', {}, 'Opciones'),
    toggle('music', 'Música', applyMusic), toggle('sfx', 'Sonidos'),
    navigator.vibrate ? toggle('vibration', 'Vibración', () => buzz(30)) : null,
    back === closeCard ? button('Cómo se juega', 'crema', () => rules(() => options())) : null,
    button('Listo', 'rojo', back),
  );
}

// ---------------------------------------------------------------- jugadores, colección y ranking

function profile(after) {
  const p = me();
  const input = el('input', { value: p.name, maxLength: 14, placeholder: 'Tu nombre', autocomplete: 'off' });
  input.setAttribute('aria-label', 'Tu nombre');
  const commit = () => { p.name = input.value.trim().slice(0, 14); save(); };
  const faces = el('div', { className: 'caras' }, ...AVATARS.map((name, n) => {
    const b = el('button', { onclick: () => { p.avatar = n; save(); sfx('boton'); [...faces.children].forEach((c, i) => c.setAttribute('aria-pressed', i === n)); } }, el('img', { src: avatarSrc(n), alt: name }));
    b.setAttribute('aria-pressed', n === p.avatar);
    return b;
  }));
  const others = !after && el('div', { className: 'jugadores' },
    ...(db.players.length > 1 ? db.players.map((q) => {
      const b = el('button', { onclick: () => { commit(); db.active = q.id; save(); profile(); } }, avatar(q.avatar), nameOf(q));
      b.setAttribute('aria-pressed', q === p);
      return b;
    }) : []));
  const done = () => { commit(); closeCard(); drawHome(); after?.(); };
  input.onkeydown = (e) => { if (e.key === 'Enter') done(); };
  card(
    el('h2', {}, after ? '¿Cómo te llamás?' : 'Jugador'), others, input, faces,
    button('Listo', 'rojo', done),
    !after && db.players.length < 6 && button('Agregar jugador', 'crema', () => { commit(); addPlayer(); profile(); }),
  );
}
const needName = (go) => (me().name ? go() : profile(go));

function drawAlbum() {
  const own = Math.min(me().wins, THINGS.length);
  $('cuentaColeccion').textContent = `${own} / ${THINGS.length}`;
  $('album').replaceChildren(...SHELVES.map((s, n) => {
    const have = Math.min(6, Math.max(0, own - n * 6));
    const box = el('div', { className: have === 6 ? 'repisa llena' : 'repisa' },
      el('h3', {}, s.name, el('span', {}, `${have} / 6`)),
      el('div', { className: 'estante' }, ...s.things.map((t, i) => el('img', { className: i < have ? '' : 'falta', src: asset(`arte/cosas/${t.file}.webp`), alt: i < have ? t.name : 'Falta', title: i < have ? t.name : '', loading: 'lazy' }))));
    if (own >= n * 6 && have < 6) box.append(el('p', {}, 'Cada nivel que ganás ordena 1 cosa.'));
    return box;
  }));
  show('coleccion');
}
async function drawRanking(by = 'puntos') {
  for (const b of document.querySelectorAll('.solapas button')) b.setAttribute('aria-selected', b.dataset.por === by);
  if (screen !== 'ranking') show('ranking');
  const rows = await ranking.list(by);
  $('tabla').replaceChildren(...rows.map((r, i) => el('li', { className: r.mine ? 'yo' : '' },
    el('div', { className: 'puesto' }, String(i + 1)), avatar(r.avatar),
    el('div', { className: 'quien' }, el('span', {}, r.name), el('small', {}, `Nivel ${r.level}`)),
    el('div', { className: 'valor' }, num(r.value)))));
}

// ---------------------------------------------------------------- duelo

let duel = null;
const hello = () => { const p = me(); return { t: 'hola', v: 1, who: { id: p.id, name: nameOf(p), avatar: p.avatar, level: p.level, points: p.points, duelWins: p.duelWins, rating: p.skill.rating } }; };

function duelLobby(error = '') {
  $('dueloElegir').hidden = false;
  $('dueloEspera').hidden = true;
  $('codigo').value = '';
  show('duelo');
  if (error) warn(error); else advise('');
}
function closeDuel() {
  const d = duel;
  duel = null;
  if (d) { clearTimeout(d.timer); clearInterval(d.clock); d.link.shut(); }
}

function openRoom(code, isHost) {
  closeDuel();
  $('dueloElegir').hidden = true;
  $('dueloEspera').hidden = false;
  $('esperaTexto').textContent = isHost ? 'Pasale el código a tu rival. No cierres esta pantalla.' : 'Buscando la sala…';
  $('esperaCodigo').replaceChildren(...code.split('').map((c) => el('span', {}, c)));
  $('btnLink').hidden = !isHost;
  $('btnLink').textContent = 'Mandar link';
  show('duelo');
  advise('');
  const d = (duel = { code, isHost, rival: null, round: 0, score: [0, 0], state: 'espera', times: {}, wants: {}, other: { done: 0 } });
  const mine = (fn) => (arg) => { if (duel === d) fn(arg); };
  d.link = new Link(code, isHost, {
    open: mine(() => d.link.send(hello())),
    message: mine((m) => duelMessage(d, m)),
    close: mine(() => {
      const name = d.rival?.name || 'Tu rival';
      const wasResult = d.state === 'resultado';
      closeDuel();
      $('conteo').hidden = true;
      if (S) S.over = true;
      if (wasResult) { const b = $('btnRevancha'); if (b) { b.disabled = true; b.textContent = `${name} se fue`; } return; }
      card(el('h2', {}, 'Se cortó la conexión'), el('p', {}, `${name} ya no está en la sala. Este duelo no cuenta.`), button('Listo', 'rojo', () => { S = null; closeCard(); duelLobby(); }));
    }),
    offline: mine(() => warn('No hay conexión a internet. Conectate y volvé a crear la sala.')),
    error: mine((kind) => {
      closeDuel();
      duelLobby({
        'no-existe': `No hay nadie en la sala ${code}. Pedile a tu rival que cree otra.`,
        'sin-conexion': 'No hay conexión a internet. Conectate y probá de nuevo.',
        'codigo-usado': 'Ese código está ocupado. Tocá CREAR SALA otra vez.',
      }[kind] || 'No se pudo conectar. Probá de nuevo.');
    }),
  });
}

// Lo que llega del otro teléfono se revisa entero antes de usarlo (cleanLevel, en engine.js).
async function hostRound(d) {
  d.wants = {};
  const target = Math.min(48, Math.max(14, (nextTarget(me().skill, 0) + d.rival.rating - 14) / 2));
  const level = await buildLevel({ seed: newSeed(), target, budget: 3000 });
  level.period = Math.round(27 - target / 5); // segundos entre bajadas del techo
  if (duel !== d) return;
  const n = d.round + 1;
  d.link.send({ t: 'nivel', n, level: cleanLevel(level) });
  await setRound(d, n, level);
}
async function setRound(d, n, level) {
  await imagesReady;
  if (duel !== d) return;
  Object.assign(d, { round: n, level, state: 'listo', times: {}, wants: {}, other: { done: 0 } });
  if (!d.isHost) d.link.send({ t: 'listo', n });
}

function duelMessage(d, m) {
  if (m.t === 'hola' && !d.rival) {
    d.rival = cleanRival(m.who);
    ranking.submitRival(d.rival);
    advise('');
    $('esperaTexto').textContent = `${d.rival.name} está en la sala. Armando el nivel…`;
    $('btnLink').hidden = true;
    if (d.isHost) hostRound(d);
  } else if (m.t === 'nivel' && !d.isHost && d.rival) {
    const level = cleanLevel(m.level);
    if (level && Number.isInteger(m.n)) setRound(d, m.n, level);
  } else if (m.t === 'listo' && d.isHost && m.n === d.round && d.state === 'listo') {
    d.link.send({ t: 'ya', n: d.round });
    countdown(d);
  } else if (m.t === 'ya' && !d.isHost && m.n === d.round && d.state === 'listo') countdown(d);
  else if (m.t === 'avance' && m.n === d.round) {
    d.other = { done: Math.min(1, Math.max(0, Number(m.done) || 0)) };
    drawVersus();
  } else if (m.t === 'fin' && d.isHost && m.n === d.round && d.state === 'jugando') {
    d.times.guest = Math.max(1000, Number(m.ms) || 1e9);
    settleDuel(d);
  } else if (m.t === 'resultado' && !d.isHost && m.n === d.round && d.state === 'jugando') endDuel(d, m.guestWon === true);
  else if (m.t === 'revancha' && d.state === 'resultado') {
    d.wants.other = true;
    const b = $('btnRevancha');
    if (b && !d.wants.me) b.textContent = `${d.rival.name} quiere la revancha`;
    tryRematch(d);
  }
}

function countdown(d) {
  d.state = 'conteo';
  closeCard();
  view.seconds = d.level.period;
  openSession(newSession('duelo', d.level), { deal: false });
  view.locked = true;
  const box = $('conteo');
  const p = me();
  const n = el('strong', {}, '');
  box.replaceChildren(el('div', { className: 'marcador' }, el('div', {}, avatar(p.avatar), nameOf(p)), 'VS', el('div', {}, avatar(d.rival.avatar), d.rival.name)), n);
  box.hidden = false;
  let left = 3;
  const tick = () => {
    if (duel !== d) return;
    if (left === 0) {
      box.hidden = true;
      sfx('largada');
      d.state = 'jugando';
      d.t0 = performance.now();
      view.setGame(S.game);
      startClock(d);
      return;
    }
    const s = el('strong', {}, String(left--));
    box.lastChild.replaceWith(s);
    sfx('cuenta');
    d.timer = setTimeout(tick, 900);
  };
  tick();
}

// En el Duelo el techo baja por tiempo. Si hay un tiro en el aire, espera a que se pegue.
function startClock(d) {
  clearInterval(d.clock);
  d.dropAt = performance.now() + S.level.period * 1000;
  const tick = () => {
    if (duel !== d || d.state !== 'jugando' || !S || S.over) return;
    const left = d.dropAt - performance.now();
    const secs = Math.max(0, Math.ceil(left / 1000));
    if (view.seconds !== secs) { view.seconds = secs; view.paint(); if (secs > 0 && secs <= 3) sfx('rebotar'); }
    if (left > 0 || view.locked) return;
    d.dropAt = performance.now() + S.level.period * 1000;
    S.game.lower();
    sfx('techo');
    buzz([20, 40, 20]);
    const lost = S.game.status === 'perdido';
    if (lost) S.over = true;
    view.locked = true;
    view.moveCeiling(0, () => { view.locked = false; if (lost) duelBoardEnd(false); });
    drawHud();
  };
  d.clock = setInterval(tick, 200);
  tick();
  if (me().seen.disparar) teach('reloj', `En el Duelo, el techo baja cada ${S.level.period} segundos.`);
}

function drawVersus() {
  if (!duel?.rival || S?.mode !== 'duelo') return;
  const [a, b] = $('versus').children;
  const mine = S.game.done;
  a.querySelector('img').src = avatarSrc(me().avatar);
  b.querySelector('img').src = avatarSrc(duel.rival.avatar);
  a.querySelector('i').style.transform = `scaleX(${mine})`;
  b.querySelector('i').style.transform = `scaleX(${duel.other.done})`;
}
function sendProgress() { duel?.link.send({ t: 'avance', n: duel.round, done: S.game.done }); }

function duelBoardEnd(won) {
  const d = duel;
  if (!d) return;
  if (!won) {
    const s = S;
    sfx('perder');
    advise('Una bola tocó la línea roja. Tu tablero empieza de nuevo.', 3500, true);
    d.timer = setTimeout(() => {
      if (duel !== d || S !== s || d.state !== 'jugando') return;
      const next = newSession('duelo', d.level);
      Object.assign(next, { help: s.help, used: s.used });
      S = next;
      S.game.timed = true;
      view.setGame(S.game);
      startClock(d);
      drawHud();
      sendProgress();
    }, 1500);
    return;
  }
  const ms = Math.round(performance.now() - d.t0);
  if (d.isHost) { d.times.host = ms; settleDuel(d); }
  else d.link.send({ t: 'fin', n: d.round, ms });
}
// El que creó la sala decide. Espera un instante por si los dos terminaron casi juntos.
function settleDuel(d) {
  if (d.settling) return;
  d.settling = setTimeout(() => {
    d.settling = 0;
    if (duel !== d || d.state !== 'jugando') return;
    const guestWon = (d.times.guest ?? Infinity) < (d.times.host ?? Infinity);
    d.link.send({ t: 'resultado', n: d.round, guestWon });
    endDuel(d, !guestWon);
  }, 450);
}
function endDuel(d, won) {
  d.state = 'resultado';
  clearTimeout(d.timer);
  clearInterval(d.clock);
  S.over = true;
  const p = me();
  won ? p.duelWins++ : p.duelLosses++;
  if (!won) { d.rival.duelWins++; }
  ranking.submitRival(d.rival);
  d.score[won ? 0 : 1]++;
  saveNow();
  ranking.submit(publicRow(p));
  sfx(won ? 'ganar' : 'perder');
  if (won) view.confetti();
  buzz(won ? [30, 60, 30, 60, 60] : 120);
  const re = button('Revancha', 'rojo', () => {
    d.wants.me = true;
    re.disabled = true;
    re.textContent = `Esperando a ${d.rival.name}…`;
    d.link.send({ t: 'revancha' });
    tryRematch(d);
  });
  re.id = 'btnRevancha';
  card(
    mascot(won ? 'festeja' : 'triste'),
    el('h2', {}, won ? '¡Ganaste el duelo!' : `Ganó ${d.rival.name}`),
    el('div', { className: 'marcador' }, avatar(p.avatar), `${d.score[0]} – ${d.score[1]}`, avatar(d.rival.avatar)),
    re, button('Inicio', 'crema', goHome),
  );
}
function tryRematch(d) { if (d.isHost && d.wants.me && d.wants.other) hostRound(d); }

async function shareRoom() {
  // Desde el HTML único se comparte el link público: el archivo solo existe en este dispositivo.
  const base = location.protocol.startsWith('http') ? `${location.origin}${location.pathname}` : PUBLIC_URL;
  const url = `${base}?sala=${duel.code}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Desorden Disparado', text: 'Te juego un duelo en Desorden Disparado.', url });
    else { await navigator.clipboard.writeText(url); $('btnLink').textContent = 'Link copiado'; }
  } catch (e) { if (e.name !== 'AbortError') warn('No se pudo copiar el link. Pasale el código de 4 letras.'); }
}

// ---------------------------------------------------------------- debug

function drawDebug() {
  const p = me();
  const l = S?.level;
  $('debug').hidden = false;
  $('debug').textContent = [
    `habilidad ${p.skill.rating.toFixed(1)}  próximo ${nextTarget(p.skill, p.level + 1).toFixed(0)}`,
    l && `nivel: pedido ${l.target?.toFixed(0)} medido ${l.difficulty.toFixed(0)} forma ${l.shape} / ${l.paint}`,
    S && `bolas ${S.game.count()} colores ${l.colors} errados ${l.per} puntería ${S.hits}/${S.shots} cerca ${S.low.toFixed(2)}`,
    l?.stats && `bots pierden ${l.stats.loss.map((x) => Math.round(x * 100)).join('/')} % · medio ${l.stats.shots} tiros`,
    ...p.skill.history.slice(-6).map((h) => `${h.won ? 'ganó ' : 'perdió'} dif ${h.d} rend ${h.p} hab ${h.r}`),
  ].filter(Boolean).join('\n');
}
if (DEBUG) window.__desorden = { get S() { return S; }, get duel() { return duel; }, view, db, fire, me };

// ---------------------------------------------------------------- arranque

addEventListener('pointerdown', unlockAudio, { capture: true });
addEventListener('keydown', unlockAudio, { capture: true });
document.addEventListener('click', (e) => { if (e.target.closest('button') && !e.target.closest('.ayuda')) sfx('boton'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (S && S.mode !== 'duelo') { S.last = 0; stash(); } saveNow(); } });
$('btnJugar').onclick = startLevel;
$('btnDia').onclick = startDaily;
$('btnDuelo').onclick = () => needName(() => duelLobby());
$('btnRanking').onclick = () => drawRanking();
$('btnColeccion').onclick = drawAlbum;
$('btnOpciones').onclick = () => options();
$('btnPerfil').onclick = () => profile();
$('btnPausa').onclick = pause;
$('btnPetardo').onclick = () => useHelp('petardo');
$('btnComodin').onclick = () => useHelp('comodin');
$('btnCrique').onclick = () => useHelp('crique');
addEventListener('keydown', (e) => {
  if (!canPlay() || e.target.closest('button, input')) return;
  const turn = { ArrowLeft: 0.03, ArrowRight: -0.03 }[e.key];
  if (turn) view.setAngle(Math.min(Math.PI - MIN_ANGLE, Math.max(MIN_ANGLE, view.angle + turn * (e.repeat ? 2 : 1))));
  else if (e.key === ' ') fire(view.angle);
  else if (e.key.toLowerCase() === 'c') swapBall();
  else return;
  e.preventDefault();
});
$('btnCrear').onclick = () => openRoom(makeCode(), true);
$('btnLink').onclick = shareRoom;
$('codigo').oninput = (e) => { e.target.value = cleanCode(e.target.value); };
$('formSala').onsubmit = (e) => {
  e.preventDefault();
  const code = cleanCode($('codigo').value);
  if (code.length < 4) warn('El código tiene 4 letras. Pedíselo a tu rival.');
  else openRoom(code, false);
};
for (const b of document.querySelectorAll('[data-volver]')) b.onclick = goHome;
for (const b of document.querySelectorAll('.solapas button')) b.onclick = () => drawRanking(b.dataset.por);

history.replaceState(null, '');
drawHome();
document.fonts?.load('20px "Lilita One"');
const invited = cleanCode(new URLSearchParams(location.search).get('sala'));
if (invited.length === 4) {
  try { history.replaceState(null, '', location.pathname); } catch { /* abierto como archivo */ }
  needName(() => openRoom(invited, false));
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
