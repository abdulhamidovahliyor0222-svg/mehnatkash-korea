// Announcements — DRAFT-FIRST. /announce <id> previews every language to the admin chat only.
// A real broadcast needs /announce_confirm <id> <code> (code shown in the preview, valid 24 h) and runs from cron in
// small batches (≤20 sends per 5-min tick, 50 ms apart ≪ Telegram 25 msg/s), one kv write per tick, 403-blocked users skipped.
import voice from "../announcements/voice/captions.json" with { type: "json" };
import launch from "../announcements/2026-10-20-launch/captions.json" with { type: "json" };
import { LOCALES } from "./i18n.js";
import { TgError } from "./telegram.js";

export const ANNOUNCEMENTS = { voice, launch };
export const BATCH = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function payload(env, a, lang, chatId, imageId) {
  const L = a.caption[lang] ? lang : a.caption.uz ? "uz" : "en";   // saved language, fallback uz
  const b = a.webapp ? { text: a.button[L] || a.button.uz, web_app: { url: `${env.PUBLIC_URL}${a.webapp}?lang=${L === "uz_cyrl" ? "uz" : L}` } }
    : { text: a.button[L] || a.button.en, url: `https://t.me/${env.BOT_USERNAME}?start=${a.deeplink}` };
  const img = a.image.replace("{lang}", (a.image_langs || []).includes(L) ? L : "uz");
  return { chat_id: chatId, photo: (a.image.includes("{lang}") ? null : imageId) || `${env.PUBLIC_URL}/${img}`, caption: a.caption[L], parse_mode: "HTML", reply_markup: { inline_keyboard: [[b]] } };
}

/** Admin-only preview: one post per supported language to the admin chat. Returns the confirm code. */
export async function preview(ctx, id, photoFileId = null) {
  const a = ANNOUNCEMENTS[id];
  if (!a) return null;
  if (photoFileId) await ctx.store.kvSet(`ann:${id}:img`, photoFileId);
  const img = photoFileId || (await ctx.store.kvGet(`ann:${id}:img`));
  for (const L of [...LOCALES, ...Object.keys(a.caption).filter((k) => !LOCALES.includes(k))]) {
    await ctx.tg.safe("sendMessage", { chat_id: ctx.chatId, text: `👁 PREVIEW · ${id} · ${L}` });
    const p = payload(ctx.env, a, L, ctx.chatId, img);
    const r = await ctx.tg.safe("sendPhoto", p);
    if (!r) await ctx.tg.safe("sendMessage", { chat_id: ctx.chatId, text: p.caption, parse_mode: "HTML", reply_markup: p.reply_markup });
  }
  const code = String(Math.floor(1000 + Math.random() * 9000));
  await ctx.store.kvSet(`ann:${id}:code`, { code, exp: Date.now() + 86400e3 });
  return code;
}

/** Admin confirm → queue the job (sending happens in cron). */
export async function confirm(ctx, id, code) {
  const c = await ctx.store.kvGet(`ann:${id}:code`);
  if (!ANNOUNCEMENTS[id] || !c || c.code !== code || c.exp < Date.now()) return { ok: false, reason: "preview first / wrong or expired code" };
  if (await ctx.store.kvGet("ann:job")) return { ok: false, reason: "another broadcast is running" };
  if ((await ctx.store.kvGet(`ann:${id}:done`))) return { ok: false, reason: "already sent" };
  await ctx.store.kvSet("ann:job", { id, cursor: 0, sent: 0, failed: 0, blocked: 0, img: await ctx.store.kvGet(`ann:${id}:img`), started: Date.now() });
  await ctx.store.kvDel(`ann:${id}:code`);
  return { ok: true };
}

