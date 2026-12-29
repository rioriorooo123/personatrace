'use strict';

const fs = require('node:fs');
const path = require('node:path');

function emptyData() {
  return { version: 1, users: {}, sessions: {}, records: {} };
}

function createStore(filePath) {
  const resolved = path.resolve(filePath);
  let data = emptyData();
  let writing = Promise.resolve();

  function load() {
    try {
      const raw = fs.readFileSync(resolved, 'utf8');
      const parsed = JSON.parse(raw);
      data = {
        version: 1,
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {}
      };
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      data = emptyData();
    }
  }

  function persist() {
    const dir = path.dirname(resolved);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = resolved + '.' + process.pid + '.tmp';
    const payload = JSON.stringify(data);
    fs.writeFileSync(tmp, payload);
    fs.renameSync(tmp, resolved);
  }

  function mutate(fn) {
    const run = writing.then(() => {
      const result = fn(data);
      persist();
      return result;
    });
    writing = run.then(() => undefined, () => undefined);
    return run;
  }

  load();

  return {
    path: resolved,
    snapshot() { return JSON.parse(JSON.stringify(data)); },
    readRaw() {
      try { return fs.readFileSync(resolved, 'utf8'); }
      catch (err) { if (err.code === 'ENOENT') return ''; throw err; }
    },
    getUserByName(username) {
      const id = Object.keys(data.users).find(key => data.users[key].username === username);
      return id ? data.users[id] : null;
    },
    getUser(id) { return data.users[id] || null; },
    getSession(tokenHash) { return data.sessions[tokenHash] || null; },
    listSessions() { return data.sessions; },
    userRecords(userId) { return data.records[userId] || {}; },
    mutate
  };
}

module.exports = { createStore, emptyData };
