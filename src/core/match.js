import { restrictedForStudent } from "./restrict.js";
// UI-agnostic matching core: visa-first filter → hard filters → score → dedupe. Used by the bot and /api/search.
import { haversineKm } from "../geo.js";
import { VISA_RULES, F_VISAS, HOUR_CAPS, hourCap } from "../config.js";
import { koreanToTopik, tierOf, excludesForeigners } from "../classify.js";

const J = (s) => { try { return typeof s === "string" ? JSON.parse(s) : s || []; } catch { return []; } };
const EDU_LEVEL = { none: 0, hs: 1, student: 1, prospective: 1, bachelor: 3, master: 4 };
export const NAT_WORDS = {
  uzbekistan: ["uzbek", "우즈벡"], kazakhstan: ["kazakh", "카자흐"], kyrgyzstan: ["kyrgyz", "키르기스"], tajikistan: ["tajik", "타지크"],
  russia: ["russian", "러시아"], vietnam: ["vietnam", "베트남"], nepal: ["nepal", "네팔"], indonesia: ["indonesia", "인도네시아"],
  mongolia: ["mongolia", "몽골"], china: ["chinese", "중국"],
};

/** Weekly hours from a shift string: "16:30~21:30 (협의가능)", "주5일 주 15시간 근로 08:30 ~ 11:30", "토.일 09:00~18:00". */
export function weeklyHours(shift) {
  const t = String(shift || "");
  const wk = t.match(/주\s?(\d{1,2})\s?시간/);
  if (wk) return { hours: +wk[1], days: null, weekend: /토|일요|주말|weekend|sat|sun/i.test(t) };
  const m = t.match(/(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})/);
  const daysM = t.match(/주\s?(\d)\s?일/);
  const names = (t.match(/[월화수목금토일](?=[.,·\s/]|$)/g) || []).length;
  const days = daysM ? +daysM[1] : names >= 1 ? names : null;
  const weekend = /토|일요|주말|weekend|sat|sun/i.test(t) && !/평일/.test(t);
  if (!m) return { hours: null, days, weekend };
  let h = (+m[3] + +m[4] / 60) - (+m[1] + +m[2] / 60); if (h <= 0) h += 24;
  if (h >= 8) h -= 1; // unpaid break
  return { hours: days ? Math.round(h * days) : null, perDay: Math.round(h * 10) / 10, days, weekend };
}

/** F-04: the hard (legal) part of the visa rules, without scoring. Mirrors the visa block of evaluate() and adds the
 *  VISA_RULES fields evaluate never enforced (allowCats, needForeigner). true = this visa may take this post. */
export function visaFits(l, visa) {
  const v = visa || "Other", rule = VISA_RULES[v] || {};
  const work = l.kind === "job" || l.kind === "intern";
  if (!work) return true;
  if (excludesForeigners(l)) return false;
  if (l.visa_only && !F_VISAS.includes(v)) return false;
  const listed = J(l.visas);
  if ((v === "D-2" || v === "D-4") && restrictedForStudent(l)) return false;
  const listedOther = listed.length && !l.sponsor && v !== "Other" && !listed.includes(v);
  const tier = tierOf(l);
  if (tier === "A") {
    if (listedOther) return false;
    const req = `${l.title || ""} ${l.visa_line || ""}`.match(/\b(E-?7(?:-\d)?|F-?2|F-?5|F-?6)\b/gi);
    if (req && !F_VISAS.includes(v) && v !== "E-7" && !(v === "D-10" && l.sponsor) && !listed.includes(v)) return false;
  }
  if (tier !== "B") {
    if (rule.emp && l.emp && !rule.emp.includes(l.emp) && l.kind !== "intern") return false;
    if (rule.allowCats && l.cat && !rule.allowCats.includes(l.cat)) return false;
    if (rule.needForeigner && l.foreigner === 0 && !listed.includes(v)) return false;
  }
  return true;
}

/**
 * Score one listing for one user. Returns null if it must be hidden, else { score, why[], warn[], km }.
 * `why`/`warn` are i18n keys with params, rendered by the UI layer.
 */
