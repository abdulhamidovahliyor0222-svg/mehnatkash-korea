// Mini App Profile v2 (PROFILE_V2 flag, owner 2026-10-21 15:10 KST): read/write the same users fields the bot uses.
// Auth: caller already validated Telegram initData (tgUser). Every field is validated; unknown keys are ignored.
import { VISAS, RADIUS_CHOICES, normRadius } from "./config.js";
import { PROVINCES, districtsOf, nearestDistrict, province } from "./geo.js";
import { NATS, LANGS, EDUS, EXP_CATS } from "./ui/signup.js";
import { t, LOCALES } from "./i18n.js";
import { placeName } from "./core/search.js";

// Profile photo (PROFILE_PHOTO flag, owner 2026-10-21 15:41 KST): custom ≤256 px JPEG in D1 (avatars), else Telegram photo proxied
// server-side (Bot API getUserProfilePhotos/getFile; the bot token never reaches the client) and edge-cached 24 h.
export const photoOn = (env, admin) => env.PROFILE_PHOTO === "true" || (env.PROFILE_PHOTO === "admin" && admin);
export const PHOTO_MAX = 80000;   // bytes after base64 decode
const b64bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
export function parsePhoto(data) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof data === "string" ? data : "");
  if (!m) return { error: "format" };
  let b; try { b = b64bytes(m[1]); } catch { return { error: "format" }; }
  if (b.length < 200 || b[0] !== 0xff || b[1] !== 0xd8) return { error: "format" };
  if (b.length > PHOTO_MAX) return { error: "too_big" };
  return { bytes: b };
}
const imgRes = (bytes, type = "image/jpeg") => new Response(bytes, { headers: { "content-type": type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
async function tgPhoto(env, uid) {
  const f = env.__fetch || ((...a) => fetch(...a)), base = (env.TG_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
  const key = new Request(`https://mk-cache.invalid/tg-avatar/${uid}`);
  const cache = globalThis.caches?.default;
  if (cache) { const hit = await cache.match(key).catch(() => null); if (hit) return hit; }
  const call = async (m, p) => { const r = await f(`${base}/bot${env.BOT_TOKEN}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) }); const j = await r.json().catch(() => ({})); return j.ok ? j.result : null; };
  try {
    const ph = await call("getUserProfilePhotos", { user_id: uid, limit: 1 });
    const sizes = ph?.photos?.[0]; if (!sizes?.length) return null;
    const sz = sizes.find((x) => x.width >= 160) || sizes.at(-1);
    const file = await call("getFile", { file_id: sz.file_id }); if (!file?.file_path) return null;
    const r = await f(`${base}/file/bot${env.BOT_TOKEN}/${file.file_path}`);
    if (!r.ok) return null;
    const buf = await r.arrayBuffer(); if (buf.byteLength > 512000) return null;
    const out = new Response(buf, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
    if (cache) await cache.put(key, out.clone()).catch(() => {});
    return out;
  } catch { return null; }
}
async function photoApi(request, env, path, store, tgUser) {
  const db = env.DB, id = tgUser.id;
  if (path === "/api/app/profile/photo" && request.method === "GET") {
    const row = await db.prepare("SELECT img FROM avatars WHERE user_id = ?").bind(id).first();
    if (row?.img) return imgRes(b64bytes(row.img));
    const t = await tgPhoto(env, id);
    return t ? imgRes(await t.arrayBuffer()) : json({ ok: false, error: "no_photo" }, 404);
  }
  if (request.method !== "POST") return json({ ok: false, error: "method" }, 405);
  if (path === "/api/app/profile/photo/reset") { await db.prepare("DELETE FROM avatars WHERE user_id = ?").bind(id).run(); return json({ ok: true, custom: false }); }
  const body = await request.json().catch(() => null);
  const r = parsePhoto(body?.data);
  if (r.error) return json({ ok: false, error: r.error }, r.error === "too_big" ? 413 : 400);
  const b64 = body.data.slice(body.data.indexOf(",") + 1);
  await db.prepare("INSERT INTO avatars (user_id, img, ts) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET img = excluded.img, ts = excluded.ts").bind(id, b64, Math.floor(Date.now() / 1000)).run();
  return json({ ok: true, custom: true });
}

export const profileV2On = (env, admin) => env.PROFILE_V2 === "true" || (env.PROFILE_V2 === "admin" && admin);
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const BL = (l) => (l === "ko" ? "en" : LOCALES.includes(l) ? l : "en");   // bot strings exist for uz/uz_cyrl/en/ru
const strip = (s) => String(s).replace(/<[^>]+>/g, "").trim();

/** Validate a client patch → { patch } or { error, field }. `u` = current user row. */
export function validatePatch(body, u) {
  const p = {}, prefs = { ...(u.prefs || {}) }, bad = (field) => ({ error: "invalid", field });
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (has("visa")) { if (!VISAS.includes(body.visa)) return bad("visa"); p.visa = body.visa; }
  if (has("age")) { const a = body.age; if (a === null || a === "") p.age = null; else if (Number.isInteger(+a) && +a >= 16 && +a <= 80) p.age = +a; else return bad("age"); }
  if (has("gender")) { if (![null, "male", "female"].includes(body.gender)) return bad("gender"); p.gender = body.gender; }
  if (has("nationality")) { if (body.nationality !== null && !NATS.includes(body.nationality)) return bad("nationality"); p.nationality = body.nationality; }
  if (has("langs")) { if (!Array.isArray(body.langs) || body.langs.some((x) => !LANGS.includes(x))) return bad("langs"); p.langs = [...new Set(body.langs)]; }
  if (has("korean")) { const k = body.korean; if (k === null) p.korean = null; else if (/^[0-6]$/.test(String(k))) p.korean = String(k); else return bad("korean"); }
  if (has("edu")) {
    if (body.edu !== null && !EDUS.includes(body.edu)) return bad("edu"); p.edu = body.edu;
    if (!["student", "prospective"].includes(body.edu)) p.major = null;
    if (body.edu !== "student") p.study_year = null;
  }
  const edu = has("edu") ? p.edu : u.edu;
  if (has("major") && ["student", "prospective"].includes(edu)) { const m = body.major === null ? null : String(body.major).replace(/[<>]/g, "").trim().slice(0, 80); p.major = m || null; }
  if (has("study_year") && edu === "student") { const y = body.study_year; if (y === null) p.study_year = null; else if (Number.isInteger(+y) && +y >= 0 && +y <= 5) p.study_year = +y; else return bad("study_year"); }
  if (has("exp")) { const keys = EXP_CATS.map((c) => c.k); if (!Array.isArray(body.exp) || body.exp.some((x) => !keys.includes(x))) return bad("exp"); prefs.exp = [...new Set(body.exp)]; p.prefs = prefs; }
  if (has("radius")) { if (!RADIUS_CHOICES.includes(+body.radius)) return bad("radius"); p.radius = +body.radius; }
  if (has("lat") || has("lng")) {
    const lat = +body.lat, lng = +body.lng;
    if (!(lat > 32 && lat < 39.5 && lng > 124 && lng < 132)) return bad("loc");
    const d = nearestDistrict(lat, lng); if (!d) return bad("loc");
    Object.assign(p, { prov: d.p, code: d.c, lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000, place: d.en });
  } else if (has("prov")) {
    if (body.prov === null) Object.assign(p, { prov: null, code: null, lat: null, lng: null, place: null });
    else {
      const pr = province(body.prov); if (!pr) return bad("prov");
      if (body.code) { const d = districtsOf(pr.k).find((x) => x.c === body.code); if (!d) return bad("code"); Object.assign(p, { prov: d.p, code: d.c, lat: d.lat, lng: d.lng, place: d.en }); }
      else Object.assign(p, { prov: pr.k, code: null, lat: pr.lat, lng: pr.lng, place: pr.en });
    }
  }
  if (has("alerts")) { if (![0, 1, true, false].includes(body.alerts)) return bad("alerts"); p.alerts = body.alerts ? 1 : 0; }
  if (has("dl_rem")) { if (typeof body.dl_rem !== "boolean") return bad("dl_rem"); prefs.no_dl = !body.dl_rem; p.prefs = prefs; }
  if (has("lang")) { if (!LOCALES.includes(body.lang)) return bad("lang"); p.lang = body.lang; }
  return { patch: p };
}

/** Option labels from the bot's own strings (so bot and app read the same). */
export function profileMeta(lang) {
  const L = BL(lang), pn = (p) => (lang === "ko" ? p.ko : placeName(L, p.k));
  return {
    visas: VISAS.map((v) => [v, v === "Other" ? strip(t(L, "visa_Other")) : v]),
    nats: NATS.map((n) => [n, strip(t(L, `n_${n}`))]), langs: LANGS.map((x) => [x, strip(t(L, `l_${x}`))]),
    korean: [0, 1, 2, 3, 4, 5, 6].map((n) => [String(n), strip(t(L, `k${n}`))]), edus: EDUS.map((e) => [e, strip(t(L, `e_${e}`))]),
    years: [0, 1, 2, 3, 4, 5].map((n) => [n, strip(t(L, `y${n}`))]), exp: EXP_CATS.map((c) => [c.k, strip(t(L, `c_${c.k}`))]),
    provs: PROVINCES.map((p) => [p.k, pn(p)]), districts: Object.fromEntries(PROVINCES.map((p) => [p.k, districtsOf(p.k).map((d) => [d.c, lang === "ko" ? d.ko || d.en : d.en])])),
    blangs: [["uz", "Oʻzbekcha"], ["uz_cyrl", "Ўзбекча"], ["en", "English"], ["ru", "Русский"]],
  };
}

export const outProfile = (u) => ({ visa: u.visa, age: u.age ?? null, gender: u.gender ?? null, nationality: u.nationality ?? null, langs: u.langs || [], korean: u.korean ?? null,
  edu: u.edu ?? null, major: u.major ?? null, study_year: u.study_year ?? null, exp: u.prefs?.exp || [], prov: u.prov ?? null, code: u.code ?? null, place: u.place ?? null,
  radius: normRadius(u.radius), alerts: u.alerts ? 1 : 0, dl_rem: !u.prefs?.no_dl, lang: u.lang });

export async function profileApi(request, env, path, store, tgUser, admin) {
  if (!profileV2On(env, admin)) return json({ ok: false, error: "not_found" }, 404);
  if (path === "/api/app/profile/photo" || path === "/api/app/profile/photo/reset") {
    if (!photoOn(env, admin)) return json({ ok: false, error: "not_found" }, 404);
    return photoApi(request, env, path, store, tgUser);
  }
  if (path === "/api/app/profile/meta") return json({ ok: true, meta: profileMeta(new URL(request.url).searchParams.get("lang") || "en") });
  const u = await store.user(tgUser.id);
  if (path === "/api/app/profile" && request.method === "GET") {
    const photo_custom = photoOn(env, admin) ? !!(await env.DB.prepare("SELECT 1 x FROM avatars WHERE user_id = ?").bind(tgUser.id).first()) : false;
    return json({ ok: true, exists: !!u, profile: u ? outProfile(u) : null, photo_custom });
  }
  if (request.method !== "POST") return json({ ok: false, error: "method" }, 405);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ ok: false, error: "bad_json" }, 400);
  if (path === "/api/app/profile/delete") {
    if (body.confirm !== "DELETE") return json({ ok: false, error: "confirm" }, 400);
    if (u) await store.deleteUser(tgUser.id);   // same as bot /delete
    return json({ ok: true, deleted: !!u });
  }
  if (path !== "/api/app/profile") return json({ ok: false, error: "not_found" }, 404);
  if (!u) return json({ ok: false, error: "no_user" }, 404);
  const r = validatePatch(body, u);
  if (r.error) return json({ ok: false, error: r.error, field: r.field }, 400);
  if (Object.keys(r.patch).length) await store.patchUser(tgUser.id, r.patch);
  return json({ ok: true, profile: outProfile(await store.user(tgUser.id)) });
}
