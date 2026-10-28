// Rules that change over time live here, each with its official source and the date we last checked it.

/** D-2 / D-4 part-time work caps (weekday hours/week). Source: Study in Korea (NIIED/MOE) “Part-time work” table,
 *  mirrors HiKorea/Ministry of Justice guideline effective 2023-07. Weekends/holidays/vacations: unlimited when the
 *  Korean requirement is met (D-2 degree programs only). Manufacturing, construction, platform delivery and teaching
 *  foreign languages to minors are not allowed. Permission from immigration is required BEFORE starting. */
export const HOUR_CAPS = {
  last_checked: "2026-10-19",
  source: "https://www.studyinkorea.go.kr/en/life/residenceAndStayInfo.do?tab=part-time-job",
  hikorea: "https://www.hikorea.go.kr",
  // key: [topik level needed, cap if met, cap if not met, weekend unlimited if met, cap at certified univ (met)]
  rules: {
    "D-4":       { topik: 2, met: 20, not: 10, weekend: false, certified: 25 },
    "D-2:assoc": { topik: 3, met: 25, not: 10, weekend: true, certified: 30 },
    "D-2:1-2":   { topik: 3, met: 25, not: 10, weekend: true, certified: 30 },
    "D-2:3-4":   { topik: 4, met: 25, not: 10, weekend: true, certified: 30 },
    "D-2:grad":  { topik: 4, met: 30, not: 15, weekend: true, certified: 35 },
  },
  banned_cats: ["factory", "construction"],
  banned_kw: ["배달대행", "라이더", "rider", "영어학원", "어학원 강사", "english kids", "영어유치원", "키즈카페", "개인과외"],
};

export function hourCap(user) {
  if (user.visa !== "D-2" && user.visa !== "D-4") return null;
  const key = user.visa === "D-4" ? "D-4" : user.study_year >= 5 ? "D-2:grad" : user.study_year >= 3 ? "D-2:3-4" : "D-2:1-2";
  const r = HOUR_CAPS.rules[key];
  const met = (+user.korean || 0) >= r.topik;
  return { key, weekday: met ? r.met : r.not, weekendUnlimited: met && r.weekend, needTopik: r.topik, met };
}

/** Which job categories each visa may take (best-effort guidance, not legal advice; shown as a note). */
export const VISA_RULES = {
  last_checked: "2026-10-19",
  source: "https://www.hikorea.go.kr (체류자격별 활동범위), EPS: https://www.eps.go.kr",
  "D-2":  { emp: ["part", "intern", "volunteer"], note: "visa_d2" },
  "D-4":  { emp: ["part", "volunteer"], note: "visa_d4" },
  "D-10": { emp: ["intern", "full", "part", "volunteer"], note: "visa_d10" },
  // E-7: professional jobs with the sponsoring employer only → full-time professional categories.
  "E-7":  { emp: ["full", "intern"], allowCats: ["office", "translation", "teaching", "hotel", "kitchen", "care", "other"], note: "visa_e7" },
  // E-9: EPS sectors (manufacturing, construction, agriculture/livestock, fishing, some services). Workplace changes go
  // through the Job Center, so only foreigner-targeted posts in those sectors are shown.
  "E-9":  { allowCats: ["factory", "construction", "farming", "logistics", "cleaning", "kitchen", "hotel"], needForeigner: true, note: "visa_e9" },
  "H-2":  { note: "visa_h2" },
  "F-2":  {}, "F-5": {}, "F-6": {},
  "F-4":  { note: "visa_f4" },
  "Other": { note: "visa_other" },
};
export const VISAS = ["D-2", "D-4", "D-10", "E-7", "E-9", "H-2", "F-2", "F-4", "F-5", "F-6", "Other"];
export const F_VISAS = ["F-2", "F-4", "F-5", "F-6"];

/** F-03: one distance vocabulary for the bot, the API and the Mini App. Stored values are normalised on read
 *  (Store.user → normRadius), so legacy rows such as 15 behave like 30 until the daily prune rewrites them. */
export const RADIUS_CHOICES = [10, 30, 50];
export const normRadius = (r) => (RADIUS_CHOICES.includes(+r) ? +r : 30);

export const LIMITS = {
  updates_per_min: 40,           // per user, then silently dropped (abuse protection)
  searches_per_min: 12,
  qa_per_day: 15,          // free-text questions answered by Workers AI per user per day
  ai_free_per_day: 20, ai_premium_per_day: 60,
  voice_per_day: 5,
  img_free_per_day: 2, img_premium_per_day: 20,
  ai_global_per_day: 2000,       // protects the Workers AI free allocation (10k neurons/day)
  img_global_per_day: 300,
  reports_hide_at: 3,
  text_max: 1500,
};

/** Telegram Stars catalogue. Payments stay OFF until Ali sets PAYMENTS_ENABLED=true. */
export const PRODUCTS = {
  premium_30: { stars: 250, days: 30, kind: "premium" },
  ai_pack_50: { stars: 100, credits: 50, kind: "pack" },
  consult_60: { stars: 750, kind: "consult" },
};

/** Legal minimum wage 2026 (MOEL Notice 2025-47, 2025-08-05; minimumwage.go.kr). Listings below it are flagged and hidden
 *  (Employment Security Act: job-info services must not carry sub-minimum-wage postings). */
export const MIN_WAGE = { year: 2026, hourly: 10320, daily: 82560, monthly: 2156880, last_checked: "2026-10-19",
  source: "https://www.minimumwage.go.kr (고용노동부 고시 제2025-47호)" };
