(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PersonaTrace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const norm = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/gu, ' ').trim();
  function parseRules(input, source = 'explicit') {
    if (typeof input !== 'string') throw new TypeError('Rules must be text');
    const rules = [];
    input.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const match = /^\s*([+-])\s*(.*?)\s*$/.exec(line);
      if (!match || !match[2]) throw new Error(`Invalid rule on line ${i + 1}: begin with + (required) or - (forbidden).`);
      rules.push({ type: match[1] === '+' ? 'contains' : 'excludes', text: match[2], source });
    });
    return rules;
  }
  // Only structured profile criteria can be evaluated automatically; prose is retained for human review.
  function parseProfileCriteria(input) {
    if (typeof input !== 'string') throw new TypeError('Profile criteria must be text');
    const criteria = [];
    input.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const m = /^\s*(must|avoid)\s*:\s*(.*?)\s*$/i.exec(line);
      if (!m || !m[2]) throw new Error(`Profile criterion on line ${i + 1} must be 'must: phrase' or 'avoid: phrase'.`);
      criteria.push({ type: m[1].toLowerCase() === 'must' ? 'contains' : 'excludes', text: m[2], source: 'profile' });
    });
    return criteria;
  }
  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  // Whole-word / whole-phrase match: letters, numbers and underscore continue a token.
  function phraseMatched(haystack, needle, wholeWord = true) {
    const text = norm(haystack), phrase = norm(needle);
    if (!phrase) return false;
    if (!wholeWord) return text.includes(phrase);
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escapeRegExp(phrase)}(?:$|[^\\p{L}\\p{N}_])`, 'u');
    return re.test(text);
  }
  function dedupeRules(rules) {
    if (!Array.isArray(rules)) throw new TypeError('Rules must be an array');
    const seen = new Set(), out = [];
    for (const rule of rules) {
      if (!rule || !['contains', 'excludes'].includes(rule.type) || typeof rule.text !== 'string' || !rule.text.trim()) throw new Error('Invalid rule');
      const key = `${rule.type}\0${norm(rule.text)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(rule);
    }
    return out;
  }
  function evaluate(response, rules, options = {}) {
    if (typeof response !== 'string') throw new TypeError('Response must be text');
    if (!Array.isArray(rules)) throw new TypeError('Rules must be an array');
    const wholeWord = options.wholeWord !== false;
    return rules.map(rule => {
      if (!rule || !['contains', 'excludes'].includes(rule.type) || typeof rule.text !== 'string' || !rule.text.trim()) throw new Error('Invalid rule');
      const matched = phraseMatched(response, rule.text, wholeWord);
      return { type: rule.type, text: rule.text, source: rule.source || 'explicit', pass: rule.type === 'contains' ? matched : !matched };
    });
  }
  function summarize(results) { return { passed: results.filter(x => x.pass).length, total: results.length }; }
  function collectRules(data) {
    return dedupeRules([...parseRules(data.rules || ''), ...parseProfileCriteria(data.profileCriteria || '')]);
  }
  function criteriaFingerprint(data) {
    try {
      return collectRules(data || {}).map(rule => `${rule.type}:${norm(rule.text)}`).sort().join('|');
    } catch {
      return `${String(data?.rules || '')}\n${String(data?.profileCriteria || '')}`;
    }
  }
  function compare(data) {
    if (!data || typeof data !== 'object') throw new TypeError('Missing comparison data');
    if (!String(data.baseline || '').trim() || !String(data.candidate || '').trim()) throw new Error('Enter both responses.');
    const rules = collectRules(data);
    const baseline = evaluate(data.baseline, rules), candidate = evaluate(data.candidate, rules);
    return { rules, baseline, candidate, baselineSummary: summarize(baseline), candidateSummary: summarize(candidate) };
  }
  function driftSeries(runs, caseId) {
    return runs.filter(x => x && x.caseId === caseId && x.results).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(x => {
      const s = x.results.candidateSummary || summarize(x.results.candidate || []);
      const t = Number(x.data?.candTone);
      return { at: x.createdAt, accuracy: s.total ? s.passed / s.total : null, tone: Number.isFinite(t) && t >= 1 && t <= 5 ? t : null, criteria: criteriaFingerprint(x.data) };
    });
  }
  return { normalize: norm, parseRules, parseProfileCriteria, evaluate, summarize, compare, driftSeries, phraseMatched, dedupeRules, collectRules, criteriaFingerprint };
});
