import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, send, tap, raw, signup, lastButtons, lastText, nextUid, ADMIN } from "./helpers.mjs";
import { Store } from "../src/store.js";
import { parseKhire } from "../src/sources/khire.js";
import { parseWork24 } from "../src/sources/work24.js";
import { sendDigest, scheduled, runTask, collectTasks } from "../src/collect.js";
import { Telegram } from "../src/telegram.js";
import { encodeJobId } from "../src/ui/cards.js";
import { tierOf } from "../src/classify.js";
import worker from "../src/index.js";

let env, net, store;
before(async () => { await platform(); });
after(async () => { await disposePlatform(); });
beforeEach(async () => {
  env = await makeEnv(); net = fakeNet();
  await resetDb(env.DB); store = new Store(env.DB);
  const now = new Date();
  const rows = [...parseKhire(readFileSync(new URL("./fixtures/khire_busan.html", import.meta.url), "utf8"), "busan", { now }),
    ...parseWork24(readFileSync(new URL("./fixtures/work24_busan.html", import.meta.url), "utf8"))];
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  for (const r of rows) { r.posted = today; if (r.deadline && r.deadline < today) r.deadline = null; }
  await store.upsertListings(rows);
});

test("signup: lang → visa 1/2 (privacy+scam note, implicit consent) → loc/prov/district → radius 2/2 → results (transcript)", async () => {
  const id = nextUid(), log = [];
  const head = () => { const m = lastText(net).match(/Step \d\/\d|Check your profile|Done! Here are jobs/); return m ? m[0] : lastText(net).split("\n")[0].slice(0, 40); };
  const step = async (label, fn) => { await fn(); const u = await store.user(id); log.push(`${label.padEnd(22)} → step=${String(u?.step).padEnd(9)} | ${head()}`); return u; };
  await step("/start", () => send(env, net, id, "/start"));
  assert.ok(lastButtons(net).includes("s:lang:uz") && lastButtons(net).includes("s:lang:uz_cyrl"));
  let u = await step("tap s:lang:en", () => tap(env, net, id, "s:lang:en"));
  assert.equal(u.step, "visa"); assert.ok(u.consent_at > 0, "implicit consent");
  const vt = lastText(net);
  assert.match(vt, /Step 1\/2/); assert.match(vt, /🔒/); assert.match(vt, /\/delete/); assert.match(vt, /🚨/); assert.match(vt, /By continuing you agree/);
  assert.ok(vt.length < 1024, `caption fits (${vt.length})`);
  assert.ok(!lastButtons(net).includes("s:visa:skip"), "visa is required");
  assert.ok(!lastButtons(net).some((b) => b.startsWith("s:consent:")));
  u = await step("tap s:visa:E-9", () => tap(env, net, id, "s:visa:E-9"));
  assert.equal(u.step, "loc"); assert.match(lastText(net), /Step 2\/2/);
  u = await step("tap s:loc:pick", () => tap(env, net, id, "s:loc:pick")); assert.equal(u.step, "prov"); assert.match(lastText(net), /Step 2\/2/);
  u = await step("tap s:prov:busan", () => tap(env, net, id, "s:prov:busan")); assert.equal(u.step, "district");
  u = await step("tap s:district:26350", () => tap(env, net, id, "s:district:26350")); assert.equal(u.step, "radius"); assert.match(lastText(net), /Step 2\/2/);
  net.clear();
  u = await step("tap s:radius:30", () => tap(env, net, id, "s:radius:30"));
  console.log("FRESH SIGNUP TRANSCRIPT\n" + log.join("\n"));
  assert.deepEqual(log.map((l) => l.split("step=")[1].split(" ")[0]), ["lang", "visa", "loc", "prov", "district", "radius", "null"]);
  assert.equal(u.step, null); assert.equal(u.visa, "E-9"); assert.equal(u.code, "26350"); assert.equal(u.radius, 30); assert.equal(u.age, null);
  const sent = net.calls("sendMessage").map((c) => c.params.text).join("\n");
  assert.match(sent, /Done! Here are jobs/); assert.match(sent, /🛂 E-9 · 📍/); assert.match(sent, /30 km/);
  for (const k of ["consent", "age", "gender", "nat", "langs", "korean", "edu", "exp"]) assert.ok(!net.tg.some((c) => JSON.stringify(c.params).includes(`s:${k}:`)), `no ${k} step`);
  assert.ok(net.calls("sendMessage").some((c) => c.params.reply_markup?.keyboard?.flat().length === 6 && c.params.reply_markup.is_persistent));
  assert.match(lastText(net), /<\/b> · \d+/);
  await tap(env, net, id, "m:profile");
  assert.match(lastText(net), /Complete your profile/);
});

test("users stuck on the old consent step move to visa with implicit consent", async () => {
  for (const how of ["start", "button"]) {
    const id = nextUid();
    await send(env, net, id, "/start"); await tap(env, net, id, "s:lang:en");
    await store.patchUser(id, { step: "consent", consent_at: null });
    if (how === "start") await send(env, net, id, "/start"); else await tap(env, net, id, "s:consent:yes");
    const u = await store.user(id); assert.equal(u.step, "visa", how); assert.ok(u.consent_at > 0, how);
  }
});

test("profile edit of removed fields returns to profile; langs→korean and edu→major chains kept", async () => {
  const id = nextUid(); await signup(env, net, id, { extras: false });
  await tap(env, net, id, "pe"); await tap(env, net, id, "e:age"); await send(env, net, id, "31");
  assert.equal((await store.user(id)).age, 31); assert.equal((await store.user(id)).step, null); assert.match(lastText(net), /Profile|👤/);
  await tap(env, net, id, "pe"); await tap(env, net, id, "e:langs"); await tap(env, net, id, "s:langs:t.en"); await tap(env, net, id, "s:langs:done");
  assert.equal((await store.user(id)).step, "korean"); await tap(env, net, id, "s:korean:4");
  const u = await store.user(id); assert.equal(u.korean, "4"); assert.equal(u.step, null);
  await tap(env, net, id, "pe"); await tap(env, net, id, "e:edu"); await tap(env, net, id, "s:edu:bachelor");
  assert.equal((await store.user(id)).edu, "bachelor"); assert.equal((await store.user(id)).step, null);
});

test("existing users mid-signup on a removed step are routed to the next valid step", async () => {
  const id = nextUid();
  await send(env, net, id, "/start"); await tap(env, net, id, "s:lang:en");
  await store.patchUser(id, { step: "gender" });
  await send(env, net, id, "/start");
  assert.equal((await store.user(id)).step, "visa"); assert.match(lastText(net), /Step 1\/2/);
  await store.patchUser(id, { step: "exp", visa: "D-2" });
  await tap(env, net, id, "s:exp:done");   // old button from a removed step
  assert.equal((await store.user(id)).step, "loc");
  await store.patchUser(id, { step: "age" });
  await send(env, net, id, "25");          // typed age on the old step still advances
  assert.equal((await store.user(id)).step, "loc");
});

