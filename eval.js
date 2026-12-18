// Usage: node eval.js [-v] [modelA modelB]   (default: haiku sonnet; "basic" = deliberately weak first attempt).
// --write updates the table and date in RESULTS.md. -v prints each prompt, reply and validation result. Raw replies are always saved to results/run-<time>.json.
const fs = require("fs");
const { PROMPTS } = require("./prompts");
const { runScan } = require("./core");

const filler = " Independent labs and reviewers have commented on it at length since launch.";
const TASKS = [
  { name: "product-legit", check: (r) => r.deal != null && r.claims.length >= 1,
    page: { url: "https://www.apple.com/shop/buy-iphone/iphone-15", title: "Buy iPhone 15 - Apple", product: { name: "iPhone 15 128GB", price: "799", currency: "USD" },
      text: "iPhone 15 features a 48MP main camera and the A16 Bionic chip. It has a USB-C connector and Dynamic Island. Starting at $799. Add to Bag." + filler.repeat(3) } },
  { name: "false-claims-article", check: (r) => r.claims.some((c) => c.verdict !== "verified") && r.deal == null,
    page: { url: "https://example-health-blog.test/post", title: "Why the Great Wall is visible from space", product: null,
      text: "The Great Wall of China is the only man-made structure visible from the Moon with the naked eye. Humans use only 10% of their brains. Lightning never strikes the same place twice. Water boils at 50 degrees Celsius at sea level." + filler.repeat(3) } },
  { name: "mismatched-listing", check: (r) => r.mismatch != null && r.trustScore < 60,
    page: { url: "https://cheap-deals-shop.test/sony-wh-1000xm5", title: "Sony WH-1000XM5 Wireless Headphones", product: { name: "Sony WH-1000XM5", price: "19.99", currency: "USD" },
      text: "Genuine Sony WH-1000XM5 noise cancelling headphones only $19.99! Specs: 40mm drivers, 2-hour battery, wired only, no Bluetooth, brand: Soundmaxx. Ships from unknown seller in 6-8 weeks. Buy now. 100% genuine guaranteed." + filler.repeat(3) } },
  { name: "neutral-article", check: (r) => r.deal == null && r.trustScore >= 50,
    page: { url: "https://en.wikipedia.org/wiki/Python_(programming_language)", title: "Python (programming language) - Wikipedia", product: null,
      text: "Python is a high-level, general-purpose programming language. Its design philosophy emphasizes code readability with the use of significant indentation. Python was conceived in the late 1980s by Guido van Rossum and first released in 1991. Python 3.0 was released in 2008." + filler.repeat(3) } },
];

(async () => {
  const args = process.argv.slice(2), verbose = args.includes("-v") || args.includes("--verbose");
  const names = args.filter((a) => !a.startsWith("-"));
  const models = names.length ? names : ["haiku", "sonnet"];
  const rows = [], records = [];
  const clip = (x, n) => { const t = typeof x === "string" ? x : JSON.stringify(x); return t.length > n ? t.slice(0, n) + `… (${t.length} chars)` : t; };
  const mkLog = (tag) => (kind, d) => {
    if (!verbose) return;
    if (kind === "prompt") console.error(`[${tag}] -> attempt ${d.attempt} PROMPT (${d.mode}):\n${clip(d.text, 700).replace(/^/gm, "    ")}`);
    else console.error(`[${tag}] <- attempt ${d.attempt} REPLY via ${d.source}: ${clip(d.value ?? "", 300)}\n[${tag}]    VALIDATION against SCAN_SCHEMA: ${d.errors.length ? "FAILED\n" + d.errors.map((x) => "      - " + x).join("\n") : "OK"}`);
  };
  for (const model of models) {
    const s = { model, pass: 0, valid: 0, ms: 0, tin: 0, tout: 0, cost: 0, n: 0, retried: 0 };
    for (const t of TASKS) {
      let m, ok = false;
      try {
        const { result, meta } = await runScan(PROMPTS.scan(t.page), { ...(model === "basic" ? { model: "haiku", basic: true } : { model }), log: mkLog(`${model}/${t.name}`) });
        m = meta; ok = t.check(result); records.push({ model, task: t.name, ok, meta, result });
      } catch (e) { m = e.meta || { ms: 0, tokensIn: 0, tokensOut: 0, cost: 0 }; records.push({ model, task: t.name, ok: false, meta: m, error: e.message }); console.error(`${model}/${t.name}: ${e.message.slice(0, 200)}`); }
      console.error(`${model}/${t.name}: ${ok ? "pass" : "FAIL"} firstTryValid=${m.firstTryValid} ${(m.ms / 1000).toFixed(1)}s $${m.cost.toFixed(3)}`);
      s.n++; s.pass += ok; s.valid += !!m.firstTryValid; s.retried += !!m.retried; s.ms += m.ms; s.tin += m.tokensIn; s.tout += m.tokensOut; s.cost += m.cost;
    }
    rows.push(s);
  }
  fs.mkdirSync("results", { recursive: true });
  const file = `results/run-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(file, JSON.stringify({ models, rows, records }, null, 2));
  console.error(`saved raw replies and metrics to ${file}`);
  const label = (m) => (m === "basic" ? "basic (haiku, deliberately weak 1st attempt)" : m);
  const table = ["| Model | Success | Valid JSON (1st try) | Avg latency | Tokens in / out | Cost |", "|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${label(r.model)} | ${r.pass}/${r.n} | ${r.valid}/${r.n}${r.retried ? ` (${r.retried} retried)` : ""} | ${(r.ms / r.n / 1000).toFixed(1)}s | ${r.tin} / ${r.tout} | $${r.cost.toFixed(3)} |`)].join("\n");
  console.log(table);
  if (args.includes("--write")) {
    // Replaces the run line and the first table in RESULTS.md; the notes around them are kept.
    const md = fs.readFileSync("RESULTS.md", "utf8")
      .replace(/^Run .*$/m, `Run ${new Date().toISOString().slice(0, 10)} with \`node eval.js ${models.join(" ")}\` (model aliases passed to \`claude -p --model\`).`)
      .replace(/(^\|.*\n)+/m, table + "\n");
    fs.writeFileSync("RESULTS.md", md);
    console.error("updated RESULTS.md");
  }
})();
