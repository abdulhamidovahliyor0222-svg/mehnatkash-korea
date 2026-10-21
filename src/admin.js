import { preview, confirm, pause, resume, dryRun, ANNOUNCEMENTS } from "./announce.js";
// Admin tools — only ADMIN_ID (Ali, 100000000). Public users never talk to Allen; premium "talk to admin" relays here.
import { esc } from "./classify.js";
import { t } from "./i18n.js";
import { refund } from "./payments.js";
import { keyStatus } from "./sources/keyed.js";

export const isAdmin = (env, id) => String(id) === String(env.ADMIN_ID || "");

export async function notifyAdmin(ctx, text) {
  if (!ctx.env.ADMIN_ID) return null;
  return ctx.tg.safe("sendMessage", { chat_id: ctx.env.ADMIN_ID, text: `[Mehnatkash] ${text}`.slice(0, 4000), link_preview_options: { is_disabled: true } });
}

/** Relay a premium user's message (text/photo) to the admin; remember which admin message maps to which user. */
export async function relayToAdmin(ctx, msg) {
  const admin = ctx.env.ADMIN_ID;
  if (!admin) return null;
  const self = isAdmin(ctx.env, ctx.u.id);
  // The relayed text is shown inline in the head message, so it is readable even in the admin's own chat.
  const body = String(msg?.text || msg?.caption || "").trim();
  const media = msg?.photo ? "📷 photo" : msg?.document ? "📎 file" : msg?.voice ? "🎤 voice" : msg?.video ? "🎬 video" : msg?.sticker ? "sticker" : "";
  const inline = [body ? `<blockquote>${esc(body.slice(0, 3000))}</blockquote>` : "", media ? `<i>${media}${body ? "" : " (no text)"}</i>` : ""].filter(Boolean).join("\n");
  const text = `${self ? "🧪 TEST — you are the admin, this is your own message:\n" : ""}💬 ${esc(String(ctx.from?.first_name || "").slice(0, 40))} (${ctx.u.id}, ${ctx.lang}) — reply to this message or /reply ${ctx.u.id} &lt;text&gt;${inline ? `\n\n${inline}` : ""}`;
  const head = await ctx.tg.safe("sendMessage", { chat_id: admin, text, parse_mode: "HTML" });
  if (head) await ctx.store.relayAdd(head.message_id, ctx.u.id);
  if (msg && !(self && !media)) {   // admin testing with plain text: the inline copy is enough (no duplicate in the same chat)
    const c = await ctx.tg.safe("copyMessage", { chat_id: admin, from_chat_id: ctx.chatId, message_id: msg.message_id });
    if (c) await ctx.store.relayAdd(c.message_id, ctx.u.id);
  }
  return head;
}

async function toUser(ctx, uid, text) {
  const u = await ctx.store.user(uid);
  const L = u?.lang || "uz";
  return ctx.tg.safe("sendMessage", { chat_id: uid, text: t(L, "admin_reply", { t: esc(String((text) ?? "").slice(0, 3500)) }), parse_mode: "HTML" });
}

