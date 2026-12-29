'use strict';
const assert = require('node:assert/strict');
const e = require('./engine'), imp = require('./importers'), sem = require('./semantic'), api = require('./api'), backup = require('./backup'), store = require('./storage'), sync = require('./sync');
const tests = [
() => assert.equal(e.evaluate('NOVA', e.parseRules('+ nova'))[0].pass, true),
() => assert.equal(e.evaluate('Atlas', e.parseRules('- Atlas'))[0].pass, false),
() => assert.equal(e.evaluate('Nova', e.parseRules('- Atlas'))[0].pass, true),
() => assert.equal(e.evaluate('a\n b', e.parseRules('+ a b'))[0].pass, true),
() => assert.throws(() => e.parseRules('invalid')),
() => assert.deepEqual(e.parseRules(''), []),
() => assert.throws(() => e.evaluate('x', [{ type: 'bad', text: 'x' }])),
() => assert.equal(e.evaluate('Atlas', e.parseRules('+ Nova'))[0].pass, false),
() => assert.deepEqual(e.parseProfileCriteria('must: Nova\navoid: Atlas').map(x => x.type), ['contains', 'excludes']),
() => assert.throws(() => e.parseProfileCriteria('Please be affectionate')),
() => assert.equal(e.compare({ baseline: 'Nova', candidate: 'Atlas', rules: '+ Nova' }).candidateSummary.passed, 0),
() => assert.equal(e.driftSeries([{ caseId: 'a', createdAt: '2026-01-01', results: { candidateSummary: { passed: 1, total: 2 } }, data: { candTone: '4' } }], 'a')[0].accuracy, 0.5),
() => assert.equal(imp.parseHistory(JSON.stringify([{ role: 'assistant', content: 'Hello' }]))[0].text, 'Hello'),
() => assert.equal(imp.parseHistory(JSON.stringify([{ title: 'Test', mapping: { n: { parent: null, message: { author: { role: 'assistant' }, content: { parts: ['Hi there'] } } } } }]))[0].conversation, 'Test'),
() => assert.equal(imp.parseHistory(JSON.stringify({ messages: [{ role: 'assistant', content: { parts: ['Hi'] } }] }))[0].text, 'Hi'),
() => assert.equal(imp.parseHistory('{"role":"assistant","content":"hello"}\n', 'sample.jsonl')[0].text, 'hello'),
() => assert.throws(() => imp.parseHistory('{}')),
() => assert.equal(sem.cosine([1, 0], [0, 1]), 0),
() => assert.equal(sem.cosine([1, 0], [1, 0]), 1),
() => assert.throws(() => api.validateEndpoint('http://example.com/v1/chat/completions')),
() => assert.match(api.validateEndpoint('http://localhost:11434/v1/chat/completions'), /^http:/),
() => assert.equal(api.extractText({ choices: [{ message: { content: 'Hi' } }] }), 'Hi'),
async () => assert.equal(await api.complete({ endpoint: 'https://api.example.com/v1/chat/completions', model: 'test', prompt: 'hello', fetcher: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'response' } }] }) }) }), 'response'),
async () => { const c = require('./crypto'); const x = await c.encrypt({ answer: 'Nova' }, 'A strong password 123!'); assert.deepEqual(await c.decrypt(x, 'A strong password 123!'), { answer: 'Nova' }); await assert.rejects(() => c.decrypt(x, 'wrongpassword')); },

// Scoring: whole-word matching and deduplicated rules
() => assert.equal(e.evaluate('Please avoid that', e.parseRules('- ai'))[0].pass, true),
() => assert.equal(e.evaluate('I said hello', e.parseRules('- ai'))[0].pass, true),
() => assert.equal(e.evaluate('I am an AI assistant', e.parseRules('- ai'))[0].pass, false),
() => assert.equal(e.evaluate('Novaish robot', e.parseProfileCriteria('must: Nova'))[0].pass, false),
() => assert.equal(e.evaluate('Nova!', e.parseRules('+ Nova'))[0].pass, true),
() => assert.equal(e.compare({ baseline: 'Nova', candidate: 'Nova', rules: '+ Nova', profileCriteria: 'must: Nova' }).candidateSummary.total, 1),
() => assert.equal(e.evaluate('I said hello', e.parseRules('- ai'), { wholeWord: false })[0].pass, false),

// Passphrase strength
() => { const c = require('./crypto'); assert.equal(c.passphraseStrength('short'), 'short'); assert.equal(c.passphraseStrength('aaaaaaaaaa'), 'weak'); assert.equal(c.passphraseStrength('A strong password 123!'), 'ok'); },

