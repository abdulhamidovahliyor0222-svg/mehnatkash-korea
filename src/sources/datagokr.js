// Official open APIs on data.go.kr (key: DATA_GO_KR_KEY, never logged):
//  • 행정안전부 봉사참여정보서비스 (1365 volunteering) — apis.data.go.kr/1741000/volunteerPartcptnService (1,000 calls/day/op)
//  • 한국관광공사 KorService2 searchFestival2 (festivals & events with mapx/mapy)
// One call per cron task. ~19 volunteering + 4 festival tasks per ~3 h cycle ≈ 150 + 32 calls/day, far under the quotas.
import { makeListing, UA } from "./common.js";
import { resolvePlace, nearestDistrict, province } from "../geo.js";
import { sha256hex } from "../core/jobid.js";

const VOL = "https://apis.data.go.kr/1741000/volunteerPartcptnService";
const TOUR = "https://apis.data.go.kr/B551011/KorService2";
/** 1365 sidoCd → our province key (Gangwon/Jeonbuk have both old and new 특별자치도 codes). */
export const SIDO_1365 = { seoul: 6110000, busan: 6260000, daegu: 6270000, incheon: 6280000, gwangju: 6290000, daejeon: 6300000, ulsan: 6310000,
  sejong: 5690000, gyeonggi: 6410000, gangwon: 6420000, chungbuk: 6430000, chungnam: 6440000, jeonbuk: 6450000, jeonnam: 6460000,
  gyeongbuk: 6470000, gyeongnam: 6480000, jeju: 6500000 };
const PROV_OF_SIDO = Object.fromEntries(Object.entries(SIDO_1365).map(([k, v]) => [v, k]));
PROV_OF_SIDO[6530000] = "gangwon"; PROV_OF_SIDO[6540000] = "jeonbuk"; // 특별자치도 codes, in case 1365 switches
export const VOL_TASKS = [...Object.keys(SIDO_1365).map((p) => ["vol1365", p, 1]), ["vol1365", "foreigner", 1], ["vol1365", "foreigner", 2]];
export const TOUR_TASKS = [1, 2, 3, 4].map((p) => ["tour", "festival", p]);

const ymd = (n) => { const s = String(n || ""); return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null; };
const kstYmd = (offsetDays = 0, now = Date.now()) => new Date(now + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10).replace(/-/g, "");
const items = (d) => { const it = d?.response?.body?.items?.item; return !it ? [] : Array.isArray(it) ? it : [it]; };
const ok = (d) => ["00", "0000"].includes(String(d?.response?.header?.resultCode ?? ""));

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { "user-agent": UA, accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  let d; try { d = JSON.parse(text); } catch { throw new Error(`not JSON (${text.slice(0, 60).replace(/serviceKey=[^&\s]+/g, "serviceKey=…")})`); }
  if (!ok(d)) throw new Error(`API ${d?.response?.header?.resultCode}: ${d?.response?.header?.resultMsg || ""}`.slice(0, 120));
  return d;
}

export function volUrl(key, arg, page = 1) {
  const q = new URLSearchParams({ serviceKey: key, numOfRows: "100", pageNo: String(page), _type: "json", adultPosblAt: "Y" });
  if (arg === "foreigner") q.set("keyword", "외국인"); else q.set("schSido", String(SIDO_1365[arg]));
  return `${VOL}/getVltrSearchWordList?${q}`;
}
/** 1365 rows → listings (kind volunteer). Only programs still recruiting (progrmSttusSe 2, notice end ≥ today). */
export function parseVol(d, { arg = null, now = Date.now() } = {}) {
  const today = kstYmd(0, now);
  return items(d).filter((v) => v.progrmRegistNo && v.progrmSj && String(v.progrmSttusSe) === "2" && String(v.noticeEndde || "99999999") >= today)
    .map((v) => {
      const prov = PROV_OF_SIDO[v.sidoCd] || null;
      const place = String(v.actPlace || "").trim();
      const pl = resolvePlace(place);
      const label = pl?.prov && (!prov || pl.prov === prov) ? place : `${prov ? province(prov).ko : ""} ${place}`.trim();
      const r = makeListing({ source: "v1365", extId: String(v.progrmRegistNo), title: v.progrmSj, company: v.nanmmbyNm, place: label, kind: "volunteer",
        category: v.srvcClCode, body: `${v.srvcClCode || ""}`, url: String(v.url || `https://www.1365.go.kr/vols/P9210/partcptn/timeCptn.do?type=show&progrmRegistNo=${v.progrmRegistNo}`).replace(/^https?:\/\/(www\.)?1365\.go\.kr/, "https://www.1365.go.kr"),
        lang: "ko", deadline: ymd(v.noticeEndde), apply: "online_1365", emp: "volunteer", foreigner: arg === "foreigner" ? 1 : 0,
        shift: v.actBeginTm !== undefined ? `${ymd(v.progrmBgnde)?.slice(5) || ""}~${ymd(v.progrmEndde)?.slice(5) || ""} ${v.actBeginTm}:00–${v.actEndTm}:00` : null });
      r.cat = "volunteer"; r.kind = "volunteer"; r.emp = "volunteer";
      if (prov && r.prov !== prov) { const p = province(prov); Object.assign(r, { prov, lat: p.lat, lng: p.lng, place: p.en }); }
      r.posted = ymd(v.noticeBgnde);
      if (arg === "foreigner") r.visa_line = `1365: “외국인” · ${v.srvcClCode || ""}`.slice(0, 100);
      return r;
    });
}

