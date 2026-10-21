// GRID_MERGE (admin-only): hub tiles flag and bundle.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { platform, disposePlatform, resetDb, makeEnv, ADMIN } from "./helpers.mjs";
import { handleApi } from "../src/api.js";
const sign = (tok, id) => { const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
let env;
before(async () => { const { env: e } = await platform(); await resetDb(e.DB); env = await makeEnv({ MINIAPP_PUBLIC: "true", GRID_MERGE: "admin" }); });
after(disposePlatform);
const me = async (id) => (await (await handleApi(new Request("https://x/api/app/me", { headers: { "x-telegram-init-data": sign(env.BOT_TOKEN, id) } }), env, "/api/app/me")).json());
test("grid: GRID_MERGE admin-only in wrangler, me.grid only for admin", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^GRID_MERGE = "true"/m);
  assert.equal((await me(ADMIN)).grid, true); assert.equal((await me(4343)).grid, false);
});
test("grid: bundle has hubs in 4 languages and keeps the classic grid", async () => {
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["HG_MERGED", "hubOpen", "Oʻqishga kirish", "Корейский и TOPIK", "Visa & documents", "한국 생활", "ME?.grid?HG_MERGED():HGROUPS", "AUTOPLAY_MS=6000", "prayerExtra", "/brand/mk-logo-128.webp", "hub:prac", "hub:links"]) assert.ok(APP_HTML.includes(s), s);
});
test("support: SUPPORT admin-only, page in bundle with the Toss account", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^SUPPORT = "true"/m);
  env.SUPPORT = "admin"; assert.equal((await me(ADMIN)).support, true); assert.equal((await me(4343)).support, false);
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["SCREENS.support", "0000-0000-0000", "MEHNATKASH KOREA", "토스뱅크 (Toss Bank)", "Loyihani qoʻllab-quvvatlash", "Поддержать", "Support us", "후원하기", "Nusxa olindi"]) assert.ok(APP_HTML.includes(s), s);
});
test("hubs trim: HUBS_TRIM admin-only hides Visa & documents and Links & saved hubs; screens kept", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^HUBS_TRIM = "true"/m);
  env.HUBS_TRIM = "admin"; assert.equal((await me(ADMIN)).trim, true); assert.equal((await me(4343)).trim, false);
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ['ME?.trim?[]:["hub:docs"]', 'ME?.trim?[]:["hub:links"]', 'go("saved")', 'go("mydl")']) assert.ok(APP_HTML.includes(s), s);
});
test("halal food: HALAL_FOOD admin-only; map page filters out mosques in food mode, data untouched", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^HALAL_FOOD = "true"/m);
  env.HALAL_FOOD = "admin"; assert.equal((await me(ADMIN)).halal_food, true); assert.equal((await me(4343)).halal_food, false);
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["Halol restoranlar", "Халяль рестораны", "Halal restaurants", "할랄 식당", 'ME?.halal_food?"&m=food"', '"&f=mosque"']) assert.ok(APP_HTML.includes(s), s);
  const { HALAL_APP_HTML, HALAL_APP_DATA } = await import("../src/miniapp_assets.js");
  for (const s of ['qs.get("m")==="food"', 'NOTFOOD=new Set(["mosque","prayer"])', 'DATA=FOOD?j.places.filter(p=>!NOTFOOD.has(p.t)):j.places', 'if(FOOD)FILTERS.splice']) assert.ok(HALAL_APP_HTML.includes(s), s);
  const places = JSON.parse(HALAL_APP_DATA).places, food = places.filter((p) => !["mosque", "prayer"].includes(p.t));
  assert.ok(places.some((p) => p.t === "mosque"), "mosques kept in data");
  assert.deepEqual([...new Set(food.map((p) => p.t))].sort(), ["cafe", "kiosk", "market", "restaurant"]);
});
test("hub count badges: HUB_COUNT_OFF admin-only hides the child-count number, keeps YANGI", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^HUB_COUNT_OFF = "true"/m);
  env.HUB_COUNT_OFF = "admin"; assert.equal((await me(ADMIN)).hub_count_off, true); assert.equal((await me(4343)).hub_count_off, false);
  const { APP_HTML } = await import("../src/app_assets.js");
  assert.ok(APP_HTML.includes('ME?.hub_count_off?"":'));
  assert.ok(APP_HTML.includes('<span class=new>${T("new")}</span>'));
});
