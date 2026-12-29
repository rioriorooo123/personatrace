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
}
];
(async () => { for (const [i, t] of tests.entries()) try { await t() } catch (err) { console.error('FAIL', i + 1, err); process.exitCode = 1; return; } console.log(`${tests.length}/${tests.length} engine/import/crypto/API tests passed`); })();
