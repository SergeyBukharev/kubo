import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { once } from 'node:events';
import { mkdirSync, createReadStream, realpathSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { dirname, extname, join, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { levels, validateLevel } from './public/levels.js';
import { training } from './public/training.js';
import { orbit } from './public/orbit.js';
import { telegramVerifier } from './server/telegram.mjs';
import { attachRooms } from './server/rooms.mjs';

const root = import.meta.dirname;
const built = process.argv.includes('--built');
const assets = realpathSync(join(root, built ? 'build' : 'public'));
const three = realpathSync(join(root, 'node_modules/three/build'));
const addons = realpathSync(join(root, 'node_modules/three/examples/jsm'));
const fonts = realpathSync(join(root, 'node_modules/@fontsource-variable/nunito/files'));
const mediaTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.glb': 'model/gltf-binary',
};

function staticFile(path) {
  if (path === '/') return [assets, 'index.html'];
  if (path === '/about/') return [assets, 'about/index.html'];
  if (!/^(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+$/.test(path)) return;
  if (!path.startsWith('/vendor/')) return [assets, path.slice(1)];
  if (path === '/vendor/three.module.js' || path === '/vendor/three.core.js') {
    return [three, path.slice('/vendor/'.length)];
  }
  if (path.startsWith('/vendor/addons/')) return [addons, path.slice('/vendor/addons/'.length)];
  if (path.startsWith('/vendor/fonts/') && path.endsWith('.woff2')) {
    return [fonts, path.slice('/vendor/fonts/'.length)];
  }
}

async function serveFile(req, res, [directory, name]) {
  const compressed = built && directory === assets && /\.(js|css|html|svg)$/.test(name);
  const gzip = compressed && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const file = await realpath(join(directory, name + (gzip ? '.gz' : '')));
  if (!file.startsWith(directory + sep)) return missing(res);
  const info = await stat(file);
  if (!info.isFile()) return missing(res);
  const tag = 'W/"' + info.size + '-' + info.mtimeMs + '"';
  if (compressed) res.setHeader('vary', 'Accept-Encoding');
  if (gzip) res.setHeader('content-encoding', 'gzip');
  res.setHeader('cache-control', /^chunk-[A-Z0-9]+\.js$/.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('etag', tag);
  if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
  res.writeHead(200, {
    'content-length': info.size,
    'content-type': mediaTypes[extname(name)] || 'application/octet-stream',
  });
  if (req.method === 'HEAD') return res.end();
  await pipeline(createReadStream(file), res);
}

function openLevels(dbPath) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS levels (id TEXT PRIMARY KEY, data TEXT NOT NULL UNIQUE) STRICT;');
  const lookup = db.prepare('SELECT data FROM levels WHERE id = ?');
  const existing = db.prepare('SELECT id FROM levels WHERE data = ?');
  const insert = db.prepare('INSERT INTO levels (id, data) VALUES (?, ?)');
  function get(id) {
    if (typeof id !== 'string') return;
    if (id === '4') return training;
    if (id === '5') return orbit;
    if (/^[1-3]$/.test(id)) return levels[Number(id) - 1];
    if (!/^[0-9a-f]{10}$/.test(id)) return;
    const row = lookup.get(id);
    if (row) return JSON.parse(row.data);
  }
  function save({ name, theme, platforms }) {
    // Store only validated game data. Repeated editor previews reuse one link.
    const data = JSON.stringify({
      name, theme,
      platforms: platforms.map(({ x, y, z, w, d, type }) => ({ x, y, z, w, d, type })),
    });
    let id = existing.get(data)?.id;
    if (!id) {
      do { id = randomBytes(5).toString('hex'); } while (lookup.get(id));
      insert.run(id, data);
    }
    return id;
  }
  return { get, save, close: () => db.close() };
}

function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

const missing = res => json(res, 404, { error: 'Адрес не найден.' });

async function publish(req, res, store, verify) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json(res, 415, { error: 'Нужен формат JSON.' });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 32768) {
      req.resume();
      return json(res, 413, { error: 'Слишком большая карта.' });
    }
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { return json(res, 400, { error: 'Некорректный JSON.' }); }
  if (!verify(data?.initData)) return json(res, 401, { error: 'Откройте игру заново в Telegram.' });
  const error = validateLevel(data?.level);
  if (error) return json(res, 400, { error });
  json(res, 201, { id: store.save(data.level) });
}

function requestHandler(store, verify, botUsername, trustProxy) {
  const quota = new Map();
  let resetAt = 0;
  return async function handle(req, res) {
    const path = req.url.split('?')[0];
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', [
      "default-src 'self'", "script-src 'self' https://telegram.org 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://t.me https://*.t.me https://telegram.org https://*.telegram.org",
      "connect-src 'self' ws: wss:", "base-uri 'none'", "object-src 'none'",
    ].join('; '));
    if (req.method === 'POST' && path === '/api/levels') {
      // With one trusted reverse proxy, only its last entry identifies the peer it saw.
      const peer = trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
      const ip = peer && isIP(peer) ? peer : req.socket.remoteAddress;
      if (Date.now() >= resetAt) {
        quota.clear();
        resetAt = Date.now() + 60000;
      }
      const requests = (quota.get(ip) || 0) + 1;
      quota.set(ip, requests);
      if (requests > 60) return json(res, 429, { error: 'Слишком много публикаций. Подождите минуту.' });
      return publish(req, res, store, verify);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Метод не поддерживается.' });
    if (path === '/about' || path === '/kubo/about' || path === '/kubo/about/') {
      res.writeHead(302, {location:'/about/'});
      return res.end();
    }
    if (path === '/health') return json(res, 200, { ok: true });
    if (path === '/api/config') return json(res, 200, { botUsername });
    if (path.startsWith('/api/levels/')) {
      const level = store.get(path.slice('/api/levels/'.length));
      return level ? json(res, 200, { level }) : json(res, 404, { error: 'Карта не найдена.' });
    }
    const file = staticFile(path);
    return file ? serveFile(req, res, file) : missing(res);
  };
}

export async function startServer({
  host = process.env.HOST || '127.0.0.1',
  port = Number(process.env.PORT || 4174),
  dbPath = process.env.DB_PATH || join(root, 'data/kubo.sqlite'),
  botToken = process.env.BOT_TOKEN || '',
  botUsername = process.env.BOT_USERNAME || '',
  requireTelegram = process.env.REQUIRE_TELEGRAM === '1',
  trustProxy = process.env.TRUST_PROXY === '1',
} = {}) {
  const verify = telegramVerifier(botToken, requireTelegram);
  const store = openLevels(dbPath);
  const handle = requestHandler(store, verify, botUsername, trustProxy);
  const http = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    handle(req, res).catch(error => {
      if (res.destroyed || res.headersSent) return res.destroy();
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return missing(res);
      console.error('Ошибка запроса:', error.code ?? error.name);
      json(res, 500, { error: 'Внутренняя ошибка сервера.' });
    });
  });
  http.maxConnections = 512;
  try {
    http.listen(port, host);
    await once(http, 'listening');
  } catch (error) {
    store.close();
    throw error;
  }
  const url = 'http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + http.address().port;
  const closeRooms = attachRooms(http, store.get, verify);
  let closing;
  const close = () => closing ??= new Promise(resolve => {
    closeRooms();
    http.close(() => { store.close(); resolve(); });
  });
  return { url, close };
}

if (import.meta.main) {
  const { url, close } = await startServer();
  console.log('KUBO ' + url);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
