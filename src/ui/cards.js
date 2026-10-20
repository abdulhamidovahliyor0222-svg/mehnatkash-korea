import { humanDate } from "./fmt.js";
// Rendering of listings / results into Telegram HTML (shared by bot, alerts, digest, inline mode).
import { esc, catEmoji, excludesForeigners } from "../classify.js";
import { shortTitle as _shortTitle } from "./titles.js";
// KOGL Type 4 (출처표시·변경금지) sources: show the original title, only trimmed — no translation/rewrite.
export const KOGL4 = new Set(["work24api"]);
const shortTitle = (lang, l, n) => (KOGL4.has(l.source) ? (String(l.title).trim().length > n ? `${String(l.title).trim().slice(0, n - 1)}…` : String(l.title).trim()) : _shortTitle(lang, l, n));
import { t } from "../i18n.js";
import { placeName } from "../core/search.js";
import { formatPay, formatShift } from "./fmt.js";

export const SOURCE_LABEL = { khire: "K-HIRE", jobploy: "JOBPLOY", work24: "고용24 Work24", work24api: "고용24 Work24 (출처: 한국고용정보원)", saramin: "Saramin", linkareer: "Linkareer", v1365: "1365 자원봉사", tour: "VisitKorea", busanjob: "부산일자리 Busan", alio: "ALIO 공공기관", jobicy: "🌐 Remote · Jobicy" };
export { encodeJobId, decodeJobId } from "../core/jobid.js";

/** Cut plain text BEFORE escaping (never inside an HTML entity); prefer a " · " or space boundary. */
export const clip = (s, n) => { const a = [...String(s ?? "")]; if (a.length <= n) return a.join(""); const c = a.slice(0, n).join(""), k = Math.max(c.lastIndexOf(" · "), c.lastIndexOf(" ")); return (k > n * 0.6 ? c.slice(0, k) : c).replace(/[\s·,]+$/, "") + "…"; };

const NUM = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
export const numEmoji = (i) => NUM[i] || `${i + 1}.`;
const mmdd = (d, L = "en") => (d ? humanDate(L, d) : "");
const KIND_ICON = { job: "💼", intern: "🎓", volunteer: "🤝", social: "🎉" };

/** Pay normalised to one unit: ₩12,500/hr or ₩2.8M/mo. */
export function payShort(l) {
  const h = l.pay_hourly ? Math.round(l.pay_hourly) : null;
  if (h && h >= 16000) return `₩${(h * 209 / 1e6).toFixed(1)}M/mo`;
  if (h) return `₩${h.toLocaleString("en-US")}/hr`;
  const t = String(l.pay_text || "");
  const m = t.replace(/,/g, "").match(/(\d{2,5})\s?만/);
  if (m) return `₩${(+m[1] / 100).toFixed(1)}M/mo`;
  return "";
}
/** Eligible (visa named) · Check with employer (not stated) · Not verified (asks for a different visa). */
export function visaLabel(l, u) {
  if (l.kind !== "job" && l.kind !== "intern") return "";
  const visas = (() => { try { return JSON.parse(l.visas || "[]"); } catch { return []; } })();
  const v = u?.visa || "Other";
  if (excludesForeigners(l)) return "no";
  if (visas.includes(v) || l.foreigner || l.sponsor) return "ok";
  if (visas.length) return "ask";
  return "check";
}
const VISA_KEY = { ok: "vlab_ok", ask: "vlab_ask", check: "vlab_check", no: "vlab_no" };
const empWord = (l) => ({ part: "et_part", full: "et_full", intern: "et_intern", daily: "et_daily", volunteer: "et_volunteer" })[l.emp] || null;

export function whyLine(lang, why) {
  return why?.length ? `${t(lang, "why")} ${why.map(([k, p]) => t(lang, k, { ...p, c: p.c ? t(lang, `c_${p.c}`) : undefined, l: p.l ? t(lang, `l_${p.l}`) : undefined })).join(" · ")}` : "";
}

/**
 * One listing. full=false → results line (title, company · city, pay · visa).
 * full=true → detail card: title, city · type, bold pay, hours/Korean, visa, italic meta.
 */
