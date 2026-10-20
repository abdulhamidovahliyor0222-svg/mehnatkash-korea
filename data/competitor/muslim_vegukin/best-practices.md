# Best practices from @muslim_vegukin_bot, applied to Mehnatkash Korea
Sources: features.md, web-research.md, screenshots/00–03 (mapped 2026-10-20 KST). These are ideas only. None of their text, data or images is reused. Where a pattern can't be confirmed from those files, it says so.

## 1. Onboarding
- **Greet the user by first name after /start, then show the menu in the same message.** Their menu arrives straight after /start with "choose a service" plus one-line pointers to switch to Russian or English (screenshot 01).
  - How we'd do it: /start → "Salom, {first_name}" with the main menu and a 3-language switch row in one message, with no multi-step wizard before any value.
- **A clear "what can this bot do" description and a feedback group link in the bio** (features.md Identity; group @MuslimVegukin has about 5.9K members).
  - How we'd do it: set a bot description listing jobs, scholarships, exams, halal food and AI help, and put a support/feedback group link in the bio.
- **Ask for a setting only when a feature needs it.** For example, they ask for the madhab only when prayer times open.
  - How we'd do it: ask for the city and visa type the first time a user opens Jobs or Halal, not at /start, and save the answers to the profile.

## 2. Menu structure
- **A grid of color-coded inline buttons, with wide rows for headline features and paired rows for the rest** (screenshot 01).
  - How we'd do it: full-width rows for Jobs and Halal food, two-up rows for Internships/Scholarships, Volunteering/Exams, AI help/Profile, and a language row at the bottom.
- **A small corner icon on buttons that open a Mini App, so it's clear which taps leave the chat** (features.md button tree).
  - How we'd do it: add a consistent marker (for example a ↗ suffix) on every web_app button, and keep plain buttons for chat flows.
- **The menu message is edited in place on language switch instead of sending a new one** (features.md navigation notes).
  - How we'd do it: use editMessageText for language and sub-menu navigation so the chat doesn't fill up with old menus.
- **An "Asosiy menyu" (main menu) return on every sub-flow.**
  - How we'd do it: every sub-screen ends with ⬅️ Back and 🏠 Menu inline buttons.

## 3. Location ask flow
- **Offer three ways to find nearby places: share live location, type any address, or open the Mini App** (Oshxona flow; the search tabs "around me" and "around another address").
  - How we'd do it: Halal food gets [Pick city] (our existing list, as the default), [📍 Near me] (optional share) and [🔎 Type address/station], so GPS is never required.
- **Accept Korean addresses or a bare city name in the free-text search, with an example placeholder** (for example a Seoul Gangnam street address).
  - How we'd do it: geocode the typed text with the Kakao Local API and show an example in both Uzbek and Korean in the prompt.
- **Show distance (km) on each result card** (result format: city / name / address / phone / distance / photos link).
  - How we'd do it: when location or an address is given, sort our city list by distance and add the km next to the Kakao/Naver links.
- **If geolocation is denied, show a guide modal explaining how to enable it** (prayer Mini App).
  - How we'd do it: on a denial, show a one-tap fallback to the city picker plus a short "how to enable" tip, never a dead end.

## 4. Mini App entry points and layout
- **Each feature has both a bot flow and a "Web App version" button, so users pick chat or a richer UI** (prayer, restaurants, mosques, shops).
  - How we'd do it: keep the chat flows for Jobs, Halal and Exams and add a "Open in app" button that opens the same filtered view in a Mini App.
- **One Mini App host with path-per-feature (/places?type=…, /housing, /hikorea, …).**
  - How we'd do it: one Mini App with routes such as /jobs, /scholarships, /halal?city=, /exams, deep-linked from each bot button with the current filters.
- **A top status pill plus the key number first** (prayer Mini App: location pill, next-prayer countdown, then the timeline).
  - How we'd do it: open the Jobs view with a city/visa pill and a "N new jobs today" headline, and the Exams view with a countdown to the next TOPIK/EPS-TOPIK date.
- **Tabs inside the Mini App: browse / mine / alerts / post** (housing has E'lonlar / E'lonlarim / Xabarnoma / Joylash).
  - How we'd do it: give Jobs the tabs All / Saved / Alerts / Applied.
- **Category chips and a load-more grid** (barcode store pages).
  - How we'd do it: add chips for Halal (Restaurant / Kebab / Bakery / Shop / Online) and Jobs (factory, farm, construction, service), with paginated loading.
- **A settings sheet for advanced options instead of cluttering the main view** (prayer calculation method and madhab sheet).
  - How we'd do it: put the filters (salary range, visa E-9/D-2/D-4/F, language level) in a bottom sheet.

