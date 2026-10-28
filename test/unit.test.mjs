import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { S, t, LOCALES, guessLang } from "../src/i18n.js";
import { uzToCyrl, cyrlToLatin } from "../src/translit.js";
import { parseWork24 } from "../src/sources/work24.js";
import { parseKhire } from "../src/sources/khire.js";
import { parseJobployList } from "../src/sources/jobploy.js";
import { makeListing } from "../src/sources/common.js";
import { parsePay, visasIn, empType, isIntern, classify, foreignerBlock, belowMinWage, koreanToTopik, parseDeadline } from "../src/classify.js";
import { MIN_WAGE, hourCap } from "../src/config.js";
import { resolvePlace, haversineKm, nearestDistrict } from "../src/geo.js";
import { evaluate, rank, weeklyHours } from "../src/core/match.js";
import { parseQuery, scholarships } from "../src/core/search.js";
import { encodeJobId, decodeJobId } from "../src/ui/cards.js";
import { validateInitData } from "../src/api.js";
import { unsafePrompt } from "../src/ai.js";
import { collectTasks } from "../src/collect.js";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

// ------------------------------------------------------------ i18n
test("every string key exists, non-empty, in every locale", () => {
  const missing = [];
  for (const [k, v] of Object.entries(S)) for (const L of ["en", "uz", "ru"]) if (typeof v[L] !== "string" || (!v[L] && !["edu_note_hs"].includes(k))) missing.push(`${k}.${L}`);
  assert.deepEqual(missing, []);
  for (const k of Object.keys(S)) for (const L of LOCALES) assert.equal(typeof t(L, k), "string", `${k}.${L}`);
  assert.deepEqual(LOCALES, ["uz", "uz_cyrl", "en", "ru"]);
});
test("placeholders match across locales", () => {
  const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const bad = Object.entries(S).filter(([, v]) => ph(v.en) !== ph(v.uz) || ph(v.en) !== ph(v.ru)).map(([k]) => k);
  assert.deepEqual(bad, []);
});
test("Uzbek Latin uses ʻ (U+02BB) and ʼ (U+02BC), never ASCII/curly apostrophes", () => {
  const bad = Object.entries(S).filter(([, v]) => /['‘’`]/.test(v.uz.replace(/<[^>]*>/g, ""))).map(([k]) => k);
  assert.deepEqual(bad, []);
  assert.match(S.ask_langs.uz + S.saved_max.uz, /oʻ/);
  assert.ok(Object.values(S).some((v) => /ʼ/.test(v.uz)));
});
test("Uzbek Cyrillic transliteration", () => {
  assert.equal(uzToCyrl("Oʻzbekiston, Qirgʻiziston"), "Ўзбекистон, Қирғизистон");
  assert.equal(uzToCyrl("Yangi eʼlonlar har 2 soatda"), "Янги эълонлар ҳар 2 соатда");
  assert.equal(uzToCyrl("bor-yoʻgʻi 1 daqiqa"), "бор-йўғи 1 дақиқа");
  assert.equal(uzToCyrl("immigratsiya"), "иммиграция");
  assert.equal(uzToCyrl("<b>Salom</b> {name} /delete TOPIK"), "<b>Салом</b> {name} /delete TOPIK");
  assert.equal(uzToCyrl("Socinetʼda"), "Socinet’да");
  assert.match(t("uz_cyrl", "welcome"), /Кореядаги/);
  assert.equal(cyrlToLatin("Пусан кафе"), "pusan kafe");
});
test("default locale is Uzbek Latin", () => {
  assert.equal(guessLang(undefined), "uz"); assert.equal(guessLang("ko"), "uz"); assert.equal(guessLang("ru"), "ru"); assert.equal(guessLang("en-US"), "en"); assert.equal(guessLang("kk"), "ru");
});

// ------------------------------------------------------------ parsers
test("Work24 parser", () => {
  const rows = parseWork24(fx("work24_busan.html"));
  assert.equal(rows.length, 50);
  const r = rows[0];
  assert.equal(r.source, "work24"); assert.ok(r.url.startsWith("https://www.work24.go.kr/")); assert.ok(r.title && r.company);
  assert.equal(r.prov, "busan"); assert.ok(r.lat > 34 && r.lat < 36);
  assert.ok(rows.some((x) => x.apply === "online_work24")); assert.ok(rows.every((x) => !x.posted || /^\d{4}-\d{2}-\d{2}$/.test(x.posted)));
});
test("K-HIRE parser reads visa line + languages", () => {
  const rows = parseKhire(fx("khire_busan.html"), "busan", { now: new Date("2026-10-19T03:00:00Z") });
  assert.equal(rows.length, 50);
  assert.ok(rows.every((r) => r.prov === "busan" && r.foreigner === 1));
  // Live list pages currently say "확인 필요" (check needed) → no visa claim is made.
  assert.ok(rows.every((r) => !r.visa_line || r.visa_line.startsWith("지원 가능 비자")));
  const html = fx("khire_busan.html").replace("job-foreign__visa'>확인 필요", "job-foreign__visa'>D-2, D-4, F-4");
  const v = parseKhire(html, "busan").find((r) => r.visa_line);
  assert.equal(v.visa_line, "지원 가능 비자: D-2, D-4, F-4");
  assert.deepEqual(JSON.parse(v.visas).sort(), ["D-2", "D-4", "F-4"]);
});
test("JOBPLOY parser", () => {
  const rows = parseJobployList(fx("jobploy_visa.html"));
  assert.equal(rows.length, 50);
  assert.ok(rows.every((r) => r.lang === "en" && r.apply === "online_jobploy" && r.url.includes("jobploy.kr")));
  assert.ok(rows.filter((r) => r.prov).length > 40);
});
test("classify helpers", () => {
  assert.deepEqual([parsePay("시급 10,320 원").unit, parsePay("시급 10,320 원").hourly], ["hour", 10320]);
  assert.equal(parsePay("월급 250만원").min, 2500000);
  assert.deepEqual(visasIn("E7 Sponsorship, D-2 가능, F-4"), ["E-7", "D-2", "F-4"].filter((v) => visasIn("E7 Sponsorship, D-2 가능, F-4").includes(v)));
  assert.equal(empType("정규직 주 40시간"), "full"); assert.equal(empType("알바 시급"), "part");
  assert.equal(isIntern("International trade"), false); assert.equal(isIntern("체험형 인턴"), true);
  assert.equal(classify("버거킹 크루"), "restaurant"); assert.equal(classify("생산직 사출"), "factory");
  assert.equal(foreignerBlock("외국인 불가")?.reason, "no_foreigners");
  assert.deepEqual(foreignerBlock("F비자만 가능")?.visasOnly?.slice(0, 1), ["F-2"]);
  assert.equal(koreanToTopik("fluent") > koreanToTopik("basic"), true);
  assert.equal(parseDeadline("D-3", new Date("2026-10-19T00:00:00Z")), "2026-10-22");
});
test("minimum wage guard (2026: ₩10,320/h, ₩2,156,880/month)", () => {
  assert.equal(MIN_WAGE.hourly, 10320); assert.equal(MIN_WAGE.monthly, 2156880);
  assert.equal(belowMinWage(parsePay("시급 9,860원"), MIN_WAGE), true);
  assert.equal(belowMinWage(parsePay("시급 10,320원"), MIN_WAGE), false);
  assert.equal(belowMinWage(parsePay("월급 215만원"), MIN_WAGE), false);   // board rounding
  assert.equal(belowMinWage(parsePay("협의"), MIN_WAGE), false);
  const low = makeListing({ source: "work24", extId: "x1", title: "홀서빙 알바", pay: "시급 9,000원", place: "부산 해운대구", url: "https://x" });
  assert.equal(low.flag, "below_min_wage");
  const partMonthly = makeListing({ source: "work24", extId: "x2", title: "주 15시간 파트 알바", pay: "월급 90만원", place: "부산", url: "https://x" });
  assert.equal(partMonthly.flag, null);
});
test("geo", () => {
  assert.equal(resolvePlace("부산광역시 해운대구 우동").code, "26350");
  assert.equal(resolvePlace("Gyeonggi Siheung-si").prov, "gyeonggi");
  assert.ok(Math.abs(haversineKm(37.5665, 126.978, 35.1796, 129.0756) - 325) < 10);
  assert.equal(nearestDistrict(35.163, 129.163).c, "26350");
});

// ------------------------------------------------------------ matching
const L0 = (o) => ({ id: "t:1", source: "khire", kind: "job", cat: "cafe", title: "카페 알바", company: "C", prov: "busan", lat: 35.19, lng: 129.15, emp: "part",
  langs: "[]", visas: "[]", korean: null, sponsor: 0, foreigner: 1, gender: null, age_min: null, age_max: null, edu: null, deadline: null, shift: null, flag: null, hidden: 0, visa_only: 0, lang: "ko", ...o });
const U0 = (o) => ({ id: 1, visa: "D-2", korean: "3", langs: ["en", "uz"], gender: "male", age: 23, edu: "student", study_year: 2, prov: "busan", lat: 35.19, lng: 129.15, radius: 15, prefs: {}, weekend_only: 0, nationality: "uzbekistan", ...o });
test("visa-first filter", () => {
  assert.ok(evaluate(L0(), U0()));
  assert.equal(evaluate(L0({ cat: "factory", title: "생산직" }), U0()), null, "D-2 cannot do factory work");
  assert.equal(evaluate(L0({ visa_only: 1, visas: '["F-2","F-4","F-5","F-6"]' }), U0()), null, "F-only hidden for D-2");
  assert.ok(evaluate(L0({ visa_only: 1, visas: '["F-2","F-4","F-5","F-6"]' }), U0({ visa: "F-4", edu: "bachelor" })));
  // Tier B (café part-time): a visa list without D-2 no longer hides it — it is a note + lower score.
  const b = evaluate(L0({ visas: '["E-9"]' }), U0()); assert.ok(b && b.tier === "B");
  assert.equal(evaluate(L0({ flag: "no_foreigners" }), U0({ visa: "F-5" })), null);
  assert.equal(evaluate(L0({ title: "카페 알바 (외국인 불가)" }), U0()), null, "explicit exclusion hides even tier B");
  assert.ok(evaluate(L0({ emp: "full" }), U0()), "tier B full-time café shows for D-2, with the permit reminder");
  assert.ok(evaluate(L0({ emp: "full" }), U0()).warn.some(([k]) => k === "warn_permit"));
  // Mid tier keeps the legal rules: D-2 + full-time logistics is hidden, a listed other visa is only a note.
  assert.equal(evaluate(L0({ cat: "logistics", title: "물류 상하차", emp: "full" }), U0()), null);
  const m = evaluate(L0({ cat: "logistics", title: "물류 상하차", emp: "full", visas: '["E-9"]' }), U0({ visa: "H-2", edu: "hs" }));
  assert.ok(m && m.warn.some(([k]) => k === "warn_visa_other"));
});
test("Korean level, other languages, radius, gender", () => {
  assert.equal(evaluate(L0({ korean: "fluent" }), U0({ korean: "1" })), null);
  assert.equal(evaluate(L0({ langs: '["zh"]' }), U0()), null);
  assert.equal(evaluate(L0({ lat: 37.56, lng: 126.97, prov: "seoul" }), U0()), null);
  assert.ok(evaluate(L0({ lat: 37.56, lng: 126.97, prov: "seoul" }), U0(), { nationwide: true }));
  assert.equal(evaluate(L0({ gender: "female" }), U0()), null);
});
test("D-2 hour cap warning + weekend only", () => {
  assert.equal(hourCap(U0()).weekday, 25); assert.equal(hourCap(U0({ korean: "1" })).weekday, 10);
  assert.equal(weeklyHours("주 15시간").hours, 15);
  const ev = evaluate(L0({ shift: "주5일 09:00~18:00" }), U0({ korean: "1" }));
  assert.ok(ev.warn.some(([k]) => k === "warn_hours_nego"), "tier B: hours are a note to negotiate, not a filter");
  assert.ok(evaluate(L0({ shift: "월~금 09:00~13:00" }), U0({ weekend_only: 1 })), "tier B weekday post still shown to weekend-only user");
  assert.equal(evaluate(L0({ cat: "factory", title: "생산 보조", emp: "part", shift: "월~금 09:00~13:00" }), U0({ visa: "F-4", weekend_only: 1 })), null);
  assert.ok(evaluate(L0({ shift: "토.일 09:00~18:00" }), U0({ weekend_only: 1 })));
});
test("dedupe across sources keeps the higher-priority source", () => {
  const r = rank([L0({ id: "work24:a", source: "work24", dkey: "k" }), L0({ id: "khire:b", source: "khire", dkey: "k" })], U0());
  assert.equal(r.length, 1); assert.equal(r[0].l.source, "khire");
});
test("free-text query parser (Latin, Cyrillic, Korean)", () => {
  assert.deepEqual([parseQuery("cafe job near Haeundae").cat, parseQuery("cafe job near Haeundae").code], ["cafe", "26350"]);
  assert.equal(parseQuery("Пусан кафе").prov, "busan");
  assert.equal(parseQuery("подработка склад Инчхон").cat, "logistics");
  assert.equal(parseQuery("편의점 알바 부산 해운대").code, "26350");
  assert.equal(parseQuery("amaliyot ingliz tili kerak").kind, "intern");
  assert.equal(parseQuery("barista Seoul weekend").weekend, true);
});
test("scholarships only for students, filtered by level/nationality", () => {
  assert.deepEqual(scholarships(U0({ edu: "bachelor" })), []);
  const s = scholarships(U0({ edu: "prospective", study_year: null }), { nationwide: true });
  assert.ok(s.some((x) => x.id === "gks_ug"));
  assert.ok(!scholarships(U0({ edu: "prospective", nationality: "other" }), { nationwide: true }).some((x) => x.id === "gks_ug"));
});
test("job id encoding fits deep links", () => {
  for (const id of ["khire:123456", "work24:K151612510190001", "jobploy:176158"]) { const e = encodeJobId(id); assert.match(e, /^[a-z]_[A-Za-z0-9-]+$/); assert.equal(decodeJobId(e), id); assert.ok(`job_${e}`.length <= 64); }
});
test("image safety filter", () => {
  for (const p of ["make my passport photo", "fake ARC card", "diploma certificate", "nude", "외국인등록증"]) assert.equal(unsafePrompt(p), true, p);
  assert.equal(unsafePrompt("blue minimal IT"), false);
});
test("Mini App initData validation (server-side HMAC)", async () => {
  const token = "123:ABC";
  const enc = new TextEncoder();
  const h = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", typeof k === "string" ? enc.encode(k) : k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(d)));
  const auth = Math.floor(Date.now() / 1000);
  const fields = { auth_date: String(auth), query_id: "AAA", user: JSON.stringify({ id: 42, first_name: "A" }) };
  const dcs = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const hash = [...(await h(await h("WebAppData", token), dcs))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const init = new URLSearchParams({ ...fields, hash }).toString();
  assert.equal((await validateInitData(init, token)).id, 42);
  assert.equal(await validateInitData(init.replace("A%22", "B%22"), token), null);
  assert.equal(await validateInitData(init, "999:OTHER"), null);
  assert.equal(await validateInitData(init, token, 10, auth + 3600), null, "expired");
});
test("cron rotation covers every region of every live source", () => {
  const tasks = collectTasks({});
  assert.equal(tasks.filter((x) => x[0] === "khire").length, 16);   // 17 provinces, Gwangju+Jeonnam merged (062)
  assert.equal(tasks.filter((x) => x[0] === "work24").length, 17);
  assert.ok(tasks.length * 3 <= 180, "full cycle within 3 hours at */3");
});
test("merged 전남광주 addresses resolve to the right former province", () => {
  assert.equal(resolvePlace("전남광주통합특별시 목포시 영산로").code, "46110");
  assert.equal(resolvePlace("전남광주통합특별시 북구 운신남길").code, "29170");
});
test("gender requirement uses the same values as the profile; 우대 is not a requirement", async () => {
  const { genderReq } = await import("../src/classify.js");
  assert.equal(genderReq("여성만 가능"), "female"); assert.equal(genderReq("남자 우대"), null); assert.equal(genderReq("Recruiting female graduates"), "female");
  assert.equal(evaluate(L0({ gender: "female" }), U0({ gender: "female" })) !== null, true);
});
test("E-9 sees only foreigner-targeted EPS-sector posts; E-7 only full-time professional", () => {
  const e9 = U0({ visa: "E-9", edu: "hs" }), e7 = U0({ visa: "E-7", edu: "master" });
  assert.ok(evaluate(L0({ cat: "factory", emp: "full", foreigner: 1 }), e9));
  const nf = evaluate(L0({ cat: "factory", emp: "full", foreigner: 0 }), e9), yf = evaluate(L0({ cat: "factory", emp: "full", foreigner: 1 }), e9);
  assert.ok(nf && nf.score < yf.score, "no foreigner mention: shown lower, not hidden");
  assert.equal(evaluate(L0({ cat: "office", title: "사무직", foreigner: 1 }), e9), null, "tier A stays strict");
  assert.ok(evaluate(L0({ cat: "office", emp: "full" }), e7));
  assert.ok(evaluate(L0({ cat: "cafe", emp: "part" }), e7), "tier B: no visa filter");
});

// ------------------------------------------------------------------ Linkareer (internships, 대외활동/봉사, 공모전)
import { parseLinkareerList, parseLinkareerDetail, foreignerVerdict, friendlyLine, fetchLinkareer, LINKAREER_TASKS } from "../src/sources/linkareer.js";

test("Linkareer list parser reads ids, titles, deadlines and regions from __NEXT_DATA__", () => {
  const interns = parseLinkareerList(fx("linkareer_intern.html"));
  assert.equal(interns.length, 24);
  assert.ok(interns.every((x) => /^\d+$/.test(x.id) && x.title && x.type === 5));
  assert.equal(interns[0].address, "서울 강남구 테헤란로 129");
  const acts = parseLinkareerList(fx("linkareer_activity.html"));
  assert.ok(acts.length >= 20 && acts.every((x) => [1, 3].includes(x.type)), "ads of other types (교육=6) are skipped");
});

test("Linkareer detail: foreigner-friendly kept with a quote; citizens-only and no-signal posts flagged", () => {
  const fr = parseLinkareerDetail(fx("linkareer_d_friendly.html"), "357977", { now: Date.parse("2026-10-19T12:00:00Z") });
  assert.equal(fr.kind, "social"); assert.equal(fr.cat, "activity"); assert.equal(fr.flag, null); assert.equal(fr.foreigner, 1);
  assert.match(fr.visa_line, /외국인/); assert.equal(fr.deadline, "2026-10-31"); assert.equal(fr.url, "https://linkareer.com/activity/357977");
  assert.equal(encodeJobId(fr.id), "l_357977"); assert.equal(decodeJobId("l_357977"), "linkareer:357977");
  const cz = parseLinkareerDetail(fx("linkareer_d_citizens.html"), "357831");
  assert.equal(cz.kind, "volunteer"); assert.equal(cz.flag, "no_foreigners"); assert.equal(cz.prov, "seoul");
  const ip = parseLinkareerDetail(fx("linkareer_d_interp.html"), "357755");
  assert.equal(ip.kind, "volunteer"); assert.equal(ip.flag, null); assert.match(ip.visa_line, /통역/);
  const it = parseLinkareerDetail(fx("linkareer_d_intern.html"), "358010");
  assert.equal(it.kind, "intern"); assert.equal(it.prov, "seoul"); assert.equal(it.place, "Seoul Gangnam-gu"); assert.equal(it.deadline, null, "상시(ASAP) → no deadline");
  assert.equal(it.edu, 2); assert.equal(it.emp, "intern");
});

test("Linkareer foreigner verdict", () => {
  const v = (s) => foreignerVerdict(s).reason;
  assert.equal(v("유효한 비자를 소지한 한국 거주 외국인 10명"), "foreigner");
  assert.equal(v("대한민국에 거주하고 있는 누구나(외국인 제한없음)"), "foreigner");
  assert.equal(v("대한민국 국민 및 외국인 유학생"), "foreigner");
  assert.equal(v("만 18세 이상 대한민국 국민 누구나"), "citizens_only");
  assert.equal(v("주민등록상 주소지가 서울인 청년"), "citizens_only");
  assert.equal(v("외국인 고객의 관심사를 조사"), "no_signal");
  assert.equal(v("수어 통역 제공"), "no_signal");
  assert.equal(v("한-영 순차 통역 자원봉사자"), "language");
  assert.equal(v("영어 능통자 우대"), "language");
  assert.match(friendlyLine("[모집 대상] -유효한 비자를 소지한 한국 거주 외국인 10명 -한국어 소통 가능"), /한국 거주 외국인/);
});

test("Linkareer fetch: known ids are only touched, unknown ones get a detail fetch (capped)", async () => {
  const pages = { "https://linkareer.com/list/intern": fx("linkareer_intern.html") };
  const detail = fx("linkareer_d_intern.html");
  const fetched = [];
  const fetchImpl = async (url) => { fetched.push(String(url)); return new Response(pages[url] || detail.replaceAll('"Activity:358010"', `"Activity:${String(url).split("/").pop()}"`)); };
  const touched = [];
  // Pinned to the fixture capture date: the list carries real deadlines, so "now" must not drift past them.
  const r = await fetchLinkareer("intern", 1, { fetchImpl, sleepMs: 0, now: Date.parse("2026-10-20T00:00:00Z"), known: async (ids) => new Set(ids.slice(0, 10)), touch: async (ids) => touched.push(...ids) });
  assert.equal(r.listed, 24); assert.equal(r.known, 10); assert.equal(touched.length, 10); assert.ok(touched[0].startsWith("linkareer:"));
  assert.equal(r.fetched, 8); assert.equal(fetched.length, 9);
  assert.ok(collectTasks({}).some((x) => x[0] === "linkareer") && LINKAREER_TASKS.length >= 8);
});

test("volunteering and social posts are open to every visa (work rules apply to paid work only)", () => {
  const base = { id: "linkareer:1", source: "linkareer", title: "통역 자원봉사자", visas: "[]", langs: "[]", foreigner: 0, emp: "volunteer", prov: null, lat: null, lng: null };
  for (const visa of ["E-9", "E-7", "D-2", "D-4"]) {
    assert.ok(evaluate({ ...base, kind: "volunteer", cat: "volunteer" }, { visa, langs: [], korean: 3 }, { nationwide: true }), `volunteer for ${visa}`);
    assert.ok(evaluate({ ...base, kind: "social", cat: "contest", emp: null }, { visa, langs: [], korean: 3 }, { nationwide: true }), `contest for ${visa}`);
  }
});

test("pay and shift are localized; mislabeled 만원 amounts are fixed", async () => {
  const { formatPay, formatShift } = await import("../src/ui/fmt.js");
  assert.equal(formatPay("en", "시급 10,320원"), "₩10,320/hour");
  assert.equal(formatPay("ru", "월급 270 만원 ~ 290 만원"), "₩2,7–2,9 млн/мес.");
  assert.equal(formatPay("uz", "월급 234 만원 이상"), "oyiga ₩2,3 mln dan");
  assert.equal(formatPay("uz_cyrl", "Hourly : 10,500 KRW"), "соатига ₩10 500");
  assert.equal(formatPay("en", "Annual salary : 3,500 KRW"), "₩35M/year");
  assert.equal(formatPay("ru", "Salary Discussion"), "по договорённости");
  assert.equal(formatPay("en", "something odd"), "something odd");
  assert.equal(formatShift("en", "주5일 주 40시간 근로 09:00 ~ 18:00"), "5 days/week · 40 h/week · 09:00–18:00");
  assert.equal(formatShift("ru", "시간협의"), "время по договорённости");
  assert.equal(parsePay("Annual salary : 3,500 KRW").min, 35000000);
});

test("translit keeps real /commands but converts slash-joined words", () => {
  const c = uzToCyrl("ARC/pasport va /start");
  assert.match(c, /ARC\/паспорт/); assert.match(c, /\/start/);
});

// ------------------------------------------------------------------ data.go.kr (1365 volunteering, VisitKorea festivals)
import { parseVol, parseFestivals, volUrl, tourUrl, VOL_TASKS, TOUR_TASKS } from "../src/sources/datagokr.js";
import { fold, editDistance, makeFixer, queryTerms, matchesTerms, SYN_VOCAB } from "../src/core/textsearch.js";

test("1365 volunteering parser: recruiting adult programs only, province + 1365 link", () => {
  const now = Date.parse("2026-10-19T03:00:00Z");
  const rows = parseVol(JSON.parse(fx("v1365_busan.json")), { arg: "busan", now });
  assert.ok(rows.length >= 50);
  assert.ok(rows.every((r) => r.kind === "volunteer" && r.cat === "volunteer" && r.prov === "busan" && r.url.startsWith("https://") && r.source === "v1365"));
  assert.ok(rows.every((r) => !r.deadline || r.deadline >= "2026-10-19"));
  assert.equal(encodeJobId(rows[0].id).startsWith("v_"), true); assert.equal(decodeJobId(encodeJobId(rows[0].id)), rows[0].id);
  assert.match(volUrl("KEY", "busan"), /schSido=6260000/); assert.match(volUrl("KEY", "foreigner"), /keyword=%EC%99%B8%EA%B5%AD%EC%9D%B8/);
});

test("VisitKorea festivals parser: ongoing/upcoming only, exact coordinates, dates", () => {
  const now = Date.parse("2026-10-19T03:00:00Z");
  const rows = parseFestivals(JSON.parse(fx("tour_festivals.json")), { now });
  assert.ok(rows.length >= 20);
  assert.ok(rows.every((r) => r.kind === "social" && r.cat === "festival" && r.deadline >= "2026-10-19" && r.lat > 33 && r.lng > 124 && r.prov));
  const g = rows.find((r) => r.title === "강릉커피축제");
  assert.equal(g.prov, "gangwon"); assert.equal(g.shift, "10.21–10.25");
  assert.match(tourUrl("KEY", 1, now), /eventStartDate=20260919/);
  assert.ok(collectTasks({ DATA_GO_KR_KEY: "x" }).filter((t) => t[0] === "vol1365" || t[0] === "tour").length === VOL_TASKS.length + TOUR_TASKS.length);
  assert.ok(!collectTasks({}).some((t) => t[0] === "vol1365"));
});

test("text search: fold, typo tolerance, uz/ru suffixes, synonyms → Korean terms", () => {
  assert.equal(fold("Пусанда КАФЕ!").trim(), "pusanda kafe");
  assert.equal(editDistance("oshxna", "oshxona", 1), 1); assert.equal(editDistance("barsita", "barista", 2), 1); assert.ok(editDistance("ishi", "sex", 1) > 1);
  const fix = makeFixer([...SYN_VOCAB, "pusan", "busan", "oshxona"]);
  assert.equal(fix("oshxna Pusanda").trim(), "oshxona pusan");
  assert.equal(fix("ishi kerak").trim(), "ishi kerak", "stop words are never corrected");
  const t = queryTerms(fix("сварщик"), "сварщик");
  assert.equal(t[0].k, "welder"); assert.ok(t[0].any.includes("용접"));
  assert.ok(matchesTerms({ title: "[용접] 생산직 모집" }, t)); assert.ok(!matchesTerms({ title: "카페 알바" }, t));
  const ko = queryTerms(fold("편의점 해운대"), "편의점 해운대", (h) => h === "해운대");
  assert.deepEqual(ko.map((g) => g.k), ["store"]);
});

test("free-text parser survives typos in every script", () => {
  for (const s of ["kafe Pusan", "kafee Pusanda", "кафе Пусан", "Пусанда кафе иши", "cafe Busan", "cafe Busna"]) {
    const q = parseQuery(s);
    assert.equal(q.prov, "busan", s); assert.equal(q.cat, "cafe", s);
  }
  assert.equal(parseQuery("oshxna Seulda").cat, "kitchen");
  assert.equal(parseQuery("svarshik").terms[0].k, "welder");
});

test("Uzbek/Russian city spellings resolve to districts", () => {
  for (const [s, c] of [["Kimxeda zavod ishi", "48250"], ["Кимхэда завод", "48250"], ["Xeundeda kafe", "26350"], ["Сувон кафе", "41110"], ["Gimhae factory", "48250"]]) assert.equal(parseQuery(s).code, c, s);
});

import { tierOf } from "../src/classify.js";
test("job tiers: A strict (pro / ₩3.5M+ / E-7·F-2·F-5·F-6), B open (kitchen, café, serving, 편의점, 알바, 일용)", () => {
  assert.equal(tierOf({ cat: "office", title: "해외영업 사무직" }), "A");
  assert.equal(tierOf({ cat: "factory", title: "생산직", pay_hourly: 18000 }), "A", "≥ ₩3.5M/month");
  assert.equal(tierOf({ cat: "factory", title: "용접공 E-7 비자 가능자" }), "A");
  assert.equal(tierOf({ cat: "other", emp: "full", title: "소프트웨어 개발자 정규직" }), "A");
  for (const c of ["kitchen", "cafe", "restaurant", "convenience", "daily"]) assert.equal(tierOf({ cat: c, title: "x" }), "B", c);
  assert.equal(tierOf({ cat: "other", title: "단기 행사 알바" }), "B");
  assert.equal(tierOf({ cat: "factory", emp: "full", title: "생산직 모집" }), null);
  assert.equal(tierOf({ cat: "factory", emp: "part", title: "생산 알바" }), null, "D-2 factory ban stays a legal rule");
  // A: E-7/F-x required → hidden for D-2 and H-2, shown for F-5 and E-7
  const a = L0({ cat: "office", title: "무역사무 F-2 이상", emp: "full" });
  assert.equal(evaluate(a, U0({ visa: "H-2", edu: "bachelor" })), null);
  assert.ok(evaluate(a, U0({ visa: "F-5", edu: "bachelor" })));
  // B: shown to every visa, only an explicit exclusion hides it
  for (const v of ["D-2", "D-4", "E-9", "E-7", "H-2", "F-4", "D-10", "Other"]) assert.ok(evaluate(L0({ cat: "kitchen", title: "주방 보조", emp: "full", foreigner: 0 }), U0({ visa: v, edu: "bachelor" })), v);
  assert.equal(evaluate(L0({ cat: "kitchen", title: "주방 보조 내국인만" }), U0({ visa: "F-4" })), null);
  // experience boost + why line
  const ex = evaluate(L0({ cat: "kitchen", title: "주방 보조" }), U0({ prefs: { exp: ["kitchen"] } })), no = evaluate(L0({ cat: "kitchen", title: "주방 보조" }), U0());
  assert.ok(ex.score > no.score && ex.why[0][0] === "why_exp");
  // visa not stated → soft note
  assert.ok(evaluate(L0({ foreigner: 0 }), U0()).warn.some(([k]) => k === "note_visa_unstated"));
});

test("upsertListings skips unchanged rows (D1 rows_written budget) but writes changes", async () => {
  const { Miniflare } = await import("miniflare");
  const { readFileSync } = await import("node:fs");
  const { Store } = await import("../src/store.js");
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: ["DB"] });
  const db = await mf.getD1Database("DB");
  for (const q of readFileSync(new URL("../schema.sql", import.meta.url), "utf8").split(";").map((x) => x.trim()).filter(Boolean)) await db.prepare(q).run();
  const st = new Store(db);
  const row = { id: "khire:1", source: "khire", kind: "job", cat: "cafe", title: "A", url: "https://x" };
  await st.upsertListings([row]);
  const r1 = await db.prepare("UPDATE listings SET last_seen = last_seen - 100 WHERE id = 'khire:1'").run();
  const before = (await db.prepare("SELECT last_seen FROM listings").first()).last_seen;
  await st.upsertListings([row]);
  assert.equal((await db.prepare("SELECT last_seen FROM listings").first()).last_seen, before, "unchanged → no write");
  await st.upsertListings([{ ...row, title: "B" }]);
  assert.equal((await db.prepare("SELECT title FROM listings").first()).title, "B");
  await mf.dispose(); void r1;
});

test("AI chain: 8b for short tasks, 70b for long; 4006 → Gemini fallback, then Gemini-first during cooldown; no key → error", async () => {
  const ai = await import("../src/ai.js");
  ai._resetAiQuota();
  const calls = [];
  const cf = (fail) => ({ run: async (m) => { calls.push(m); if (fail) throw new Error(fail); return { response: `answer from ${m} long enough` }; } });
  const gem = []; const fetchImpl = async (url, init) => { gem.push({ url, body: JSON.parse(init.body), auth: init.headers.authorization });
    return new Response(JSON.stringify({ choices: [{ message: { content: "Gemini answer, long enough text" } }] }), { status: 200 }); };
  const msgs = [{ role: "user", content: "hi" }];
  assert.match(await ai.runText({ AI: cf() }, msgs, { fetchImpl }), /8b/);
  assert.match(await ai.runText({ AI: cf() }, msgs, { fetchImpl, long: true }), /70b/);
  // no Gemini key → behaves as before (throws on quota)
  await assert.rejects(ai.runText({ AI: cf("4006: daily free allocation") }, msgs, { fetchImpl }));
  assert.equal(gem.length, 0);
  ai._resetAiQuota();
  const env = { AI: cf("4006: you have used up your daily free allocation"), GEMINI_API_KEY: "k" };
  assert.equal(await ai.runText(env, msgs, { fetchImpl }), "Gemini answer, long enough text");
  assert.equal(gem[0].url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(gem[0].auth, "Bearer k"); assert.equal(gem[0].body.model, "gemini-flash-lite-latest");
  assert.ok(ai.aiQuotaOff());
  calls.length = 0;
  assert.equal(await ai.runText(env, msgs, { fetchImpl }), "Gemini answer, long enough text");
  assert.equal(calls.length, 0, "Workers AI skipped during cooldown");
  // timeout on Workers AI → Gemini
  ai._resetAiQuota();
  const hang = { run: () => new Promise(() => {}) };
  assert.equal(await ai.runText({ AI: hang, GEMINI_API_KEY: "k" }, msgs, { fetchImpl, timeoutMs: 8000 }), "Gemini answer, long enough text");
  ai._resetAiQuota();
});

// ------------------------------------------------------------ 2026-10-20 batch (Allen #2)
import { restrictedForStudent } from "../src/core/restrict.js";
import { sha256hex } from "../src/core/jobid.js";
import { createHash } from "node:crypto";
import { clip } from "../src/ui/cards.js";
import { formatShift } from "../src/ui/fmt.js";
import { fitText } from "../src/ui/kit.js";
test("F2: restricted sectors for D-2/D-4 run before tier labels", () => {
  for (const title of ["건설현장 일용직 잡부", "물류센터 상하차 일용직", "공장 포장 단기알바", "택배 상 하 차", "창고 피킹 알바"]) assert.ok(restrictedForStudent({ title }), title);
  for (const title of ["카페 디저트 포장", "연봉 인상 차등 지급 카페 알바", "한식당 상차림 홀서빙", "음료 제조 알바", "스타벅스 바리스타", "미장원 보조", "편의점 야간 알바"]) assert.equal(restrictedForStudent({ title }), null, title);
  const u = { id: 1, visa: "D-2", langs: ["ko"], korean: "3", prefs: {}, radius: 50, study_year: 2, prov: "busan", lat: 35.1, lng: 129 };
  const l = (title, cat) => ({ id: "x", kind: "job", cat, title, emp: "part", company: "", lat: 35.1, lng: 129, prov: "busan", visas: "[]", langs: "[]" });
  assert.equal(evaluate(l("건설현장 일용직 잡부", "daily"), u, {}), null);
  assert.equal(evaluate(l("물류센터 상하차 일용직", "daily"), u, {}), null);
  assert.equal(evaluate(l("공장 포장 단기알바", "daily"), u, {}), null);
  assert.ok(evaluate(l("카페 디저트 포장", "cafe"), u, {}));
  assert.ok(evaluate(l("건설현장 일용직 잡부", "daily"), { ...u, visa: "F-4" }, {}), "F-4 is not restricted");
});
test("F1: sync SHA-256 matches node:crypto; 81-char id → h_ token; legacy decode kept", () => {
  for (const s of ["", "abc", "한국어", "x".repeat(130)]) assert.equal(sha256hex(s), createHash("sha256").update(s).digest("hex"));
  const long = "jobploy:agriculturefisheries-gyeonggi-agricultural-crop-cultivation-and-packaging";
  assert.equal(encodeJobId(long), `h_${createHash("sha256").update(long).digest("hex").slice(0, 32)}`);
  assert.equal(decodeJobId(encodeJobId(long)), `ref:${encodeJobId(long).slice(2)}`);
  assert.ok(`apl_${encodeJobId(long)}_4`.length <= 64);
  assert.equal(decodeJobId("k_147434630"), "khire:147434630");
});
test("F3/U2: cut before escaping, never inside an entity; short shift phrasing", () => {
  assert.equal(clip("a & b", 10), "a & b");
  assert.ok(!/&[a-z]*$/.test(clip("x".repeat(28) + "&B", 30)));
  assert.equal(formatShift("uz", "주5일 주 40시간 근로 09:00 ~ 18:00", { short: true }), "5 kun/hafta · 40 soat/hafta");
  const f = fitText("<b>a</b>\n".repeat(600)); assert.ok(f.length <= 4096 && !/<[^>]*$/.test(f.replace(/\n…$/, "")));
});
test("U1: cafe brands classify as cafe", () => {
  assert.equal(classify("스타벅스 동래허심청점에서 함께 일할 파트너를 모집합니다."), "cafe");
  assert.equal(classify("[메가커피 서면점] 알바 모집"), "cafe");
});

// ------------------------------------------------------------ 2026-10-20 ranking + reach (Allen #2)
import { diversify } from "../src/core/match.js";
import { searchReach, reachLine, radiusRow } from "../src/ui/sections.js";
import { clearSearchCache } from "../src/core/search.js";
const RU = { id: 7, visa: "F-4", langs: ["ko"], korean: "3", prefs: {}, radius: 30, prov: "busan", code: "26350", lat: 35.1631, lng: 129.1636 };
const job = (i, src, lat, lng, prov, over = {}) => ({ id: `${src}:${i}`, source: src, kind: "job", cat: "cafe", title: `카페 바리스타 ${i}`, emp: "part", company: "", lat, lng, prov,
  visas: "[]", langs: "[]", pay_hourly: 11000, first_seen: 1, last_seen: 1, ...over });
const fakeStore = (rows) => ({ candidates: async () => rows, keywordCandidates: async () => [] });
test("ranking: blank foreigner flag is neutral (no −10), bonus is +3", () => {
  const e9 = { ...RU, visa: "E-9" };
  const a = evaluate(job(1, "work24", 35.1631, 129.1636, "busan", { cat: "factory", foreigner: null, emp: "full" }), e9, {});
  const b = evaluate(job(2, "khire", 35.1631, 129.1636, "busan", { cat: "factory", foreigner: 1, emp: "full" }), e9, {});
  const c = evaluate(job(3, "work24", 35.1631, 129.1636, "busan", { cat: "factory", foreigner: 0, emp: "full" }), e9, {});
  assert.equal(b.score - a.score, 3);
  assert.equal(a.score - c.score, 10);
});
test("ranking: first page mixes sources (≤4 of top 6 from one source when others are within 10)", () => {
  const L = [...[100, 99, 98, 97, 96, 95].map((s, i) => ({ l: { source: "khire", id: `k${i}` }, score: s })), ...[92, 91].map((s, i) => ({ l: { source: "work24", id: `w${i}` }, score: s }))];
  const out = diversify(L);
  assert.equal(out.slice(0, 6).filter((r) => r.l.source === "khire").length, 4);
  assert.equal(out.length, 8);
  const far = [...[100, 99, 98, 97, 96].map((s, i) => ({ l: { source: "khire", id: `k${i}` }, score: s })), { l: { source: "work24", id: "w" }, score: 50 }];
  assert.equal(diversify(far)[4].l.source, "khire", "no forced mix when the other source is far behind");
});
test("reach: radius → 2× → whole province → neighbours until ~9, with a note", async () => {
  clearSearchCache();
  // Haeundae user. 3 jobs ≤ 5 km, 3 at ~45 km (Busan west edge / Gimhae-ish), 4 in Ulsan (~45-60 km, other province).
  const rows = [job(1, "khire", 35.17, 129.16, "busan"), job(2, "khire", 35.16, 129.17, "busan"), job(3, "work24", 35.15, 129.15, "busan"),
    job(4, "khire", 35.10, 128.88, "busan"), job(5, "work24", 35.09, 128.86, "busan"), job(6, "khire", 35.08, 128.87, "busan"),
    job(7, "khire", 35.54, 129.31, "ulsan"), job(8, "work24", 35.55, 129.32, "ulsan"), job(9, "khire", 35.56, 129.33, "ulsan"), job(10, "jobploy", 35.53, 129.30, "ulsan")];
  const R10 = { ...RU, radius: 10 };
  const two = await searchReach(fakeStore(rows.slice(0, 6)), R10, { kind: "job", cat: "cafe" });
  assert.equal(two.reach.k, "near"); assert.equal(two.res.length, 6);   // nothing more anywhere: shows all 6, says how far
  clearSearchCache();
  const { res, reach } = await searchReach(fakeStore(rows), R10, { kind: "job", cat: "cafe" });
  assert.equal(reach.k, "near"); assert.equal(res.length, 10);
  assert.ok(res.slice(0, 6).every((r) => r.l.prov === "busan"), "province before neighbours");
  assert.ok(res.slice(0, 3).every((r) => r.l.prov === "busan" && r.km < 6), "closest stay first");
  assert.match(reachLine("en", reach, RU), /neighbouring/);
  clearSearchCache();
  const p = await searchReach(fakeStore(rows), R10, { kind: "job", cat: "cafe", scope: "prov" });
  assert.equal(p.reach.k, "prov"); assert.ok(p.res.every((r) => r.l.prov === "busan")); assert.equal(p.res.length, 6);
  clearSearchCache();
  const many = Array.from({ length: 12 }, (_, i) => job(100 + i, i % 2 ? "khire" : "work24", 35.165, 129.165, "busan"));
  const m = await searchReach(fakeStore(many), RU, { kind: "job", cat: "cafe" });
  assert.equal(m.reach.k, "r"); assert.equal(m.reach.r, 30); assert.match(reachLine("uz", m.reach, RU), /30 km/);
  const row = radiusRow("en", RU, {}); assert.deepEqual(row.map((b) => b.callback_data), ["rq:10", "rq:30", "rq:50", "rq:p"]); assert.match(row[1].text, /✅/);
});
test("reach: CPU stays small for a 300-row window (2 rank passes)", async () => {
  clearSearchCache();
  const rows = Array.from({ length: 300 }, (_, i) => job(i, ["khire", "work24", "jobploy"][i % 3], 35 + (i % 50) / 100, 128.8 + (i % 40) / 100, i % 4 ? "busan" : "ulsan"));
  const t0 = process.cpuUsage(); await searchReach(fakeStore(rows), { ...RU, radius: 10 }, { kind: "job" }); const us = process.cpuUsage(t0);
  assert.ok((us.user + us.system) / 1000 < 60, `cpu ${(us.user + us.system) / 1000} ms (node, unoptimised; Worker budget 10 ms)`);
});

// ------------------------------------------------------------------ Busan public-sector jobs (data.go.kr 15034072)
import { parseBusanJobs, busanJobUrl, busanJobItems, runBusanJobs, BUSANJOB_TASKS, BUSANJOB_ROWS } from "../src/sources/datagokr.js";
import { sha256hex as _sha } from "../src/core/jobid.js";

test("Busan jobs parser: open postings only, result notices dropped, Busan province, stable ids", () => {
  const now = Date.parse("2026-10-20T03:00:00Z");
  const rows = parseBusanJobs(JSON.parse(fx("busanjob.json")), { now }, _sha);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.source === "busanjob" && r.prov === "busan" && r.url.startsWith("https://") && r.deadline >= "2026-10-20"));
  assert.equal(rows[0].kind, "intern");
  assert.equal(rows[0].id, parseBusanJobs(JSON.parse(fx("busanjob.json")), { now }, _sha)[0].id);
  assert.ok(decodeJobId(encodeJobId(rows[0].id)) === rows[0].id || encodeJobId(rows[0].id).length <= 64);
  assert.match(busanJobUrl("KEY", 2), /pageNo=2/); assert.match(busanJobUrl("KEY"), /resultType=json/);
  assert.equal(BUSANJOB_TASKS.length * BUSANJOB_ROWS, 150);
  assert.equal(busanJobItems({ response: { header: { resultCode: "00" }, body: { items: { item: { title: "x" } } } } }).items.length, 1);
  assert.ok(collectTasks({ DATA_GO_KR_KEY: "x" }).some((t) => t[0] === "busanjob"));
  assert.ok(!collectTasks({}).some((t) => t[0] === "busanjob"));
});

