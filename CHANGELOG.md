# Changelog

## v0.4 — 2026-12-29

- Added a versioned service worker, web app manifest, favicon, and cache-busted asset URLs so the installed app can open offline and new HTML does not mix with old scripts.
- Pinned the optional embedding library and model revision, checked the library integrity, ran inference in a worker, reported real token coverage, chunked long answers, and stored the similarity score with a saved run.
- Stopped two open tabs from silently overwriting each other by checking record revisions and refreshing other tabs. Saving a scenario now keeps a few earlier versions.
- Encrypted reports and backups now use format version 2: PBKDF2-SHA256 at 600,000 iterations and authenticated metadata. Version 1 files still open.
- Export refuses to download a report or backup that is larger than the matching import limit.
- The scenario selector stays aligned with the editor. Loading a run whose scenario was deleted no longer recreates that scenario.
- Saved runs can be deleted one at a time. Clear everything also resets the editor, imported history, and the embedding cache.
- IndexedDB reuses one connection and reports blocked, aborted, and quota errors more clearly.
- Optional API requests show the destination host, omit credentials, refuse redirects, and warn on empty or truncated answers.
- Unavailable actions stay disabled, rule errors appear next to the fields, and line numbers count blank lines.
- Editing notes, the scenario name, or tone ratings no longer discards the current comparison. The same comparison can be saved more than once.
- Improved small-screen tabs, button contrast, input borders, reduced-motion scrolling, and a text summary of the trend chart.
- History import accepts Claude and Gemini JSON, and labels ChatGPT alternate branches and tool calls.
- Pull requests run the test suite. CI pins Node and GitHub Action SHAs, and Pages still publishes only the static app files.
- Account and sync errors now appear in the account panel status. Saving a sync URL checks `/health`. Network failures use a clear unreachable-server message.
- Sync conflicts keep a conflicted copy of the losing version, and an open editor is refreshed or flagged when sync pulls newer data.
- Added an Account & sync shortcut, 16px mobile inputs, an inline passphrase Show button, and wrapping tabs on narrow screens.
- Sign-in offers to sync immediately, then selects the most recently updated scenario.

## v0.3 — 2026-12-29

- Added optional end-to-end encrypted account sync with a PersonaTrace-only server.
- Fixed backup/restore, unsaved-work prompts, passphrase confirmation, whole-word scoring, and history import reporting.

## v0.2 — 2026-12-20

- Added history import, local cases and runs, encrypted reports, optional embeddings, and an optional model endpoint.
