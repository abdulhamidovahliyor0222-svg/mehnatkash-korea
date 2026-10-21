import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import * as F from "../src/fx.js";
import { handleApi } from "../src/api.js";
const fx = (n) => fs.readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8");
const parsed = () => ({ cbu: F.parseCbu(JSON.parse(fx("fx_cbu.json"))), nbk: F.parseNbk(fx("fx_nbk.xml")), nbkr: F.parseNbkr(fx("fx_nbkr.xml")), ecb: null });
test("fx: official sources parse and cross via USD", () => {
  const c = F.combine(parsed()), v = F.view({ ...c, ts: Date.now(), day: "d", hist: [] });
  assert.ok(v.krw_per_usd > 1000 && v.krw_per_usd < 2000);
  for (const k of ["USD", "UZS", "KZT", "KGS", "TJS", "TMT"]) assert.ok(v.rates[k].v > 0, k);
  assert.equal(v.rates.UZS.src, "CBU"); assert.equal(v.rates.KZT.src, "NBK"); assert.equal(v.rates.KGS.src, "NBKR");
  assert.ok(Math.abs(v.rates.UZS.v / 9060 - 1) < 0.01);       // CBU publishes 1 KRW ≈ 9.06 UZS
  assert.equal(typeof v.rates.UZS.chg, "number");
});
test("fx: failures keep last cached value", async () => {
  const kv = new Map(), store = { kvGet: async (k) => kv.get(k) ?? null, kvSet: async (k, v) => kv.set(k, v) };
  const ok = (u) => ({ ok: true, json: async () => JSON.parse(fx("fx_cbu.json")), text: async () => (u.includes("nationalbank") ? fx("fx_nbk.xml") : u.includes("nbkr") ? fx("fx_nbkr.xml") : "") });
  const r1 = await F.refreshFx(store, { fetchImpl: async (u) => ok(u), now: 1e12, force: true });
  assert.ok(r1.ok);
  const r2 = await F.refreshFx(store, { fetchImpl: async () => { throw new Error("down"); }, now: 1e12 + 2 * F.FX_EVERY_MS });
  assert.equal(r2.ok, false); assert.equal(kv.get("fx:data").ts, 1e12);
  assert.ok(F.view(kv.get("fx:data"), 1e12 + 7 * F.FX_EVERY_MS).stale);
});
const sign = (id, tok = "t") => { const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "Q" }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"), sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
const mkEnv = () => { const kv = new Map(); const stmt = (sql) => { let b = []; const s = { bind: (...a) => ((b = a), s), first: async () => (/FROM kv/i.test(sql) ? (kv.has(b[0]) ? { value: kv.get(b[0]) } : null) : null), all: async () => ({ results: [] }), run: async () => { if (/INTO kv/i.test(sql)) kv.set(b[0], b[1]); return {}; } }; return s; };
  return { BOT_TOKEN: "t", ADMIN_ID: "1", MINIAPP_PUBLIC: "true", HOME_CAROUSEL: "admin", DB: { prepare: stmt, batch: async () => [], exec: async () => {} } }; };
const call = (env, id, p, body) => handleApi(new Request("https://x" + p, { method: body ? "POST" : "GET", headers: { "x-telegram-init-data": sign(id), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, p.split("?")[0]);
test("home carousel + promotions: admin-only flag, CRUD, city/date filter, empty state", async () => {
  const env = mkEnv();
  assert.equal((await call(env, 2, "/api/app/home?city=Busan")).status, 403);
  assert.equal((await call(env, 2, "/api/app/promos", { title: "x" })).status, 403);
  await env.DB.prepare("INSERT INTO kv").bind("fx:data", JSON.stringify({ ...F.combine(parsed()), ts: Date.now(), day: "d", hist: [] })).run();
  let h = await (await call(env, 1, "/api/app/home?city=Busan")).json();
  assert.equal(h.promos.length, 0); assert.ok(h.fx.rates.UZS);
  await call(env, 1, "/api/app/promos", { title: "Busan halal -10%", city: "Busan", link: "https://example.com", order: 2 });
  await call(env, 1, "/api/app/promos", { title: "Seoul only", city: "Seoul" });
  await call(env, 1, "/api/app/promos", { title: "Expired", city: "all", end: "2020-01-01" });
  const bad = await call(env, 1, "/api/app/promos", { title: "" }); assert.equal(bad.status, 400);
  h = await (await call(env, 1, "/api/app/home?city=Busan")).json();
  assert.deepEqual(h.promos.map((p) => p.title), ["Busan halal -10%"]);
  const list = (await (await call(env, 1, "/api/app/promos")).json()).items; assert.equal(list.length, 3);
  await call(env, 1, "/api/app/promos", { del: list[0].id });
  assert.equal((await (await call(env, 1, "/api/app/promos")).json()).items.length, 2);
  env.HOME_CAROUSEL = "true"; assert.equal((await call(env, 2, "/api/app/home")).status, 200);
});
test("home news: keyword-scored top 3 for foreigners, own posters, no hotlinks", async () => {
  const { topNews } = await import("../src/api.js"); const now = 1.8e9;
  const r = topNews([{ title: "BTS concert in Seoul", pub: now }, { title: "Gov't eases E-9 visa rules for foreign workers", pub: now - 7200 }, { title: "Minimum wage set at 10,800 won", pub: now }, { title: "Typhoon nears Busan", pub: now }, { title: "Baseball result", pub: now }], "Busan", now);
  assert.deepEqual(r.map((x) => x.poster), ["visa", "jobs", "weather"]);
  assert.ok(r.every((x) => !("img" in x)));
});
