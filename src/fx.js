// Exchange rates for the home carousel + top tag (owner request 2026-10-21 02:07 KST).
// Naver Finance was requested, but finance.naver.com/robots.txt is "Disallow: /" → not fetched.
// Official sources, fetched server-side ≤ once per FX_EVERY_MS (cron), cached in kv "fx:data" (1 D1 write per refresh):
//   CBU (cbu.uz JSON): UZS, TJS, TMT, RUB, + KRW (low precision, fallback) · NBK (nationalbank.kz RSS): KZT, KRW → USD/KRW cross
//   NBKR (nbkr.kg daily XML): KGS · ECB (eurofxref-daily) for USD/KRW when reachable (higher precision), else NBK cross.
// Every value = units of currency per 1 USD; per-KRW figures are crosses via USD. Failures keep the last cached value.
export const FX_EVERY_MS = 60 * 60e3;
export const FX_CODES = ["USD", "UZS", "KZT", "KGS", "TJS", "TMT", "RUB"];
const UA = { "user-agent": "MehnatkashKoreaBot/1.0 (+https://t.me/mehnatkash_korea_bot)" };
const num = (s) => parseFloat(String(s).replace(/\s/g, "").replace(",", "."));
const ddmm = (d) => { const k = new Date(d + 9 * 3600e3); return `${String(k.getUTCDate()).padStart(2, "0")}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${k.getUTCFullYear()}`; };
export function parseCbu(j) {
  const m = Object.fromEntries((Array.isArray(j) ? j : []).map((r) => [r.Ccy, { v: num(r.Rate) / num(r.Nominal || 1), d: num(r.Diff) / num(r.Nominal || 1), date: r.Date }]));
  return m.USD ? m : null;
}
export function parseNbk(xml) {
  const out = {}; const re = /<item>([\s\S]*?)<\/item>/g; let x;
  while ((x = re.exec(xml))) { const g = (n) => (x[1].match(new RegExp(`<${n}>([^<]*)</${n}>`)) || [])[1]; const q = num(g("quant") || 1); if (g("title")) out[g("title").trim()] = { v: num(g("description")) / q, d: num(g("change") || 0) / q }; }
  const date = (xml.match(/<date>([^<]+)<\/date>/) || [])[1];
  return out.USD ? { ...out, date } : null;
}
export function parseNbkr(xml) {
  const date = (xml.match(/Date="([^"]+)"/) || [])[1], out = {}; const re = /ISOCode="(\w+)">\s*<Nominal>([^<]+)<\/Nominal>\s*<Value>([^<]+)<\/Value>/g; let x;
  while ((x = re.exec(xml))) out[x[1]] = num(x[3]) / num(x[2]);
  return out.USD ? { ...out, date } : null;
}
export function parseEcb(xml) {
  const date = (xml.match(/time=['"]([\d-]+)['"]/) || [])[1], g = (c) => num((xml.match(new RegExp(`currency=['"]${c}['"]\\s+rate=['"]([\\d.]+)`)) || [])[1]);
  const usd = g("USD"), krw = g("KRW");
  return usd && krw ? { krw_per_usd: krw / usd, date } : null;
}
/** Build {usd:{CODE: per-USD}, krw_usd, src:{CODE: label}, date:{CODE}} from whatever parsed; prev (last cached) fills gaps. */
export function combine({ cbu, nbk, nbkr, ecb }, prev = null) {
  const usd = {}, src = {}, date = {}, chg = {};
  let krw = null;
  if (ecb) { krw = ecb.krw_per_usd; src.USD = "ECB"; date.USD = ecb.date; }
  else if (nbk?.KRW) { krw = nbk.USD.v / nbk.KRW.v; src.USD = "NBK"; date.USD = nbk.date; chg.KRW_prev = (nbk.USD.v - nbk.USD.d) / (nbk.KRW.v - nbk.KRW.d); }
  else if (cbu?.KRW) { krw = cbu.USD.v / cbu.KRW.v; src.USD = "CBU"; date.USD = cbu.USD.date; }
  if (cbu) {
    usd.UZS = cbu.USD.v; src.UZS = "CBU"; date.UZS = cbu.USD.date; chg.UZS_prev = cbu.USD.v - cbu.USD.d;
    for (const c of ["TJS", "TMT", "RUB"]) if (cbu[c]) { usd[c] = cbu.USD.v / cbu[c].v; src[c] = "CBU"; date[c] = cbu[c].date; chg[c + "_prev"] = (cbu.USD.v - cbu.USD.d) / (cbu[c].v - cbu[c].d); }
  }
  if (nbk) { usd.KZT = nbk.USD.v; src.KZT = "NBK"; date.KZT = nbk.date; chg.KZT_prev = nbk.USD.v - nbk.USD.d; }
  if (nbkr) { usd.KGS = nbkr.USD; src.KGS = "NBKR"; date.KGS = nbkr.date; }
  for (const c of FX_CODES.slice(1)) if (usd[c] == null && prev?.usd?.[c] != null) { usd[c] = prev.usd[c]; src[c] = prev.src[c]; date[c] = prev.date[c]; }
  if (krw == null && prev?.krw_usd) { krw = prev.krw_usd; src.USD = prev.src.USD; date.USD = prev.date.USD; }
  return krw ? { krw_usd: krw, usd, src, date, seed: chg } : null;
}
/** Per-1000-KRW rates + daily % change (vs the previous day's snapshot in hist, else the source-reported diff). */
export function view(d, nowMs = Date.now()) {
  if (!d) return null;
  const k = d.krw_usd, rates = {};
  const prevDay = d.hist?.find((h) => h.day !== d.day);
  rates.USD = { v: 1000 / k, src: d.src.USD, date: d.date.USD };
  const pk = d.seed?.KRW_prev ?? prevDay?.krw_usd;
  if (pk) rates.USD.chg = (pk / k - 1) * 100;
  for (const c of FX_CODES.slice(1)) {
    if (d.usd[c] == null) continue;
    const r = { v: (1000 * d.usd[c]) / k, src: d.src[c], date: d.date[c] };
    const pu = d.seed?.[c + "_prev"] ?? prevDay?.usd?.[c];
    if (pk && pu) r.chg = (((d.usd[c] / k) / (pu / pk)) - 1) * 100;
    rates[c] = r;
  }
  const spark = (d.hist || []).filter((h) => h.krw_usd && h.usd?.UZS).map((h) => [h.day, (1000 * h.usd.UZS) / h.krw_usd]);
  return { ts: d.ts, stale: nowMs - d.ts > 6 * FX_EVERY_MS, krw_per_usd: k, uzs_per_usd: d.usd.UZS ?? null, rates, spark };
}
async function get(fetchImpl, url, kind) {
  const r = await fetchImpl(url, { headers: UA, cf: { cacheTtl: 1800 }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`http ${r.status}`);
  return kind === "json" ? r.json() : r.text();
}
export async function refreshFx(store, { fetchImpl = (...a) => fetch(...a), now = Date.now(), force = false } = {}) {
  const prev = await store.kvGet("fx:data");
  if (!force && prev && now - prev.ts < FX_EVERY_MS) return { skipped: "fresh" };
  const last = await store.kvGet("fx:try");
  if (!force && last && now - last < 15 * 60e3) return { skipped: "backoff" };
  const errs = {}, safe = async (k, p, parse) => { try { return parse(await p); } catch (e) { errs[k] = String(e?.message || e).slice(0, 60); return null; } };
  const [cbu, nbk, nbkr, ecb] = await Promise.all([
    safe("cbu", get(fetchImpl, "https://cbu.uz/uz/arkhiv-kursov-valyut/json/", "json"), parseCbu),
    safe("nbk", get(fetchImpl, `https://nationalbank.kz/rss/get_rates.cfm?fdate=${ddmm(now)}`), parseNbk),
    safe("nbkr", get(fetchImpl, "https://www.nbkr.kg/XML/daily.xml"), parseNbkr),
    safe("ecb", get(fetchImpl, "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"), parseEcb),
  ]);
  const c = combine({ cbu, nbk, nbkr, ecb }, prev);
  if (!c || !(cbu || nbk || nbkr || ecb)) { await store.kvSet("fx:try", now); return { ok: false, errs }; }
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  const hist = [...(prev?.hist || []).filter((h) => h.day !== day), { day, krw_usd: c.krw_usd, usd: { UZS: c.usd.UZS } }].slice(-14);
  const data = { ...c, ts: now, day, hist, errs };
  await store.kvSet("fx:data", data);
  return { ok: true, errs, n: Object.keys(c.usd).length };
}
