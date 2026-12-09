// Serves the production build (dist/wpia-frontend/browser) the way nginx does
// (deploy/nginx/wpia.foxugly.com): static files, SPA fallback to index.html, and
// the runtime config injected before </head> as window.__WPIA__. The API lives
// on the same origin under /api/, answered by the tests' page.route mock; a call
// reaching this server was not mocked and gets a 501.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const port = Number(process.env.E2E_PORT ?? 4300);
const root = resolve(import.meta.dirname, '..', 'dist', 'wpia-frontend', 'browser');
const indexFile = join(root, 'index.html');
if (!existsSync(indexFile)) {
  console.error(`e2e: ${indexFile} is missing, run \`npm run build\` first.`);
  process.exit(1);
}

const config = { apiBaseUrl: `http://127.0.0.1:${port}`, turnstileSiteKey: '' };
const index = readFileSync(indexFile, 'utf8').replace(
  '</head>',
  `<script>window.__WPIA__=${JSON.stringify(config)};window.__WPIA_VERSION="e2e";</script></head>`,
);

const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.txt': 'text/plain',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (path.startsWith('/api/')) {
    res.writeHead(501, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'not_mocked', detail: `${req.method} ${path}` }));
    return;
  }
  const file = normalize(join(root, path));
  if (file.startsWith(root) && extname(file) && existsSync(file) && statSync(file).isFile()) {
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
    return;
  }
  if (extname(path) && path !== '/index.html') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(index);
}).listen(port, '127.0.0.1', () => console.log(`e2e: serving ${root} on http://127.0.0.1:${port}`));
