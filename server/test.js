'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('./index');

function b64(buf) { return Buffer.from(buf).toString('base64'); }
function randomSalt() { return crypto.randomBytes(16); }
function randomVerifier() { return crypto.randomBytes(32); }

async function withServer(overrides, fn) {
  const dataPath = path.join(os.tmpdir(), `personatrace-sync-${crypto.randomUUID()}.json`);
  const { server, store, config } = createServer({
    dataPath,
    port: 0,
    host: '127.0.0.1',
    lockoutAttempts: 5,
    lockoutMs: 60_000,
    authMaxPerIp: 1000,
    maxRecordBytes: 1024,
    maxUserBytes: 8 * 1024,
    maxRecords: 20,
    ...overrides
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn({ base, store, config, dataPath });
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dataPath, { force: true });
    fs.rmSync(dataPath + '.' + process.pid + '.tmp', { force: true });
  }
}

async function req(base, method, pathname, { body, token, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (origin) headers.Origin = origin;
  const response = await fetch(base + pathname, {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: response.status, json, headers: response.headers };
}

async function signup(base, username, extras = {}) {
  const authSalt = extras.authSalt || randomSalt();
  const encSalt = extras.encSalt || randomSalt();
  const verifier = extras.verifier || randomVerifier();
  const result = await req(base, 'POST', '/v1/signup', {
    body: {
      username,
      authSalt: b64(authSalt),
      encSalt: b64(encSalt),
      authVerifier: b64(verifier),
      ...extras.body
    }
  });
  return { ...result, authSalt, encSalt, verifier };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('health and config', async () => {
  await withServer({}, async ({ base }) => {
    const health = await req(base, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.app, 'personatrace-sync');
    const config = await req(base, 'GET', '/v1/config');
    assert.equal(config.json.app, 'personatrace');
    assert.equal(config.json.iterations, 600000);
  });
});

test('CORS allows Pages and localhost, rejects others', async () => {
  await withServer({}, async ({ base }) => {
    const ok = await req(base, 'GET', '/health', { origin: 'https://rioriorooo123.github.io' });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://rioriorooo123.github.io');
    const local = await req(base, 'GET', '/health', { origin: 'http://127.0.0.1:8000' });
    assert.equal(local.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8000');
    const denied = await req(base, 'OPTIONS', '/v1/signin', { origin: 'https://evil.example' });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
  });
});

test('sign up, sign in, sign out', async () => {
  await withServer({}, async ({ base }) => {
    const created = await signup(base, 'alice');
    assert.equal(created.status, 201);
    assert.ok(created.json.token);
    const bad = await req(base, 'POST', '/v1/signin', {
      body: { username: 'alice', authVerifier: b64(randomVerifier()) }
    });
    assert.equal(bad.status, 401);
    const good = await req(base, 'POST', '/v1/signin', {
      body: { username: 'alice', authVerifier: b64(created.verifier) }
    });
    assert.equal(good.status, 200);
    const listed = await req(base, 'GET', '/v1/records', { token: good.json.token });
    assert.equal(listed.status, 200);
    const out = await req(base, 'POST', '/v1/signout', { token: good.json.token });
    assert.equal(out.status, 200);
    const after = await req(base, 'GET', '/v1/records', { token: good.json.token });
    assert.equal(after.status, 401);
  });
});

test('rejects passphrase or keys in auth payloads', async () => {
  await withServer({}, async ({ base }) => {
    const created = await signup(base, 'bob', { body: { passphrase: 'should-never-arrive' } });
    assert.equal(created.status, 400);
    const again = await signup(base, 'bob');
    const signin = await req(base, 'POST', '/v1/signin', {
      body: { username: 'bob', authVerifier: b64(again.verifier), password: 'nope' }
    });
    assert.equal(signin.status, 400);
  });
});

test('brute-force lockout', async () => {
  await withServer({ lockoutAttempts: 5 }, async ({ base }) => {
    const created = await signup(base, 'carol');
    for (let i = 0; i < 5; i++) {
      const fail = await req(base, 'POST', '/v1/signin', {
        body: { username: 'carol', authVerifier: b64(randomVerifier()) }
      });
      assert.equal(fail.status, 401);
    }
    const locked = await req(base, 'POST', '/v1/signin', {
      body: { username: 'carol', authVerifier: b64(created.verifier) }
    });
    assert.equal(locked.status, 429);
    assert.match(locked.json.error, /locked/i);
  });
});

test('auth rate limiting', async () => {
  await withServer({ authMaxPerIp: 3, lockoutAttempts: 50 }, async ({ base }) => {
    await signup(base, 'dave');
    let last;
    for (let i = 0; i < 4; i++) {
      last = await req(base, 'POST', '/v1/signin', {
        body: { username: 'dave', authVerifier: b64(randomVerifier()) }
      });
    }
    assert.equal(last.status, 429);
  });
});

test('user isolation', async () => {
  await withServer({}, async ({ base }) => {
    const alice = await signup(base, 'erin');
    const bob = await signup(base, 'frank');
    const put = await req(base, 'PUT', '/v1/records/case:one', {
      token: alice.json.token,
      body: { revision: 0, ciphertext: 'YWxpY2UtY2lwaGVydGV4dA==' }
    });
    assert.equal(put.status, 201);
    const stolen = await req(base, 'GET', '/v1/records/case:one', { token: bob.json.token });
    assert.equal(stolen.status, 404);
    const list = await req(base, 'GET', '/v1/records', { token: bob.json.token });
    assert.deepEqual(list.json.records, []);
    const overwrite = await req(base, 'PUT', '/v1/records/case:one', {
      token: bob.json.token,
      body: { revision: 0, ciphertext: 'Ym9iLWNpcGhlcnRleHQ=' }
    });
    assert.equal(overwrite.status, 201);
    const aliceGet = await req(base, 'GET', '/v1/records/case:one', { token: alice.json.token });
    assert.equal(aliceGet.json.ciphertext, 'YWxpY2UtY2lwaGVydGV4dA==');
  });
});

test('revision conflicts return 409', async () => {
  await withServer({}, async ({ base }) => {
    const user = await signup(base, 'gina');
    const first = await req(base, 'PUT', '/v1/records/run:1', {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'djE=' }
    });
    assert.equal(first.json.revision, 1);
    const stale = await req(base, 'PUT', '/v1/records/run:1', {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'djI=' }
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.json.revision, 1);
    const next = await req(base, 'PUT', '/v1/records/run:1', {
      token: user.json.token,
      body: { revision: 1, ciphertext: 'djI=' }
    });
    assert.equal(next.status, 200);
    assert.equal(next.json.revision, 2);
  });
});

test('chunk-sized records and oversized rejection', async () => {
  await withServer({ maxRecordBytes: 64 }, async ({ base }) => {
    const user = await signup(base, 'hank');
    const tooBig = await req(base, 'PUT', '/v1/records/case:big', {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'x'.repeat(80) }
    });
    assert.equal(tooBig.status, 413);
    const chunkA = await req(base, 'PUT', '/v1/records/' + encodeURIComponent('case:big#0'), {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'Y2h1bmstMA==' }
    });
    const chunkB = await req(base, 'PUT', '/v1/records/' + encodeURIComponent('case:big#1'), {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'Y2h1bmstMQ==' }
    });
    assert.equal(chunkA.status, 201);
    assert.equal(chunkB.status, 201);
    const list = await req(base, 'GET', '/v1/records', { token: user.json.token });
    assert.equal(list.json.records.length, 2);
  });
});

