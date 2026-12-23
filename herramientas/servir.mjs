// Servidor local mínimo: node herramientas/servir.mjs [puerto]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(fileURLToPath(new URL('..', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const port = Number(process.argv[2]) || 8124;
http.createServer(async (q, r) => {
  try {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw 0;
    const body = await readFile(file);
    r.writeHead(200, { 'content-type': types[extname(file)] || 'text/plain', 'cache-control': 'no-store' });
    r.end(body);
  } catch { r.writeHead(404); r.end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
