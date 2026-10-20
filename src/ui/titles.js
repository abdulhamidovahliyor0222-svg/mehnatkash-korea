// Short, readable job titles without AI: strip brackets, company suffixes and recruitment words, then map common
// Korean job terms to the UI language. Falls back to the cleaned Korean title (≤28 chars). Pure + cheap (no I/O).
import { uzToCyrl } from "../translit.js";

// [regex, en, uz, ru] — order matters: specific terms first.
const DICT = [
  [/사무\s*(실\s*)?보조|사무\s*지원|오피스\s*보조/, "Office assistant", "Ofis yordamchisi", "Помощник в офисе"],
  [/주방\s*보조/, "Kitchen helper", "Oshxona yordamchisi", "Помощник на кухне"],
  [/품질\s*(테스트|검사|관리)|\bQA\b|테스터/, "Quality testing", "Sifat nazorati", "Контроль качества"],
  [/바리스타/, "Barista", "Barista", "Бариста"],
  [/편의점/, "Convenience store", "Mini-market", "Магазин у дома"],
  [/통역|번역/, "Interpreter", "Tarjimon", "Переводчик"],
  [/강사|교사|선생님|튜터/, "Teacher", "Oʻqituvchi", "Преподаватель"],
  [/생산직|생산|제조|조립/, "Production", "Ishlab chiqarish", "Производство"],
  [/물류|상하차|입출고|피킹|창고/, "Warehouse", "Ombor", "Склад"],
  [/포장/, "Packing", "Qadoqlash", "Упаковка"],
  [/용접/, "Welding", "Payvandlash", "Сварка"],
  [/건설|공사|현장|철근|타일/, "Construction", "Qurilish", "Стройка"],
  [/청소|미화|세탁/, "Cleaning", "Tozalash", "Уборка"],
  [/배달|배송|택배/, "Delivery", "Yetkazib berish", "Доставка"],
  [/주방|조리|요리|쿡/, "Kitchen", "Oshxona", "Кухня"],
  [/서빙|홀\s*(서빙|직원|알바)?|웨이터/, "Serving", "Ofitsiant", "Официант"],
  [/카페|커피/, "Cafe", "Kafe", "Кафе"],
  [/소프트웨어|개발자|프로그래머|SW/, "Software", "Dasturlash", "Разработка ПО"],
  [/디자인|디자이너/, "Design", "Dizayn", "Дизайн"],
  [/캐드|CAD/i, "CAD", "CAD", "CAD"],
  [/사무|경리|총무|행정/, "Office work", "Ofis ishi", "Офис"],
  [/판매|매장|캐셔|계산/, "Sales", "Sotuvchi", "Продавец"],
  [/마트/, "Supermarket", "Supermarket", "Супермаркет"],
  [/호텔|객실/, "Hotel", "Mehmonxona", "Отель"],
  [/요양|간병|간호/, "Care worker", "Parvarish", "Сиделка"],
  [/운전|드라이버|배송기사/, "Driver", "Haydovchi", "Водитель"],
  [/농장|농업|축산|어업/, "Farm", "Ferma", "Ферма"],
  [/영어/, "English", "Ingliz tili", "Английский"],
  [/마케팅/, "Marketing", "Marketing", "Маркетинг"],
  [/근무자|작업자|스태프|크루|인력/, "Worker", "Ishchi", "Работник"],
];
// volunteering (1365 / Linkareer) — used only for kind=volunteer so job titles aren't mis-labelled
const VOL_DICT = [
  [/질서\s*유지|질서/, "Crowd control", "Tartib saqlash", "Поддержание порядка"],
  [/환경\s*정화|환경|플로깅|쓰레기/, "Clean-up", "Atrof-muhitni tozalash", "Уборка территории"],
  [/돌봄|아동|어르신|노인|장애인/, "Care", "Gʻamxoʻrlik", "Уход"],
  [/교육|학습|멘토링|공부방/, "Education", "Taʼlim", "Обучение"],
  [/안전/, "Safety", "Xavfsizlik", "Безопасность"],
  [/안내/, "Guide", "Yoʻl-yoʻriq", "Гид / справки"],
  [/행사|축제|대회/, "Event", "Tadbir", "Мероприятие"],
  [/통역|번역/, "Interpreting", "Tarjima", "Перевод"],
  [/배식|급식|무료\s*급식/, "Food service", "Ovqat tarqatish", "Раздача еды"],
  [/자원봉사|봉사/, "Volunteering", "Koʻngillilik", "Волонтёрство"],
];
const MOD = [[/주말/, "weekend", "dam olish kuni", "выходные"], [/야간/, "night", "tungi", "ночь"], [/알바|아르바이트|파트/, "part-time", "yarim kun", "подработка"]];

const NOISE = /(자원봉사자|봉사자|모집|구인|채용|직원|급구|구합니다|모십니다|모심|사원|신입|경력|정규직|계약직|우대|가능|합니다|해요|하실\s*분|분\s*구함|구함|지원|담당자?|및|외국인)/g;
const COMPANY = /(주식회사|\(주\)|㈜|유한회사|\(유\)|\(재\)|재단법인|사단법인)/g;

/** Cleaned title: no [..]/(..)/【..】, no company suffixes or recruitment words. */
export function cleanTitle(s) {
  return String(s || "").replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)|<[^>]*>/g, " ").replace(COMPANY, " ").replace(NOISE, " ")
    .replace(/[★☆◆◇■□●○▶►!~*#|/·,]+/g, " ").replace(/\s+/g, " ").trim();
}
const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("").trim() + "…" : s);

/** Short title in the UI language (dictionary) or the cleaned original (≤28 chars). */
export function shortTitle(lang, l, n = 28) {
  const raw = String(l?.title || "");
  if (!/[\uAC00-\uD7A3]/.test(raw)) return cut(cleanTitle(raw) || raw, n + 12);
  const col = lang === "ru" ? 3 : lang === "en" ? 1 : 2;
  const hits = [];
  for (const d of l?.kind === "volunteer" ? VOL_DICT : DICT) { const m = raw.match(d[0]); if (m) hits.push([m.index, d[col]]); }
  hits.sort((a, b) => a[0] - b[0]);
  if (l?.kind === "volunteer" && hits.length > 1) { const g = VOL_DICT.at(-1)[col]; for (let i = hits.length - 1; i >= 0; i--) if (hits[i][1] === g) hits.splice(i, 1); }
  const main = [...new Set(hits.map((h) => h[1]))].slice(0, 2);
  let out;
  if (main.length) {
    const mod = MOD.find((m) => m[0].test(raw));
    out = main.join(", ") + (mod && main.length < 2 ? ` (${mod[col]})` : "");
    if (lang === "uz_cyrl") out = uzToCyrl(out);
  } else out = cleanTitle(raw) || raw;
  return cut(out, n);
}
