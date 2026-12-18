importScripts("prompts.js");

// Streams the bridge's NDJSON reply to the content script over a port.
async function stream(prompt, port) {
  let res;
  try {
    res = await fetch("http://127.0.0.1:8787", { method: "POST", body: JSON.stringify({ prompt }) });
  } catch {
    throw new Error("Bridge not running. In the trust-layer folder run: node bridge.js");
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const l of lines) if (l) port.postMessage(JSON.parse(l));
  }
}

chrome.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener((msg) => {
    if (!PROMPTS[msg.type]) return;
    stream(PROMPTS[msg.type](msg.payload), port).catch((e) => port.postMessage({ type: "error", error: e.message }));
  });
});
