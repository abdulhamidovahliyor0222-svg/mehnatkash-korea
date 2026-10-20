// K-HIRE (khire.co.kr, Albaheaven's foreigner job service). robots.txt allows /job/; list pages show per-posting
// visa + language fields ("지원 가능 비자"). We read the public regional list page only and link back.
import { textOf } from "../classify.js";
import { getText, makeListing } from "./common.js";

// 062 = 전남광주 (Gwangju + Jeonnam merged in 2026; 061 is now empty).
export const KHIRE_AREAS = { seoul: "02", gyeonggi: "031", incheon: "032", gangwon: "033", chungnam: "041", daejeon: "042", chungbuk: "043",
  sejong: "044", busan: "051", ulsan: "052", daegu: "053", gyeongbuk: "054", gyeongnam: "055", gwangju: "062", jeonbuk: "063", jeju: "064" };
const PROV_KO = { seoul: "서울", gyeonggi: "경기", incheon: "인천", gangwon: "강원", chungnam: "충남", daejeon: "대전", chungbuk: "충북", sejong: "세종",
  busan: "부산", ulsan: "울산", daegu: "대구", gyeongbuk: "경북", gyeongnam: "경남", jeonnam: "전남", gwangju: "전남광주", jeonbuk: "전북", jeju: "제주" };
const BASE = "https://www.khire.co.kr";
export const khireUrl = (prov, page = 1) => `${BASE}/job/area/MainLocal?viewtype=L&sidocd=${KHIREAREA(prov)}${page > 1 ? `&page=${page}` : ""}`;
function KHIREAREA(p) { return KHIRE_AREAS[p]; }

const LEVEL = { "능통": "fluent", "고급": "fluent", "중급": "good", "일상대화": "basic", "초급": "basic", "기초": "basic", "불필요": "none", "무관": "none" };

export function parseKhire(html, prov, { now = new Date() } = {}) {
  const out = [];
  const year = new Date(now.getTime() + 9 * 3600e3).getUTCFullYear();
  for (const row of html.split(/<tr class="[^"]*" data-imid='/).slice(1)) {
    const id = (row.match(/^(\d+)/) || [])[1];
    const company = textOf((row.match(/<span class='company'>([\s\S]*?)<\/span>/) || [])[1]);
    const title = textOf((row.match(/<span class='title'>([\s\S]*?)<\/span>/) || [])[1]);
    if (!id || !title) continue;
    const visaTxt = textOf((row.match(/job-foreign__visa'>([\s\S]*?)<\/span>/) || [])[1]);
    const levels = [...row.matchAll(/job-foreign__level-item'>([\s\S]*?)<\/span>/g)].map((m) => textOf(m[1])).filter((x) => x && x !== "확인 필요");
    const local = textOf((row.match(/<td class='local[^']*'[^>]*>([\s\S]*?)<\/td>/) || [])[1]);
    const time = textOf((row.match(/<td class='data'>([\s\S]*?)<\/td>/) || [])[1]);
    const payUnit = textOf((row.match(/payIcon[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
    const payNum = textOf((row.match(/<span class='number'>([\s\S]*?)<\/span>/) || [])[1]);
    const reg = (row.match(/regDate[^>]*>\s*(\d{1,2})\/(\d{1,2})/) || []);
    let korean = null; const langs = [];
    for (const l of levels) {
      const k = Object.keys(LEVEL).find((x) => l.includes(x));
      if (/한국어/.test(l) && k) korean = LEVEL[k];
      if (/영어/.test(l)) langs.push("en"); if (/러시아/.test(l)) langs.push("ru"); if (/중국/.test(l)) langs.push("zh"); if (/일본/.test(l)) langs.push("ja");
      if (!/[가-힣]+어/.test(l) && k) korean = LEVEL[k];
    }
    const visas = visaTxt && visaTxt !== "확인 필요" ? visaTxt.split(/[,\s/]+/).map((v) => v.toUpperCase().replace(/^([A-Z])(\d)/, "$1-$2")).filter((v) => /^[A-Z]-\d/.test(v)) : [];
    out.push({
      ...makeListing({ source: "khire", extId: id, title, company, place: `${PROV_KO[prov]} ${local}`, pay: `${payUnit} ${payNum}원`, tags: `${time} ${levels.join(" ")}`,
        body: `${visaTxt} ${levels.join(" ")}`, visas, url: `${BASE}/job/Detail?adid=${id}`, lang: "ko", korean, langs, foreigner: 1, apply: "online_khire", shift: time }),
      posted: reg[1] ? `${year}-${reg[1].padStart(2, "0")}-${reg[2].padStart(2, "0")}` : null,
      visa_line: visaTxt && visaTxt !== "확인 필요" ? `지원 가능 비자: ${visaTxt}` : null,
    });
  }
  return out;
}

export async function fetchKhire(prov, page = 1, opts = {}) {
  return parseKhire(await getText(khireUrl(prov, page), opts), prov, opts);
}
