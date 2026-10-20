// UI-agnostic core: profile helpers, free-text query parsing, listing search, scholarships, exams. Used by the
// Telegram UI and by the JSON API (future Mini App). No Telegram types in here.
import { classify, CAT_KEYS } from "../classify.js";
import { DISTRICTS, PROVINCES, province, districtByCode, haversineKm, resolvePlace } from "../geo.js";
import { cyrlToLatin, uzToCyrl } from "../translit.js";
import { rank, diversify } from "./match.js";
import { makeFixer, queryTerms, matchesTerms, SYN_VOCAB } from "./textsearch.js";
import { SCHOLARSHIPS, GKS_COUNTRIES, UNIS, TOPIK } from "../curated.js";

export const isStudent = (u) => u?.edu === "student" || u?.edu === "prospective";
// Only consent + visa are required; age, gender, nationality, education and location can be skipped (null = skipped).
export const SIGNUP_FIELDS = ["consent_at", "visa"];
export const profileComplete = (u) => !!u && SIGNUP_FIELDS.every((f) => u[f] !== null && u[f] !== undefined);

/** Localized place label for a user/listing. */
export function placeName(lang, prov, code) {
  const p = province(prov);
  if (!p) return "—";
  const pn = lang === "ru" ? p.ru : lang === "en" ? p.en : lang === "uz_cyrl" ? uzToCyrl(p.uz) : p.uz;
  const d = code ? districtByCode(code) : null;
  return d && !d.city ? `${pn}, ${d.en}` : d ? `${pn}, ${d.en}` : pn;
}

// ------------------------------------------------------------------ free-text query parser (uz/ru/en/ko, Latin or Cyrillic)
const CAT_WORDS = {
  kitchen: ["oshxona", "oshpaz", "kuxnya", "kuxn", "povar", "kitchen", "cook"],
  cafe: ["kafe", "kofe", "barista", "cafe", "coffee", "kofeyn"],
  restaurant: ["restoran", "ofitsiant", "restaurant", "oshxona xizmat", "stolovaya", "ofitsiant"],
  convenience: ["dokon", "do'kon", "doʻkon", "magazin", "market", "mart", "kassir", "convenience", "pyonuijom"],
  daily: ["kunlik", "bir kunlik", "daily", "temporary", "vaqtinchalik"],
  factory: ["zavod", "fabrika", "sex", "proizvodstv", "factory", "ishlab chiqarish"],
  logistics: ["ombor", "sklad", "yetkazib", "dostavka", "kurer", "logistika", "logistics", "warehouse", "delivery", "haydovchi", "voditel"],
  construction: ["qurilish", "stroyka", "stroitel", "construction", "usta"],
  farming: ["dehqon", "ferma", "qishloq xo", "baliq", "rybal", "farm", "fishing", "selskoe"],
  hotel: ["mehmonxona", "otel", "gostinits", "hotel", "turizm", "tourism"],
  translation: ["tarjima", "perevod", "perevodchik", "tarjimon", "translat", "interpret"],
  teaching: ["oʻqituvchi", "o'qituvchi", "uchitel", "prepodava", "repetitor", "teacher", "tutor", "dars"],
  office: ["ofis", "office", "dasturchi", "programmist", "it ", "marketing", "buxgalter", "menejer", "manager"],
  care: ["parvarish", "sidelka", "uxod", "care"],
};
const KIND_WORDS = {
  intern: ["amaliyot", "stajirov", "stajyor", "intern", "praktika", "인턴"],
  volunteer: ["volontyor", "volonter", "volunteer", "koʻngilli", "ko'ngilli", "봉사"],
  scholarship: ["grant", "stipend", "scholarship", "장학"],
  social: ["festival", "uchrashuv", "vstrecha", "meetup", "language exchange", "til almashinuv", "tadbir", "meropriyat", "event"],
};
const EMP_WORDS = { part: ["part", "yarim", "chastich", "podrabot", "알바", "파트"], full: ["full", "toʻliq", "to'liq", "polnyy", "polnyi", "정규"] };
const WEEKEND = ["weekend", "dam olish", "vyhodn", "vixodn", "shanba", "yakshanba", "subbot", "voskres", "주말", "토요", "일요"];
const NATIONWIDE = ["korea", "koreya", "korei", "butun", "vsya", "nationwide", "전국", "anywhere"];
const LANG_WORDS = { en: ["english", "ingliz", "angl"], ru: ["russian", "rus", "russk"], uz: ["uzbek", "oʻzbek", "o'zbek", "uzbeksk"], ko: ["korean", "koreys", "koreysk", "한국어"] };

