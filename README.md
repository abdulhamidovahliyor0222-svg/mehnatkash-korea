# Mehnatkash Korea — @mehnatkash_korea_bot

A free public Telegram bot for foreigners in Korea: 💼 jobs, 🎓 internships, 🤝 volunteering, 🎉 social activities,
🎓💰 scholarships (students only), 📝 exams in Korea (TOPIK, KIIP, EPS-TOPIK), ✍️ CV and application drafts,
🎨 an image studio, a ⏰ deadline tracker, 🚨 safety tips, and 💎 Premium, which is switched off for now.
UI languages: **Uzbek Latin (default)**, Uzbek Cyrillic (transliterated automatically), English and Russian.

- Worker: `https://mehnatkash-korea.allen-ali.workers.dev` (Cloudflare Workers free plan, D1 `mehnatkash-korea`, Workers AI).
- It is separate from `allen-telegram-edge` and does not touch Allen's edge, the box bridge or their webhook.
- Webhook: `/telegram` with the `X-Telegram-Bot-Api-Secret-Token` check. Public `/health`; the deep `/health` and `/admin/*` need `X-Admin-Secret`.
- No LLM is used in job search. A cron job collects listings into D1. Users read only from D1.

## Architecture
```
src/index.js        fetch: /telegram · /health · /api/* (Mini App) · /assets-dyn/* (header art) · /admin/*; scheduled()
src/bot.js          update router: private chat, callbacks, inputs, deep links, inline mode, payments, (groups — on hold)
src/ui/*.js         signup state machine (Step x/8), sections, cards, UI kit (one panel edited in place)
src/core/*.js       UI-agnostic core: match/rank (visa-first), search, query parser, scholarships, exams
src/sources/*.js    K-HIRE, JOBPLOY, Work24 parsers + keyed adapters (Saramin, Work24 API, 1365)
src/collect.js      cron: one task per 3-min tick (40 tasks ≈ 2 h cycle) + reminders 08:00 / alerts 09:00 KST
src/ai.js           swappable text provider (Workers AI default, OpenAI-compatible via env), FLUX images, quotas, safety filter
src/i18n*.js        all strings (uz/en/ru) + uz→uz_cyrl transliteration (src/translit.js)
src/config.js       rules with sources + last-checked dates: D-2/D-4 hour caps, visa rules, minimum wage, limits, Stars prices
src/curated.js      TOPIK 2026 sessions, KIIP, EPS, universities, scholarships, Global Centers (last checked 2026-10-19)
```
Concurrency and safety:
- Stateless Worker. All state is in D1: `users.step` holds the signup or input state, and `kv u:<id>:*` holds results, saved searches and bookings.
- Updates are deduplicated by `update_id`.
- Rate limits: 40 updates/min and 12 searches/min per user. Broadcasts are paced well under 30 msg/s.
- Telegram 429 responses are retried using `retry_after`. Callback data is at most 64 bytes.

## UX (from the AGEE synthesis and Telegram's bot guidelines)
- A persistent 6-button bottom keyboard (💼 Jobs · 🔎 Search · ⭐ Saved / 🏠 Menu · 👤 Profile · 🌐 Language) plus inline buttons inside each section. Every screen has Back and Home.
- One panel message, edited in place. Each section has a header image shown as a large link preview. `answerCallbackQuery` runs on every tap.
- Command menu, set per language with `setMyCommands` and language_code (default/uz/en/ru): `/start /menu /search /lang /help`.
  - `setMyDescription` and `setMyShortDescription` are also set per language.
  - Hidden aliases still work: /jobs /profile /prefs /settings /delete /saved /portfolio /exams /deadlines /premium.
- Signup is about 30–60 s: language, then 8 steps with "Step x/8" and a progress bar.
  - Steps: privacy + scam warning → age → gender → nationality → languages (✅ toggles) + Korean (TOPIK) → education (+major/year) → **visa (required)** → location (share, or province → district, or skip) + radius.
  - Then a summary to confirm, then real listings right away.
  - Back/Cancel on every step. A stale button shows "out of date" and re-renders the current step.
- Results: 4 per page, sorted by soonest deadline by default (toggle ⭐ Best match).
  - Each card shows: title, company, place + haversine km, pay/shift, the quoted visa line, "why it fits", warnings, source, posted date, deadline, apply method and a link.
  - Buttons per card: ✍️ Apply help, 🚩 Report, 📤 Share.
  - Every page shows the scam warning. Visa notes come with "not legal advice — ☎️ 1345 / HiKorea".
- Free-text search in any language and script ("cafe Haeundae", "zavod Gimhae", "Пусан кафе", "편의점 알바 부산 해운대") is parsed into kind, category, place, part/full time, weekend and language.
- ⭐ Saved searches (up to 5) with daily alerts at 09:00 KST.
- Deep links: `?start=job_<id>`, `ref_<uid>`, `uni_<slug>`, `city_<prov>`.

