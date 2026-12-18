const COLORS = { verified: "#2e7d32", contradicted: "#c62828", unsourced: "#f9a825" };

function toast(html) {
  let el = document.getElementById("tl-panel");
  if (!el) {
    el = document.createElement("div");
    el.id = "tl-panel";
    document.body.appendChild(el);
  }
  el.innerHTML = `<button id="tl-close">×</button>${html}`;
  el.querySelector("#tl-close").onclick = () => el.remove();
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Streams the reply: onText gets the growing raw text; resolves to {ok, result} or {ok:false, error}.
function ask(type, payload, onText) {
  return new Promise((resolve) => {
    const port = chrome.runtime.connect({ name: type });
    let text = "";
    // MV3 stops an idle service worker after ~30s; web searches are silent for longer, so ping to keep it alive.
    const keepAlive = setInterval(() => port.postMessage({ type: "ping" }), 20000);
    const finish = (r) => { clearInterval(keepAlive); resolve(r); };
    port.onMessage.addListener((m) => {
      if (m.type === "delta") onText(text += m.text);
      else if (m.type === "retry") onText(text = "", "Reply failed validation, retrying…");
      else if (m.type === "done") finish({ ok: true, result: m.result });
      else if (m.type === "error") finish({ ok: false, error: m.error });
    });
    port.onDisconnect.addListener(() => finish({ ok: false, error: "Connection to extension lost" }));
    port.postMessage({ type, payload });
  });
}

function highlight(quote, claim) {
  const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const q = norm(quote);
  if (!q) return false;
  const color = COLORS[claim.verdict] || COLORS.unsourced;
  const tip = `${claim.verdict.toUpperCase()}: ${claim.reason}\n${(claim.sources || []).join("\n")}`;
  const style = (el) => {
    el.className = "tl-mark";
    el.style.background = color + "55";
    el.style.borderBottom = `2px solid ${color}`;
    el.title = tip;
  };
  // 1. exact match inside one text node, whitespace-insensitive
  const re = new RegExp(q.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "i");
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest("#tl-panel")) continue;
    const m = re.exec(node.nodeValue);
    if (!m) continue;
    const range = document.createRange();
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const mark = document.createElement("mark");
    style(mark);
    range.surroundContents(mark);
    return true;
  }
  // 2. quote spans several elements: mark the smallest element containing it
  let best = null;
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("#tl-panel") || !norm(el.innerText || "").includes(q)) continue;
    if (!best || best.contains(el)) best = el;
  }
  if (best) { style(best); return true; }
  return false;
}

function findProduct() {
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const items = [].concat(JSON.parse(s.textContent));
      for (const it of items.flatMap((x) => x["@graph"] || x)) {
        if ([].concat(it["@type"]).includes("Product")) {
          const o = [].concat(it.offers || [])[0] || {};
          return { name: it.name, price: o.price || o.lowPrice, currency: o.priceCurrency };
        }
      }
    } catch {}
  }
  const og = (p) => document.querySelector(`meta[property="${p}"]`)?.content;
  const price = og("product:price:amount") || og("og:price:amount");
  if (og("og:type") !== "product" && !price) {
    const body = document.body.innerText;
    const m = body.match(/(?:₹|Rs\.?|\$|€|£)\s?[\d,]+(?:\.\d+)?/);
    if (!m || !/add to cart|buy now|add to bag/i.test(body)) return null;
    return { name: document.title, price: m[0], currency: "" };
  }
  return { name: og("og:title") || document.title, price, currency: og("product:price:currency") };
}

async function scan() {
  const root = document.querySelector("article, main") || document.body;
  const text = [...root.querySelectorAll("p, li")].map((p) => p.innerText).join("\n").slice(0, 12000);
  const product = findProduct();
  if (text.length < 200 && !product) return toast("Not enough content on this page to check.");
  toast("🛡️ Trust Layer is checking this page…");
  const res = await ask("scan", { url: location.href, title: document.title, text, product }, (t, note) =>
    toast(`🛡️ Trust Layer is checking this page…${note ? `<p>${esc(note)}</p>` : ""}<pre class="tl-stream">${esc(t.slice(-600))}</pre>`));
  if (!res?.ok) return toast(`Error: ${esc(res?.error)}`);
  const r = res.result;
  (r.claims || []).forEach((c) => highlight(c.quote, c));
  const color = r.trustScore >= 70 ? COLORS.verified : r.trustScore >= 40 ? COLORS.unsourced : COLORS.contradicted;
  const d = r.deal;
  toast(`<div class="tl-score" style="background:${color}">${esc(r.trustScore)}</div><b>Trust Score</b><p>${esc(r.headline)}</p>${r.mismatch ? `<p class="tl-warn">⚠️ <b>Possible fake or mismatched listing:</b> ${esc(r.mismatch)}</p>` : ""}<p>Tone: ${esc(r.tone)}</p>` +
    (r.claims || []).map((c) => `<p><span style="color:${COLORS[c.verdict]}">●</span> <b>${esc(c.verdict)}</b>: ${esc(c.reason)}</p>`).join("") +
    (d ? `<hr><b>💰 ${esc(d.verdict)}</b><p>${esc(d.summary)}</p>` +
      (d.offers || []).map((o) => `<p><a href="${esc(o.url)}" target="_blank">${esc(o.store)}</a>: ${esc(o.price)}</p>`).join("") +
      (d.notes || []).map((n) => `<p>• ${esc(n)}</p>`).join("") : ""));
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "scan") scan();
});
