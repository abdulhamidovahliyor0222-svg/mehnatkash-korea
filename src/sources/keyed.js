// Sources that need an API key from Ali. Each activates only when its secret exists; otherwise it is reported as
// "needs key" in /health?deep and the README. Endpoints follow the providers' public docs.
import { makeListing } from "./common.js";
import { UA } from "./common.js";
import { WORK24_REGIONS } from "./work24.js";

export const KEYED = {
  work24api: { secret: "WORK24_API_KEY", how: "고용24 Open API authKey (https://www.work24.go.kr → 오픈API 신청: 채용정보)" },
  saramin: { secret: "SARAMIN_API_KEY", how: "Saramin Open API access-key (https://oapi.saramin.co.kr) — also covers KoMate listings via the same group" },
  vol1365: { secret: "DATA_GO_KR_KEY", how: "data.go.kr serviceKey for 행정안전부 1365 자원봉사 봉사정보 조회 API" },
  tour: { secret: "DATA_GO_KR_KEY", how: "data.go.kr serviceKey for 한국관광공사 TourAPI (festivals/events)" },
};
export const keyStatus = (env) => Object.fromEntries(Object.entries(KEYED).map(([k, v]) => [k, env[v.secret] ? "active" : "needs_key"]));

export function keyedTasks(env) {
  const out = [];
  if (env.SARAMIN_API_KEY) out.push(["saramin", "foreigner", 1], ["saramin", "intern", 1]);
  return out;
}

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { "user-agent": UA, accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

export async function runKeyed(env, [src, arg], { fetchImpl = fetch } = {}) {
  if (src === "saramin") {
    const q = new URLSearchParams({ "access-key": env.SARAMIN_API_KEY, keywords: arg === "intern" ? "인턴 외국인" : "외국인", count: "110", sort: "pd", fields: "posting-date,expiration-date,count" });
    const d = await getJson(`https://oapi.saramin.co.kr/job-search?${q}`, fetchImpl);
    return (d.jobs?.job || []).map((j) => makeListing({ source: "saramin", extId: j.id, title: j.position?.title, company: j.company?.detail?.name,
      place: (j.position?.location?.name || "").replace(/&gt;/g, " "), pay: j.salary?.name, category: j.position?.industry?.name,
      tags: `${j.position?.["job-type"]?.name || ""} ${j.position?.["experience-level"]?.name || ""}`, url: j.url, lang: "ko",
      deadline: j["expiration-timestamp"] ? new Date(+j["expiration-timestamp"] * 1000 + 9 * 3600e3).toISOString().slice(0, 10) : null,
      posted: j["posting-timestamp"] ? new Date(+j["posting-timestamp"] * 1000 + 9 * 3600e3).toISOString().slice(0, 10) : null,
      kind: arg === "intern" ? "intern" : "job", apply: "see_post" }));
  }
  if (src === "vol1365") {
    const q = new URLSearchParams({ serviceKey: env.DATA_GO_KR_KEY, numOfRows: "100", pageNo: "1", _type: "json" });
    const d = await getJson(`https://apis.data.go.kr/1383000/vltrInfo/getVltrSearchWordList?${q}`, fetchImpl).catch(() => null);
    const items = d?.response?.body?.items?.item || [];
    return (Array.isArray(items) ? items : [items]).map((v) => makeListing({ source: "v1365", extId: v.progrmRegistNo, title: v.progrmSj, company: v.nanmmbyNm,
      place: v.actPlace || "", url: `https://www.1365.go.kr/vols/1572247904127/partcptn/timeCptn.do?type=show&progrmRegistNo=${v.progrmRegistNo}`,
      kind: "volunteer", lang: "ko", deadline: v.noticeEndde ? `${String(v.noticeEndde).slice(0, 4)}-${String(v.noticeEndde).slice(4, 6)}-${String(v.noticeEndde).slice(6, 8)}` : null, apply: "see_post" }));
  }
  if (src === "work24api") {
    // 고용24 채용정보 Open API (XML). Parsed loosely; region filter left to the ranking step.
    const q = new URLSearchParams({ authKey: env.WORK24_API_KEY, callTp: "L", returnType: "XML", startPage: "1", display: "100" });
    const res = await fetchImpl(`https://www.work24.go.kr/cm/openApi/call/wk/callOpenApiSvcInfo210L01.do?${q}`, { headers: { "user-agent": UA } });
    const xml = await res.text();
    const tag = (s, n) => (s.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) || [])[1]?.trim() || "";
    return xml.split("<wanted>").slice(1).map((w) => makeListing({ source: "work24api", extId: tag(w, "wantedAuthNo"), title: tag(w, "title"), company: tag(w, "company"),
      place: tag(w, "region"), pay: `${tag(w, "salTpNm")} ${tag(w, "sal")}`, url: tag(w, "wantedInfoUrl") || tag(w, "wantedMobileInfoUrl"), lang: "ko",
      deadline: /^\d{2}-\d{2}-\d{2}$/.test(tag(w, "closeDt")) ? `20${tag(w, "closeDt")}` : null, apply: "see_post" }));
  }
  void WORK24_REGIONS;
  return [];
}
