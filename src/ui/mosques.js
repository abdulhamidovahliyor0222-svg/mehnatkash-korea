// "Masjidlar" bot section (admin-only until MINIAPP_PUBLIC): city list → one mosque/prayer room per message.
// Data: src/mosque_data.js (built from mosques.csv + vegukin + community leads). Name/address/type/status only.
import { MOSQUES, MOSQUE_CITIES } from "../mosque_data.js";
import { esc } from "../classify.js";
import { btn, urlBtn, panel } from "./kit.js";
import { t } from "../i18n.js";
import { cityName, miniAppOn } from "./halal.js";
const base = (l) => (l === "uz_cyrl" ? "uz" : ["uz", "ru", "en", "ko"].includes(l) ? l : "en");
export const MQ = {
  b_mosques: { en: "🕌 Mosques", uz: "🕌 Masjidlar", ru: "🕌 Мечети", ko: "🕌 모스크" },
  title: { en: "🕌 <b>Mosques & prayer rooms</b>", uz: "🕌 <b>Masjid va namozxonalar</b>", ru: "🕌 <b>Мечети и молельные комнаты</b>", ko: "🕌 <b>모스크·기도실</b>" },
  pick: { en: "Choose a city:", uz: "Shaharni tanlang:", ru: "Выберите город:", ko: "도시를 선택하세요:" },
  foot: { en: "ℹ️ Verified = checked by our team. Community-listed / unconfirmed = from community lists, not verified — call or check before you go.", uz: "ℹ️ Tasdiqlangan = jamoamiz tekshirgan. Hamjamiyat roʻyxati / tasdiqlanmagan = tekshirilmagan — borishdan oldin aniqlang.", ru: "ℹ️ Проверено = проверено нашей командой. Из списков сообщества / не подтверждено — уточните перед визитом.", ko: "ℹ️ 확인됨 = 저희가 확인. 커뮤니티 등록/미확인 = 미검증 — 방문 전 확인하세요." },
  verified: { en: "✅ Verified", uz: "✅ Tasdiqlangan", ru: "✅ Проверено", ko: "✅ 확인됨" },
  community: { en: "👥 Community-listed (not verified)", uz: "👥 Hamjamiyat roʻyxatidan (tasdiqlanmagan)", ru: "👥 Из списков сообщества (не проверено)", ko: "👥 커뮤니티 등록 (미검증)" },
  unconfirmed: { en: "⚠️ Unconfirmed", uz: "⚠️ Tasdiqlanmagan", ru: "⚠️ Не подтверждено", ko: "⚠️ 미확인" },
  mosque: { en: "🕌 Mosque", uz: "🕌 Masjid", ru: "🕌 Мечеть", ko: "🕌 모스크" },
  prayer: { en: "🛐 Prayer room", uz: "🛐 Namozxona", ru: "🛐 Молельная комната", ko: "🛐 기도실" },
  guests: { en: "Hotel prayer room — may be for guests only", uz: "Mehmonxona namozxonasi — faqat mehmonlar uchun boʻlishi mumkin", ru: "Молельная в отеле — возможно, только для гостей", ko: "호텔 기도실 — 투숙객 전용일 수 있음" },
  approx: { en: "≈ approximate location", uz: "≈ taxminiy joylashuv", ru: "≈ примерное местоположение", ko: "≈ 대략적 위치" },
  map_app: { en: "🗺 Mosque map (MK App)", uz: "🗺 Masjidlar xaritasi (MK App)", ru: "🗺 Карта мечетей (MK App)", ko: "🗺 모스크 지도 (MK App)" },
  cities: { en: "🏙 Cities", uz: "🏙 Shaharlar", ru: "🏙 Города", ko: "🏙 도시" },
  more: { en: "More cities ▶", uz: "Boshqa shaharlar ▶", ru: "Ещё города ▶", ko: "더 보기 ▶" },
  less: { en: "◀ Back", uz: "◀ Orqaga", ru: "◀ Назад", ko: "◀ 이전" },
};
export const mt = (l, k, p = {}) => (MQ[k][base(l)] ?? MQ[k].en).replace(/\{(\w+)\}/g, (_, x) => p[x] ?? "");
export const cityMosques = (c) => MOSQUES.filter((m) => m.c === c);
const PER = 24;
const kakao = (m) => (m.lat ? `https://map.kakao.com/link/map/${encodeURIComponent(m.n)},${m.lat},${m.lng}` : `https://map.kakao.com/link/search/${encodeURIComponent(`${m.n} ${m.a}`)}`);
const naver = (m) => `https://map.naver.com/p/search/${encodeURIComponent(m.a ? `${m.a}` : m.n)}`;
export const mapUrl = (env, lang) => `${env.PUBLIC_URL}/app/halal/?lang=${base(lang)}&f=mosque`;
export function mqMenu(lang, page = 0, appUrl = null) {
  const pages = Math.ceil(MOSQUE_CITIES.length / PER); page = Math.max(0, Math.min(page | 0, pages - 1));
  const cb = MOSQUE_CITIES.slice(page * PER, page * PER + PER).map((c) => btn(`${cityName(lang, c)} (${cityMosques(c).length})`, `mq:c:${MOSQUE_CITIES.indexOf(c)}:0`));
  const kb = [];
  for (let i = 0; i < cb.length;) { const n = cb.slice(i, i + 3).every((b) => [...b.text].length <= 9) ? 3 : 2; kb.push(cb.slice(i, i + n)); i += n; }
  const nav = []; if (page > 0) nav.push(btn(mt(lang, "less"), `mq:m:${page - 1}`)); if (page < pages - 1) nav.push(btn(mt(lang, "more"), `mq:m:${page + 1}`));
  if (nav.length) kb.push(nav);
  if (appUrl) kb.unshift([{ text: mt(lang, "map_app"), web_app: { url: appUrl } }]);
  kb.push([btn(t(lang, "home"), "m:home")]);
  return { text: `${mt(lang, "title")}\n${mt(lang, "pick")}\n\n<i>${mt(lang, "foot")}</i>`, kb };
}
export function mqCard(lang, ci, i = 0, appUrl = null) {
  const city = MOSQUE_CITIES[ci], list = city ? cityMosques(city) : [];
  if (!list.length) return mqMenu(lang, 0, appUrl);
  const n = list.length; i = ((i | 0) % n + n) % n; const m = list[i];
  const L = [`🕌 <b>${esc(m.n)}</b>`, `${mt(lang, m.mt === "prayer" ? "prayer" : "mosque")} · ${esc(cityName(lang, m.c))}`];
  if (m.a) L.push(`📍 ${esc(m.a)}${m.ap ? ` <i>(${mt(lang, "approx")})</i>` : ""}`);
  if (m.p) L.push(`📞 ${esc(m.p)}`);
  if (m.g) L.push(`🏨 ${mt(lang, "guests")}`);
  L.push("", mt(lang, m.st), "", `<i>${mt(lang, "foot")}</i>`);
  const nm = m.n.length > 24 ? m.n.slice(0, 23) + "…" : m.n;
  const kb = [[urlBtn(`${nm} — Kakao`, kakao(m))], [urlBtn(`${nm} — Naver`, naver(m))]];
  if (n > 1) kb.push([btn("◀", `mq:c:${ci}:${(i - 1 + n) % n}`), btn(`${i + 1}/${n}`, "noop"), btn("▶", `mq:c:${ci}:${(i + 1) % n}`)]);
  if (appUrl) kb.push([{ text: mt(lang, "map_app"), web_app: { url: appUrl } }]);
  kb.push([btn(mt(lang, "cities"), `mq:m:${Math.floor(MOSQUE_CITIES.indexOf(city) / PER)}`), btn(t(lang, "home"), "m:home")]);
  return { text: L.join("\n"), kb, m };
}
export async function onMosques(ctx, b, c, d) {
  if (!miniAppOn(ctx)) return null;   // admin-only until MINIAPP_PUBLIC
  const app = ctx.env.PUBLIC_URL ? mapUrl(ctx.env, ctx.lang) : null;
  const v = b === "c" ? mqCard(ctx.lang, +c, +d || 0, app) : mqMenu(ctx.lang, +c || 0, app);
  return panel(ctx, v.text, v.kb);
}
