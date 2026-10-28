// D1 access. Every query is keyed/indexed; nothing scans users. Stateless across isolates (D1 is the state).
import { SCHEMA } from "./schema.js";
import { needsRef, refToken } from "./core/jobid.js";
import { normRadius } from "./config.js";

const knownRefs = new Set();
// Fair candidate window: each source keeps at most ~half of `limit` (?9) newest rows, so one frequently re-seen source
// (K-HIRE) can't fill the whole window. Window functions run inside D1; rows read are the same as before.
const fair = (where) => `SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY source ORDER BY last_seen DESC) AS src_rn FROM listings WHERE ${where}) ` +
  "WHERE src_rn <= (?9 + 1) / 2 ORDER BY last_seen DESC LIMIT ?9";   // tokens confirmed in D1 (per isolate)

let ready = null;
export const now = () => Math.floor(Date.now() / 1000);
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export class Store {
  constructor(db) { this.db = db; }
  async init() {
    if (!ready) {
      const stmts = SCHEMA.replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
      ready = this.db.batch(stmts.map((s) => this.db.prepare(s))).catch((e) => { ready = null; throw e; });
    }
    await ready; return this;
  }
  static resetForTests() { ready = null; knownRefs.clear(); }

  // ------------------------------------------------------------ users
  async user(id) {
    const r = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
    return r ? { ...r, radius: normRadius(r.radius), langs: J(r.langs, []), prefs: J(r.prefs, {}) } : null;
  }
  async createUser(id, lang) {
    const t = now();
    await this.db.prepare("INSERT OR IGNORE INTO users (id, lang, step, radius, created_at, updated_at, seen_at) VALUES (?, ?, 'lang', 30, ?, ?, ?)")
      .bind(id, lang, t, t, t).run();   // radius default comes from schema.sql (30 km, one of RADIUS_CHOICES)
    return this.user(id);
  }
  async patchUser(id, patch) {
    const cols = Object.keys(patch);
    if (!cols.length) return;
    const vals = cols.map((c) => (patch[c] !== null && typeof patch[c] === "object" ? JSON.stringify(patch[c]) : patch[c]));
    await this.db.prepare(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
      .bind(...vals, now(), id).run();
  }
  /** /delete: erase everything personal. Payment records keep only charge id/amount (needed for refunds, and they hold
   *  no profile data). F-05 (audit 2026-10-28): entitlements, business listings (+ their logo/links row), incoming referral
   *  links and the saved-search alerts used to survive deletion; all of them now go with the user. */
  async deleteUser(id) {
    await this.db.batch([
      this.db.prepare("DELETE FROM users WHERE id = ?").bind(id),
      this.db.prepare("DELETE FROM reminders WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM avatars WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM waitlist WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM bookings WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM relay WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM reports WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM saved WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM entitlements WHERE user_id = ?").bind(id),
      this.db.prepare("DELETE FROM biz_x WHERE id IN (SELECT id FROM biz WHERE user_id = ?)").bind(id),   // before biz: subquery
      this.db.prepare("DELETE FROM biz WHERE user_id = ?").bind(id),
      this.db.prepare("UPDATE users SET ref = NULL WHERE ref = ?").bind(id),   // other users' referral links to this id
      this.db.prepare("DELETE FROM kv WHERE key LIKE ?").bind(`u:${id}:%`),
      this.db.prepare("DELETE FROM counters WHERE key LIKE ?").bind(`%:${id}`),
    ]);
  }

  // ------------------------------------------------------------ kv / sessions
  async kvGet(key) { const r = await this.db.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first(); return r ? J(r.value, null) : null; }
  async kvSet(key, value) {
    await this.db.prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
      .bind(key, JSON.stringify(value), now()).run();
  }
  async kvDel(key) { await this.db.prepare("DELETE FROM kv WHERE key = ?").bind(key).run(); }

  async markUpdate(updateId) {
    const r = await this.db.prepare("INSERT OR IGNORE INTO updates (update_id, ts) VALUES (?, ?)").bind(updateId, now()).run();
    return (r.meta?.changes ?? 0) > 0;
  }

  // ------------------------------------------------------------ counters (rate limits, quotas)
  /** Atomically add 1 to a windowed counter; returns the new count. */
  async hit(key, windowSec, by = 1) {
    const t = now();
    const r = await this.db.prepare(
      "INSERT INTO counters (key, n, reset_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET " +
      "n = CASE WHEN counters.reset_at <= ?4 THEN ?2 ELSE counters.n + ?2 END, " +
      "reset_at = CASE WHEN counters.reset_at <= ?4 THEN ?3 ELSE counters.reset_at END RETURNING n")
      .bind(key, by, t + windowSec, t).first();
    return r?.n ?? by;
  }
  async peek(key) {
    const r = await this.db.prepare("SELECT n, reset_at FROM counters WHERE key = ?").bind(key).first();
    return r && r.reset_at > now() ? r.n : 0;
  }

  // ------------------------------------------------------------ listings
  async upsertListings(rows) {
    const LAST_SEEN_REFRESH = 2 * 86400;
    if (!rows.length) return 0;
    const t = now();
    const cols = ["id", "source", "kind", "cat", "title", "company", "place", "place_ko", "prov", "lat", "lng", "pay_text", "pay_hourly", "emp", "lang",
      "langs", "korean", "visas", "sponsor", "foreigner", "gender", "age_min", "age_max", "edu", "deadline", "url", "posted", "visa_line", "visa_only", "shift", "apply", "dkey", "flag"];
    const sql = `INSERT INTO listings (${cols.join(",")}, first_seen, last_seen) VALUES (${cols.map(() => "?").join(",")}, ?, ?) ` +
      `ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c} = excluded.${c}`).join(", ")}, last_seen = excluded.last_seen ` +
      // D1 free plan: 100k rows_written/day and each listing write costs ~6 (row + 5 indexes). Unchanged rows are skipped;
      // last_seen is refreshed at most every 2 days (listings count as gone after 4 days without a sighting).
      `WHERE ${cols.slice(1).map((c) => `listings.${c} IS NOT excluded.${c}`).join(" OR ")} OR listings.last_seen < excluded.last_seen - ${LAST_SEEN_REFRESH}`;
    const stmts = rows.map((r) => this.db.prepare(sql).bind(...cols.map((c) => r[c] ?? null), t, t));
    for (let i = 0; i < stmts.length; i += 50) await this.db.batch(stmts.slice(i, i + 50));
    return rows.length;
  }
  /** Candidates inside a lat/lng box (index on kind, lat, lng) plus rows without coordinates in the user's province. */
  async candidates({ kind, lat, lng, km, prov, limit = 400, nationwide = false, cat = null }) {
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const fresh = now() - 4 * 86400;  // gone from the source for 4 days → treat as closed
    const old = new Date(Date.now() + 9 * 3600e3 - 14 * 86400e3).toISOString().slice(0, 10);  // auto-expire after 14 days
    const live = "hidden = 0 AND flag IS NULL AND (deadline IS NULL OR deadline >= ?3) AND (posted IS NULL OR posted >= ?10 OR deadline IS NOT NULL) " +
      "AND first_seen > ?11 AND (?12 IS NULL OR cat = ?12)";   // category filter in SQL so nationwide LIMIT doesn't cut matches
    if (nationwide || lat === null || lat === undefined) {
      const { results } = await this.db.prepare(fair(`kind = ?1 AND last_seen > ?2 AND ${live}`))
        .bind(kind, fresh, today, null, null, null, null, null, limit, old, now() - 60 * 86400, cat || null).all();
      return results;
    }
    const dLat = km / 111, dLng = km / (111 * Math.cos((lat * Math.PI) / 180));
    const { results } = await this.db.prepare(
      fair(`kind = ?1 AND last_seen > ?2 AND ${live} AND ` +
      "((lat BETWEEN ?4 AND ?5 AND lng BETWEEN ?6 AND ?7) OR (lat IS NULL AND prov = ?8) OR (?1 != 'job' AND prov IS NULL))"))
      .bind(kind, fresh, today, lat - dLat, lat + dLat, lng - dLng, lng + dLng, prov || "", limit, old, now() - 60 * 86400, cat || null).all();
    return results;
  }
  /** 🚩 report; returns the new report count. Auto-hides at `hideAt`. */
  async report(listingId, uid, reason, hideAt = 3) {
    const r = await this.db.prepare("INSERT OR IGNORE INTO reports (listing_id, user_id, reason, ts) VALUES (?, ?, ?, ?)").bind(listingId, uid, reason, now()).run();
    if (!(r.meta?.changes)) return null;
    const row = await this.db.prepare("UPDATE listings SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ? THEN 1 ELSE hidden END WHERE id = ? RETURNING reports, hidden")
      .bind(hideAt, listingId).first();
    return row;
  }
  /** Live listings of `kind` whose title/company contains any of `likes` (all regions; ranking applies the radius). */
  async keywordCandidates({ kind, likes, limit = 300 }) {
    if (!likes?.length) return [];
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const old = new Date(Date.now() + 9 * 3600e3 - 14 * 86400e3).toISOString().slice(0, 10);
    const cond = likes.map(() => "title LIKE ? OR company LIKE ?").join(" OR ");
    const args = likes.flatMap((w) => [`%${w}%`, `%${w}%`]);
    const { results } = await this.db.prepare(`SELECT * FROM listings WHERE kind = ? AND last_seen > ? AND hidden = 0 AND flag IS NULL AND (deadline IS NULL OR deadline >= ?) ` +
      `AND (posted IS NULL OR posted >= ? OR deadline IS NOT NULL) AND first_seen > ? AND (${cond}) ORDER BY last_seen DESC LIMIT ?`)
      .bind(kind, now() - 4 * 86400, today, old, now() - 60 * 86400, ...args, limit).all();
    return results;
  }
  /** Which of these Linkareer-style ids (without prefix) are already stored (incl. flagged rows). */
  async knownIds(source, ids) {
    const out = new Set();
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      const { results } = await this.db.prepare(`SELECT id FROM listings WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part.map((x) => `${source}:${x}`)).all();
      for (const r of results) out.add(String(r.id).slice(source.length + 1));
    }
    return out;
  }
  /** Still on the source list → keep alive without re-fetching the detail page. */
  async touchListings(ids) {
    if (!ids.length) return;
    const t = now();
    for (let i = 0; i < ids.length; i += 50) {
      const part = ids.slice(i, i + 50);
      await this.db.prepare(`UPDATE listings SET last_seen = ? WHERE id IN (${part.map(() => "?").join(",")})`).bind(t, ...part).run();
    }
  }
  async listing(id) {
    if (!id) return null;
    if (String(id).startsWith("ref:")) return await this.db.prepare("SELECT l.* FROM callback_listing_refs r JOIN listings l ON l.id = r.listing_id WHERE r.token = ?").bind(String(id).slice(4)).first();
    return await this.db.prepare("SELECT * FROM listings WHERE id = ?").bind(id).first();
  }
  /** Make sure every long id that is about to go into a button has its h_ token row. One read; writes only for new tokens. */
  async ensureRefs(ids) {
    const need = [...new Set(ids.filter((id) => id && needsRef(id)))].map((id) => [refToken(id), id]).filter(([tk]) => !knownRefs.has(tk));
    if (!need.length) return;
    const { results } = await this.db.prepare(`SELECT token FROM callback_listing_refs WHERE token IN (${need.map(() => "?").join(",")})`).bind(...need.map(([tk]) => tk)).all();
    const have = new Set(results.map((r) => r.token));
    const add = need.filter(([tk]) => !have.has(tk));
    if (add.length) await this.db.batch(add.map(([tk, id]) => this.db.prepare("INSERT INTO callback_listing_refs (token, listing_id, ts) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(tk, id, now())));
    for (const [tk] of need) knownRefs.add(tk);
  }
  async listingStats() {
    const { results } = await this.db.prepare("SELECT source, kind, prov, COUNT(*) AS n FROM listings WHERE last_seen > ? AND flag IS NULL AND hidden = 0 GROUP BY source, kind, prov")
      .bind(now() - 4 * 86400).all();
    return results;
  }
  async newSince(kind, since, limit = 300) {
    const { results } = await this.db.prepare("SELECT * FROM listings WHERE kind = ? AND first_seen > ? ORDER BY first_seen DESC LIMIT ?").bind(kind, since, limit).all();
    return results;
  }

  async sourceRun(source, task, ok, n, error) {
    await this.db.prepare("INSERT INTO source_runs (source, task, ts, ok, n, error) VALUES (?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(source, task) DO UPDATE SET ts = excluded.ts, ok = excluded.ok, n = excluded.n, error = excluded.error")
      .bind(source, task, now(), ok ? 1 : 0, n ?? null, error ? String(error).slice(0, 200) : null).run();
  }
  async sourceRuns() { return (await this.db.prepare("SELECT * FROM source_runs ORDER BY source, task").all()).results; }

  // ------------------------------------------------------------ reminders / alerts
  async addReminder(uid, item, due, label) {
    await this.db.prepare("INSERT OR IGNORE INTO reminders (user_id, item, due, label) VALUES (?, ?, ?, ?)").bind(uid, item, due, label).run();
  }
  async delReminders(uid, item) { await this.db.prepare("DELETE FROM reminders WHERE user_id = ? AND item = ?").bind(uid, item).run(); }
  async hasReminder(uid, item) { return !!(await this.db.prepare("SELECT 1 FROM reminders WHERE user_id = ? AND item = ? LIMIT 1").bind(uid, item).first()); }
  async dueReminders(today, limit = 100) {
    return (await this.db.prepare("SELECT * FROM reminders WHERE sent = 0 AND due <= ? LIMIT ?").bind(today, limit).all()).results;
  }
  async reminderSent(r) { await this.db.prepare("UPDATE reminders SET sent = 1 WHERE user_id = ? AND item = ? AND due = ?").bind(r.user_id, r.item, r.due).run(); }
  async alertUsers(afterId, limit = 200) {
    return (await this.db.prepare("SELECT * FROM users WHERE (alerts = 1 OR id IN (SELECT user_id FROM saved WHERE alerts = 1)) AND banned = 0 AND step IS NULL AND id > ? ORDER BY id LIMIT ?").bind(afterId, limit).all())
      .results.map((r) => ({ ...r, langs: J(r.langs, []), prefs: J(r.prefs, {}) }));
  }

  // ------------------------------------------------------------ saved searches (max 5 per user)
  async saveSearch(uid, q, label) {
    const n = (await this.db.prepare("SELECT COUNT(*) AS n FROM saved WHERE user_id = ?").bind(uid).first()).n;
    if (n >= 5) return null;
    const r = await this.db.prepare("INSERT INTO saved (user_id, q, label, ts, last_sent) VALUES (?, ?, ?, ?, ?) RETURNING id").bind(uid, JSON.stringify(q), String(label).slice(0, 80), now(), now()).first();
    return r?.id ?? null;
  }
  async savedOf(uid) { return (await this.db.prepare("SELECT * FROM saved WHERE user_id = ? ORDER BY id").bind(uid).all()).results.map((r) => ({ ...r, q: J(r.q, {}) })); }
  async savedGet(uid, id) { const r = await this.db.prepare("SELECT * FROM saved WHERE user_id = ? AND id = ?").bind(uid, id).first(); return r ? { ...r, q: J(r.q, {}) } : null; }
  async savedDel(uid, id) { await this.db.prepare("DELETE FROM saved WHERE user_id = ? AND id = ?").bind(uid, id).run(); }
  async savedToggle(uid, id) { await this.db.prepare("UPDATE saved SET alerts = 1 - alerts WHERE user_id = ? AND id = ?").bind(uid, id).run(); }
  async savedSent(id) { await this.db.prepare("UPDATE saved SET last_sent = ? WHERE id = ?").bind(now(), id).run(); }

  // ------------------------------------------------------------ premium
  async entitlement(uid) {
    const r = await this.db.prepare("SELECT plan, until, credits FROM entitlements WHERE user_id = ? AND (until > ? OR credits > 0)").bind(uid, now()).all();
    const out = { premium: false, until: 0, credits: 0 };
    for (const e of r.results) { if (e.plan === "premium" && e.until > now()) { out.premium = true; out.until = e.until; } if (e.plan === "pack") out.credits += e.credits; }
    return out;
  }
  async grant(uid, plan, days = 0, credits = 0) {
    const cur = await this.db.prepare("SELECT until, credits FROM entitlements WHERE user_id = ? AND plan = ?").bind(uid, plan).first();
    const until = Math.max(cur?.until || 0, now()) + days * 86400;
    await this.db.prepare("INSERT INTO entitlements (user_id, plan, until, credits) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, plan) DO UPDATE SET " +
      "until = excluded.until, credits = entitlements.credits + ?5").bind(uid, plan, until, credits, credits).run();
    return until;
  }
  async useCredit(uid) {
    const r = await this.db.prepare("UPDATE entitlements SET credits = credits - 1 WHERE user_id = ? AND plan = 'pack' AND credits > 0").bind(uid).run();
    return (r.meta?.changes ?? 0) > 0;
  }
  async revoke(uid, plan) { await this.db.prepare("DELETE FROM entitlements WHERE user_id = ? AND plan = ?").bind(uid, plan).run(); }
  async addPayment(p) {
    await this.db.prepare("INSERT OR IGNORE INTO payments (charge_id, user_id, product, stars, status, ts) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(p.charge_id, p.user_id, p.product, p.stars, p.status || "paid", now()).run();
  }
  async payment(chargeId) { return await this.db.prepare("SELECT * FROM payments WHERE charge_id = ?").bind(chargeId).first(); }
  async setPaymentStatus(chargeId, status) { await this.db.prepare("UPDATE payments SET status = ? WHERE charge_id = ?").bind(status, chargeId).run(); }
  async joinWaitlist(uid, product) { await this.db.prepare("INSERT OR IGNORE INTO waitlist (user_id, product, ts) VALUES (?, ?, ?)").bind(uid, product, now()).run(); }
  async addBooking(b) {
    const r = await this.db.prepare("INSERT INTO bookings (user_id, topic, slot, lang, city, mode, ts) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(b.user_id, b.topic, b.slot, b.lang, b.city, b.mode, now()).first();
    return r?.id;
  }
  async relayAdd(adminMsgId, uid) { await this.db.prepare("INSERT OR REPLACE INTO relay (admin_msg_id, user_id, ts) VALUES (?, ?, ?)").bind(adminMsgId, uid, now()).run(); }
  async relayUser(adminMsgId) { return (await this.db.prepare("SELECT user_id FROM relay WHERE admin_msg_id = ?").bind(adminMsgId).first())?.user_id ?? null; }

  async stats() {
    const q = (s, ...b) => this.db.prepare(s).bind(...b).first();
    const t = now();
    const [u, a, d, w, p, l, wl, bk] = await Promise.all([
      q("SELECT COUNT(*) AS n FROM users"), q("SELECT COUNT(*) AS n FROM users WHERE seen_at > ?", t - 86400),
      q("SELECT COUNT(*) AS n FROM users WHERE step IS NULL"), q("SELECT COUNT(*) AS n FROM users WHERE seen_at > ?", t - 7 * 86400),
      q("SELECT COUNT(*) AS n, COALESCE(SUM(stars),0) AS stars FROM payments WHERE status = 'paid'"),
      q("SELECT COUNT(*) AS n FROM listings WHERE last_seen > ?", t - 4 * 86400), q("SELECT COUNT(*) AS n FROM waitlist"), q("SELECT COUNT(*) AS n FROM bookings"),
    ]);
    return { users: u.n, active_24h: a.n, active_7d: w.n, signed_up: d.n, payments: p.n, stars: p.stars, listings: l.n, waitlist: wl.n, bookings: bk.n };
  }

  async prune() {
    const t = now();
    await this.db.batch([
      this.db.prepare("DELETE FROM updates WHERE ts < ?").bind(t - 3 * 86400),
      this.db.prepare("DELETE FROM counters WHERE reset_at < ?").bind(t - 86400),
      this.db.prepare("DELETE FROM listings WHERE last_seen < ?").bind(t - 14 * 86400),
      this.db.prepare("DELETE FROM reminders WHERE sent = 1"),
      this.db.prepare("DELETE FROM relay WHERE ts < ?").bind(t - 30 * 86400),
      this.db.prepare("DELETE FROM kv WHERE key LIKE 'u:%:res:%' AND updated_at < ?").bind(t - 86400),
      this.db.prepare("UPDATE users SET radius = 30 WHERE radius NOT IN (10, 30, 50)"),   // F-03: one vocabulary
    ]);
  }
}
