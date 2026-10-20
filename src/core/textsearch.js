// Free-text search helpers (no LLM, cheap on CPU): multilingual synonyms → Korean terms, Cyrillic→Latin folding,
// Uzbek/Russian suffix stripping and bounded typo tolerance (Damerau–Levenshtein ≤1 for 4–6 letters, ≤2 for 7+).
import { cyrlToLatin } from "../translit.js";

/** Job concepts finer than categories. `v` = what users type (uz Latin, ru latinized, en); `ko` = what Korean posts say. */
export const JOB_SYN = {
  barista: { ko: ["바리스타", "카페", "커피"], v: ["barista", "baristа", "kofe", "coffee"] },
  dishwash: { ko: ["설거지", "세척", "주방보조"], v: ["dishwasher", "dishwashing", "posudomoyka", "posudomoyshchik", "idishyuvar", "idish"] },
  cook: { ko: ["조리", "주방", "요리", "찬모"], v: ["cook", "chef", "povar", "oshpaz", "oshxona", "kuxnya", "kukhnya", "kitchen"] },
  server: { ko: ["서빙", "홀", "홀서빙"], v: ["waiter", "waitress", "server", "ofitsiant", "oficiant", "xizmatchi"] },
  caregiver: { ko: ["요양보호사", "요양", "간병", "돌봄"], v: ["caregiver", "carer", "sidelka", "nyanya", "enaga", "parvarish", "uxod"] },
  welder: { ko: ["용접"], v: ["welder", "welding", "svarshchik", "svarshik", "svarka", "payvandchi", "payvand"] },
  forklift: { ko: ["지게차"], v: ["forklift", "pogruzchik", "avtopogruzchik"] },
  driver: { ko: ["운전", "기사", "드라이버"], v: ["driver", "voditel", "haydovchi", "shofyor", "shofer"] },
  delivery: { ko: ["배달", "택배", "배송"], v: ["delivery", "dostavka", "kuryer", "kurer", "courier", "yetkazib"] },
  packing: { ko: ["포장", "검품", "피킹"], v: ["packing", "packer", "upakovka", "upakovshchik", "qadoqlash", "qadoq"] },
  cleaner: { ko: ["청소", "미화", "환경관리"], v: ["cleaner", "cleaning", "uborshchik", "uborshitsa", "uborka", "farrosh", "tozalash"] },
  cashier: { ko: ["계산", "캐셔", "카운터"], v: ["cashier", "kassir", "kassa"] },
  store: { ko: ["편의점", "씨유", "gs25", "세븐일레븐", "이마트24", "마트", "매장"], v: ["convenience", "store", "shop", "magazin", "dokon", "do'kon", "market", "mart"] },
  factory: { ko: ["생산", "제조", "공장", "조립"], v: ["factory", "zavod", "fabrika", "proizvodstvo", "tsekh"] },
  hotel: { ko: ["호텔", "객실", "하우스키핑", "리조트"], v: ["hotel", "otel", "gostinitsa", "mehmonxona", "housekeeping"] },
  translator: { ko: ["통역", "번역"], v: ["translator", "interpreter", "perevodchik", "perevod", "tarjimon", "tarjima"] },
  teacher: { ko: ["강사", "교사", "튜터", "과외"], v: ["teacher", "tutor", "uchitel", "repetitor", "o'qituvchi", "oqituvchi", "prepodavatel"] },
  office: { ko: ["사무", "경리", "총무", "회계"], v: ["office", "ofis", "admin", "buxgalter", "bukhgalter", "accountant"] },
  developer: { ko: ["개발", "프로그래머", "소프트웨어", "엔지니어"], v: ["developer", "programmer", "programmist", "dasturchi", "engineer", "inzhener", "muhandis"] },
  marketing: { ko: ["마케팅", "마케터", "홍보"], v: ["marketing", "marketolog", "marketer", "smm"] },
  sales: { ko: ["영업", "판매"], v: ["sales", "prodazhi", "prodavets", "sotuvchi", "sotish"] },
  farm: { ko: ["농장", "농업", "축산", "비닐하우스"], v: ["farm", "ferma", "dehqon", "selskoe"] },
  construction: { ko: ["건설", "현장", "인테리어", "철근"], v: ["construction", "stroyka", "stroitel", "qurilish", "usta"] },
  model: { ko: ["모델", "촬영"], v: ["model", "modeling", "fotomodel"] },
  volunteer: { ko: ["봉사", "자원활동"], v: ["volunteer", "volonter", "volontyor", "ko'ngilli", "kongilli"] },
  festival: { ko: ["축제", "페스티벌", "행사"], v: ["festival", "festival'", "bayram", "prazdnik", "event", "tadbir"] },
};

