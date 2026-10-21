// Cron: one cheap task per tick (free plan: 10 ms CPU, 50 subrequests). Rotation is derived from the tick time,
// so the worker stays stateless. Daily jobs (reminders 08:00, alerts 09:00, digest 10:00, prune 04:00 KST) take
// over ticks until finished for the day.
import { Store } from "./store.js";
import { broadcastTick } from "./announce.js";
import { Telegram, TgError } from "./telegram.js";
import { fetchJobploy } from "./sources/jobploy.js";
import { fetchKhire, KHIRE_AREAS } from "./sources/khire.js";
import { fetchWork24, WORK24_REGIONS } from "./sources/work24.js";
import { keyedTasks } from "./sources/keyed.js";
import { fetchLinkareer, LINKAREER_TASKS } from "./sources/linkareer.js";
import { runJobicy, JOBICY_TASKS } from "./sources/jobicy.js";
import { runW24, W24_TASKS, w24Enabled } from "./sources/work24open.js";
import { runDataGoKr, VOL_TASKS, TOUR_TASKS, BUSANJOB_TASKS, ALIO_TASKS } from "./sources/datagokr.js";
import { searchListings } from "./core/search.js";
import { runNews, NEWS_EVERY_MS } from "./news.js";
import { refreshFx, FX_EVERY_MS } from "./fx.js";
import { esc } from "./classify.js";
import { t } from "./i18n.js";
import { card, encodeJobId } from "./ui/cards.js";

export const TICK_MIN = 5;

export function collectTasks(env = {}) {
  const groups = [
    [["jobploy", "all", 1], ["jobploy", "visa", 1], ["jobploy", "parttime", 1], ["jobploy", "all", 2], ["jobploy", "visa", 2], ["jobploy", "parttime", 2], ["jobploy", "all", 3]],
    Object.keys(KHIRE_AREAS).map((p) => ["khire", p, 1]),
    [...Object.keys(WORK24_REGIONS).map((p) => ["work24", p, 1]), ["work24", "intern", 1]],
    LINKAREER_TASKS.map(([l, p]) => ["linkareer", l, p]),
    env.DATA_GO_KR_KEY ? [...VOL_TASKS, ...TOUR_TASKS] : [],
    env.DATA_GO_KR_KEY ? [...BUSANJOB_TASKS, ...ALIO_TASKS] : [],
    JOBICY_TASKS,
    w24Enabled(env) ? W24_TASKS : [],
    keyedTasks(env),
  ].filter((g) => g.length);
  const out = [];
  for (let i = 0; out.length < groups.reduce((a, g) => a + g.length, 0); i++) for (const g of groups) if (g[i]) out.push(g[i]);
  return out;
}

export async function runTask(env, store, task, { fetchImpl } = {}) {
  const [src, arg, page] = task;
  const opts = { fetchImpl: fetchImpl || ((...a) => fetch(...a)) };
  let rows, extra = {};
  try {
    if (src === "jobploy") rows = await fetchJobploy(arg, page, opts);
    else if (src === "khire") rows = await fetchKhire(arg, page, opts);
    else if (src === "linkareer") {
      const r = await fetchLinkareer(arg, page, { ...opts, known: (ids) => store.knownIds("linkareer", ids), touch: (ids) => store.touchListings(ids) });
      rows = r.rows; extra = { listed: r.listed, known: r.known, fetched: r.fetched, kept: r.rows.filter((x) => !x.flag).length };
    }
    else if (src === "vol1365" || src === "tour") rows = await runDataGoKr(env, task, opts);
    else if (src === "work24api") {
      try { rows = await runW24(env, page, { ...opts, store }); }
      catch (e) { if (!e.noop) throw e; await store.sourceRun(src, `${arg}:${page}`, false, 0, e.message); return { ok: true, n: 0, noop: e.message }; }
      if (rows.unchanged) { await store.sourceRun(src, `${arg}:${page}`, true, 0, "unchanged"); return { ok: true, n: 0, unchanged: true }; }
    }
    else if (src === "jobicy") {
      rows = await runJobicy(arg, { ...opts, store });
      if (rows.unchanged) { if (!rows.skipped) await store.sourceRun(src, `${arg}:${page}`, true, 0, "unchanged"); return { ok: true, n: 0, unchanged: true }; }
    }
    else if (src === "busanjob" || src === "alio") {
      try { rows = await runDataGoKr(env, task, { ...opts, store }); }
      catch (e) { if (!e.noop) throw e; await store.sourceRun(src, `${arg}:${page}`, false, 0, e.message); return { ok: true, n: 0, noop: e.message }; }
      if (rows.unchanged) { await store.sourceRun(src, `${arg}:${page}`, true, 0, "unchanged"); return { ok: true, n: 0, unchanged: true }; }
    }
    else if (src === "work24") rows = arg === "intern" ? await fetchWork24({ keyword: "인턴", kind: "intern", count: 50 }, opts) : await fetchWork24({ region: WORK24_REGIONS[arg], count: 40 }, opts);
    else { const { runKeyed } = await import("./sources/keyed.js"); rows = await runKeyed(env, task, opts); }
    rows = rows.filter((r) => r.title && r.url);
    await store.upsertListings(rows);
    const n = src === "linkareer" ? extra.known + extra.kept : rows.length;
    await store.sourceRun(src, `${arg}:${page}`, true, n, null);
    console.log(JSON.stringify({ event: "collect", src, arg, page, n: rows.length, ...extra }));
    return { ok: true, n: rows.length, ...extra };
  } catch (e) {
    await store.sourceRun(src, `${arg}:${page}`, false, 0, e?.message || "error");
    console.warn(JSON.stringify({ event: "collect_failed", src, arg, page, error: String(e?.message || e).slice(0, 120) }));
    return { ok: false, error: String(e?.message || e) };
  }
}

