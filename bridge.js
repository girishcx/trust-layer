// Local bridge: extension -> localhost -> `claude -p` (uses your Claude Code login, no API key).
// Replies as NDJSON: {type:"delta",text} ... {type:"retry",errors} ... {type:"done",result,meta} | {type:"error",error}
const http = require("http");
const { runScan } = require("./core");

http.createServer((req, res) => {
  if (req.method !== "POST") return res.writeHead(405).end();
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    const send = (o) => res.write(JSON.stringify(o) + "\n");
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    try {
      const { prompt, model } = JSON.parse(body);
      const { result, meta } = await runScan(prompt, {
        model,
        onDelta: (text) => send({ type: "delta", text }),
        onRetry: (errors) => send({ type: "retry", errors }),
      });
      send({ type: "done", result, meta });
    } catch (e) {
      send({ type: "error", error: e.message });
    }
    res.end();
  });
}).listen(8787, "127.0.0.1", () => console.log("Trust Layer bridge on http://127.0.0.1:8787"));
