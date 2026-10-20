import { classify, isIntern, isVolunteer, empType, parsePay, visasIn, sponsorsVisa, koreanLevel, langsIn, genderReq, ageReq, eduReq, foreignerBlock, discriminatory, foreignerOkLine, otherLangsRequired, dedupeKey, belowMinWage } from "../classify.js";
import { MIN_WAGE } from "../config.js";
import { resolvePlace, DISTRICTS, province } from "../geo.js";

export const UA = "Mozilla/5.0 (compatible; MehnatkashKoreaBot/1.0; +https://t.me/mehnatkash_korea_bot)";

/** Polite fetch: custom UA (Cloudflare/sites block default UAs), timeout, text only. */
export async function getText(url, { fetchImpl = fetch, timeoutMs = 25000, maxBytes = 1_500_000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { "user-agent": UA, "accept-language": "ko,en;q=0.8" }, signal: ctl.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  } finally { clearTimeout(timer); }
}

/** Category from title (+ board category); the company name ("CU 평택점", "롯데리아 …") only as a fallback. */
function catOf(r) {
  const c = classify(`${r.title} ${r.category || ""}`);
  if (c !== "other" || !r.company) return c;
  const byCompany = classify(String(r.company).replace(/개발|건설|산업|기업|테크|엔지니어링/g, " "));
  return byCompany;
}
/** District of `prov` whose name (without 시/군/구, ≥2 chars) appears in the text. Longest match wins. */
export function districtFromText(prov, text) {
  const t = String(text || "");
  let best = null, len = 0;
  for (const d of DISTRICTS) {
    if (d.p !== prov || d.city) continue;
    for (const name of [d.ko.split(" ").pop(), d.ko.split(" ")[0]]) {
      const base = name.replace(/(특별자치시|시|군|구)$/, "");
      if (base.length >= 2 && t.includes(base) && base.length > len) { best = d; len = base.length; }
    }
  }
  if (!best) return null;
  const p = province(prov);
  return { prov, code: best.c, lat: best.lat, lng: best.lng, label: `${p.en} ${best.en}`, label_ko: `${p.ko} ${best.ko}` };
}

/** Normalise one raw posting into a D1 listing row. */
export function makeListing(r) {
  const blob = [r.title, r.category, r.tags, r.body].filter(Boolean).join(" \n ");
  let place = resolvePlace(r.place || "");
  // Board gave only the province ("서울 전체")? Look for a district name in the title/company ("롯데리아 용산역사점").
  if (place?.prov && !place.code) place = districtFromText(place.prov, `${r.title || ""} ${r.company || ""}`) || place;
  const pay = parsePay(r.pay || "");
  // Monthly pay for a short-hour contract ("월 193만원, 주 31시간"): per-hour estimate from the stated weekly hours.
  const wkH = (String(r.shift || r.tags || "").match(/주\s?(\d{1,2})\s?시간/) || [])[1];
  if (pay.unit === "month" && pay.min && wkH && +wkH > 0 && +wkH < 40) pay.hourly = Math.round(pay.min / (+wkH * 4.345));
  const visas = [...new Set([...(r.visas || []), ...visasIn(blob)])];
  let kind = r.kind || "job";
  if (kind === "job" && isIntern(`${r.title} ${r.category || ""}`)) kind = "intern";
  if (kind === "job" && isVolunteer(`${r.title} ${r.category || ""}`)) kind = "volunteer";
  const [ageMin, ageMax] = ageReq(blob);
  const block = foreignerBlock(blob);
  const visasOnly = block?.visasOnly || null;
  const emp = r.emp || empType(`${r.title} ${r.pay || ""} ${r.tags || ""}`, kind === "intern" ? "intern" : null);
  // Monthly/annual pay is only comparable to the full-time floor; part-time monthly pay can legally be lower.
  // Hourly pay below the minimum is unambiguous. Monthly/annual only when clearly full-time (정규직 / 주 40시간 / 8시간)
  // and more than 10% under the floor (short-hour contracts can legally pay less per month). Daily pay is skipped
  // (shift length unknown). Implausible amounts (e.g. "Annual salary: 3,500 KRW") are data errors, not flags.
  const ft = /정규직|주\s?40\s?시간|주\s?5일[^\n]{0,20}8\s?시간|full[- ]?time/i.test(blob) && !/일\s?[1-7]\s?시간|주\s?[1-3]\d\s?시간|파트|part[- ]?time/i.test(blob);
  const plausible = pay.min && ((pay.unit === "hour" && pay.min >= 3000) || (pay.unit === "month" && pay.min >= 500000) || (pay.unit === "year" && pay.min >= 6000000));
  const lowPay = plausible && (pay.unit === "hour" ? belowMinWage(pay, MIN_WAGE)
    : (pay.unit === "month" || pay.unit === "year") && ft && kind === "job" && pay.min < (pay.unit === "month" ? MIN_WAGE.monthly : MIN_WAGE.monthly * 12) * 0.9);
  return {
    id: `${r.source}:${r.extId}`,
    source: r.source,
    kind,
    cat: r.cat || catOf(r),
    title: String(r.title || "").slice(0, 200),
    company: String(r.company || "").slice(0, 100) || null,
    place: place ? place.label : (r.place || null),
    place_ko: place ? place.label_ko : null,
    prov: place?.prov || null,
    // Only a real district gives a distance; a province centroid would show a fake "📏 2 km" (matched by province instead).
    lat: place?.code ? place.lat : null,
    lng: place?.code ? place.lng : null,
    pay_text: pay.text || null,
    pay_hourly: pay.hourly,
    emp,
    lang: r.lang || "ko",
    langs: JSON.stringify([...new Set([...(r.langs || []), ...langsIn(blob), ...otherLangsRequired(blob)])]),
    korean: r.korean ?? koreanLevel(blob),
    visas: JSON.stringify(visasOnly ? [...new Set([...visas, ...visasOnly])] : visas),
    sponsor: sponsorsVisa(blob) || visas.some((v) => r.sponsorVisas?.includes(v)) ? 1 : 0,
    foreigner: r.foreigner ?? null,
    gender: genderReq(blob),
    age_min: ageMin, age_max: ageMax,
    edu: r.edu ?? eduReq(blob),
    deadline: r.deadline || null,
    url: r.url,
    posted: r.posted || null,
    visa_line: r.visa_line || foreignerOkLine(blob),
    apply: r.apply || null,
    shift: r.shift ? String(r.shift).slice(0, 80) : null,
    dkey: dedupeKey(r.title, r.company, place?.prov),
    flag: block?.reason === "no_foreigners" ? "no_foreigners" : discriminatory(blob) || (lowPay ? "below_min_wage" : null),
    visa_only: visasOnly ? 1 : 0,
  };
}
