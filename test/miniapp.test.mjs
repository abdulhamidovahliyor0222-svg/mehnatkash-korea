import crypto from "node:crypto";
const sign = (tok, id, age = 0) => { const p = { auth_date: String(Math.floor(Date.now() / 1000) - age), user: JSON.stringify({ id }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { HALAL_APP_HTML, HALAL_APP_DATA } from "../src/miniapp_assets.js";
import { menuView, aboutView, miniAppOn, miniAppUrl } from "../src/ui/halal.js";

test("mini app: html bundled with pins, data valid, links + labels", () => {
  assert.ok(!HALAL_APP_HTML.includes("__PINS__")); assert.match(HALAL_APP_HTML, /telegram-web-app\.js/); assert.match(HALAL_APP_HTML, /leaflet/);
  for (const L of ["uz", "ru", "en", "ko"]) assert.match(HALAL_APP_HTML, new RegExp(`\\b${L}:\\{nearby:`));
  const d = JSON.parse(HALAL_APP_DATA);
  assert.ok(d.places.length >= 80);
  const ids = new Set();
  for (const p of d.places) {
    assert.ok(!ids.has(p.id)); ids.add(p.id);
    assert.ok(["restaurant", "kiosk", "cafe", "market", "mosque"].includes(p.t), p.t);
    assert.ok(["certified", "self-certified", "self-declared", "unknown", "n/a", "community"].includes(p.h), p.h);
    if (p.lat) assert.ok(p.lat > 33 && p.lat < 39 && p.lng > 124 && p.lng < 132, p.n);
    assert.match(p.k, /^https:\/\/map\.kakao\.com\//); assert.match(p.nv, /^https:\/\/map\.naver\.com\//);
  }
  assert.ok(d.places.some((p) => p.t === "mosque"));
});
test("mini app: worker serves /app/halal/ and places.json without D1", async () => {
  const env = { PUBLIC_URL: "https://x" };
  let r = await worker.fetch(new Request("https://x/app/halal/?lang=uz"), env, { waitUntil() {} });
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/html/);
  r = await worker.fetch(new Request("https://x/app/halal/places.json"), env, { waitUntil() {} });
  assert.equal(r.status, 401, "no initData → 401");
  const e2 = { ...env, BOT_TOKEN: "t", ADMIN_ID: "100000000", MINIAPP_PUBLIC: "false" }, get = (id, e = e2) => worker.fetch(new Request("https://x/app/halal/places.json", { headers: { "x-telegram-init-data": sign("t", id) } }), e, { waitUntil() {} });
  r = await worker.fetch(new Request("https://x/app/halal/places.json", { headers: { "x-telegram-init-data": sign("bad", 100000000) } }), e2, { waitUntil() {} }); assert.equal(r.status, 401, "forged initData → 401");
  r = await get(12345); assert.equal(r.status, 403, "non-admin while private");
  r = await get(100000000); assert.equal(r.status, 200); assert.ok((await r.json()).places.length > 0); assert.match(r.headers.get("cache-control"), /no-store/);
  r = await get(12345, { ...e2, MINIAPP_PUBLIC: "true" }); assert.equal(r.status, 200, "any valid user once public");
});
test("mini app button only for admin until MINIAPP_PUBLIC; about screen in 4 languages", () => {
  assert.equal(miniAppOn({ env: { ADMIN_ID: "100000000" }, u: { id: 1 } }), false);
  assert.equal(miniAppOn({ env: { ADMIN_ID: "100000000" }, u: { id: 100000000 } }), true);
  assert.equal(miniAppOn({ env: { MINIAPP_PUBLIC: "true" }, u: { id: 1 } }), true);
  const m = menuView("uz", miniAppUrl({ PUBLIC_URL: "https://x" }, "uz_cyrl"));
  assert.equal(m.kb[0][0].web_app.url, "https://x/app/halal/?lang=uz");
  assert.ok(!menuView("uz").kb.flat().some((b) => b.web_app));
  for (const L of ["uz", "uz_cyrl", "ru", "en", "ko"]) { const v = aboutView(L); assert.match(v.text, /010-0000-0000/); assert.match(v.text, /@mehnatkash_korea_bot/); assert.ok(v.text.length < 4096); }
});

import { menuView as _mv, miniAppOn as _on } from "../src/ui/halal.js";
test("MINIAPP_PUBLIC=false: non-admin sees no web_app / About; admin does", () => {
  const env = { MINIAPP_PUBLIC: "false", ADMIN_ID: "100000000", PUBLIC_URL: "https://x" };
  assert.equal(_on({ env, u: { id: 12345 } }), false);
  assert.equal(_on({ env, u: { id: 100000000 } }), true);
  assert.equal(_on({ env: { ...env, MINIAPP_PUBLIC: "true" }, u: { id: 12345 } }), true);
  const kb = JSON.stringify(_mv("uz", null));
  assert.ok(!kb.includes("web_app"));
});