test('stored data never contains plaintext or the passphrase', async () => {
  await withServer({}, async ({ base, store, dataPath }) => {
    const passphrase = 'correct horse battery staple';
    const plaintext = 'Nova renamed robot memory note';
    const created = await signup(base, 'ivy');
    await req(base, 'PUT', '/v1/records/case:secret', {
      token: created.json.token,
      body: { revision: 0, ciphertext: Buffer.from('opaque-aes-gcm-bytes').toString('base64') }
    });
    const raw = store.readRaw() || fs.readFileSync(dataPath, 'utf8');
    assert.equal(raw.includes(passphrase), false);
    assert.equal(raw.includes(plaintext), false);
    assert.equal(raw.includes(created.json.token), false);
    assert.match(raw, /scrypt\$/);
    const parsed = JSON.parse(raw);
    const user = Object.values(parsed.users)[0];
    assert.equal(user.authHash.includes(passphrase), false);
    assert.ok(!JSON.stringify(parsed).includes(created.verifier.toString('utf8')));
  });
});

test('delete account removes all data', async () => {
  await withServer({}, async ({ base, store }) => {
    const user = await signup(base, 'jade');
    await req(base, 'PUT', '/v1/records/case:one', {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'YQ==' }
    });
    const del = await req(base, 'DELETE', '/v1/account', { token: user.json.token });
    assert.equal(del.status, 200);
    assert.equal(store.getUserByName('jade'), null);
    const again = await req(base, 'GET', '/v1/records', { token: user.json.token });
    assert.equal(again.status, 401);
    const raw = store.readRaw();
    assert.equal(raw.includes('jade'), false);
    assert.equal(raw.includes('case:one'), false);
  });
});

test('change passphrase replaces verifier and records', async () => {
  await withServer({}, async ({ base }) => {
    const user = await signup(base, 'kyle');
    await req(base, 'PUT', '/v1/records/case:one', {
      token: user.json.token,
      body: { revision: 0, ciphertext: 'b2xk' }
    });
    const newVerifier = randomVerifier();
    const changed = await req(base, 'POST', '/v1/account/passphrase', {
      token: user.json.token,
      body: {
        authVerifier: b64(user.verifier),
        newAuthSalt: b64(randomSalt()),
        newEncSalt: b64(randomSalt()),
        newAuthVerifier: b64(newVerifier),
        records: [{ id: 'case:one', ciphertext: 'bmV3' }]
      }
    });
    assert.equal(changed.status, 200);
    const oldSignin = await req(base, 'POST', '/v1/signin', {
      body: { username: 'kyle', authVerifier: b64(user.verifier) }
    });
    assert.equal(oldSignin.status, 401);
    const newSignin = await req(base, 'POST', '/v1/signin', {
      body: { username: 'kyle', authVerifier: b64(newVerifier) }
    });
    assert.equal(newSignin.status, 200);
    const rec = await req(base, 'GET', '/v1/records/case:one', { token: newSignin.json.token });
    assert.equal(rec.json.ciphertext, 'bmV3');
  });
});

test('unknown username params do not reveal account existence', async () => {
  await withServer({}, async ({ base }) => {
    await signup(base, 'lana');
    const known = await req(base, 'GET', '/v1/account/params?username=lana');
    const unknown = await req(base, 'GET', '/v1/account/params?username=nobody');
    assert.equal(known.status, 200);
    assert.equal(unknown.status, 200);
    assert.ok(unknown.json.authSalt);
    assert.notEqual(unknown.json.authSalt, known.json.authSalt);
  });
});

(async () => {
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log('ok', t.name);
    } catch (err) {
      failed++;
      console.error('FAIL', t.name, err);
    }
  }
  if (failed) {
    console.error(`${failed} server tests failed`);
    process.exit(1);
  }
  console.log(`${tests.length}/${tests.length} server tests passed`);
})();
