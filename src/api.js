import { STU_EVENTS } from "./students_data.js";
import { toggle as toggleReminder } from "./reminders.js";
// JSON API for a future Telegram Mini App (same Worker, same core). Auth = Telegram initData validated server-side
// (HMAC-SHA256 with key = HMAC("WebAppData", bot_token)); initDataUnsafe is never trusted.
import { Store } from "./store.js";
import { searchListings, parseQuery, profileComplete, isStudent, scholarships } from "./core/search.js";
import { VISAS } from "./config.js";
import { restrictedForStudent, isStudentVisa } from "./core/restrict.js";
import { JOB_SYN, fold } from "./core/textsearch.js";
/** uz (Latin/Cyrillic) / ru / en words → Korean post terms (≤4 LIKE terms). */
export function expandQuery(q) {
  const f = fold(q).trim(), terms = new Set(q.trim() ? [q.trim()] : []);
  for (const w of f.split(" ").filter((x) => x.length >= 3)) for (const c of Object.values(JOB_SYN)) if (c.v.some((v) => v.startsWith(w) || w.startsWith(v))) c.ko.slice(0, 2).forEach((k) => terms.add(k));
  return [...terms].slice(0, 4);
}
import { LOCALES } from "./i18n.js";

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return await crypto.subtle.sign("HMAC", k, enc.encode(data));
}
function safeEq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

/** Returns the Telegram user object or null. maxAge seconds (default 24 h). */
export async function validateInitData(initData, botToken, maxAge = 86400, nowSec = Math.floor(Date.now() / 1000)) {
  if (!initData || !botToken) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = await hmac("WebAppData", botToken);
  const calc = hex(await hmac(secret, dcs));
  if (!safeEq(calc, hash)) return null;
  const auth = +p.get("auth_date");
  if (!auth || nowSec - auth > maxAge) return null;
  try { return JSON.parse(p.get("user") || "null"); } catch { return null; }
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const PUBLIC_FIELDS = ["lang", "age", "gender", "nationality", "langs", "korean", "study_year", "weekend_only", "uni", "edu", "major", "visa", "prov", "code", "radius", "prefs", "alerts"];
const pick = (u) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, u?.[k] ?? null]));

export async function handleApi(request, env, path) {
  const tgUser = await validateInitData(request.headers.get("x-telegram-init-data") || "", env.BOT_TOKEN);
  if (!tgUser?.id) return json({ ok: false, error: "unauthorized" }, 401);
  const store = await new Store(env.DB).init();
  if (path.startsWith("/api/app/")) return appApi(request, env, path, store, tgUser);
  let u = await store.user(tgUser.id);
  if (path === "/api/profile") {
    if (request.method === "GET") return json({ ok: true, profile: u ? pick(u) : null, complete: profileComplete(u) });
    if (request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (!u) u = await store.createUser(tgUser.id, "uz");
      const patch = {};
      if (LOCALES.includes(body.lang)) patch.lang = body.lang;
      if (Number.isInteger(body.age) && body.age >= 16 && body.age <= 80) patch.age = body.age;
      if (["male", "female"].includes(body.gender)) patch.gender = body.gender;
      if (VISAS.includes(body.visa)) patch.visa = body.visa;
      if ([10, 15, 50].includes(body.radius)) patch.radius = body.radius;
      if (body.prefs && typeof body.prefs === "object") patch.prefs = { cats: (body.prefs.cats || []).slice(0, 15), emp: (body.prefs.emp || []).slice(0, 5), min_pay: +body.prefs.min_pay || 0 };
      await store.patchUser(tgUser.id, patch);
      return json({ ok: true, profile: pick(await store.user(tgUser.id)) });
    }
    return json({ ok: false, error: "method" }, 405);
  }
  if (path === "/api/search") {
    if (!profileComplete(u)) return json({ ok: false, error: "profile_incomplete" }, 409);
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ? parseQuery(url.searchParams.get("q")) : { kind: url.searchParams.get("kind") || "job", cat: url.searchParams.get("cat") };
    const place = q.prov ? { prov: q.prov, code: q.code, lat: q.lat, lng: q.lng } : null;
    const res = await searchListings(store, u, { kind: q.kind, cat: q.cat, lang: q.lang, nationwide: url.searchParams.get("nationwide") === "1" || q.nationwide, place, emp: q.emp, weekend: q.weekend });
    const page = Math.max(0, +url.searchParams.get("page") || 0);
    return json({ ok: true, total: res.length, page, items: res.slice(page * 20, page * 20 + 20).map((r) => ({ ...r.l, km: r.km, score: r.score, why: r.why, warn: r.warn })) });
  }
  if (path === "/api/scholarships") return json({ ok: true, items: isStudent(u) ? scholarships(u, { nationwide: true }) : [] });
  return json({ ok: false, error: "not_found" }, 404);
}

