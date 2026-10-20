import test from "node:test"; import assert from "node:assert/strict"; import crypto from "node:crypto";
import { handleApi, validateInitData } from "../src/api.js";
import { APP_HTML } from "../src/app_assets.js";
const sign = (tok, id, age = 0) => { const p = { auth_date: String(Math.floor(Date.now() / 1000) - age), user: JSON.stringify({ id }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
test("initData HMAC: valid, tampered, expired", async () => {
  assert.equal((await validateInitData(sign("t", 5), "t")).id, 5);
  assert.equal(await validateInitData(sign("t", 5) + "x", "t"), null);
  assert.equal(await validateInitData(sign("other", 5), "t"), null);
  assert.equal(await validateInitData(sign("t", 5, 90000), "t"), null);
});
test("app API: 401 without initData, 403 for non-admin while MINIAPP_PUBLIC=false", async () => {
  const env = { BOT_TOKEN: "t", ADMIN_ID: "100000000", MINIAPP_PUBLIC: "false", DB: { prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }), first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) }), batch: async () => [], exec: async () => {} } };
  const r1 = await handleApi(new Request("https://x/api/app/me"), env, "/api/app/me"); assert.equal(r1.status, 401);
  const r2 = await handleApi(new Request("https://x/api/app/me", { headers: { "x-telegram-init-data": sign("t", 12345) } }), env, "/api/app/me"); assert.equal(r2.status, 403);
  const r3 = await handleApi(new Request("https://x/api/app/admin", { headers: { "x-telegram-init-data": sign("t", 12345) } }), { ...env, MINIAPP_PUBLIC: "true" }, "/api/app/admin"); assert.equal(r3.status, 403);
});
test("app shell: 4 languages, all screens, no placeholders left", () => {
  for (const l of ["uz", "ru", "en", "ko"]) assert.ok(APP_HTML.includes(`\n${l}:{app:`));
  for (const s of ["home(", "list(", "students(", "grants(", "exams(", "ai(", "qibla(", "links(", "saved(", "profile(", "about(", "admin("]) assert.ok(APP_HTML.includes(s), s);
  assert.ok(!APP_HTML.includes("__STATIC__") && !APP_HTML.includes("__PRAYER__"));
  assert.ok(APP_HTML.includes("Source: KMF method (MWL)") && APP_HTML.includes("not legal advice"));
});
