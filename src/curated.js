// Curated reference data (official links). Each block carries last_checked; the cron refreshes what it can scrape,
// the rest is reviewed by hand. Never invent dates: unknown windows are shown as "usual window" + link.
export const LAST_CHECKED = "2026-10-19";

/** TOPIK 2026 (domestic registration windows, KST). Source: NIIED notice / 2026 TOPIK plan (MOE, 2025-10-10). */
export const TOPIK = {
  url: "https://www.topik.go.kr", source: "MOE/NIIED 2026 TOPIK plan", last_checked: LAST_CHECKED,
  fee: { topik1: 40000, topik2: 55000, speaking: 75000 },
  sessions: [
    { id: "pbt104", type: "PBT", n: 104, reg: ["2025-12-09", "2025-12-15"], test: "2026-01-11", result: "2026-02-12" },
    { id: "ibt11", type: "IBT", n: 11, reg: ["2025-12-16", "2025-12-22"], test: "2026-02-28", result: "2026-03-20" },
    { id: "ibt12", type: "IBT", n: 12, reg: ["2026-01-13", "2026-01-19"], test: "2026-03-21", result: "2026-04-10" },
    { id: "pbt105", type: "PBT", n: 105, reg: ["2026-01-27", "2026-02-02"], test: "2026-04-12", result: "2026-05-29" },
    { id: "pbt106", type: "PBT", n: 106, reg: ["2026-03-10", "2026-03-16"], test: "2026-05-17", result: "2026-06-25" },
    { id: "ibt13", type: "IBT", n: 13, reg: ["2026-04-07", "2026-04-13"], test: "2026-06-13", result: "2026-07-03" },
    { id: "pbt107", type: "PBT", n: 107, reg: ["2026-05-12", "2026-05-18"], test: "2026-07-05", result: "2026-08-13" },
    { id: "ibt14", type: "IBT", n: 14, reg: ["2026-07-07", "2026-07-13"], test: "2026-09-12", result: "2026-10-02" },
    { id: "pbt108", type: "PBT", n: 108, reg: ["2026-08-04", "2026-08-10"], test: "2026-10-18", result: "2026-12-10" },
    { id: "ibt15", type: "IBT", n: 15, reg: ["2026-08-18", "2026-08-24"], test: "2026-10-24", result: "2026-11-13" },
    { id: "pbt109", type: "PBT", n: 109, reg: ["2026-09-01", "2026-09-07"], test: "2026-11-15", result: "2026-12-22" },
    { id: "ibt16", type: "IBT", n: 16, reg: ["2026-09-15", "2026-09-21"], test: "2026-11-28", result: "2026-12-18" },
    { id: "pbt110", type: "PBT", n: 110, reg: ["2026-12-08", "2026-12-14"], test: "2027-01-10", result: null, expected: true },
  ],
  // Cities that usually host domestic test venues (exact venue is chosen/assigned at registration).
  regions: ["11110", "26230", "27110", "28185", "29170", "30170", "31140", "41117", "43113", "44131", "45111", "48121", "50110", "42110", "47113"],
};

export const KIIP = {
  url: "https://www.socinet.go.kr", last_checked: LAST_CHECKED,
  // No public machine-readable schedule: steps + monthly reminder to check Socinet.
  levels: ["0", "1", "2", "3", "4", "5"],
};
export const EPS = { url: "https://www.eps.go.kr", topik_url: "https://epstopik.hrdkorea.or.kr", last_checked: LAST_CHECKED,
  countries: ["uzbekistan", "kyrgyzstan", "tajikistan", "vietnam", "nepal", "indonesia", "mongolia"] };

/** Universities (district code = campus district). Used for scholarships, social events and uni_ deep links. */
export const UNIS = [
  { slug: "snu", ko: "서울대학교", en: "Seoul National University", code: "11620", url: "https://en.snu.ac.kr" },
  { slug: "yonsei", ko: "연세대학교", en: "Yonsei University", code: "11410", url: "https://www.yonsei.ac.kr" },
  { slug: "korea", ko: "고려대학교", en: "Korea University", code: "11290", url: "https://www.korea.ac.kr" },
  { slug: "hanyang", ko: "한양대학교", en: "Hanyang University", code: "11200", url: "https://www.hanyang.ac.kr" },
  { slug: "skku", ko: "성균관대학교", en: "Sungkyunkwan University", code: "11110", url: "https://www.skku.edu" },
  { slug: "kaist", ko: "KAIST", en: "KAIST", code: "30200", url: "https://www.kaist.ac.kr" },
  { slug: "cnu", ko: "충남대학교", en: "Chungnam National University", code: "30200", url: "https://plus.cnu.ac.kr" },
  { slug: "pnu", ko: "부산대학교", en: "Pusan National University", code: "26410", url: "https://www.pusan.ac.kr" },
  { slug: "kyungsung", ko: "경성대학교", en: "Kyungsung University", code: "26290", url: "https://ks.ac.kr" },
  { slug: "pknu", ko: "부경대학교", en: "Pukyong National University", code: "26290", url: "https://www.pknu.ac.kr" },
  { slug: "donga", ko: "동아대학교", en: "Dong-A University", code: "26380", url: "https://www.donga.ac.kr" },
  { slug: "inha", ko: "인하대학교", en: "Inha University", code: "28177", url: "https://www.inha.ac.kr" },
  { slug: "knu", ko: "경북대학교", en: "Kyungpook National University", code: "27230", url: "https://www.knu.ac.kr" },
  { slug: "keimyung", ko: "계명대학교", en: "Keimyung University", code: "27290", url: "https://www.kmu.ac.kr" },
  { slug: "jnu", ko: "전남대학교", en: "Chonnam National University", code: "29170", url: "https://www.jnu.ac.kr" },
  { slug: "jejunu", ko: "제주대학교", en: "Jeju National University", code: "50110", url: "https://www.jejunu.ac.kr" },
];