export function evaluate(l, u, opts = {}) {
  const visas = J(l.visas), langs = J(l.langs);
  const why = [], warn = [];
  const visa = u.visa || "Other";
  // 1) visa fit, by job tier (classify.tierOf):
  //    A (pro / well-paid / E-7·F-2·F-5·F-6 stated) → strict visa filter; B (kitchen, café, serving, 편의점, 알바, 일용) → no visa
  //    filter at all; other jobs → the legal visa rules stay hard, a mismatch with the visas a post lists is only a lower score.
  if (l.flag || l.hidden) return null;
  const rule = VISA_RULES[visa] || {};
  // Work rules apply to paid work only; volunteering, contests and activities are open to every visa.
  const work = l.kind === "job" || l.kind === "intern";
  const tier = work ? tierOf(l) : null;
  const fVisa = F_VISAS.includes(visa);
  let score = 0;
  if (work && excludesForeigners(l)) return null;
  if (l.visa_only && !fVisa) return null;                       // "F visas only" is an explicit visa exclusion
  const student = visa === "D-2" || visa === "D-4";
  if (work && student && restrictedForStudent(l)) return null;   // restricted sectors first, before tier/category labels
  const listedOther = visas.length && !l.sponsor && visa !== "Other" && !visas.includes(visa);
  if (work && tier === "A") {
    if (listedOther) return null;
    const req = `${l.title} ${l.visa_line || ""}`.match(/\b(E-?7(?:-\d)?|F-?2|F-?5|F-?6)\b/gi);
    if (req && !fVisa && visa !== "E-7" && !(visa === "D-10" && l.sponsor) && !visas.includes(visa)) return null;
  }
  if (work && tier !== "B") {
    if (rule.emp && l.emp && !rule.emp.includes(l.emp) && l.kind !== "intern") return null;
    if (rule.blockCats?.includes(l.cat) && !l.sponsor) return null;
    if (l.kind === "job" && rule.allowCats && !rule.allowCats.includes(l.cat)) return null;
    if (student) {
      if (HOUR_CAPS.banned_cats.includes(l.cat)) return null;
      const tt = `${l.title} ${l.company || ""}`.toLowerCase();
      if (HOUR_CAPS.banned_kw.some((k) => tt.includes(k.toLowerCase()))) return null;
      if (l.emp === "full" && l.kind !== "intern") return null;
    }
    if (listedOther) { score -= 20; warn.push(["warn_visa_other", { v: visas.slice(0, 3).join("/") }]); }
    if (l.kind === "job" && rule.needForeigner && l.foreigner === 0 && !visas.includes(visa)) score -= 10;   // NULL = unknown, not "no"
  }
  if (work && tier === "B" && student) warn.push(["warn_permit", {}]);
  if (work && !visas.length && !l.foreigner && !l.sponsor && !(work && tier === "A")) warn.push(["note_visa_unstated", {}]);
  if (visas.includes(visa)) why.push(["why_visa_listed", { v: visa }]);
  else if (l.sponsor && ["D-2", "D-10", "E-7", "Other"].includes(visa)) why.push(["why_sponsor", {}]);
  if (l.foreigner) why.push(["why_foreigner", {}]);
  // past work experience (optional signup step) → "You worked in a kitchen"
  const exp = u.prefs?.exp || [];
  if (work && exp.includes(l.cat)) { score += 18; why.unshift(["why_exp", { c: l.cat }]); }
  // 2) person requirements in the post
  if (l.gender && u.gender && l.gender !== u.gender) return null;
  if (u.age && ((l.age_min && u.age < l.age_min) || (l.age_max && u.age > l.age_max))) return null;
  const uEdu = EDU_LEVEL[u.edu] ?? 1;
  if (l.edu !== null && l.edu !== undefined && l.edu > uEdu && !(u.edu === "student" && l.edu <= 3 && l.kind === "intern")) return null;
  // 3) languages
  const ul = new Set(u.langs || []);
  for (const x of langs) if (["zh", "ja", "vi", "mn", "ne"].includes(x) && !ul.has(x)) return null;
  const need = koreanToTopik(l.korean);
  const mine = +u.korean || 0;
  if (need !== null && need > 0 && mine + 1 < need) return null;
  if (need !== null && need > mine) warn.push(["warn_korean", { n: need }]);
  if (l.korean === "none" || (l.lang === "en" && ul.has("en"))) { score += mine < 3 ? 25 : 8; why.push([l.korean === "none" ? "why_no_korean" : "why_english", {}]); }
  let langHit = false;
  for (const x of ["en", "ru", "uz"]) if (langs.includes(x) && ul.has(x)) { score += 15; why.push(["why_lang", { l: x }]); langHit = true; break; }
  // Russian-speaking / Uzbek-friendly employers (고려인, 러시아어 가능 …)
  if (!langHit && ul.has("ru") && /러시아어|고려인|русск|russian/i.test(`${l.title} ${l.company || ""}`)) { score += 15; why.push(["why_lang", { l: "ru" }]); }
  // nationality mention
  const words = NAT_WORDS[u.nationality] || [];
  if (words.some((w) => `${l.title}`.toLowerCase().includes(w))) { score += 20; why.push(["why_nat", {}]); }
  // 4) location
  let km = null;
  if (u.lat !== null && u.lat !== undefined && l.lat !== null && l.lat !== undefined) km = haversineKm(u.lat, u.lng, l.lat, l.lng);
  const radius = opts.radius ?? u.radius ?? 30;
  if (!opts.nationwide) {
    if (km !== null && km > radius) return null;
    if (km === null && l.prov && u.prov && l.prov !== u.prov) return null;
  }
  if (km !== null) { score += Math.max(0, 40 - km * (40 / Math.max(radius, 10))); }
  if (u.code && l.code === u.code) score += 10;
  // 5) preferences
  const p = u.prefs || {};
  if (opts.cat && l.cat !== opts.cat) return null;
  if (!opts.cat && p.cats?.length) { if (p.cats.includes(l.cat)) { score += 20; why.push(["why_pref_cat", { c: l.cat }]); } else score -= 10; }
  if (p.emp?.length && l.emp) { if (p.emp.includes(l.emp)) score += 10; else score -= 15; }
  if (p.min_pay && l.pay_hourly) { if (l.pay_hourly < p.min_pay) return null; why.push(["why_pay", {}]); score += 5; }
  if (p.min_pay && !l.pay_hourly) score -= 5;
  if (opts.lang && !langs.includes(opts.lang) && !(opts.lang === "en" && l.lang === "en") && !(opts.lang === "ko" && (l.korean && l.korean !== "none"))) return null;
  // 6) D-2/D-4 hours
  const cap = hourCap(u);
  if (cap) {
    const wh = weeklyHours(l.shift);
    if (u.weekend_only && !wh.weekend) { if (tier !== "B") return null; score -= 10; }
    if (wh.hours && !wh.weekend && wh.hours > cap.weekday) { warn.push([tier === "B" ? "warn_hours_nego" : "warn_hours", { h: wh.hours, cap: cap.weekday }]); score -= 5; }
    if (wh.weekend && cap.weekendUnlimited) why.push(["why_weekend_ok", {}]);
  } else if (u.weekend_only) {
    if (!weeklyHours(l.shift).weekend) { if (tier !== "B") return null; score -= 10; }
  }
  // 6b) pay, visa fit and Korean level weigh in (distance + freshness are above/below)
  if (l.pay_hourly && l.pay_hourly >= 11000) { score += Math.min(12, Math.round((l.pay_hourly - 10320) / 400)); if (l.pay_hourly >= 12500) why.push(["why_pay_good", {}]); }
  if (visas.includes(visa)) score += 15; else if (l.foreigner) score += 3;
  if (need !== null && need <= mine) score += 6;
  // 7) freshness / deadline
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  if (l.deadline === today) warn.push(["badge_today", {}]);
  if (l.posted && l.posted >= new Date(Date.now() + 9 * 3600e3 - 2 * 86400e3).toISOString().slice(0, 10)) score += 8;
  else if (l.posted && l.posted < new Date(Date.now() + 9 * 3600e3 - 10 * 86400e3).toISOString().slice(0, 10)) score -= 5;
  if (rule.note) warn.push([rule.note, {}]);
  return { score: Math.round(score), why: why.slice(0, 3), warn: warn.slice(0, 4), km, tier };
}

