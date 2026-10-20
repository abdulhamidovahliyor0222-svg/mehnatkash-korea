// Classification tables and parsers shared by every source (no LLM: plain keyword rules, Korean + English).

/** Browsable job categories. Order = UI order. Keywords are matched against title + category tag (lower-case). */
export const CATEGORIES = [
  { k: "kitchen",     e: "🍳", kw: ["주방", "조리", "요리사", "찬모", "설거지", "kitchen", "cook", "chef", "dishwash"] },
  { k: "cafe",        e: "☕", kw: ["카페", "바리스타", "커피", "베이커리", "bakery", "제과", "빵", "cafe", "café", "barista", "coffee", "스타벅스", "starbucks", "투썸", "이디야", "메가커피", "메가mgc", "컴포즈커피", "빽다방", "할리스", "파스쿠찌", "엔제리너스", "폴바셋", "블루보틀", "커피빈", "매머드커피", "더벤티", "공차", "파리바게뜨", "뚜레쥬르", "디저트"] },
  { k: "restaurant",  e: "🍽️", kw: ["홀서빙", "서빙", "교촌", "kfc", "크루", "스시", "롯데리아", "맘스터치", "beef", "고깃집", "횟집", "음식점", "버거", "치킨", "피자", "패스트푸드", "맥도날드", "롯데리아", "분식", "burger", "chicken", "pizza", "fast food", "식당", "레스토랑", "홀 ", "restaurant", "serving", "server", "waiter", "waitress", "food service", "f&b"] },
  { k: "convenience", e: "🏪", kw: ["편의점", "씨유", "gs25", "gs편의점", "다이소", "이마트", "홈플러스", "롯데마트", "매장관리", "상품진열", "진열", "판매원", "카트", "판매", "세븐일레븐", "이마트24", "convenience store", "마트", "mart", "cashier", "계산원"] },
  { k: "daily",       e: "📅", kw: ["일용직", "일용", "단기", "당일", "하루", "daily", "day labor", "temporary", "short-term", "단기알바"] },
  { k: "factory",     e: "🏭", kw: ["생산", "제조", "공장", "조립", "용접", "도장", "검사", "포장", "사출", "가공", "조작원", "성형", "cnc", "선반", "밀링", "단순작업", "단순직", "압출", "생산직", "factory", "production", "manufactur", "assembly", "welder", "welding", "operator", "machin", "deburring", "inspection"] },
  { k: "logistics",   e: "📦", kw: ["물류", "택배", "배송", "배달", "상하차", "창고", "지게차", "운전", "납품", "출하", "자재", "노선", "택배기사", "logistics", "warehouse", "delivery", "driver", "forklift", "loading", "courier", "transport"] },
  { k: "construction",e: "🏗️", kw: ["건설", "건축", "현장", "철근", "목수", "타일", "인테리어", "시설물", "유지관리", "설비", "전기기사", "electrician", "construction", "building site", "carpenter", "scaffold", "rebar"] },
  { k: "farming",     e: "🌾", kw: ["농업", "농장", "축산", "양돈", "양계", "어업", "양식", "선원", "수산", "비닐하우스", "스마트팜", "agricultur", "farm", "fisher", "fishing", "livestock", "poultry", "greenhouse", "aquacultur"] },
  { k: "hotel",       e: "🏨", kw: ["호텔", "숙박", "리조트", "관광", "여행", "객실", "하우스키핑", "hotel", "resort", "tourism", "tour ", "travel", "housekeeping", "concierge", "front desk"] },
  { k: "translation", e: "🌐", kw: ["통역", "번역", "interpret", "translat"] },
  { k: "teaching",    e: "📚", kw: ["강사", "교사", "과외", "학원", "사범", "태권도", "튜터", "교육", "teacher", "teaching", "tutor", "instructor", "academy", "esl", "lecturer"] },
  { k: "office",      e: "💻", kw: ["사무", "경리", "회계", "총무", "구매 담당", "구매담당", "경영지원", "보건의료정보", "marketer", "실험실", "연구원", "마케팅", "영업", "디자인", "개발", "프로그래", "it ", "소프트웨어", "엔지니어", "office", "admin", "account", "marketing", "sales", "developer", "software", "engineer", "designer", "trade", "it/", "data", "cs ", "customer"] },
  { k: "cleaning",    e: "🧹", kw: ["미화", "청소", "환경관리", "환경미화", "세차", "cleaner", "cleaning", "janitor", "housekeeper"] },
  { k: "care",        e: "🩺", kw: ["요양", "간병", "돌봄", "어르신", "장애인활동지원", "주간보호", "주간이용", "재가", "복지", "간호", "caregiver", "care worker", "nursing", "welfare"] },
  { k: "other",       e: "🧩", kw: [] },
];
export const CAT_KEYS = CATEGORIES.map((c) => c.k);
export const catEmoji = (k) => (CATEGORIES.find((c) => c.k === k) || CATEGORIES.at(-1)).e;

