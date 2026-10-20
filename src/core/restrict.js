// D-2/D-4 restricted sectors (construction, factory/production, logistics loading, other heavy manual work).
// Runs BEFORE tier/category labels: 일용직/알바/단기 describe the employment type and must never unlock a banned sector.
// Lists: AGEE comparison 2026-10-20 (/workspace/compare-tgbot). Engineering vocabulary, not a legal taxonomy.
// STRONG → block on its own. CONTEXT → block only with a 2nd context hit or a day-labour word, unless a
// food-service/office marker explains it ("카페 디저트 포장", "음료 제조"). Regexes are built once (µs per call).
const STRONG = [
  // construction / demolition
  "건설", "건축현장", "공사현장", "토목", "철거", "해체작업", "노가다", "막노동", "막노무", "형틀", "거푸집", "철근", "비계", "아시바", "동바리",
  "콘크리트", "타설", "미장공", "조적", "방수공", "방수시공", "배관공", "배관시공", "덕트시공", "내장공", "잡부", "인부", "데모도", "곰방", "시멘트", "석면",
  // factory / production
  "공장", "제조업", "생산직", "생산라인", "생산공정", "제조라인", "라인작업", "조립라인", "조립공", "사출", "프레스", "금형", "주물", "주조", "도금",
  "금속가공", "절삭", "밀링", "cnc", "용접", "제관", "판금", "산업용도장", "식품제조", "식품가공", "육가공", "수산물가공",
  // logistics loading
  "상하차", "상차(?!림)", "하차", "하역", "중량물", "화물운반", "짐운반", "자재운반", "택배분류", "택배터미널", "물류센터", "물류창고", "물류현장",
  "허브터미널", "컨테이너", "입출고작업", "지게차", "파렛트",
  // other heavy manual
  "이삿짐", "이사짐", "이사작업", "폐기물", "고철", "고물상", "재활용선별", "재활용품선별", "벌목", "벌채", "채석", "석재가공", "도축", "도계", "분뇨", "정화조",
  "조선소", "선박도장",
];
const CONTEXT = ["현장", "인력", "시공", "설비", "도장", "목공", "타일", "조경", "준공청소", "생산", "제조", "조립", "가공", "검수", "검품", "포장",
  "물류", "창고", "피킹", "패킹", "분류", "입고", "출고", "운반", "적재"];
const DAILY = ["일용", "일당", "단기", "알바", "아르바이트", "단순노무", "단순작업"];
const EXEMPT = ["카페", "커피", "음료", "디저트", "베이커리", "제과", "주방", "식당", "레스토랑", "매장", "편의점",
  "사무", "경리", "회계", "총무", "설계", "디자인", "번역", "통역", "마케팅", "상담", "콜센터", "개발", "강사", "튜터", "품질관리"];

const spaced = (s) => ` ${String(s || "").normalize("NFKC").toLowerCase().replace(/[\s·ㆍ.,/\\|_\-–—()[\]{}<>~!@#$%^&*+=:;'"`?]+/g, " ").trim()} `;
const squeezed = (s) => spaced(s).replace(/ /g, "");
const rx = (list) => new RegExp(list.join("|"));
const longOnly = (list) => list.filter((w) => [...w.replace(/\(.*\)/, "")].length >= 3);
const STRONG_A = rx(STRONG), STRONG_B = rx(longOnly(STRONG));
const DAILY_A = rx(DAILY), EXEMPT_A = rx(EXEMPT);

/** Returns the matched reason ("strong" | "context") or null. Looks at title + company (+ visa_line). */
export function restrictedForStudent(l) {
  const text = `${l?.title || ""} ${l?.company || ""} ${l?.visa_line || ""}`;
  const a = spaced(text), b = squeezed(text);
  if (STRONG_A.test(a) || STRONG_B.test(b)) return "strong";
  const hits = CONTEXT.filter((w) => a.includes(w)).length;
  if (!hits || EXEMPT_A.test(a)) return null;
  return hits >= 2 || DAILY_A.test(a) ? "context" : null;
}
export const isStudentVisa = (visa) => visa === "D-2" || visa === "D-4";