const PROV_EXTRA = []; // uz/ru province names (Latin form of Cyrillic too)
for (const p of PROVINCES) for (const n of [p.uz, cyrlToLatin(p.ru), p.ru.toLowerCase(), p.en]) PROV_EXTRA.push([n.toLowerCase(), p.k]);
const DIST_WORDS = DISTRICTS.filter((d) => !d.city).map((d) => [d.en.toLowerCase().replace(/-(si|gun|gu)\b/g, "").replace(/ /g, " "), d]).filter(([w]) => w.length >= 4)
  .sort((a, b) => b[0].length - a[0].length);
// Uzbek/Russian spellings of the cities where most of our users work ("Kimxeda", "Хэундэ", "Сувон").
const DIST_ALIAS = { 48250: "kimxe gimxe кимхэ", 26350: "xeunde хэундэ хеундэ", 41273: "ansan ансан", 41590: "xvason hvason хвасон", 41110: "suvon сувон", 44130: "chxonan chonan чхонан",
  44200: "asan асан", 41220: "pxyontxek pyontek пхёнтхэк пхентхэк", 41570: "kimpo кимпхо", 41390: "sixin сихын", 47190: "kumi куми", 48120: "changvon чханвон", 48330: "yangsan янсан",
  47130: "kyonju кёнджу", 47110: "poxan пхохан", 43110: "chxonju чхонджу", 41190: "puchxon pucheon пучхон", 41461: "yongin ёнъин йонин", 41150: "uijonbu ыйджонбу", 45110: "chonju чонджу" };
for (const [c, ws] of Object.entries(DIST_ALIAS)) { const d = DISTRICTS.find((x) => x.c === String(c)); if (d) for (const w of ws.split(" ")) DIST_WORDS.push([/[а-яё]/.test(w) ? cyrlToLatin(w).toLowerCase() : w, d]); }
DIST_WORDS.sort((a, b) => b[0].length - a[0].length);

let FIX = null;
const KO_PLACES = new Set([...DISTRICTS.flatMap((d) => [d.ko, d.ko.replace(/(구|시|군)$/, ""), ...d.ko.split(" ")]), ...PROVINCES.flatMap((p) => [p.ko, ...p.aliases])]);
/** Typo-tolerant token fixer over every word the parser knows (built once per isolate). */
function fixer() {
  if (!FIX) FIX = makeFixer([...Object.values(CAT_WORDS), ...Object.values(KIND_WORDS), ...Object.values(EMP_WORDS), ...Object.values(LANG_WORDS), WEEKEND, NATIONWIDE].flat()
    .concat(PROV_EXTRA.map(([n]) => n), DIST_WORDS.map(([w]) => w), SYN_VOCAB));
  return FIX;
}
export const _fix = (s) => fixer()(s);
export function parseQuery(text) {
  const orig = String(text || "").slice(0, 200);
  const lat = cyrlToLatin(orig);              // "Пусан кафе" → "pusan kafe"
  const fixed = fixer()(orig);                // "oshxna Pusanda" → "oshxona pusan" (typos, uz/ru suffixes)
  const t = ` ${orig.toLowerCase()} ${lat} ${fixed} `;
  const q = { kind: "job", cat: null, prov: null, code: null, lat: null, lng: null, emp: null, weekend: false, nationwide: false, lang: null };
  for (const [k, ws] of Object.entries(KIND_WORDS)) if (ws.some((w) => t.includes(w))) { q.kind = k; break; }
  for (const [k, ws] of Object.entries(CAT_WORDS)) if (ws.some((w) => t.includes(w))) { q.cat = k; break; }
  if (!q.cat) { const c = classify(orig); if (c !== "other") q.cat = c; }
  for (const [k, ws] of Object.entries(EMP_WORDS)) if (ws.some((w) => t.includes(w))) q.emp = k;
  q.weekend = WEEKEND.some((w) => t.includes(w));
  for (const [k, ws] of Object.entries(LANG_WORDS)) if (ws.some((w) => t.includes(w)) && /(til|language|yazyk|язык|english|ingliz|angl|kerak|need)/.test(t)) q.lang = k;
  // place: district first ("near Haeundae"), then province names in any language, then Korean addresses
  const dist = DIST_WORDS.find(([w]) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(t));
  const toks = orig.split(/[\s,]+/).filter(Boolean);
  const koD = !dist && DISTRICTS.find((d) => !d.city && toks.some((x) => x === d.ko || (x.length >= 2 && x === d.ko.replace(/(구|시|군)$/, ""))));
  const koP = PROVINCES.find((p) => toks.some((x) => x === p.ko || p.aliases.includes(x)));
  if (koD && (!koP || koD.p === koP.k)) Object.assign(q, { prov: koD.p, code: koD.c, lat: koD.lat, lng: koD.lng });
  else if (koP && !dist) Object.assign(q, { prov: koP.k, lat: koP.lat, lng: koP.lng });
  else if (dist) Object.assign(q, { prov: dist[1].p, code: dist[1].c, lat: dist[1].lat, lng: dist[1].lng });
  else {
    const pv = PROV_EXTRA.find(([n]) => n.length >= 4 && t.includes(n));
    const rp = pv ? null : resolvePlace(orig);
    const pk = pv?.[1] || rp?.prov;
    if (pk) { const p = province(pk); Object.assign(q, { prov: pk, code: rp?.code || null, lat: rp?.lat ?? p.lat, lng: rp?.lng ?? p.lng }); }
  }
  if (!q.prov && NATIONWIDE.some((w) => new RegExp(`(^|\\s)${w}`).test(t)) && !/koreys|korean|한국어/.test(t)) q.nationwide = true;
  if (q.kind === "intern" && q.cat === "office" && !/ofis|office|it /.test(t)) q.cat = null;
  q.terms = queryTerms(fixed, orig, (h) => KO_PLACES.has(h));
  return q;
}