test("stale buttons re-render the current step; cancel during signup erases data", async () => {
  const id = nextUid();
  await send(env, net, id, "/start"); await tap(env, net, id, "s:lang:en");
  net.clear();
  await tap(env, net, id, "s:radius:30");
  assert.match(net.last("answerCallbackQuery").params.text, /out of date/);
  assert.match(lastText(net), /Step 1\/2/);
  await tap(env, net, id, "m:jobs");
  assert.match(lastText(net), /Step 1\/2/);
  await tap(env, net, id, "s:cancel:visa");
  assert.equal(await store.user(id), null);
});

test("every callback is answered", async () => {
  const id = nextUid(); await signup(env, net, id);
  for (const d of ["m:home", "m:more", "m:jobs", "j:cafe", "pg:1", "so:b", "m:intern", "i:en", "m:vol", "m:social", "m:schol", "m:exams", "x:topik", "x:kiip", "x:eps", "fh:topik",
    "m:dl", "m:pf", "m:studio", "m:profile", "m:prefs", "pf:c", "m:set", "m:pm", "m:help", "m:safety", "m:saved", "m:invite", "m:lang", "noop", "zz:bad"]) {
    net.clear();
    await tap(env, net, id, d);
    assert.equal(net.calls("answerCallbackQuery").length, 1, d);
    for (const c of net.tg) if (c.params.reply_markup?.inline_keyboard) for (const b of c.params.reply_markup.inline_keyboard.flat()) if (b.callback_data) assert.ok(new TextEncoder().encode(b.callback_data).length <= 64, b.callback_data);
  }
});

test("visa-first results: D-2 student never sees factory/construction; cards show source, apply, report, share", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "D-2" });
  await tap(env, net, id, "j:best:nw");
  const st = await store.kvGet(`u:${id}:res`);
  assert.ok(st.items.length > 0);
  for (const [lid] of st.items) { const l = await store.listing(lid); assert.ok(!["factory", "construction"].includes(l.cat), l.title); if (tierOf(l) !== "B") assert.notEqual(l.emp, "full"); }
  const txt = lastText(net);
  assert.match(txt, /1345/);
  const b = lastButtons(net);
  const jobs = b.filter((x) => x.startsWith("job_")); assert.ok(jobs.length >= 1 && jobs.length <= 6, `items per page ${jobs.length}`);
  await tap(env, net, id, jobs[0]);
  const d = lastButtons(net), dt = lastText(net);
  assert.ok(d.some((x) => /^apl_.+_1$/.test(x)) && d.some((x) => x.startsWith("rp:")) && d.some((x) => x.startsWith("fv:")) && d.some((x) => x.startsWith("https://")));
  assert.match(dt, /1345/);
});

test("free-text search in Cyrillic and Uzbek parses into filters", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  await send(env, net, id, "Пусан кафе");
  assert.ok(net.texts().some((x) => /Café|Кафе|Kafe/i.test(x)));
  const st = await store.kvGet(`u:${id}:res`);
  assert.equal(st.q.cat, "cafe"); assert.equal(st.q.place.prov, "busan");
});

test("report: auto-hides after 3 reports and pings the admin inbox", async () => {
  const lid = (await store.db.prepare("SELECT id FROM listings LIMIT 1").first()).id;
  for (let i = 0; i < 3; i++) { const id = nextUid(); await signup(env, net, id); await tap(env, net, id, `rr:s:${encodeJobId(lid)}`); }
  const l = await store.listing(lid);
  assert.equal(l.reports, 3); assert.equal(l.hidden, 1);
  assert.ok(net.calls("sendMessage").some((c) => String(c.params.chat_id) === String(ADMIN) && /AUTO-HIDDEN/.test(c.params.text)));
});

test("rate limiting drops floods", async () => {
  const id = nextUid(); await signup(env, net, id);
  net.clear();
  for (let i = 0; i < 45; i++) await tap(env, net, id, "noop");
  assert.ok(net.calls("answerCallbackQuery").some((c) => /Too fast/.test(c.params.text || "")));
});

test("payments disabled: waitlist only, no invoices, pre-checkout refused", async () => {
  env.PREMIUM_UI_ENABLED = "true";
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "m:pm");
  assert.match(lastText(net), /Coming soon/); assert.ok(lastButtons(net).includes("pm:wait")); assert.ok(!lastButtons(net).some((b) => b.startsWith("pm:buy")));
  await tap(env, net, id, "pm:buy:premium_30");
  assert.equal(net.calls("sendInvoice").length, 0);
  await tap(env, net, id, "pm:wait");
  assert.equal((await store.stats()).waitlist, 1);
  await raw(env, net, { pre_checkout_query: { id: "pc1", from: { id }, currency: "XTR", total_amount: 250, invoice_payload: `premium_30:${id}` } });
  assert.equal(net.last("answerPreCheckoutQuery").params.ok, false);
  delete env.PREMIUM_UI_ENABLED;
});

test("payments enabled: Stars invoice (XTR, empty provider_token) → entitlement", async () => {
  env.PAYMENTS_ENABLED = "true";
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "pm:buy:premium_30");
  const inv = net.last("sendInvoice").params;
  assert.equal(inv.currency, "XTR"); assert.equal(inv.provider_token, ""); assert.equal(inv.prices[0].amount, 250);
  await raw(env, net, { pre_checkout_query: { id: "pc2", from: { id }, currency: "XTR", total_amount: 250, invoice_payload: inv.payload } });
  assert.equal(net.last("answerPreCheckoutQuery").params.ok, true);
  await raw(env, net, { message: { message_id: 5, from: { id, is_bot: false, first_name: "T" }, chat: { id, type: "private" }, successful_payment: { currency: "XTR", total_amount: 250, invoice_payload: inv.payload, telegram_payment_charge_id: "ch_1" } } });
  assert.equal((await store.entitlement(id)).premium, true);
  await send(env, net, ADMIN, `/refund ${id} ch_1`);
  assert.equal(net.last("refundStarPayment").params.telegram_payment_charge_id, "ch_1");
  assert.equal((await store.entitlement(id)).premium, false);
});

test("job-search consulting is never charged (Employment Security Act)", async () => {
  env.PAYMENTS_ENABLED = "true";
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "bk:start"); await tap(env, net, id, "bk:t:job"); await tap(env, net, id, "bk:m:online"); await tap(env, net, id, "bk:l:uz");
  await send(env, net, id, "Busan"); await send(env, net, id, "Sat 14:00");
  assert.equal(net.calls("sendInvoice").length, 0);
  assert.match(lastText(net), /free/);
});

