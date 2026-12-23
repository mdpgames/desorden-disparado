// Pasa las láminas de Codex a WEBP con transparencia.
// Uso: node herramientas/recortar.cjs <carpeta con sharp instalado> <carpeta de láminas>
const path = require('path');
const fs = require('fs');
const [mods, src] = process.argv.slice(2);
const sharp = require(path.join(mods, 'node_modules/sharp'));
const out = path.join(__dirname, '..', 'arte');
const find = (n) => path.join(src, fs.readdirSync(src).find((f) => f.endsWith(`_plastilina-${n}.png`)));

// Saca el fondo verde o magenta y separa las manchas conectadas.
async function open(name, key) {
  const { data, info } = await sharp(find(name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  for (let i = 0; i < W * H * 4; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const m = key === 'verde' ? g - Math.max(r, b) : Math.min(r, b) - g;
    if (m <= 70) continue; // la uva y el vino tiran a magenta: no se tocan
    const a = Math.max(0, 1 - (m - 40) / 180);
    data[i + 3] = a < 0.06 ? 0 : Math.round(a * 255);
    if (key === 'verde') data[i + 1] = Math.max(r, b);
    else { data[i] = Math.max(0, r - m); data[i + 2] = Math.max(0, b - m); }
  }
  const label = new Int32Array(W * H);
  const blobs = [];
  const stack = [];
  for (let s = 0; s < W * H; s++) {
    if (label[s] || data[s * 4 + 3] < 40) continue;
    const b = { id: blobs.length + 1, n: 0, x0: W, x1: 0, y0: H, y1: 0 };
    label[s] = b.id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      const x = p % W;
      const y = (p / W) | 0;
      b.n++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      for (const q of [x && p - 1, x < W - 1 && p + 1, y && p - W, y < H - 1 && p + W]) if (q && !label[q] && data[q * 4 + 3] >= 40) { label[q] = b.id; stack.push(q); }
    }
    blobs.push(b);
  }
  return { data, W, H, label, blobs: blobs.filter((b) => b.n > 60) };
}
function crop({ data, W, label }, own) {
  const ids = new Set(own.map((b) => b.id));
  const x0 = Math.min(...own.map((b) => b.x0));
  const y0 = Math.min(...own.map((b) => b.y0));
  const w = Math.max(...own.map((b) => b.x1)) - x0 + 1;
  const h = Math.max(...own.map((b) => b.y1)) - y0 + 1;
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y + y0) * W + x + x0;
    if (ids.has(label[p])) data.copy(buf, (y * w + x) * 4, p * 4, p * 4 + 4);
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 4 } });
}
const save = (img, file) => { fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); return img.webp({ quality: 88 }).toFile(path.join(out, file)); };

