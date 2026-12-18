# Trust Layer

Chrome extension that checks whether a page can be trusted and whether it is a good buy: fact-checks claims, flags manipulation and fake listings, and compares prices. It uses your Claude Code login through a local bridge, so no API key is needed.

## Run
1. `node bridge.js` (needs the `claude` CLI logged in).
2. Load this folder at `chrome://extensions` (Developer mode, Load unpacked).
3. Open a page and click the Trust Layer icon, then Scan.

The reply streams into the panel, must match the schema in `schema.js`, and is retried once if validation fails.

## Eval
`node eval.js haiku sonnet` runs the baseline tasks. Latest results are in [RESULTS.md](RESULTS.md).