// Backup snapshot / parse / merge
() => { const snap = backup.snapshot([{ id: 'c1', data: { caseName: 'A' } }], [{ id: 'r1', data: { caseName: 'A' } }]); assert.equal(snap.format, 'personatrace-backup'); const parsed = backup.parseBackup(snap); assert.equal(parsed.cases[0].id, 'c1'); assert.equal(backup.mergeById([{ id: 'c1', data: { n: 1 } }], [{ id: 'c1', data: { n: 2 } }, { id: 'c2', data: { n: 3 } }]).length, 2); },
() => assert.throws(() => backup.parseBackup({ format: 'personatrace-report', version: 2 })),
async () => { const c = require('./crypto'); const snap = backup.snapshot([{ id: 'c1', updatedAt: '2026-01-01', data: { caseName: 'Keep' } }], [{ id: 'r1', createdAt: '2026-01-02', data: { caseName: 'Keep' }, results: {} }]); const box = await c.encrypt(snap, 'A strong password 123!'); const restored = backup.parseBackup(await c.decrypt(box, 'A strong password 123!')); assert.equal(restored.runs[0].id, 'r1'); },
async () => { const result = await store.requestPersistence(); assert.equal(typeof result.supported, 'boolean'); assert.equal(typeof result.persisted, 'boolean'); },

// Imports: active branch, malformed records, truncation metadata, portable JSONL, deep chains
() => {
  const conv = { title: 'Branch', current_node: 'keep', mapping: {
    root: { parent: null, message: null, children: ['user'] },
    user: { parent: 'root', message: { author: { role: 'user' }, content: { parts: ['Hi'] } }, children: ['old', 'keep'] },
    old: { parent: 'user', message: { author: { role: 'assistant' }, content: { parts: ['Old branch'] } } },
    keep: { parent: 'user', message: { author: { role: 'assistant' }, content: { parts: ['Active branch'] } } }
  } };
  const messages = imp.parseHistory(JSON.stringify(conv));
  assert.deepEqual(messages.map(m => m.text), ['Hi', 'Active branch']);
},
() => {
  const parsed = imp.parseHistoryDetailed(JSON.stringify([
    { role: 'assistant', content: 'Good', create_time: 1700000000 },
    { role: 'assistant', content: 'Bad time', create_time: 1e20 },
    { role: 'assistant', content: 'Also good' }
  ]));
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.skipped, 1);
  assert.match(parsed.warnings.join(' '), /Skipped 1/);
},
() => {
  const rows = Array.from({ length: 25002 }, (_, i) => ({ role: 'assistant', content: 'm' + i }));
  const parsed = imp.parseHistoryDetailed(JSON.stringify(rows));
  assert.equal(parsed.messages.length, 25000);
  assert.equal(parsed.truncated, 2);
  assert.match(parsed.warnings.join(' '), /skipped 2/);
},
() => {
  const parsed = imp.parseHistoryDetailed('{"role":"assistant","content":"ok"}\nnot-json\n{"role":"user","content":"hi"}\n', 'sample.jsonl');
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.malformedLines, 1);
},
() => {
  const jsonl = [
    JSON.stringify({ type: 'manifest', schema_version: 1, archive_id: 'arch1', counts: { conversations: 1, messages: 3 } }),
    JSON.stringify({ type: 'conversation', id: 'c1', provider: 'chatgpt', source_id: 's1', title: 'Vault chat', active_leaf: 'm3' }),
    JSON.stringify({ type: 'message', id: 'm1', conversation_id: 'c1', source_id: 'm1', parent_id: null, role: 'user', created_at: 1700000000, parts: [{ kind: 'text', text: 'Hello vault' }] }),
    JSON.stringify({ type: 'message', id: 'm2', conversation_id: 'c1', source_id: 'm2', parent_id: 'm1', role: 'assistant', created_at: 1700000001, parts: [{ kind: 'text', text: 'Unused branch' }] }),
    JSON.stringify({ type: 'message', id: 'm3', conversation_id: 'c1', source_id: 'm3', parent_id: 'm1', role: 'assistant', created_at: 1700000002, parts: [{ kind: 'text', text: 'Active vault reply' }] }),
    JSON.stringify({ type: 'memory', id: 'mem1', subject_key: 'x', scope: 'default', value: 'ignored', source_ids: ['m1'] })
  ].join('\n');
  const messages = imp.parseHistory(jsonl, 'memory.jsonl');
  assert.deepEqual(messages.map(m => m.text), ['Hello vault', 'Active vault reply']);
  assert.equal(messages[0].conversation, 'Vault chat');
},
() => {
  const mapping = { n0: { parent: null, message: { author: { role: 'user' }, content: { parts: ['start'] } } } };
  for (let i = 1; i <= 5000; i++) mapping['n' + i] = { parent: 'n' + (i - 1), message: { author: { role: i % 2 ? 'assistant' : 'user' }, content: { parts: ['t' + i] } } };
  const messages = imp.parseHistory(JSON.stringify({ title: 'Long', current_node: 'n5000', mapping }));
  assert.equal(messages.length, 5001);
  assert.equal(messages.at(-1).text, 't5000');
},

