// Business Promotion catalog (CATALOG flag, admin-only): gating, pending requests never public, admin approve/feature/dates, categories.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { platform, disposePlatform, resetDb, makeEnv, ADMIN } from "./helpers.mjs";
import { handleApi } from "../src/api.js";
import { DEFAULT_CATS } from "../src/catalog.js";
const sign = (tok, id) => { const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
let env; const sent = [];
const call = async (id, p, body) => { const r = await handleApi(new Request("https://x" + p, { method: body ? "POST" : "GET", headers: { "x-telegram-init-data": sign(env.BOT_TOKEN, id), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, p.split("?")[0]); return { status: r.status, j: await r.json() }; };
before(async () => { const { env: e } = await platform(); await resetDb(e.DB); await e.DB.prepare("DELETE FROM biz").run().catch(() => {});
  env = await makeEnv({ MINIAPP_PUBLIC: "true", CATALOG: "admin" });
  globalThis.fetch = async (u, init) => { sent.push({ u: String(u), body: JSON.parse(init?.body || "{}") }); return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { "content-type": "application/json" } }); }; });
after(disposePlatform);
test("catalog: wrangler keeps CATALOG admin-only; me exposes the flag", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^CATALOG = "true"/m);
  assert.equal((await call(ADMIN, "/api/app/me")).j.catalog, true);
  assert.equal((await call(4242, "/api/app/me")).j.catalog, false);
  assert.equal((await call(4242, "/api/app/biz")).status, 403);
});
test("catalog: empty by default, 14 categories, admin-only sample", async () => {
  const a = (await call(ADMIN, "/api/app/biz")).j; assert.equal(a.total, 0); assert.equal(a.cats.length, DEFAULT_CATS.length); assert.ok(a.cats.length >= 14);
  const h = (await call(ADMIN, "/api/app/biz?cat=halal")).j.items; assert.equal(h.length, 1); assert.equal(h[0].sample, 1);
});
test("catalog: request is pending, notifies admin, approve → public; dates and feature", async () => {
  env.CATALOG = "true";
  assert.equal((await call(5151, "/api/app/biz/req", { name: "", cat: "cargo" })).status, 400);
  const r = await call(5151, "/api/app/biz/req", { name: "Test Cargo", cat: "cargo", city: "Busan", tg: "@test_cargo", descr: "x<b>" });
  assert.equal(r.j.status, "pending"); assert.ok(sent.some((x) => x.u.includes("sendMessage") && x.body.chat_id == ADMIN && /Business Promotion/.test(x.body.text) && !/<b>x/.test(x.body.text)));
  assert.equal((await call(5151, "/api/app/biz?cat=cargo")).j.items.length, 0);
  assert.equal((await call(5151, "/api/app/biz/admin")).status, 403);
  const ad = (await call(ADMIN, "/api/app/biz/admin")).j, id = ad.items.find((x) => x.name === "Test Cargo").id;
  await call(ADMIN, "/api/app/biz/admin", { op: "approve", id });
  let u = (await call(5151, "/api/app/biz?cat=cargo")).j; assert.equal(u.items.length, 1); assert.equal(u.items[0].tg, "test_cargo"); assert.equal(u.total, 1);
  await call(ADMIN, "/api/app/biz/admin", { op: "promote", id }); assert.equal((await call(5151, "/api/app/biz?q=Cargo")).j.items[0].promoted, true);
  await call(ADMIN, "/api/app/biz/admin", { op: "save", id, name: "Test Cargo", cat: "cargo", end: "2020-01-01", status: "live" });
  assert.equal((await call(5151, "/api/app/biz?cat=cargo")).j.items.length, 0);
  for (let i = 0; i < 3; i++) await call(6161, "/api/app/biz/req", { name: "N" + i, cat: "sim", phone: "010-1234-5678" });
  assert.equal((await call(6161, "/api/app/biz/req", { name: "N4", cat: "sim", phone: "010-1234-5678" })).status, 429);
  await call(ADMIN, "/api/app/biz/admin", { op: "cat_save", cid: "kids", ic: "🧸", n_uz: "Bolalar", n_en: "Kids", ord: 99 });
  assert.ok((await call(5151, "/api/app/biz")).j.cats.some((c) => c.id === "kids"));
  await call(ADMIN, "/api/app/biz/admin", { op: "cat_del", cid: "kids" }); assert.ok(!(await call(5151, "/api/app/biz")).j.cats.some((c) => c.id === "kids"));
  env.CATALOG = "admin";
});
test("catalog: app bundle carries banner, sticky row, autoplay and 4-language name", async () => {
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["bizBanner", "bizBar", "bizAuto", "Biznes reklama", "Продвижение бизнеса", "Business Promotion", "비즈니스 홍보", "prefers-reduced-motion: reduce", "visibilitychange"]) assert.ok(APP_HTML.includes(s), s);
});
test("catalog v2: links normalized, logo cap, any contact counts, logo served only when live", async () => {
  const { cleanLinks, LOGO_MAX } = await import("../src/catalog.js");
  assert.deepEqual(cleanLinks({ ch: "@my_channel", ig: "https://instagram.com/shop.uz/", tt: "@kebab", yt: "@chan", fb: "facebook.com/page", web: "example.com/a", x: "javascript:alert(1)" }),
    { ch: "https://t.me/my_channel", ig: "https://instagram.com/shop.uz", tt: "https://www.tiktok.com/@kebab", yt: "https://www.youtube.com/@chan", fb: "https://www.facebook.com/page", web: "https://example.com/a" });
  assert.deepEqual(cleanLinks({ web: "javascript:alert(1)", ig: "<x>" }), {});
  env.CATALOG = "true";
  assert.equal((await call(7171, "/api/app/biz/req", { name: "X", cat: "sim" })).j.field, "contact");
  assert.equal((await call(7171, "/api/app/biz/req", { name: "X", cat: "sim", links: { ig: "@x_shop" }, logo: "data:image/png;base64," + "A".repeat(LOGO_MAX) })).j.error, "logo");
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  assert.equal((await call(7171, "/api/app/biz/req", { name: "IG Shop", cat: "sim", descr: "Ish vaqti: 9–18\nManzil: Busan", links: { ig: "@x_shop" }, logo: png })).j.status, "pending");
  const id = (await call(ADMIN, "/api/app/biz/admin")).j.items.find((x) => x.name === "IG Shop").id;
  const { bizLogo } = await import("../src/catalog.js");
  assert.equal((await bizLogo(env, id)).status, 404);
  await call(ADMIN, "/api/app/biz/admin", { op: "approve", id });
  assert.equal((await bizLogo(env, id)).headers.get("content-type"), "image/png");
  const it = (await call(7171, "/api/app/biz?cat=sim")).j.items.find((x) => x.id === id);
  assert.equal(it.links.ig, "https://instagram.com/x_shop"); assert.match(it.logo, /^\/biz\/logo\//); assert.equal(it.descr, "Ish vaqti: 9–18\nManzil: Busan");
  await call(ADMIN, "/api/app/biz/admin", { op: "save", id, name: "IG Shop", cat: "sim", status: "live", links: { web: "shop.example" }, logo_data: "" });
  const it2 = (await call(7171, "/api/app/biz?cat=sim")).j.items.find((x) => x.id === id); assert.deepEqual(it2.links, { web: "https://shop.example" }); assert.ok(!it2.logo);
  env.CATALOG = "admin";
});
test("catalog public: SAMPLE card never reaches non-admins", async () => {
  env.CATALOG = "true";
  assert.ok(!(await call(8181, "/api/app/biz?cat=halal")).j.items.some((x) => x.sample));
  assert.ok((await call(ADMIN, "/api/app/biz?cat=halal")).j.items.some((x) => x.sample));
  env.CATALOG = "admin";
});
test("promo slide: flag gating, featured = live+promoted only, SAMPLE for admin only", async () => {
  const { featuredBiz, promoOn } = await import("../src/catalog.js");
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^PROMO_SLIDE = "true"/m);
  const e2 = { ...env, PROMO_SLIDE: "admin" }; assert.equal(promoOn(e2, true), true); assert.equal(promoOn(e2, false), false);
  const pub = await featuredBiz(e2, false); assert.ok(pub.every((x) => x.promoted && !x.sample));
  assert.ok((await featuredBiz(e2, true)).some((x) => x.sample));
});
test("news off: wrangler disables the Yonhap cron fetch", () => assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^NEWS_ENABLED = "false"/m));