test("talk to admin (free while Premium UI is hidden) relays; admin reply goes back", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "pm:talk");
  await send(env, net, id, "Hello admin");
  const head = net.calls("sendMessage").find((c) => String(c.params.chat_id) === String(ADMIN));
  assert.ok(head && net.calls("copyMessage").length === 1);
  const headId = (await store.db.prepare("SELECT admin_msg_id FROM relay WHERE user_id = ? ORDER BY admin_msg_id LIMIT 1").bind(id).first()).admin_msg_id;
  net.clear();
  await send(env, net, ADMIN, "Hi from Ali", { msg: { reply_to_message: { message_id: headId } } });
  assert.ok(net.calls("sendMessage").some((c) => c.params.chat_id === id && /Hi from Ali/.test(c.params.text)));
});

test("/admin is Ali-only", async () => {
  const id = nextUid(); await signup(env, net, id); net.clear();
  await send(env, net, id, "/admin");
  assert.ok(!net.texts().some((x) => /Mehnatkash Korea\n/.test(x) && /users/.test(x)));
  await send(env, net, ADMIN, "/admin");
  assert.ok(net.texts().some((x) => /users \d+/.test(x)));
});

test("AI drafts: quota per user per day, reply flagged as draft only", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "in:about"); await send(env, net, id, "I studied business in Tashkent, worked as a barista.");
  for (let i = 0; i < 20; i++) { await env.DB.prepare("DELETE FROM counters WHERE key LIKE 'rl:%'").run(); await tap(env, net, id, "ai:cv"); }
  assert.ok(net.calls("editMessageText").some((c) => /DRAFT/.test(c.params.text) && /Draft only/.test(c.params.text)));
  net.clear(); await tap(env, net, id, "ai:cv");
  assert.match(lastText(net), /free AI drafts\. Come back tomorrow/);
  const sys = env.AI.calls.find((c) => c.input.messages)?.input.messages[0].content;
  assert.match(sys, /DRAFT/); assert.match(sys, /English/);
});

test("image studio blocks document/ID prompts", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "in:style:banner"); await send(env, net, id, "my passport photo page");
  assert.match(lastText(net), /can’t make that/);
  await tap(env, net, id, "in:style:banner"); await send(env, net, id, "blue minimal");
  assert.equal(net.calls("sendPhoto").length, 1);
});

test("saved search + daily alerts include it", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  await tap(env, net, id, "j:best:nw");
  await tap(env, net, id, "sv:add");
  assert.equal((await store.savedOf(id)).length, 1);
  await store.db.prepare("UPDATE listings SET first_seen = ?").bind(Math.floor(Date.now() / 1000)).run();
  net.clear();
  const nineKst = Date.UTC(2026, 9, 20, 0, 1);   // 09:01 KST
  await store.kvSet("daily:2026-10-20", { prune: 1, rem: 1 });
  const r = await scheduled({ ...env }, nineKst, { fetchImpl: net.fetch });
  assert.match(r, /^alerts:/);
  assert.ok(net.calls("sendMessage").some((c) => c.params.chat_id === id && /new jobs/.test(c.params.text) && /⭐/.test(c.params.text)));
});

test("deadline tracker: ARC expiry stores only the date and schedules reminders", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "dl:t:arc");
  const future = new Date(Date.now() + 200 * 86400e3).toISOString().slice(0, 10);
  await send(env, net, id, future);
  assert.equal((await store.user(id)).arc_expiry, future);
  const n = (await store.db.prepare("SELECT COUNT(*) AS n FROM reminders WHERE user_id = ? AND item = 'arc'").bind(id).first()).n;
  assert.equal(n, 4);
  await tap(env, net, id, "dl:t:topik");
  assert.ok(await store.hasReminder(id, "topik"));
});

test("/delete erases everything", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "dl:t:kiip");
  await send(env, net, id, "/delete"); await tap(env, net, id, "st:delok");
  assert.equal(await store.user(id), null);
  assert.equal((await store.db.prepare("SELECT COUNT(*) AS n FROM reminders WHERE user_id = ?").bind(id).first()).n, 0);
});

test("deep links: job_ opens the listing, city_ scopes search", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  const lid = (await store.db.prepare("SELECT id FROM listings WHERE source = 'khire' LIMIT 1").first()).id;
  net.clear(); await send(env, net, id, `/start job_${encodeJobId(lid)}`);
  assert.match(lastText(net), /K-HIRE/);
  await send(env, net, id, "/start city_busan");
  assert.equal((await store.kvGet(`u:${id}:res`)).q.place.prov, "busan");
});

test("channel digest is OFF by default; when on but not admin it fails gracefully", async () => {
  const tg = new Telegram(env, net.fetch);
  assert.equal(await sendDigest(env, store, tg, "2026-10-19"), "disabled");
  assert.equal(net.calls("sendMessage").length, 0);
  await store.db.prepare("UPDATE listings SET first_seen = ?").bind(Math.floor(Date.now() / 1000)).run();
  net.failNext = { method: "sendMessage", code: 403, description: "Forbidden: bot is not a member of the channel chat" };
  assert.equal(await sendDigest({ ...env, CHANNEL_DIGEST_ENABLED: "true" }, store, tg, "2026-10-19"), "not_admin");
  const run = (await store.sourceRuns()).find((r) => r.source === "digest");
  assert.match(run.error, /not admin/);
});

test("groups: city-scoped /jobs, admin-only /city, scam links deleted when bot is admin", async () => {
  const g = -100123;
  await raw(env, net, { my_chat_member: { chat: { id: g, type: "supergroup" }, from: { id: 1 }, new_chat_member: { status: "administrator" } } });
  const gm = (text, uid = 55) => raw(env, net, { message: { message_id: Math.floor(Math.random() * 1e6), from: { id: uid, is_bot: false, first_name: "G" }, chat: { id: g, type: "supergroup" }, text } });
  net.memberStatus = "member";
  await gm("/city Busan");
  assert.match(lastText(net), /guruh adminlari/);   // groups default to Uzbek Latin
  net.memberStatus = "administrator";
  await gm("/city Busan");
  net.memberStatus = "member";
  await gm("/jobs");
  assert.match(lastText(net), /Pusan/);
  net.clear();
  await gm("Visa for sale! deposit first t.me/+abcdef");
  assert.equal(net.calls("deleteMessage").length, 1);
});

test("inline mode returns shareable articles", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  await raw(env, net, { inline_query: { id: "iq1", from: { id, language_code: "en" }, query: "Busan", offset: "" } });
  const a = net.last("answerInlineQuery").params;
  assert.ok(a.results.length > 0 && a.results[0].type === "article");
});

