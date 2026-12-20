# Security Policy

Mehnatkash Korea is a public Telegram bot and Mini App for foreigners in Korea — user profiles (nationality, visa, education, location), saved jobs and applications, and privileged admin endpoints are all in scope. We take reports about this repository and its Telegram bot seriously.

## Reporting a vulnerability

**Please do not open a public GitHub issue for security problems.**

Use GitHub's private vulnerability reporting (**Security → Report a vulnerability** on this repository) and include:

- the affected endpoint, file or commit,
- clear reproduction steps (a curl command or screenshots help),
- the potential impact (what data or action could be reached),
- whether you found it on the live bot, the Mini App, or in local code.

We aim to acknowledge reports within **48 hours** and to follow up with a fix or mitigation timeline. Please give us reasonable time to fix the issue before public disclosure, and only test against accounts and data you own.

## Scope

In scope:

- the Telegram bot webhook (`/telegram`) and bot commands,
- the Mini App (`/app/`, `/app/halal/`) and its `/api/app/*` endpoints,
- `/admin/*` and `/health` routes,
- the source code in this repository.

Out of scope: volumetric / denial-of-service attacks, spam, social engineering, and findings that only affect the public demo/anonymous screens.

## Security design (what this repo already does)

- **Telegram auth** — every `/api/app/*` call must carry a valid `X-Telegram-Init-Data` header: HMAC-SHA256 with the bot token plus an `auth_date` freshness check. `initDataUnsafe` is never trusted; missing/forged data gets `401`.
- **Webhook vs admin** — Telegram webhook deliveries are checked against `WEBHOOK_SECRET`; admin endpoints and the deep `/health` payload use a **separate `ADMIN_SECRET`** and deny every call while it is unset.
- **Rate limits** — `/api/app/*` is rate-limited per user and per day inside the free-plan budget; chat updates are rate-limited too.
- **Hardened responses** — both Mini App shells send a Content-Security-Policy; callback data is capped at 64 bytes; user text is escaped before HTML rendering.
- **No secrets in the repo** — `BOT_TOKEN`, `WEBHOOK_SECRET`, `ADMIN_SECRET`, `DATA_GO_KR_KEY`, `GEMINI_API_KEY` and any other keys live only as Cloudflare Worker secrets. `.dev.vars`, `.env*`, `secrets/`, `*.db`, `node_modules/`, `.wrangler/` are git-ignored.
- **Data deletion** — `/delete` removes the user's profile, saved items, applications, reminders, entitlements and referral links.

Thanks for helping keep job seekers' data safe.
