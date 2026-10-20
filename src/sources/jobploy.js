// JOBPLOY (jobploy.kr) — foreigner-focused job board. robots.txt allows /en/recruit*; we read the public list pages
// only (no login, no detail scraping), keep title/company/region/pay/deadline + link back, at a low rate.
import { textOf, parseDeadline } from "../classify.js";
import { getText, makeListing } from "./common.js";

const BASE = "https://www.jobploy.kr";
export const JOBPLOY_LISTS = {
  all: (p) => `${BASE}/en/recruit${p > 1 ? `?page=${p}` : ""}`,
  visa: (p) => `${BASE}/en/recruit/list/visa${p > 1 ? `?page=${p}` : ""}`,
  parttime: (p) => `${BASE}/en/recruit/list/parttime${p > 1 ? `?page=${p}` : ""}`,
};

export function parseJobployList(html, { list = "all", now = new Date() } = {}) {
  const out = [];
  const re = /<div class="item">\s*<a href="(https:\/\/www\.jobploy\.kr\/en\/recruit\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const [, url, body] = m;
    const company = textOf((body.match(/<span class="text-info">([\s\S]*?)<\/span>/) || [])[1]);
    const title = textOf((body.match(/<div class="title">([\s\S]*?)<\/div>/) || [])[1]);
    const tags = [...body.matchAll(/<span\b[^>]*class="[^"]*\btag\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map((t) => textOf(t[1])).filter(Boolean);
    if (!title) continue;
    let pay = null, place = null, category = null, deadline = null; const visas = [], extra = [];
    for (const t of tags) {
      if (/(hourly|salary|annual|daily|monthly|krw)/i.test(t)) pay = t;
      else if (/^deadline/i.test(t)) deadline = parseDeadline(t, now);
      else if (/sponsorship|visa/i.test(t)) { const v = t.match(/([DEFH])-?(\d{1,2})/i); if (v) visas.push(`${v[1].toUpperCase()}-${v[2]}`); extra.push(t); }
      else if (!place && /\b(seoul|busan|daegu|incheon|gwangju|daejeon|ulsan|sejong|gyeonggi|gangwon|chungbuk|chungnam|jeonbuk|jeonnam|gyeongbuk|gyeongnam|jeju|chungcheong|jeolla|gyeongsang)/i.test(t)) place = t;
      else if (!category) category = t.replace(/\s+and \+ ?\d+$/, "");
      else extra.push(t);
    }
    // Slug carries the region too: /en/recruit/manufacturing-gyeonggi-...-176158
    const slug = url.split("/").pop();
    const ext = (slug.match(/-(\d{5,})$/) || [])[1] || slug;
    out.push(makeListing({ source: "jobploy", extId: ext, title, company, place: place || slug.replace(/-/g, " "), pay, category,
      tags: extra.join(" "), deadline, visas, sponsorVisas: visas, url, lang: "en", foreigner: 1, apply: "online_jobploy",
      emp: list === "parttime" ? "part" : undefined }));
  }
  return out;
}

export async function fetchJobploy(list, page, opts = {}) {
  const html = await getText(JOBPLOY_LISTS[list](page), opts);
  return parseJobployList(html, { list, now: opts.now });
}
