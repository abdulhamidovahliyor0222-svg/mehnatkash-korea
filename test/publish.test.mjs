// Publish (owner 2026-10-20 23:02): MINIAPP_PUBLIC=true in wrangler.toml, non-admin access, default menu button, launch announcement.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, signup, tap, nextUid } from "./helpers.mjs";
import { scheduled, MENU_V } from "../src/collect.js";
import { ANNOUNCEMENTS, dryRun } from "../src/announce.js";
import { Store } from "../src/store.js";
import { handleApi } from "../src/api.js";
import worker from "../src/index.js";

const sign = (tok, id) => { const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: "U" }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n"); const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString(); };
let env;
before(async () => { const { env: e } = await platform(); await resetDb(e.DB); env = await makeEnv({ MINIAPP_PUBLIC: "true", PUBLIC_URL: "https://mk.example" }); });
after(disposePlatform);

test("wrangler.toml publishes the Mini App", () => assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^MINIAPP_PUBLIC = "true"/m));

test("non-admin with signed initData: app APIs and places.json return 200", async () => {
  const h = { "x-telegram-init-data": sign("123:TEST", 424242) };
  for (const p of ["me", "list?kind=job", "news?topic=all", "remind"]) { const r = await handleApi(new Request("https://x/api/app/" + p, { headers: h }), env, "/api/app/" + p.split("?")[0]); assert.ok([200, 409].includes(r.status), `${p} → ${r.status}`); }
  const r = await worker.fetch(new Request("https://x/app/halal/places.json", { headers: h }), env, { waitUntil() {} }); assert.equal(r.status, 200);
  assert.ok(JSON.parse(await r.text()).places.some((p) => p.h === "community"));
  const a = await handleApi(new Request("https://x/api/app/admin", { headers: h }), env, "/api/app/admin"); assert.notEqual(a.status, 200, "admin API stays admin-only");
});

test("non-admin bot user gets Masjidlar + community places once public", async () => {
  const net = fakeNet(), id = nextUid(); await signup(env, net, id, { lang: "uz" });
  await tap(env, net, id, "m:home");
  const kb = net.tg.filter((c) => c.params.reply_markup?.inline_keyboard).at(-1).params.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(kb.includes("mq:m:0"), "Masjidlar button");
});

test("default menu button '📱 MK App' → /app/ is set once from cron", async () => {
  const net = fakeNet(); await scheduled(env, Date.UTC(2026, 9, 20, 15), { fetchImpl: net.fetch });
  const c = net.calls("setChatMenuButton"); assert.equal(c.length, 1);
  assert.deepEqual(c[0].params.menu_button, { type: "web_app", text: "📱 MK App", web_app: { url: "https://mk.example/app/" } });
  assert.ok(!c[0].params.chat_id, "default for all users");
  assert.equal(await new Store(env.DB).kvGet("menu:default"), MENU_V);
  const n2 = fakeNet(); await scheduled(env, Date.UTC(2026, 9, 20, 15, 5), { fetchImpl: n2.fetch }); assert.equal(n2.calls("setChatMenuButton").length, 0);
});

test("launch announcement: 4 languages, ≤1024 chars, MK App web_app button, dry run sends nothing", async () => {
  const a = ANNOUNCEMENTS.launch; assert.ok(a);
  for (const l of ["uz", "ru", "en", "ko"]) { assert.ok(a.caption[l]); assert.ok([...a.caption[l].replace(/<[^>]+>/g, "")].length <= 1024); assert.match(a.caption[l], /📱 MK App/); }
  for (const l of ["uz", "ru", "en", "ko"]) { const f = "assets/" + a.image.replace("{lang}", l); assert.ok(fs.existsSync(f), f); assert.ok(fs.statSync(f).size < 1024 * 1024); }
  const { payloadFor } = await import("../src/announce.js");
  assert.match(payloadFor({ PUBLIC_URL: "https://x" }, "launch", "uz_cyrl", 1).photo, /launch-uz\.jpg$/);
  assert.match(payloadFor({ PUBLIC_URL: "https://x" }, "launch", "ru", 1, "OLDFILEID").photo, /launch-ru\.jpg$/);
  assert.match(payloadFor({ PUBLIC_URL: "https://x" }, "launch", "ko", 1).photo, /launch-ko\.jpg$/);
  const r = await dryRun(new Store(env.DB), "launch"); assert.ok(r.total >= 1); assert.ok(r.byCaption.uz >= 1);
});