test("webhook rejects a wrong secret; /health is public; deep health needs ADMIN_SECRET", async () => {
  const ctx = { waitUntil() {} };
  const r = await worker.fetch(new Request("https://x/telegram", { method: "POST", body: "{}", headers: { "x-telegram-bot-api-secret-token": "nope" } }), env, ctx);
  assert.equal(r.status, 403);
  const h = await (await worker.fetch(new Request("https://x/health"), env, ctx)).json();
  assert.equal(h.ok, true); assert.equal(h.stats, undefined);
  // F-01: WEBHOOK_SECRET is no longer the admin key (it travels on every Telegram delivery).
  const old = await (await worker.fetch(new Request("https://x/health", { headers: { "x-admin-secret": env.WEBHOOK_SECRET } }), env, ctx)).json();
  assert.equal(old.stats, undefined, "webhook secret does not unlock the deep payload");
  const d = await (await worker.fetch(new Request("https://x/health", { headers: { "x-admin-secret": env.ADMIN_SECRET } }), env, ctx)).json();
  assert.ok(d.stats && d.keyed.saramin === "needs_key");
});

test("collector stores parsed listings and logs the run", async () => {
  const html = readFileSync(new URL("./fixtures/khire_busan.html", import.meta.url), "utf8");
  const r = await runTask(env, store, ["khire", "busan", 1], { fetchImpl: async (u, init) => { assert.match(init.headers["user-agent"], /MehnatkashKoreaBot/); return new Response(html); } });
  assert.equal(r.ok, true); assert.equal(r.n, 50);
  assert.equal((await store.sourceRuns()).find((x) => x.source === "khire").n, 50);
  assert.ok(collectTasks(env).length >= 40);
});

test("signup with every optional step skipped completes (no loop back to language)", async () => {
  const id = nextUid();
  await send(env, net, id, "/start");
  for (const d of ["s:lang:ru", "s:consent:yes", "s:age:skip", "s:gender:skip", "s:nat:skip", "s:langs:done", "s:korean:1", "s:edu:skip", "s:visa:E-9", "s:exp:skip", "s:loc:skip", "s:radius:15", "s:summary:ok"]) await tap(env, net, id, d);
  const u = await store.user(id);
  assert.ok(u.consent_at && u.visa === "E-9");
  assert.ok(!["lang", "consent"].includes(u.step), `step ${u.step}`);
  await tap(env, net, id, "j:best");
  assert.doesNotMatch(lastText(net), /Choose your language|Выберите язык/);
});

test("nationwide category search filters in SQL; empty sections offer re-query buttons and links", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  await tap(env, net, id, "j:best:nw");
  const st = await store.kvGet(`u:${id}:res`);
  const cat = (await store.listing(st.items[0][0])).cat;
  await tap(env, net, id, `j:${cat}:nw`);
  const st2 = await store.kvGet(`u:${id}:res`);
  assert.ok(st2.items.length > 0);
  for (const [lid] of st2.items) assert.equal((await store.listing(lid)).cat, cat);
  // An internship search on this fixture set is empty: never a dead end.
  await tap(env, net, id, "j:intern");
  const txt = lastText(net), b = lastButtons(net);
  if (/found: 0|0 found|: 0\b/.test(txt)) {
    assert.match(txt, /href=/);
    assert.ok(b.some((x) => x.startsWith("rq:")) || b.some((x) => x.startsWith("sv:")), b.join(","));
  }
  const n = net.tg.length;
  await tap(env, net, id, "rq:nw");
  assert.ok(net.tg.length > n);
  assert.doesNotMatch(lastText(net), /💼 <b>🇰🇷/);
});

import { parseVol, parseFestivals } from "../src/sources/datagokr.js";
import { searchListings } from "../src/core/search.js";
const loadPublic = async () => {
  const now = Date.now();
  const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));
  const vol = parseVol(fx("v1365_busan.json"), { arg: "busan", now: Date.parse("2026-10-19T03:00:00Z") });
  const fest = parseFestivals(fx("tour_festivals.json"), { now: Date.parse("2026-10-19T03:00:00Z") });
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  for (const r of [...vol, ...fest]) { if (r.deadline && r.deadline < today) r.deadline = null; }
  await store.upsertListings([...vol, ...fest]);
  return { vol, fest };
};

test("volunteering + social sections show live 1365 / VisitKorea items near the user", async () => {
  await loadPublic();
  const id = nextUid(); await signup(env, net, id, { visa: "D-2" });
  await tap(env, net, id, "m:vol");
  assert.match(lastText(net), /1365/); assert.ok((lastText(net).match(/href=/g) || []).length >= 3);
  await tap(env, net, id, "m:social");
  assert.ok(lastButtons(net).some((b) => b.startsWith("so3:festival")));
  await tap(env, net, id, "so3:festival");
  const st = await store.kvGet(`u:${id}:res`);
  assert.ok(st.items.length > 0, "festivals within 50 km of Busan");
  for (const [lid] of st.items) assert.equal((await store.listing(lid)).kind, "social");
});

test("keyword search reaches every listing, ranks title matches first, and caches hot queries", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  const u = await store.user(id);
  const all = (await env.DB.prepare("SELECT title FROM listings WHERE kind='job'").all()).results;
  const word = ["주방", "조리", "생산", "포장", "용접", "카페"].find((w) => all.some((r) => r.title.includes(w)));
  assert.ok(word, "fixture has a common Korean job word");
  const terms = [{ k: word, any: [word] }];
  let reads = 0; const orig = store.candidates.bind(store); store.candidates = (q) => { reads++; return orig(q); };
  const r1 = await searchListings(store, u, { kind: "job", nationwide: true, terms });
  const r2 = await searchListings(store, u, { kind: "job", nationwide: true, terms });
  assert.ok(r1.length > 0 && r1[0].l.title.includes(word));
  assert.ok(r1[0].why.some(([k]) => k === "why_words"));
  assert.equal(reads, 1, "second identical query served from the hot-query cache");
  assert.equal(r2.length, r1.length);
});

test("inline search: synonyms + typos, 10 per page with next_offset", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", edu: "bachelor" });
  await raw(env, net, { inline_query: { id: "iq2", from: { id, language_code: "ru" }, query: "работа Пусан", offset: "" } });
  const a = net.last("answerInlineQuery").params;
  assert.ok(a.results.length > 0 && a.results.length <= 10);
  if (a.next_offset) {
    await raw(env, net, { inline_query: { id: "iq3", from: { id, language_code: "ru" }, query: "работа Пусан", offset: a.next_offset } });
    const b = net.last("answerInlineQuery").params;
    assert.ok(b.results.every((x) => !a.results.some((y) => y.id === x.id)), "page 2 has new items");
  }
  for (const s of ["kafe Pusan", "кафе Пусан", "cafe Busan", "Пусанда кафе", "oshxna Pusanda", "svarshik Pusan"]) {
    await send(env, net, id, s);
    const st = await store.kvGet(`u:${id}:res`);
    assert.equal(st.q.place?.prov, "busan", s);
  }
});

