import { APP_HTML } from "./app_assets.js";
import { HALAL_APP_HTML, HALAL_APP_DATA } from "./miniapp_assets.js";
// Mehnatkash Korea — Cloudflare Worker entry: Telegram webhook, health, Mini App API, header images, cron.
import { handleUpdate } from "./bot.js";
import { scheduled as cron, collectTasks, runTask, sendDigest } from "./collect.js";
import { handleApi, validateInitData } from "./api.js";
import { bizLogo } from "./catalog.js";
import { Store } from "./store.js";
import { keyStatus } from "./sources/keyed.js";
import { TEXT_MODEL, IMG_MODEL, EDIT_MODEL, runText } from "./ai.js";

export const VERSION = "1.0.0";
const json = (d, s = 200) => new Response(JSON.stringify(d, null, 1), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

function safeEq(a, b) { a = String(a || ""); b = String(b || ""); if (!a || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
// F-01 (audit 2026-10-28): the admin key is its own secret. WEBHOOK_SECRET now authenticates Telegram deliveries only,
// so it can be rotated without breaking /admin/*, and a leaked delivery header no longer unlocks admin. Unset = deny.
const adminOk = (req, env) => !!env.ADMIN_SECRET && safeEq(req.headers.get("x-admin-secret"), env.ADMIN_SECRET);
// F-08: one CSP for both Mini App shells. Inline <script>/<style> are part of the built bundle, hence 'unsafe-inline' for
// script/style (there is no 'unsafe-eval'). Images may come from any https host because admin-approved promos carry remote
// artwork; everything that can execute stays same-origin, telegram.org or the pinned Leaflet CDN. frame-ancestors matters
// only for Telegram Web, which embeds the Mini App in an iframe.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://telegram.org https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://api.telegram.org",
  "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");
const HTML_HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "content-security-policy": CSP,
  "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" };
const html = (body) => new Response(body, { headers: HTML_HEADERS });

/** Header art for section panels (shown as large link previews). Flat vector, no text. */
export const HEADERS = {
  home: "Korean city skyline at dusk with a suspension bridge and a hilltop tower, small friendly people silhouettes walking",
  jobs: "a cafe counter with a coffee cup, a delivery box and a briefcase arranged as simple icons on a table",
  intern: "a university building with a graduation cap and a closed laptop under a tree",
  volunteer: "two pairs of hands planting a young tree in a Korean park, a watering can beside it",
  social: "a festival evening with paper lanterns strung over a street and people chatting, empty speech bubbles",
  portfolio: "a closed leather folder, a fountain pen and a coffee mug on a desk",
  profile: "a location pin above a round avatar silhouette",
  signup: "an open door leading onto a Korean street with hanok roofs and modern buildings",
  studio: "a paint palette, a camera and picture frames in a creative studio",
  deadlines: "an hourglass, an alarm bell and a blank calendar page with one circled square",
  settings: "three interlocking gears and two round toggle switches",
  premium: "a softly glowing star above an open gift box",
};
const STYLE = "deep navy blue background with warm amber and coral accents and soft cream highlights";
// Flux renders words from the prompt as text, so no hex codes, no "no text" phrases, no screens or papers with writing.
const headerPrompt = (s) => `Wordless flat vector illustration of ${s}, ${STYLE}, minimalist geometric shapes, centered composition, matte colors, simple and calm`;

function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function bytesToB64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/telegram" && request.method === "POST") {
      if (!safeEq(request.headers.get("x-telegram-bot-api-secret-token"), env.WEBHOOK_SECRET)) return new Response("forbidden", { status: 403 });
      let update;
      try { update = await request.json(); } catch { return new Response("bad request", { status: 400 }); }
      ctx.waitUntil(handleUpdate(env, update, { waitUntil: (p) => ctx.waitUntil(p) }));
      return new Response("ok");
    }
    if (path === "/health") {
      const base = { ok: true, service: "mehnatkash-korea", version: VERSION };
      if (!adminOk(request, env)) return json(base);
      const store = await new Store(env.DB).init();
      const [stats, runs, ls] = await Promise.all([store.stats(), store.sourceRuns(), store.listingStats()]);
      return json({ ...base, stats, payments_enabled: env.PAYMENTS_ENABLED, digest_enabled: env.CHANNEL_DIGEST_ENABLED, channel: env.CHANNEL_ID, ai: !!env.AI,
        models: { text: env.AI_TEXT_MODEL || TEXT_MODEL, image: IMG_MODEL, edit: EDIT_MODEL }, keyed: keyStatus(env), tasks: collectTasks(env).length, runs, listings: ls });
    }
    if (path === "/app" || path === "/app/") return html(APP_HTML);
    if (path === "/app/halal" || path === "/app/halal/") return html(HALAL_APP_HTML);
    if (path === "/app/halal/places.json") {   // owner 2026-10-20: map data only for verified Telegram users (admin-only until MINIAPP_PUBLIC)
      const u = await validateInitData(request.headers.get("x-telegram-init-data") || "", env.BOT_TOKEN || "");
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", vary: "x-telegram-init-data" };
      if (!u?.id) return new Response('{"ok":false,"error":"unauthorized"}', { status: 401, headers: hdr });
      if (env.MINIAPP_PUBLIC !== "true" && String(u.id) !== String(env.ADMIN_ID)) return new Response('{"ok":false,"error":"forbidden"}', { status: 403, headers: hdr });
      return new Response(HALAL_APP_DATA, { headers: hdr });   // prebuilt constant string: no JSON work per request
    }
    if (path.startsWith("/biz/logo/")) return bizLogo(env, parseInt(path.slice(10)) || 0);
    if (path.startsWith("/api/")) return handleApi(request, env, path);
    const am = path.match(/^\/assets-dyn\/([a-z]+)\.jpg$/);
    if (am) {
      // Edge cache first: decoding a ~300 KB base64 header costs 5–30 ms CPU, a cache hit ~0.
      const cache = typeof caches !== "undefined" ? caches.default : null;
      const key = new Request(url.toString(), { method: "GET" });
      const hit = cache && (await cache.match(key).catch(() => null));
      if (hit) return hit;
      const store = await new Store(env.DB).init();
      const b64 = await store.kvGet(`img:${am[1]}`);
      if (!b64) return new Response("not found", { status: 404 });
      const res = new Response(b64ToBytes(b64), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
      if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(key, res.clone()).catch(() => {}));
      return res;
    }
    if (path.startsWith("/admin/")) {
      if (!adminOk(request, env) || request.method !== "POST") return new Response("forbidden", { status: 403 });
      const store = await new Store(env.DB).init();
      if (path === "/admin/collect") {
        const tasks = collectTasks(env), i = +url.searchParams.get("i") || 0;
        if (i < 0 || i >= tasks.length) return json({ ok: false, n: tasks.length }, 400);
        return json({ task: tasks[i], ...(await runTask(env, store, tasks[i])) });
      }
      if (path === "/admin/header") {
        const name = url.searchParams.get("name");
        if (!HEADERS[name]) return json({ ok: false, names: Object.keys(HEADERS) }, 400);
        const r = await env.AI.run(IMG_MODEL, { prompt: headerPrompt(HEADERS[name]), steps: 6 });
        if (!r?.image) return json({ ok: false, error: "no image" }, 502);
        await store.kvSet(`img:${name}`, r.image);
        const list = new Set((await store.kvGet("hdr:list")) || []); list.add(name);
        await store.kvSet("hdr:list", [...list]);
        return json({ ok: true, name, bytes: b64ToBytes(r.image).length });
      }
      if (path === "/admin/selftest") {
        const out = {};
        // provider=gemini (admin only): skip Workers AI so the Gemini fallback is exercised; gm= overrides GEMINI_MODEL
        const gemOnly = url.searchParams.get("provider") === "gemini";
        if (gemOnly) env = { ...env, AI: null, ...(url.searchParams.get("gm") ? { GEMINI_MODEL: url.searchParams.get("gm") } : {}) };
        if (gemOnly) out.model = env.GEMINI_MODEL || "gemini-flash-latest";
        if (gemOnly && url.searchParams.get("re")) env.GEMINI_REASONING = url.searchParams.get("re");
        if (gemOnly && url.searchParams.get("list") === "1") {
          const r = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/models", { headers: { authorization: `Bearer ${env.GEMINI_API_KEY}` } });
          const j = await r.json().catch(() => ({}));
          return json({ status: r.status, models: (j.data || []).map((m) => m.id).filter((x) => /flash/.test(x)).slice(0, 40) });
        }
        const tt = Date.now();
        try { const s = await runText(env, [{ role: "user", content: "Reply with one short Uzbek Latin sentence welcoming a student to Korea." }], { maxTokens: 120 }); out.text = { ok: !!s, ms: Date.now() - tt, sample: s.slice(0, 160) }; } catch (e) { out.text = { ok: false, error: String(e.message || e).slice(0, 200) }; }
        if (!gemOnly) try { const r = await env.AI.run(IMG_MODEL, { prompt: headerPrompt("a small teal circle"), steps: 2 }); out.image = { ok: !!r?.image, bytes: r?.image ? b64ToBytes(r.image).length : 0 }; } catch (e) { out.image = { ok: false, error: String(e.message || e).slice(0, 200) }; }
        const task = url.searchParams.get("task");
        if (task) {
          const { draft } = await import("./ai.js");
          const t0 = Date.now();
          const mdl = url.searchParams.get("model"), tok = +url.searchParams.get("tokens") || undefined;
          const env2 = mdl ? { ...env, AI_TEXT_MODEL: mdl } : env;
          try { const s = await draft(env2, url.searchParams.get("lang") || "uz", task, { visa: "D-2", prov: "busan", nat: "uzbekistan" }, { what: "TOPIK", url: "https://www.topik.go.kr", title: "카페 바리스타 모집", company: "Test", place: "Busan" }, { timeoutMs: 25000, ...(tok ? { maxTokens: tok } : {}) }); out.draft = { ok: !!s, ms: Date.now() - t0, chars: s.length, sample: s.slice(0, 200) }; }
          catch (e) { out.draft = { ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 200) }; }
        }
        if (url.searchParams.get("edit") === "1") {
          try {
            const src = await store.kvGet("img:profile") || (await store.kvGet("img:home"));
            const { editImage } = await import("./ai.js");
            const res = src ? await editImage(env, b64ToBytes(src)) : null;
            out.edit = { ok: !!res, bytes: res?.length || 0 };
          } catch (e) { out.edit = { ok: false, error: String(e.message || e).slice(0, 200) }; }
        }
        return json(out);
      }
      if (path === "/admin/digest-preview") {
        // Builds the digest without sending unless CHANNEL_DIGEST_ENABLED is true (it is false by default).
        return json({ result: await sendDigest(env, store, { call: async () => { throw new Error("preview only"); } }, new Date().toISOString().slice(0, 10)) });
      }
      return new Response("not found", { status: 404 });
    }
    return new Response("Mehnatkash Korea bot — https://t.me/mehnatkash_korea_bot", { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(env, event.scheduledTime).then((r) => console.log(JSON.stringify({ event: "tick", r })), (e) => console.error(JSON.stringify({ event: "tick_failed", error: String(e?.message || e).slice(0, 200) }))));
  },
};
void bytesToB64;
