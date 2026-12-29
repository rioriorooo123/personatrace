# PersonaTrace sync server

This folder is the **PersonaTrace-only** account and encrypted-sync backend. It is not shared with Memory.Vault or any other app. GitHub Pages cannot run it; deploy it on a host that can run Node or Docker, then paste that server URL into the PersonaTrace settings field.

The server stores usernames, password-verifier hashes, session-token hashes, salts, and opaque ciphertext. It never receives the account passphrase or the record encryption key.

## Run locally

Requires Node 18 or newer. No npm install is needed.

```bash
cd server
PORT=8787 DATA_PATH=./data/personatrace-sync.json node index.js
```

Health check: `http://127.0.0.1:8787/health`

In the app, set **Sync server URL** to `http://127.0.0.1:8787`. Localhost origins are allowed by CORS. The public site origin `https://rioriorooo123.github.io` is allowed by default.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | Listen port |
| `HOST` | `0.0.0.0` | Listen address |
| `DATA_PATH` | `server/data/personatrace-sync.json` | JSON file store |
| `CORS_ORIGINS` | _(empty)_ | Extra allowed browser origins, comma-separated |
| `MAX_RECORD_BYTES` | `262144` | Per-record ciphertext limit |
| `MAX_USER_BYTES` | `20971520` | Per-account storage quota |
| `MAX_RECORDS` | `5000` | Per-account record count |
| `SESSION_DAYS` | `30` | Session lifetime |
| `LOCKOUT_ATTEMPTS` | `5` | Failed sign-ins before lockout |
| `LOCKOUT_MS` | `900000` | Lockout duration |
| `AUTH_MAX_PER_IP` | `30` | Auth requests per IP per window |
| `KDF_ITERATIONS` | `600000` | Advertised PBKDF2 iterations |

Put the process behind HTTPS in production (Caddy, nginx, a platform TLS terminator, or a host that provides HTTPS).

## Docker

From the repository root:

```bash
docker build -t personatrace-sync .
docker run --rm -p 8787:8787 -v personatrace-sync-data:/data personatrace-sync
```

The image stores data in `/data/personatrace-sync.json`.

## Common hosts

- **Any VPS**: install Node, copy this repo, run `node server/index.js` under systemd, reverse-proxy HTTPS to port 8787, persist `DATA_PATH`.
- **Fly.io / Render / Railway**: deploy the Dockerfile, attach a volume at `/data`, set `DATA_PATH=/data/personatrace-sync.json`, expose the HTTPS URL.
- **A home server**: run Docker, forward a HTTPS reverse proxy, then paste the public URL into PersonaTrace.

After the server is reachable, open PersonaTrace → Dashboard → Optional account sync, save the server URL, and create an account. Until that URL is set, the app stays local-only.

## Tests

```bash
node server/test.js
```