const INTERN_RE = /인턴|체험형|현장실습|\bintern(ship)?s?\b|\btrainee/i;
const VOLUNTEER_KW = ["자원봉사", "봉사활동", "봉사자", "volunteer"];

export function classify(text) {
  // "CU" convenience stores ("CU조양점", "Cu분당점") — only before Hangul/space so "security"/"customer" don't match.
  const t = ` ${String(text || "").toLowerCase().replace(/(^|[^a-z])cu(?=[가-힣\s(])/g, "$1씨유")} `;
  let best = "other", bestN = 0;
  for (const c of CATEGORIES) {
    let n = 0;
    for (const k of c.kw) if (t.includes(k)) n += k.length;
    if (n > bestN) { best = c.k; bestN = n; }
  }
  return best;
}
export const isIntern = (text) => INTERN_RE.test(String(text || ""));
export const isVolunteer = (text) => VOLUNTEER_KW.some((k) => String(text || "").toLowerCase().includes(k));

/** Employment type from free text. */
export function empType(text, fallback = null) {
  const t = String(text || "").toLowerCase();
  if (isIntern(t)) return "intern";
  if (isVolunteer(t)) return "volunteer";
  if (/일용|당일|daily|day labor|단기|short-term|temporary/.test(t)) return "daily";
  const wk = t.match(/주\s?(\d{2})\s?시간/);
  if (/정규직|full[- ]?time|연봉|annual|permanent/.test(t) || (wk && +wk[1] >= 35)) return "full";
  if (/시간제|파트|알바|아르바이트|part[- ]?time|hourly|시급|주 ?\d+시간/.test(t)) return "part";
  if (/월급|monthly|salary/.test(t)) return "full";
  return fallback;
}

const num = (s) => { const n = parseInt(String(s).replace(/[^\d]/g, ""), 10); return Number.isFinite(n) ? n : null; };

/**
 * Parse a pay text to { text, unit, min, hourly } where hourly is a comparable KRW/hour estimate.
 * Handles "시급 10,320 원 ~ 13,000 원", "Hourly : 10,845 KRW", "Annual salary : 35,000,000 KRW", "월급 250만원", "일급 15만원".
 */
export function parsePay(raw) {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  if (!text) return { text: "", unit: null, min: null, hourly: null };
  const t = text.toLowerCase();
  let unit = null;
  if (/시급|hourly|per hour|\/h\b/.test(t)) unit = "hour";
  else if (/일급|daily|per day/.test(t)) unit = "day";
  else if (/연봉|annual|yearly|per year/.test(t)) unit = "year";
  else if (/월급|monthly|salary|월 ?\d/.test(t)) unit = "month";
  let min = null;
  const man = t.match(/(\d[\d,.]*)\s*만\s*원?/);
  if (man) min = Math.round(parseFloat(man[1].replace(/,/g, "")) * 10000);
  else { const m = t.match(/\d[\d,]{2,}/); if (m) min = num(m[0]); }
  // "Annual salary : 3,500 KRW" is 3,500만원 typed without the unit.
  if (min !== null && ((unit === "year" && min < 100000) || (unit === "month" && min < 10000))) min *= 10000;
  const explicit = !!unit;
  if (min !== null && !unit) unit = min < 100000 ? "hour" : min < 400000 ? "day" : min < 10000000 ? "month" : "year";
  const per = { hour: 1, day: 8, month: 209, year: 2508 }[unit];
  const hourly = min && per ? Math.round(min / per) : null;
  return { text: text.slice(0, 80), unit, min, explicit, hourly: hourly && hourly > 1000 && hourly < 500000 ? hourly : null };
}

