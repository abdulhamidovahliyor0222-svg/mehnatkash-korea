// Linkareer (linkareer.com) — internships (인턴), extracurricular activities (대외활동, incl. 봉사단) and contests (공모전).
// robots.txt: "User-agent: * Allow: /" (only /stem/learn/* is disallowed). The site is Next.js; list and detail pages are
// server-rendered and carry the data in __NEXT_DATA__ (Apollo cache). We read public list pages plus a few detail pages
// per tick (only for posts we have not seen yet), keep title/org/region/deadline/pay + link back. No login, no CV posting.
//
// Foreigner filter (Linkareer is a Korean student site): a post is kept only when it explicitly welcomes foreigners /
// international students, or asks for a foreign language / interpretation. Posts limited to Korean citizens
// (대한민국 국민, 내국인, 주민등록) are dropped. Others are stored with flag "not_foreigner" so the detail page is not
// fetched again; flagged rows are never shown.
import { textOf, isVolunteer } from "../classify.js";
import { getText, makeListing } from "./common.js";

const BASE = "https://linkareer.com";
export const LINKAREER_LISTS = {
  intern: (p) => `${BASE}/list/intern${p > 1 ? `?page=${p}` : ""}`,
  activity: (p) => `${BASE}/list/activity${p > 1 ? `?page=${p}` : ""}`,
  contest: (p) => `${BASE}/list/contest${p > 1 ? `?page=${p}` : ""}`,
};
export const LINKAREER_TASKS = [["intern", 1], ["activity", 1], ["contest", 1], ["intern", 2], ["activity", 2], ["contest", 2], ["intern", 3], ["activity", 3], ["intern", 4], ["activity", 4], ["contest", 3], ["intern", 5]];
export const DETAILS_PER_TICK = 8;

/** __NEXT_DATA__ → Apollo cache object ({} if absent). */
export function apolloState(html) {
  const s = html.indexOf('<script id="__NEXT_DATA__"');
  if (s < 0) return {};
  const a = html.indexOf(">", s) + 1, e = html.indexOf("</script>", a);
  try { const d = JSON.parse(html.slice(a, e)); return d?.props?.pageProps?.__APOLLO_STATE__ || {}; } catch { return {}; }
}
const deref = (ap, x) => (x && x.__ref ? ap[x.__ref] : x);
const kstDate = (ms) => (ms ? new Date(+ms + 9 * 3600e3).toISOString().slice(0, 10) : null);

/** List page → [{ id, title, org, close, type, regions, address, cats }] (cheap, no detail). */
export function parseLinkareerList(html) {
  const ap = apolloState(html);
  const out = [];
  for (const [k, a] of Object.entries(ap)) {
    if (!k.startsWith("Activity:") || !a?.id || !a.title) continue;
    const type = +(a.activityTypeID || a.type) || null;
    if (![1, 3, 5].includes(type)) continue;   // 1 대외활동, 3 공모전, 5 채용(인턴); skip 교육/ads of other types
    const addr = (a.addresses || []).map((x) => deref(ap, x)).find(Boolean);
    out.push({ id: String(a.id), title: a.title, org: a.organizationName || null, close: a.recruitCloseAt || null, type,
      regions: (a.regions || []).map((r) => r?.name).filter(Boolean), address: addr?.address || null,
      cats: (a.categories || []).map((c) => deref(ap, c)?.name).filter(Boolean), jobTypes: a.jobTypes || [] });
  }
  return out;
}

const NOT_US = "(?!\\s?(?:고객|관광객|여행객|손님|환자|바이어|이용자|소비자|관객|방문객|투자|인플루언서))";
const FRIENDLY_RE = new RegExp(`(?:한국|국내)\\s?거주\\s?외국인|외국인${NOT_US}|유학생|외국\\s?국적|다문화|문화다양성|이주민|이주배경|재외동포|고려인|international\\s+students?|foreign(?:er|ers|\\s+students?|\\s+nationals?|\\s+residents?)|non-koreans?|expats?|all\\s+nationalities`, "i");
const LANG_RE = /(?<!수어\s?)통역|번역|(?:영어|러시아어|우즈벡어|카자흐어|몽골어|중앙아시아|다국어|외국어)\s?(?:가능|능통|능력|소통|회화|우수|필수|우대|구사|콘텐츠|통·?번역)|english[- ]speaking|fluent in english|in english|russian|uzbek|kazakh|interpret(?:er|ation)|translat(?:or|ion)/i;
const CITIZEN_RE = /대한민국\s?(?:국민|국적)|한국\s?국적|내국인|국적자\s?만|주민등록|국내\s?거주\s?(?:대한민국|한국인)|korean\s+(?:citizens?|nationals?)\s+only/i;
const EDU = { NO_LIMIT: 0, HIGH_SCHOOL_GRADUATE: 1, COLLEGE_GRADUATE_2_3_YEARS: 2, COLLEGE_GRADUATE_4_YEARS: 3, MASTER: 4, DOCTOR: 4 };