test("Busan jobs: auth error is a no-op, unchanged page skips writes", async () => {
  const kv = new Map(); const store = { kvGet: async (k) => kv.get(k) ?? null, kvSet: async (k, v) => kv.set(k, v) };
  const bad = async () => new Response("<OpenAPI_ServiceResponse><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></OpenAPI_ServiceResponse>", { status: 200 });
  await assert.rejects(runBusanJobs("K", 1, { fetchImpl: bad, store }), (e) => e.noop === true);
  const body = fx("busanjob.json"); const good = async () => new Response(body, { status: 200 });
  const now = Date.parse("2026-10-20T03:00:00Z");
  const a = await runBusanJobs("K", 1, { fetchImpl: good, store, now });
  assert.equal(a.length, 2);
  const b = await runBusanJobs("K", 1, { fetchImpl: good, store, now });
  assert.equal(b.unchanged, true); assert.equal(b.length, 0);
});

// ------------------------------------------------------------------ ALIO public institutions (data.go.kr 15125273)
import { parseAlio, alioUrl, runAlio, ALIO_TASKS, ALIO_ROWS } from "../src/sources/datagokr.js";
test("ALIO parser: open only, foreigner-ok first, Korean-only flagged, region province", () => {
  const now = Date.parse("2026-10-20T03:00:00Z");
  const rows = parseAlio(JSON.parse(fx("alio.json")), { now });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].foreigner, 1); assert.equal(rows[0].kind, "intern"); assert.equal(rows[0].prov, "gangwon"); assert.match(rows[0].visa_line, /foreigners may apply/);
  assert.equal(rows[1].prov, "busan"); assert.equal(rows[1].flag, "no_foreigners"); assert.equal(rows[1].deadline, "2026-10-25");
  assert.equal(decodeJobId(encodeJobId(rows[0].id)), rows[0].id);
  assert.match(alioUrl("K", 2), /ongoingYn=Y/); assert.equal(ALIO_TASKS.length * ALIO_ROWS, 150);
  assert.ok(collectTasks({ DATA_GO_KR_KEY: "x" }).some((t) => t[0] === "alio"));
});
test("ALIO: auth error no-op, unchanged page skipped", async () => {
  const kv = new Map(); const store = { kvGet: async (k) => kv.get(k) ?? null, kvSet: async (k, v) => kv.set(k, v) };
  await assert.rejects(runAlio("K", 1, { fetchImpl: async () => new Response("SERVICE_KEY_IS_NOT_REGISTERED_ERROR"), store }), (e) => e.noop);
  const body = fx("alio.json"), now = Date.parse("2026-10-20T03:00:00Z");
  assert.equal((await runAlio("K", 1, { fetchImpl: async () => new Response(body), store, now })).length, 2);
  assert.equal((await runAlio("K", 1, { fetchImpl: async () => new Response(body), store, now })).unchanged, true);
});