// Hot-query cache (per isolate, 2 min): the same city/category search from many users costs one D1 read.
const CACHE = new Map(), TTL = 120e3;
const r2 = (x) => (x === null || x === undefined ? null : Math.round(x * 20) / 20);
async function cached(key, fn) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const v = await fn();
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, { at: Date.now(), v });
  return v;
}
export const clearSearchCache = () => CACHE.clear();

/** Run a listing search for a user. `opts`: { kind, cat, lang, nationwide, place:{prov,code,lat,lng}, emp, weekend, radius } */
export async function searchListings(store, user, opts = {}) {
  const kind = opts.kind || "job";
  const place = opts.place?.prov ? opts.place : { prov: user.prov, code: user.code, lat: user.lat, lng: user.lng };
  const radius = opts.place?.prov && !opts.place.code ? Math.max(user.radius || 30, 50) : (opts.radius ?? user.radius ?? 30);
  const u = { ...user, ...place, weekend_only: opts.weekend ? 1 : user.weekend_only };
  if (opts.emp) u.prefs = { ...(user.prefs || {}), emp: [opts.emp] };
  const cq = { kind, lat: place.lat, lng: place.lng, km: radius, prov: place.prov, nationwide: !!opts.nationwide, limit: 300, cat: opts.cat || null };  // 300 newest is plenty after the SQL cat/geo filter; keeps rank() ~3 ms
  let rows = await cached(`c:${JSON.stringify({ ...cq, lat: r2(cq.lat), lng: r2(cq.lng) })}`, () => store.candidates(cq));
  const terms = opts.terms || [];
  if (terms.length && store.keywordCandidates) {
    // Keyword hits across *all* live listings of this kind (the geo query above is capped at 500 rows).
    const likes = [...new Set(terms.flatMap((g) => g.any))].slice(0, 12);
    const extra = await cached(`k:${kind}:${likes.join(",")}`, () => store.keywordCandidates({ kind, likes, limit: 300 }));
    const seen = new Set(rows.map((r) => r.id));
    rows = rows.concat(extra.filter((r) => !seen.has(r.id)));
  }
  let out = rank(rows, u, { cat: opts.cat || null, lang: opts.lang || null, nationwide: !!opts.nationwide, radius });
  if (opts.place?.prov) { for (const r of out) if (r.l.prov === opts.place.prov) r.score += 10; out.sort((a, b) => b.score - a.score); }
  if (terms.length) {
    // Title matches first; filter to them only when there are enough, else keep the category results (never a blank).
    const hit = out.filter((r) => matchesTerms(r.l, terms));
    for (const r of hit) { r.score += 30; if (!r.why.some(([k]) => k === "why_words")) r.why.unshift(["why_words", {}]); r.why = r.why.slice(0, 3); }
    out = hit.length >= 3 || !opts.cat ? (hit.length ? hit : out) : [...hit, ...out.filter((r) => !hit.includes(r))];
    out.sort((a, b) => b.score - a.score);
  }
  return diversify(out);
}

