/* Optional embedding worker. Loads a pinned Transformers.js build after an integrity check. */
'use strict';

const TRANSFORMERS_VERSION = '3.8.1';
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const TRANSFORMERS_SRI = 'sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT';
const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
const MODEL_REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
const MAX_TOKENS = 512;
const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';

let extractorPromise = null;
let tokenizer = null;

function bytesToB64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const x of bytes) binary += String.fromCharCode(x);
  return btoa(binary);
}

async function verifyAndImport() {
  const response = await fetch(TRANSFORMERS_URL, { credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Unable to download the embedding library.');
  const buffer = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-384', buffer);
  const actual = 'sha384-' + bytesToB64(digest);
  if (actual !== TRANSFORMERS_SRI) throw new Error('Embedding library failed the integrity check.');
  const blobUrl = URL.createObjectURL(new Blob([buffer], { type: 'text/javascript' }));
  try {
    return await import(blobUrl);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

async function load() {
  if (!extractorPromise) {
    extractorPromise = verifyAndImport().then(async mod => {
      if (mod.env?.backends?.onnx?.wasm) {
        mod.env.backends.onnx.wasm.wasmPaths = WASM_PATH;
        mod.env.backends.onnx.wasm.proxy = false;
      }
      mod.env.allowLocalModels = false;
      const extractor = await mod.pipeline('feature-extraction', MODEL_ID, {
        revision: MODEL_REVISION,
        device: 'wasm',
        dtype: 'q8'
      });
      tokenizer = extractor.tokenizer;
      return extractor;
    }).catch(err => {
      extractorPromise = null;
      tokenizer = null;
      throw err;
    });
  }
  return extractorPromise;
}

function tokenIds(text) {
  if (!tokenizer) throw new Error('Tokenizer is not ready.');
  const encoded = tokenizer(String(text), { add_special_tokens: true, truncation: false });
  const ids = encoded.input_ids;
  if (ids?.tolist) {
    const rows = ids.tolist();
    return Array.isArray(rows[0]) ? rows[0] : rows;
  }
  if (Array.isArray(ids)) return Array.isArray(ids[0]) ? ids[0] : ids;
  throw new Error('Tokenizer returned unexpected token ids.');
}

function chunkTokenIds(ids, maxTokens) {
  const special = 2;
  const bodyBudget = Math.max(8, maxTokens - special);
  if (ids.length <= maxTokens) return { chunks: [ids], truncatedTokens: 0, totalTokens: ids.length };
  const body = ids.slice(1, -1);
  const chunks = [];
  for (let i = 0; i < body.length; i += bodyBudget) {
    const slice = body.slice(i, i + bodyBudget);
    chunks.push([ids[0], ...slice, ids[ids.length - 1]]);
  }
  return { chunks, truncatedTokens: 0, totalTokens: ids.length };
}

function meanPool(vectors) {
  const dim = vectors[0].length;
  const out = new Array(dim).fill(0);
  for (const vec of vectors) {
    for (let i = 0; i < dim; i++) out[i] += vec[i];
  }
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    out[i] /= vectors.length;
    norm += out[i] * out[i];
  }
  norm = Math.sqrt(norm) || 1;
  return out.map(x => x / norm);
}

async function embedText(extractor, text) {
  const ids = tokenIds(text);
  const plan = chunkTokenIds(ids, MAX_TOKENS);
  const vectors = [];
  for (const chunk of plan.chunks) {
    const decoded = tokenizer.decode(chunk, { skip_special_tokens: true });
    const output = await extractor(decoded, { pooling: 'mean', normalize: true });
    const rows = output.tolist();
    vectors.push(rows[0]);
  }
  return {
    embedding: vectors.length === 1 ? vectors[0] : meanPool(vectors),
    tokens: plan.totalTokens,
    chunks: plan.chunks.length,
    truncatedTokens: plan.truncatedTokens,
    maxTokens: MAX_TOKENS
  };
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) throw new Error('Invalid embeddings');
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

self.onmessage = async event => {
  const { id, type, baseline, candidate } = event.data || {};
  try {
    if (type === 'clear') {
      extractorPromise = null;
      tokenizer = null;
      self.postMessage({ id, ok: true });
      return;
    }
    const extractor = await load();
    if (type !== 'similarity') throw new Error('Unknown worker request.');
    const left = await embedText(extractor, baseline);
    const right = await embedText(extractor, candidate);
    self.postMessage({
      id,
      ok: true,
      score: cosine(left.embedding, right.embedding),
      baseline: { tokens: left.tokens, chunks: left.chunks, truncatedTokens: left.truncatedTokens, maxTokens: left.maxTokens },
      candidate: { tokens: right.tokens, chunks: right.chunks, truncatedTokens: right.truncatedTokens, maxTokens: right.maxTokens },
      model: MODEL_ID,
      revision: MODEL_REVISION,
      library: TRANSFORMERS_VERSION
    });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