export function tourUrl(key, page = 1, now = Date.now()) {
  const q = new URLSearchParams({ serviceKey: key, MobileOS: "ETC", MobileApp: "MehnatkashKorea", _type: "json", numOfRows: "100", pageNo: String(page),
    arrange: "A", eventStartDate: kstYmd(-30, now), eventEndDate: kstYmd(60, now) });
  return `${TOUR}/searchFestival2?${q}`;
}
/** Festivals → listings (kind social, cat festival). Ongoing or starting within 60 days; mapx/mapy give exact distance. */
export function parseFestivals(d, { now = Date.now() } = {}) {
  const today = kstYmd(0, now), soon = kstYmd(60, now);
  return items(d).filter((f) => f.contentid && f.title && String(f.eventenddate || "") >= today && String(f.eventstartdate || "") <= soon).map((f) => {
    const lat = +f.mapy || null, lng = +f.mapx || null;
    const r = makeListing({ source: "tour", extId: String(f.contentid), title: f.title, company: null, place: f.addr1 || "", kind: "social",
      url: `https://korean.visitkorea.or.kr/search/search_list.do?keyword=${encodeURIComponent(f.title)}`, lang: "ko", deadline: ymd(f.eventenddate), apply: "festival" });
    r.kind = "social"; r.cat = "festival"; r.emp = null; r.flag = null;
    if (lat && lng && lat > 32 && lat < 39.5 && lng > 124 && lng < 132) {
      r.lat = lat; r.lng = lng;
      if (!r.prov) { const nd = nearestDistrict(lat, lng); if (nd) { r.prov = nd.p; r.place = `${province(nd.p).en} ${nd.en}`; } }
    }
    r.posted = ymd(f.eventstartdate);
    r.shift = `${ymd(f.eventstartdate)?.slice(5).replace("-", ".")}–${ymd(f.eventenddate)?.slice(5).replace("-", ".")}`;
    r.company = f.addr2 ? String(f.addr2).slice(0, 60) : null;
    return r;
  });
}

export async function runDataGoKr(env, [src, arg, page], { fetchImpl = fetch, now = Date.now(), store = null } = {}) {
  const key = env.DATA_GO_KR_KEY;
  if (!key) return [];
  if (src === "vol1365") return parseVol(await getJson(volUrl(key, arg, page), fetchImpl), { arg, now });
  if (src === "tour") return parseFestivals(await getJson(tourUrl(key, page, now), fetchImpl), { now });
  if (src === "busanjob") return runBusanJobs(key, page, { fetchImpl, now, store });
  if (src === "alio") return runAlio(key, page, { fetchImpl, now, store });
  return [];
}