/** Fold a query: lower-case, Cyrillic → Latin, unify Uzbek apostrophes, drop punctuation. */
export function fold(text) {
  return ` ${cyrlToLatin(String(text || "")).replace(/[ʻʼ‘’`´]/g, "'").replace(/[^\p{L}\p{N}'\s-]+/gu, " ").replace(/\s+/g, " ").trim()} `;
}

/** Bounded Damerau–Levenshtein distance (returns max+1 when over the bound; O(n·m) with early exit). */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = a.length, m = b.length;
  let prev2 = null, prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v); if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[m];
}
const allowed = (len) => (len >= 7 ? 2 : len >= 4 ? 1 : 0);
const UZ_SUFFIX = /(dagi|ning|dan|da|ga|ni|lar|gi|ka|ta|ida|iga)$/;
const RU_SUFFIX = /(ami|akh|om|e|u|a|y|i)$/;

/** Correct each Latin token to the nearest vocabulary word ("oshxna" → "oshxona", "Pusanda" → "pusan"). */
export function makeFixer(vocab) {
  const words = [...new Set(vocab.map((w) => String(w).toLowerCase()).filter((w) => /^[a-z' -]{3,}$/.test(w) && !w.includes(" ")))];
  const set = new Set(words);
  const byLen = new Map();
  for (const w of words) { if (!byLen.has(w.length)) byLen.set(w.length, []); byLen.get(w.length).push(w); }
  const memo = new Map();
  const nearest = (tok) => {
    if (set.has(tok) || tok.length < 4) return tok;
    if (memo.has(tok)) return memo.get(tok);
    let best = tok, bd = allowed(tok.length) + 1;
    for (let L = tok.length - 2; L <= tok.length + 2; L++) for (const w of byLen.get(L) || []) {
      if (w[0] !== tok[0] && bd <= 1) continue;
      const mx = Math.min(allowed(tok.length), allowed(w.length));
      if (!mx || Math.abs(w.length - tok.length) > mx) continue;
      const d = editDistance(tok, w, mx);
      if (d <= mx && d < bd) { bd = d; best = w; if (d === 1 && w[0] === tok[0]) break; }
    }
    if (memo.size > 2000) memo.clear();
    memo.set(tok, best); return best;
  };
  return (text) => {
    const out = [];
    for (const raw of fold(text).trim().split(" ")) {
      if (!raw || !/^[a-z']+$/.test(raw)) { out.push(raw); continue; }
      let tok = raw;
      if (!set.has(tok)) { const s = tok.replace(UZ_SUFFIX, ""); if (s.length >= 3 && set.has(s)) tok = s; }
      if (!set.has(tok)) { const s = tok.replace(RU_SUFFIX, ""); if (s.length >= 4 && set.has(s)) tok = s; }
      out.push(set.has(tok) ? tok : nearest(tok));
    }
    return ` ${out.join(" ")} `;
  };
}
/** Common words that must never be "corrected" into something else ("ishi" → "sex"). */
export const STOP = ["ish", "ishi", "ishlar", "ishga", "kerak", "bor", "yaqin", "yaqinida", "atrofida", "uchun", "work", "job", "jobs", "rabota", "rabotu", "near", "nearby",
  "part", "time", "full", "kun", "yarim", "toliq", "to'liq", "hafta", "weekend", "shanba", "yakshanba", "dam", "olish", "subbota", "vyhodnye", "with", "for", "the", "and",
  "english", "ingliz", "rus", "russkiy", "koreys", "tili", "tilida", "language", "salom", "help", "kafe", "cafe", "find", "search", "qidir", "naiti", "nayti", "v", "na", "rayone", "ryadom"];
export const SYN_VOCAB = [...Object.values(JOB_SYN).flatMap((c) => c.v), ...STOP];

/** Concepts mentioned in a (folded, corrected) query + raw Hangul words → term groups for title matching. */
export function queryTerms(folded, orig, isPlace = () => false) {
  const groups = [];
  for (const [k, c] of Object.entries(JOB_SYN)) if (c.v.some((w) => folded.includes(` ${w} `) || (w.length >= 5 && folded.includes(w)))) groups.push({ k, any: [...c.ko, ...c.v.filter((w) => w.length >= 4)] });
  for (const h of String(orig || "").match(/[가-힣]{2,}/g) || []) {
    if (isPlace(h)) continue;
    if (/^(부산|서울|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|알바|구인|채용|근처|주말|평일)$/.test(h)) continue;
    if (groups.some((g) => g.any.includes(h))) continue;
    const c = Object.entries(JOB_SYN).find(([, c]) => c.ko.includes(h));
    groups.push(c ? { k: c[0], any: [...c[1].ko, ...c[1].v.filter((w) => w.length >= 4)] } : { k: h, any: [h] });
  }
  return groups.slice(0, 3);
}
/** Does a listing match every term group (any word of each group in title/company/category)? */
export function matchesTerms(l, groups) {
  if (!groups?.length) return true;
  const hay = `${l.title || ""} ${l.company || ""}`.toLowerCase();
  return groups.every((g) => g.any.some((w) => hay.includes(w)));
}
