// JSON Schema for a scan reply, plus a minimal validator (type, enum, required, items, min/max).
const str = { type: "string" };
const SCAN_SCHEMA = {
  type: "object",
  required: ["trustScore", "headline", "tone", "mismatch", "claims", "deal"],
  properties: {
    trustScore: { type: "integer", minimum: 0, maximum: 100 },
    headline: str,
    tone: str,
    mismatch: { type: ["string", "null"] },
    claims: {
      type: "array",
      items: {
        type: "object",
        required: ["quote", "verdict", "reason", "sources"],
        properties: {
          quote: str,
          verdict: { type: "string", enum: ["verified", "contradicted", "unsourced"] },
          reason: str,
          sources: { type: "array", items: str },
        },
      },
    },
    deal: {
      type: ["object", "null"],
      required: ["verdict", "summary", "offers", "notes"],
      properties: {
        verdict: { type: "string", enum: ["buy-now", "wait", "buy-elsewhere"] },
        summary: str,
        offers: {
          type: "array",
          items: { type: "object", required: ["store", "price", "url"], properties: { store: str, price: str, url: str } },
        },
        notes: { type: "array", items: str },
      },
    },
  },
};

const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const isType = (v, t) => typeOf(v) === t || (t === "number" && typeof v === "number");

// Returns a list of error strings; empty means valid.
function validate(v, s, path = "$") {
  const types = [].concat(s.type || []);
  if (types.length && !types.some((t) => isType(v, t))) return [`${path}: expected ${types.join("|")}, got ${typeOf(v)}`];
  if (s.enum && !s.enum.includes(v)) return [`${path}: must be one of ${s.enum.join(", ")}`];
  if (typeof v === "number" && ((s.minimum != null && v < s.minimum) || (s.maximum != null && v > s.maximum)))
    return [`${path}: ${v} outside ${s.minimum}..${s.maximum}`];
  const errs = [];
  if (typeOf(v) === "object") {
    for (const k of s.required || []) if (!(k in v)) errs.push(`${path}.${k}: missing`);
    for (const [k, sub] of Object.entries(s.properties || {})) if (k in v) errs.push(...validate(v[k], sub, `${path}.${k}`));
  } else if (Array.isArray(v) && s.items) {
    v.forEach((x, i) => errs.push(...validate(x, s.items, `${path}[${i}]`)));
  }
  return errs;
}

module.exports = { SCAN_SCHEMA, validate };