// ------------------------------------------------------------------ 부산광역시_공공부문 일자리(채용) 정보 (data.go.kr 15034072)
// apis.data.go.kr/6260000/BusanJobOpnngInfoService/getJobOpnngInfo — busanjob.net public-sector postings (기간제, 공무직, 청년인턴…).
// Dev quota 10,000/day; we call 2 pages × 4 cycles/day ≈ 8 calls. No row id in the API → id = sha256(title|agency|start).
const BUSANJOB = "https://apis.data.go.kr/6260000/BusanJobOpnngInfoService/getJobOpnngInfo";
export const BUSANJOB_TASKS = [["busanjob", "all", 1], ["busanjob", "all", 2]];
export const BUSANJOB_ROWS = 75; // 2 pages × 75 = source cap 150
export function busanJobUrl(key, page = 1) {
  const q = new URLSearchParams({ serviceKey: key, pageNo: String(page), numOfRows: String(BUSANJOB_ROWS), resultType: "json" });
  return `${BUSANJOB}?${q}`;
}
/** Busan services answer either {response:{header,body}} or {getJobOpnngInfo:{header,item:[…]}}. */
export function busanJobItems(d) {
  const b = d?.getJobOpnngInfo || d?.response?.body || d?.response || {};
  const hdr = d?.getJobOpnngInfo?.header || d?.response?.header || b?.header || {};
  const it = b?.item ?? b?.items?.item ?? b?.items;
  return { code: String(hdr.resultCode ?? ""), msg: hdr.resultMsg || "", items: !it ? [] : Array.isArray(it) ? it : [it] };
}
const dashYmd = (s) => { const m = String(s || "").match(/(\d{4})[-.]?(\d{2})[-.]?(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
/** Postings still open (접수끝 ≥ today), result notices (합격자/결과) dropped; kind job or intern (makeListing detects 인턴). */
export function parseBusanJobs(d, { now = Date.now() } = {}, hash) {
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  return busanJobItems(d).items.filter((j) => j.title && !/합격자|결과\s*(발표|공고)|면접\s*대상자|서류\s*전형\s*합격/.test(j.title))
    .filter((j) => { const e = dashYmd(j.reqDate_e); return !e || e >= today; })
    .map((j) => {
      const start = dashYmd(j.reqDate_s), end = dashYmd(j.reqDate_e);
      const region = String(j.workregiontxt || "").trim();
      const r = makeListing({ source: "busanjob", extId: hash(`${j.title}|${j.recruitAgencyName || ""}|${start || ""}`).slice(0, 24), title: String(j.title).trim(),
        company: j.recruitAgencyName || j.mngName || null, place: /부산/.test(region) ? region : `부산 ${region}`.trim(), kind: "job",
        category: j.bunya, tags: j.workDate_nm, body: String(j.content || "").slice(0, 1500),
        url: `https://www.busanjob.net/`, lang: "ko", deadline: end, apply: j.reqType_nm ? `busanjob:${String(j.reqType_nm).slice(0, 20)}` : "busanjob" });
      if (!r.prov) { const p = province("busan"); Object.assign(r, { prov: "busan", place: p.en, place_ko: p.ko }); }
      r.posted = start;
      // Public-sector posts usually need Korean nationality unless stated otherwise; keep neutral but say so on the card.
      if (!r.visa_line) r.visa_line = "Busan public sector · check nationality/visa rules in the notice";
      return r;
    });
}

/** Fetch one page; auth / not-yet-synced key errors are a graceful no-op ([] + reason) so the cron never breaks.
 *  Change check: page body hash in kv `busanjob:h:<page>` — identical page → no upserts at all (0 D1 writes). */
export async function runBusanJobs(key, page, { fetchImpl = fetch, now = Date.now(), store = null } = {}) {
  const res = await fetchImpl(busanJobUrl(key, page), { headers: { "user-agent": UA, accept: "application/json" } });
  const text = await res.text();
  if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_KEY_IS_NULL|PERMISSION_DENIED|UNREGISTERED|SERVICE ERROR/i.test(text) || res.status === 401 || res.status === 403) {
    const e = new Error("busanjob: key not active yet (auth error)"); e.noop = true; throw e;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let d; try { d = JSON.parse(text); } catch { throw new Error(`not JSON (${text.slice(0, 60).replace(/serviceKey=[^&\s]+/gi, "serviceKey=…")})`); }
  const { code, msg } = busanJobItems(d);
  if (code && !["00", "0", "0000", "NORMAL_CODE"].includes(code)) throw new Error(`API ${code}: ${msg}`.slice(0, 120));
  const h = sha256hex(text).slice(0, 16);
  if (store) { const prev = await store.kvGet(`busanjob:h:${page}`); if (prev === h) return Object.assign([], { unchanged: true }); }
  const rows = parseBusanJobs(d, { now }, sha256hex);
  if (store) await store.kvSet(`busanjob:h:${page}`, h);
  return rows;
}

// ------------------------------------------------------------------ 재정경제부_공공기관 채용정보 조회서비스 (ALIO, data.go.kr 15125273)
// apis.data.go.kr/1051000/recruitment/list.do — ~370 public institutions. Dev quota 1,000/day; 2 pages × ~4 cycles/day ≈ 8 calls.
const ALIO = "https://apis.data.go.kr/1051000/recruitment/list.do";
export const ALIO_TASKS = [["alio", "ongoing", 1], ["alio", "ongoing", 2]];
export const ALIO_ROWS = 75;
export function alioUrl(key, page = 1) {
  const q = new URLSearchParams({ serviceKey: key, pageNo: String(page), page: String(page), numOfRows: String(ALIO_ROWS), resultType: "json", ongoingYn: "Y" });
  return `${ALIO}?${q}`;
}
export function alioItems(d) {
  const b = d?.response?.body || d || {};
  const it = b.result ?? b.items?.item ?? b.items ?? d?.result;
  return { code: String(d?.resultCode ?? d?.response?.header?.resultCode ?? ""), msg: d?.resultMsg || d?.response?.header?.resultMsg || "", items: !it ? [] : Array.isArray(it) ? it : [it] };
}
const FOREIGN_OK = /외국인\s*(지원\s*)?(가능|포함|우대|채용)|국적\s*(무관|제한\s*없)|foreign(er)?s?\s+(welcome|eligible)/i;
const KOREAN_ONLY = /대한민국\s*국적|국적을\s*가진|외국인\s*(지원\s*)?불가|국가공무원법\s*제33조|결격사유/;
/** Open postings (ongoingYn Y or end ≥ today); first work region decides province; nationality note from 지원자격. */
export function parseAlio(d, { now = Date.now() } = {}) {
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  return alioItems(d).items.filter((j) => j.recrutPblntSn && j.recrutPbancTtl)
    .filter((j) => { const e = dashYmd(j.pbancEndYmd); return String(j.ongoingYn || "Y") === "Y" && (!e || e >= today); })
    .map((j) => {
      const regions = String(j.workRgnNmLst || "").split(/[,·]/).map((s) => s.trim()).filter(Boolean);
      const qual = `${j.aplyQlfcCn || ""} ${j.disqlfcRsn || ""} ${j.prefCn || ""}`;
      const fOk = FOREIGN_OK.test(qual), kOnly = !fOk && KOREAN_ONLY.test(qual);
      const r = makeListing({ source: "alio", extId: String(j.recrutPblntSn), title: String(j.recrutPbancTtl).trim(), company: j.instNm,
        place: regions.length === 1 ? regions[0] : "", kind: /인턴/.test(`${j.hireTypeNmLst || ""} ${j.recrutPbancTtl}`) ? "intern" : "job",
        category: j.ncsCdNmLst, tags: j.hireTypeNmLst, body: String(qual).slice(0, 1500),
        url: /^https?:\/\//.test(j.srcUrl || "") ? j.srcUrl : `https://job.alio.go.kr/recruitview.do?idx=${j.recrutPblntSn}`,
        lang: "ko", deadline: dashYmd(j.pbancEndYmd), apply: "alio", foreigner: fOk ? 1 : null });
      r.posted = dashYmd(j.pbancBgngYmd);
      r.visa_line = (fOk ? "ALIO: foreigners may apply (see notice)" : kOnly ? "ALIO: Korean nationality likely required" : "ALIO public institution · check nationality rules")
        + (regions.length > 1 ? ` · ${regions.slice(0, 3).join(", ")}` : "");
      if (kOnly) r.flag = r.flag || "no_foreigners";
      return r;
    })
    .sort((a, b) => (b.foreigner || 0) - (a.foreigner || 0));
}
export async function runAlio(key, page, { fetchImpl = fetch, now = Date.now(), store = null } = {}) {
  const res = await fetchImpl(alioUrl(key, page), { headers: { "user-agent": UA, accept: "application/json" } });
  const text = await res.text();
  if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_KEY_IS_NULL|PERMISSION_DENIED|UNREGISTERED|SERVICE ERROR/i.test(text) || res.status === 401 || res.status === 403) {
    const e = new Error("alio: key not active yet (auth error)"); e.noop = true; throw e;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let d; try { d = JSON.parse(text); } catch { throw new Error(`not JSON (${text.slice(0, 60).replace(/serviceKey=[^&\s]+/gi, "serviceKey=…")})`); }
  const { code, msg } = alioItems(d);
  if (code && !["00", "0", "200", "0000"].includes(code)) throw new Error(`API ${code}: ${msg}`.slice(0, 120));
  const h = sha256hex(text).slice(0, 16);
  if (store) { const prev = await store.kvGet(`alio:h:${page}`); if (prev === h) return Object.assign([], { unchanged: true }); }
  const rows = parseAlio(d, { now });
  if (store) await store.kvSet(`alio:h:${page}`, h);
  return rows;
}