export function card(lang, r, i = null, { compact = false, full = false, user = null } = {}) {
  const l = r.l || r;
  const icon = l.kind === "job" ? catEmoji(l.cat) : l.cat === "contest" ? "🏆" : l.cat === "festival" ? "🎪" : KIND_ICON[l.kind] || "💼";
  const city = l.prov ? placeName(lang, l.prov, null) : "";
  const pay = payShort(l);
  const vl = visaLabel(l, user);
  const visa = vl ? `${t(lang, "vlab")} ${t(lang, VISA_KEY[vl])}` : "";
  if (!full) {
    // list line (Ilyos aka: "shorter, only the needed words"): n. short title / 💰 pay · 📍 city [· 🛂 only if decisive]
    // card (Ali 23:45: fuller cards back): title / company · city / pay · visa / hours · type · Korean · date · source
    const lines = [`<b>${i !== null ? `${i + 1}. ` : ""}${esc(shortTitle(lang, l, 40))}</b>`];
    const who = [esc(String((String(l.company || "").replace(/\s+/g, " ").trim()) ?? "").slice(0, 34)), city].filter(Boolean).join(" · ");
    if (who) lines.push(who);
    const pv = [pay ? `💰 ${pay}` : "", visa ? `🛂 ${visa}` : ""].filter(Boolean).join(" · ");
    if (pv) lines.push(pv);
    const seen = l.posted || (l.first_seen ? new Date(l.first_seen * 1000 + 9 * 3600e3).toISOString().slice(0, 10) : "");
    const extra = [
      l.shift ? `⏰ ${esc(clip(formatShift(lang, l.shift, { short: true }), 28))}` : "",
      empWord(l) ? t(lang, empWord(l)) : "",
      l.korean ? `🇰🇷 ${esc(String((String(l.korean)) ?? "").slice(0, 14))}` : "",
      l.deadline && l.cat !== "festival" ? t(lang, "f_until_d", { d: mmdd(l.deadline, lang) }) : seen ? t(lang, "posted_on", { d: mmdd(seen, lang) }) : "",
      SOURCE_LABEL[l.source] || l.source || "",
    ].filter(Boolean).join(" · ");
    if (extra) lines.push(extra);
    if (compact) lines.push(`🔗 <a href="${esc(l.url)}">${t(lang, "open")}</a>`);
    return lines.join("\n");
  }
  const type = empWord(l) ? t(lang, empWord(l)) : l.kind !== "job" ? t(lang, `k_${l.kind}`) : "";
  const st = shortTitle(lang, l, 40), orig = String(l.title).trim();
  const lines = [`${icon} <b>${esc(st)}</b>${st !== orig ? `\n<i>${esc(clip(orig, 90))}</i>` : ""}`, `📍 ${[city, type].filter(Boolean).join(" · ")}${r.km ? ` · ${r.km < 1 ? "<1" : Math.round(r.km)} km` : ""}`, ""];
  if (pay) lines.push(`<b>${pay}</b>`, "");
  const meta = [l.shift ? `🗓 ${esc(clip(formatShift(lang, l.shift), 60))}` : "", l.korean ? `🗣 ${t(lang, "korean")}: ${esc(l.korean)}` : ""].filter(Boolean);
  if (meta.length) lines.push(meta.join(" · "));
  if (visa) lines.push(`🛂 ${visa}`);
  const seen = l.posted || (l.first_seen ? new Date(l.first_seen * 1000 + 9 * 3600e3).toISOString().slice(0, 10) : "");
  lines.push("", `<i>${[seen ? t(lang, "posted_on", { d: mmdd(seen, lang) }) : "", l.deadline && l.cat !== "festival" ? t(lang, "f_until_d", { d: mmdd(l.deadline, lang) }) : "", SOURCE_LABEL[l.source] || l.source].filter(Boolean).join(" · ")}</i>`);
  if (l.visa_line) lines.push(`<i>${esc(clip(l.visa_line, 80))}</i>`);
  const w = whyLine(lang, r.why);
  if (w) lines.push(w);
  const notes = (r.warn || []).filter(([k]) => !k.startsWith("visa_") && k !== "warn_permit").map(([k, p]) => t(lang, k, p).replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ""));
  if (notes.length) lines.push(`⚠️ ${notes.slice(0, 2).join(" · ")}`);
  return lines.join("\n");

}
