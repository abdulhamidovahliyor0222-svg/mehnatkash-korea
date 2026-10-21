import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, signup, nextUid, ADMIN } from "./helpers.mjs";
import { Store } from "../src/store.js";
import { validatePatch } from "../src/profile_api.js";
import { sendReminders } from "../src/collect.js";
import { handleApi } from "../src/api.js";
import { sign } from "../qa/walk/sign.mjs";

let env, net, store;
before(async () => { await platform(); }); after(async () => { await disposePlatform(); });
beforeEach(async () => { env = await makeEnv(); net = fakeNet(); await resetDb(env.DB); store = new Store(env.DB); env.MINIAPP_PUBLIC = "true"; env.PROFILE_V2 = "admin"; });
const call = async (id, path, body) => {
  const init = sign(id, env.BOT_TOKEN);
  const r = await handleApi(new Request("https://x" + path, { method: body ? "POST" : "GET", headers: { "x-telegram-init-data": init, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, path);
  return { status: r.status, j: await r.json() };
};

test("profile v2: flag admin-only in wrangler + /me", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^PROFILE_V2 = "true"/m);
  assert.equal((await call(ADMIN, "/api/app/me")).j.profile_v2, true);
  assert.equal((await call(4343, "/api/app/me")).j.profile_v2, false);
  assert.equal((await call(4343, "/api/app/profile")).status, 404);
});

test("profile v2: validation rejects bad values, accepts good ones", () => {
  const u = { prefs: {}, edu: null };
  for (const [b, f] of [[{ visa: "X-1" }, "visa"], [{ visa: null }, "visa"], [{ age: 12 }, "age"], [{ age: 99 }, "age"], [{ gender: "x" }, "gender"], [{ nationality: "mars" }, "nationality"],
    [{ langs: ["xx"] }, "langs"], [{ korean: "7" }, "korean"], [{ edu: "phd" }, "edu"], [{ exp: ["nope"] }, "exp"], [{ radius: 15 }, "radius"], [{ prov: "atlantis" }, "prov"],
    [{ prov: "busan", code: "11230" }, "code"], [{ lat: 51.5, lng: -0.1 }, "loc"], [{ dl_rem: "yes" }, "dl_rem"], [{ lang: "ko" }, "lang"]]) assert.equal(validatePatch(b, u).field, f, JSON.stringify(b));
  const ok = validatePatch({ visa: "E-9", age: 27, gender: "male", nationality: "uzbekistan", langs: ["uz", "en", "uz"], korean: 3, edu: "student", major: "<b>CS</b>", study_year: 2, exp: ["cafe"], radius: 50, prov: "busan", code: "26350", alerts: true, dl_rem: false, lang: "ru", junk: 1 }, u).patch;
  assert.deepEqual(ok.langs, ["uz", "en"]); assert.equal(ok.korean, "3"); assert.equal(ok.major, "bCS/b"); assert.equal(ok.study_year, 2); assert.equal(ok.code, "26350"); assert.equal(ok.alerts, 1);
  assert.equal(ok.prefs.no_dl, true); assert.deepEqual(ok.prefs.exp, ["cafe"]); assert.equal(ok.junk, undefined);
  assert.equal(validatePatch({ edu: "bachelor" }, { prefs: {}, edu: "student", major: "x" }).patch.major, null, "major cleared when not student");
});

test("profile v2: save roundtrip writes bot fields; bot profile reads them; delete erases", async () => {
  await signup(env, net, ADMIN, { extras: false });
  assert.equal((await call(ADMIN, "/api/app/profile")).j.profile.visa, "D-2");
  const bad = await call(ADMIN, "/api/app/profile", { radius: 7 }); assert.equal(bad.status, 400); assert.equal(bad.j.field, "radius");
  const r = await call(ADMIN, "/api/app/profile", { visa: "E-9", age: 30, langs: ["uz", "ko"], korean: "2", exp: ["factory"], prov: "seoul", radius: 10, alerts: 1, dl_rem: false, lat: 37.57, lng: 127.0 });
  assert.equal(r.status, 200); assert.equal(r.j.profile.prov, "seoul"); assert.ok(r.j.profile.code);
  const u = await store.user(ADMIN);
  assert.equal(u.visa, "E-9"); assert.equal(u.age, 30); assert.deepEqual(u.langs, ["uz", "ko"]); assert.equal(u.korean, "2"); assert.deepEqual(u.prefs.exp, ["factory"]); assert.equal(u.radius, 10); assert.equal(u.prefs.no_dl, true);
  // deadline reminders off → not sent
  await store.addReminder?.(ADMIN, "stu:x", "2000-01-01", JSON.stringify({ k: "rem_kiip", p: {} }));
  const tgCalls = []; await sendReminders(env, store, { call: async (m, p) => tgCalls.push(p) }, "2030-01-01"); assert.equal(tgCalls.length, 0);
  assert.equal((await call(ADMIN, "/api/app/profile/delete", {})).status, 400);
  assert.equal((await call(ADMIN, "/api/app/profile/delete", { confirm: "DELETE" })).j.deleted, true);
  assert.equal(await store.user(ADMIN), null);
  assert.equal((await call(ADMIN, "/api/app/profile", { age: 30 })).j.error, "no_user");
});

test("profile v2: bundle has avatar, editable screen, 4 languages, grid drops Profil tile", async () => {
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["window.profAv", "data-prof", "pvSave", "profile/delete", "Profil {p}% toʻldirilgan", "Профиль заполнен на {p}%", "Profile {p}% complete", "프로필 {p}% 완성", 'ME?.profile_v2?[]:["profile"]', "SCREENS_PROFILE_V1", "pv_bot"]) assert.ok(APP_HTML.includes(s), s);
});
