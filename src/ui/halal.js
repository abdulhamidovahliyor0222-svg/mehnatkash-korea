// 🍽 Halal food section: static data (src/halal_data.js), no D1 reads/writes except one kv flag for "share location".
import { HALAL_PLACES, HALAL_CITIES, HALAL_ONLINE } from "../halal_data.js";
import { HALAL_COMMUNITY, COMM_CITIES, COMM_CENTERS } from "../halal_community.js";
import { uzToCyrl } from "../translit.js";
import { esc } from "../classify.js";
import { btn, urlBtn, panel, say } from "./kit.js";
import { t } from "../i18n.js";
import { isAdmin } from "../admin.js";
import { headerUrl } from "./kit.js";
import { CUISINE_IMAGES } from "../halal_images.js";

export const PER_PAGE = 5;
// City centres (approx. city hall) for mapping a shared location to the nearest city.
export const CITY_CENTERS = {
  Seoul: [37.5663, 126.9779], Busan: [35.1796, 129.0756], Daegu: [35.8714, 128.6014], Incheon: [37.4563, 126.7052],
  Pyeongtaek: [36.9921, 127.1129], Ansan: [37.3219, 126.8309], Cheonan: [36.8151, 127.1139], Gimpo: [37.6153, 126.7156],
  Gwangju: [35.1595, 126.8526], Gimhae: [35.2285, 128.8894], Hwaseong: [37.1995, 126.8312], Ulsan: [35.5384, 129.3114],
  Jeju: [33.4996, 126.5312], Hongcheon: [37.6970, 127.8889],
};
// uz: standard Latin names (owner 2026-10-20); ru/ko localized.
const CITY_NAME = {
  Seoul: { uz: "Seul", ru: "Сеул", ko: "서울" }, Busan: { uz: "Busan", ru: "Пусан", ko: "부산" }, Daegu: { uz: "Daegu", ru: "Тэгу", ko: "대구" },
  Incheon: { uz: "Incheon", ru: "Инчхон", ko: "인천" }, Pyeongtaek: { uz: "Pyeongtaek", ru: "Пхёнтхэк", ko: "평택" }, Ansan: { uz: "Ansan", ru: "Ансан", ko: "안산" },
  Cheonan: { uz: "Cheonan", ru: "Чхонан", ko: "천안" }, Gimpo: { uz: "Gimpo", ru: "Кимпхо", ko: "김포" }, Gwangju: { uz: "Gwangju", ru: "Кванджу", ko: "광주" },
  Gimhae: { uz: "Gimhae", ru: "Кимхэ", ko: "김해" }, Hwaseong: { uz: "Hwaseong", ru: "Хвасон", ko: "화성" }, Ulsan: { uz: "Ulsan", ru: "Ульсан", ko: "울산" },
  Jeju: { uz: "Jeju", ru: "Чеджу", ko: "제주" }, Hongcheon: { uz: "Hongcheon", ru: "Хончхон", ko: "홍천" },
};
export const H = {
  b_halal: { en: "🍽 Halal food", uz: "🍽 Halol taomlar", ru: "🍽 Халяль еда", ko: "🍽 할랄 음식" },
  title: { en: "🍽 <b>Halal food</b>", uz: "🍽 <b>Halol taomlar</b>", ru: "🍽 <b>Халяль еда</b>", ko: "🍽 <b>할랄 음식</b>" },
  pick: { en: "Pick a city or share your location — we show the nearest list.", uz: "Shaharni tanlang yoki joylashuvingizni yuboring — eng yaqinlarini koʻrsatamiz.", ru: "Выберите город или отправьте геолокацию — покажем ближайшие места.", ko: "도시를 고르거나 위치를 보내 주세요 — 가까운 곳을 보여 드려요." },
  loc: { en: "📍 Share location", uz: "📍 Joylashuvni yuborish", ru: "📍 Отправить геолокацию", ko: "📍 위치 보내기" },
  loc_ask: { en: "📍 Tap the button below to send your location.", uz: "📍 Joylashuvni yuborish uchun pastdagi tugmani bosing.", ru: "📍 Нажмите кнопку ниже, чтобы отправить геолокацию.", ko: "📍 아래 버튼을 눌러 위치를 보내 주세요." },
  nearest: { en: "📍 Nearest city: <b>{c}</b> (~{km} km)", uz: "📍 Eng yaqin shahar: <b>{c}</b> (~{km} km)", ru: "📍 Ближайший город: <b>{c}</b> (~{km} км)", ko: "📍 가장 가까운 도시: <b>{c}</b> (~{km} km)" },
  online: { en: "🛵 Online shops & catering", uz: "🛵 Onlayn doʻkon va keytering", ru: "🛵 Онлайн-магазины и кейтеринг", ko: "🛵 온라인 상점·케이터링" },
  order: { en: "Order", uz: "Buyurtma", ru: "Заказать", ko: "주문" },
  reviews: { en: "reviews", uz: "sharh", ru: "отзывов", ko: "리뷰" },
  page: { en: "Page {i}/{n}", uz: "{i}/{n}-sahifa", ru: "Стр. {i}/{n}", ko: "{i}/{n} 페이지" },
  foot: { en: "ℹ️ Halal status is self-declared — check before you go. Wrong info? Send it via 💬 Talk to admin.", uz: "ℹ️ Halollik — joyning oʻz maʼlumoti, borishdan oldin tekshiring. Xato boʻlsa, 💬 Adminga yozing.", ru: "ℹ️ Халяль — со слов заведения, проверьте перед визитом. Нашли ошибку? Напишите через 💬 Связь с админом.", ko: "ℹ️ 할랄 여부는 업체 자체 표기입니다. 방문 전 확인하세요. 오류는 💬 관리자에게 보내 주세요." },
  talk: { en: "💬 Admin", uz: "💬 Admin", ru: "💬 Админ", ko: "💬 관리자" },
  map_app: { en: "🗺 Open halal map", uz: "🗺 Halol xaritani ochish", ru: "🗺 Открыть халяль-карту", ko: "🗺 할랄 지도 열기" },
  kakao: { en: "📍 Kakao Map", uz: "📍 Kakao xarita", ru: "📍 Kakao Карты", ko: "📍 카카오맵" },
  naver: { en: "📍 Naver Map", uz: "📍 Naver xarita", ru: "📍 Naver Карты", ko: "📍 네이버 지도" },
  h_comm: { en: "Community-listed — not verified by us, check before you go", uz: "Hamjamiyat roʻyxatidan — biz tasdiqlamaganmiz, borishdan oldin tekshiring", ru: "Из списков сообщества — нами не проверено, уточняйте перед визитом", ko: "커뮤니티 등록 — 미검증, 방문 전 확인하세요" },
  h_self: { en: "Halal: self-declared", uz: "Halol: joyning oʻz maʼlumoti", ru: "Халяль: со слов заведения", ko: "할랄: 업체 자체 표기" },
  h_selfcert: { en: "Halal: self-certified (KTO list)", uz: "Halol: oʻzi sertifikatlagan (KTO roʻyxati)", ru: "Халяль: самосертификация (список KTO)", ko: "할랄: 자율 인증 (한국관광공사 목록)" },
  h_cert: { en: "Halal: certified (KTO list)", uz: "Halol: sertifikatlangan (KTO roʻyxati)", ru: "Халяль: сертифицировано (список KTO)", ko: "할랄: 인증 (한국관광공사 목록)" },
  foot_short: { en: "ℹ️ Check halal status before you go.", uz: "ℹ️ Borishdan oldin halollikni tekshiring.", ru: "ℹ️ Уточните халяль перед визитом.", ko: "ℹ️ 방문 전 할랄 여부를 확인하세요." },
  cities: { en: "🏙 Cities", uz: "🏙 Shaharlar", ru: "🏙 Города", ko: "🏙 도시" },
};
const base = (lang) => (lang === "uz_cyrl" ? "uz" : lang);
export function ht(lang, key, p = {}) {
  const e = H[key]; let s = e[base(lang)] ?? e.en;
  s = s.replace(/\{(\w+)\}/g, (_, k) => (p[k] === undefined ? `{${k}}` : String(p[k])));
  return lang === "uz_cyrl" && !NO_CYRL.has(key) ? uzToCyrl(s) : s;
}
const NO_CYRL = new Set(["kakao", "naver"]);
export const cityName = (lang, c) => { const n = CITY_NAME[c]?.[base(lang)] ?? c; return lang === "uz_cyrl" ? uzToCyrl(n) : n; };
export const reviewsWord = (lang, n) => base(lang) === "en" ? (n === 1 ? "review" : "reviews") : base(lang) === "ru" ? (n % 10 === 1 && n % 100 !== 11 ? "отзыв" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "отзыва" : "отзывов") : ht(lang, "reviews");
const TYPE_EMOJI = { kiosk: "🥙", cafe: "☕", market: "🛒", restaurant: "🍽" };

