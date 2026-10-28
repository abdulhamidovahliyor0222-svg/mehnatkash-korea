import { STU_EVENTS } from "./students_data.js";
import { toggle as toggleReminder } from "./reminders.js";
// JSON API for a future Telegram Mini App (same Worker, same core). Auth = Telegram initData validated server-side
// (HMAC-SHA256 with key = HMAC("WebAppData", bot_token)); initDataUnsafe is never trusted.
import { Store } from "./store.js";
import { searchListings, parseQuery, profileComplete, isStudent, scholarships } from "./core/search.js";
import { VISAS, RADIUS_CHOICES } from "./config.js";
import { restrictedForStudent, isStudentVisa } from "./core/restrict.js";
import { visaFits } from "./core/match.js";
import { JOB_SYN, fold } from "./core/textsearch.js";
/** uz (Latin/Cyrillic) / ru / en words → Korean post terms (≤4 LIKE terms). */
export function expandQuery(q) {
  const f = fold(q).trim(), terms = new Set(q.trim() ? [q.trim()] : []);
  for (const w of f.split(" ").filter((x) => x.length >= 3)) for (const c of Object.values(JOB_SYN)) if (c.v.some((v) => v.startsWith(w) || w.startsWith(v))) c.ko.slice(0, 2).forEach((k) => terms.add(k));
  return [...terms].slice(0, 4);
}
import { LOCALES } from "./i18n.js";
import { catalogApi, catalogOn, featuredBiz, promoOn } from "./catalog.js";
import { profileApi, profileV2On, photoOn } from "./profile_api.js";
import { view as fxView, refreshFx } from "./fx.js";
// Home news slide: best 3 Yonhap stories for foreigners/migrants by keyword score (+ city bonus, mild recency decay). poster = our own topic art (assets/news/*.svg).
const NEWS_KW = [
  ["visa", 6, /\b(visas?|immigra\w*|foreign (residents?|nationals?|workers?|students?)|migrants?|E-9|E-7|D-2|D-4|F-4|H-2|employment permit|deport\w*|undocumented|illegal (stay|residents?)|refugees?|naturali[sz]\w*|multicultural)\b/i],
  ["jobs", 5, /\b(jobs?|employment|unemploy\w*|hiring|labou?r|workers?|workplace|industrial accidents?|minimum wage|wages?|overtime|working hours)\b/i],
  ["students", 4, /\b(international students?|universit(y|ies)|scholarships?|TOPIK|Korean language|tuition|GKS)\b/i],
  ["economy", 3, /\b(econom\w*|inflation|prices?|won|exchange rate|interest rates?|BOK|exports?|GDP|rent|housing|consumer)\b/i],
  ["weather", 2, /\b(weather|typhoon|heavy rain|heat ?wave|cold wave|snow|fine dust|monsoon|earthquake)\b/i],
  ["safety", 2, /\b(safety|fire|accident|crash|scam|fraud|police|disease|outbreak|vaccin\w*)\b/i],
];
const NEWS_NEG = /\b(K-pop|BTS|idol|drama|film|baseball|football|soccer|golf|North Korea'?s? (leader|missile)|BLACKPINK)\b/i;
export function topNews(rows, city = "", nowSec = Date.now() / 1000) {
  const cre = city ? new RegExp(`\\b${city}\\b`, "i") : null;
  return rows.map((r) => { const t = `${r.title} ${r.sum || ""}`; let score = 0, poster = "general", best = 0;
      for (const [k, w, re] of NEWS_KW) if (re.test(t)) { score += w; if (w > best) { best = w; poster = k; } }
      if (cre?.test(t)) score += 3; if (NEWS_NEG.test(r.title)) score -= 4;
      score -= Math.max(0, (nowSec - r.pub) / 86400) * 0.5;
      return { ...r, score: Math.round(score * 10) / 10, poster }; })
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score || b.pub - a.pub).slice(0, 3);
}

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

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
// F-02: request caps for /api/app/*, counted in the existing D1 `counters` table (Store.hit). Two counter rows written
// per request; the daily cap also bounds D1 rows_written for this surface on the free plan. Env knobs: APP_RATE_LIMIT /
// APP_RATE_DAY (used by tests and by the operator during an incident). 429 carries retry-after.
export const APP_RATE = { perMin: 60, day: 20000 };
export const appRate = (env = {}) => ({ perMin: Math.max(1, +env.APP_RATE_LIMIT || APP_RATE.perMin), day: Math.max(1, +env.APP_RATE_DAY || APP_RATE.day) });
/** 0 = allowed, else seconds to wait. Admin traffic counts too: the limits are far above normal use. */
export async function rateLimit(store, uid, env) {
  const lim = appRate(env);
  if ((await store.hit("rl:app:day", 86400)) > lim.day) return 60;
  return (await store.hit(`rl:app:u:${uid}`, 60)) > lim.perMin ? 60 : 0;
}
const PUBLIC_FIELDS = ["lang", "age", "gender", "nationality", "langs", "korean", "study_year", "weekend_only", "uni", "edu", "major", "visa", "prov", "code", "radius", "prefs", "alerts"];
const pick = (u) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, u?.[k] ?? null]));