/** Cron step: next batch of signed-up, non-banned users. Returns null when no job. */
export async function broadcastTick(env, store, tg) {
  const job = await store.kvGet("ann:job");
  if (!job || job.paused) return null;
  const a = ANNOUNCEMENTS[job.id];
  const users = a ? (await store.db.prepare("SELECT id, lang FROM users WHERE banned = 0 AND step IS NULL AND id > ? ORDER BY id LIMIT ?").bind(job.cursor, BATCH).all()).results || [] : [];
  const blockedSet = new Set((await store.kvGet("tg:blocked")) || []);
  let newBlocked = 0;
  for (const u of users) {
    job.cursor = u.id;
    if (blockedSet.has(u.id)) continue;
    try { await tg.call("sendPhoto", payload(env, a, u.lang, u.id, job.img), { tries: 1 }); job.sent++; }
    catch (e) {
      if (e instanceof TgError && e.code === 403) { blockedSet.add(u.id); job.blocked++; newBlocked++; }
      else if (e instanceof TgError && e.code === 429) { job.cursor = users[users.indexOf(u) - 1]?.id ?? job.cursor; break; }
      else job.failed++;
    }
    await sleep(50);
  }
  if (newBlocked) await store.kvSet("tg:blocked", [...blockedSet]);
  await store.kvSet(`ann:${job.id}:cursor`, job.cursor);
  if (users.length < BATCH) {
    await store.kvDel("ann:job"); await store.kvSet(`ann:${job.id}:done`, { ...job, finished: Date.now() });
    if (env.ADMIN_ID) await tg.safe("sendMessage", { chat_id: +env.ADMIN_ID, text: `📣 ${job.id} done · sent ${job.sent} · blocked ${job.blocked} · failed ${job.failed}` });
    return { done: true, ...job };
  }
  await store.kvSet("ann:job", job);
  return { done: false, ...job };
}

/** Pause keeps the cursor (users are sent in id order, so the cursor = everyone up to it already got it). */
export async function pause(store) { const j = await store.kvGet("ann:job"); if (!j) return null; j.paused = true; await store.kvSet("ann:job", j); return j; }
/** Resume a paused job, or rebuild one from the saved cursor (`ann:<id>:cursor`) — only users with id > cursor get it. */
export async function resume(store, id) {
  const j = await store.kvGet("ann:job");
  if (j) { if (j.id !== id) return { ok: false, reason: `another broadcast (${j.id}) exists` }; j.paused = false; await store.kvSet("ann:job", j); return { ok: true, job: j }; }
  if (await store.kvGet(`ann:${id}:done`)) return { ok: false, reason: "already finished" };
  const cur = await store.kvGet(`ann:${id}:cursor`);
  if (cur === null || cur === undefined) return { ok: false, reason: "no confirmed broadcast to resume" };
  const job = { id, cursor: cur, sent: 0, failed: 0, blocked: 0, img: await store.kvGet(`ann:${id}:img`), started: Date.now(), resumed: true };
  await store.kvSet("ann:job", job); return { ok: true, job };
}

/** Dry run: who would get announcement `id` (same filter as broadcastTick), per saved language and caption language. Sends nothing. */
export async function dryRun(store, id) {
  const a = ANNOUNCEMENTS[id]; if (!a) return null;
  const rows = (await store.db.prepare("SELECT id, lang FROM users WHERE banned = 0 AND step IS NULL").all()).results || [];
  const blocked = new Set((await store.kvGet("tg:blocked")) || []);
  const byLang = {}, byCaption = {}; let skipped = 0;
  for (const u of rows) { if (blocked.has(u.id)) { skipped++; continue; } const l = u.lang || "?"; byLang[l] = (byLang[l] || 0) + 1;
    const c = a.caption[u.lang] ? u.lang : a.caption.uz ? "uz" : "en"; byCaption[c] = (byCaption[c] || 0) + 1; }
  return { total: rows.length - skipped, blocked: skipped, byLang, byCaption, captionLen: Object.fromEntries(Object.entries(a.caption).map(([k, v]) => [k, [...v.replace(/<[^>]+>/g, "")].length])) };
}
export const payloadFor = (env, id, lang, chatId, img) => payload(env, ANNOUNCEMENTS[id], lang, chatId, img);