(async () => {
  // Bolas: se recorta cada una a un cuadrado sin estirarla y después en círculo, y se le suma volumen.
  const names = ['roja', 'celeste', 'amarilla', 'verde', 'violeta', 'crema', 'comodin', 'petardo'];
  const sheet = await open('bolas', 'magenta');
  const big = sheet.blobs.filter((b) => b.x1 - b.x0 > sheet.W / 9).sort((a, b) => Math.round((a.y0 - b.y0) / 200) || a.x0 - b.x0);
  if (big.length !== 8) throw new Error(`bolas: ${big.length}`);
  const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><radialGradient id="l" cx=".34" cy=".26" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><radialGradient id="d" cx=".42" cy=".36" r=".66"><stop offset=".62" stop-color="#3a1030" stop-opacity="0"/><stop offset="1" stop-color="#3a1030" stop-opacity=".3"/></radialGradient></defs>${body}</svg>`);
  const volume = svg('<circle cx="100" cy="100" r="100" fill="url(#d)"/><circle cx="100" cy="100" r="100" fill="url(#l)"/>');
  const mask = svg('<circle cx="100" cy="100" r="98.5"/>');
  for (const [n, b] of big.entries()) {
    const square = await sharp(find('bolas')).extract({ left: b.x0 + 4, top: b.y0 + 4, width: b.x1 - b.x0 - 7, height: b.y1 - b.y0 - 7 }).resize(200, 200, { fit: 'cover' }).ensureAlpha().composite([{ input: volume }]).png().toBuffer();
    await save(sharp(square).composite([{ input: mask, blend: 'dest-in' }]), `bolas/${names[n]}.webp`);
  }
  // Piezas: el toldo arriba; abajo la base, la horqueta y el crique.
  const parts = await open('piezas', 'magenta');
  const [techo, ...low] = parts.blobs.sort((a, b) => b.n - a.n).slice(0, 4).sort((a, b) => a.y0 - b.y0);
  const [base, horqueta, crique] = low.sort((a, b) => a.x0 - b.x0);
  await save(crop(parts, [techo]).resize({ width: 1200 }), 'piezas/techo.webp');
  await save(crop(parts, [base]).resize({ width: 440 }), 'piezas/base.webp');
  await save(crop(parts, [horqueta]).resize({ width: 340 }), 'piezas/horqueta.webp');
  await save(crop(parts, [crique]).resize({ width: 200 }), 'piezas/crique.webp');
  // Láminas en grilla: una figura por celda.
  const grid = async (name, key, cols, rows, files, size) => {
    const s = await open(name, key);
    for (const [n, file] of files.entries()) {
      const own = s.blobs.filter((b) => Math.floor(((b.y0 + b.y1) / 2 / s.H) * rows) * cols + Math.floor(((b.x0 + b.x1) / 2 / s.W) * cols) === n);
      if (!own.length) throw new Error(`${name}: falta ${file}`);
      await save(crop(s, own).resize(size, size, { fit: 'inside' }), `${file}.webp`);
    }
  };
  await grid('mascota', 'verde', 2, 2, ['apunta', 'festeja', 'triste', 'duelo'].map((n) => `mascota/${n}`), 520);
  await grid('avatares', 'verde', 3, 3, [...Array(9).keys()].map((n) => `avatares/${n}`), 220);
  const cosas = [['magenta', 'mate pava yerba termo medialuna alfajor'], ['magenta', 'choripan empanada asado milanesa pizza locro'], ['magenta', 'sifon dulce fernet pinguino vino damajuana'], ['verde', 'pelota camiseta balero chupetin helado ancho'], ['verde', 'guitarra bombo bandoneon sombrero poncho alpargata'], ['magenta', 'bondi obelisco subte farol sol ceibo'], ['verde', 'carpincho hornero llama yaguarete facon boleadoras']];
  for (const [n, [key, list]] of cosas.entries()) await grid(`c${n + 1}`, key, 3, 2, list.split(' ').map((f) => `cosas/${f}`), 200);
  // Placas de los botones: 60 px de esquina, que es lo que no se estira.
  const ui = await open('ui', 'magenta');
  const slabs = ui.blobs.sort((a, b) => b.n - a.n).slice(0, 4).sort((a, b) => Math.round((a.y0 - b.y0) / 200) || a.x0 - b.x0);
  for (const [n, name] of ['crema', 'coral', 'turquesa', 'manteca'].entries()) await save(crop(ui, [slabs[n]]).resize({ height: 140 }), `ui/${name}.webp`);
  const logo = await open('logo', 'verde');
  await save(crop(logo, logo.blobs).resize({ width: 1000 }), 'logo.webp');
  await sharp(find('fondo-inicio')).webp({ quality: 82 }).toFile(path.join(out, 'fondo-inicio.webp'));
  await sharp(find('fondo-juego')).webp({ quality: 82 }).toFile(path.join(out, 'fondo-juego.webp'));
  // Ícono de la app y vista previa del link, armados con las piezas ya recortadas.
  const pose = path.join(out, 'mascota/apunta.webp');
  const m = await sharp(pose).metadata();
  const face = await sharp(pose).extract({ left: 0, top: 0, width: m.width, height: Math.round(m.height * 0.62) }).resize(480, 470, { fit: 'inside' }).png().toBuffer();
  const bg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><radialGradient id="g"><stop offset="0" stop-color="#ffd9a8"/><stop offset="1" stop-color="#d98fb0"/></radialGradient></defs><rect width="512" height="512" fill="url(#g)"/></svg>');
  const icon = await sharp(bg).composite([{ input: face, gravity: 'south' }]).png({ palette: true, quality: 90 }).toBuffer();
  await sharp(icon).toFile(path.join(out, 'icono-512.png'));
  await sharp(icon).resize(192).png({ palette: true, quality: 90 }).toFile(path.join(out, 'icono-192.png'));
  await sharp(find('fondo-inicio')).resize(1200, 630, { position: 'centre' }).composite([{ input: await sharp(path.join(out, 'logo.webp')).resize({ height: 420 }).toBuffer() }]).jpeg({ quality: 82 }).toFile(path.join(out, 'compartir.jpg'));
  console.log('listo');
})();