// API timeout and cancel
async () => {
  await assert.rejects(() => api.complete({
    endpoint: 'https://api.example.com/v1/chat/completions', model: 'test', prompt: 'hello', timeoutMs: 20,
    fetcher: (_url, opts) => new Promise((_, reject) => {
      opts.signal.addEventListener('abort', () => { const err = new Error('aborted'); err.name = 'AbortError'; reject(err); });
    })
  }), /timed out/);
},
async () => {
  const ac = new AbortController();
  const pending = api.complete({
    endpoint: 'https://api.example.com/v1/chat/completions', model: 'test', prompt: 'hello', timeoutMs: 5000, signal: ac.signal,
    fetcher: (_url, opts) => new Promise((_, reject) => {
      opts.signal.addEventListener('abort', () => { const err = new Error('aborted'); err.name = 'AbortError'; reject(err); });
    })
  });
  ac.abort();
  await assert.rejects(() => pending, /cancelled/);
},

// Criteria fingerprint changes when rules change
() => {
  const a = e.criteriaFingerprint({ rules: '+ Nova', profileCriteria: '' });
  const b = e.criteriaFingerprint({ rules: '+ Atlas', profileCriteria: '' });
  assert.notEqual(a, b);
  assert.equal(e.driftSeries([{ caseId: 'a', createdAt: '2026-01-01', results: { candidateSummary: { passed: 1, total: 1 } }, data: { rules: '+ Nova', candTone: '4' } }], 'a')[0].criteria, a);
},

// CSP present and previously exported encrypted envelope fields unchanged
() => {
  const fs = require('node:fs');
  const html = fs.readFileSync('./index.html', 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /passphraseConfirm/);
  assert.match(html, /backupExport/);
  assert.match(html, /plaintext/);
  assert.match(html, /syncServerUrl/);
  assert.match(html, /cannot be recovered/);
  assert.match(html, /sync\.js/);
  const license = fs.readFileSync('./LICENSE', 'utf8');
  assert.match(license, /MIT License/);
},