const kstNow = (ms = Date.now()) => new Date(ms + 9 * 3600e3);
const dayKey = (ms) => kstNow(ms).toISOString().slice(0, 10);

export const MENU_V = "mkapp-1";
export async function scheduled(env, scheduledTime = Date.now(), { fetchImpl } = {}) {
  const store = await new Store(env.DB).init();
  const tg = new Telegram(env, fetchImpl);
  const k = kstNow(scheduledTime), h = k.getUTCHours(), today = dayKey(scheduledTime);
  const daily = (await store.kvGet(`daily:${today}`)) || {};
  const save = () => store.kvSet(`daily:${today}`, daily);
  // D1 rows_written guard: admin can pause collection + prune until a time (kv "collect:pause_until", ms epoch).
  // Owner 2026-10-20 23:02: default chat menu button "📱 MK App" → /app/ for all users (once per version key, when public).
  if (env.MINIAPP_PUBLIC === "true" && env.PUBLIC_URL && (await store.kvGet("menu:default")) !== MENU_V) {
    const ok = await tg.safe("setChatMenuButton", { menu_button: { type: "web_app", text: "📱 MK App", web_app: { url: `${env.PUBLIC_URL}/app/` } } });
    if (ok) await store.kvSet("menu:default", MENU_V);
  }
  const pause = await store.kvGet("collect:pause_until");
  const paused = pause && scheduledTime < pause;
  if (h === 4 && !daily.prune && !paused) { await store.prune(); daily.prune = 1; await save(); return "prune"; }
  if (h >= 8 && !daily.rem) { const n = await sendReminders(env, store, tg, today); if (n < 40) daily.rem = 1; await save(); return `reminders:${n}`; }
  if (h >= 9 && !daily.alerts) {
    const r = await sendAlerts(env, store, tg, daily.alertCursor || 0);
    daily.alertCursor = r.cursor; if (r.done) daily.alerts = 1; await save(); return `alerts:${r.sent}`;
  }
  if (h >= 10 && h < 12 && !daily.digest && (await digestReady(store))) { daily.digest = await sendDigest(env, store, tg, today); await save(); return `digest:${daily.digest}`; }
  { const b = await broadcastTick(env, store, tg); if (b) return `broadcast:${b.id}:${b.sent}`; }
  if (paused) return "paused";
  if (["admin", "true"].includes(env.HOME_CAROUSEL)) { const fx = await store.kvGet("fx:data"), tr = await store.kvGet("fx:try"); if ((!fx || scheduledTime - fx.ts >= FX_EVERY_MS) && (!tr || scheduledTime - tr >= 15 * 60e3)) { await store.kvSet("fx:try", scheduledTime); const r = await refreshFx(store, { fetchImpl, now: scheduledTime, force: true }); return `fx:${r.ok ? r.n : "fail"}`; } }
  if (env.NEWS_ENABLED === "true") { const last = await store.kvGet("news:last"); if (!last || scheduledTime - last >= NEWS_EVERY_MS) { const r = await runNews(env, store, { fetchImpl, now: scheduledTime }); return `news:${r.inserted ?? 0}`; } }
  const tasks = collectTasks(env);
  const task = tasks[Math.floor(scheduledTime / (TICK_MIN * 60e3)) % tasks.length];
  await runTask(env, store, task, { fetchImpl });
  return `collect:${task.join(":")}`;
}

// ------------------------------------------------------------------ reminders
export async function sendReminders(env, store, tg, today) {
  const due = await store.dueReminders(today, 40);
  for (const r of due) {
    const u = await store.user(r.user_id);
    if (u && !u.banned && !u.prefs?.no_dl) {   // Profile v2: deadline reminders can be switched off
      let label; try { label = JSON.parse(r.label); } catch { label = { k: "rem_kiip", p: {} }; }
      try { await tg.call("sendMessage", { chat_id: u.id, text: t(u.lang, label.k, label.p || {}), parse_mode: "HTML", link_preview_options: { is_disabled: true } }); }
      catch (e) { if (e instanceof TgError && e.code === 403) await store.patchUser(u.id, { alerts: 0 }); }
    }
    await store.reminderSent(r);
  }
  return due.length;
}