**Inspirations** (verified to exist): @BotFather (in-place menus), @DurgerKingBot (official Mini App demo), and @Vote, @Like, @SpamBot, @TriviaBot, @GameBot, @Music, @YouTube from Telegram's bot guidelines. Also @QuizBot, @PollBot, @ControllerBot. Design rules come from core.telegram.org/bots/features and the 5-model AGEE synthesis (/workspace/mehnatkash_synthesis.md).

## Matching and ranking (no LLM)
Filters run in this order:
1. **Visa first.** Hide flagged posts (외국인 불가, discriminatory, below minimum wage). Hide "F visa only" posts for non-F users. Hide posts with an explicit visa list (K-HIRE "지원 가능 비자", JOBPLOY "E7 Sponsorship") that doesn't include the user's visa.
   - D-2/D-4: no full-time; no factory, construction, delivery-rider or language-academy work; part-time permission note.
   - E-9: only foreigner-targeted posts in EPS sectors.
   - E-7: only full-time professional posts.
2. Gender and age requirements ("우대" is not a requirement), and education.
3. Languages: hide posts needing zh/ja/vi/mn/ne the user lacks, and Korean more than one TOPIK level above the user's. Boost posts needing no Korean, English posts, and en/ru/uz.
4. Location: haversine distance within the radius (10/15/50 km), or same province when coordinates are unknown.
5. Preferences: job types, categories, minimum pay.
6. D-2/D-4 weekly hour cap computed from the shift pattern (`HOUR_CAPS`, last checked 2026-10-19, source Study in Korea / HiKorea rule from July 2023), with a "weekend only" toggle.

Other rules:
- Duplicates across sources are merged by normalized title, company and province. Source priority: K-HIRE > JOBPLOY > Work24.
- Listings auto-expire after the deadline, after 14 days, or 4 days after they disappear from the source. A "🔥 closes today" badge is shown.
- **Minimum wage 2026**: ₩10,320/h, ₩2,156,880/month (209 h), ₩82,560/day (MOEL notice 2025-47, verified on minimumwage.go.kr).
  - Hourly pay below the minimum is flagged and hidden.
  - Monthly or annual pay is flagged only if it is clearly full-time and more than 10% under the minimum.
  - Daily pay isn't checked, because shift lengths vary.