export function nearestCity(lat, lng, xc = false) {
  let best = null, bd = Infinity;
  for (const [c, [a, b]] of Object.entries(xc ? { ...COMM_CENTERS, ...CITY_CENTERS } : CITY_CENTERS)) {
    if (!halalCities(xc).includes(c)) continue;
    const dLat = (lat - a) * Math.PI / 180, dLng = (lng - b) * Math.PI / 180;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    const d = 12742 * Math.asin(Math.sqrt(x));
    if (d < bd) { bd = d; best = c; }
  }
  return { city: best, km: Math.round(bd) };
}
/** x = community-listed leads on (admin-only until MINIAPP_PUBLIC). Verified/self-declared first, community after. */
export const cityPlaces = (c, x = false) => x ? [...HALAL_PLACES.filter((p) => p.c === c), ...HALAL_COMMUNITY.filter((p) => p.c === c)] : HALAL_PLACES.filter((p) => p.c === c);
export const halalCities = (x = false) => (x ? [...HALAL_CITIES, ...COMM_CITIES] : HALAL_CITIES);

const HALAL_LBL = { "certified (KTO list)": "h_cert", "self-certified (KTO list)": "h_selfcert", community: "h_comm" };
export function cardText(lang, p, extra = "") {
  const L = [];
  if (extra) L.push(extra, "");
  L.push(`${TYPE_EMOJI[p.ty] || "🍽"} <b>${esc(p.n)}</b>`, `${esc(p.cu)} · ${p.d ? `${esc(p.d)}, ` : ""}${esc(cityName(lang, p.c))}`);
  if (p.r != null) L.push(`⭐ ${p.r}${p.rc ? ` · ${p.rc} ${reviewsWord(lang, p.rc)}` : ""} <i>(${esc(p.rs || "Diningcode")})</i>`);
  if (p.p) L.push(`📞 ${esc(p.p)}`);
  L.push(`${p.h === "community" ? "👥" : "✅"} ${ht(lang, HALAL_LBL[p.h] || "h_self")}`);
  L.push("", `<i>${ht(lang, "foot_short")}</i>`);
  return L.join("\n");
}
export const imageFor = (p, images = CUISINE_IMAGES) => images[p.cu] ?? images.default;
/** One place per message: index i over a city's list. */
export function placeView(lang, city, i = 0, extra = "", x = false) {
  const list = cityPlaces(city, x), n = list.length, ci = halalCities(x).indexOf(city);
  i = ((i | 0) % n + n) % n;
  const p = list[i];
  const kb = [[urlBtn(ht(lang, "kakao"), p.k), urlBtn(ht(lang, "naver"), p.nv)]];
  if (n > 1) kb.push([btn("◀", `hl:p:${ci}:${(i - 1 + n) % n}`), btn(`${i + 1}/${n}`, "noop"), btn("▶", `hl:p:${ci}:${(i + 1) % n}`)]);
  kb.push([btn(ht(lang, "cities"), "hl:m"), btn(ht(lang, "talk"), "pm:talk")]);
  return { p, caption: cardText(lang, p, extra).slice(0, 1024), kb };
}
export const cityView = (lang, city, i = 0, extra = "", x = false) => { const v = placeView(lang, city, i, extra, x); return { text: v.caption, kb: v.kb }; };
export const miniAppOn = (ctx) => ctx.env?.MINIAPP_PUBLIC === "true" || isAdmin(ctx.env || {}, ctx.u?.id);
export const miniAppUrl = (env, lang) => `${env.PUBLIC_URL}/app/halal/?lang=${lang === "uz_cyrl" ? "uz" : lang}`;
export function menuView(lang, appUrl = null, x = false) {
  const cb = halalCities(x).map((c, i) => btn(`${cityName(lang, c)} (${cityPlaces(c, x).length})`, `hl:c:${i}:0`));
  const kb = [];   // 3 per row when short enough for a phone, else 2
  for (let i = 0; i < cb.length;) { const three = cb.slice(i, i + 3); const n = three.every((b) => [...b.text].length <= 9) ? 3 : 2; kb.push(cb.slice(i, i + n)); i += n; }
  kb.push([btn(ht(lang, "loc"), "hl:loc")], [btn(ht(lang, "online"), "hl:on")], [btn(t(lang, "home"), "m:home")]);
  if (appUrl) kb.unshift([{ text: ht(lang, "map_app"), web_app: { url: appUrl } }]);
  return { text: `${ht(lang, "title")}\n${ht(lang, "pick")}\n\n${ht(lang, "foot")}`, kb };
}
export function onlineView(lang) {
  const text = `${ht(lang, "online")}\n\n${HALAL_ONLINE.map((o) => `🛵 <b>${esc(o.n)}</b>\n📍 ${esc(cityName(lang, o.c))} (${esc(o.ar)})\n🔗 <a href="${esc(o.url)}">${esc(o.url.replace("https://t.me/", "@"))}</a>`).join("\n\n")}\n\n${ht(lang, "foot")}`;
  const kb = [...HALAL_ONLINE.map((o) => [urlBtn(`${ht(lang, "order")} · ${o.n.slice(0, 28)}`, o.url)]), [btn(ht(lang, "cities"), "hl:m"), btn(t(lang, "home"), "m:home")]];
  return { text, kb };
}
// Header: announcements/halal/header-v4.jpg uploaded as asset "halal"; shown only once it is in hdr:list (else text-only).
// Halal screens are photo messages (link-preview headers rendered blurred on iPhone). file_id cached in kv fid:<asset> after the first upload.
export async function photoPanel(ctx, asset, caption, kb) {
  const cached = await ctx.store.kvGet(`fid:${asset}`);
  const url = cached || (await headerUrl(ctx, asset));
  if (!url) return panel(ctx, caption, kb);
  const markup = { inline_keyboard: kb };
  if (ctx.msgId) {
    try { const r = await ctx.tg.call("editMessageMedia", { chat_id: ctx.chatId, message_id: ctx.msgId, media: { type: "photo", media: url, caption, parse_mode: "HTML" }, reply_markup: markup }); await remember(ctx, asset, cached, r); return r; }
    catch (e) { if (/not modified/i.test(e?.description || "")) return null; if (cached && /file|wrong|invalid/i.test(e?.description || "")) await ctx.store.kvDel(`fid:${asset}`); }
    await ctx.tg.safe("deleteMessage", { chat_id: ctx.chatId, message_id: ctx.msgId });
  }
  let m;
  try { m = await ctx.tg.call("sendPhoto", { chat_id: ctx.chatId, photo: url, caption, parse_mode: "HTML", reply_markup: markup }); }
  catch (e) { if (!cached) throw e; await ctx.store.kvDel(`fid:${asset}`); m = await ctx.tg.call("sendPhoto", { chat_id: ctx.chatId, photo: await headerUrl(ctx, asset), caption, parse_mode: "HTML", reply_markup: markup }); }
  ctx.msgId = m?.message_id; await remember(ctx, asset, cached, m); return m;
}
async function remember(ctx, asset, cached, msg) {
  const fid = msg?.photo?.at?.(-1)?.file_id;
  if (fid && !cached) await ctx.store.kvSet(`fid:${asset}`, fid);
}
const show = (ctx, v) => photoPanel(ctx, "halal", v.text.slice(0, 1024), v.kb);
/** Show place card as photo (cuisine image). edit=true → editMessageMedia on the callback's photo message. Falls back to text. */
/** One place per photo message (cuisine image); falls back to a text panel when assets are missing. */
export async function showPlace(ctx, city, i, { extra = "" } = {}) {
  const v = placeView(ctx.lang, city, i, extra, miniAppOn(ctx));
  return photoPanel(ctx, imageFor(v.p), v.caption, v.kb);
}
export const sendPlaceCard = (ctx, p) => showPlace(ctx, p.c, cityPlaces(p.c, miniAppOn(ctx)).indexOf(p));
export const LOC_FLAG = (id) => `u:${id}:halal_loc`;
export async function onHalal(ctx, b, c, d) {
  const L = ctx.lang;
  if (b === "c" || b === "p") { const city = halalCities(miniAppOn(ctx))[+c]; return city ? showPlace(ctx, city, +d || 0) : show(ctx, menuView(L, miniAppOn(ctx) && ctx.env.PUBLIC_URL ? miniAppUrl(ctx.env, L) : null, miniAppOn(ctx))); }
  if (b === "on") return show(ctx, onlineView(L));
  if (b === "loc") {
    await ctx.store.kvSet(LOC_FLAG(ctx.u.id), 1);
    return say(ctx, ht(L, "loc_ask"), { reply_markup: { keyboard: [[{ text: ht(L, "loc"), request_location: true }], [{ text: t(L, "cancel") }]], resize_keyboard: true, one_time_keyboard: true } });
  }
  return show(ctx, menuView(L, miniAppOn(ctx) && ctx.env.PUBLIC_URL ? miniAppUrl(ctx.env, L) : null, miniAppOn(ctx)));
}
export async function onHalalLocation(ctx, loc) {
  await ctx.store.kvDel(LOC_FLAG(ctx.u.id));
  const { city, km } = nearestCity(loc.latitude, loc.longitude, miniAppOn(ctx));
  ctx.msgId = null;
  return showPlace(ctx, city, 0, { extra: ht(ctx.lang, "nearest", { c: esc(cityName(ctx.lang, city)), km }) });
}