// ------------------------------------------------------------------ daily alerts (opt-in) + saved searches
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function sendAlerts(env, store, tg, cursor) {
  const users = await store.alertUsers(cursor, 12);
  const since = Math.floor(Date.now() / 1000) - 26 * 3600;
  let sent = 0;
  for (const u of users) {
    cursor = u.id;
    const jobs = [];
    if (u.alerts) jobs.push({ label: t(u.lang, "best"), q: {}, id: null });
    for (const s of await store.savedOf(u.id)) if (s.alerts) jobs.push({ label: `⭐ ${s.label}`, q: s.q, id: s.id });
    try {
      for (const j of jobs) {
        const res = (await searchListings(store, u, j.q)).filter((r) => r.l.first_seen > since).slice(0, 3);
        if (j.id) await store.savedSent(j.id);
        if (!res.length) continue;
        const text = [`${t(u.lang, "alert_head", { n: res.length })}\n${esc(j.label)}`, ...res.map((r, i) => card(u.lang, r, i, { compact: true })), t(u.lang, "res_scam")].join("\n\n");
        await tg.call("sendMessage", { chat_id: u.id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true },
          reply_markup: { inline_keyboard: [[{ text: t(u.lang, "see_all"), callback_data: j.id ? `sv:r:${j.id}` : "j:best" }, { text: t(u.lang, "home"), callback_data: "m:home" }]] } });
        sent++;
        await sleep(40);   // stay far below ~30 msg/s broadcast limit
      }
    } catch (e) {
      if (e instanceof TgError && e.code === 403) { await store.patchUser(u.id, { alerts: 0 }); await store.db.prepare("UPDATE saved SET alerts = 0 WHERE user_id = ?").bind(u.id).run(); }
      else if (e instanceof TgError && e.code === 429) { cursor = users[users.indexOf(u) - 1]?.id ?? cursor; break; }
    }
  }
  return { cursor, sent, done: users.length < 12 };
}

// ------------------------------------------------------------------ channel digest
/** Only post once real listings exist: ≥ 20 successful collection runs and ≥ 100 live listings. */
export async function digestReady(store) {
  const runs = (await store.sourceRuns()).filter((r) => r.ok && r.source !== "digest" && r.n > 0).length;
  const live = (await store.db.prepare("SELECT COUNT(*) AS n FROM listings WHERE hidden = 0 AND flag IS NULL AND last_seen > ?").bind(Math.floor(Date.now() / 1000) - 4 * 86400).first()).n;
  return runs >= 20 && live >= 100;
}
export async function sendDigest(env, store, tg, today) {
  // Channel @mehnatkash_korea = -1003928489475 (bot is admin). Digest stays OFF until Ali sets CHANNEL_DIGEST_ENABLED="true".
  if (String(env.CHANNEL_DIGEST_ENABLED || "false").toLowerCase() !== "true") return "disabled";
  const chat = String(env.CHANNEL_ID || "").trim();
  if (!chat) return "skipped_no_channel";
  const since = Math.floor(Date.now() / 1000) - 26 * 3600;
  const { results } = await store.db.prepare(
    "SELECT * FROM listings WHERE kind IN ('job','intern') AND hidden = 0 AND flag IS NULL AND first_seen > ? AND (foreigner = 1 OR visa_line IS NOT NULL) " +
    "ORDER BY (visa_line IS NOT NULL) DESC, first_seen DESC LIMIT 60").bind(since).all();
  const seen = new Set(), provs = new Map(), pick = [];
  for (const l of results) {
    if (seen.has(l.dkey)) continue; seen.add(l.dkey);
    if ((provs.get(l.prov) || 0) >= 2) continue;
    provs.set(l.prov, (provs.get(l.prov) || 0) + 1); pick.push(l);
    if (pick.length >= 8) break;
  }
  if (!pick.length) return "skipped_empty";
  await store.ensureRefs(pick.map((l) => l.id));
  const bot = env.BOT_USERNAME || "mehnatkash_korea_bot";
  const lang = "uz";
  const text = [t(lang, "digest_head", { d: today }), ...pick.map((l, i) => `${card(lang, { l }, i, { compact: true })}\n👉 <a href="https://t.me/${bot}?start=job_${encodeJobId(l.id)}">${t(lang, "b_apply_help")}</a>`),
    `🚨 ${t(lang, "res_scam").replace(/^🚨\s*/, "")}`, t(lang, "digest_cta", { bot })].join("\n\n");
  try {
    await tg.call("sendMessage", { chat_id: chat, text: text.slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    await store.sourceRun("digest", "channel", true, pick.length, null);
    return "sent";
  } catch (e) {
    // Until the bot is added as a channel admin Telegram answers 400 "chat not found" / 403 "not a member" / 400 "not enough rights".
    const notAdmin = e instanceof TgError && (e.code === 403 || /chat not found|not enough rights|administrator|not a member|CHAT_WRITE_FORBIDDEN/i.test(e.description));
    console.warn(JSON.stringify({ event: "digest_failed", reason: notAdmin ? "not admin" : "error", code: e?.code, error: String(e?.description || e?.message).slice(0, 120) }));
    await store.sourceRun("digest", "channel", false, 0, notAdmin ? `not admin (${e.code})` : String(e?.message || e).slice(0, 150));
    return notAdmin ? "not_admin" : "failed";
  }
}
