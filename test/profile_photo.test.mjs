import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { platform, disposePlatform, resetDb, makeEnv, signup, fakeNet, ADMIN } from "./helpers.mjs";
import { Store } from "../src/store.js";
import { handleApi } from "../src/api.js";
import { parsePhoto, PHOTO_MAX } from "../src/profile_api.js";
import { sign } from "../qa/walk/sign.mjs";

let env;
before(async () => { await platform(); }); after(async () => { await disposePlatform(); });
beforeEach(async () => { env = await makeEnv(); await resetDb(env.DB); env.MINIAPP_PUBLIC = "true"; env.PROFILE_V2 = "true"; env.PROFILE_PHOTO = "admin"; });
const call = async (id, path, body) => {
  const r = await handleApi(new Request("https://x" + path, { method: body ? "POST" : "GET", headers: { "x-telegram-init-data": sign(id, env.BOT_TOKEN), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, path);
  return r;
};
const jpeg = (n = 1000) => { const b = new Uint8Array(n); b[0] = 0xff; b[1] = 0xd8; return "data:image/jpeg;base64," + Buffer.from(b).toString("base64"); };

test("profile photo: flag admin-only in wrangler, /me, endpoints 404 for others", async () => {
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /^PROFILE_PHOTO = "true"/m);
  assert.equal((await (await call(ADMIN, "/api/app/me")).json()).profile_photo, true);
  assert.equal((await (await call(4343, "/api/app/me")).json()).profile_photo, false, "admin mode gate");
  assert.equal((await call(4343, "/api/app/profile/photo")).status, 404);
  assert.equal((await call(4343, "/api/app/profile/photo", { data: jpeg() })).status, 404);
});

test("profile photo: validation", () => {
  assert.equal(parsePhoto("data:image/png;base64,AAAA").error, "format");
  assert.equal(parsePhoto("data:image/jpeg;base64," + Buffer.from(new Uint8Array(500)).toString("base64")).error, "format");
  assert.equal(parsePhoto(jpeg(PHOTO_MAX + 1)).error, "too_big");
  assert.ok(parsePhoto(jpeg(5000)).bytes);
});

test("profile photo: upload → served, reset → Telegram photo via server proxy (token not leaked), delete clears", async () => {
  const seen = [];
  env.__fetch = async (url, init) => { url = String(url); seen.push(url);
    if (url.endsWith("/getUserProfilePhotos")) return Response.json({ ok: true, result: { total_count: 1, photos: [[{ file_id: "s", width: 160 }, { file_id: "m", width: 320 }]] } });
    if (url.endsWith("/getFile")) return Response.json({ ok: true, result: { file_path: "photos/a.jpg" } });
    if (url.includes("/file/bot")) return new Response(new Uint8Array([0xff, 0xd8, 9, 9]), { headers: { "content-type": "image/jpeg" } });
    return new Response("x", { status: 404 }); };
  await signup(env, fakeNet(), ADMIN, { extras: false });
  const up = await call(ADMIN, "/api/app/profile/photo", { data: jpeg(3000) });
  assert.equal(up.status, 200);
  assert.equal((await (await call(ADMIN, "/api/app/profile")).json()).photo_custom, true);
  const g = await call(ADMIN, "/api/app/profile/photo");
  assert.equal(g.headers.get("content-type"), "image/jpeg"); assert.equal((await g.arrayBuffer()).byteLength, 3000);
  assert.equal((await call(ADMIN, "/api/app/profile/photo", { data: jpeg(PHOTO_MAX + 10) })).status, 413);
  assert.equal((await call(ADMIN, "/api/app/profile/photo/reset", {})).status, 200);
  const t = await call(ADMIN, "/api/app/profile/photo");
  assert.equal(t.status, 200); const body = new Uint8Array(await t.arrayBuffer()); assert.equal(body[0], 0xff);
  assert.ok(seen.some((u) => u.includes("photos/a.jpg")));
  assert.ok(![...t.headers.values()].join(" ").includes(env.BOT_TOKEN));
  await call(ADMIN, "/api/app/profile/photo", { data: jpeg(3000) });
  await new Store(env.DB).deleteUser(ADMIN);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) n FROM avatars").first("n"), 0);
});

test("profile photo: bundle has upload sheet, resize, reset, cbar avatar fix", async () => {
  const { APP_HTML } = await import("../src/app_assets.js");
  for (const s of ["pvPhotoSheet", "profile/photo/reset", "image/jpeg", "Rasm yuklash", "Use my Telegram photo", "#cbar .pav{display:block;flex:0 0 30px", ".locw{min-width:0"]) assert.ok(APP_HTML.includes(s), s);
});
