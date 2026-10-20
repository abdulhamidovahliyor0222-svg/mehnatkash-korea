// Jobicy remote jobs (https://jobicy.com/api/jobs, no key). Terms (feed friendlyNotice): credit Jobicy with a link and send
// every apply button to the original job URL — we keep `url` = Jobicy job URL and show "Jobicy" as the source on every card.
// Cadence ~12 h per task (kv `jobicy:last:<geo>` gate) + page-hash change check; 2 tasks × 75 = 150 cap.
import { makeListing, UA } from "./common.js";
import { sha256hex } from "../core/jobid.js";

export const JOBICY_TASKS = [["jobicy", "apac", 1], ["jobicy", "anywhere", 1]];
export const JOBICY_ROWS = 75, JOBICY_EVERY_MS = 12 * 3600e3;
const OK_GEO = /anywhere|worldwide|apac|asia|korea|global/i;
export const jobicyUrl = (geo) => `https://jobicy.com/api/jobs?count=${JOBICY_ROWS}${geo === "apac" ? "&geo=apac" : ""}`;
const strip = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&hellip;/g, "…").replace(/&amp;/g, "&").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

export function parseJobicy(d) {
  return (d?.jobs || []).filter((j) => j.id && j.jobTitle && j.url && OK_GEO.test(j.jobGeo || "")).slice(0, JOBICY_ROWS).map((j) => {
    const type = (j.jobType || []).join(", ");
    const r = makeListing({ source: "jobicy", extId: String(j.id), title: strip(j.jobTitle), company: strip(j.companyName), place: "", kind: "job",
      category: (j.jobIndustry || []).map(strip).join(", "), tags: type, body: strip(j.jobExcerpt).slice(0, 600), url: j.url, lang: "en",
      apply: "jobicy", emp: /part/i.test(type) ? "part" : /full/i.test(type) ? "full" : null });
    r.place = `Remote · ${strip(j.jobGeo)}`.slice(0, 60); r.place_ko = "원격"; r.prov = null; r.lat = null; r.lng = null;
    r.cat = "remote"; r.posted = String(j.pubDate || "").slice(0, 10) || null;
    r.visa_line = "🌐 Remote (via Jobicy) · your visa work rules still apply — D-2/D-4 need a permit";
    return r;
  });
}

export async function runJobicy(geo, { fetchImpl = fetch, store = null, now = Date.now() } = {}) {
  if (store) { const last = await store.kvGet(`jobicy:last:${geo}`); if (last && now - last < JOBICY_EVERY_MS) return Object.assign([], { unchanged: true, skipped: "cadence" }); }
  const res = await fetchImpl(jobicyUrl(geo), { headers: { "user-agent": UA, accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const d = JSON.parse(text);
  const h = sha256hex(JSON.stringify((d.jobs || []).map((j) => j.id))).slice(0, 16);
  if (store) {
    await store.kvSet(`jobicy:last:${geo}`, now);
    if ((await store.kvGet(`jobicy:h:${geo}`)) === h) return Object.assign([], { unchanged: true });
    await store.kvSet(`jobicy:h:${geo}`, h);
  }
  return parseJobicy(d);
}