## Sources
| Source | Status | Why |
|---|---|---|
| **K-HIRE** (khire.co.kr, Albaheaven's foreigner service) | ✅ live, 16 regional pages | robots allows /job/; foreigner-only board with visa and language fields; link back |
| **JOBPLOY** (jobploy.kr, English) | ✅ live, 7 list pages (all/visa/part-time) | robots allows /en/recruit; the ToS copy ban applies to members (we don't log in) |
| **고용24 Work24** (government) | ✅ live, 16 regions + 인턴 keyword | public government listings; robots allows; link back |
| Saramin / **KoMate** | 🔑 needs `SARAMIN_API_KEY` (oapi.saramin.co.kr) | ToS forbids crawling; the official API adapter is ready |
| Work24 Open API | 🔑 needs `WORK24_API_KEY` | adapter ready (cleaner than HTML) |
| **1365** volunteering, VisitKorea TourAPI festivals | 🔑 needs `DATA_GO_KR_KEY` (data.go.kr) | robots/connection blocked; the official API adapter is ready |
| Albamon (외국인), JobKorea | ⛔ skipped | no public API; ToS forbid automated collection |
| KOWORK | ⛔ skipped | ToS explicitly ban crawling (크롤링) |
| Linkareer | ⏳ not yet | robots allows, but it is a JS-rendered (Next.js) app; next candidate |
| Peoplenjob | ⛔ skipped | robots `Disallow: /` |
| Klik | ⛔ dead | service closed (redirects to JobKorea) |
| Craigslist, Meetup | ⛔ link only | ToS forbid scraping |
| Seoul/Busan/Gwangju Global Centers, Study in Korea, Socinet, EPS, HiKorea | 📌 curated + link | JS-only or no machine-readable pages; each entry has a last-checked date |

Put a key in `secrets/<name>` (e.g. `secrets/saramin_api_key`) and rerun `./deploy.sh`. The adapter turns on by itself.

Note: in 2026 Gwangju and Jeonnam merged into **전남광주통합특별시**. Work24 uses region 12000 and K-HIRE uses 062 for both. Addresses are mapped back to the former Gwangju gu or Jeonnam si/gun districts.

## AI (Workers AI, swappable)
- **Text: drafts only.** Text runs on `@cf/google/gemma-4-26b-a4b-it`, falling back to `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. Set `AI_PROVIDER=openai` + `AI_BASE_URL` + `AI_API_KEY` to use any OpenAI-compatible provider.
  - Tasks: CV, 자기소개서, text improvement, cover letter, Korean message to an employer, interview tips, scholarship study plan, exam form helper (steps and pre-drafted answers), name romanization.
  - Replies come in the user's UI language.
  - The bot never submits applications or forms, never pays, and **never forwards CVs to employers** (Employment Security Act).
- **Images.** `@cf/black-forest-labs/flux-1-schnell` makes profile banners and CV headers. `@cf/black-forest-labs/flux-2-klein-4b` does light photo retouching (multipart).
  - A safety filter blocks IDs, passports, ARC, diplomas, certificates, stamps, bank cards, explicit content and face swaps.
- **Limits.** Per user per day (KST): 5 AI drafts and 2 images free; Premium gets 60 and 20. Global caps: 2000 AI and 300 images. Over the limit, users see a friendly "try again tomorrow".

## Premium (PAYMENTS_ENABLED=false)
- **Now:** "Coming soon" + waitlist. A consulting request form (topic, online or in person, language, city, time) saves to the waitlist.
- **Never charged:** job-search help. Job-search consulting is always free, because charging job seekers for placement needs a registered agency (Employment Security Act Arts. 19/32).
- **Ready for later:** Telegram Stars (XTR):
  - `sendInvoice` with an empty `provider_token`, `pre_checkout_query` checks, `successful_payment` → D1 entitlements with an expiry, and admin `/refund <uid> <charge_id>` (`refundStarPayment`).
  - Prices: 30 days Premium 250⭐, 50 AI credits 100⭐, 60-minute consult 750⭐.
- **Talk to admin (Premium):** messages are relayed to Ali (100000000). Ali replies by replying to the relayed message or with `/reply`. Allen never answers public users.
- **Admin tools (Ali only):** `/admin` stats, `/sources`, `/grant`, `/ban`, `/unban`.

### Payment options for a foreign student in Korea (research, 2026-10-19)
- **Telegram Stars**: this works without a Korean business.
  - Payouts go through Fragment in TON (now "Gram"): at least 1,000 Stars, each sale is held up to 21 days, and the rate is about $0.013 per Star.
  - Only the bot owner can withdraw. 2-step verification is required, plus a TON wallet.
  - Apple and Google rules require Stars for digital goods inside Telegram.
- **Toss Payments, PortOne, KG Inicis, NICE**: these need a Korean business registration (사업자등록증) and a merchant contract (PG심사).
- **Stripe**: South Korea is not a supported country for accounts (stripe.com/global, checked 2026-10). A Korean individual can be paid only through a US merchant-of-record platform using Stripe Connect Express (e.g. Polar).
- **PayPal**: Korean personal accounts can receive international payments, but there are fees and withdrawal limits. It is not suitable for domestic KRW checkout.
- **Legal note:** a D-2 student may not run a business or earn business income without immigration permission (체류자격 외 활동허가). Before turning on PAYMENTS_ENABLED, Ali should get permission or operate through an eligible entity.
  - Running an online job-information service also requires a report (신고) to MOEL (Employment Security Act Art. 23).
  - Paid placement requires registration (Art. 19). Visa filing and official translation are licensed 행정사 work.

## Inline mode
The code is ready, but inline mode is off at BotFather (`supports_inline_queries: false`). To enable it: BotFather → `/setinline` → @mehnatkash_korea_bot. Placeholder text:
- **`Ish qidirish: kafe Pusan…`** (Uzbek default)
- en: "Search jobs: cafe Busan…"
- ru: "Поиск работы: кафе Пусан…"

The 📤 Share buttons use `t.me/share/url`, so they work today without inline mode.

## Channel and groups
- Ali decided the channel isn't needed now. The digest code exists but `CHANNEL_DIGEST_ENABLED="false"` (channel -1003928489475).
- Group code (city-scoped /jobs, admin /city, scam-link deletion) is in place but on hold; it isn't advertised.

## Mini App readiness
- JSON API in the same Worker: `GET/POST /api/profile`, `GET /api/search?q=…|kind=&cat=&nationwide=1&page=`, `GET /api/scholarships`.
- Auth uses the `X-Telegram-Init-Data` header, validated server-side with HMAC-SHA256 (key = HMAC("WebAppData", bot token)) plus an `auth_date` age check. `initDataUnsafe` is never trusted.
- The UI is not built yet.

## Phase 2 ideas
- Auto-apply on behalf of users, only where legal. It must not forward CVs to employers without a registered agency.
- A Telegram Mini App (`web_app` menu button and `startapp` links) on top of `/api/*`.
- Linkareer adapter, more Global Center events, K-HIRE detail-page visa lines.

## Phase 2, pending legal check (NOT built)
Paid employer badges · referral fees · sponsored listings · white-label version · paid mock tests · CV design services · employer ads.
(Employer-paid features first need the MOEL job-information service report and employer identity checks. Any fee from job seekers needs agency registration.)

## Operate
```
./deploy.sh                          # tests → D1 schema → deploy → secrets (stdin) → setWebhook/commands/descriptions → health
python3 scripts/admin.py stats       # listing counts by source/province
python3 scripts/admin.py collect 40  # run every collection task once (polite: 2 at a time)
python3 scripts/admin.py selftest 1  # Workers AI text + image + edit
python3 scripts/admin.py headers     # (re)generate section header images
node --test test/                    # 64 tests (local D1 + fake Telegram + fake AI); QA crawl: node qa/crawl.mjs
```
`./deploy.sh` drops pending updates when it re-sets the webhook. For code-only updates use `npx wrangler deploy`.
