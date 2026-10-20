// 고용24 (Work24, Ministry of Employment and Labor) public job search pages. robots.txt allows /wk/a/b/1200.
// Government-published postings; we read one result page per region at a low rate and link back to the official page.
// With WORK24_API_KEY set, prefer the official Open API (see keyed.js) — same rows, no HTML.
import { textOf } from "../classify.js";
import { getText, makeListing } from "./common.js";

// 12000 = 전남광주통합특별시 (Gwangju + Jeonnam merged in 2026; 29000/46000 return almost nothing now).
export const WORK24_REGIONS = {
  seoul: "11000", busan: "26000", daegu: "27000", incheon: "28000", gwangju: "12000", daejeon: "30000", ulsan: "31000",
  sejong: "36110", gyeonggi: "41000", gangwon: "51000", chungbuk: "43000", chungnam: "44000", jeonbuk: "52000",
  gyeongbuk: "47000", gyeongnam: "48000", jeju: "50000",
};
const BASE = "https://www.work24.go.kr";
export function work24Url({ region, keyword, count = 50, page = 1 } = {}) {
  const q = new URLSearchParams({ resultCnt: String(count), pageIndex: String(page), sortField: "DATE", sortOrderBy: "DESC" });
  if (region) q.set("region", region);
  if (keyword) q.set("srcKeyword", keyword);
  return `${BASE}/wk/a/b/1200/retriveDtlEmpSrchList.do?${q}`;
}

export function parseWork24(html, { kind } = {}) {
  const out = [];
  const start = html.indexOf('<tr id="list');
  if (start < 0) return out;
  const end = html.indexOf("</tbody>", start);
  const body = html.slice(start, end > 0 ? end : undefined);
  for (const row of body.split(/<tr id="list\d+">/).slice(1)) {
    const a = row.match(/href="(\/wk\/a\/b\/1500\/empDetailAuthView\.do\?wantedAuthNo=([^&"]+)[^"]*)"[\s\S]*?>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const url = BASE + a[1].replace(/&amp;/g, "&");
    const title = textOf(a[3]);
    const company = textOf((row.match(/class="cp_name[^"]*"[^>]*>([\s\S]*?)<\/a>/) || [])[1]);
    const li = (c) => textOf((row.match(new RegExp(`<li class="${c}">([\\s\\S]*?)<\\/li>`)) || [])[1]);
    const pay = li("dollar").replace(/\s*원\s*/g, "원 ").trim();
    const member = li("member"), time = li("time"), site = li("site");
    const posted = (row.match(/등록일\s*:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    const apply = /고용24 입사지원 가능/.test(row) ? "online_work24" : "see_post";
    const deadline = (row.match(/마감일\s*:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    out.push(makeListing({ source: "work24", extId: a[2], title, company, place: site, pay, tags: `${member} ${time}`,
      body: `${member} ${time}`, deadline, url, lang: "ko", kind, posted, apply, shift: time }));
  }
  return out;
}

export async function fetchWork24(params, opts = {}) {
  const html = await getText(work24Url(params), { ...opts, timeoutMs: 45000, maxBytes: 3_000_000 });
  return parseWork24(html, { kind: params.kind });
}
