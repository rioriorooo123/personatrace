# PersonaTrace v0.2 — local-first AI consistency lab

[**Try the live app**](https://rioriorooo123.github.io/personatrace/)

PersonaTrace helps people compare conversational AI responses against explicit memory and instruction criteria, add human tone ratings, import history, and look for longitudinal changes. The current public alpha is a static app hosted on GitHub Pages: no PersonaTrace server, login, or subscription.

## Start here

1. Open the [app](https://rioriorooo123.github.io/personatrace/) and select **Load synthetic example**.
2. Select **Compare responses** to see deterministic checks of old and new answers.
3. Create cases with **must: phrase** / **avoid: phrase** profile criteria and **+ phrase** / **- phrase** additional tests.
4. Save cases and runs **to this device** if you want a comparison history; the dashboard shows saved run trends.
5. Optionally import ChatGPT `conversations.json` (extract it from its ZIP first) or a generic JSON/JSONL array of messages, then choose an assistant message as the baseline or candidate.
6. Export a report with passphrase-protected AES-256-GCM encryption; the separate plaintext export includes a warning.

## Shipped features (v0.2)

- **Multiple scenarios**: local saved cases with names, profile descriptions, prompts and checks.
- **Exact-text and structured profile checks**: explicit `must:` / `avoid:` criteria and `+` / `-` rules, compared side-by-side. Natural-language profile prose is **not** evaluated automatically.
- **History import**: local browser parsing of ChatGPT `conversations.json`, generic messages JSON, and JSONL. Select assistant messages for comparison. Limited to 20 MB per file; only text content is extracted, and branching may not match the ChatGPT UI order.
- **History and trend dashboard**: IndexedDB saves cases and reports by explicit user action, with per-run check scores and a trend visualization. This is *evaluation history*, not a memory system for a connected AI model.
- **Encrypted reports**: optional passphrase-protected JSON exports using PBKDF2-SHA256 and AES-256-GCM (Web Crypto). The passphrase is never saved.
- **Optional local semantic similarity**: opt-in Transformers.js embedding inference (`Xenova/all-MiniLM-L6-v2`) with model and JavaScript files downloaded from third-party hosts. No mandatory paid API. Downloads may be large, require network access, or fail on older phones. After download, embeddings are computed locally; similarity is **not** a truth/contradiction/personality-fit judgment.
- **Optional model endpoint**: experimental user-supplied OpenAI-compatible chat completions endpoint to generate candidate answers. The browser sends the *current prompt and persona description* to the chosen URL after explicit confirmation; it does not send imported history. CORS, HTTPS and browser network restrictions apply. Do not supply high-value production keys to a public static webpage.
- **No account system** by design.

## Privacy limits

The comparison flow runs inside your browser without sending response text to a PersonaTrace backend. History imports stay in current page memory unless you explicitly copy responses into a case or save a run. **Local IndexedDB records are not encrypted at rest.** Anyone with access to your browser profile/device might access them. Clear saved data inside the Dashboard or clear site data in browser settings.

When you opt into semantic similarity, the browser downloads its JavaScript and model files from a CDN / Hugging Face. When you opt into an API endpoint, the prompt/profile are sent to *that provider* (not PersonaTrace). Public GitHub Pages itself necessarily serves static assets and may log normal site requests. **Never commit or post personal conversation exports, private API keys or sensitive JSON reports to the public repository.**

Encrypted exports protect file contents while the passphrase is kept secret. Losing the passphrase means losing the ability to open the file. Unencrypted export is an explicit separate action.

## Accuracy / limitations

**PersonaTrace is an exploratory, unvalidated testing tool**, not an objective measurement of personality, attachment, memory quality, or psychological well-being. Exact phrases can produce false results on negation and historical context. Embedding similarity is not contradiction detection and cannot verify truth or intention. Manual tone ratings are subjective. The dashboard plots literal-rule pass rates, not human personality drift. Further studies and representative tests are needed before any stronger claims.

Not implemented: ChatGPT ZIP extraction, audio/image history parsing, direct automatic cross-provider history capture, an encrypted local database, a general-purpose semantic factuality judge, or persistent memory *inside* other AI systems.

## Development

Standalone HTML/CSS/JS without a package manager for core functionality. Optional semantic evaluation fetches Transformers.js on request.

- `index.html`, `styles.css`, `app.js`: responsive UI and workflow.
- `engine.js`: deterministic evaluation and drift series.
- `importers.js`: ChatGPT and generic history parsing.
- `storage.js`: IndexedDB cases and runs.
- `crypto.js`: encrypted report import/export.
- `semantic.js`: optional browser embeddings.
- `api.js`: optional OpenAI-compatible endpoint client.
- `test.js`: Node test suite (run `node test.js`).

The GitHub Pages deployment workflow runs the test suite before publishing. Automated engine tests do **not** establish every browser or iPhone workflow works; please report compatibility issues in [GitHub Issues](https://github.com/rioriorooo123/personatrace/issues).

## Roadmap

- Browser testing across iPhone Safari and desktop browsers; accessibility fixes.
- More reliable multi-turn conversation pairing and model metadata support.
- More meaningful evaluation criteria grounded in human-reviewed examples.
- Explicit consent and secure handling for sensitive imports.
- Optional offline model packaging / cache controls.

Public alpha; all feature claims should be verified independently before using the tool for consequential evaluations.