/** Visa types mentioned in a listing ("E7 Sponsorship", "E-9", "F-4 가능", "D-2 시간제"). */
export function visasIn(text) {
  const out = new Set();
  for (const m of String(text || "").toUpperCase().matchAll(/\b([DEFH])\s?-?\s?(\d{1,2})(?:-\d)?\b/g)) {
    const v = `${m[1]}-${m[2]}`;
    if (["D-2", "D-4", "D-10", "E-7", "E-9", "H-2", "F-2", "F-4", "F-5", "F-6", "E-2", "E-1", "E-8", "D-8", "D-9", "F-3", "G-1", "E-10"].includes(v)) out.add(v);
  }
  return [...out];
}
export const sponsorsVisa = (text) => /sponsor|비자\s?지원|비자\s?발급|visa support/i.test(String(text || ""));

/** Korean requirement: "none" (no Korean needed), "basic", "fluent", or null (unknown). */
export function koreanLevel(text) {
  const t = String(text || "").toLowerCase();
  if (/한국어\s?(불가|못해도|몰라도|미숙|필요\s?없|무관)|no korean|korean (is )?not (required|necessary|needed)|without korean/.test(t)) return "none";
  if (/한국어\s?(능통|유창|가능자|필수|원활|중급|고급)|topik\s?[3-6]|fluent korean|business korean|korean (required|fluent)|advanced korean/.test(t)) return "fluent";
  if (/(간단한|기초|기본)\s?한국어|basic korean|topik\s?[12]|simple korean/.test(t)) return "basic";
  return null;
}