import { freeIntent } from "../src/bot.js";
test("free-form text: rules understand the examples; questions go to AI with the legal line", async () => {
  const want = {
    "coffee barista job in Seoul": { cat: "cafe", prov: "seoul" }, "coffee barista job in Busan": { cat: "cafe", prov: "busan" },
    "Pusanda oshxonada ish": { cat: "kitchen", prov: "busan" }, "работа на заводе в Ансане": { cat: "factory", prov: "gyeonggi", code: "41273" },
    "part-time cafe near me": { cat: "cafe", emp: "part", prov: null },
  };
  for (const [s, w] of Object.entries(want)) {
    const it = freeIntent(s); assert.equal(it.kind, "search", s);
    for (const [k, v] of Object.entries(w)) assert.equal(it.q[k] ?? null, v, `${s} → ${k}`);
  }
  for (const s of ["How do I get a part-time permit on D-2?", "TOPIK qachon?", "Как продлить визу?"]) assert.equal(freeIntent(s).kind, "question", s);
  assert.equal(freeIntent("salom").kind, "unclear");
  const id = nextUid(); await signup(env, net, id, { visa: "D-2" });
  await send(env, net, id, "coffee barista job in Busan");
  assert.ok(net.texts().some((x) => /Café|barista/i.test(x) && /Busan/.test(x)), "header shows what was understood");
  const st = await store.kvGet(`u:${id}:res`); assert.equal(st.q.cat, "cafe"); assert.equal(st.q.place.prov, "busan");
  assert.ok(lastButtons(net).some((b) => b.startsWith("rq:")), "filter-adjust buttons");
  await send(env, net, id, "How do I get a part-time permit on D-2?");
  assert.match(lastText(net), /Answer/); assert.match(lastText(net), /1345/);
  await send(env, net, id, "part-time cafe near me");
  assert.equal((await store.kvGet(`u:${id}:res`)).q.emp, "part");
});

test("apply panel: Apply opens the original post, drafts + translation + checklist (D-2 permit)", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "D-2" });
  await tap(env, net, id, "j:best:nw");
  const enc = lastButtons(net).find((b) => b.startsWith("job_")).slice(4);
  await tap(env, net, id, `apl_${enc}_1`);
  assert.match(lastText(net), /1\/4/); assert.ok(lastButtons(net).includes(`apl_${enc}_2`));
  await tap(env, net, id, `apl_${enc}_2`);
  const txt = lastText(net);
  assert.match(txt, /2\/4/); assert.match(txt, /ARC/); assert.match(txt, /시간제취업 허가/);
  await tap(env, net, id, `apl_${enc}_3`);
  const b = lastButtons(net);
  assert.ok(b.includes(`ai:tr:${enc}`) && b.includes(`ai:ms:${enc}`));
  await tap(env, net, id, `apl_${enc}_4`);
  assert.ok(lastButtons(net).some((x) => x.startsWith("https://")), "open original");
  assert.ok((await store.kvGet(`u:${id}:apps`)).length === 1);
  await tap(env, net, id, `ai:tr:${enc}`);
  assert.ok(net.tg.length > 0);
});

test("layout spec: home grid, ≤3 buttons/row, labels <20 chars (ru/uz/uz_cyrl), callback ≤64 bytes", async () => {
  const kbOf = () => [...net.tg].reverse().find((x) => x.params.reply_markup?.inline_keyboard).params.reply_markup.inline_keyboard;
  for (const lang of ["ru", "uz", "uz_cyrl", "en"]) {
    const id = nextUid(); await signup(env, net, id, { visa: "D-2", lang });
    await tap(env, net, id, "m:home");
    const home = kbOf();
    assert.deepEqual(home.map((r) => r.length), [2, 2, 2, 1, 2], "home 4×2 + 🍽 Halal food row (2026-10-20)");
    assert.deepEqual(home.flat().map((b) => b.callback_data), ["home_jobs", "home_intern", "home_schol", "home_vol", "home_exams", "home_ai", "m:halal", "home_profile", "home_lang"]);
    for (const d of ["m:home", "home_jobs", "j:best:nw", "flt_menu", "flt_pay", "home_profile", "pe", "m:saved"]) {
      await tap(env, net, id, d);
      for (const row of kbOf()) {
        assert.ok(row.length <= 3, `${lang} ${d} row ${row.length}`);
        for (const b of row) {
          assert.ok([...b.text].length <= 20, `${lang} ${d} label "${b.text}"`);
          if (b.callback_data) assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data);
        }
      }
    }
    await tap(env, net, id, "j:best:nw");
    const job = kbOf().flat().find((b) => b.callback_data?.startsWith("job_"));
    await tap(env, net, id, job.callback_data);
    const det = kbOf();
    assert.ok(det.length === 3 && det.every((r) => r.length <= 3));
    const txt = lastText(net);
    const words = txt.replace(/<[^>]+>/g, " ").split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
    assert.ok(words <= 110, `${lang} detail words ${words}`);
  }
});

test("AI drafts: placeholder is always edited — draft on success, Retry on hang (form helper, apply msg, romanize)", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "D-2", lang: "uz" });
  const edits = () => net.calls("editMessageText");
  net.clear();
  await tap(env, net, id, "ai:fs:topik");
  assert.match(edits().at(-1).params.text, /DRAFT: Salom/);
  const saved = env.AI, savedT = env.AI_TIMEOUT_MS;
  env.AI = { calls: [], run: () => new Promise(() => {}) }; env.AI_TIMEOUT_MS = "3200";
  try {
    for (const d of ["ai:fs:topik", "ai:fa:topik"]) {
      net.clear(); await tap(env, net, id, d);
      const e = edits().at(-1);
      assert.ok(e, `${d} placeholder edited`); assert.match(e.params.text, /AI/);
      assert.ok(e.params.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === d), `${d} retry`);
    }
    await tap(env, net, id, "fh:topik");
    for (const k of ["fh_name", "fh_answers", "fh_steps"]) for (const l of ["en", "uz", "uz_cyrl", "ru"]) {
      const { t } = await import("../src/i18n.js"); assert.ok([...t(l, k)].length < 20, `${l} ${k}`);
    }
    // a pending name step never traps: Menu exits it
    await tap(env, net, id, "in:name:topik"); await tap(env, net, id, "m:home");
    assert.equal((await store.user(id))?.step ?? null, null);
  } finally { env.AI = saved; env.AI_TIMEOUT_MS = savedT; }
});

