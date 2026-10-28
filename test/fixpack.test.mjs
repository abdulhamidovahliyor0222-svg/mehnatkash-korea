// Regression tests for the 2026-10-28 audit fix pack: F-01 admin secret, F-02 app rate limit, F-03 radius,
// F-04 visa filter, F-05 complete /delete, F-06 test runner, F-08 CSP. Local miniflare D1 only — no deploy.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import worker, { CSP } from "../src/index.js";
import { handleApi, rateLimit } from "../src/api.js";
import { Store } from "../src/store.js";
import { visaFits } from "../src/core/match.js";
import { RADIUS_CHOICES, normRadius } from "../src/config.js";
import { makeEnv, resetDb, disposePlatform, SECRET } from "./helpers.mjs";

after(disposePlatform);   // close the miniflare proxy or the test process never exits

const root = new URL("../", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), "utf8");
const TOK = "123:TEST";
const sign = (tok, id) => {
  const p = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) };
  const dcs = Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join("\n");
  const sec = crypto.createHmac("sha256", "WebAppData").update(tok).digest();
  return new URLSearchParams({ ...p, hash: crypto.createHmac("sha256", sec).update(dcs).digest("hex") }).toString();
};
const req = (path, uid, init = {}) => new Request(`https://x${path}`, { ...init, headers: { "x-telegram-init-data": sign(TOK, uid), ...(init.headers || {}) } });
const n = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).first())?.n ?? 0;

test("F-06: npm test runs the suite through a glob (Node 24)", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts.test, /node --test test\/\*\.test\.mjs/);
  assert.match(pkg.scripts["test:watch"], /--watch/);
  assert.match(pkg.engines.node, />=20/);
  const dep = read("deploy.sh");
  assert.match(dep, /node --test test\/\*\.test\.mjs/);
  assert.ok(!/node --test test\/(\s|$)/.test(dep), "deploy.sh must not pass the bare directory");
  const files = fs.readdirSync(new URL("test/", root)).filter((f) => f.endsWith(".test.mjs"));
  assert.ok(files.length >= 15, `glob resolves to ${files.length} test files`);
});

test("F-01: /admin/* and deep /health need ADMIN_SECRET; the webhook still uses WEBHOOK_SECRET", async () => {
  const ADMIN = "admin-secret-for-tests";
  const env = await makeEnv({ ADMIN_SECRET: ADMIN });
  await resetDb(env.DB);
  const post = (headers, e = env, path = "/admin/nope") => worker.fetch(new Request(`https://x${path}`, { method: "POST", headers }), e, { waitUntil() {} });
  assert.equal((await post({ "x-admin-secret": SECRET })).status, 403, "the old shared key no longer unlocks admin");
  assert.equal((await post({ "x-admin-secret": "wrong" })).status, 403);
  assert.equal((await post({})).status, 403);
  assert.equal((await post({ "x-admin-secret": ADMIN })).status, 404, "authorised → reaches the router");
  assert.equal((await post({ "x-admin-secret": ADMIN }, { ...env, ADMIN_SECRET: undefined })).status, 403, "unset ADMIN_SECRET denies");
  const health = async (h) => (await worker.fetch(new Request("https://x/health", { headers: h }), env, { waitUntil() {} })).json();
  assert.equal((await health({})).stats, undefined, "public /health stays slim");
  assert.equal((await health({ "x-admin-secret": SECRET })).stats, undefined, "webhook secret does not unlock stats");
  const deep = await health({ "x-admin-secret": ADMIN });
  assert.ok(deep.stats && typeof deep.stats.users === "number", "admin secret gets the deep payload");
  // Webhook gate: only WEBHOOK_SECRET passes; a malformed body then stops at the parser without running a handler.
  const hook = (h, body = "{}") => worker.fetch(new Request("https://x/telegram", { method: "POST", headers: { "content-type": "application/json", ...h }, body }), env, { waitUntil() {} });
  assert.equal((await hook({})).status, 403);
  assert.equal((await hook({ "x-telegram-bot-api-secret-token": ADMIN })).status, 403, "admin key is not a webhook token");
  assert.equal((await hook({ "x-telegram-bot-api-secret-token": SECRET }, "not-json")).status, 400, "correct secret reaches the parser");
});

test("F-04: VISA_RULES filter jobs (allowCats, needForeigner, student sectors)", () => {
  const job = (o) => ({ kind: "job", emp: "full", ...o });
  assert.equal(visaFits(job({ cat: "office", title: "사무 보조" }), "E-9"), false, "E-9 cannot take office work");
  assert.equal(visaFits(job({ cat: "factory", title: "공장 생산직", foreigner: 1 }), "E-9"), true, "E-9 factory, foreigner-targeted");
  assert.equal(visaFits(job({ cat: "factory", title: "공장 생산직", foreigner: 0 }), "E-9"), false, "E-9 needs a foreigner-targeted post");
  assert.equal(visaFits(job({ cat: "cafe", title: "카페 바리스타", emp: "part" }), "E-9"), true, "tier B stays open to every visa");
  assert.equal(visaFits(job({ cat: "construction", title: "건설 현장 보조" }), "D-2"), false, "D-2 barred from construction");
  assert.equal(visaFits({ kind: "volunteer", title: "공원 청소 봉사" }, "E-9"), true, "volunteering is open to every visa");
  assert.equal(visaFits(job({ cat: "office", title: "사무 보조", visa_only: 1 }), "F-5"), true);
  assert.equal(visaFits(job({ cat: "office", title: "사무 보조", visa_only: 1 }), "E-9"), false, "F-only post");
});

