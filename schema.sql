-- Mehnatkash Korea D1 schema (idempotent).
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,            -- Telegram user id (private chat id == user id)
  lang TEXT NOT NULL DEFAULT 'en',   -- ui language: uz | en | ru
  step TEXT,                         -- signup / input state machine step (NULL = idle)
  consent_at INTEGER,
  age INTEGER, gender TEXT, nationality TEXT,
  langs TEXT NOT NULL DEFAULT '[]',  -- spoken: ko en uz ru
  korean TEXT,                       -- self-rated Korean as TOPIK level 0..6 (0 = none)
  study_year INTEGER,                -- for D-2 hour caps (1..4, 5 = graduate)
  weekend_only INTEGER NOT NULL DEFAULT 0,
  arc_expiry TEXT,                   -- optional, user-entered, for visa extension reminders
  uni TEXT,                          -- optional university slug (course-registration reminders, uni_ deep links)
  ref INTEGER,                       -- referrer user id (ref_ deep link)
  edu TEXT, major TEXT,              -- none | hs | student | prospective | bachelor | master
  visa TEXT,
  prov TEXT, code TEXT, lat REAL, lng REAL, place TEXT,
  radius INTEGER NOT NULL DEFAULT 30,  -- km: 10 | 30 | 50 (RADIUS_CHOICES in src/config.js)
  prefs TEXT NOT NULL DEFAULT '{}',  -- {cats:[], emp:[], min_pay:0}
  alerts INTEGER NOT NULL DEFAULT 0,
  panel_id INTEGER,                  -- message id of the in-place panel
  cv TEXT,                           -- user's own background notes for AI drafting (they typed it)
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER, updated_at INTEGER, seen_at INTEGER
);
CREATE INDEX IF NOT EXISTS users_alerts ON users(alerts);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, kind TEXT NOT NULL, cat TEXT,
  title TEXT NOT NULL, company TEXT, place TEXT, place_ko TEXT, prov TEXT, lat REAL, lng REAL,
  pay_text TEXT, pay_hourly INTEGER, emp TEXT, lang TEXT, langs TEXT, korean TEXT, visas TEXT, sponsor INTEGER,
  foreigner INTEGER, gender TEXT, age_min INTEGER, age_max INTEGER, edu INTEGER, deadline TEXT, url TEXT NOT NULL,
  posted TEXT, visa_line TEXT, visa_only INTEGER, shift TEXT, apply TEXT, dkey TEXT, flag TEXT,
  reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
  first_seen INTEGER, last_seen INTEGER
);
CREATE INDEX IF NOT EXISTS listings_dkey ON listings(dkey);
CREATE TABLE IF NOT EXISTS reports (listing_id TEXT NOT NULL, user_id INTEGER NOT NULL, reason TEXT, ts INTEGER NOT NULL, PRIMARY KEY (listing_id, user_id));
CREATE INDEX IF NOT EXISTS listings_kind_geo ON listings(kind, lat, lng);
CREATE INDEX IF NOT EXISTS listings_kind_prov ON listings(kind, prov);
CREATE INDEX IF NOT EXISTS listings_seen ON listings(last_seen);
CREATE INDEX IF NOT EXISTS listings_kind_seen ON listings(kind, last_seen);
CREATE INDEX IF NOT EXISTS listings_kind_cat ON listings(kind, cat, last_seen);

CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS updates (update_id INTEGER PRIMARY KEY, ts INTEGER);
CREATE TABLE IF NOT EXISTS counters (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reminders (user_id INTEGER NOT NULL, item TEXT NOT NULL, due TEXT NOT NULL, label TEXT, sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, item, due));
CREATE INDEX IF NOT EXISTS reminders_due ON reminders(sent, due);
CREATE TABLE IF NOT EXISTS entitlements (user_id INTEGER NOT NULL, plan TEXT NOT NULL, until INTEGER NOT NULL, credits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, plan));
CREATE TABLE IF NOT EXISTS payments (charge_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, product TEXT NOT NULL, stars INTEGER NOT NULL,
  status TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS waitlist (user_id INTEGER NOT NULL, product TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (user_id, product));
CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, topic TEXT, slot TEXT, lang TEXT, city TEXT,
  mode TEXT, status TEXT NOT NULL DEFAULT 'requested', ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS relay (admin_msg_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS source_runs (source TEXT NOT NULL, task TEXT NOT NULL, ts INTEGER NOT NULL, ok INTEGER NOT NULL, n INTEGER, error TEXT,
  PRIMARY KEY (source, task));
CREATE TABLE IF NOT EXISTS saved (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, q TEXT NOT NULL, label TEXT, alerts INTEGER NOT NULL DEFAULT 1,
  last_sent INTEGER, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS saved_user ON saved(user_id);
-- 64-byte callback_data: long listing ids travel as h_<token>, token = first 32 hex of SHA-256(id). Insert once, never replace.
CREATE TABLE IF NOT EXISTS callback_listing_refs (token TEXT PRIMARY KEY, listing_id TEXT NOT NULL UNIQUE, ts INTEGER NOT NULL);
-- News board (Mini App, admin-only until MINIAPP_PUBLIC): official/allowed RSS headlines + link, capped to 150 rows.
CREATE TABLE IF NOT EXISTS news (id TEXT PRIMARY KEY, src TEXT NOT NULL, topic TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, pub INTEGER NOT NULL,
  sum TEXT, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS news_pub ON news(pub);
-- Business Promotion catalog (owner 2026-10-21, CATALOG flag). Categories live in kv 'biz:cats' (defaults in src/catalog.js).
-- status: pending (user request, never public) | live | rejected | hidden. Public = live AND within start/end (KST dates).
CREATE TABLE IF NOT EXISTS biz (id INTEGER PRIMARY KEY AUTOINCREMENT, cat TEXT NOT NULL, name TEXT NOT NULL, descr TEXT, city TEXT, phone TEXT, tg TEXT,
  logo TEXT, promoted INTEGER NOT NULL DEFAULT 0, ord INTEGER NOT NULL DEFAULT 0, start TEXT, end TEXT, status TEXT NOT NULL DEFAULT 'pending',
  user_id INTEGER, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS biz_status_cat ON biz(status, cat);
-- Business Promotion extras (2026-10-21): contact links JSON {ch,ig,tt,yt,fb,web} + optional logo as a ≤256 px data URL (≤60 KB, D1, free plan).
CREATE TABLE IF NOT EXISTS biz_x (id INTEGER PRIMARY KEY, links TEXT, logo TEXT);
-- Profile photo (PROFILE_PHOTO flag, 2026-10-21): custom avatar, ≤256 px JPEG as base64 (≤80 KB decoded), D1 (free plan).
CREATE TABLE IF NOT EXISTS avatars (user_id INTEGER PRIMARY KEY, img TEXT NOT NULL, ts INTEGER NOT NULL);