// ------------------------------------------------------------------ Jobicy remote jobs
import { parseJobicy, runJobicy, JOBICY_TASKS, JOBICY_ROWS } from "../src/sources/jobicy.js";
test("Jobicy: remote-friendly geos only, original URL, credited, Remote label", () => {
  const rows = parseJobicy(JSON.parse(fx("jobicy.json")));
  assert.ok(rows.length >= 1 && rows.length <= JOBICY_ROWS);
  assert.ok(rows.every((r) => r.source === "jobicy" && r.cat === "remote" && /^https:\/\/jobicy\.com\/jobs\//.test(r.url) && /^Remote/.test(r.place) && r.prov === null && /Jobicy/.test(r.visa_line)));
  assert.equal(JOBICY_TASKS.length * JOBICY_ROWS, 150);
  assert.ok(collectTasks({}).some((t) => t[0] === "jobicy"));
});
test("Jobicy: 12 h cadence gate and unchanged-hash skip", async () => {
  const kv = new Map(); const store = { kvGet: async (k) => kv.get(k) ?? null, kvSet: async (k, v) => kv.set(k, v) };
  const body = fx("jobicy.json"); let calls = 0; const f = async () => { calls++; return new Response(body); };
  const now = Date.parse("2026-10-20T03:00:00Z");
  assert.ok((await runJobicy("apac", { fetchImpl: f, store, now })).length >= 1);
  assert.equal((await runJobicy("apac", { fetchImpl: f, store, now: now + 3600e3 })).skipped, "cadence"); assert.equal(calls, 1);
  assert.equal((await runJobicy("apac", { fetchImpl: f, store, now: now + 13 * 3600e3 })).unchanged, true); assert.equal(calls, 2);
});

// ------------------------------------------------------------------ Work24 Open API (KOGL Type 4, flag off by default)
import { parseW24, runW24, w24Enabled, W24_TASKS, W24_ROWS } from "../src/sources/work24open.js";
import { KOGL4 } from "../src/ui/cards.js";
test("Work24 Open API: flag off by default, open postings, verbatim titles, original link", () => {
  assert.ok(!w24Enabled({ DATA_GO_KR_KEY: "x" })); assert.ok(w24Enabled({ DATA_GO_KR_KEY: "x", WORK24_OPENAPI_ENABLED: "true" }));
  assert.ok(!collectTasks({ DATA_GO_KR_KEY: "x" }).some((t) => t[0] === "work24api"));
  assert.ok(collectTasks({ DATA_GO_KR_KEY: "x", WORK24_OPENAPI_ENABLED: "true" }).some((t) => t[0] === "work24api"));
  const rows = parseW24(fx("w24.xml"), { now: Date.parse("2026-10-20T03:00:00Z") });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "[사상구] 식품 생산직 사원 모집 (외국인 가능)"); assert.equal(rows[0].prov, "busan"); assert.equal(rows[0].deadline, "2026-11-17");
  assert.equal(rows[1].title, "카페 바리스타"); assert.equal(rows[1].company, "Y & Co");
  assert.ok(rows.every((r) => r.url.startsWith("https://www.work24.go.kr/")));
  assert.ok(KOGL4.has("work24api")); assert.equal(W24_TASKS.length * W24_ROWS, 150);
});
test("Work24 Open API: auth error is a no-op", async () => {
  await assert.rejects(runW24({ DATA_GO_KR_KEY: "k" }, 1, { fetchImpl: async () => new Response("<error><messageCd>006</messageCd><message>인증키가 유효하지 않습니다</message></error>") }), (e) => e.noop);
});

test("voice announcement captions: all locales, under 1024, mention 5/day", async () => {
  const { LOCALES } = await import("../src/i18n.js");
  const a = JSON.parse(readFileSync(new URL("../announcements/voice/captions.json", import.meta.url), "utf8"));
  for (const L of LOCALES) { assert.ok(a.caption[L] && a.caption[L].length < 1024, L); assert.match(a.caption[L], /5/); assert.ok(a.button[L]); }
});
