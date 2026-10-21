// Business Promotion catalog ("Biznes reklama", owner 2026-10-21). CATALOG: "admin" = admin only, "true" = everyone.
// Empty by design: no invented businesses. Users can only create *pending* requests; only the admin publishes.
import { Telegram } from "./telegram.js";
const L = (uz, ru, en, ko) => ({ uz, ru, en, ko });
export const DEFAULT_CATS = [
  ["halal", "🥘", L("Halol taom va marketlar", "Халяль еда и маркеты", "Halal food & markets", "할랄 음식·마트"), L("Restoran, kafe, go'sht do'konlari", "Рестораны, кафе, мясные лавки", "Restaurants, cafés, butchers", "식당·카페·정육점")],
  ["cargo", "📦", L("Kargo va posilkalar", "Карго и посылки", "Cargo & parcels", "화물·택배"), L("O'zbekistonga yuk yuborish", "Отправка в Узбекистан", "Shipping to Uzbekistan", "우즈베키스탄 배송")],
  ["avia", "✈️", L("Aviachiptalar", "Авиабилеты", "Air tickets", "항공권"), L("Toshkent, Samarqand reyslari", "Рейсы в Ташкент и др.", "Flights home and beyond", "타슈켄트 등 항공편")],
  ["transl", "📝", L("Tarjima va apostil", "Перевод и апостиль", "Translation & apostille", "번역·아포스티유"), L("Notarial tarjima, hujjatlar", "Нотариальный перевод", "Notarized translation", "공증 번역·서류")],
  ["consult", "🎓", L("Viza va o'qish bo'yicha maslahat", "Визы и учёба", "Visa & study consulting", "비자·유학 상담"), L("D-2, D-4, E-7 hujjatlari", "D-2, D-4, E-7 документы", "D-2, D-4, E-7 paperwork", "D-2·D-4·E-7 서류")],
  ["sim", "📱", L("SIM va telefonlar", "SIM и телефоны", "SIM & phones", "유심·휴대폰"), L("Tarif, telefon, ta'mir", "Тарифы, телефоны, ремонт", "Plans, phones, repair", "요금제·기기·수리")],
  ["money", "💸", L("Pul o'tkazmalari", "Денежные переводы", "Money transfer", "해외 송금"), L("Uyga pul jo'natish", "Переводы домой", "Send money home", "본국 송금")],
  ["realty", "🏠", L("Uy-joy va ko'chmas mulk", "Жильё и недвижимость", "Housing & realty", "주거·부동산"), L("Ijara, one-room, goshiwon", "Аренда, ванрум, косивон", "Rent, one-room, goshiwon", "원룸·고시원·임대")],
  ["bakery", "🥖", L("Non va shirinliklar", "Выпечка и сладости", "Bakery", "베이커리"), L("Tandir non, somsa, tort", "Лепёшки, самса, торты", "Flatbread, samsa, cakes", "난·삼사·케이크")],
  ["beauty", "💄", L("Kosmetika va go'zallik", "Косметика и красота", "Cosmetics & beauty", "화장품·뷰티"), L("Salon, kosmetika do'konlari", "Салоны, косметика", "Salons and shops", "미용실·화장품")],
  ["insure", "🛡️", L("Sug'urta", "Страхование", "Insurance", "보험"), L("Tibbiy, avto, ish sug'urtasi", "Мед., авто, рабочее", "Health, car, work", "건강·자동차·근로")],
  ["tutor", "📚", L("Repetitorlar", "Репетиторы", "Tutoring", "과외·학원"), L("Koreys tili, TOPIK, fanlar", "Корейский, TOPIK", "Korean, TOPIK, subjects", "한국어·TOPIK")],
  ["legal", "⚖️", L("Huquqiy yordam", "Юридическая помощь", "Legal help", "법률 지원"), L("Ish haqi, shartnoma, viza", "Зарплата, договоры, визы", "Wages, contracts, visas", "임금·계약·비자")],
  ["auto", "🚗", L("Avto xizmatlar", "Автосервис", "Car services", "자동차 서비스"), L("Ta'mir, ijara, haydovchilik", "Ремонт, аренда, права", "Repair, rental, licence", "정비·렌트·면허")],
].map(([id, ic, n, d], i) => ({ id, ic, n, d, ord: i, on: 1 }));
// Admin-only preview, never stored, never shown to users.
const SAMPLE = { id: "sample", cat: "halal", name: "SAMPLE · Namuna biznes", descr: "Admin preview only — not a real business\nIsh vaqti: 09:00–21:00\nManzil: Busan (namuna)", city: "Busan", phone: "", tg: "", links: {}, logo: "", promoted: 1, sample: 1 };
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const s = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const dt = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(s(v, 10)) ? s(v, 10) : "");
const tgh = (v) => { const x = s(v, 64).replace(/^https?:\/\/t\.me\//, "").replace(/^@/, ""); return /^[A-Za-z0-9_]{5,32}$/.test(x) ? x : ""; };
const phone = (v) => { const x = s(v, 24); return /^\+?[\d\s()-]{7,20}$/.test(x) ? x : ""; };
const sm = (v, n) => String(v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const hnd = (v, re, base) => { const x = s(v, 200); if (!x) return ""; const m = x.match(re); return m ? base + m[1] : ""; };
/** Contact links → normalized https URLs (unknown/unsafe input dropped). */
export function cleanLinks(b = {}) {
  const o = {
    ch: hnd(b.ch, /^(?:@|(?:https?:\/\/)?(?:t\.me|telegram\.me)\/)((?:\+|joinchat\/)?[A-Za-z0-9_-]{4,64})\/?$/i, "https://t.me/"),
    ig: hnd(b.ig, /^(?:@|(?:https?:\/\/)?(?:www\.)?instagram\.com\/)?([A-Za-z0-9_.]{2,30})\/?$/i, "https://instagram.com/"),
    tt: hnd(b.tt, /^(?:(?:https?:\/\/)?(?:www\.)?tiktok\.com\/)?@?([A-Za-z0-9_.]{2,30})\/?$/i, "https://www.tiktok.com/@"),
    yt: hnd(b.yt, /^(?:(?:https?:\/\/)?(?:www\.)?youtube\.com\/)?((?:@|channel\/|c\/)?[A-Za-z0-9_.-]{2,60})\/?$/i, "https://www.youtube.com/"),
    fb: hnd(b.fb, /^(?:(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/)?([A-Za-z0-9_.-]{2,60}(?:\?id=\d+)?)\/?$/i, "https://www.facebook.com/"),
    web: /^https?:\/\/[^\s"'<>]{3,200}$/i.test(s(b.web, 200)) ? s(b.web, 200).replace(/^http:/i, "https:") : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s"'<>]*)?$/i.test(s(b.web, 200)) ? "https://" + s(b.web, 200) : "",
  };
  if (o.yt === "https://www.youtube.com/" ) o.yt = "";
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v));
}
export const LOGO_MAX = 82000;   // data URL chars ≈ 60 KB binary
const logoData = (v) => { const x = String(v ?? ""); return x.length <= LOGO_MAX && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x) ? x : ""; };
const https = (v) => (/^https:\/\/[^\s"'<>]+$/.test(s(v, 400)) ? s(v, 400) : "");
const LIVE = "status = 'live' AND (start IS NULL OR start = '' OR start <= ?1) AND (end IS NULL OR end = '' OR end >= ?1)";
const J = (v) => { try { return JSON.parse(v || "{}") || {}; } catch { return {}; } };
const pub = (r) => ({ id: r.id, cat: r.cat, name: r.name, descr: r.descr, city: r.city, phone: r.phone, tg: r.tg, links: J(r.links), logo: r.xlogo ? `/biz/logo/${r.id}?v=${r.ts}` : r.logo, promoted: !!r.promoted });
const SEL = "SELECT biz.*, biz_x.links links, CASE WHEN biz_x.logo IS NOT NULL AND biz_x.logo <> '' THEN 1 ELSE 0 END xlogo FROM biz LEFT JOIN biz_x ON biz_x.id = biz.id";
async function saveX(db, id, links, logo) { await db.prepare("INSERT INTO biz_x (id, links, logo) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET links = excluded.links, logo = CASE WHEN ?4 THEN excluded.logo ELSE biz_x.logo END").bind(id, JSON.stringify(links), logo ?? "", logo !== undefined ? 1 : 0).run(); }
/** Public logo bytes for LIVE businesses only (pending logos are seen by the admin inline). */
export async function bizLogo(env, id) {
  const r = await env.DB.prepare("SELECT biz_x.logo FROM biz JOIN biz_x ON biz_x.id = biz.id WHERE biz.id = ? AND biz.status = 'live'").bind(id).first().catch(() => null);
  const m = r?.logo && String(r.logo).match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m) return new Response("not found", { status: 404 });
  return new Response(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)), { headers: { "content-type": m[1], "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}
export const catalogOn = (env, admin) => env.CATALOG === "true" || (env.CATALOG === "admin" && admin);
export async function getCats(store) { const c = await store.kvGet("biz:cats"); return Array.isArray(c) && c.length ? c : DEFAULT_CATS; }

export async function catalogApi(request, env, path, store, tgUser, admin) {
  if (!catalogOn(env, admin)) return json({ ok: false, error: "forbidden" }, 403);
  const db = env.DB, sp = new URL(request.url).searchParams, today = kstDay();
  if (path === "/api/app/biz" && request.method === "GET") {
    const cats = (await getCats(store)).filter((c) => c.on).sort((a, b) => a.ord - b.ord);
    const cnt = Object.fromEntries((await db.prepare(`SELECT cat, COUNT(*) n FROM biz WHERE ${LIVE} GROUP BY cat`).bind(today).all()).results.map((r) => [r.cat, r.n]));
    const cat = s(sp.get("cat"), 20), q = s(sp.get("q"), 40);
    let items = null;
    if (cat || q) {
      items = (await db.prepare(`${SEL} WHERE ${LIVE} AND (?2 = '' OR cat = ?2) AND (?3 = '' OR name LIKE ?4 OR descr LIKE ?4 OR city LIKE ?4) ORDER BY biz.promoted DESC, biz.ord ASC, biz.id DESC LIMIT 100`)
        .bind(today, cat, q, `%${q}%`).all()).results.map(pub);
      if (admin && (!cat || cat === SAMPLE.cat) && !q) items.push(SAMPLE);
    }
    const total = Object.values(cnt).reduce((a, b) => a + b, 0);
    return json({ ok: true, total, ncats: cats.length, cats: cats.map((c) => ({ ...c, count: cnt[c.id] || 0 })), items, admin });
  }
  if (path === "/api/app/biz/req" && request.method === "POST") {
    const b = await request.json().catch(() => ({})), cats = await getCats(store);
    const r = { name: s(b.name, 80), cat: s(b.cat, 20), city: s(b.city, 30), phone: phone(b.phone), tg: tgh(b.tg), descr: sm(b.descr, 500) }, links = cleanLinks(b.links), logo = logoData(b.logo);
    if (b.logo && !logo) return json({ ok: false, error: "logo" }, 400);
    if (!r.name) return json({ ok: false, error: "invalid", field: "name" }, 400);
    if (!cats.some((c) => c.id === r.cat)) return json({ ok: false, error: "invalid", field: "cat" }, 400);
    if (!(r.phone || r.tg || Object.keys(links).length)) return json({ ok: false, error: "invalid", field: "contact" }, 400);
    const p = await db.prepare("SELECT COUNT(*) n FROM biz WHERE user_id = ? AND status = 'pending'").bind(tgUser.id).first();
    if ((p?.n || 0) >= 3) return json({ ok: false, error: "limit" }, 429);
    const ins = await db.prepare("INSERT INTO biz (cat, name, descr, city, phone, tg, status, user_id, ts) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)")
      .bind(r.cat, r.name, r.descr, r.city, r.phone, r.tg, tgUser.id, Math.floor(Date.now() / 1000)).run();
    const nid = ins?.meta?.last_row_id; if (nid) await saveX(db, nid, links, logo);
    if (env.ADMIN_ID) {
      const e = (x) => String(x || "—").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]);
      try { await new Telegram(env).safe("sendMessage", { chat_id: env.ADMIN_ID, parse_mode: "HTML", link_preview_options: { is_disabled: true },
        text: `[Mehnatkash] 📣 Business Promotion — new request (pending)\n<b>${e(r.name)}</b> · ${e(r.cat)} · ${e(r.city)}\n☎ ${e(r.phone)} · ✈ ${r.tg ? "@" + e(r.tg) : "—"}${Object.values(links).length ? "\n🔗 " + Object.values(links).map(e).join(" · ") : ""}${logo ? "\n🖼 logo attached" : ""}\n${e(r.descr)}\nfrom ${tgUser.id}. Approve in Mini App → Admin → Business Promotion.` }); } catch {}
    }
    return json({ ok: true, status: "pending" });
  }
  if (path === "/api/app/biz/admin") {
    if (!admin) return json({ ok: false, error: "forbidden" }, 403);
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({})), id = parseInt(b.id) || 0;
      if (b.op === "approve" || b.op === "reject") await db.prepare("UPDATE biz SET status = ? WHERE id = ?").bind(b.op === "approve" ? "live" : "rejected", id).run();
      else if (b.op === "del") { await db.prepare("DELETE FROM biz WHERE id = ?").bind(id).run(); await db.prepare("DELETE FROM biz_x WHERE id = ?").bind(id).run(); }
      else if (b.op === "promote") await db.prepare("UPDATE biz SET promoted = 1 - promoted WHERE id = ?").bind(id).run();
      else if (b.op === "save") {
        const cats = await getCats(store), x = { cat: s(b.cat, 20), name: s(b.name, 80), descr: sm(b.descr, 500), city: s(b.city, 30), phone: phone(b.phone), tg: tgh(b.tg), logo: https(b.logo),
          promoted: b.promoted ? 1 : 0, ord: Math.max(-99, Math.min(999, parseInt(b.ord) || 0)), start: dt(b.start), end: dt(b.end), status: ["live", "pending", "hidden", "rejected"].includes(b.status) ? b.status : "live" };
        if (!x.name || !cats.some((c) => c.id === x.cat)) return json({ ok: false, error: "invalid" }, 400);
        const v = [x.cat, x.name, x.descr, x.city, x.phone, x.tg, x.logo, x.promoted, x.ord, x.start, x.end, x.status];
        const lk = cleanLinks(b.links || {}), lg = b.logo_data === undefined ? undefined : b.logo_data === "" ? "" : logoData(b.logo_data);
        if (b.logo_data && !lg) return json({ ok: false, error: "logo" }, 400);
        let nid = id;
        if (id) await db.prepare("UPDATE biz SET cat=?, name=?, descr=?, city=?, phone=?, tg=?, logo=?, promoted=?, ord=?, start=?, end=?, status=? WHERE id = ?").bind(...v, id).run();
        else nid = (await db.prepare("INSERT INTO biz (cat, name, descr, city, phone, tg, logo, promoted, ord, start, end, status, ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...v, Math.floor(Date.now() / 1000)).run())?.meta?.last_row_id;
        if (nid) await saveX(db, nid, lk, lg);
      } else if (b.op === "cat_save" || b.op === "cat_del") {
        let cats = [...(await getCats(store))];
        if (b.op === "cat_del") cats = cats.filter((c) => c.id !== b.cid);
        else {
          const cid = /^[a-z0-9]{2,20}$/.test(b.cid || "") ? b.cid : null; if (!cid) return json({ ok: false, error: "invalid" }, 400);
          const old = cats.find((c) => c.id === cid) || { id: cid, n: {}, d: {} }, n = { ...old.n }, d = { ...old.d };
          for (const l of ["uz", "ru", "en", "ko"]) { if (b["n_" + l] != null) n[l] = s(b["n_" + l], 60); if (b["d_" + l] != null) d[l] = s(b["d_" + l], 90); }
          if (!n.uz && !n.en) return json({ ok: false, error: "invalid" }, 400);
          const c = { id: cid, ic: s(b.ic, 8) || old.ic || "🏷️", n, d, ord: Math.max(-99, Math.min(999, parseInt(b.ord ?? old.ord) || 0)), on: b.on === false || b.on === 0 || b.on === "0" ? 0 : 1 };
          if (cats.length >= 40 && !cats.some((x) => x.id === cid)) return json({ ok: false, error: "limit" }, 429);
          cats = [...cats.filter((x) => x.id !== cid), c];
        }
        await store.kvSet("biz:cats", cats.sort((a, b2) => a.ord - b2.ord));
      } else return json({ ok: false, error: "op" }, 400);
    }
    const items = (await db.prepare("SELECT biz.*, biz_x.links links, biz_x.logo logo_data FROM biz LEFT JOIN biz_x ON biz_x.id = biz.id ORDER BY CASE biz.status WHEN 'pending' THEN 0 WHEN 'live' THEN 1 ELSE 2 END, biz.promoted DESC, biz.ord ASC, biz.id DESC LIMIT 300").all()).results.map((r) => ({ ...r, links: J(r.links) }));
    return json({ ok: true, today, cats: await getCats(store), items });
  }
  return json({ ok: false, error: "not_found" }, 404);
}

/** Home carousel "Featured businesses" slide (PROMO_SLIDE): live + promoted + within dates, admin order. Admin also sees the SAMPLE card. */
export async function featuredBiz(env, admin) {
  const { results } = await env.DB.prepare(`${SEL} WHERE ${LIVE} AND biz.promoted = 1 ORDER BY biz.ord ASC, biz.id DESC LIMIT 3`).bind(kstDay()).all().catch(() => ({ results: [] }));
  const items = results.map(pub);
  if (admin && items.length < 3) items.push(SAMPLE);
  return items;
}
export const promoOn = (env, admin) => env.PROMO_SLIDE === "true" || (env.PROMO_SLIDE === "admin" && admin);
