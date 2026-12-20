import crypto from "node:crypto";
export const sign = (id, tok = "t") => { const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "QA" }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