const STRONG_RE = /(?:한국|국내)\s?거주\s?외국인|외국인\s?(?:유학생|학생|근로자|주민|지원\s?가능|가능|환영|참여|대상|누구나|포함)|유학생|international\s+students?|foreign(?:ers?|\s+students?)\s+(?:are\s+)?(?:welcome|eligible|can apply)|all\s+nationalities/i;
/** A short quote around the strongest "foreigners welcome" / language phrase (shown on the card). */
export function friendlyLine(text) {
  const t = String(text || "").replace(/\s+/g, " ");
  const m = t.match(STRONG_RE) || t.match(FRIENDLY_RE) || t.match(/[한영러중]-[한영러중]\s?(?:순차\s?)?통역|통역\s?(?:가능|봉사|지원)/) || t.match(LANG_RE);
  if (!m) return null;
  let a = Math.max(0, m.index - 40), b = Math.min(t.length, m.index + m[0].length + 50);
  const left = t.slice(a, m.index), cut = Math.max(left.lastIndexOf(". "), left.lastIndexOf("] "), left.lastIndexOf(" -"), left.lastIndexOf("] "));
  if (cut >= 0) a += cut + 2; else if (a > 0) a = t.indexOf(" ", a) + 1 || a;
  const right = t.slice(m.index + m[0].length, b), stop = right.search(/[.!?]\s|\s[-•※■▶◆●○[]\s?|\s\d\)\s/);
  if (stop >= 0) b = m.index + m[0].length + stop + 1; else if (b < t.length) b = t.lastIndexOf(" ", b) > m.index ? t.lastIndexOf(" ", b) : b;
  return `${a > 0 ? "…" : ""}${t.slice(a, b).trim().replace(/^[-•※■▶◆●○\s]+/, "")}${b < t.length ? "…" : ""}`.slice(0, 120);
}

/** Foreigner verdict for one post: { keep, friendly, reason }. */
export function foreignerVerdict(text) {
  const t = String(text || "");
  // A citizenship requirement wins unless the same post *also* invites foreigners explicitly (e.g. "외국인 유학생 포함").
  const friendly = FRIENDLY_RE.test(t) && !/외국인\s?(?:불가|제외|사절|지원\s?불가)/.test(t);
  if (CITIZEN_RE.test(t) && !friendly) return { keep: false, friendly: false, reason: "citizens_only" };
  if (friendly) return { keep: true, friendly: true, reason: "foreigner" };
  if (LANG_RE.test(t)) return { keep: true, friendly: false, reason: "language" };
  return { keep: false, friendly: false, reason: "no_signal" };
}

/** Linkareer salary is in 만원 units (minSalary/maxSalary + salaryType). */
function payText(a) {
  if (!a.minSalary && !a.maxSalary) return null;
  const u = { YEARLY: "연봉", MONTHLY: "월급", HOURLY: "시급", DAILY: "일급" }[a.salaryType] || "";
  const f = (n) => (a.salaryType === "HOURLY" ? `${(+n).toLocaleString("en")}원` : `${n}만원`);
  return `${u} ${f(a.minSalary || a.maxSalary)}${a.maxSalary && a.maxSalary !== a.minSalary ? ` ~ ${f(a.maxSalary)}` : ""}`.trim();
}

