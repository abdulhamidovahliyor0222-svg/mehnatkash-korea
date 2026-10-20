// 고용24/워크넷 채용정보 Open API (data.go.kr 3038225, LINK → work24.go.kr). FEATURE FLAG: runs only when
// WORK24_OPENAPI_ENABLED="true" (set after a live key test). Key: WORK24_API_KEY, else DATA_GO_KR_KEY.
// License KOGL Type 4 (출처표시, 상업적 이용금지, 변경금지): we keep title/company/pay verbatim (whitespace/entities trimmed only),
// link every card to the original wantedInfoUrl, label the source "고용24 Work24 (출처: 한국고용정보원)", and never translate titles.
import { makeListing, UA } from "./common.js";
import { sha256hex } from "../core/jobid.js";

export const W24_TASKS = [["work24api", "list", 1], ["work24api", "list", 2]];
export const W24_ROWS = 75;
export const w24Enabled = (env) => env.WORK24_OPENAPI_ENABLED === "true" && !!(env.WORK24_API_KEY || env.DATA_GO_KR_KEY);
export function w24Url(key, page = 1) {
  const q = new URLSearchParams({ authKey: key, callTp: "L", returnType: "XML", startPage: String(page), display: String(W24_ROWS), sortOrderBy: "DESC" });
  return `https://www.work24.go.kr/cm/openApi/call/wk/callOpenApiSvcInfo210L01.do?${q}`;
}
const dec = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const tag = (s, n) => dec((s.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) || [])[1]);
const ymd = (s) => { const m = String(s || "").match(/^(\d{2,4})-(\d{2})-(\d{2})/); return m ? `${m[1].length === 2 ? `20${m[1]}` : m[1]}-${m[2]}-${m[3]}` : null; };

export function parseW24(xml, { now = Date.now() } = {}) {
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  return String(xml).split("<wanted>").slice(1).map((w) => ({ w, end: ymd(tag(w, "closeDt")) }))
    .filter(({ w, end }) => tag(w, "wantedAuthNo") && tag(w, "title") && (!end || end >= today))
    .map(({ w, end }) => {
      const r = makeListing({ source: "work24api", extId: tag(w, "wantedAuthNo"), title: tag(w, "title"), company: tag(w, "company"),
        place: tag(w, "region"), pay: `${tag(w, "salTpNm")} ${tag(w, "sal")}`.trim(), tags: `${tag(w, "holidayTpNm")} ${tag(w, "career")}`,
        url: tag(w, "wantedInfoUrl") || tag(w, "wantedMobileInfoUrl"), lang: "ko", deadline: end, apply: "see_post" });
      r.posted = ymd(tag(w, "regDt"));
      return r;
    }).filter((r) => /^https?:\/\//.test(r.url));
}

export async function runW24(env, page, { fetchImpl = fetch, store = null, now = Date.now() } = {}) {
  const key = env.WORK24_API_KEY || env.DATA_GO_KR_KEY;
  const res = await fetchImpl(w24Url(key, page), { headers: { "user-agent": UA } });
  const xml = await res.text();
  if (res.status === 401 || res.status === 403 || (!/<wanted>/.test(xml) && /인증|authKey|messageCd|SERVICE_KEY|<error>/i.test(xml))) {
    const e = new Error("work24api: key not accepted (auth error)"); e.noop = true; throw e;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const h = sha256hex(xml).slice(0, 16);
  if (store) { if ((await store.kvGet(`w24:h:${page}`)) === h) return Object.assign([], { unchanged: true }); }
  const rows = parseW24(xml, { now });
  if (store) await store.kvSet(`w24:h:${page}`, h);
  return rows;
}