test("F-04: /api/app/list applies the visa filter end to end", async () => {
  const env = await makeEnv({ MINIAPP_PUBLIC: "true" });
  const db = env.DB;
  await resetDb(db);
  const t = Math.floor(Date.now() / 1000);
  const add = (id, cat, title, foreigner = null) => db.prepare("INSERT INTO listings (id, source, kind, cat, title, company, place, prov, emp, foreigner, url, first_seen, last_seen) VALUES (?, 'test', 'job', ?, ?, 'Test Co', 'Busan', 'busan', 'full', ?, 'https://example.com/x', ?, ?)").bind(id, cat, title, foreigner, t, t).run();
  await add("test:office", "office", "사무 보조");
  await add("test:factory", "factory", "공장 생산직", 1);
  const list = async (qs) => (await handleApi(req(`/api/app/list?kind=job${qs}`, 93001), env, "/api/app/list")).json();
  const e9 = await list("&visa=E-9");
  assert.deepEqual(e9.items.map((x) => x.id), ["test:factory"]);
  const all = await list("");
  assert.equal(all.items.length, 2, "no visa filter → both posts");
});

test("F-05: /delete removes entitlements, business listings, alerts and referral links", async () => {
  const env = await makeEnv();
  const db = env.DB;
  await resetDb(db);
  const store = new Store(db);
  const uid = 94101, other = 94102;
  await store.createUser(uid, "uz");
  await store.createUser(other, "uz");
  await db.prepare("UPDATE users SET ref = ? WHERE id = ?").bind(uid, other).run();
  await db.prepare("INSERT INTO reminders (user_id,item,due,label) VALUES (?,?,?,?)").bind(uid, "topik", "2099-01-01", "x").run();
  await db.prepare("INSERT INTO saved (user_id,q,label,ts) VALUES (?,?,?,?)").bind(uid, "{}", "search", 1).run();
  await db.prepare("INSERT INTO entitlements (user_id,plan,until,credits) VALUES (?,?,?,?)").bind(uid, "premium", 1, 5).run();
  await db.prepare("INSERT INTO avatars (user_id,img,ts) VALUES (?,?,?)").bind(uid, "aGk=", 1).run();
  await db.prepare("INSERT INTO waitlist (user_id,product,ts) VALUES (?,?,?)").bind(uid, "premium", 1).run();
  await db.prepare("INSERT INTO bookings (user_id,topic,ts) VALUES (?,?,?)").bind(uid, "cv", 1).run();
  await db.prepare("INSERT INTO relay (admin_msg_id,user_id,ts) VALUES (?,?,?)").bind(1, uid, 1).run();
  await db.prepare("INSERT INTO reports (listing_id,user_id,reason,ts) VALUES (?,?,?,?)").bind("l1", uid, "x", 1).run();
  const mine = (await db.prepare("INSERT INTO biz (cat,name,status,user_id,ts) VALUES (?,?,?,?,?) RETURNING id").bind("food", "Mine", "live", uid, 1).first()).id;
  await db.prepare("INSERT INTO biz_x (id,links,logo) VALUES (?,?,?)").bind(mine, "{}", "x").run();
  const keep = (await db.prepare("INSERT INTO biz (cat,name,status,user_id,ts) VALUES (?,?,?,?,?) RETURNING id").bind("food", "Keep", "live", other, 1).first()).id;
  await store.kvSet(`u:${uid}:pending`, { kind: "job" });
  await store.hit(`x:${uid}`, 60);

  await store.deleteUser(uid);

  for (const [tbl, col] of [["users", "id"], ["reminders", "user_id"], ["saved", "user_id"], ["entitlements", "user_id"], ["avatars", "user_id"],
    ["waitlist", "user_id"], ["bookings", "user_id"], ["relay", "user_id"], ["reports", "user_id"], ["biz", "user_id"]])
    assert.equal(await n(db, `SELECT COUNT(*) n FROM ${tbl} WHERE ${col} = ?`, uid), 0, `${tbl} cleared`);
  assert.equal(await n(db, "SELECT COUNT(*) n FROM biz_x WHERE id = ?", mine), 0, "biz_x cleared");
  assert.equal(await n(db, "SELECT COUNT(*) n FROM biz WHERE id = ?", keep), 1, "another user's listing survives");
  assert.equal(await n(db, "SELECT COUNT(*) n FROM users WHERE id = ?", other), 1);
  assert.equal((await store.user(other)).ref, null, "incoming referral link cleared");
  assert.equal(await n(db, "SELECT COUNT(*) n FROM kv WHERE key = ?", `u:${uid}:pending`), 0);
  assert.equal(await n(db, "SELECT COUNT(*) n FROM counters WHERE key = ?", `x:${uid}`), 0);
  assert.equal(await store.user(uid), null);
});