/** Detail page → listing row (always returned; flag "not_foreigner" when it fails the filter). */
export function parseLinkareerDetail(html, id, { now = Date.now() } = {}) {
  const ap = apolloState(html);
  const a = ap[`Activity:${id}`];
  if (!a || !a.title) return null;
  const body = textOf(deref(ap, a.detailText)?.text || "").slice(0, 6000);
  const cats = (a.categories || []).map((c) => deref(ap, c)?.name).filter(Boolean);
  const targets = (a.targets || []).map((x) => deref(ap, x)?.name).filter(Boolean);
  const addr = (a.addresses || []).map((x) => deref(ap, x)).find(Boolean);
  const regions = (a.regions || []).map((r) => r?.name).filter((n) => n && !/제한\s?없/.test(n));
  const type = +(a.activityTypeID || a.type);
  const blob = `${a.title} ${cats.join(" ")} ${targets.join(" ")} ${body}`;
  let kind = type === 5 || (a.jobTypes || []).includes("INTERN") ? "intern" : "social";
  if (kind === "social" && (cats.some((c) => /봉사/.test(c)) || isVolunteer(a.title) || /자원\s?활동가|봉사단|서포터즈\s?봉사/.test(a.title))) kind = "volunteer";
  const sub = type === 3 ? "contest" : kind === "social" ? "activity" : null;
  const v = foreignerVerdict(blob);
  // Deadline: Linkareer stores 상시/ASAP posts with a far-future close date (≈ +1 year) → treat as no deadline.
  let deadline = kstDate(a.recruitCloseAt);
  if (a.recruitType === "ASAP" || (a.recruitCloseAt && +a.recruitCloseAt - now > 200 * 86400e3)) deadline = null;
  const online = /온라인|online|비대면/i.test(`${a.onoffline || ""} ${a.title}`) && !addr;
  const place = addr?.address || (regions.length === 1 ? regions[0] : "");
  const row = makeListing({ source: "linkareer", extId: id, title: a.title, company: a.organizationName, place: online ? "" : place, pay: payText(a) || "",
    category: cats.join(" "), tags: `${targets.join(" ")} ${a.recruitType || ""}`, body, url: `${BASE}/activity/${id}`, lang: "ko", kind,
    foreigner: v.friendly ? 1 : 0, deadline, apply: "online_linkareer", edu: EDU[a.education] ?? null, emp: kind === "intern" ? "intern" : kind === "volunteer" ? "volunteer" : null });
  // makeListing may re-classify a social post as intern/volunteer from its title; keep Linkareer's own type for interns.
  if (kind === "intern") row.kind = "intern";
  if (row.kind === "social" || kind === "social") { row.kind = kind; row.cat = sub; }
  if (row.kind === "volunteer") row.cat = "volunteer";
  row.posted = kstDate(a.recruitStartAt || a.createdAt);
  row.visa_line = v.keep ? friendlyLine(body) || friendlyLine(a.title) : null;
  if (!v.keep) row.flag = row.flag || (v.reason === "citizens_only" ? "no_foreigners" : "not_foreigner");
  if (online) row.place = "Online";
  return row;
}

/**
 * One task: list page → touch known ids, fetch details for up to DETAILS_PER_TICK unknown ids.
 * `known(ids)` returns a Set of ids (without "linkareer:" prefix) already stored.
 */
export async function fetchLinkareer(list, page, { fetchImpl, known = async () => new Set(), touch = async () => {}, now, sleepMs = 400 } = {}) {
  const items = parseLinkareerList(await getText(LINKAREER_LISTS[list](page), { fetchImpl, maxBytes: 2_000_000 }));
  const have = await known(items.map((i) => i.id));
  await touch(items.filter((i) => have.has(i.id)).map((i) => `linkareer:${i.id}`));
  const at = now ?? Date.now();   // `now` is injectable so a frozen fixture can be evaluated at its capture date
  const todo = items.filter((i) => !have.has(i.id) && !(i.close && +i.close < at)).slice(0, DETAILS_PER_TICK);
  const rows = [];
  for (const it of todo) {
    try {
      const html = await getText(`${BASE}/activity/${it.id}`, { fetchImpl, maxBytes: 2_000_000 });
      const r = parseLinkareerDetail(html, it.id, { now: at });
      if (r) rows.push(r);
    } catch (e) { console.warn(JSON.stringify({ event: "linkareer_detail_failed", id: it.id, error: String(e?.message || e).slice(0, 80) })); }
    if (sleepMs) await new Promise((r) => setTimeout(r, sleepMs));
  }
  return { rows, listed: items.length, known: have.size, fetched: todo.length };
}