// ------------------------------------------------------------------ scholarships
const LEVEL_OF = (u) => {
  if (u.edu === "prospective") return u.study_year === 0 ? ["language"] : u.edu_target ? [u.edu_target] : ["bachelor", "master", "language"];
  if (u.edu === "student") return u.study_year >= 5 ? ["master", "phd", "postdoc"] : u.study_year === 0 ? ["language", "bachelor"] : ["bachelor", "exchange"];
  if (u.edu === "bachelor") return ["master"];
  if (u.edu === "master") return ["phd", "postdoc"];
  return ["bachelor", "language"];
};
const WINDOW_MONTH = { "feb-mar": 2, "sep-oct": 9, spring: 3, semester: null, varies: null };
function nextWindowDays(w) {
  const m = WINDOW_MONTH[w];
  if (!m) return 400;
  const now = new Date(Date.now() + 9 * 3600e3);
  let y = now.getUTCFullYear();
  const end = new Date(Date.UTC(y, m + (w.includes("-") ? 1 : 1), 0)); // window end month
  if (end < now) y++;
  const start = new Date(Date.UTC(y, m - 1, 1));
  return Math.max(0, Math.round((start - now) / 86400e3));
}
export function scholarships(u, { nationwide = false } = {}) {
  if (!isStudent(u)) return [];
  const lv = LEVEL_OF(u);
  const out = [];
  for (const s of SCHOLARSHIPS) {
    if (!s.level.some((x) => lv.includes(x))) continue;
    const why = [["schol_why_level", {}]];
    if (s.nat === "gks") { if (!GKS_COUNTRIES.includes(u.nationality)) continue; why.push(["schol_why_nat", {}]); }
    if (s.nat === "asia" && ["russia", "other"].includes(u.nationality)) continue;
    if (s.visa && u.edu === "student" && u.visa && !s.visa.includes(u.visa)) continue;
    if (s.topik) why.push(["schol_why_topik", { n: s.topik }]);
    let km = null;
    if (s.code) {
      const d = districtByCode(s.code);
      if (d && u.lat !== null && u.lat !== undefined) km = haversineKm(u.lat, u.lng, d.lat, d.lng);
      if (!nationwide && !(u.uni && s.uni === u.uni) && (km === null || km > Math.max(u.radius || 30, 50))) continue;
      if (km !== null) why.push(["schol_why_near", { km: km.toFixed(0) }]);
    }
    const mine = u.uni && s.uni === u.uni;
    out.push({ ...s, why, km, days: nextWindowDays(s.window), mine });
  }
  return out.sort((a, b) => (b.mine - a.mine) || a.days - b.days || (a.km ?? 0) - (b.km ?? 0));
}

// ------------------------------------------------------------------ exams
export function topikSessions(today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  return TOPIK.sessions.filter((s) => s.test >= today).map((s) => ({ ...s, open: s.reg[0] <= today && today <= s.reg[1] }));
}
export function topikCities(u, radius) {
  const list = TOPIK.regions.map((c) => districtByCode(c)).filter(Boolean)
    .map((d) => ({ d, km: u.lat !== null && u.lat !== undefined ? haversineKm(u.lat, u.lng, d.lat, d.lng) : null }))
    .sort((a, b) => (a.km ?? 999) - (b.km ?? 999));
  const within = list.filter((x) => x.km !== null && x.km <= radius);
  return { within: within.length > 0, list: (within.length ? within : list).slice(0, 4) };
}
export const uniBySlug = (s) => UNIS.find((u) => u.slug === s) || null;
export { CAT_KEYS };
