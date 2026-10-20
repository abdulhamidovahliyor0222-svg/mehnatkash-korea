// Test harness: real local D1 (miniflare via wrangler getPlatformProxy) + fake Telegram + fake Workers AI.
// Nothing here talks to the real Telegram API, Ali or the channel.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import { handleUpdate } from "../src/bot.js";
import { Store } from "../src/store.js";
import { resetHeaderCache } from "../src/ui/kit.js";
import { clearSearchCache } from "../src/core/search.js";

export const ADMIN = 100000000;
export const SECRET = "test-webhook-secret";
let proxy;
export async function platform() {
  if (!proxy) proxy = await getPlatformProxy({ configPath: new URL("./wrangler.test.toml", import.meta.url).pathname, persist: { path: mkdtempSync(join(tmpdir(), "mk-d1-")) } });
  return proxy;
}
export async function disposePlatform() { if (proxy) { await proxy.dispose(); proxy = null; } }

export async function resetDb(db) {
  Store.resetForTests(); resetHeaderCache(); clearSearchCache();
  await new Store(db).init();
  for (const tbl of ["users", "listings", "reports", "kv", "updates", "counters", "reminders", "entitlements", "payments", "waitlist", "bookings", "relay", "source_runs", "saved", "callback_listing_refs"])
    await db.prepare(`DELETE FROM ${tbl}`).run();
}

export const fakeAI = (calls = []) => ({
  calls,
  async run(model, input) {
    calls.push({ model, input });
    if (model.includes("flux")) return { image: btoa("FAKEJPEG") };
    return { response: "DRAFT: Salom! Bu sinov qoralamasi." };
  },
});

export function fakeNet() {
  const tg = [];
  let mid = 500;
  const net = { tg, failNext: null };
  net.fetch = async (url, init = {}) => {
    url = String(url);
    if (!url.startsWith("https://api.telegram.org/")) return new Response("<html></html>", { status: 200 });
    const method = url.split("/").pop();
    const params = init.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    tg.push({ method, params });
    if (net.failNext && net.failNext.method === method) {
      const f = net.failNext; net.failNext = null;
      return new Response(JSON.stringify({ ok: false, error_code: f.code || 400, description: f.description, parameters: f.parameters }), { status: f.code || 400 });
    }
    let result = true;
    if (["sendMessage", "editMessageText", "copyMessage", "sendInvoice", "sendPhoto"].includes(method)) result = { message_id: params.message_id || ++mid, chat: { id: params.chat_id } };
    if (method === "getChatMember") result = { status: net.memberStatus || "member" };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { "content-type": "application/json" } });
  };
  net.calls = (m) => tg.filter((c) => c.method === m);
  net.last = (m) => net.calls(m).at(-1);
  net.texts = () => tg.filter((c) => c.params.text).map((c) => c.params.text);
  net.clear = () => { tg.length = 0; };
  return net;
}

export async function makeEnv(over = {}) {
  const { env } = await platform();
  return { DB: env.DB, AI: fakeAI(), BOT_TOKEN: "123:TEST", WEBHOOK_SECRET: SECRET, ADMIN_ID: String(ADMIN), BOT_USERNAME: "mehnatkash_korea_bot",
    PAYMENTS_ENABLED: "false", CHANNEL_DIGEST_ENABLED: "false", CHANNEL_ID: "-1003928489475", ...over };
}

let upd = 1, uidc = 7000;
export const nextUid = () => ++uidc;
export const from = (id, lang = "en") => ({ id, is_bot: false, first_name: "Test", language_code: lang });
export async function send(env, net, id, text, extra = {}) {
  const pending = [];
  const r = await handleUpdate(env, { update_id: ++upd, message: { message_id: ++upd, from: from(id, extra.lang), chat: { id, type: "private" }, date: 1, text, ...extra.msg } },
    { fetchImpl: net.fetch, waitUntil: (p) => pending.push(p) });
  await Promise.all(pending); return r;
}
export async function tap(env, net, id, data, msgId = 900) {
  const pending = [];
  const r = await handleUpdate(env, { update_id: ++upd, callback_query: { id: `cb${upd}`, from: from(id), data, message: { message_id: msgId, chat: { id, type: "private" } } } },
    { fetchImpl: net.fetch, waitUntil: (p) => pending.push(p) });
  await Promise.all(pending); return r;
}
export async function raw(env, net, update) {
  const pending = [];
  const r = await handleUpdate(env, { update_id: ++upd, ...update }, { fetchImpl: net.fetch, waitUntil: (p) => pending.push(p) });
  await Promise.all(pending); return r;
}
/** Buttons (callback_data) of the last panel. */
export function lastButtons(net) {
  const c = [...net.tg].reverse().find((x) => x.params.reply_markup?.inline_keyboard);
  return c ? c.params.reply_markup.inline_keyboard.flat().map((b) => b.callback_data || b.url) : [];
}
export function lastText(net) { const c = [...net.tg].reverse().find((x) => x.params.text && x.method !== "answerCallbackQuery"); return c?.params.text || ""; }

/** Complete signup quickly for a user id. */
export async function signup(env, net, id, { visa = "D-2", edu = "student", prov = "busan", district = "26350", lang = "en" } = {}) {
  await send(env, net, id, "/start");
  await tap(env, net, id, `s:lang:${lang}`);
  await tap(env, net, id, "s:consent:yes");
  await send(env, net, id, "23");
  await tap(env, net, id, "s:gender:male");
  await tap(env, net, id, "s:nat:uzbekistan");
  await tap(env, net, id, "s:langs:t.en"); await tap(env, net, id, "s:langs:t.uz"); await tap(env, net, id, "s:langs:done");
  await tap(env, net, id, "s:korean:3");
  await tap(env, net, id, `s:edu:${edu}`);
  if (edu === "student" || edu === "prospective") await send(env, net, id, "Global Business");
  if (edu === "student") await tap(env, net, id, "s:year:2");
  await tap(env, net, id, `s:visa:${visa}`);
  await tap(env, net, id, "s:exp:done");
  await tap(env, net, id, "s:loc:pick");
  await tap(env, net, id, `s:prov:${prov}`);
  await tap(env, net, id, `s:district:${district}`);
  await tap(env, net, id, "s:radius:15");
  await tap(env, net, id, "s:summary:ok");
}