/** Scholarships & grants. level: language|bachelor|master|phd|exchange|postdoc. nat: "all" or list. code null = nationwide. */
export const SCHOLARSHIPS = [
  { id: "gks_grad", org: "NIIED", url: "https://www.studyinkorea.go.kr/en/plan/scholarship.do?tab=gks-tab1", level: ["master", "phd"], nat: "gks", where: "abroad_or_korea",
    window: "feb-mar", benefit: "full", t: "gks_grad" },
  { id: "gks_ug", org: "NIIED", url: "https://www.studyinkorea.go.kr/en/plan/scholarship.do?tab=gks-tab2", level: ["bachelor"], nat: "gks", where: "abroad",
    window: "sep-oct", benefit: "full", t: "gks_ug" },
  { id: "gks_self", org: "NIIED", url: "https://www.studyinkorea.go.kr/en/plan/scholarship.do?tab=gks-tab4", level: ["bachelor"], nat: "all", visa: ["D-2"], topik: 4, gpa: 80,
    window: "spring", benefit: "monthly", t: "gks_self" },
  { id: "kf_lang", org: "Korea Foundation", url: "https://www.kf.or.kr", level: ["language"], nat: "all", window: "spring", benefit: "fellowship", t: "kf_lang" },
  { id: "posco_asia", org: "POSCO TJ Park Foundation", url: "https://www.postf.org", level: ["master", "phd"], nat: "asia", window: "spring", benefit: "fellowship", t: "posco_asia" },
  { id: "nrf_krf", org: "NRF", url: "https://www.nrf.re.kr", level: ["postdoc"], nat: "all", window: "varies", benefit: "research", t: "nrf_krf" },
  { id: "brainpool", org: "NRF", url: "https://www.nrf.re.kr", level: ["postdoc"], nat: "all", window: "varies", benefit: "research", t: "brainpool" },
  { id: "kosaf_check", org: "KOSAF", url: "https://www.kosaf.go.kr", level: ["bachelor", "master"], nat: "all", window: "varies", benefit: "check", t: "kosaf" },
  ...UNIS.map((u) => ({ id: `uni_${u.slug}`, org: u.en, url: u.url, level: ["language", "bachelor", "master", "phd", "exchange"], nat: "all", code: u.code,
    window: "semester", benefit: "tuition", t: "uni_generic", uni: u.slug })),
];
export const GKS_COUNTRIES = ["uzbekistan", "kazakhstan", "kyrgyzstan", "tajikistan", "russia", "vietnam", "nepal", "indonesia", "mongolia", "china"];

/** Social / community resources. prov-level when the exact address isn't verified. */
export const SOCIAL = [
  { id: "sgc", t: "sgc", url: "https://global.seoul.go.kr", code: "11110", type: "center" },
  { id: "bfic", t: "bfic", url: "https://www.bfic.kr", prov: "busan", type: "center" },
  { id: "gic", t: "gic", url: "https://gic.or.kr", prov: "gwangju", type: "center" },
  { id: "kiip_social", t: "kiip_social", url: "https://www.socinet.go.kr", type: "nationwide" },
  { id: "visitkorea", t: "visitkorea", url: "https://english.visitkorea.or.kr", type: "festival" },
  { id: "koreanet", t: "koreanet", url: "https://www.korea.net/NewsFocus/Culture", type: "festival" },
  { id: "meetup_lx", t: "meetup_lx", url: "https://www.meetup.com/find/?keywords=language%20exchange&location=kr--Seoul", prov: "seoul", type: "exchange" },
  ...UNIS.map((u) => ({ id: `isc_${u.slug}`, t: "uni_isc", url: u.url, code: u.code, type: "uni", uni: u.slug })),
];
export const VOLUNTEER = [
  { id: "1365", t: "v1365", url: "https://www.1365.go.kr", type: "nationwide" },
  { id: "vms", t: "vms", url: "https://www.vms.or.kr", type: "nationwide" },
  { id: "sgc_v", t: "sgc_v", url: "https://global.seoul.go.kr", code: "11110" },
  { id: "bfic_v", t: "bfic_v", url: "https://www.bfic.kr", prov: "busan" },
  { id: "gic_v", t: "gic_v", url: "https://gic.or.kr", prov: "gwangju" },
];
