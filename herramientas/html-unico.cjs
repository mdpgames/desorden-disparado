// Arma html-unico/DesordenDisparado.html: todo el juego en un archivo que abre con doble clic.
// Uso: node herramientas/html-unico.cjs <carpeta con esbuild>
const fs = require('fs');
const path = require('path');
const esbuild = require(path.join(process.argv[2], 'node_modules/esbuild'));
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const types = { '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const data = (f) => `data:${types[path.extname(f)]};base64,${fs.readFileSync(path.join(root, f)).toString('base64')}`;
const bundle = (f) => esbuild.buildSync({ entryPoints: [path.join(root, f)], bundle: true, minify: true, format: 'iife', target: 'es2021', write: false, logLevel: 'error', define: { 'import.meta.url': '""' } }).outputFiles[0].text;
const script = (code) => `<script>${code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`;

const art = {};
for (const dir of ['bolas', 'piezas', 'cosas', 'avatares', 'mascota']) for (const f of fs.readdirSync(path.join(root, 'arte', dir))) art[`arte/${dir}/${f}`] = data(`arte/${dir}/${f}`);
const css = read('estilos.css').replace(/url\(((?:arte|fuentes)\/[^)]+)\)/g, (_, f) => `url(${data(f)})`);
let html = read('index.html')
  .replace(/<link rel="(?:manifest|preload|modulepreload|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('<link rel="stylesheet" href="estilos.css">', () => `<style>${css}</style>`)
  .replace(/(src|href)="(arte\/[^"]+)"/g, (_, a, f) => `${a}="${data(f)}"`)
  .replace('<script type="module" src="src/main.js"></script>', () => [
    script(`globalThis.DESORDEN_ARTE=${JSON.stringify(art)};globalThis.DESORDEN_WORKER=${JSON.stringify(bundle('src/worker.js'))};`),
    script(read('src/peerjs.min.js').replace(/\/\/# sourceMappingURL=.*/g, '')),
    script(bundle('src/main.js')),
  ].join('\n'));
const left = html.replace(/<script>[\s\S]*?<\/script>/g, '').match(/(?:src|href)="(?!data:|#)[^"]*"|url\((?!data:)[^)]*\)/g);
if (left) throw new Error(`quedaron archivos afuera: ${left}`);
fs.mkdirSync(path.join(root, 'html-unico'), { recursive: true });
fs.writeFileSync(path.join(root, 'html-unico/DesordenDisparado.html'), html);
console.log('html-unico/DesordenDisparado.html', (html.length / 1048576).toFixed(1), 'MB');
