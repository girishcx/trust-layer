# Baseline eval: haiku vs sonnet

Run 2026-12-18 with `node eval.js haiku sonnet basic` (model aliases passed to `claude -p --model`).
4 tasks per model, each a scan with schema-enforced JSON, validation and one retry, with web search allowed.

| Model | Success | Valid JSON (1st try) | Avg latency | Tokens in / out | Cost |
|---|---|---|---|---|---|
| haiku | 4/4 | 4/4 | 82.0s | 548461 / 12321 | $0.035 |
| sonnet | 4/4 | 4/4 | 46.6s | 552578 / 10247 | $0.594 |
| basic (haiku, deliberately weak 1st attempt) | 4/4 | 0/4 (4 retried) | 109.6s | 737323 / 19938 | $0.056 |

- **Success:** the reply passed that task's check (`eval.js`): legit product has a deal, false-claims article has a non-verified claim, mismatched listing sets `mismatch` and scores under 60, neutral article has no deal and scores 50 or more.
- **Valid JSON:** replies that passed schema validation without the retry.
- **Latency:** average seconds from request to complete reply, including web searches.
- **Cost:** `total_cost_usd` reported by the Claude CLI. Tokens in include cache reads and writes.

**basic row:** the first attempt is deliberately weak (haiku, no schema, no web tools, vague prompt), so validation fails on purpose and the retry runs with the validation errors and the full prompt. All 4 tasks failed validation first, retried once, then passed. This exercises the retry path end to end. Its latency and cost include both attempts. Run with `node eval.js basic`.

Caveats: the 4 tasks are small hand-written fixtures, so both models scoring 4/4 says little about how they differ. Latency is dominated by web search and varies a lot run to run.
