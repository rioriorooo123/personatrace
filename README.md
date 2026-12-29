# PersonaTrace v0.4 — local-first AI consistency lab

[**Try the live app**](https://rioriorooo123.github.io/personatrace/)

PersonaTrace helps people compare conversational AI responses against explicit memory and instruction criteria, add human tone ratings, import history, and look for longitudinal changes. The current public alpha is a static app hosted on GitHub Pages. The default path still needs no account, login, or subscription. Optional end-to-end encrypted sync is available only if you run this repo's PersonaTrace sync server and opt in.

## Start here

1. Open the [app](https://rioriorooo123.github.io/personatrace/) and select **Load synthetic example**.
2. Select **Compare responses** to see deterministic checks of old and new answers.
3. Create cases with **must: phrase** / **avoid: phrase** profile criteria and **+ phrase** / **- phrase** additional tests.
4. Save cases and runs **to this device** if you want a comparison history; the dashboard shows saved run trends.
5. Optionally import ChatGPT `conversations.json` (extract it from its ZIP first), Claude `conversations.json`, Gemini JSON, a generic JSON/JSONL array of messages, or Memory.Vault portable JSONL, then choose an assistant message as the baseline or candidate.
6. Export a report with passphrase-protected AES-256-GCM encryption; the separate plaintext export includes a warning.
7. Download an **encrypted full backup** of every saved scenario and run from the Dashboard, and restore it later if this browser loses site data.
8. Optionally deploy the PersonaTrace sync server from `server/`, paste its URL into Dashboard → Optional account sync, and create an account. Leave the URL empty to stay local-only.

## Shipped features (v0.4)

- **Multiple scenarios**: local saved cases with names, profile descriptions, prompts and checks.
- **Exact-text and structured profile checks**: explicit `must:` / `avoid:` criteria and `+` / `-` rules, compared side-by-side. Matching is whole-word by default, so `ai` does not match `said` and `Nova` does not match `Novaish`. Duplicate rules count once. Natural-language profile prose is **not** evaluated automatically.
- **History import**: local browser parsing of ChatGPT `conversations.json`, Claude `conversations.json`, Gemini JSON, generic messages JSON, JSONL, and Memory.Vault portable JSONL. ChatGPT imports follow the `current_node` active branch when present and also list alternate branches and tool calls with labels. Malformed records, including out-of-range timestamps, are skipped with a summary. Imports keep at most 25,000 messages and report any truncation. Select assistant messages for comparison. Limited to 20 MB per file.
- **History and trend dashboard**: IndexedDB saves cases and reports by explicit user action. Every saved run can be opened with **Show more runs**. The trend chart defaults to one scenario, labels dates, and marks runs whose check phrases changed. This is *evaluation history*, not a memory system for a connected AI model.
- **Encrypted reports and backups**: optional passphrase-protected JSON exports using PBKDF2-SHA256 at 600,000 iterations, AES-256-GCM, and authenticated metadata (Web Crypto). Export asks you to confirm the passphrase, can show or hide it, and warns about easy-to-guess values. Version 1 encrypted files remain importable. Export refuses a file larger than the matching import limit. The passphrase is never saved.
- **Offline shell**: a versioned service worker, web app manifest, and favicon cache the static app. Asset URLs include a version query so a new page does not mix with old scripts. Optional model files are still downloaded only when you ask for semantic similarity.
- **Unsaved-work protection**: loading the example, switching scenarios, opening a report, clearing the editor, or leaving the page asks before discarding unsaved editor content.
- **Optional local semantic similarity**: opt-in Transformers.js 3.8.1 embedding inference (`Xenova/all-MiniLM-L6-v2` at a pinned revision) after an integrity check of the library file. Inference runs in a Web Worker. Long answers are chunked to the model's token limit, and the result reports token counts instead of a fixed character cut. No mandatory paid API. Downloads may be large, require network access, or fail on older phones. Similarity is **not** a truth/contradiction/personality-fit judgment. A result is discarded if the responses change before it finishes. Saved runs keep the score when you calculated one.
- **Optional model endpoint**: experimental user-supplied OpenAI-compatible chat completions endpoint to generate candidate answers. The browser sends the *current prompt and persona description* to the chosen URL after explicit confirmation; it does not send imported history. Requests time out after 30 seconds and can be cancelled. A late answer is discarded if the editor changed. CORS, HTTPS and browser network restrictions apply. Do not supply high-value production keys to a public static webpage.
- **Optional accounts and encrypted sync**: off by default. The app has its own server in this repo. The browser derives separate auth and encryption keys from the passphrase; the server stores only a slow hash of the auth verifier plus opaque ciphertext. Sign up, sign in, sync, change passphrase, sign out, and delete account are available from the Dashboard or the **Account & sync** shortcut. Saving a server URL checks `/health`. Account errors stay in the panel status. After sign-in the app offers to sync immediately. If two devices edit the same record, sync keeps a conflicted copy instead of silently dropping one version. A forgotten passphrase means synced data cannot be recovered.

## Privacy limits

The comparison flow runs inside your browser without sending response text to a PersonaTrace backend. History imports stay in current page memory unless you explicitly copy responses into a case or save a run. **Local IndexedDB records are not encrypted at rest.** Anyone with access to your browser profile/device might access them. The Dashboard states this in the UI. The app asks the browser to mark storage as persistent when that API exists, which reduces accidental eviction but does not encrypt the data. Clear saved data inside the Dashboard or clear site data in browser settings. Keep an encrypted backup if the history matters.

A Content-Security-Policy meta tag limits scripts, workers and network destinations. The optional semantic library, a user-chosen HTTPS model endpoint, and an owner-configured sync server are the extra network allowances. Sync requests go only to the URL saved in settings.

See [SECURITY.md](SECURITY.md) for what the sync server can and cannot see.

When you opt into semantic similarity, the browser downloads its JavaScript and model files from a CDN / Hugging Face. When you opt into an API endpoint, the prompt/profile are sent to *that provider* (not PersonaTrace). Public GitHub Pages itself necessarily serves static assets and may log normal site requests. **Never commit or post personal conversation exports, private API keys or sensitive JSON reports to the public repository.**

Encrypted exports protect file contents while the passphrase is kept secret. Losing the passphrase means losing the ability to open the file. Unencrypted export is an explicit separate action.

## Accuracy / limitations

**PersonaTrace is an exploratory, unvalidated testing tool**, not an objective measurement of personality, attachment, memory quality, or psychological well-being. Exact phrases can produce false results on negation and historical context. Whole-word matching reduces accidental substring hits, but it still cannot interpret meaning. Embedding similarity is not contradiction detection and cannot verify truth or intention. Manual tone ratings are subjective. The dashboard plots literal-rule pass rates, not human personality drift. Further studies and representative tests are needed before any stronger claims.

If you save a run before saving its scenario, the run stays unlinked until you save a scenario with the same name. The app warns when you save an unlinked run.

Not implemented: ChatGPT ZIP extraction, audio/image history parsing, direct automatic cross-provider history capture, an encrypted local database, a general-purpose semantic factuality judge, or persistent memory *inside* other AI systems. Optional sync encrypts the server copy only; local IndexedDB records remain plaintext.

## Local setup

The app itself is static HTML/CSS/JS and needs no install to open. For tests:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8000/`. Node 22 is used in CI.

```bash
npm ci
node test.js
node server/test.js
npx playwright install chromium
npx playwright test
npm run lint
```

## Browser support

Current Chromium, Firefox, and Safari versions that provide IndexedDB, Web Crypto, and ES modules. The optional embedding worker also needs Web Workers and WebAssembly. Older phones may fail to load the embedding model. Offline reload needs a browser that can register a service worker on HTTPS or localhost.

## Limits

| Limit | Value |
| --- | --- |
| History import file | 20 MB |
| Imported messages | 25,000 |
| Report import | 5 MB |
| Backup import | 20 MB |
| Encrypted export passphrase | 10 characters minimum |
| PBKDF2 iterations (new encrypted files) | 600,000 |
| API request timeout | 30 seconds |
| Embedding tokens per chunk | 512 |
| Previous scenario versions kept | 5 |
| Sync record size | 256 KiB ciphertext by default |

## Development

Standalone HTML/CSS/JS without a package manager for core functionality. Optional semantic evaluation fetches a pinned Transformers.js build on request. ESLint and Prettier are development-only.

- `index.html`, `styles.css`, `app.js`: responsive UI and workflow.
- `sw.js`, `manifest.webmanifest`, `favicon.svg`: offline shell and install metadata.
- `engine.js`: deterministic evaluation and drift series.
- `importers.js`: ChatGPT, Claude, Gemini, generic, and Memory.Vault history parsing.
- `storage.js`: IndexedDB cases, runs, revisions, and scenario versions.
- `backup.js`: full scenario/run backup snapshots and export size checks.
- `crypto.js`: encrypted report import/export and passphrase checks.
- `sync.js`: optional account crypto, chunking, and sync client.
- `semantic.js`, `semantic-worker.js`: optional browser embeddings.
- `api.js`: optional OpenAI-compatible endpoint client.
- `server/`: PersonaTrace-only Node sync server, Dockerfile, and deploy notes.
- `test.js`: Node test suite (run `node test.js`).
- `server/test.js`: sync server tests (run `node server/test.js`).
- `browser-test.cjs`: Playwright checks (`npx playwright test`).
- `CHANGELOG.md`: notable changes by version.

## Run the optional sync server

GitHub Pages cannot run the server. From this repository:

```bash
PORT=8787 DATA_PATH=./server/data/personatrace-sync.json node server/index.js
```

Or with Docker:

```bash
docker build -t personatrace-sync .
docker run --rm -p 8787:8787 -v personatrace-sync-data:/data personatrace-sync
```

Then open the app, save `http://127.0.0.1:8787` or your HTTPS deploy URL in **Sync server URL**, and create an account. There is no default server URL. Deploy notes for common hosts are in [server/README.md](server/README.md).

The GitHub Pages deployment workflow runs the test suite on pull requests and on `main`, then uploads only the static app files. Automated engine tests do **not** establish every browser or iPhone workflow works; please report compatibility issues in [GitHub Issues](https://github.com/rioriorooo123/personatrace/issues). See [CHANGELOG.md](CHANGELOG.md) for version notes.

## License

MIT. See [LICENSE](LICENSE).

## Roadmap

- Browser testing across iPhone Safari and desktop browsers; accessibility fixes.
- More reliable multi-turn conversation pairing and model metadata support.
- More meaningful evaluation criteria grounded in human-reviewed examples.
- Explicit consent and secure handling for sensitive imports.
- Optional offline model packaging / cache controls.
- Optional encrypted local database.

Public alpha; all feature claims should be verified independently before using the tool for consequential evaluations.