test("compact results (Ilyos aka): 6 per page, ≤2 lines each, short titles, numbered buttons in rows of 3, Back keeps the page", async () => {
  const { shortTitle, cleanTitle } = await import("../src/ui/titles.js");
  assert.equal(shortTitle("uz", { title: "[가락동] 캐드 및 사무실 보조 지원 모집" }), "CAD, Ofis yordamchisi");
  assert.equal(shortTitle("ru", { title: "(주)대한물류 상하차 급구" }), "Склад");
  assert.equal(shortTitle("en", { title: "주말 야간 근무자 모집(토,일 하루 근무 가능)" }), "Worker (weekend)");
  assert.equal(shortTitle("uz_cyrl", { title: "해운대 횟집 홀서빙 직원 구합니다" }), "Официант");
  assert.ok(!/모집|\[/.test(cleanTitle("[급구] 편의점 직원 모집")));
  const id = nextUid(); await signup(env, net, id, { visa: "F-4", lang: "uz" });
  await tap(env, net, id, "j:best:nw");
  const st = await store.kvGet(`u:${id}:res`);
  assert.ok(st.items.length > 6, "need >1 page");
  await tap(env, net, id, "pg:1");
  const txt = lastText(net);
  const cards = txt.split("\n\n").filter((b) => /^<b>\d+\. /.test(b));
  assert.equal(cards.length, 3); assert.ok(txt.length < 4096);
  for (const c of cards) { const ln = c.split("\n"); assert.ok(ln.length >= 3 && ln.length <= 4, c); assert.match(c, /🛂/); assert.ok(!/—|· ·/.test(c), c); }
  assert.match(txt.split("\n")[0], / · 2\/\d+$/);
  const kb = [...net.tg].reverse().find((x) => x.params.reply_markup?.inline_keyboard).params.reply_markup.inline_keyboard;
  const jobRows = kb.filter((r) => r.every((b) => b.callback_data?.startsWith("job_")));
  assert.deepEqual(jobRows.map((r) => r.length), [3]); assert.match(jobRows[0][0].text, /^4 · /);
  assert.ok(kb.length <= 4, `rows ${kb.length}`);
  await tap(env, net, id, jobRows[0][0].callback_data);
  assert.ok(lastButtons(net).includes("pg:cur"));
  await tap(env, net, id, "pg:cur");
  assert.match(lastText(net).split("\n")[0], / · 2\/\d+$/);
});

test("AI quota 4006: free text falls back to search / section menu + Retry; volunteer titles cleaned", async () => {
  const { shortTitle } = await import("../src/ui/titles.js");
  assert.equal(shortTitle("uz", { kind: "volunteer", title: "[부산] 불꽃축제 행사 안내 자원봉사자 모집" }), "Tadbir, Yoʻl-yoʻriq");
  assert.equal(shortTitle("ru", { kind: "volunteer", title: "해변 환경 정화 봉사" }), "Уборка территории");
  const id = nextUid(); await signup(env, net, id, { visa: "D-2", lang: "uz" });
  const saved = env.AI;
  env.AI = { calls: [], run: async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); } };
  try {
    net.clear(); await send(env, net, id, "Как продлить визу?");
    assert.ok(lastButtons(net).includes("m:exams"), "section menu");
    net.clear(); await send(env, net, id, "Pusanda kafe ishi");
    assert.ok((await store.kvGet(`u:${id}:res`)).q.cat === "cafe", "keyword search instead of error");
  } finally { env.AI = saved; }
});

test("Premium UI hidden by default: no 💎 buttons, /premium → home, talk to admin from Profile, limit 20 says come back tomorrow", async () => {
  const savedP = env.PREMIUM_UI_ENABLED; delete env.PREMIUM_UI_ENABLED;
  try {
    const id = nextUid(); await signup(env, net, id, { lang: "uz" });
    for (const d of ["m:home", "m:more", "m:profile", "m:pm"]) {
      await tap(env, net, id, d);
      assert.ok(!lastButtons(net).some((b) => b === "m:pm" || b?.startsWith("pm:buy") || b === "pm:wait"), d);
      assert.ok(!/Premium/.test(lastText(net)), `${d} text`);
    }
    await tap(env, net, id, "m:profile"); assert.ok(lastButtons(net).includes("pm:talk"));
    await tap(env, net, id, "pm:talk"); assert.equal((await store.user(id)).step, "in:talk");
    await tap(env, net, id, "m:home");
    const { LIMITS } = await import("../src/config.js"); assert.equal(LIMITS.ai_free_per_day, 20);
    for (let i = 0; i < 21; i++) { await env.DB.prepare("DELETE FROM counters WHERE key LIKE 'rl:%'").run(); await tap(env, net, id, "ai:fs:topik"); }
    const txt = lastText(net); assert.match(txt, /Ertaga qayting/); assert.ok(!/Premium/.test(txt));
    assert.ok(!lastButtons(net).includes("m:pm"));
  } finally { if (savedP !== undefined) env.PREMIUM_UI_ENABLED = savedP; }
});

// ------------------------------------------------------------ 2026-10-20 batch (Allen #2)
const LONG_ID = "jobploy:agriculturefisheries-gyeonggi-agricultural-crop-cultivation-and-packaging";
const mkRow = (over) => ({ id: "khire:99990001", source: "khire", kind: "job", cat: "cafe", title: "카페 바리스타", company: "테스트", place: "부산 해운대구", prov: "busan",
  lat: 35.16, lng: 129.16, pay_text: "시급 11,000원", pay_hourly: 11000, emp: "part", lang: "ko", langs: "[]", korean: null, visas: "[]", url: "https://example.com/j", posted: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), ...over });