export async function handleApi(request, env, path) {
  const tgUser = await validateInitData(request.headers.get("x-telegram-init-data") || "", env.BOT_TOKEN);
  if (!tgUser?.id) return json({ ok: false, error: "unauthorized" }, 401);
  const store = await new Store(env.DB).init();
  if (path.startsWith("/api/app/")) {
    const wait = await rateLimit(store, tgUser.id, env);
    if (wait) return json({ ok: false, error: "rate_limited", retry_after: wait }, 429, { "retry-after": String(wait) });
    return appApi(request, env, path, store, tgUser);
  }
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
      if (RADIUS_CHOICES.includes(body.radius)) patch.radius = body.radius;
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
    return json({ ok: true, admin, loc: env.LOC_REFRESH === "true" || (env.LOC_REFRESH === "admin" && admin), carousel: env.HOME_CAROUSEL === "true" || (env.HOME_CAROUSEL === "admin" && admin), catalog: catalogOn(env, admin), grid: env.GRID_MERGE === "true" || (env.GRID_MERGE === "admin" && admin), promo: promoOn(env, admin), profile_v2: profileV2On(env, admin), profile_photo: profileV2On(env, admin) && photoOn(env, admin), hub_count_off: env.HUB_COUNT_OFF === "true" || (env.HUB_COUNT_OFF === "admin" && admin), halal_food: env.HALAL_FOOD === "true" || (env.HALAL_FOOD === "admin" && admin), trim: env.HUBS_TRIM === "true" || (env.HUBS_TRIM === "admin" && admin), support: env.SUPPORT === "true" || (env.SUPPORT === "admin" && admin), counts: Object.fromEntries(fresh.results.map((r) => [r.kind, r.n])), user: { id: tgUser.id, first_name: tgUser.first_name }, profile: u ? { ...pick(u), lat: u.lat, lng: u.lng, place: u.place } : null, complete: profileComplete(u), saved });
  }
  if (path === "/api/app/profile" || path.startsWith("/api/app/profile/")) return profileApi(request, env, path, store, tgUser, admin);
  if (path === "/api/app/biz" || path.startsWith("/api/app/biz/")) return catalogApi(request, env, path, store, tgUser, admin);
  if (path === "/api/app/list") {
    const kind = ["job", "intern", "volunteer", "social"].includes(sp.get("kind")) ? sp.get("kind") : "job";
    const q = (sp.get("q") || "").trim().slice(0, 40), prov = (sp.get("prov") || "").slice(0, 20), emp = ["full", "part", "daily"].includes(sp.get("emp")) ? sp.get("emp") : "";
    const visa = /^[A-Z]-\d{1,2}$/.test(sp.get("visa") || "") ? sp.get("visa") : "", byDl = sp.get("sort") === "deadline";
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const off = Math.min(600, Math.max(0, +sp.get("offset") || 0)), like = `%${q}%`, ex = expandQuery(q);
    const limit = isStudentVisa(visa) ? 60 : 30;
    const { results } = await db.prepare(`SELECT ${LIST_COLS} FROM listings WHERE kind = ?1 AND hidden = 0 AND flag IS NULL AND last_seen > ?2
      AND (?3 = '' OR title LIKE ?4 OR company LIKE ?4 OR place LIKE ?4 OR title LIKE ?10 OR title LIKE ?11 OR title LIKE ?12) AND (?5 = '' OR prov = ?5) AND (?6 = '' OR emp = ?6)
      AND (?8 = 0 OR deadline >= ?9)
      ORDER BY ${byDl ? "deadline ASC" : "first_seen DESC"} LIMIT ${limit} OFFSET ?7`).bind(kind, Math.floor(Date.now() / 1000) - 7 * 86400, q, like, prov, emp, off, byDl ? 1 : 0, today, ...[1, 2, 3].map((i) => (ex[i] ? `%${ex[i]}%` : "\u0000"))).all();
    // F-04: `visa` used to be bound and compared to itself (no-op). Now the VISA_RULES actually filter, using the same
    // hard rules the bot applies: a visa that cannot legally take a sector never sees those posts.
    const fits = visa ? results.filter((l) => visaFits(l, visa)) : results;
    const items = isStudentVisa(visa) ? fits.filter((l) => !restrictedForStudent(l)).slice(0, 30) : fits.slice(0, 30);
    return json({ ok: true, kind, offset: off, next: off + results.length, more: results.length >= limit, student_filter: isStudentVisa(visa), items });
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
  // Home carousel (owner 2026-10-21 02:07 KST): rates + local news + admin-managed promotions. HOME_CAROUSEL: "admin" = admin only, "true" = everyone.
  const carouselOn = env.HOME_CAROUSEL === "true" || (env.HOME_CAROUSEL === "admin" && admin);
  if (path === "/api/app/home") {
    if (!carouselOn) return json({ ok: false, error: "forbidden" }, 403);
    let fx = await store.kvGet("fx:data");
    if (!fx && admin) { await refreshFx(store, { force: true }).catch(() => null); fx = await store.kvGet("fx:data"); }
    const city = String(sp.get("city") || "").replace(/[^A-Za-z ]/g, "").slice(0, 20) || "Seoul", day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const promos = ((await store.kvGet("promo:list")) || []).filter((p) => (!p.city || p.city === "all" || p.city === city) && (!p.start || p.start <= day) && (!p.end || p.end >= day))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).slice(0, 5);
    const { results } = await db.prepare("SELECT id, src, topic, title, url, pub, sum FROM news ORDER BY pub DESC LIMIT 60").all().catch(() => ({ results: [] }));
    const news = topNews(results, city, Date.now() / 1000).map((r) => ({ ...r, sum: r.sum ? JSON.parse(r.sum) : null }));
    const featured = promoOn(env, admin) ? await featuredBiz(env, admin) : null;
    return json({ ok: true, city, fx: fxView(fx), promos, news: featured ? [] : news, featured });
  }
  if (path === "/api/app/promos") {
    if (!admin) return json({ ok: false, error: "forbidden" }, 403);
    let list = (await store.kvGet("promo:list")) || [];
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (b.del) list = list.filter((p) => p.id !== b.del);
      else {
        const s = (v, n) => String(v ?? "").trim().slice(0, n), https = (v) => (/^https:\/\/[^\s"'<>]+$/.test(s(v, 400)) ? s(v, 400) : ""), dt = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v, 10)) ? s(v, 10) : "");
        const p = { id: /^[a-z0-9]{6,16}$/.test(b.id || "") ? b.id : Math.random().toString(36).slice(2, 10), title: s(b.title, 120), img: https(b.img), link: https(b.link) || (/^https:\/\/t\.me\//.test(b.link || "") ? s(b.link, 200) : ""),
          city: s(b.city, 20) || "all", start: dt(b.start), end: dt(b.end), order: Math.max(-99, Math.min(999, parseInt(b.order) || 0)) };
        if (!p.title) return json({ ok: false, error: "title" }, 400);
        if (list.length >= 50 && !list.some((x) => x.id === p.id)) return json({ ok: false, error: "limit" }, 429);
        list = [...list.filter((x) => x.id !== p.id), p].sort((a, b2) => a.order - b2.order);
      }
      await store.kvSet("promo:list", list);
    }
    return json({ ok: true, items: list });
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
    const flags = Object.fromEntries(["MINIAPP_PUBLIC", "HOME_CAROUSEL", "LOC_REFRESH", "CATALOG", "GRID_MERGE", "PROMO_SLIDE", "SUPPORT", "HUBS_TRIM", "HALAL_FOOD", "HUB_COUNT_OFF", "PROFILE_V2", "PROFILE_PHOTO", "BUTTON_STYLE_ENABLED", "CUSTOM_EMOJI_ENABLED", "PAYMENTS_ENABLED", "CHANNEL_DIGEST_ENABLED"].map((k) => [k, env[k] ?? null]));
    return json({ ok: true, now: t, stats: { users: users.n, dau: dau.n, wau: wau.n, saved: saved.n, halal_views: hv.n || null }, kinds: kinds.results,
      runs: runs.results.map((r) => ({ ...r, error: r.error ? String(r.error).slice(0, 80) : null })), flags, channel: env.CHANNEL_ID ? String(env.CHANNEL_ID).replace(/^-100/, "") : null });
  }
  return json({ ok: false, error: "not_found" }, 404);
}