## 5. Reliability and trust touches
- **Listings expire automatically after 30 days, can be extended, and show their age ("19 h", "2 d", a "Yangi" tag)** (housing).
  - How we'd do it: give every job and halal listing a posted or verified date, a "New" tag under 48 h, and auto-hide after 30 days unless re-verified.
- **Crowd contributions are labeled as "User submitted"** (barcode DB).
  - How we'd do it: tag each place as ✅ Verified (address and map pin checked) or 👥 User-suggested, and show the verified date.
- **A clear disclaimer that the verdict isn't a fatwa** (barcode).
  - How we'd do it: add a short note on Halal food that the halal status is self-declared or certified, and name the certifier where one exists.
- **Users can suggest a missing place, with an admin in the loop** ("Add new address", feedback group).
  - How we'd do it: add a "Suggest a place" form whose entries go to a moderation queue and only go live after we verify the address and map pin.
- **A one-time, short-lived invite link to the job group, which prevents link scraping and spam** (Ish e'lonlari, 15 s link).
  - How we'd do it: when we share community groups, generate per-user expiring invite links.
- **Reach on more than one channel (WhatsApp mirror bot).**
  - How we'd do it (later): consider a WhatsApp or web mirror only after the Telegram flows are stable.

## 6. Language handling
- **The language switch is always visible on the main menu, with hints in all three languages** (screenshot 01).
  - How we'd do it: keep a bottom-row 🇺🇿/🇷🇺/🇬🇧 switch and save the choice to the profile.
- **Accept Korean input (addresses) regardless of the UI language.**
  - How we'd do it: always accept Korean, Latin and Cyrillic city names (for example "Busan / Пусан / 부산") in search.
- **A built-in translator (uz ↔ ko/en/ru).**
  - How we'd do it: expose AI help as a "Translate" quick action, for example for job ads and landlord messages, inside our existing AI help.

## 7. Retention: reminders and alerts
- **Location-and-radius alerts (5/10/15/20 km or custom) for new housing ads.**
  - How we'd do it: Job alerts by city plus a radius and category, and Halal "new place near you" alerts, delivered as Telegram messages.
- **A HiKorea appointment-slot watcher that sends a Telegram message when a slot opens (33 offices).**
  - How we'd do it: consider an equivalent "deadline watcher" for our own domain: scholarship deadlines, TOPIK/EPS registration openings and internship closing dates, each with reminders 7 days and 1 day before.
- **A daily habit hook (prayer countdown, a "daily pick" of random Q&A).**
  - How we'd do it: an opt-in daily digest at a time the user picks, with 3 new jobs for their city, 1 scholarship and an exam tip.
- **An aggregator that watches 50+ job groups and re-posts filtered ads into one channel.**
  - How we'd do it: dedupe and filter jobs from public sources into our feed, with source and date shown and scam patterns screened out.
- **A curated, city-grouped directory of community groups (job groups for about 38 cities, "Korea life" channels).**
  - How we'd do it: add a "Useful links" section grouped by city and topic (embassy, insurance, visa, legal), re-checked monthly.

## Pain points to avoid
- **Lookup works only by location or a typed address, with no city picker.** Their places can't be browsed by city at all, and our research enumerated 0 places. We should keep our city list as the default and treat GPS as an optional extra.
- **Menus differ across languages.** The Uzbek menu has 13 items, Russian 6 (+Support) and English 4, and the Mini Apps are Uzbek-only. Every feature should exist in all three languages, with missing translations falling back to Uzbek text rather than hiding the feature.
- **Stale reply keyboards open the wrong Mini App.** The restaurant section's Web App button opened the Prayer Mini App the first time. We should remove or replace the reply keyboard (ReplyKeyboardRemove) when leaving a section and prefer inline web_app buttons.
- **Mixing reply keyboards and inline menus** in one section is confusing. We should pick one per flow.
- **Mini Apps that are hard to leave, with an extra "Open page" confirm on every launch.** The files only record the confirm prompt. The "hard to close" part comes from the brief and wasn't separately observed. Every Mini App screen should get a visible Back/Close (Telegram BackButton and close()) and a "Return to bot" action.
- **The donation page shows a private person's bank account.** That looks informal and raises trust questions. If we ever take support, it should go through an official business account or a payment provider, with a clear note on what the money pays for.
- **Stale crowd listings.** User-posted ads and "User submitted" data have no "last updated" date outside housing, and some ads are 27 days old. Every listing should show a verified or posted date, expire automatically, and get a "report outdated/scam" button.
- **No halal certificate or rating fields on place cards.** Our cards should show the halal status source and recent recommendation or complaint notes.
- **Lookalike bots in search** (several near-identical names). We should claim the obvious variants of our handle and link the official bot from our channel and bio.
- **Ad banners inside utility screens** (the advertiser promo inside the restaurant finder). If we monetize, ads should be clearly labeled and kept out of core lookup results.
