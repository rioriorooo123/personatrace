(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PersonaTrace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const norm = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/gu, ' ').trim();
  function parseRules(input, source = 'explicit') {
    if (typeof input !== 'string') throw new TypeError('Rules must be text');
    return input.split(/\r?\n/).filter(s => s.trim()).map((line, i) => {
      const match = /^\s*([+-])\s*(.*?)\s*$/.exec(line);
      if (!match || !match[2]) throw new Error(`Invalid rule on line ${i + 1}: begin with + (required) or - (forbidden).`);
      return { type: match[1] === '+' ? 'contains' : 'excludes', text: match[2], source };
    });
  }
  // Only structured profile criteria can be evaluated automatically; prose is retained for human review.
  function parseProfileCriteria(input) {
    if (typeof input !== 'string') throw new TypeError('Profile criteria must be text');
    return input.split(/\r?\n/).filter(s => s.trim()).map((line, i) => {
      const m = /^\s*(must|avoid)\s*:\s*(.*?)\s*$/i.exec(line);
      if (!m || !m[2]) throw new Error(`Profile criterion ${i + 1} must be 'must: phrase' or 'avoid: phrase'.`);
      return { type: m[1].toLowerCase() === 'must' ? 'contains' : 'excludes', text: m[2], source: 'profile' };
    });
  }
  function evaluate(response, rules) {
    if (typeof response !== 'string') throw new TypeError('Response must be text');
    if (!Array.isArray(rules)) throw new TypeError('Rules must be an array');
    const normalized = norm(response);
    return rules.map(rule => {
      if (!rule || !['contains', 'excludes'].includes(rule.type) || typeof rule.text !== 'string' || !rule.text.trim()) throw new Error('Invalid rule');
      const matched = normalized.includes(norm(rule.text));
      return { type: rule.type, text: rule.text, source: rule.source || 'explicit', pass: rule.type === 'contains' ? matched : !matched };
    });
  }
  function summarize(results) { return { passed: results.filter(x => x.pass).length, total: results.length }; }
  function compare(data) {
    if (!data || typeof data !== 'object') throw new TypeError('Missing comparison data');
    if (!String(data.baseline || '').trim() || !String(data.candidate || '').trim()) throw new Error('Enter both responses.');
    const rules = [...parseRules(data.rules || ''), ...parseProfileCriteria(data.profileCriteria || '')];
    const baseline = evaluate(data.baseline, rules), candidate = evaluate(data.candidate, rules);
    return { rules, baseline, candidate, baselineSummary: summarize(baseline), candidateSummary: summarize(candidate) };
  }
  function driftSeries(runs, caseId) {
    return runs.filter(x => x && x.caseId === caseId && x.results).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(x => {
      const s = x.results.candidateSummary || summarize(x.results.candidate || []);
      const t = Number(x.data?.candTone);
      return { at: x.createdAt, accuracy: s.total ? s.passed / s.total : null, tone: Number.isFinite(t) && t >= 1 && t <= 5 ? t : null };
    });
  }
  return { normalize: norm, parseRules, parseProfileCriteria, evaluate, summarize, compare, driftSeries };
});
