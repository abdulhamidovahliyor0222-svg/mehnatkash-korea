# Contributing to Mehnatkash Korea

Thanks for taking the time to improve Mehnatkash Korea! It is a small, focused Telegram bot + Mini App for foreigners in Korea, and contributions that keep the codebase fast, free-tier friendly and accurate for job seekers are especially welcome.

## Getting started

```bash
git clone https://github.com/abdulhamidovahliyor0222-svg/mehnatkash-korea.git
cd mehnatkash-korea
npm install
npm test            # node --test test/*.test.mjs (local D1 via miniflare + fake Telegram/AI)
```

**Requirements:** Node.js 20+ (24 recommended).

### Useful commands

| Command | What it does |
|---|---|
| `npm test` | Full test suite (bot flows, Mini App API, parsers, matching, halal map, students hub) |
| `node scripts/build-app.mjs` | Rebuild `src/app_assets.js` and `src/students_data.js` after changing `public/app/*` |
| `python3 scripts/bundle-halal-map.py` | Re-bundle `public/halal-map/*` into `src/miniapp_assets.js` |
| `python3 scripts/build_schema.py` | Rebuild `src/schema.js` from `schema.sql` |
| `npx wrangler dev` | Run the Worker locally |

## Pull request checklist

1. **Create a branch** — please open a PR from a feature branch (`feat/...`, `fix/...`, `docs/...`) instead of pushing to `main`.
2. **Keep it focused** — one behaviour change per PR is easiest to review.
3. **Run the tests** — `npm test` must pass (CI runs it on every PR).
4. **Regenerate generated files** — after editing `public/app/*` run `node scripts/build-app.mjs`; after editing `public/halal-map/*` run `python3 scripts/bundle-halal-map.py`; after editing `schema.sql` run `python3 scripts/build_schema.py`. Commit the regenerated `src/*_assets.js` / `src/schema.js`.
5. **All languages** — user-facing text ships in Uzbek (Latin + Cyrillic), English and Russian. Add new strings in all locales (`src/i18n*.js`).
6. **No personal data or secrets** — never commit tokens, API keys, real Telegram user ids, phone numbers, emails or real chat screenshots. Tests use fake ids and fake Telegram/AI mocks.
7. **Respect the sources** — only use public sources whose `robots.txt` / terms allow access; add a new source as an adapter in `src/sources/` with a test fixture.

## Commit style

Short, imperative summaries are appreciated, e.g.:

```
fix(api): rate-limit /api/app/* per user
feat(halal): add weekly course materials
```

## Reporting issues

- Bugs and ideas: open a GitHub issue.
- Security problems: follow [SECURITY.md](SECURITY.md) — please do not file public issues for vulnerabilities.

## License

By contributing you agree that your contributions are licensed under the [MIT License](LICENSE).
