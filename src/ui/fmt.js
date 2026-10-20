// Localized pay / shift text for cards. Source posts are Korean or English ("시급 10,320원", "월급 270 만원 ~ 290 만원",
// "Hourly : 10,500 KRW", "주5일 주 40시간 근로 09:00 ~ 18:00"); we show them in the user's language and fall back to the raw text.
import { uzToCyrl } from "../translit.js";

const U = {
  en: { h: "/hour", d: "/day", w: "/week", m: "/month", y: "/year", task: "/task", from: (x) => `from ${x}`, bonus: (n) => `+ ${n}% bonus`, neg: "negotiable", policy: "per company policy", mln: "M",
    hrsNeg: "hours negotiable", days: (n) => `${n} days/week`, hrs: (n) => `${n} h/week`, flex: "flexible", rot: "rotation" },
  uz: { h: "soatiga", d: "kuniga", w: "haftasiga", m: "oyiga", y: "yiliga", task: "har ish uchun", prefix: true, from: (x) => `${x} dan`, bonus: (n) => `+ ${n}% mukofot`, neg: "kelishiladi", policy: "kompaniya qoidasiga koʻra", mln: " mln",
    hrsNeg: "vaqt kelishiladi", days: (n) => `${n} kun/hafta`, hrs: (n) => `${n} soat/hafta`, flex: "kelishsa boʻladi", rot: "navbatma-navbat" },
  ru: { h: "/час", d: "/день", w: "/нед.", m: "/мес.", y: "/год", task: "/заказ", from: (x) => `от ${x}`, bonus: (n) => `+ премия ${n}%`, neg: "по договорённости", policy: "по правилам компании", mln: " млн",
    hrsNeg: "время по договорённости", days: (n) => `${n} дн./нед.`, hrs: (n) => `${n} ч/нед.`, flex: "можно обсудить", rot: "посменно" },
};
const cyr = (L, s) => (L === "uz_cyrl" ? uzToCyrl(s) : s);
const base = (L) => U[L === "uz_cyrl" ? "uz" : L] || U.en;

const mil = (L, n) => { const s = (Math.round((n / 1_000_000) * 10) / 10).toString(); return L === "en" ? s : s.replace(".", ","); };
function money(L, n) {
  const u = base(L), sep = L === "en" ? "," : " ";
  if (n >= 1_000_000) return `₩${mil(L, n)}${u.mln}`;
  return `₩${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep)}`;
}
function range(L, a, b) {
  const u = base(L);
  if (a >= 1_000_000 && b >= 1_000_000) return `₩${mil(L, a)}–${mil(L, b)}${u.mln}`;
  return `${money(L, a)}–${money(L, b).replace("₩", "")}`;
}

export function formatPay(L, text) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const u = base(L);
  if (/회사내규|내규에\s*따름/.test(raw)) return cyr(L, u.policy);
  if (/discussion|협의|negotiable|면접\s*후/i.test(raw) && !/\d{3}/.test(raw)) return cyr(L, u.neg);
  const unit = /시급|hourly/i.test(raw) ? "h" : /일급|daily/i.test(raw) ? "d" : /주급|weekly/i.test(raw) ? "w" : /연봉|annual/i.test(raw) ? "y" : /월급|salary|monthly/i.test(raw) ? "m" : /건별/.test(raw) ? "task" : null;
  if (!unit) return raw;
  const man = /만\s*원/.test(raw);
  const body = raw.replace(/상여별도\s*\d+\s*%/, "");
  const nums = [...body.matchAll(/(\d[\d,.]*)/g)].map((m) => +m[1].replace(/,/g, "")).filter((n) => n > 0).map((n) => (man ? n * 10000 : n));
  if (!nums.length) return raw;
  // Some posts type the amount in 만원 but label it KRW ("Annual salary : 3,500 KRW" = ₩35M).
  for (let i = 0; i < nums.length; i++) if ((unit === "y" && nums[i] < 100_000) || (unit === "m" && nums[i] < 10_000)) nums[i] *= 10_000;
  const bonus = raw.match(/상여별도\s*(\d+)\s*%/);
  let amt;
  if (nums.length >= 2 && nums[1] !== nums[0]) amt = range(L, nums[0], nums[1]);
  else amt = money(L, nums[0]);
  if (/이상|\+|or more/.test(body) && nums.length === 1) amt = u.from(amt);
  const main = u.prefix ? `${u[unit]} ${amt}` : `${amt}${u[unit]}`;
  return cyr(L, `${main}${bonus ? ` ${u.bonus(bonus[1])}` : ""}`);
}

export function formatShift(L, text, { short = false } = {}) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const u = base(L);
  if (/^시간\s*협의$/.test(raw)) return cyr(L, u.hrsNeg);
  const parts = [];
  const d = raw.match(/주\s?(\d)\s?일/); if (d) parts.push(u.days(d[1]));
  const h = raw.match(/주\s?(\d{1,2})\s?시간/); if (h) parts.push(u.hrs(h[1]));
  const tm = raw.match(/(\d{1,2}:\d{2})\s*~\s*(\d{1,2}:\d{2})/); if (tm) parts.push(`${tm[1]}–${tm[2]}`);
  const extra = [];
  if (/협의가능/.test(raw)) extra.push(u.flex);
  if (/로테이션/.test(raw)) extra.push(u.rot);
  if (!parts.length) return raw;
  if (short) return cyr(L, parts.slice(0, 2).join(" · "));   // list line: days + hours only
  return cyr(L, `${parts.join(" · ")}${extra.length ? ` (${extra.join(", ")})` : ""}`);
}

// ------------------------------------------------------------------ human dates + info-screen helpers
const DMON = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  uz: ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
};
const monL = (L) => (L === "uz_cyrl" ? "uz" : DMON[L] ? L : "en");
const dcyr = (L, s) => (L === "uz_cyrl" ? uzToCyrl(s) : s);
const dParts = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? [+m[1], +m[2] - 1, +m[3]] : null; };
const kstYear = () => new Date(Date.now() + 9 * 3600e3).getUTCFullYear();
/** "Jan 10, 2027" / "10 yan 2027" / "10 янв 2027"; year omitted when it is the current year (unless year:true). */
export function humanDate(L, iso, { year = null } = {}) {
  const p = dParts(iso); if (!p) return String(iso || "");
  const [y, m, d] = p, b = monL(L), mon = DMON[b][m], showY = year ?? y !== kstYear();
  return dcyr(L, b === "en" ? `${mon} ${d}${showY ? `, ${y}` : ""}` : `${d} ${mon}${showY ? ` ${y}` : ""}`);
}
/** "Dec 8–14, 2026" (same month) or "Dec 28 – Jan 3". */
export function humanRange(L, a, b2, opts = {}) {
  const pa = dParts(a), pb = dParts(b2); if (!pa || !pb) return `${humanDate(L, a)}–${humanDate(L, b2)}`;
  if (pa[0] === pb[0] && pa[1] === pb[1]) {
    const showY = opts.year ?? pa[0] !== kstYear(), mon = DMON[monL(L)][pa[1]];
    return dcyr(L, monL(L) === "en" ? `${mon} ${pa[2]}–${pb[2]}${showY ? `, ${pa[0]}` : ""}` : `${pa[2]}–${pb[2]} ${mon}${showY ? ` ${pa[0]}` : ""}`);
  }
  return `${humanDate(L, a, opts)} – ${humanDate(L, b2, opts)}`;
}
/** Bold label line: "<b>Fee:</b> ₩40,000". */
export const row = (label, value) => `<b>${label}:</b> ${value}`;
