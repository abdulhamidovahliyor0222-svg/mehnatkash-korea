# Mehnatkash Korea — `@mehnatkash_korea_bot`

**A free Telegram bot + Mini App that helps foreigners in Korea find work, study and settle in.**

Jobs, internships, volunteering and social activities matched to the user's **visa**; scholarships, TOPIK / KIIP / EPS-TOPIK dates and a deadline tracker; AI drafts for CVs and applications; a halal food & mosque map; prayer times and qibla; a Korean-learning audio course; and a Students hub with 62 universities, 30 scholarships, 39 language schools and visa guides.

> UI languages: **Uzbek (Latin, with automatic Cyrillic transliteration)**, **English** and **Russian**. Built on a Cloudflare Worker + D1 + Workers AI free-tier stack, with a dependency-free Mini App.

---

## ✨ What it does

| Area | Details |
|---|---|
| 💼 **Jobs** | Collects public listings from K-HIRE, JOBPLOY, 고용24 Work24, Busan public-sector jobs, ALIO public institutions, Jobicy remote and more; rankings are **visa-first** (D-2/D-4 hour caps, E-9/E-7 rules, minimum-wage check, language/TOPIK fit, distance and preferences). Duplicates are merged, expired posts auto-drop. |
| 🔎 **Search** | Free-text search in Uzbek, Russian, English or Korean (typos and transliteration tolerated), saved searches with daily alerts, inline-style share links. |
| 🗓 **Deadlines** | One-tap reminders for TOPIK / KIIP / EPS-TOPIK registration windows, scholarship openings, ARC expiry and course deadlines (cron-sent at 08:00 KST). |
| 🤖 **AI helper** | Workers AI text models (with a Gemini fallback) draft CVs, 자기소개서, cover letters, employer messages and study plans; FLUX generates banners; a safety filter blocks IDs, passports, certificates and similar. **Drafts only** — the bot never submits applications or forwards CVs. |
| 🥙 **Halal & mosques** | 47 community-verified halal places in 14 cities plus 298 mosques/prayer rooms, an interactive Halal map Mini App (Leaflet/OSM), online halal shops, and daily prayer times (MWL calculation) with qibla direction. |
| 🎓 **Students hub** | Universities, scholarships, language schools, TOPIK/visa guides and step-by-step "how to apply" guides, with source + last-checked dates on every card. |
| 🗣 **Learn Korean** | 230 pre-generated Korean audio clips (phrases + Hangul), slow-playback mode, and a phrasebook. |
| 👤 **Profile & Premium** | 8-step onboarding (visa, language, education, location), profile v2 with photo, invite links, and a Telegram Stars premium scaffold (currently disabled). |

---

## 🏗 Architecture

```
Telegram (Bot API webhook + Mini App)
        │  X-Telegram-Bot-Api-Secret-Token · initData HMAC
        ▼
┌──────────────────────────────────────────────────────────────┐
│  Cloudflare Worker  (src/index.js)                           │
│  · /telegram   bot updates (private chat, callbacks, inline)  │
│  · /app/*      Mini App shells (served from generated assets) │
│  · /api/app/*  Mini App JSON API (initData auth, rate-limited)│
│  · /admin/*    admin endpoints (x-admin-secret, deny if unset)│
│  · /health     public health; deep health needs admin secret  │
│  · scheduled() cron */5: one rotating collection task + daily │
└───────┬───────────────────────┬───────────────┬───────────────┘
        │                       │               │
   ┌────▼─────┐         ┌───────▼──────┐  ┌─────▼──────────┐
   │ D1 (SQL) │         │ Workers AI   │  │ Static assets  │
   │ listings │         │ + Gemini     │  │ (Korean audio, │
   │ users kv │         │ fallback     │  │ logos, images) │
   └──────────┘         └──────────────┘  └────────────────┘
        │
        └─ collectors (src/collect.js + src/sources/*) → public job/event/festival APIs
```

### Project layout

| Path | Role |
|---|---|
| `src/index.js` | Worker entry: routing, Mini App API, admin routes, cron. |
| `src/bot.js`, `src/ui/*` | Bot update router, signup state machine, screens, cards, i18n (uz / uz_cyrl / en / ru). |
| `src/core/*` | Visa-first matching, ranking, search, query parser, text search. |
| `src/sources/*` | Collectors: K-HIRE, JOBPLOY, Work24, Work24 Open API, Busan jobs, ALIO, 1365, VisitKorea, Jobicy, Linkareer, keyed adapters. |
| `src/collect.js`, `src/reminders.js`, `src/announce.js` | Cron tasks, deadline planner, announcement builder. |
| `src/ai.js`, `src/voice.js`, `src/fx.js` | AI provider chain, voice transcription, currency rates. |
| `src/halal_data.js`, `src/mosque_data.js`, `src/students_data.js`, `src/curated.js` | Built-time curated datasets (halal places, mosques, Students hub events, TOPIK/KIIP/EPS schedules). |
| `src/app_assets.js`, `src/miniapp_assets.js`, `src/schema.js` | **Generated** bundles (Mini App HTML, Halal map, D1 schema). Do not edit by hand. |
| `public/app/`, `public/halal-map/` | Mini App source (vanilla JS/HTML/CSS, dark/light themes, 4 languages). |
| `data/` | Source datasets & research notes (halal places, mosques, universities, scholarships, groups, logos). |
| `scripts/` | Builders: `build-app.mjs`, `build-halal-map.py`, `bundle-halal-map.py`, `build_schema.py`, `learn-data.mjs`, `students-data.mjs`, `admin.py`, `broadcast.mjs`… |
| `test/` | `node:test` suite (178 tests) over a real local D1 (miniflare via wrangler) + fake Telegram/AI. |
| `schema.sql` | D1 database schema. |