/** Other languages a listing asks for / welcomes. */
export function langsIn(text) {
  const t = String(text || "").toLowerCase();
  const out = new Set();
  if (/영어|english/.test(t)) out.add("en");
  if (/러시아|russian|русск/.test(t)) out.add("ru");
  if (/우즈벡|uzbek|o['ʻ‘]?zbek/.test(t)) out.add("uz");
  if (/한국어|korean/.test(t)) out.add("ko");
  return [...out];
}

export function genderReq(text) {
  const t = String(text || "");
  // Hard requirement only ("만/전용/only"); "우대" (preferred) is not a requirement. Values match users.gender.
  if (/(남성|남자)\s?(만|전용|only)|\b(male|men) only|recruiting (male|men)\b/i.test(t)) return "male";
  if (/(여성|여자)\s?(만|전용|only)|\b(female|women) only|recruiting (female|women)|female (graduates|staff|workers?)\b/i.test(t)) return "female";
  return null;
}

export function ageReq(text) {
  const t = String(text || "");
  let m = t.match(/(\d{2})\s?세\s?(?:~|-|부터)\s?(\d{2})\s?세/);
  if (m) return [+m[1], +m[2]];
  m = t.match(/(\d{2})\s?세\s?이하|under (\d{2})/i); if (m) return [null, +(m[1] || m[2])];
  m = t.match(/(\d{2})\s?세\s?이상|over (\d{2})/i); if (m) return [+(m[1] || m[2]), null];
  return [null, null];
}

/** Education requirement → level 0..4 (0 none, 1 high school, 2 college/bachelor student, 3 bachelor, 4 master+). */
export function eduReq(text) {
  const t = String(text || "");
  if (/학력\s?무관|no education|any education/i.test(t)) return 0;
  if (/석사|박사|master|ph\.?d/i.test(t)) return 4;
  if (/대졸\s?\(?4년|4년제|학사|bachelor/i.test(t)) return 3;
  if (/대졸\s?\(?2~?3년|전문대|초대졸|associate degree/i.test(t)) return 2;
  if (/고졸|high school/i.test(t)) return 1;
  return null;
}

/** "Deadline D-22" / "마감일 : 2026-11-02" / "~10.30" → YYYY-MM-DD (KST). */
export function parseDeadline(text, now = new Date()) {
  const t = String(text || "");
  let m = t.match(/(20\d{2})[-.\/](\d{1,2})[-.\/](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/D\s?-\s?(\d{1,3})\b/i);
  if (m) { const d = new Date(now.getTime() + 9 * 3600e3 + (+m[1]) * 86400e3); return d.toISOString().slice(0, 10); }
  return null;
}

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const unesc = (s) => String(s ?? "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;|&#039;/g, "'").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
export const textOf = (html) => unesc(String(html || "").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** Posts that exclude foreigners / the user's visa. Returns null or { reason, visasOnly }. */
export function foreignerBlock(text) {
  const t = String(text || "");
  if (/외국인\s?(불가|사절|안\s?됨|채용\s?불가|지원\s?불가)|내국인\s?만|한국인\s?만|no foreigners|foreigners? not (allowed|accepted)|koreans? only/i.test(t)) return { reason: "no_foreigners" };
  const m = t.match(/\b(F)\s?-?\s?(?:visa|비자)?\s?(only|만)\b|F\s?비자\s?만|F계열\s?만|F-?\d(?:\s?[,/]\s?F-?\d)*\s?(only|만)/i);
  if (m) return { reason: "f_only", visasOnly: ["F-2", "F-4", "F-5", "F-6"] };
  return null;
}
/** Discriminatory requirements we flag instead of listing (nationality/ethnicity exclusion, appearance). */
export function discriminatory(text) {
  const t = String(text || "");
  return /(중국인|조선족|흑인|동남아|베트남인|우즈벡인|러시아인|무슬림)\s?(불가|사절|안\s?됨|제외)|외모\s?(우수|단정한\s?미인)|용모\s?단정\s?여성/i.test(t) ? "discriminatory" : null;
}
/** The quoted line that says foreigners are welcome, if any (shown on the card). */
export function foreignerOkLine(text) {
  const t = String(text || "");
  const m = t.match(/[^.\n|]*?(외국인\s?(가능|환영|지원\s?가능|채용)|foreign(ers| nationals?) (welcome|eligible|ok)|visa (support|sponsorship)|지원 가능 비자[^|\n]*|E-?7\s?Sponsorship|F\s?-\s?Visa support)[^.\n|]{0,40}/i);
  return m ? m[0].trim().slice(0, 120) : null;
}
/** Korean description of required Korean → TOPIK level (초급 2, 일상대화 3, 중급 4, 능통 5). */
export function koreanToTopik(level) {
  return { none: 0, basic: 2, conversational: 3, good: 4, fluent: 5 }[level] ?? null;
}
/** Other foreign languages a post requires (Chinese/Japanese/Vietnamese...) — filtered out if the user lacks them. */
export function otherLangsRequired(text) {
  const t = String(text || "").toLowerCase();
  const out = [];
  if (/중국어\s?(가능|능통|필수|우대)|chinese (speaker|required|fluent)|mandarin/.test(t)) out.push("zh");
  if (/일본어\s?(가능|능통|필수)|japanese (speaker|required|fluent)/.test(t)) out.push("ja");
  if (/베트남어\s?(가능|능통|필수)|vietnamese (speaker|required)/.test(t)) out.push("vi");
  if (/몽골어\s?(가능|능통|필수)|mongolian (speaker|required)/.test(t)) out.push("mn");
  if (/네팔어\s?(가능|필수)|nepali (speaker|required)/.test(t)) out.push("ne");
  return out;
}
export const dedupeKey = (title, company, prov) =>
  [prov, company, title].map((s) => String(s || "").toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)/g, "").replace(/(주식회사|\(주\)|㈜|co\.?,? ?ltd\.?|inc\.?)/g, "")
    .replace(/[^0-9a-z가-힣]+/g, "")).join("|").slice(0, 160);

/** Below the legal minimum wage? Only when the pay unit is stated explicitly (no guessing). */
export function belowMinWage(pay, mw) {
  if (!pay?.explicit || !pay.min) return false;
  const floor = { hour: mw.hourly, day: mw.daily, month: mw.monthly, year: mw.monthly * 12 }[pay.unit];
  return !!floor && pay.min < floor * 0.995;   // 0.5% tolerance: boards round to 만원 (215만원 ≈ ₩2,156,880)
}

// ------------------------------------------------------------------ job tiers (Ali, 2026-10-19)
// Tier A — strict visa filter: well-paid / white-collar / professional / corporate full-time, or posts that state
//          E-7/F-2/F-5/F-6 requirements. Hidden when the user's visa does not fit.
// Tier B — no visa filter: kitchen, café, restaurant serving, convenience store, delivery helper, daily/short-term, 알바.
//          Shown to everyone unless the post explicitly excludes foreigners; hours are a note, not a filter.
// null   — everything else (factory, logistics, construction…): legal visa rules stay, the visa fit is a soft score.
export const TIER_B_CATS = ["kitchen", "cafe", "restaurant", "convenience", "daily"];
export const TIER_A_CATS = ["office", "translation", "teaching"];
const PRO_RE = /사무|경영|기획|마케팅|회계|재무|인사|연구|개발자|개발\s?직|엔지니어|설계|IT\b|소프트웨어|software|developer|engineer|정규직\s?(사원|채용)|대리|과장|팀장|전문직|통역|번역|강사|교사|teacher|translator|interpreter/i;
const REQ_VISA_RE = /\b(E-?7(?:-\d)?|F-?2|F-?5|F-?6)\b/i;
const B_RE = /알바|아르바이트|단기|일용|하루|당일|주말\s?알바|배달\s?(보조|도우미|헬퍼)|배송\s?보조|서빙|설거지|카페|바리스타|편의점|주방\s?보조|part[-\s]?time|daily/i;
export const MONTHLY_A = 3500000, YEARLY_A = 40000000;
export function tierOf(l) {
  const t = `${l.title || ""} ${l.visa_line || ""}`;
  const hourlyA = Math.round(MONTHLY_A / 209);               // ₩3.5M/month ≈ ₩16,750/h (209 h/month)
  if (REQ_VISA_RE.test(t) || (l.pay_hourly && l.pay_hourly >= hourlyA) || (l.pay_year && l.pay_year >= YEARLY_A)) return "A";
  if (TIER_A_CATS.includes(l.cat) || (l.emp === "full" && PRO_RE.test(t))) return "A";
  if (TIER_B_CATS.includes(l.cat)) return "B";
  // 알바/일용/단기 in other sectors is tier B too — except factory and construction, where D-2/D-4 work is barred by law.
  if (!["factory", "construction"].includes(l.cat) && (l.emp === "part" || B_RE.test(t))) return "B";
  return null;
}
/** Explicit "no foreigners" / Korean-nationals-only wording: the only reason a Tier B post is hidden. */
export const excludesForeigners = (l) => !!(l.flag === "no_foreigners" || foreignerBlock(`${l.title || ""} ${l.visa_line || ""}`)?.reason === "no_foreigners");

/** Cheap scam heuristic: deposits/fees/bank-book requests, Kakao-only contact, unrealistic pay. */
const SCAM_RE = /보증금|수수료|선입금|통장\s*(대여|양도|매입)|deposit|upfront fee|registration fee|kakao\s*only|카톡\s*으로만|고수익\s*보장/i;
export function scamFlag(l) {
  const txt = `${l.title || ""} ${l.descr || l.description || ""} ${l.pay_text || ""}`;
  return SCAM_RE.test(txt) || (l.pay_hourly && l.pay_hourly > 60000 && l.kind === "job");
}