test("F-02: /api/app/* is rate limited per user and by the daily free-plan cap", async () => {
  const env = await makeEnv({ MINIAPP_PUBLIC: "true", APP_RATE_LIMIT: "2" });
  const db = env.DB;
  await resetDb(db);
  const store = new Store(db);
  const lim = { APP_RATE_LIMIT: "3" };
  assert.deepEqual([await rateLimit(store, 51, lim), await rateLimit(store, 51, lim), await rateLimit(store, 51, lim)], [0, 0, 0]);
  assert.equal(await rateLimit(store, 51, lim), 60, "4th call in the window waits");
  assert.equal(await rateLimit(store, 52, lim), 0, "other users are unaffected");

  await resetDb(db);
  const me = (uid, e = env) => handleApi(req("/api/app/me", uid), e, "/api/app/me");
  assert.equal((await me(61)).status, 200);
  assert.equal((await me(61)).status, 200);
  const blocked = await me(61);
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, "rate_limited");
  assert.ok(+blocked.headers.get("retry-after") > 0);
  assert.match(blocked.headers.get("cache-control"), /no-store/);
  assert.equal((await me(62)).status, 200, "per-user, not global");

  await resetDb(db);
  const day = { ...env, APP_RATE_DAY: "1" };
  assert.equal((await me(71, day)).status, 200);
  assert.equal((await me(72, day)).status, 429, "global daily cap");
});

test("F-03: one radius vocabulary (10/30/50) across schema, store, API and UI", async () => {
  assert.deepEqual(RADIUS_CHOICES, [10, 30, 50]);
  assert.equal(normRadius(15), 30);
  assert.equal(normRadius(10), 10);
  assert.equal(normRadius("50"), 50);
  assert.equal(normRadius(undefined), 30);
  assert.equal(normRadius(999), 30);
  assert.match(read("schema.sql"), /radius INTEGER NOT NULL DEFAULT 30/);
  assert.match(read("src/schema.js"), /radius INTEGER NOT NULL DEFAULT 30/);
  for (const f of ["src/api.js", "src/profile_api.js", "src/ui/signup.js"]) {
    assert.match(read(f), /RADIUS_CHOICES/, `${f} uses the shared list`);
    assert.ok(!/\[10, 15, 50\]|\[10, 30, 50\]/.test(read(f)), `${f} has no private copy`);
  }
  assert.ok(!/\[10, 30, 50\]/.test(read("src/ui/sections.js")), "sections.js re-exports the shared list");

  const env = await makeEnv();
  const db = env.DB;
  await resetDb(db);
  const store = new Store(db);
  assert.equal((await store.createUser(95001, "uz")).radius, 30, "new user default");
  await db.prepare("INSERT INTO users (id, lang, radius) VALUES (?, 'uz', 15)").bind(95002).run();
  assert.equal((await store.user(95002)).radius, 30, "legacy 15 reads as 30");
  await db.prepare("UPDATE users SET radius = 15 WHERE id = ?").bind(95001).run();
  const bad = await handleApi(req("/api/profile", 95001, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ radius: 15 }) }), env, "/api/profile");
  assert.equal((await bad.json()).profile.radius, 30, "15 is not accepted, stored value normalises");
  const good = await handleApi(req("/api/profile", 95001, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ radius: 50 }) }), env, "/api/profile");
  assert.equal((await good.json()).profile.radius, 50);
  assert.equal((await db.prepare("SELECT radius FROM users WHERE id = ?").bind(95001).first()).radius, 50);
});

test("F-08: Mini App HTML carries a CSP and hardening headers", async () => {
  const env = { PUBLIC_URL: "https://x" };
  for (const p of ["/app", "/app/halal/"]) {
    const r = await worker.fetch(new Request(`https://x${p}`), env, { waitUntil() {} });
    assert.equal(r.status, 200, p);
    const csp = r.headers.get("content-security-policy");
    assert.ok(csp, `${p} has a CSP`);
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors/);
    assert.match(csp, /object-src 'none'/);
    assert.ok(!/unsafe-eval/.test(csp), "no unsafe-eval");
    assert.match(csp, /script-src[^;]*https:\/\/telegram\.org/);
    assert.match(csp, /style-src[^;]*https:\/\/fonts\.googleapis\.com/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  }
  assert.match(CSP, /unpkg\.com/, "Leaflet CDN allowed for the halal map");
});