// About / contact (placeholder support contacts — replace with your real support details)
export const ABOUT = {
  en: "ℹ️ <b>About Mehnatkash Korea</b>\nFree helper for foreigners in Korea: jobs, internships, scholarships, exams, halal food.\n\n👤 Owner: <b>Mehnatkash</b>\n📞 <a href=\"tel:+821000000000\">010-0000-0000</a>\n✈️ Telegram: @mehnatkash_korea_bot\n\n<i>We never charge job seekers and never apply for you.</i>",
  uz: "ℹ️ <b>Mehnatkash Korea haqida</b>\nKoreyadagi chet elliklar uchun bepul yordamchi: ish, amaliyot, grantlar, imtihonlar, halol taomlar.\n\n👤 Egasi: <b>Mehnatkash</b>\n📞 <a href=\"tel:+821000000000\">010-0000-0000</a>\n✈️ Telegram: @mehnatkash_korea_bot\n\n<i>Ish izlovchilardan hech qachon pul olmaymiz va siz uchun ariza topshirmaymiz.</i>",
  ru: "ℹ️ <b>О Mehnatkash Korea</b>\nБесплатный помощник для иностранцев в Корее: работа, стажировки, стипендии, экзамены, халяль-еда.\n\n👤 Владелец: <b>Mehnatkash</b>\n📞 <a href=\"tel:+821000000000\">010-0000-0000</a>\n✈️ Telegram: @mehnatkash_korea_bot\n\n<i>Мы никогда не берём деньги с соискателей и не подаём заявки за вас.</i>",
  ko: "ℹ️ <b>Mehnatkash Korea 소개</b>\n한국에 있는 외국인을 위한 무료 도우미: 일자리, 인턴십, 장학금, 시험, 할랄 음식.\n\n👤 운영자: <b>Mehnatkash</b>\n📞 <a href=\"tel:+821000000000\">010-0000-0000</a>\n✈️ 텔레그램: @mehnatkash_korea_bot\n\n<i>구직자에게 비용을 받지 않으며 대신 지원하지 않습니다.</i>",
};
export const ABOUT_BTN = { en: "ℹ️ About / Contact", uz: "ℹ️ Biz haqimizda", ru: "ℹ️ О нас / Контакты", ko: "ℹ️ 소개 / 연락처" };
export function aboutView(lang) {
  const b = base(lang); let text = ABOUT[b] ?? ABOUT.en;
  return { text, kb: [[urlBtn("✈️ @mehnatkash_korea_bot", "https://t.me/mehnatkash_korea_bot")], [btn(t(lang, "back"), "m:more"), btn(t(lang, "home"), "m:home")]] };
}
