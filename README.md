# PersonaTrace v0.1

An offline, browser-based comparison tool for conversational AI responses.

## Run

Open `index.html` in a browser or serve this directory with any static HTTP server. Select **Load synthetic example**, then **Compare responses**. You can edit expected/forbidden literal phrases, rate tone manually, and import/export JSON reports.

## What it checks

- Required (`+ phrase`) and forbidden (`- phrase`) literal phrases in a baseline and candidate response.
- Human-entered tone-fit ratings and observations.
- Reports you can save locally as JSON.

Literal phrase checks are not semantic evaluation; they can miss paraphrases, negation, and hallucinations. The profile and prompt are recorded, not automatically enforced. No model calls, automatic history imports, encryption or persistent memory. Reports contain plaintext user inputs—don't include sensitive data in shared reports.

Run engine tests with `node test.js`.

## Status

Initial prototype. Browser functionality and mobile compatibility still require independent testing. This repository is private; hosting and publication have not been enabled.
