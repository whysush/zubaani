// Zero-dependency server: serves the built app on PORT (default 3000) and,
// only if WISPR_API_KEY is set, forwards hold-to-talk audio to the Wispr Flow API.
// The app starts and works fully without any keys.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 3000);
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const WISPR_API_KEY = process.env.WISPR_API_KEY || '';
const WISPR_URL = 'https://platform-api.wisprflow.ai/api/v1/dash/api';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const LANGS = new Set(['hi', 'en', 'bn', 'mr', 'te', 'ta', 'gu', 'ur', 'kn', 'or', 'ml', 'pa']);

async function readBody(req, limit = 5 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function transcribe(req, res) {
  if (!WISPR_API_KEY) return json(res, 501, { error: 'WISPR_API_KEY not set' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) {
    const big = e?.message === 'too large';
    return json(res, big ? 413 : 400, { error: big ? 'audio too large' : 'invalid JSON' });
  }
  const { audio, dictionary, lang } = body ?? {};
  if (typeof audio !== 'string' || !audio) return json(res, 400, { error: 'audio missing' });
  const words = (Array.isArray(dictionary) ? dictionary : []).filter((w) => typeof w === 'string').slice(0, 200);
  try {
    const r = await fetch(WISPR_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${WISPR_API_KEY}` },
      body: JSON.stringify({
        audio,
        language: [...new Set([LANGS.has(lang) ? lang : 'hi', 'hi', 'en'])],
        context: { app: { type: 'other' }, dictionary_context: words },
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return json(res, 502, { error: data?.detail || `Wispr API ${r.status}` });
    return json(res, 200, { text: data.text ?? '', language: data.detected_language });
  } catch (e) {
    return json(res, 504, { error: String(e?.message || e) });
  }
}

async function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method not allowed' });
  let path;
  try {
    path = normalize(decodeURIComponent(req.url.split(/[?#]/)[0]));
    if (path.includes('\0')) throw new Error('bad path');
  } catch { return json(res, 400, { error: 'bad request' }); }
  let file = join(DIST, path);
  try {
    if (!file.startsWith(DIST.endsWith(sep) ? DIST : DIST + sep) || !(await stat(file)).isFile()) throw new Error('not a file');
  } catch {
    if (extname(path)) return json(res, 404, { error: 'not found' }); // a missing file is not the app
    file = join(DIST, 'index.html'); // single-page app fallback
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] || 'application/octet-stream',
      // only files with a hash in their name may be kept forever
      'cache-control': /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      // lets the built-in speech model use several processor cores
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-embedder-policy': 'require-corp',
      'cross-origin-resource-policy': 'same-origin',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('Build not found. Run "npm run build" first.');
  }
}

async function handle(req, res) {
  if (req.url === '/api/status') return json(res, 200, { ok: true, wispr: !!WISPR_API_KEY });
  if (req.url === '/api/transcribe' && req.method === 'POST') return transcribe(req, res);
  if (req.url.startsWith('/api/')) return json(res, 404, { error: 'not found' });
  return serveStatic(req, res);
}

// One bad request must never stop the server for everyone else.
http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'server error' }); else res.end();
  });
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Zubaani running on http://localhost:${PORT}  (Wispr API: ${WISPR_API_KEY ? 'on' : 'key not set — using Wispr Flow app / browser speech'})`);
});
