'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { createStore } = require('./store');

const DEFAULT_ORIGINS = ['https://rioriorooo123.github.io'];
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const RECORD_ID_RE = /^[a-zA-Z0-9._:#-]{1,180}$/;

function envInt(name, fallback) {
  const raw = process.env[name];
  if (raw == null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function loadConfig() {
  const extra = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return {
    host: process.env.HOST || '0.0.0.0',
    port: envInt('PORT', 8787),
    dataPath: process.env.DATA_PATH || require('node:path').join(__dirname, 'data', 'personatrace-sync.json'),
    corsOrigins: [...new Set([...DEFAULT_ORIGINS, ...extra])],
    maxRecordBytes: envInt('MAX_RECORD_BYTES', 256 * 1024),
    maxUserBytes: envInt('MAX_USER_BYTES', 20 * 1024 * 1024),
    maxRecords: envInt('MAX_RECORDS', 5000),
    maxBodyBytes: envInt('MAX_BODY_BYTES', 1024 * 1024),
    sessionDays: envInt('SESSION_DAYS', 30),
    lockoutAttempts: envInt('LOCKOUT_ATTEMPTS', 5),
    lockoutMs: envInt('LOCKOUT_MS', 15 * 60 * 1000),
    authWindowMs: envInt('AUTH_WINDOW_MS', 15 * 60 * 1000),
    authMaxPerIp: envInt('AUTH_MAX_PER_IP', 30),
    dummySaltSecret: process.env.DUMMY_SALT_SECRET || 'personatrace-dummy-salt-v1',
    kdfIterations: envInt('KDF_ITERATIONS', 600000)
  };
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function scryptHash(secret, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

async function hashVerifier(verifierBuf) {
  const salt = crypto.randomBytes(16);
  const hash = await scryptHash(verifierBuf, salt);
  return `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyVerifier(verifierBuf, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  const actual = await scryptHash(verifierBuf, salt);
  return timingSafeEqual(actual, expected);
}

function decodeB64(value, expectedLen) {
  if (typeof value !== 'string' || value.length > 200) return null;
  try {
    const buf = Buffer.from(value, 'base64');
    if (!buf.length) return null;
    if (expectedLen && buf.length !== expectedLen) return null;
    return buf;
  } catch {
    return null;
  }
}

function isLocalhostOrigin(origin) {
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]');
  } catch {
    return false;
  }
}

function originAllowed(origin, config) {
  if (!origin) return false;
  if (config.corsOrigins.includes(origin)) return true;
  return isLocalhostOrigin(origin);
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function json(res, status, body, extraHeaders) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(payload);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function createRateLimiter(windowMs, max) {
  const hits = new Map();
  return function allow(key) {
    const now = Date.now();
    const row = hits.get(key) || [];
    const recent = row.filter(t => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

function dummySalts(username, secret) {
  const authSalt = crypto.createHmac('sha256', secret).update('auth:' + username).digest().subarray(0, 16);
  const encSalt = crypto.createHmac('sha256', secret).update('enc:' + username).digest().subarray(0, 16);
  return { authSalt: authSalt.toString('base64'), encSalt: encSalt.toString('base64') };
}

function userBytes(records) {
  return Object.values(records).reduce((sum, rec) => sum + (rec.size || 0), 0);
}

function createServer(options = {}) {
  const config = { ...loadConfig(), ...options };
  const store = options.store || createStore(config.dataPath);
  const allowAuth = createRateLimiter(config.authWindowMs, config.authMaxPerIp);

  function corsHeaders(req) {
    const origin = req.headers.origin;
    const headers = {
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '600'
    };
    if (originAllowed(origin, config)) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
  }

  function send(req, res, status, body) {
    json(res, status, body, corsHeaders(req));
  }

  async function authenticate(req) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) return null;
    const tokenHash = sha256(match[1]);
    const session = store.getSession(tokenHash);
    if (!session) return null;
    if (Date.parse(session.expiresAt) <= Date.now()) {
      await store.mutate(data => { delete data.sessions[tokenHash]; });
      return null;
    }
    const user = store.getUser(session.userId);
    if (!user) return null;
    return { user, tokenHash, session };
  }

  function publicUser(user) {
    return { username: user.username, authSalt: user.authSalt, encSalt: user.encSalt };
  }

  async function issueSession(userId) {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + config.sessionDays * 24 * 60 * 60 * 1000).toISOString();
    await store.mutate(data => {
      data.sessions[sha256(token)] = { userId, expiresAt, createdAt: new Date().toISOString() };
    });
    return { token, expiresAt };
  }

  async function handle(req, res) {
    const headers = corsHeaders(req);
    if (req.method === 'OPTIONS') {
      res.writeHead(originAllowed(req.headers.origin, config) ? 204 : 403, headers);
      res.end();
      return;
    }

    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (req.method === 'GET' && (pathname === '/health' || pathname === '/v1/health')) {
        return send(req, res, 200, { ok: true, app: 'personatrace-sync' });
      }

      if (req.method === 'GET' && pathname === '/v1/config') {
        return send(req, res, 200, {
          app: 'personatrace',
          kdf: 'PBKDF2-SHA256',
          iterations: config.kdfIterations,
          maxRecordBytes: config.maxRecordBytes,
          maxUserBytes: config.maxUserBytes,
          maxRecords: config.maxRecords,
          sessionDays: config.sessionDays
        });
      }

      if (req.method === 'GET' && pathname === '/v1/account/params') {
        const username = String(url.searchParams.get('username') || '');
        if (!USERNAME_RE.test(username)) return send(req, res, 400, { error: 'Invalid username.' });
        const user = store.getUserByName(username);
        const salts = user ? { authSalt: user.authSalt, encSalt: user.encSalt } : dummySalts(username, config.dummySaltSecret);
        return send(req, res, 200, { kdf: 'PBKDF2-SHA256', iterations: config.kdfIterations, ...salts });
      }

      if (req.method === 'POST' && pathname === '/v1/signup') {
        if (!allowAuth('signup:' + clientIp(req))) return send(req, res, 429, { error: 'Too many attempts. Try again later.' });
        const body = await readBody(req, config.maxBodyBytes);
        if (body.passphrase || body.password || body.encKey || body.key) {
          return send(req, res, 400, { error: 'Passphrase and encryption keys must not be sent to the server.' });
        }
        const username = String(body.username || '');
        const authSalt = decodeB64(body.authSalt, 16);
        const encSalt = decodeB64(body.encSalt, 16);
        const verifier = decodeB64(body.authVerifier, 32);
        if (!USERNAME_RE.test(username)) return send(req, res, 400, { error: 'Username must be 3–32 letters, numbers, dots, underscores, or hyphens.' });
        if (!authSalt || !encSalt || !verifier) return send(req, res, 400, { error: 'Signup requires authSalt, encSalt, and authVerifier.' });
        if (timingSafeEqual(authSalt, encSalt)) return send(req, res, 400, { error: 'authSalt and encSalt must be distinct.' });
        if (store.getUserByName(username)) return send(req, res, 409, { error: 'That username is already taken.' });
        const userId = crypto.randomUUID();
        const authHash = await hashVerifier(verifier);
        await store.mutate(data => {
          if (Object.values(data.users).some(u => u.username === username)) {
            const err = new Error('That username is already taken.');
            err.status = 409;
            throw err;
          }
          data.users[userId] = {
            id: userId,
            username,
            authSalt: authSalt.toString('base64'),
            encSalt: encSalt.toString('base64'),
            authHash,
            createdAt: new Date().toISOString(),
            failedAttempts: 0,
            lockedUntil: null
          };
          data.records[userId] = {};
        });
        const session = await issueSession(userId);
        return send(req, res, 201, { ...session, ...publicUser(store.getUser(userId)) });
      }

      if (req.method === 'POST' && pathname === '/v1/signin') {
        if (!allowAuth('signin:' + clientIp(req))) return send(req, res, 429, { error: 'Too many attempts. Try again later.' });
        const body = await readBody(req, config.maxBodyBytes);
        if (body.passphrase || body.password || body.encKey || body.key) {
          return send(req, res, 400, { error: 'Passphrase and encryption keys must not be sent to the server.' });
        }
        const username = String(body.username || '');
        const verifier = decodeB64(body.authVerifier, 32);
        if (!USERNAME_RE.test(username) || !verifier) return send(req, res, 400, { error: 'Sign-in requires a username and authVerifier.' });
        const user = store.getUserByName(username);
        const fail = async (lockedUser) => {
          if (lockedUser) {
            await store.mutate(data => {
              const current = data.users[lockedUser.id];
              if (!current) return;
              current.failedAttempts = (current.failedAttempts || 0) + 1;
              if (current.failedAttempts >= config.lockoutAttempts) {
                current.lockedUntil = new Date(Date.now() + config.lockoutMs).toISOString();
              }
            });
          }
          return send(req, res, 401, { error: 'Invalid username or passphrase.' });
        };
        if (!user) return fail(null);
        if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
          return send(req, res, 429, { error: 'Account temporarily locked after too many failed sign-in attempts.' });
        }
        const ok = await verifyVerifier(verifier, user.authHash);
        if (!ok) return fail(user);
        await store.mutate(data => {
          const current = data.users[user.id];
          if (current) { current.failedAttempts = 0; current.lockedUntil = null; }
        });
        const session = await issueSession(user.id);
        return send(req, res, 200, { ...session, ...publicUser(user) });
      }

      if (req.method === 'POST' && pathname === '/v1/signout') {
        const auth = await authenticate(req);
        if (!auth) return send(req, res, 401, { error: 'Sign in required.' });
        await store.mutate(data => { delete data.sessions[auth.tokenHash]; });
        return send(req, res, 200, { ok: true });
      }

      if (req.method === 'DELETE' && pathname === '/v1/account') {
        const auth = await authenticate(req);
        if (!auth) return send(req, res, 401, { error: 'Sign in required.' });
        await store.mutate(data => {
          delete data.users[auth.user.id];
          delete data.records[auth.user.id];
          for (const [hash, session] of Object.entries(data.sessions)) {
            if (session.userId === auth.user.id) delete data.sessions[hash];
          }
        });
        return send(req, res, 200, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/v1/account/passphrase') {
        const auth = await authenticate(req);
        if (!auth) return send(req, res, 401, { error: 'Sign in required.' });
        const body = await readBody(req, Math.max(config.maxBodyBytes, config.maxUserBytes + 4096));
        if (body.passphrase || body.password || body.newPassphrase || body.encKey || body.key) {
          return send(req, res, 400, { error: 'Passphrase and encryption keys must not be sent to the server.' });
        }
        const currentVerifier = decodeB64(body.authVerifier, 32);
        const newAuthSalt = decodeB64(body.newAuthSalt, 16);
        const newEncSalt = decodeB64(body.newEncSalt, 16);
        const newVerifier = decodeB64(body.newAuthVerifier, 32);
        if (!currentVerifier || !newAuthSalt || !newEncSalt || !newVerifier) {
          return send(req, res, 400, { error: 'Passphrase change requires current and new auth material.' });
        }
        if (timingSafeEqual(newAuthSalt, newEncSalt)) return send(req, res, 400, { error: 'authSalt and encSalt must be distinct.' });
        const ok = await verifyVerifier(currentVerifier, auth.user.authHash);
        if (!ok) return send(req, res, 401, { error: 'Invalid username or passphrase.' });
        if (!Array.isArray(body.records)) return send(req, res, 400, { error: 'Re-encrypted records are required.' });
        const nextRecords = {};
        let total = 0;
        for (const item of body.records) {
          const id = String(item?.id || '');
          const ciphertext = typeof item?.ciphertext === 'string' ? item.ciphertext : '';
          if (!RECORD_ID_RE.test(id) || !ciphertext) return send(req, res, 400, { error: 'Each record needs an id and ciphertext.' });
          const size = Buffer.byteLength(ciphertext);
          if (size > config.maxRecordBytes) return send(req, res, 413, { error: 'A record exceeds the per-record size limit. Chunk large payloads.' });
          total += size;
          nextRecords[id] = { id, revision: 1, ciphertext, size, updatedAt: new Date().toISOString() };
        }
        if (Object.keys(nextRecords).length > config.maxRecords) return send(req, res, 413, { error: 'Record quota exceeded.' });
        if (total > config.maxUserBytes) return send(req, res, 413, { error: 'Storage quota exceeded.' });
        const authHash = await hashVerifier(newVerifier);
        await store.mutate(data => {
          const user = data.users[auth.user.id];
          if (!user) {
            const err = new Error('Account not found.');
            err.status = 404;
            throw err;
          }
          user.authSalt = newAuthSalt.toString('base64');
          user.encSalt = newEncSalt.toString('base64');
          user.authHash = authHash;
          user.failedAttempts = 0;
          user.lockedUntil = null;
          data.records[auth.user.id] = nextRecords;
        });
        return send(req, res, 200, { ok: true, ...publicUser(store.getUser(auth.user.id)) });
      }

      if (pathname === '/v1/records' || pathname.startsWith('/v1/records/')) {
        const auth = await authenticate(req);
        if (!auth) return send(req, res, 401, { error: 'Sign in required.' });
        const records = store.userRecords(auth.user.id);

        if (req.method === 'GET' && pathname === '/v1/records') {
          const list = Object.values(records).map(rec => ({
            id: rec.id, revision: rec.revision, size: rec.size, updatedAt: rec.updatedAt
          }));
          return send(req, res, 200, { records: list });
        }

        const id = decodeURIComponent(pathname.slice('/v1/records/'.length));
        if (!RECORD_ID_RE.test(id)) return send(req, res, 400, { error: 'Invalid record id.' });

        if (req.method === 'GET') {
          const rec = records[id];
          if (!rec) return send(req, res, 404, { error: 'Record not found.' });
          return send(req, res, 200, rec);
        }

        if (req.method === 'PUT') {
          const body = await readBody(req, config.maxBodyBytes);
          if (body.passphrase || body.plaintext || body.data || body.encKey) {
            return send(req, res, 400, { error: 'Only opaque ciphertext may be stored.' });
          }
          const ciphertext = typeof body.ciphertext === 'string' ? body.ciphertext : '';
          const expected = Number(body.revision);
          if (!ciphertext) return send(req, res, 400, { error: 'ciphertext is required.' });
          if (!Number.isInteger(expected) || expected < 0) return send(req, res, 400, { error: 'revision must be a non-negative integer.' });
          const size = Buffer.byteLength(ciphertext);
          if (size > config.maxRecordBytes) return send(req, res, 413, { error: 'Record exceeds the per-record size limit. Chunk large payloads.' });
          const existing = records[id];
          if (!existing && expected !== 0) return send(req, res, 409, { error: 'Revision conflict.', revision: 0 });
          if (existing && existing.revision !== expected) return send(req, res, 409, { error: 'Revision conflict.', revision: existing.revision });
          const nextCount = existing ? Object.keys(records).length : Object.keys(records).length + 1;
          const nextBytes = userBytes(records) - (existing?.size || 0) + size;
          if (nextCount > config.maxRecords) return send(req, res, 413, { error: 'Record quota exceeded.' });
          if (nextBytes > config.maxUserBytes) return send(req, res, 413, { error: 'Storage quota exceeded.' });
          const saved = {
            id,
            revision: existing ? existing.revision + 1 : 1,
            ciphertext,
            size,
            updatedAt: new Date().toISOString()
          };
          await store.mutate(data => {
            if (!data.records[auth.user.id]) data.records[auth.user.id] = {};
            data.records[auth.user.id][id] = saved;
          });
          return send(req, res, existing ? 200 : 201, { id: saved.id, revision: saved.revision, size: saved.size, updatedAt: saved.updatedAt });
        }

        if (req.method === 'DELETE') {
          const existing = records[id];
          if (!existing) return send(req, res, 404, { error: 'Record not found.' });
          let expected = null;
          if (req.headers['content-length'] && req.headers['content-length'] !== '0') {
            const body = await readBody(req, config.maxBodyBytes);
            if (body.revision != null) expected = Number(body.revision);
          }
          if (expected != null && existing.revision !== expected) {
            return send(req, res, 409, { error: 'Revision conflict.', revision: existing.revision });
          }
          await store.mutate(data => {
            if (data.records[auth.user.id]) delete data.records[auth.user.id][id];
          });
          return send(req, res, 200, { ok: true });
        }
      }

      return send(req, res, 404, { error: 'Not found.' });
    } catch (err) {
      const status = err.status || 500;
      return send(req, res, status, { error: status === 500 ? 'Server error.' : err.message });
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) json(res, 500, { error: 'Server error.' });
    });
  });

  return { server, store, config };
}

function start() {
  const { server, config } = createServer();
  server.listen(config.port, config.host, () => {
    console.log(`PersonaTrace sync server listening on http://${config.host}:${config.port}`);
    console.log(`Data file: ${config.dataPath}`);
  });
}

if (require.main === module) start();

module.exports = { createServer, loadConfig, sha256 };