test("F1: an 81-char listing id opens, applies, saves and reports through ≤64-byte buttons", async () => {
  assert.equal(LONG_ID.length, 81);
  await store.upsertListings([mkRow({ id: LONG_ID, source: "jobploy", title: "Farm packaging helper" })]);
  const id = nextUid(); await signup(env, net, id, { visa: "F-4" });
  const enc = encodeJobId(LONG_ID);
  assert.match(enc, /^h_[0-9a-f]{32}$/);
  await store.ensureRefs([LONG_ID]); await store.ensureRefs([LONG_ID]);   // insert once, reuse
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM callback_listing_refs WHERE listing_id = ?").bind(LONG_ID).first();
  assert.equal(n.n, 1);
  await tap(env, net, id, `job_${enc}`);
  assert.match(lastText(net), /Farm packaging helper/);
  const b = lastButtons(net);
  for (const x of b) if (!x.startsWith("https://")) assert.ok(new TextEncoder().encode(x).length <= 64, x);
  const apl = b.find((x) => /^apl_.+_1$/.test(x)); assert.ok(apl);
  await tap(env, net, id, apl); assert.match(lastText(net), /Farm packaging helper/);
  await tap(env, net, id, b.find((x) => x.startsWith("fv:")));
  assert.deepEqual(await store.kvGet(`u:${id}:fav`), [LONG_ID]);
  assert.ok(lastButtons(net).some((x) => x.startsWith("rp:")));
});
test("F1: legacy exact-id buttons still decode", async () => {
  await store.upsertListings([mkRow({})]);
  const id = nextUid(); await signup(env, net, id, { visa: "F-4" });
  assert.equal(encodeJobId("khire:99990001"), "k_99990001");
  await tap(env, net, id, "job_k_99990001");
  assert.match(lastText(net), /카페 바리스타|Barista|barista|Cafe|Café/i);
});
test("F2: an old button to a restricted-sector job is re-checked for D-2", async () => {
  await store.upsertListings([mkRow({ id: "khire:99990002", cat: "daily", title: "건설현장 일용직 잡부" })]);
  const id = nextUid(); await signup(env, net, id, { visa: "D-2" });
  await tap(env, net, id, "job_k_99990002");
  assert.match(lastText(net), /🚫/);
  assert.match(lastText(net), /1345/);
  assert.ok(!lastButtons(net).some((x) => x.startsWith("apl_")));
});
test("U4: Jobs > All lists jobs; Search is a separate button", async () => {
  const id = nextUid(); await signup(env, net, id, { visa: "F-4" });
  await tap(env, net, id, "m:jobs");
  const b = lastButtons(net);
  assert.ok(b.includes("j:best") && b.includes("in:search"));
});
test("talk to admin: relayed text is inline in the head; admin's own test is marked 🧪 TEST", async () => {
  const id = nextUid(); await signup(env, net, id);
  await tap(env, net, id, "pm:talk"); net.clear();
  await send(env, net, id, "Need help with <visa> & job");
  const head = net.calls("sendMessage").find((c) => String(c.params.chat_id) === String(ADMIN));
  assert.match(head.params.text, /Need help with &lt;visa&gt; &amp; job/);
  assert.doesNotMatch(head.params.text, /🧪 TEST/);
  assert.ok(!/<text>/.test(head.params.text), "no raw <text> tag in HTML");
  await signup(env, net, ADMIN, { visa: "F-4" });
  await tap(env, net, ADMIN, "pm:talk"); net.clear();
  await send(env, net, ADMIN, "self check 123");
  const mine = net.calls("sendMessage").find((c) => String(c.params.chat_id) === String(ADMIN) && /self check 123/.test(c.params.text || ""));
  assert.ok(mine, "admin sees own relayed text inline");
  assert.ok(mine.params.text.startsWith("🧪 TEST — you are the admin, this is your own message:"));
});
test("radius: new users default to 30 km; quick radius buttons on results re-run the search", async () => {
  const id = nextUid(); await send(env, net, id, "/start");
  assert.equal((await store.user(id)).radius, 30);
  const id2 = nextUid(); await signup(env, net, id2, { visa: "F-4" });
  await tap(env, net, id2, "j:best");
  const b = lastButtons(net);
  assert.ok(b.includes("rq:10") && b.includes("rq:50") && b.includes("rq:p"), b.join(","));
  assert.match(lastText(net), /📏/);
  await tap(env, net, id2, "rq:50"); assert.equal((await store.user(id2)).radius, 50);
  await tap(env, net, id2, "rq:p"); assert.equal((await store.kvGet(`u:${id2}:res`)).q.scope, "prov");
  await tap(env, net, id2, "flt_menu"); assert.ok(lastButtons(net).includes("rq:30"));
});
test("fair candidate window: one source can't fill the whole window", async () => {
  const rows = [];
  for (let i = 0; i < 30; i++) rows.push(mkRow({ id: `khire:5${i}`, title: `카페 ${i}` }));
  for (let i = 0; i < 4; i++) rows.push(mkRow({ id: `work24:W${i}`, source: "work24", title: `카페 W${i}` }));
  await store.upsertListings(rows);
  await env.DB.prepare("UPDATE listings SET last_seen = last_seen - 1000 WHERE source = 'work24'").run();
  const c = await store.candidates({ kind: "job", lat: 35.16, lng: 129.16, km: 30, prov: "busan", limit: 20, cat: "cafe" });
  assert.ok(c.filter((r) => r.source === "work24").length >= 4, "older work24 rows still make the window");
  assert.ok(c.filter((r) => r.source === "khire").length <= 10);
});

// ------------------------------------------------------------------ 🎤 voice messages
test("voice: transcript shown as '🎤 heard' then searched like typed text; errors ask to type", async () => {
  (await import("../src/ai.js"))._resetAiQuota();
  const id = nextUid(); await signup(env, net, id);
  const orig = net.fetch;
  net.fetch = async (url, init) => {
    url = String(url);
    if (url.endsWith("/getFile")) return new Response(JSON.stringify({ ok: true, result: { file_id: "v1", file_path: "voice/v1.oga", file_size: 9000 } }));
    if (url.includes("/file/bot")) return new Response(new Uint8Array([79, 103, 103, 83]));
    return orig(url, init);
  };
  const calls = [];
  env.AI = { run: async (m, input) => { calls.push({ m, input }); if (m.includes("whisper")) return { text: "cafe Busan" }; return { response: "ok" }; } };
  net.clear();
  await send(env, net, id, undefined, { msg: { voice: { file_id: "v1", duration: 4, file_size: 9000, mime_type: "audio/ogg" } } });
  const texts = net.texts();
  assert.ok(texts.some((x) => /🎤/.test(x) && /cafe Busan/.test(x)), "heard line");
  assert.ok(texts.length >= 2, "search reply follows");
  assert.ok(calls[0].m.includes("whisper-large-v3-turbo") && typeof calls[0].input.audio === "string");
  // too long → no AI call
  calls.length = 0; net.clear();
  await send(env, net, id, undefined, { msg: { voice: { file_id: "v2", duration: 120, file_size: 9000 } } });
  assert.equal(calls.length, 0); assert.match(net.texts().at(-1), /1 /);
  // quota error → polite "type instead"
  env.AI = { run: async () => { throw new Error("4006: daily free allocation"); } }; net.clear();
  await send(env, net, id, undefined, { msg: { voice: { file_id: "v3", duration: 3, file_size: 5000 } } });
  assert.match(net.texts().at(-1), /✍️/);
  net.fetch = orig;
});

