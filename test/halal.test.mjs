import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, send, tap, raw, signup, lastButtons, lastText, nextUid } from "./helpers.mjs";
import { HALAL_PLACES, HALAL_CITIES, HALAL_ONLINE } from "../src/halal_data.js";
import { nearestCity, placeView, cityPlaces, imageFor, menuView, onlineView, H, CITY_CENTERS } from "../src/ui/halal.js";

test("halal data: verified places only, no pork, valid map links, cities sorted by count", () => {
  assert.equal(HALAL_PLACES.length, 47);
  for (const p of HALAL_PLACES) {
    assert.match(p.k, /^https:\/\/(map\.kakao\.com\/link\/search\/|kko\.kakao\.com\/)/);
    assert.match(p.nv, /^https:\/\/map\.naver\.com\/p\/search\//);
    assert.ok(!/pork|돼지/i.test(p.n + p.cu));
    assert.ok(["self-declared", "certified (KTO list)", "self-certified (KTO list)", "unknown"].includes(p.h));
    assert.ok(CITY_CENTERS[p.c], `centre for ${p.c}`);
  }
  const n = (c) => HALAL_PLACES.filter((p) => p.c === c).length;
  for (let i = 1; i < HALAL_CITIES.length; i++) assert.ok(n(HALAL_CITIES[i - 1]) >= n(HALAL_CITIES[i]));
  assert.ok(HALAL_PLACES.find((p) => p.n.startsWith("ASL Kebab")).k.includes("kko.kakao.com"));
  assert.equal(HALAL_ONLINE[0].url, "https://t.me/Donafood_bot");
});
test("halal: nearest city from location", () => {
  assert.equal(nearestCity(35.137, 129.10).city, "Busan");
  assert.equal(nearestCity(37.50, 127.03).city, "Seoul");
  assert.equal(nearestCity(35.54, 129.33).city, "Ulsan");
});
test("halal: one place per message, 4 languages, labelled map buttons, pager, caption ≤1024", () => {
  for (const L of ["uz", "uz_cyrl", "en", "ru", "ko"]) {
    for (const k of Object.keys(H)) assert.ok(H[k].en && H[k].uz && H[k].ru && H[k].ko, k);
    const m = menuView(L); assert.ok(m.kb.flat().some((b) => b.callback_data === "hl:on"));
    const v = placeView(L, "Seoul", 0);
    assert.ok(v.caption.length <= 1024); assert.ok(!/href=/.test(v.caption));
    assert.equal(v.kb[0].length, 2); assert.ok(v.kb[0].every((b) => b.url && b.text.startsWith("📍 ")));
    assert.deepEqual(v.kb[1].map((b) => b.callback_data), ["hl:p:0:" + (cityPlaces("Seoul").length - 1), "noop", "hl:p:0:1"]);
    assert.deepEqual(v.kb[2].map((b) => b.callback_data), ["hl:m", "pm:talk"]);
    assert.match(onlineView(L).text, /Donafood_bot/);
  }
  assert.match(placeView("en", "Seoul", 999).kb[1][1].text, /^\d+\/\d+$/);
  assert.match(placeView("en", "Busan", 0).caption, /Check halal status/);
});
let env, net;
before(async () => { await platform(); });
after(async () => { await disposePlatform(); });
beforeEach(async () => { env = await makeEnv(); net = fakeNet(); await resetDb(env.DB); });
test("halal bot flow: home button → city → page → online → share location", async () => {
  const id = nextUid();
  await signup(env, net, id);
  await tap(env, net, id, "m:home");
  assert.ok(lastButtons(net).includes("m:halal"));
  await tap(env, net, id, "m:halal");
  assert.match(lastText(net), /Halal food/); assert.ok(lastButtons(net).includes("hl:loc"));
  await tap(env, net, id, "hl:c:1:0");
  assert.match(lastText(net), /Busan/); assert.ok(lastButtons(net).some((u) => String(u).includes("kakao"))); assert.ok(lastButtons(net).includes("hl:m"));
  await tap(env, net, id, "hl:on");
  assert.match(lastText(net), /Dona Halal/);
  await tap(env, net, id, "hl:loc");
  await send(env, net, id, "", { msg: { location: { latitude: 35.88, longitude: 128.6 } } });
  assert.match(lastText(net), /Nearest city: <b>Daegu/);
});
test("halal: photo card (cuisine image) when asset uploaded, text fallback otherwise; pager edits media", async () => {
  const { showPlace } = await import("../src/ui/halal.js");
  const { resetHeaderCache } = await import("../src/ui/kit.js");
  for (const p of HALAL_PLACES) assert.match(imageFor(p), /^hf[a-z]+$/);
  const mk = (list, msgId = null) => { const calls = []; return { calls, ctx: { lang: "en", chatId: 1, msgId, env: { PUBLIC_URL: "https://x" }, store: { kvGet: async (k) => (k === "hdr:list" ? list : null), kvSet: async () => {}, kvDel: async () => {} }, tg2: null, tg: { safe: async (m, p) => { calls.push([m, p]); return true; }, call: async (m, p) => { calls.push([m, p]); return { message_id: 9, photo: [{ file_id: "F1" }] }; } } } }; };
  resetHeaderCache(); let a = mk([]); await showPlace(a.ctx, "Seoul", 0); assert.equal(a.calls[0][0], "sendMessage");
  resetHeaderCache(); a = mk(["hfuzbek", "hfkebab", "hfsouthasian", "hfbakery", "hfkoryosaram", "hfdefault"]); await showPlace(a.ctx, "Seoul", 0);
  assert.equal(a.calls[0][0], "sendPhoto"); assert.match(a.calls[0][1].photo, /\/assets-dyn\/hf[a-z]+\.jpg\?v=4/);
  a = mk(["hfuzbek", "hfkebab", "hfsouthasian", "hfbakery", "hfkoryosaram", "hfdefault"], 77); await showPlace(a.ctx, "Seoul", 1);
  assert.equal(a.calls[0][0], "editMessageMedia"); assert.equal(a.calls[0][1].media.type, "photo");
  resetHeaderCache();
});
test("halal: plural, short admin label, city rows fit a phone, uz Latin city names", async () => {
  const { reviewsWord, cityName, ht } = await import("../src/ui/halal.js");
  assert.equal(reviewsWord("en", 1), "review"); assert.equal(reviewsWord("en", 3), "reviews");
  assert.equal(reviewsWord("ru", 1), "отзыв"); assert.equal(reviewsWord("ru", 3), "отзыва"); assert.equal(reviewsWord("ru", 11), "отзывов");
  assert.equal(cityName("uz", "Busan"), "Busan"); assert.equal(cityName("uz", "Incheon"), "Incheon");
  for (const L of ["uz", "uz_cyrl", "en", "ru", "ko"]) {
    assert.ok([...ht(L, "talk")].length <= 10);
    for (const row of menuView(L).kb) if (row[0].callback_data?.startsWith("hl:c:")) {
      assert.ok(row.length <= 3); if (row.length === 3) assert.ok(row.every((b) => [...b.text].length <= 9), row.map((b) => b.text).join("|"));
    }
  }
});
