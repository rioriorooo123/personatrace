# PersonaTrace v0.1

**PersonaTrace** is an early-stage, browser-based tool for comparing conversational AI responses against explicit memory and instruction checks, with human ratings for personality and tone.

**Try the prototype:** https://rioriorooo123.github.io/personatrace/

The source code is public, and the browser prototype is published through GitHub Pages. No API key, account, or server-side model is required for the current comparison flow.

## How to use

1. Open the [live app](https://rioriorooo123.github.io/personatrace/) on a phone or computer.
2. Select **Load synthetic example** to start with fictional responses, or enter your own test.
3. Add checks using `+ expected phrase` or `- forbidden phrase` (one per line).
4. Enter a baseline response and a candidate response, then give each a manual tone rating if useful.
5. Select **Compare responses**. Optionally export a JSON report or import one you previously saved.

The app also works as a static HTML/JavaScript project. To run locally, serve this repository as a static site (or open `index.html` in a browser that permits local JavaScript files).

## Current capabilities

- Compare two responses against required and forbidden **literal phrases**.
- Record a profile, prompt, human tone ratings, and observations alongside the results.
- Import and export JSON reports.
- Use a fictional, synthetic demonstration.
- Run the current browser interface without sending test text to an AI model or a project backend.

## Limitations and privacy

**This is a prototype, not a validated measure of personality or memory quality.** Literal string matching does not understand meaning, paraphrases, negation, or factual correctness. Human tone ratings are subjective; the entered profile and prompt are recorded but not automatically applied as evaluation rules.

There is no automated conversation-history import, model API integration, semantic evaluation, persistent memory, encryption, or account system. The current app makes no intentional network requests for user test content; it loads its static code from GitHub Pages and runs comparisons in the browser. **Exported JSON reports include plaintext responses and notes.** Do not upload or share reports containing personal or sensitive conversations.

## Development and tests

- Core comparison engine: `engine.js`
- Browser interface: `index.html`
- Dependency-free Node test suite: run `node test.js`
- Deployment workflow: `.github/workflows/pages.yml`

GitHub Pages deployment has completed successfully. **Automated engine tests, broader browser behavior, and actual iPhone compatibility still need independent verification in this repository's current version.**

## Project status

**Public alpha — v0.1.** The generic prototype is available for experimentation and feedback. It is not yet a feature-complete, independently validated release. Improvements planned include multiple scenarios, richer consistency assessments, and better mobile testing.