test("voice: daily cap 5 per user, localized limit message", async () => {
  const id = nextUid(); await signup(env, net, id);
  env.AI = { run: async () => { throw new Error("x"); } };
  for (let i = 0; i < 5; i++) await send(env, net, id, undefined, { msg: { voice: { file_id: "v", duration: 2, file_size: 100 } } });
  net.clear();
  const r = await send(env, net, id, undefined, { msg: { voice: { file_id: "v", duration: 2, file_size: 100 } } });
  assert.match(net.texts().at(-1), /5/); assert.match(net.texts().at(-1), /✍️/);
});

test("announce: admin preview goes only to admin in every language; confirm needs code; cron batches, skips blocked", async () => {
  const { LOCALES } = await import("../src/i18n.js");
  const { broadcastTick } = await import("../src/announce.js");
  const { Telegram } = await import("../src/telegram.js");
  const u1 = nextUid(), u2 = nextUid(); await signup(env, net, u1); await signup(env, net, u2);
  await send(env, net, u1, "/announce voice");          // non-admin → nothing
  net.clear();
  await send(env, net, ADMIN, "/announce voice");
  const photos = net.calls("sendPhoto");
  assert.equal(photos.length, LOCALES.length);
  assert.ok(photos.every((c) => c.params.chat_id === ADMIN && /start=voice/.test(JSON.stringify(c.params.reply_markup))));
  assert.ok(!net.tg.some((c) => [u1, u2].includes(c.params.chat_id)));
  const code = net.texts().at(-1).match(/announce_confirm voice (\d{4})/)[1];
  net.clear();
  await send(env, net, ADMIN, "/announce_confirm voice 0000");
  assert.match(net.texts().at(-1), /not queued/);
  assert.equal(await store.kvGet("ann:job"), null);
  await send(env, net, ADMIN, `/announce_confirm voice ${code}`);
  assert.match(net.texts().at(-1), /queued/);
  await store.kvSet("tg:blocked", [u2]);
  net.clear();
  const r = await broadcastTick(env, store, new Telegram(env, net.fetch));
  assert.equal(r.done, true);
  const to = net.calls("sendPhoto").map((c) => c.params.chat_id);
  assert.ok(to.includes(u1) && !to.includes(u2));
  assert.equal(await store.kvGet("ann:job"), null);
  assert.ok(await store.kvGet("ann:voice:done"));
  await send(env, net, ADMIN, `/announce_confirm voice ${code}`);
  assert.match(net.texts().at(-1), /not queued/);
});

test("info screens: clean style, human dates, under Telegram limits in every language", async () => {
  const { LOCALES } = await import("../src/i18n.js");
  for (const lang of LOCALES) {
    const id = nextUid(); await signup(env, net, id, { lang });
    for (const cb of ["x:topik", "x:kiip", "x:eps", "m:exams", "m:home", "m:profile", "j:best"]) {
      net.clear(); await tap(env, net, id, cb);
      for (const c of net.tg) {
        if (c.params.text) assert.ok(c.params.text.length <= 4096, `${lang} ${cb} text ${c.params.text.length}`);
        if (c.params.caption) assert.ok(c.params.caption.length <= 1024, `${lang} ${cb} caption ${c.params.caption.length}`);
      }
      if (cb === "x:topik") {
        const m = net.tg.filter((c) => c.params.text || c.params.caption).at(-1); const s = m.params.text || m.params.caption;
        assert.doesNotMatch(s, /\d{4}-\d{2}-\d{2}/, "no ISO dates");
        assert.ok(s.split("\n").slice(1).every((ln) => !/\p{Extended_Pictographic}/u.test(ln)), `${lang}: emoji only in title`);
      }
    }
  }
});

test("voice: Workers AI quota (4006) → Gemini fallback transcribes OGG; both down → 'busy' message", async () => {
  (await import("../src/ai.js"))._resetAiQuota();
  const id = nextUid(); await signup(env, net, id);
  const orig = net.fetch; let gem = null;
  net.fetch = async (url, init) => {
    url = String(url);
    if (url.endsWith("/getFile")) return new Response(JSON.stringify({ ok: true, result: { file_id: "v", file_path: "voice/v.oga", file_size: 900 } }));
    if (url.includes("/file/bot")) return new Response(new Uint8Array([79, 103, 103, 83]));
    return orig(url, init);
  };
  env.GEMINI_API_KEY = "test";
  env.fetchImpl = async (url, init) => { gem = { url: String(url), body: JSON.parse(init.body) }; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "kafe Busan" }] } }] })); };
  env.AI = { run: async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); } };
  net.clear();
  await send(env, net, id, undefined, { msg: { voice: { file_id: "v", duration: 3, file_size: 900, mime_type: "audio/ogg" } } });
  assert.ok(net.texts().some((x) => /🎤/.test(x) && /kafe Busan/.test(x)));
  assert.match(gem.url, /generateContent/); assert.equal(gem.body.contents[0].parts[1].inline_data.mime_type, "audio/ogg");
  env.fetchImpl = async () => new Response("err", { status: 503 }); net.clear();
  await send(env, net, id, undefined, { msg: { voice: { file_id: "v", duration: 3, file_size: 900, mime_type: "audio/ogg" } } });
  assert.match(net.texts().at(-1), /tomorrow/);
  delete env.GEMINI_API_KEY; delete env.fetchImpl; net.fetch = orig;
});

test("announce: cancel = pause with cursor; resume sends only to users not reached yet", async () => {
  const { broadcastTick, BATCH } = await import("../src/announce.js");
  const { Telegram } = await import("../src/telegram.js");
  const ids = []; for (let i = 0; i < 3; i++) { const u = nextUid(); ids.push(u); await signup(env, net, u); }
  await send(env, net, ADMIN, "/announce voice");
  const code = net.texts().at(-1).match(/announce_confirm voice (\d{4})/)[1];
  await send(env, net, ADMIN, `/announce_confirm voice ${code}`);
  // simulate: first user already got it in an earlier tick
  const j = await store.kvGet("ann:job"); j.cursor = Math.min(...ids, ADMIN) ; await store.kvSet("ann:job", j);
  await send(env, net, ADMIN, "/announce_cancel");
  assert.match(net.texts().at(-1), /paused/);
  net.clear(); assert.equal(await broadcastTick(env, store, new Telegram(env, net.fetch)), null, "paused job does not send");
  await store.kvDel("ann:job"); await store.kvSet("ann:voice:cursor", j.cursor);   // old-style cancel deleted the job
  await send(env, net, ADMIN, "/announce_resume voice");
  assert.match(net.texts().at(-1), /resuming/);
  net.clear(); await broadcastTick(env, store, new Telegram(env, net.fetch));
  const to = net.calls("sendPhoto").map((c) => c.params.chat_id);
  assert.ok(to.length >= 1 && to.every((x) => x > j.cursor));
  assert.equal(new Set(to).size, to.length); void BATCH;
});
