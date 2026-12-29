# PersonaTrace security notes

PersonaTrace remains local-first. Accounts and cloud sync are optional. This repository contains the PersonaTrace app **and** its own sync server. That server is not shared with Memory.Vault or any other product.

## What the sync server can see

- Account username
- Random authentication and encryption salts
- A slow hash of the client auth verifier (not the passphrase)
- Hashed session tokens and expiry times
- Record ids, revision numbers, sizes, and timestamps
- Opaque AES-256-GCM ciphertext

The server can tell that an account exists, when it signs in, and how much ciphertext it stores. It can refuse, throttle, or delete that ciphertext.

## What the sync server cannot see

- The account passphrase
- The record encryption key
- Scenario text, responses, notes, scores, or other plaintext record contents

Sign-up and sign-in send only `authVerifier = PBKDF2-SHA256(passphrase, authSalt, 600000)`. The server stores `scrypt(authVerifier)`. A separate `encKey` is derived on the device from a different salt and never leaves the browser. Records are encrypted with AES-256-GCM, random IVs, and additional authenticated data that binds the app name and record id.

If the passphrase is forgotten, synced data cannot be recovered. The server cannot reset the passphrase or decrypt records.

## What stays on the device

Local IndexedDB copies of saved scenarios and runs are still **plaintext**. Sync encryption protects the server copy, not the browser profile. Session tokens may be kept in `localStorage` only when **Stay signed in** is checked. The passphrase and encryption key are not stored.

## Browser network policy

The Content-Security-Policy limits scripts and connections. Sync requests go only to the server URL saved in settings. There is no default sync server. The optional model endpoint remains a separate, user-chosen HTTPS destination.

## Encrypted files

New encrypted reports and backups use format version 2: PBKDF2-SHA256 at 600,000 iterations, AES-256-GCM, and additional authenticated data that binds the public envelope fields. Version 1 files remain readable. The passphrase is never stored.

## Reporting a vulnerability

Please report security issues privately through [GitHub Security Advisories](https://github.com/rioriorooo123/personatrace/security/advisories/new) rather than a public issue. Include the affected version, a short description, and steps to reproduce if you have them. Do not attach real conversation exports, passphrases, API keys, or session tokens.

If you cannot use GitHub advisories, open a minimal public issue asking for a private contact path and leave out exploit details.

## Deployment

GitHub Pages publishes only the static app files. The `server/` folder is not part of the Pages artifact. Run or deploy the Node server separately, serve it over HTTPS, and paste that URL into the app. See [server/README.md](server/README.md).