---

## 🧰 Stack

- **Runtime:** Cloudflare Workers (ES modules) · D1 · Workers AI · Static Assets
- **Frontend:** vanilla JS/HTML/CSS Mini App (no framework, no bundler)
- **Integrations:** Telegram Bot API + WebApp `initData`, data.go.kr / Work24 / K-HIRE / JOBPLOY public APIs, OpenStreetMap Nominatim & Leaflet, Gemini (fallback)
- **Tests:** Node.js `node --test` + `miniflare` (through `wrangler getPlatformProxy`)

---

## 🚀 Getting started

**Requirements:** Node.js 20+ (24 recommended for tests), a Cloudflare account with Workers + D1, and a Telegram bot from BotFather.

```bash
git clone https://github.com/abdulhamidovahliyor0222-svg/mehnatkash-korea.git
cd mehnatkash-korea
npm install

# 1. Create the D1 database and put its id in wrangler.toml → [[d1_databases]].database_id
npx wrangler d1 create mehnatkash-korea
npx wrangler d1 execute mehnatkash-korea --remote --file schema.sql

# 2. Secrets (never committed; set as Worker secrets or via local secrets/<name> files)
npx wrangler secret put BOT_TOKEN        # Telegram bot token
npx wrangler secret put WEBHOOK_SECRET   # validates Telegram webhook deliveries
npx wrangler secret put ADMIN_SECRET     # guards /admin/* and deep /health (deny while unset)
# optional: DATA_GO_KR_KEY, GEMINI_API_KEY, WORK24_API_KEY, SARAMIN_API_KEY, AI_API_KEY

# 3. Local dev / tests
npm test                    # node --test test/*.test.mjs (local D1 via miniflare)
npx wrangler dev            # run the Worker locally

# 4. Deploy (see deploy.sh — build schema, run tests, d1 execute, wrangler deploy, setWebhook)
npx wrangler deploy
```

### Configuration (`wrangler.toml`)

| Var | Purpose |
|---|---|
| `ADMIN_ID` | Telegram user id of the bot admin (placeholder by default — set your own; admin endpoints additionally require `ADMIN_SECRET`). |
| `BOT_USERNAME` | Bot @username used in links. |
| `PUBLIC_URL` | Public origin for Mini App links. |
| `MINIAPP_PUBLIC`, `HOME_CAROUSEL`, `CATALOG`, `PROFILE_V2`, `SUPPORT` … | Feature flags. |
| `PAYMENTS_ENABLED` | Telegram Stars payments — off by default. |
| `CHANNEL_ID` | Channel id used when channel digests are enabled. |
| `WORK24_OPENAPI_ENABLED`, `NEWS_ENABLED` | Optional collectors — off by default. |

### Useful commands

| Command | What it does |
|---|---|
| `npm test` | Run the whole test suite (`node --test test/*.test.mjs`) |
| `node scripts/build-app.mjs` | Rebuild `src/app_assets.js` + `src/students_data.js` after editing `public/app/*` |
| `python3 scripts/bundle-halal-map.py` | Re-bundle `public/halal-map/*` into `src/miniapp_assets.js` |
| `python3 scripts/build_schema.py` | Rebuild `src/schema.js` from `schema.sql` |
| `python3 scripts/admin.py stats` | Listing counts by source / province (needs admin secret) |
| `python3 scripts/admin.py collect 40` | Run every collection task once |

---

## 🔐 Security & privacy

- **Telegram identity:** every Mini App API call must carry a valid `X-Telegram-Init-Data` header (HMAC-SHA256 with the bot token, `auth_date` freshness check); `initDataUnsafe` is never trusted. No valid initData → `401`.
- **Webhook & admin separation:** Telegram deliveries are validated with `WEBHOOK_SECRET`; admin routes and the deep health payload use a **separate `ADMIN_SECRET`** and fail closed while it is unset.
- **Per-user limits:** `/api/app/*` is rate-limited per user and per day to stay within the free-plan budget.
- **Hardened surfaces:** both Mini App shells send a Content-Security-Policy; every callback query is answered; callback data is capped at 64 bytes.
- **No secrets in the repo:** tokens and API keys live only as Worker secrets (or git-ignored `secrets/` files locally). `.dev.vars`, `.env*`, `*.db`, `*.sqlite`, `node_modules/`, `.wrangler/` are ignored.
- **Minimal data:** the bot never submits applications or forwards CVs; `/delete` removes the user's profile, saved items, applications, entitlements, listings, avatars and referral links.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

---

## 📜 Legal & etiquette notes

- **Never charge job seekers.** Charging for placement requires a registered private employment agency in Korea (Employment Security Act Arts. 19/32); the bot only links to original listings and makes drafts.
- Collectors use public pages/APIs that allow access (robots / ToS respectful); sites that forbid scraping (Albamon, JobKorea, KOWORK, Peoplenjob…) are skipped.
- Visa information is informational only ("confirm with 1345 / HiKorea").
- Mehnatkash Korea is an independent community project, not affiliated with any employer, university or government body. Logos belong to their owners and are used for identification only.

---

## 📄 License

[MIT](LICENSE).