// Optional sync helpers: URL rules, merge-by-id, chunking, zero-knowledge envelopes
() => assert.throws(() => sync.normalizeServerUrl('')),
() => assert.equal(sync.normalizeServerUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787'),
() => assert.throws(() => sync.normalizeServerUrl('http://example.com')),
() => assert.equal(sync.mergeByIdPreferNewer(
  [{ id: 'c1', updatedAt: '2026-01-02', data: { n: 2 } }],
  [{ id: 'c1', updatedAt: '2026-01-01', data: { n: 1 } }, { id: 'c2', updatedAt: '2026-01-03', data: { n: 3 } }],
  backup.mergeById
).map(x => x.id).sort().join(','), 'c1,c2'),
() => {
  const merged = sync.mergeKeepingConflicts(
    [{ id: 'c1', updatedAt: '2026-01-02', data: { caseName: 'Local', n: 2 } }],
    [{ id: 'c1', updatedAt: '2026-01-03', data: { caseName: 'Remote', n: 3 } }],
    'cases'
  );
  assert.equal(merged.records.some(item => item.id === 'c1' && item.data.caseName === 'Remote'), true);
  assert.equal(merged.copies.length, 1);
  assert.match(merged.copies[0].data.caseName, /conflicted copy/);
  assert.equal(merged.copies[0].data.n, 2);
},
() => assert.equal(sync.friendlyNetworkError(Object.assign(new TypeError('Failed to fetch'), { name: 'TypeError' })).message, "Can't reach the sync server, check the address or your connection"),
() => assert.equal(sync.friendlyNetworkError(new Error('Load failed')).message, "Can't reach the sync server, check the address or your connection"),
async () => {
  await assert.rejects(() => sync.checkServerHealth('http://127.0.0.1:8787', async () => { throw new TypeError('Failed to fetch'); }), /Can't reach the sync server/);
  const url = await sync.checkServerHealth('http://127.0.0.1:8787', async () => ({ ok: true, json: async () => ({ ok: true, app: 'personatrace-sync' }) }));
  assert.equal(url, 'http://127.0.0.1:8787');
},
() => assert.equal(sync.splitPlaintext('abcdef', 2).join(''), 'abcdef'),
async () => {
  const saltA = Buffer.alloc(16, 1).toString('base64');
  const saltB = Buffer.alloc(16, 2).toString('base64');
  const keys = await sync.deriveAccountKeys('A strong password 123!', saltA, saltB, 100000);
  const envelope = await sync.encryptPayload(keys.encKey, 'case:one', { id: 'one', data: { caseName: 'Secret Nova' } });
  assert.equal(envelope.includes('Secret Nova'), false);
  assert.equal(envelope.includes('A strong password 123!'), false);
  const opened = await sync.decryptPayload(keys.encKey, 'case:one', envelope);
  assert.equal(opened.data.caseName, 'Secret Nova');
  await assert.rejects(() => sync.decryptPayload(keys.encKey, 'case:other', envelope));
  const chunks = await sync.encodeRecord(keys.encKey, 'case:big', { id: 'big', text: 'Z'.repeat(4000) }, 800);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(item => item.ciphertext.length <= 800));
},

// Rule error line numbers count blank lines
() => {
  assert.throws(() => e.parseRules('+ Nova\n\nbad rule'), /line 3/);
  assert.throws(() => e.parseProfileCriteria('must: Nova\n\nPlease be warm'), /line 3/);
},

// Encrypted export v2 still opens v1 files
async () => {
  const c = require('./crypto');
  const v2 = await c.encrypt({ answer: 'Nova' }, 'A strong password 123!');
  assert.equal(v2.version, 2);
  assert.equal(v2.iterations, 600000);
  assert.deepEqual(await c.decrypt(v2, 'A strong password 123!'), { answer: 'Nova' });
  const tampered = { ...v2, iterations: 600001 };
  await assert.rejects(() => c.decrypt(tampered, 'A strong password 123!'));
  const salt = Buffer.alloc(16, 7), iv = Buffer.alloc(12, 9);
  const key = await require('node:crypto').webcrypto.subtle.importKey('raw', new TextEncoder().encode('A strong password 123!'), 'PBKDF2', false, ['deriveKey']);
  const aes = await require('node:crypto').webcrypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ciphertext = await require('node:crypto').webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify({ legacy: true })));
  const v1 = { format: 'personatrace-encrypted', version: 1, kdf: 'PBKDF2-SHA256', iterations: 250000, salt: salt.toString('base64'), iv: iv.toString('base64'), ciphertext: Buffer.from(ciphertext).toString('base64') };
  assert.deepEqual(await c.decrypt(v1, 'A strong password 123!'), { legacy: true });
},

// Export size guard uses the same limits as import
() => {
  assert.equal(backup.REPORT_IMPORT_LIMIT, 5 * 1024 * 1024);
  assert.equal(backup.BACKUP_IMPORT_LIMIT, 20 * 1024 * 1024);
  backup.assertFitsImport({ ok: true }, backup.REPORT_IMPORT_LIMIT, 'report');
  assert.throws(() => backup.assertFitsImport('x'.repeat(100), 10, 'report'), /import limit/);
},

// Semantic pins and coverage text
() => {
  assert.equal(sem.TRANSFORMERS_VERSION, '3.8.1');
  assert.equal(sem.MODEL_REVISION, '751bff37182d3f1213fa05d7196b954e230abad9');
  assert.match(sem.TRANSFORMERS_SRI, /^sha384-/);
  assert.match(sem.describeCoverage({ tokens: 12, chunks: 1, truncatedTokens: 0, maxTokens: 512 }), /12 tokens/);
  assert.match(sem.describeCoverage({ tokens: 800, chunks: 2, truncatedTokens: 0, maxTokens: 512 }), /2 chunks/);
  const workerSrc = require('node:fs').readFileSync('./semantic-worker.js', 'utf8');
  assert.match(workerSrc, /751bff37182d3f1213fa05d7196b954e230abad9/);
  assert.match(workerSrc, /sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe\/eHW3dwhQ3Y6t6wQjfRrkT/);
},