// ---------------------------------------------------------------- Mini App v2 (read-only: no D1 writes)
const isAdmin = (env, id) => String(id) === String(env.ADMIN_ID);
const LIST_COLS = "id, kind, cat, title, company, place, prov, pay_text, emp, deadline, url, visas, first_seen, last_seen";
async function appApi(request, env, path, store, tgUser) {
  const admin = isAdmin(env, tgUser.id);
  if (env.MINIAPP_PUBLIC !== "true" && !admin) return json({ ok: false, error: "not_public" }, 403);
  const url = new URL(request.url), sp = url.searchParams, db = env.DB;
  if (path === "/api/app/me") {
    const u = await store.user(tgUser.id);
    const saved = (await db.prepare("SELECT id, q, label, alerts, ts FROM saved WHERE user_id = ? ORDER BY ts DESC LIMIT 50").bind(tgUser.id).all()).results;
    const fresh = await db.prepare("SELECT kind, COUNT(*) n FROM listings WHERE hidden = 0 AND flag IS NULL AND last_seen > ? GROUP BY kind").bind(Math.floor(Date.now() / 1000) - 7 * 86400).all();
    return json({ ok: true, admin, counts: Object.fromEntries(fresh.results.map((r) => [r.kind, r.n])), user: { id: tgUser.id, first_name: tgUser.first_name }, profile: u ? { ...pick(u), lat: u.lat, lng: u.lng, place: u.place } : null, complete: profileComplete(u), saved });
  }
  if (path === "/api/app/list") {
    const kind = ["job", "intern", "volunteer", "social"].includes(sp.get("kind")) ? sp.get("kind") : "job";
    const q = (sp.get("q") || "").trim().slice(0, 40), prov = (sp.get("prov") || "").slice(0, 20), emp = ["full", "part", "daily"].includes(sp.get("emp")) ? sp.get("emp") : "";
    const visa = /^[A-Z]-\d{1,2}$/.test(sp.get("visa") || "") ? sp.get("visa") : "", byDl = sp.get("sort") === "deadline";
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const off = Math.min(600, Math.max(0, +sp.get("offset") || 0)), like = `%${q}%`, ex = expandQuery(q);
    const { results } = await db.prepare(`SELECT ${LIST_COLS} FROM listings WHERE kind = ?1 AND hidden = 0 AND flag IS NULL AND last_seen > ?2
      AND (?3 = '' OR title LIKE ?4 OR company LIKE ?4 OR place LIKE ?4 OR title LIKE ?11 OR title LIKE ?12 OR title LIKE ?13) AND (?5 = '' OR prov = ?5) AND (?6 = '' OR emp = ?6)
      AND (?8 = ?8) AND (?9 = 0 OR deadline >= ?10)
      ORDER BY ${byDl ? "deadline ASC" : "first_seen DESC"} LIMIT ${isStudentVisa(visa) ? 60 : 30} OFFSET ?7`).bind(kind, Math.floor(Date.now() / 1000) - 7 * 86400, q, like, prov, emp, off, visa, byDl ? 1 : 0, today, ...[1, 2, 3].map((i) => (ex[i] ? `%${ex[i]}%` : "\u0000"))).all();
    const items = isStudentVisa(visa) ? results.filter((l) => !restrictedForStudent(l)).slice(0, 30) : results;
    return json({ ok: true, kind, offset: off, next: off + results.length, more: results.length >= 30, student_filter: isStudentVisa(visa), items });
  }
  if (path === "/api/app/remind") {   // Students hub: opt-in deadline reminders via the existing reminders table + 08:00 KST cron
    const items = async () => (await db.prepare("SELECT DISTINCT item FROM reminders WHERE user_id = ? AND item LIKE 'stu:%' AND sent = 0").bind(tgUser.id).all()).results.map((r) => r.item.slice(4));
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({})), id = String(b.id || "");
      if (!STU_EVENTS[id]) return json({ ok: false, error: "unknown" }, 400);
      if (!(await store.user(tgUser.id))) return json({ ok: false, error: "start_bot" }, 409);
      if ((await items()).length >= 30 && !(await store.hasReminder(tgUser.id, "stu:" + id))) return json({ ok: false, error: "limit" }, 429);
      const r = await toggleReminder(store, { id: tgUser.id }, "stu:" + id);
      return json({ ok: true, ...r, items: await items() });
    }
    return json({ ok: true, items: await items() });
  }
  if (path === "/api/app/news") {
    const topic = ["visa", "labor", "students"].includes(sp.get("topic")) ? sp.get("topic") : "";
    const { results } = await db.prepare("SELECT id, src, topic, title, url, pub, sum FROM news WHERE (?1 = '' OR topic = ?1) ORDER BY pub DESC LIMIT 60").bind(topic).all().catch(() => ({ results: [] }));
    const run = await db.prepare("SELECT ts, ok, n FROM source_runs WHERE source = 'news'").first().catch(() => null);
    return json({ ok: true, items: results.map((r) => ({ ...r, sum: r.sum ? JSON.parse(r.sum) : null })), checked: run?.ts || null });
  }
  if (path === "/api/app/admin") {
    if (!admin) return json({ ok: false, error: "forbidden" }, 403);
    const t = Math.floor(Date.now() / 1000), one = (s, ...b) => db.prepare(s).bind(...b).first();
    const [users, dau, wau, saved, kinds, runs, hv] = await Promise.all([
      one("SELECT COUNT(*) n FROM users"), one("SELECT COUNT(*) n FROM users WHERE seen_at > ?", t - 86400), one("SELECT COUNT(*) n FROM users WHERE seen_at > ?", t - 7 * 86400),
      one("SELECT COUNT(*) n FROM saved"),
      db.prepare("SELECT kind, COUNT(*) n, MAX(last_seen) last FROM listings WHERE hidden = 0 AND flag IS NULL AND last_seen > ? GROUP BY kind").bind(t - 7 * 86400).all(),
      db.prepare("SELECT source, task, ts, ok, n, error FROM source_runs ORDER BY ts DESC LIMIT 40").all(),
      one("SELECT COALESCE(SUM(n),0) n FROM counters WHERE key LIKE 'halal%'"),
    ]);
    const flags = Object.fromEntries(["MINIAPP_PUBLIC", "BUTTON_STYLE_ENABLED", "CUSTOM_EMOJI_ENABLED", "PAYMENTS_ENABLED", "CHANNEL_DIGEST_ENABLED"].map((k) => [k, env[k] ?? null]));
    return json({ ok: true, now: t, stats: { users: users.n, dau: dau.n, wau: wau.n, saved: saved.n, halal_views: hv.n || null }, kinds: kinds.results,
      runs: runs.results.map((r) => ({ ...r, error: r.error ? String(r.error).slice(0, 80) : null })), flags, channel: env.CHANNEL_ID ? String(env.CHANNEL_ID).replace(/^-100/, "") : null });
  }
  return json({ ok: false, error: "not_found" }, 404);
}
