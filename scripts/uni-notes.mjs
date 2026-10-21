// Turns AGEE's internal "notes_prior_year_pattern" research notes into short user-facing text in uz/ru/en/ko.
// Only the leading "rounds: ..." part is public; everything else (browser logs, retry notes) is internal → hidden.
const MO = { uz: ["yanvar","fevral","mart","aprel","may","iyun","iyul","avgust","sentabr","oktabr","noyabr","dekabr"],
  ru: ["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"],
  en: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"] };
const d = (l, s) => { const m = String(s).match(/(?:(\d{4})-)?(\d\d)-(\d\d)/); if (!m) return s; const mo = +m[2], da = +m[3];
  return l === "ko" ? `${mo}월 ${da}일` : l === "en" ? `${MO.en[mo - 1]} ${da}` : `${da}-${MO[l][mo - 1]}`.replace(/^(\d+)-(.*)$/, l === "ru" ? "$1\u00a0$2" : "$1\u2011$2"); };
const RN = { uz: (n) => `${n}-bosqich`, ru: (n) => `${n}-й этап`, en: (n) => `Round ${n}`, ko: (n) => `${n}차` };
const P = {
  closed: { uz: "Qabul yopilgan", ru: "Приём закрыт", en: "Admissions closed", ko: "모집 마감" },
  r1only: { uz: "Faqat 1-bosqich topildi", ru: "Найден только 1-й этап", en: "Only round 1 found", ko: "1차 모집만 확인됨" },
  docs: { uz: (x) => `Hujjatlar ${x}gacha`, ru: (x) => `Документы до ${x}`, en: (x) => `Documents by ${x}`, ko: (x) => `서류 마감 ${x}` },
  res: { uz: (x) => `Natijalar: ${x}`, ru: (x) => `Результаты: ${x}`, en: (x) => `Results: ${x}`, ko: (x) => `결과 발표 ${x}` },
  unoff: { uz: "sanalar norasmiy manbadan", ru: "даты из неофициального источника", en: "dates from an unofficial source", ko: "비공식 출처의 날짜" },
  seoul: { uz: "Seul kampusi", ru: "Сеульский кампус", en: "Seoul campus", ko: "서울캠퍼스" },
  kren: { uz: "Koreys va ingliz tilidagi yoʻnalishlar", ru: "Корейский и английский треки", en: "Korean and English tracks", ko: "한국어·영어 트랙" },
  r3kr: { uz: "3-bosqich faqat Koreyada yashovchilar uchun", ru: "3-й этап только для живущих в Корее", en: "Round 3 for Korea residents only", ko: "3차는 국내 거주자만" },
  early: { uz: "Erta qabul (bahor yoki kuz)", ru: "Ранний приём (весна или осень)", en: "Early track (spring or fall entry)", ko: "조기 전형 (봄·가을 입학)" },
  inkr: { uz: (x) => `Chet eldan alohida muddat; Koreyadagilar ${x}gacha`, ru: (x) => `Из-за рубежа — отдельный срок; в Корее до ${x}`, en: (x) => `Separate dates from abroad; in Korea until ${x}`, ko: (x) => `해외 지원 별도; 국내 지원 ${x}까지` },
  early1: { uz: "Erta", ru: "Ранний", en: "Early", ko: "조기" }, regular: { uz: "Asosiy", ru: "Основной", en: "Regular", ko: "정시" },
};
export function uniNote(raw) {
  raw = String(raw || ""); const first = raw.split(" | ")[0].trim(); if (!/^rounds:/i.test(first)) return null;
  // a later research pass can supersede the docs date
  const sup = raw.match(/documents due (\d{4}-\d\d-\d\d)[^|]*supersedes/i);
  let body = first.replace(/^rounds:\s*/i, ""), unoff = false;
  body = body.replace(/\(([^)]*)\)/g, (_, p) => { if (/news|3rd-party|dept copy/i.test(p)) unoff = true; return ""; });
  const out = { uz: [], ru: [], en: [], ko: [] }, L = Object.keys(out);
  const add = (k, x) => L.forEach((l) => out[l].push(typeof P[k][l] === "function" ? P[k][l](d(l, x)) : P[k][l]));
  const rounds = [];
  for (let s of body.split(/;|,(?=\s*results)/).map((x) => x.trim()).filter(Boolean)) {
    let m;
    if (/via|news source|blocked|3rd-party/i.test(s)) { unoff = true; continue; }
    if ((m = s.match(/^(R(\d)|early|regular)\s+(\d\d-\d\d)~(\d\d-\d\d)$/i))) { rounds.push([m[2] ? +m[2] : m[1].toLowerCase(), m[3], m[4]]); continue; }
    if (/^closed$/i.test(s)) { add("closed"); continue; }
    if (/^R1 only found$/i.test(s)) { add("r1only"); continue; }
    if ((m = s.match(/^docs by (\S+)$/i))) { add("docs", sup ? sup[1] : m[1]); continue; }
    if ((m = s.match(/^results (\S+)$/i))) { add("res", m[1]); continue; }
    if (/^Seoul campus$/i.test(s)) { add("seoul"); continue; }
    if (/^KR & EN track$/i.test(s)) { add("kren"); continue; }
    if (/^R3 Korea residents only$/i.test(s)) { add("r3kr"); continue; }
    if (/^Early Track/i.test(s)) { add("early"); continue; }
    if (/^outside Korea$/i.test(s)) continue;
    if ((m = s.match(/^in-Korea until (\S+)$/i))) { add("inkr", m[1]); continue; }
    // unknown fragment: never show raw internal text
  }
  if (rounds.length) L.forEach((l) => out[l].unshift(rounds.map(([n, a, b]) => `${typeof n === "number" ? RN[l](n) : P[n === "early" ? "early1" : "regular"][l]}: ${d(l, a)} – ${d(l, b)}`).join(" · ")));
  if (!out.uz.length) return null;
  if (unoff) L.forEach((l) => out[l].push(`(${P.unoff[l]})`));
  return Object.fromEntries(L.map((l) => [l, out[l].join(l === "ko" ? " · " : ". ").replace(/(\.|\s·) \(/, " (")]));
}
