// Location helpers: province/district lookup (Korean or English text), centroids, haversine distance.
import { PROVINCES, DISTRICTS } from "./geo_data.js";
export { PROVINCES, DISTRICTS };

const PROV_BY_KEY = Object.fromEntries(PROVINCES.map((p) => [p.k, p]));
export const province = (k) => PROV_BY_KEY[k] || null;
export const districtByCode = (c) => DISTRICTS.find((d) => d.c === c) || null;

/** UI list of districts for a province (split cities shown as their gu, plus the whole-city entry). */
export function districtsOf(provKey) {
  return DISTRICTS.filter((d) => d.p === provKey).sort((a, b) => a.en.localeCompare(b.en));
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v === null || v === undefined || Number.isNaN(+v))) return null;
  const R = 6371, r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function nearestDistrict(lat, lng) {
  let best = null, bd = Infinity;
  for (const d of DISTRICTS) {
    if (d.city) continue;
    const k = haversineKm(lat, lng, d.lat, d.lng);
    if (k < bd) { bd = k; best = d; }
  }
  return best;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[\s,·.()-]+/g, "");
const PROV_ALIASES = [];
for (const p of PROVINCES) for (const a of [p.ko, p.en, ...p.aliases]) PROV_ALIASES.push([norm(a), p.k]);
PROV_ALIASES.sort((a, b) => b[0].length - a[0].length);
// Extra English spellings seen on job boards
const EXTRA = { "jeollanam": "jeonnam", "jeollabuk": "jeonbuk", "gyeongsangnam": "gyeongnam", "gyeongsangbuk": "gyeongbuk",
  "chungcheongnam": "chungnam", "chungcheongbuk": "chungbuk", "jeonnam": "jeonnam", "jeonbuk": "jeonbuk", "jejudo": "jeju" };

/** Find province key at the start of / anywhere in a free-text address. */
export function findProvince(text) {
  const t = norm(text);
  if (!t) return null;
  for (const [a, k] of PROV_ALIASES) if (a && t.startsWith(a)) return k;
  for (const [a, k] of Object.entries(EXTRA)) if (t.startsWith(a)) return k;
  for (const [a, k] of PROV_ALIASES) if (a.length >= 4 && t.includes(a)) return k;
  return null;
}

/**
 * Resolve "부산광역시 서구 원양로", "Gyeonggi Siheung-si", "Ulsan Ulju-gun", "경기 수원시 영통구" to
 * { prov, code, lat, lng, label }. Falls back to the province centroid.
 */
// Gwangju + Jeonnam merged into 전남광주통합특별시 (2026): gu-level districts are ex-Gwangju, si/gun ex-Jeonnam.
const MERGED_JG = /^(전남광주통합특별시|전남광주특별시|전남광주)\s*/;
export function resolvePlace(text) {
  let raw = String(text || "").trim();
  if (!raw) return null;
  let prov, cands;
  if (MERGED_JG.test(raw)) {
    raw = raw.replace(MERGED_JG, "");
    cands = DISTRICTS.filter((d) => d.p === "gwangju" || d.p === "jeonnam");
    const tok = raw.split(/[\s,]+/)[0] || "";
    prov = /구$/.test(tok) ? "gwangju" : /(시|군)$/.test(tok) ? "jeonnam" : "gwangju";
    const hit = cands.find((d) => d.ko === tok && !(d.p === "jeonnam" && /구$/.test(tok)));
    if (hit) { const p = province(hit.p); return { prov: hit.p, code: hit.c, lat: hit.lat, lng: hit.lng, label: `${p.en} ${hit.en}`, label_ko: `${p.ko} ${hit.ko}` }; }
    const p = province(prov); return { prov, code: null, lat: p.lat, lng: p.lng, label: p.en, label_ko: p.ko };
  }
  prov = findProvince(raw);
  cands = prov ? DISTRICTS.filter((d) => d.p === prov) : DISTRICTS;
  const t = norm(raw);
  let best = null, bestLen = 0;
  for (const d of cands) {
    const keys = [d.ko, d.en, d.en.replace(/-(si|gun|gu)\b/gi, "")];
    // Korean: match "서구" as a whole token, not inside "강서구"
    const ko = d.ko.split(" ");
    const tokens = raw.split(/[\s,]+/);
    let hit = 0;
    if (ko.length === 2 ? raw.replace(/\s+/g, "").includes(d.ko.replace(/\s+/g, "")) : tokens.includes(d.ko)) hit = d.ko.length + 10;
    for (const k of keys.slice(1)) {
      const nk = norm(k);
      if (nk.length >= 4 && t.includes(nk)) hit = Math.max(hit, nk.length);
    }
    if (hit > bestLen) { best = d; bestLen = hit; }
  }
  // Prefer a gu of a split city if the text names both ("수원시 영통구") — handled by length above.
  if (best && (!prov || best.p === prov)) {
    const p = province(best.p);
    return { prov: best.p, code: best.c, lat: best.lat, lng: best.lng, label: `${p.en} ${best.en}`, label_ko: `${p.ko} ${best.ko}` };
  }
  if (prov) { const p = province(prov); return { prov, code: null, lat: p.lat, lng: p.lng, label: p.en, label_ko: p.ko }; }
  return null;
}