const SOURCE_PRIORITY = { khire: 1, jobploy: 2, work24: 3, saramin: 4, work24api: 3, linkareer: 5, v1365: 6, tour: 7, busanjob: 4, alio: 4, jobicy: 8 };

/** Rank candidates for a user; dedupe across sources by dkey (keep highest priority source). */
export function rank(rows, u, opts = {}) {
  const best = new Map();
  for (const l of rows) {
    const ev = evaluate(l, u, opts);
    if (!ev) continue;
    const key = l.dkey || l.id;
    const prev = best.get(key);
    if (!prev || (SOURCE_PRIORITY[l.source] || 9) < (SOURCE_PRIORITY[prev.l.source] || 9)) best.set(key, { l, ...ev });
  }
  return [...best.values()].sort((a, b) => b.score - a.score || (a.km ?? 999) - (b.km ?? 999));
}

/** First-page source mix: in the top `per`, at most `cap` from one source while another source scores within `gap`. Stable, O(n·per). */
export function diversify(list, { per = 6, cap = 4, gap = 10 } = {}) {
  if (list.length <= cap) return list;
  const rest = [...list], out = [], count = new Map();
  while (out.length < per && rest.length) {
    let i = 0;
    if ((count.get(rest[0].l.source) || 0) >= cap) {
      const j = rest.findIndex((r) => (count.get(r.l.source) || 0) < cap && r.score >= rest[0].score - gap);
      if (j > 0) i = j;
    }
    const [r] = rest.splice(i, 1);
    out.push(r); count.set(r.l.source, (count.get(r.l.source) || 0) + 1);
  }
  return out.concat(rest);
}