export async function onAdminCommand(ctx, msg) {
  const text = String(msg.text || msg.caption || "").trim();
  const say = (s) => ctx.tg.safe("sendMessage", { chat_id: ctx.chatId, text: String(s).slice(0, 4000), link_preview_options: { is_disabled: true } });
  // reply to a relayed message → user
  if (msg.reply_to_message && text && !text.startsWith("/")) {
    const uid = await ctx.store.relayUser(msg.reply_to_message.message_id);
    if (uid) { const r = await toUser(ctx, uid, text); await say(r ? `✅ sent to ${uid}` : `⚠️ could not deliver to ${uid}`); return "admin_reply"; }
  }
  const m = text.match(/^\/(admin|stats|reply|grant|refund|ban|unban|sources|announce|announce_dry|announce_confirm|announce_status|announce_cancel|announce_pause|announce_resume)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const [cmd, rest = ""] = [m[1].toLowerCase(), (m[2] || "").trim()];
  if (cmd === "admin" || cmd === "stats") {
    const s = await ctx.store.stats();
    const ls = await ctx.store.listingStats();
    const bySrc = {};
    for (const r of ls) bySrc[r.source] = (bySrc[r.source] || 0) + r.n;
    await say([`📊 Mehnatkash Korea`, `👥 users ${s.users} · signed up ${s.signed_up} · 24h ${s.active_24h} · 7d ${s.active_7d}`,
      `💼 live listings ${s.listings} (${Object.entries(bySrc).map(([k, v]) => `${k} ${v}`).join(", ")})`,
      `⭐ payments ${s.payments} (${s.stars} XTR) · waitlist ${s.waitlist} · bookings ${s.bookings}`,
      `💳 PAYMENTS_ENABLED=${ctx.env.PAYMENTS_ENABLED} · digest=${ctx.env.CHANNEL_DIGEST_ENABLED}`,
      `🔑 keyed sources: ${Object.entries(keyStatus(ctx.env)).map(([k, v]) => `${k}:${v}`).join(", ")}`,
      `Commands: /reply <uid> <text> · /grant <uid> <days> · /refund <uid> <charge_id> · /ban <uid> · /unban <uid> · /sources`].join("\n"));
    return "admin";
  }
  if (cmd === "announce") {
    const id = rest.split(/\s+/)[0] || "voice";
    const photo = msg.photo?.length ? msg.photo.at(-1).file_id : null;
    const code = await preview(ctx, id, photo);
    if (!code) { await say(`unknown announcement "${id}". known: ${Object.keys(ANNOUNCEMENTS).join(", ")}`); return "admin"; }
    await say(`👁 Preview only — nothing was sent to users.
To broadcast to everyone (batched by cron, ~20 users / 5 min): /announce_confirm ${id} ${code}
(code valid 24 h · /announce_cancel stops a running broadcast)`);
    return "admin";
  }
  if (cmd === "announce_dry") { const id = rest.split(/\s+/)[0] || "launch"; const r = await dryRun(ctx.store, id); await say(r ? `🧪 DRY RUN "${id}" — nothing sent\nwould send: ${r.total} (blocked skipped: ${r.blocked})\nsaved lang: ${JSON.stringify(r.byLang)}\ncaption used: ${JSON.stringify(r.byCaption)}\ncaption chars: ${JSON.stringify(r.captionLen)}` : `unknown announcement "${id}"`); return "admin"; }
  if (cmd === "announce_confirm") {
    const [id, code] = rest.split(/\s+/);
    const r = await confirm(ctx, id, code);
    await say(r.ok ? `📣 queued "${id}" — cron sends in batches; you get a summary at the end. /announce_status · /announce_cancel` : `⛔ not queued: ${r.reason}`);
    return "admin";
  }
  if (cmd === "announce_status") { const j = await ctx.store.kvGet("ann:job"); await say(j ? `📣 ${j.id}: sent ${j.sent} · blocked ${j.blocked} · failed ${j.failed} · cursor ${j.cursor}` : "no broadcast running"); return "admin"; }
  if (cmd === "announce_cancel" || cmd === "announce_pause") { const j = await pause(ctx.store); await say(j ? `⏸ paused "${j.id}" after user ${j.cursor} (sent ${j.sent}). Resume for remaining users only: /announce_resume ${j.id}` : "no broadcast running"); return "admin"; }
  if (cmd === "announce_resume") {
    const id = rest.split(/\s+/)[0] || "voice", r = await resume(ctx.store, id);
    await say(r.ok ? `▶️ resuming "${id}" for users after ${r.job.cursor} only (no duplicates)` : `⛔ not resumed: ${r.reason}`); return "admin";
  }
  if (cmd === "sources") {
    const runs = await ctx.store.sourceRuns();
    await say(runs.map((r) => `${r.ok ? "✅" : "❌"} ${r.source} ${r.task}: ${r.n ?? 0}${r.error ? ` (${r.error})` : ""}`).join("\n") || "no runs yet");
    return "admin";
  }
  const [a1, ...more] = rest.split(/\s+/);
  const uid = +a1;
  if (!uid) { await say("usage: /" + cmd + " <user_id> …"); return "admin"; }
  if (cmd === "reply") { const r = await toUser(ctx, uid, more.join(" ")); await say(r ? "✅ sent" : "⚠️ not delivered"); return "admin"; }
  if (cmd === "grant") { const until = await ctx.store.grant(uid, "premium", +more[0] || 30); await say(`✅ premium until ${new Date(until * 1000).toISOString().slice(0, 10)}`); return "admin"; }
  if (cmd === "refund") {
    try { await say(`✅ ${await refund(ctx.env, ctx.store, ctx.tg, uid, more[0])}`); } catch (e) { await say(`⚠️ refund failed: ${e.description || e.message}`); }
    return "admin";
  }
  if (cmd === "ban" || cmd === "unban") { await ctx.store.patchUser(uid, { banned: cmd === "ban" ? 1 : 0 }); await say(`✅ ${cmd} ${uid}`); return "admin"; }
  return null;
}
