// Runs `claude -p` with a JSON schema, streams text as it arrives, validates, retries once on failure.
const { spawn } = require("child_process");
const { SCAN_SCHEMA, validate } = require("./schema");

const TOOLS = ["WebSearch", "WebFetch", "mcp__web-mcp__web-perform_web_search", "mcp__web-mcp__web-fetch_url_content"];

function runOnce(prompt, model, onDelta, loose) {
  return new Promise((resolve, reject) => {
    const args = ["-p", "--output-format", "stream-json", "--include-partial-messages", "--verbose"];
    if (!loose) args.push("--json-schema", JSON.stringify(SCAN_SCHEMA), "--allowedTools", ...TOOLS);
    if (model) args.push("--model", model);
    const p = spawn("claude", args, { stdio: ["pipe", "pipe", "pipe"] });
    let buf = "", err = "", final = null;
    const line = (l) => {
      let j;
      try { j = JSON.parse(l); } catch { return; }
      const d = j.type === "stream_event" && j.event?.type === "content_block_delta" && j.event.delta;
      if (d?.type === "input_json_delta") onDelta?.(d.partial_json);
      else if (d?.type === "text_delta") onDelta?.(d.text);
      if (j.type === "result") final = j;
    };
    p.stdout.on("data", (c) => { buf += c; const ls = buf.split("\n"); buf = ls.pop(); ls.forEach(line); });
    p.stderr.on("data", (c) => (err += c));
    p.on("error", reject);
    p.on("close", (code) => {
      if (buf) line(buf);
      if (!final) return reject(new Error(err || `claude exited ${code}`));
      resolve(final);
    });
    p.stdin.end(prompt);
  });
}

function parse(final) {
  if (final.is_error) return { errors: [`claude error: ${final.result}`] };
  let v = final.structured_output;
  if (v == null) {
    const t = String(final.result || ""), a = t.indexOf("{"), b = t.lastIndexOf("}");
    try { v = JSON.parse(t.slice(a, b + 1)); } catch { return { errors: ["reply was not valid JSON"], raw: t }; }
  }
  return { value: v, errors: validate(v, SCAN_SCHEMA) };
}

// Resolves { result, meta }. meta: firstTryValid, retried, ms, tokensIn, tokensOut, cost.
// basic: first attempt is deliberately weak (no schema, no tools, vague prompt) so validation fails and the retry runs.
async function runScan(prompt, { model, onDelta, onRetry, basic, log = () => {} } = {}) {
  const t0 = Date.now();
  const meta = { firstTryValid: false, retried: false, tokensIn: 0, tokensOut: 0, cost: 0 };
  const tally = (f) => {
    const u = f.usage || {};
    meta.tokensIn += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    meta.tokensOut += u.output_tokens || 0;
    meta.cost += f.total_cost_usd || 0;
  };
  const first = basic ? "Reply with a short JSON object with a trustScore and a headline for this page:\n" + prompt.slice(-1500) : prompt;
  log("prompt", { attempt: 1, mode: basic ? "loose (no schema, no tools)" : "schema-enforced", text: first });
  let final = await runOnce(first, model, onDelta, basic);
  tally(final);
  let r = parse(final);
  log("reply", { attempt: 1, source: final.structured_output != null ? "structured_output" : "text fallback", value: r.value ?? r.raw, errors: r.errors });
  if (r.errors.length === 0) meta.firstTryValid = true;
  else {
    meta.retried = true;
    onRetry?.(r.errors);
    const fix = `${prompt}\n\nYour previous reply failed validation:\n- ${r.errors.join("\n- ")}\nPrevious reply: ${JSON.stringify(r.value ?? r.raw ?? "").slice(0, 4000)}\nReturn a corrected reply that satisfies the schema.`;
    log("prompt", { attempt: 2, mode: "schema-enforced, with validation errors", text: fix });
    final = await runOnce(fix, model, onDelta);
    tally(final);
    r = parse(final);
    log("reply", { attempt: 2, source: final.structured_output != null ? "structured_output" : "text fallback", value: r.value ?? r.raw, errors: r.errors });
  }
  meta.ms = Date.now() - t0;
  if (r.errors.length) throw Object.assign(new Error("Invalid reply after retry: " + r.errors.join("; ")), { meta });
  return { result: r.value, meta };
}

module.exports = { runScan };