// API destination, omitted credentials, redirect rejection, empty/truncated answers
() => assert.equal(api.destinationHost('https://api.example.com/v1/chat/completions'), 'api.example.com'),
() => assert.equal(api.inspectAnswer({ choices: [{ message: { content: '' }, finish_reason: 'stop' }] }).empty, true),
() => assert.equal(api.inspectAnswer({ choices: [{ message: { content: 'Hi' }, finish_reason: 'length' }] }).truncated, true),
async () => {
  let seen;
  const text = await api.complete({
    endpoint: 'https://api.example.com/v1/chat/completions', model: 'test', prompt: 'hello',
    fetcher: async (_url, opts) => { seen = opts; return { ok: true, redirected: false, json: async () => ({ choices: [{ message: { content: 'response' } }] }) }; }
  });
  assert.equal(text, 'response');
  assert.equal(seen.credentials, 'omit');
  assert.equal(seen.redirect, 'error');
},
async () => {
  await assert.rejects(() => api.complete({
    endpoint: 'https://api.example.com/v1/chat/completions', model: 'test', prompt: 'hello',
    fetcher: async () => ({ ok: true, redirected: true, json: async () => ({}) })
  }), /redirect/i);
},

// Claude, Gemini, ChatGPT alternate branches and tool calls
() => {
  const claude = [{ name: 'Claude chat', chat_messages: [
    { uuid: '1', sender: 'human', text: 'Hello Claude', created_at: '2026-01-01T00:00:00Z' },
    { uuid: '2', sender: 'assistant', text: 'Hello human', created_at: '2026-01-01T00:00:01Z' }
  ] }];
  const messages = imp.parseHistory(JSON.stringify(claude));
  assert.deepEqual(messages.map(m => m.text), ['Hello Claude', 'Hello human']);
  assert.equal(messages[1].role, 'assistant');
},
() => {
  const gemini = { conversations: [{ title: 'Gemini chat', messages: [
    { role: 'user', parts: [{ text: 'Hi Gemini' }] },
    { role: 'model', parts: [{ text: 'Hi there' }] }
  ] }] };
  const messages = imp.parseHistory(JSON.stringify(gemini));
  assert.deepEqual(messages.map(m => [m.role, m.text]), [['user', 'Hi Gemini'], ['assistant', 'Hi there']]);
},
() => {
  const conv = { title: 'Tools', current_node: 'keep', mapping: {
    root: { parent: null, message: null, children: ['user'] },
    user: { parent: 'root', message: { author: { role: 'user' }, content: { parts: ['Hi'] } }, children: ['tool', 'old'] },
    tool: { parent: 'user', message: { author: { role: 'tool' }, recipient: 'all', content: { content_type: 'execution_output', parts: ['tool output'] } }, children: ['keep'] },
    keep: { parent: 'tool', message: { author: { role: 'assistant' }, content: { parts: ['Active branch'] } } },
    old: { parent: 'user', message: { author: { role: 'assistant' }, content: { parts: ['Old branch'] } } }
  } };
  const active = imp.parseHistory(JSON.stringify(conv));
  assert.deepEqual(active.map(m => m.text), ['Hi', 'tool output', 'Active branch']);
  const detailed = imp.parseHistoryDetailed(JSON.stringify(conv), 'history.json', { includeAlternates: true });
  assert.ok(detailed.messages.some(m => m.branch === 'alternate' && m.text === 'Old branch'));
  assert.ok(detailed.messages.some(m => m.kind === 'tool' && /tool output/.test(m.text)));
},

// Storage quota helper and offline/PWA files
() => {
  const quota = store.storageError(Object.assign(new Error('full'), { name: 'QuotaExceededError' }));
  assert.equal(quota.name, 'QuotaExceededError');
  assert.match(quota.message, /out of storage space/);
  const fs = require('node:fs');
  const html = fs.readFileSync('./index.html', 'utf8');
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /favicon\.svg/);
  assert.match(html, /styles\.css\?v=0\.4\.0/);
  assert.match(html, /app\.js\?v=0\.4\.0/);
  const sw = fs.readFileSync('./sw.js', 'utf8');
  assert.match(sw, /personatrace-static-v0\.4\.0/);
  assert.match(sw, /semantic-worker\.js\?v=/);
  assert.match(sw, /ASSET_VERSION = '0\.4\.0'/);
  const manifest = JSON.parse(fs.readFileSync('./manifest.webmanifest', 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.display, 'standalone');
}
];
(async () => { for (const [i, t] of tests.entries()) try { await t() } catch (err) { console.error('FAIL', i + 1, err); process.exitCode = 1; return; } console.log(`${tests.length}/${tests.length} engine/import/crypto/API tests passed`); })();
