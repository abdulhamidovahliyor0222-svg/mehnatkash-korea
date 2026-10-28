import { mt } from "./mosques.js";
import { ht, miniAppOn, ABOUT_BTN } from "./halal.js";
import { humanDate, humanRange, row } from "./fmt.js";
import { restrictedForStudent, isStudentVisa } from "../core/restrict.js";
// All menu sections. Each function renders one in-place panel. Callback codes are short (≤64 bytes); state lives in D1.
import { t, LOCALES, LOCALE_LABEL } from "../i18n.js";
import { CATEGORIES, catEmoji, esc, scamFlag } from "../classify.js";
import { HOUR_CAPS, hourCap, PRODUCTS, LIMITS } from "../config.js";
import { evaluate } from "../core/match.js";
import { isStudent, placeName, searchListings, scholarships, topikSessions, topikCities, uniBySlug } from "../core/search.js";
import { TOPIK, KIIP, EPS, SOCIAL, VOLUNTEER, UNIS, LAST_CHECKED } from "../curated.js";
import { districtByCode, haversineKm, province } from "../geo.js";
import { card, encodeJobId, numEmoji } from "./cards.js";
import { shortTitle } from "./titles.js";
import { btn, urlBtn, rows, navRow, panel, say, typing, check } from "./kit.js";
import { profileLines, missingProfile, val } from "./signup.js";
import { quotaLeft } from "../ai.js";
import { premiumUI } from "../payments.js";

const PER_PAGE = 3;
const IMG_OF = { job: "jobs", intern: "intern", volunteer: "volunteer", social: "social" };
/** Shown when a search is empty — never a blank screen. */
const EMPTY_LINKS = {
  job: [["lk_job_khire", "https://www.khire.co.kr"], ["lk_job_work24", "https://www.work24.go.kr"], ["lk_job_jobploy", "https://www.jobploy.kr/en/recruit"]],
  intern: [["lk_intern_linkareer", "https://linkareer.com/list/intern"], ["lk_intern_work24", "https://www.work24.go.kr"], ["lk_intern_sik", "https://www.studyinkorea.go.kr"]],
  volunteer: [["lk_vol_1365", "https://www.1365.go.kr"], ["lk_vol_linkareer", "https://linkareer.com/list/activity"]],
  social: [["lk_social_act", "https://linkareer.com/list/activity"], ["lk_social_contest", "https://linkareer.com/list/contest"], ["lk_social_seoul", "https://global.seoul.go.kr"]],
};
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const payOn = (env) => String(env.PAYMENTS_ENABLED || "false").toLowerCase() === "true";

/** Persistent bottom keyboard (6 buttons) — top-level shortcuts; everything else is inline. */
export function mainKeyboard(L) {
  return { keyboard: [[{ text: t(L, "kb_jobs") }, { text: t(L, "kb_search") }, { text: t(L, "kb_saved") }], [{ text: t(L, "kb_menu") }, { text: t(L, "kb_profile") }, { text: t(L, "kb_lang") }]],
    resize_keyboard: true, is_persistent: true, input_field_placeholder: t(L, "inline_ph") };
}
/** Map a bottom-keyboard label (any locale) to an action. */
export function keyboardAction(text) {
  for (const L of LOCALES) for (const k of ["kb_menu", "kb_jobs", "kb_search", "kb_saved", "kb_profile", "kb_lang"]) if (text === t(L, k)) return k;
  return null;
}

function inRange(u, item, radius) {
  if (item.type === "nationwide" || item.type === "festival" || (!item.code && !item.prov)) return { ok: true, km: null, nw: true };
  if (item.code) {
    const d = districtByCode(item.code);
    const km = d && u.lat !== null && u.lat !== undefined ? haversineKm(u.lat, u.lng, d.lat, d.lng) : null;
    return { ok: km !== null ? km <= radius : (d && d.p === u.prov), km };
  }
  return { ok: item.prov === u.prov, km: null };
}

export function makeSections() {
  const S = {};

  // ---------------------------------------------------------------- home
  S.home = async (ctx, page = 0) => {
    const L = ctx.lang, u = ctx.u;
    const name = esc(String((ctx.from?.first_name || "") ?? "").slice(0, 30)) || "👋";
    const text = `${t(L, "menu_title")}\n${t(L, "menu_hi", { name })}\n${t(L, "menu_where", { p: u.prov ? placeName(L, u.prov, u.code) : t(L, "nationwide"), v: u.visa === "Other" ? t(L, "visa_Other") : u.visa || "—" })}`;
    const b = (k, d) => btn(t(L, k), d);
    const kb = page === 0 ? [
      [b("b_jobs", "home_jobs"), b("b_intern", "home_intern")],
      [b("b_schol", "home_schol"), b("b_volunteer", "home_vol")],
      [b("b_exams", "home_exams"), b("b_ai", "home_ai")],
      miniAppOn(ctx) ? [btn(ht(L, "b_halal"), "m:halal"), btn(mt(L, "b_mosques"), "mq:m:0")] : [btn(ht(L, "b_halal"), "m:halal")],
      [b("b_profile", "home_profile"), b("b_lang", "home_lang")],
    ] : [
      [b("b_deadlines", "m:dl"), b("b_safety", "m:safety")],
      [btn(t(L, "kb_saved"), "m:saved"), b("invite", "m:invite")],
      premiumUI(ctx.env) ? [b("b_settings", "m:set"), b("b_premium", "m:pm")] : [b("b_settings", "m:set"), b("b_talk", "pm:talk")],
      [b("b_help", "m:help"), b("b_studio", "m:studio")],
      ...(miniAppOn(ctx) ? [[btn(ABOUT_BTN[L === "uz_cyrl" ? "uz" : L] ?? ABOUT_BTN.en, "m:about")]] : []),
      [b("back", "m:home")],
    ];
    return panel(ctx, text, kb, { img: "home" });
  };
  S.more = (ctx) => S.home(ctx, 1);

  S.afterSignup = async (ctx) => {
    const L = ctx.lang;
    const u = ctx.u, sum = t(L, "signup_sum", { visa: val.visa(L, u.visa), loc: val.loc(L, u), r: t(L, "km", { n: u.radius || 30 }) });
    await say(ctx, `${t(L, "first_results")}\n${sum}\n${t(L, "signup_more")}`, { reply_markup: mainKeyboard(L) });
    ctx.msgId = null;
    return S.search(ctx, { kind: "job" }, t(L, "best"));
  };

  S.lang = (ctx) => panel(ctx, t(ctx.lang, "pick_lang"), [...rows(LOCALES.map((l) => btn(`${l === ctx.lang ? "✅ " : ""}${LOCALE_LABEL[l]}`, `l:${l}`)), 2), navRow(ctx.lang)]);

  // ---------------------------------------------------------------- jobs / search / results
  S.jobs = async (ctx) => {
    const L = ctx.lang, u = ctx.u;
    const where = u.prov ? placeName(L, u.prov, u.code) : t(L, "nationwide");
    const g = (k, d) => btn(t(L, k), d);
    return panel(ctx, `${t(L, "jobs_title", { p: where })}\n${t(L, "jobs_pick")}`,
      [[btn(t(L, "b_search_all"), "j:best"), btn(t(L, "kb_search"), "in:search")],
        [g("g_factory", "j:factory"), g("g_warehouse", "j:logistics")],
        [g("g_restaurant", "j:restaurant"), g("g_retail", "j:convenience")],
        [g("g_kitchen", "j:kitchen"), g("g_cafe", "j:cafe")],
        [btn(t(L, "b_location"), "flt_loc"), btn(t(L, "b_salary"), "flt_pay")],
        [btn(t(L, "home"), "m:home")]], { img: "jobs" });
  };

  /** Run a search, store the ranked ids in D1, show page 0. q: { kind, cat, lang, nationwide, place, emp, weekend } */
  S.search = async (ctx, q, title, { back = "m:jobs" } = {}) => {
    const L = ctx.lang;
    await typing(ctx);
    const { res, reach } = await searchReach(ctx.store, ctx.u, q);
    const items = res.slice(0, 80).map((r) => [r.l.id, r.score, r.l.deadline || ""]);
    const want = q.place?.prov || null;
    const outside = !!(want && !q.nationwide && res.length && !res.some((r) => r.l.prov === want || r.l.prov === null));
    const state = { items, q, title: String(title).slice(0, 80), back, sort: "d", outside: outside ? want : null, reach };
    await ctx.store.kvSet(`u:${ctx.u.id}:res`, state);
    return S.page(ctx, 0, state);
  };

  // items keep the ranked + source-mixed order; "d" is a stable sort by deadline on top of it.
  const sortItems = (items, sort) => (sort === "d" ? [...items].sort((a, b) => (a[2] || "9999").localeCompare(b[2] || "9999")) : items);

  const SRC_LINKS = {
    job: [["K-HIRE", "https://www.khire.co.kr"], ["고용24 Work24", "https://www.work24.go.kr"], ["JOBPLOY", "https://www.jobploy.kr/en/recruit"]],
    intern: [["Linkareer", "https://linkareer.com/list/intern"], ["고용24 Work24", "https://www.work24.go.kr"], ["Study in Korea", "https://www.studyinkorea.go.kr"]],
    volunteer: [["1365", "https://www.1365.go.kr"], ["VMS", "https://www.vms.or.kr"], ["Linkareer", "https://linkareer.com/list/activity"]],
  };
  const startsWithEmoji = (s) => /^(\p{Extended_Pictographic}|\p{Regional_Indicator})/u.test(String(s));

  S.page = async (ctx, page, state = null) => {
    const L = ctx.lang, u = ctx.u;
    state = state || (await ctx.store.kvGet(`u:${u.id}:res`));
    if (!state) return S.jobs(ctx);
    const items = sortItems(state.items, state.sort);
    const pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
    page = Math.max(0, Math.min(page, pages - 1));
    const kind = state.q.kind || "job";
    const icon = startsWithEmoji(state.title) ? "" : kind === "intern" ? "🎓" : kind === "volunteer" ? "🤝" : state.q.cat ? catEmoji(state.q.cat) : "💼";
    let head = t(L, "res_head", { icon, title: esc(state.title), n: items.length }).trim() + (pages > 1 ? ` · ${page + 1}/${pages}` : "");
    if (state.reach && items.length) head += `\n${reachLine(L, state.reach, u)}`;
    if (state.outside && items.length) head += `\n${t(L, "res_outside", { p: placeName(L, state.outside) })}`;
    const img = "empty";
    if (!items.length) {
      const links = (SRC_LINKS[kind] || SRC_LINKS.job).map(([n, url]) => `<a href="${url}">${n}</a>`).join(" · ");
      const body = kind === "volunteer" ? `${t(L, "res_vol_none")}\n${links}`
        : [t(L, "res_none2"), u.visa === "E-9" ? t(L, "e9_hint") : u.visa === "D-2" || u.visa === "D-4" ? t(L, "d2_hint") : null, `${t(L, "res_try")}\n${links}`].filter(Boolean).join("\n\n");
      const kb = [];
      if (!state.q.nationwide) kb.push([btn(t(L, "rq_nw"), "rq:nw")]);
      if (!state.q.nationwide && (u.radius || 30) < 50 && u.lat !== null && u.lat !== undefined) kb.push([btn(t(L, "rq_r50"), "rq:r")]);
      if (state.q.cat || state.q.lang) kb.push([btn(t(L, "rq_all"), "rq:all")]);
      kb.push([btn(t(L, "rq_alert"), "sv:add")]);
      kb.push(navRow(L, state.back));
      return panel(ctx, `${head}\n\n${body}`, kb, { img });
    }
    const slice = items.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
    const ls = await Promise.all(slice.map(([id]) => ctx.store.listing(id)));
    await ctx.store.ensureRefs(ls.filter(Boolean).map((l) => l.id));
    const blocks = [], kb = [], jb = [], notes = new Set();
    const bot = ctx.env.BOT_USERNAME || "mehnatkash_korea_bot";
    let visaNote = false;
    ls.forEach((l, i) => {
      if (!l) return;
      const ev = evaluate(l, u, { nationwide: true }) || { why: [], warn: [], km: null };
      for (const [k] of ev.warn || []) if (k.startsWith("visa_") || k === "warn_permit") notes.add(k);
      const warn = (ev.warn || []).filter(([k]) => !k.startsWith("visa_") && k !== "warn_permit");
      blocks.push(card(L, { l, ...ev, warn }, page * PER_PAGE + i, { user: u }));
      const n = page * PER_PAGE + i + 1, lbl = `${n} · ${shortTitle(L, l, 15)}`;
      jb.push(btn([...lbl].length <= 19 ? lbl : [...lbl].slice(0, 18).join("") + "…", `job_${encodeJobId(l.id)}`));
    });
    kb.push(...rows(jb, 3));
    const nav = [];
    if (page > 0) nav.push(btn(t(L, "b_prev"), `pg:${page - 1}`));
    if (page < pages - 1) nav.push(btn(t(L, "b_next"), `pg:${page + 1}`));
    if (nav.length) kb.push(nav);
    if (state.reach) kb.push(radiusRow(L, u, state.q));
    kb.push([btn(t(L, "b_filters"), "flt_menu"), btn(t(L, "b_save_search"), "sv:add"), btn(t(L, "home"), "m:home")]);
    // one short italic line; the hour cap and full disclaimers live on the detail screen
    const work = kind === "job" || kind === "intern";
    const footer = [`<i>${t(L, work ? "res_foot_work" : "res_foot_tap")}</i>`];
    const text = `${head}\n\n${blocks.join("\n\n")}${footer.length ? `\n\n${footer.join("\n")}` : ""}`;
    return panel(ctx, text.length > 4000 ? text.slice(0, 3990) + "…" : text, kb);
  };

  /** Re-run the last search wider: rq:nw (whole Korea) · rq:r (50 km) · rq:all (drop category/language). */
  S.requery = async (ctx, how) => {
    const L = ctx.lang, st = await ctx.store.kvGet(`u:${ctx.u.id}:res`);
    if (!st) return S.jobs(ctx);
    const q = { ...st.q };
    let title = st.title;
    if (how === "nw") { q.nationwide = true; q.place = null; title = `${String(title).replace(/ · .*$/, "")} · ${t(L, "nationwide")}`; }
    if (how === "r") { await ctx.store.patchUser(ctx.u.id, { radius: 50 }); ctx.u.radius = 50; q.scope = null; }
    if (how === "p") q.scope = "prov";
    if (/^\d+$/.test(how) && RADIUS_CHOICES.includes(+how)) { await ctx.store.patchUser(ctx.u.id, { radius: +how }); ctx.u.radius = +how; q.scope = null; delete q.radius; }
    if (how === "all") { q.cat = null; q.lang = null; title = q.kind === "intern" ? t(L, "b_intern") : q.kind === "volunteer" ? t(L, "b_volunteer") : q.nationwide ? t(L, "nationwide") : t(L, "best"); }
    return S.search(ctx, q, title, { back: st.back });
  };

  S.sort = async (ctx, s) => {
    const st = await ctx.store.kvGet(`u:${ctx.u.id}:res`); if (!st) return S.jobs(ctx);
    st.sort = s === "b" ? "b" : "d"; await ctx.store.kvSet(`u:${ctx.u.id}:res`, st); return S.page(ctx, 0, st);
  };

  S.listing = async (ctx, id) => {
    const L = ctx.lang, l = await ctx.store.listing(id);
    if (!l || l.hidden || l.flag) { await say(ctx, t(L, "job_gone")); ctx.msgId = null; return S.search(ctx, { kind: "job" }, t(L, "best")); }
    const ev = evaluate(l, ctx.u, { nationwide: true });
    if ((l.kind === "job" || l.kind === "intern") && isStudentVisa(ctx.u.visa) && restrictedForStudent(l)) return panel(ctx, `${t(L, "job_visa_blocked", { v: ctx.u.visa })}\n\n${t(L, "visa_disclaimer")}`, [navRow(L, "m:jobs")]);
    await ctx.store.ensureRefs([l.id]);
    const enc = encodeJobId(l.id), work = l.kind === "job" || l.kind === "intern";
    const favs = (await ctx.store.kvGet(`u:${ctx.u.id}:fav`)) || [];
    const scam = scamFlag(l) ? `\n${t(L, "scam_badge")}` : "";
    const cap = work ? hourCap(ctx.u) : null;
    const foot = [scam.trim(), cap ? t(L, "hours_cap", { v: ctx.u.visa, h: cap.weekday, w: cap.weekendUnlimited ? t(L, "hours_wknd") : "", d: HOUR_CAPS.last_checked }) : "", work ? t(L, "detail_disc") : ""].filter(Boolean);
    const st = await ctx.store.kvGet(`u:${ctx.u.id}:res`);
    return panel(ctx, `${card(L, { l, ...(ev || {}) }, null, { full: true, user: ctx.u })}${foot.length ? `\n\n${foot.join("\n")}` : ""}`,
      [[work ? btn(t(L, "b_apply_now"), `apl_${enc}_1`) : urlBtn(t(L, "open_btn"), l.url)],
        [urlBtn(t(L, "b_source"), l.url), btn(favs.includes(l.id) ? t(L, "b_saved_on") : t(L, "b_save"), `fv:${enc}`), btn("🚩", `rp:${enc}`)],
        [btn(t(L, "b_results"), st ? "pg:cur" : "m:jobs"), btn(t(L, "home"), "m:home")]]);
  };
  S.toggleFav = async (ctx, id) => {
    const k = `u:${ctx.u.id}:fav`, f = (await ctx.store.kvGet(k)) || [];
    const on = f.includes(id), next = on ? f.filter((x) => x !== id) : [id, ...f].slice(0, 30);
    await ctx.store.kvSet(k, next);
    await ctx.toast(t(ctx.lang, on ? "fav_off" : "fav_on"));
  };
  const jobButtons = async (ctx, ids) => {
    const ls = (await Promise.all(ids.slice(0, 8).map((id) => ctx.store.listing(id)))).filter(Boolean);
    await ctx.store.ensureRefs(ls.map((l) => l.id));
    return ls.map((l, i) => [btn(`${i + 1} · ${String(l.title).slice(0, 16)}`, `job_${encodeJobId(l.id)}`)]);
  };
  S.apps = async (ctx) => {
    const L = ctx.lang, ids = (await ctx.store.kvGet(`u:${ctx.u.id}:apps`)) || [];
    return panel(ctx, `${t(L, "apps_title")}\n${ids.length ? t(L, "apps_hint") : t(L, "apps_none")}`, [...(await jobButtons(ctx, ids)), navRow(L, "m:profile")]);
  };

  // ---------------------------------------------------------------- saved searches
  S.saved = async (ctx) => {
    const L = ctx.lang, list = await ctx.store.savedOf(ctx.u.id);
    const kb = list.map((s) => [btn(`🔎 ${s.label}`.slice(0, 40), `sv:r:${s.id}`), btn(s.alerts ? "🔔" : "🔕", `sv:t:${s.id}`), btn("🗑", `sv:d:${s.id}`)]);
    const favs = (await ctx.store.kvGet(`u:${ctx.u.id}:fav`)) || [];
    kb.push(...(await jobButtons(ctx, favs)));
    if (!list.length && !favs.length) kb.push([btn(t(L, "saved_go"), "m:jobs"), btn(t(L, "kb_search"), "in:search")]);
    kb.push(navRow(L));
    return panel(ctx, `${t(L, "saved_title")}\n\n${list.length ? t(L, "alerts_hint") : t(L, "saved_none")}`, kb, { img: "jobs" });
  };
  S.savedAction = async (ctx, a, id) => {
    const L = ctx.lang;
    if (a === "add") {
      const st = await ctx.store.kvGet(`u:${ctx.u.id}:res`); if (!st) return S.jobs(ctx);
      const sid = await ctx.store.saveSearch(ctx.u.id, st.q, st.title);
      await ctx.toast(t(L, sid ? "saved_ok" : "saved_max"), !sid || true);
      return null;
    }
    const s = await ctx.store.savedGet(ctx.u.id, +id);
    if (!s) return S.saved(ctx);
    if (a === "r") return S.search(ctx, s.q, s.label, { back: "m:saved" });
    if (a === "t") await ctx.store.savedToggle(ctx.u.id, s.id);
    if (a === "d") { await ctx.store.savedDel(ctx.u.id, s.id); await ctx.toast(t(L, "saved_deleted")); }
    return S.saved(ctx);
  };

  // ---------------------------------------------------------------- internships / volunteering / social
  S.intern = (ctx) => {
    const L = ctx.lang;
    return panel(ctx, `${t(L, "intern_title")}\n${t(L, "intern_lang")}`,
      [[btn(t(L, "any_lang"), "i:any"), btn(t(L, "l_ko"), "i:ko")], [btn(t(L, "l_en"), "i:en"), btn(t(L, "l_ru"), "i:ru")], [btn(t(L, "nationwide"), "i:any:nw")], navRow(L)], { img: "intern" });
  };
  S.vol = async (ctx) => {
    const L = ctx.lang, u = ctx.u, r = Math.max(u.radius || 30, 50);
    const live = (await searchListings(ctx.store, u, { kind: "volunteer", radius: r })).slice(0, 3);
    const liveLines = live.map((x) => `• <a href="${esc(x.l.url)}">${esc(shortTitle(L, x.l))}</a>${x.l.place ? ` · 📍 ${esc(String((String(x.l.place)) ?? "").slice(0, 24))}` : x.l.prov ? ` · 📍 ${placeName(L, x.l.prov)}` : ""}${x.km !== null && x.km !== undefined ? ` · ${Math.round(x.km)} km` : ""}${x.l.deadline ? ` · ${t(L, "f_until_d", { d: x.l.deadline.slice(5).replace("-", ".") })}` : ""}`);
    const lines = VOLUNTEER.map((v) => ({ v, ...inRange(u, v, r) })).filter((x) => x.ok)
      .map(({ v, nw }) => `• <a href="${v.url}">${t(L, v.t)}</a>${nw ? ` · ${t(L, "nationwide_tag")}` : ""}`);
    const liveBlock = liveLines.length ? `${t(L, "vol_live_near")}\n${liveLines.join("\n")}\n\n` : "";
    return panel(ctx, `${t(L, "vol_title")}\n${t(L, "vol_intro")}\n\n${liveBlock}${t(L, "vol_programs")}\n${lines.join("\n")}`, [[btn(t(L, "live_posts"), "v:live")], navRow(L)], { img: "volunteer" });
  };
  S.social = async (ctx, nw = false) => {
    const L = ctx.lang, u = ctx.u, r = Math.max(u.radius || 30, 50);
    const fest = (await searchListings(ctx.store, u, { kind: "social", cat: "festival", radius: nw ? 9999 : r, nationwide: nw }))
      .sort((a, b) => (a.l.posted || "").localeCompare(b.l.posted || "") || (a.km ?? 999) - (b.km ?? 999)).slice(0, 4);
    const festLines = fest.map((x) => `🎪 <a href="${esc(x.l.url)}">${esc(String((x.l.title) ?? "").slice(0, 60))}</a> · ${esc(x.l.shift || "")}${x.km !== null && x.km !== undefined ? ` · 📏 ${Math.round(x.km)} km` : x.l.prov ? ` · ${placeName(L, x.l.prov)}` : ""}`);
    const lines = SOCIAL.map((s) => ({ s, ...inRange(u, s, nw ? 9999 : r) })).filter((x) => nw ? x.s.type !== "uni" || x.km !== null : x.ok)
      .sort((a, b) => (a.km ?? 0) - (b.km ?? 0)).slice(0, 10)
      .map(({ s, km, nw: n }) => { const uni = s.uni ? uniBySlug(s.uni) : null; return `• <a href="${s.url}">${t(L, s.t, { u: uni ? uni.en : "" })}</a>${km !== null && km !== undefined ? ` · 📏 ${Math.round(km)} km` : n ? ` · ${t(L, "nationwide_tag")}` : ""}`; });
    const festBlock = festLines.length ? `${t(L, "fest_near")}\n${festLines.join("\n")}\n\n` : "";
    return panel(ctx, `${t(L, "social_title", { p: u.prov ? placeName(L, u.prov) : t(L, "nationwide") })}\n${t(L, "social_intro")}\n\n${festBlock}${lines.join("\n")}`,
      [[btn(t(L, "live_festivals"), "so3:festival")], [btn(t(L, "live_activities"), "so3:activity"), btn(t(L, "live_contests"), "so3:contest")], [btn(nw ? t(L, "near_me") : t(L, "nationwide"), nw ? "so2:near" : "so2:nw")], navRow(L)], { img: "social" });
  };

  // ---------------------------------------------------------------- scholarships
  const WIN = { "feb-mar": "w_feb_mar", "sep-oct": "w_sep_oct", spring: "w_spring", semester: "w_semester", varies: "w_varies" };
  S.schol = async (ctx, nw = null) => {
    const L = ctx.lang, u = ctx.u;
    if (!isStudent(u)) return panel(ctx, `${t(L, "schol_title")}\n\n${t(L, "schol_only_students")}`, [[btn(t(L, "pr_edu"), "e:edu")], navRow(L)], { img: "scholarships" });
    if (nw === null) nw = !!(u.prefs?.schol_nw);
    const list = scholarships(u, { nationwide: nw }).slice(0, 5);
    const lines = list.map((s, i) => {
      const uni = s.uni ? uniBySlug(s.uni) : null;
      const why = s.why.map(([k, p]) => t(L, k, p)).join(" · ");
      return `${numEmoji(i)} <b><a href="${s.url}">${t(L, s.t, { u: uni ? uni.en : "" })}</a></b>\n🗓 ${t(L, WIN[s.window] || "w_varies")}${s.km !== null && s.km !== undefined ? ` · 📏 ${Math.round(s.km)} km` : ""}\n${t(L, "why")} ${why}`;
    });
    const kb = [list.map((s, i) => btn(`✍️ ${i + 1}`, `sh:${s.id}`)),
      [btn(nw ? t(L, "near_uni") : t(L, "any_uni"), `sc:${nw ? "near" : "nw"}`), btn(t(L, "b_remind"), "dl:t:schol")], navRow(L)].filter((r) => r.length);
    return panel(ctx, `${t(L, "schol_title")}\n${list.length ? t(L, "schol_head", { n: list.length }) : t(L, "schol_none")}\n\n${lines.join("\n\n")}\n\n${t(L, "checked", { d: humanDate(L, LAST_CHECKED, { year: true }), s: "studyinkorea.go.kr" })}`, kb, { img: "scholarships" });
  };

  // ---------------------------------------------------------------- exams
  S.exams = (ctx) => {
    const L = ctx.lang;
    return panel(ctx, `${t(L, "exams_title")}\n${t(L, "exams_intro")}`, [[btn(t(L, "b_topik"), "x:topik")], [btn(t(L, "b_kiip"), "x:kiip")], [btn(t(L, "b_eps"), "x:eps")], navRow(L)], { img: "exams" });
  };
  S.topik = async (ctx) => {
    const L = ctx.lang, u = ctx.u, now = today();
    const ss = topikSessions();
    const act = ss.find((s) => s.open) || ss.find((s) => s.reg[0] > now);
    const tl = (s) => `${s.type} #${s.n} · ${humanDate(L, s.test)}${s.expected ? ` (${t(L, "tk_expected")})` : ""}`;
    const head = !act ? [t(L, "tk_none")] : [
      act.open ? row(t(L, "tk_open"), t(L, "tk_until", { d: humanDate(L, act.reg[1]) })) : row(t(L, "tk_next"), humanRange(L, act.reg[0], act.reg[1])),
      row(t(L, "tk_test"), tl(act)),
    ];
    const later = ss.filter((s) => s !== act && s.reg[0] > now).slice(0, 2);
    const closed = ss.filter((s) => s !== act && s.reg[1] < now);
    const c = topikCities(u, Math.max(u.radius || 30, 50));
    const cities = c.list.slice(0, 3).map((x) => `${placeName(L, x.d.p)}${x.km !== null ? ` ${Math.round(x.km)} km` : ""}`).join(" · ");
    const on = await ctx.store.hasReminder(u.id, "topik");
    const body = [t(L, "topik_title"), "", ...head,
      ...(later.length ? [row(t(L, "tk_later"), later.map(tl).join(", "))] : []),
      ...(closed.length ? [`<i>${t(L, "tk_closed")}: ${closed.map((s) => `${s.type} #${s.n}`).join(", ")}</i>`] : []),
      "", row(t(L, "tk_fee"), `TOPIK I ₩${TOPIK.fee.topik1.toLocaleString("en")} · TOPIK II ₩${TOPIK.fee.topik2.toLocaleString("en")}`),
      row(t(L, "tk_cities"), cities), row(t(L, "tk_register"), `<a href="${TOPIK.url}">topik.go.kr</a>`), t(L, "tk_note"),
      "", t(L, "checked", { d: humanDate(L, TOPIK.last_checked, { year: true }), s: TOPIK.source })];
    return panel(ctx, body.join("\n"),
      [[btn(on ? t(L, "b_unremind") : t(L, "b_remind"), "dl:t:topik"), btn(t(L, "b_form_help"), "fh:topik")], navRow(L, "m:exams")], { img: "exams" });
  };
  S.kiip = async (ctx) => {
    const L = ctx.lang, on = await ctx.store.hasReminder(ctx.u.id, "kiip");
    return panel(ctx, `${t(L, "kiip_body")}\n${row("Socinet", `<a href="${KIIP.url}">socinet.go.kr</a>`)}\n\n${t(L, "visa_disclaimer")}\n${t(L, "checked", { d: humanDate(L, KIIP.last_checked, { year: true }), s: "socinet.go.kr" })}`,
      [[btn(on ? t(L, "b_unremind") : t(L, "b_remind"), "dl:t:kiip"), btn(t(L, "b_form_help"), "fh:kiip")], navRow(L, "m:exams")], { img: "exams" });
  };
  S.eps = (ctx) => {
    const L = ctx.lang;
    return panel(ctx, `${t(L, "eps_body")}\n${row(t(L, "tk_links"), `<a href="${EPS.url}">eps.go.kr</a> · <a href="${EPS.topik_url}">epstopik.hrdkorea.or.kr</a>`)}\n\n${t(L, "checked", { d: humanDate(L, EPS.last_checked, { year: true }), s: "eps.go.kr" })}`,
      [[btn(t(L, "b_form_help"), "fh:eps")], navRow(L, "m:exams")], { img: "exams" });
  };
  S.formHelp = (ctx, what) => {
    const L = ctx.lang, name = { topik: "TOPIK", kiip: "KIIP (사회통합프로그램)", eps: "EPS-TOPIK" }[what] || "TOPIK";
    return panel(ctx, `${t(L, "fh_title", { what: name })}\n\n${t(L, "fh_never")}`,
      [[btn(t(L, "fh_steps"), `ai:fs:${what}`)], [btn(t(L, "fh_name"), `in:name:${what}`), btn(t(L, "fh_answers"), `ai:fa:${what}`)], navRow(L, `x:${what}`)], { img: "portfolio" });
  };

  // ---------------------------------------------------------------- deadlines
  S.deadlines = async (ctx) => {
    const L = ctx.lang, id = ctx.u.id;
    const items = ["topik", "kiip", "schol", "arc", "course"];
    const on = await Promise.all(items.map((i) => ctx.store.hasReminder(id, i)));
    const kb = items.map((it, i) => [btn(`${check(on[i])}${t(L, `dl_${it}`)}`, `dl:t:${it}`)]);
    kb.push(navRow(L));
    const extra = ctx.u.arc_expiry ? `\n🪪 ${ctx.u.arc_expiry}` : "";
    return panel(ctx, `${t(L, "dl_title")}\n${t(L, "dl_intro")}${extra}\n\n${t(L, "arc_privacy")}`, kb, { img: "deadlines" });
  };

  // ---------------------------------------------------------------- portfolio / apply help / studio
  S.portfolio = async (ctx) => {
    const L = ctx.lang, u = ctx.u;
    const ent = await ctx.store.entitlement(u.id);
    const left = await quotaLeft(ctx.store, u.id, "ai", ent);
    const about = u.cv ? t(L, "about_now", { t: esc(String((u.cv) ?? "").slice(0, 300)) }) : t(L, "need_about");
    return panel(ctx, `${t(L, "pf_title")}\n${t(L, "pf_intro")}\n${t(L, "drafts_private")}\n\n${about}\n\n${t(L, "ai_left", { n: left })}`,
      [[btn(t(L, "pf_about"), "in:about")], [btn(t(L, "pf_cv"), "ai:cv"), btn(t(L, "pf_intro_letter"), "ai:intro")], [btn(t(L, "pf_improve"), "in:improve")], navRow(L)], { img: "portfolio" });
  };
  /** 4-step apply wizard. Drafts only — the bot never sends CVs, contacts employers or charges. */
  S.applyHelp = async (ctx, enc, id, step = 1) => {
    const L = ctx.lang, l = await ctx.store.listing(id);
    if (!l) return panel(ctx, t(L, "job_gone"), [navRow(L, "m:jobs")]);
    step = Math.min(4, Math.max(1, step));
    const head = `<b>${t(L, "ap_step", { n: step })}</b> · ${esc(String((l.title) ?? "").slice(0, 50))}`;
    const nav = (prev) => [btn(t(L, "b_prev"), prev), ...(step < 4 ? [btn(t(L, "b_next"), `apl_${enc}_${step + 1}`)] : [])];
    const student = ctx.u.visa === "D-2" || ctx.u.visa === "D-4";
    if (step === 1) return panel(ctx, `${head}\n${t(L, "ap_s1")}\n<i>${t(L, "ap_disc")}</i>`, [[urlBtn(t(L, "b_source"), l.url)], nav(`job_${enc}`)]);
    if (step === 2) {
      const bring = [t(L, "ap_bring"), student ? t(L, "ap_bring_d2") : null].filter(Boolean).join("\n");
      const phone = l.phone ? [[urlBtn(`📞 ${l.phone}`, `tel:${String(l.phone).replace(/[^\d+]/g, "")}`)]] : [];
      return panel(ctx, `${head}\n${bring}`, [...phone, nav(`apl_${enc}_1`)]);
    }
    if (step === 3) return panel(ctx, `${head}\n${t(L, "ap_s3")}`, [[btn(t(L, "ap_msg"), `ai:ms:${enc}`), btn(t(L, "ap_translate"), `ai:tr:${enc}`)], [btn(t(L, "ap_cover"), `ai:co:${enc}`)], nav(`apl_${enc}_2`)]);
    const k = `u:${ctx.u.id}:apps`, apps = (await ctx.store.kvGet(k)) || [];
    if (!apps.includes(id)) await ctx.store.kvSet(k, [id, ...apps].slice(0, 30));
    return panel(ctx, `${head}\n${t(L, "ap_s4")}`, [[urlBtn(t(L, "apply_open"), l.url)], [btn(t(L, "b_prev"), `apl_${enc}_3`), btn(t(L, "home"), "m:home")]]);
  };
  S.studio = async (ctx) => {
    const L = ctx.lang, ent = await ctx.store.entitlement(ctx.u.id);
    const left = await quotaLeft(ctx.store, ctx.u.id, "img", ent);
    return panel(ctx, `${t(L, "st_title")}\n${t(L, "st_intro")}\n\n${t(L, "img_left", { n: left })}`,
      [[btn(t(L, "st_banner"), "in:style:banner"), btn(t(L, "st_header"), "in:style:header")], [btn(t(L, "st_edit"), "in:photo")], navRow(L, "m:more")], { img: "studio" });
  };

  // ---------------------------------------------------------------- profile / prefs / settings
  S.profile = async (ctx) => {
    const L = ctx.lang, u = ctx.u, b = (k, d) => btn(t(L, k), d);
    const miss = missingProfile(u);
    return panel(ctx, `${t(L, "pr_title")}\n${profileLines(L, u)}${miss.length ? `\n\n${t(L, "pr_complete", { list: miss.map((k) => t(L, k)).join(", ") })}` : ""}`, [
      [b("b_edit", "pe"), b("b_lang", "m:lang")],
      [btn(t(L, "kb_saved"), "m:saved"), b("b_apps", "m:apps")],
      [b("b_deadlines", "m:dl"), b("b_safety", "m:safety"), b("b_social", "m:social")],
      [b("b_talk", "pm:talk")],
      [b("b_alerts", "m:set"), b("b_more", "m:more"), b("home", "m:home")]], { img: "profile" });
  };
  S.profileEdit = async (ctx) => {
    const L = ctx.lang, u = ctx.u, b = (k, d) => btn(t(L, k), d);
    const uni = u.uni ? uniBySlug(u.uni) : null;
    return panel(ctx, `${t(L, "pr_title")}\n${t(L, "pr_uni")}: ${uni ? uni.en : t(L, "not_set")}\n${t(L, "pr_edit")}`, [
      [b("pr_age", "e:age"), b("pr_gender", "e:gender"), b("pr_nat", "e:nat")],
      [b("pr_langs", "e:langs"), b("pr_korean", "e:korean"), b("pr_edu", "e:edu")],
      [b("pr_visa", "e:visa"), b("pr_loc", "e:loc"), b("pr_radius", "e:radius")],
      [b("pr_exp", "e:exp"), b("pr_uni", "un:0"), b("pr_prefs", "m:prefs")], navRow(L, "m:profile")]);
  };

  S.uniPick = (ctx, page = 0) => {
    const L = ctx.lang, per = 8, list = UNIS.slice(page * per, page * per + per);
    const kb = rows(list.map((x) => btn(`${ctx.u.uni === x.slug ? "✅ " : "🏫 "}${x.en}`, `us:${x.slug}`)), 2);
    const pn = []; if (page > 0) pn.push(btn(t(L, "prev"), `un:${page - 1}`)); if ((page + 1) * per < UNIS.length) pn.push(btn(t(L, "next"), `un:${page + 1}`));
    if (pn.length) kb.push(pn);
    kb.push([btn(t(L, "uni_none"), "us:-")], navRow(L, "m:profile"));
    return panel(ctx, t(L, "ask_uni"), kb, { img: "profile" });
  };
  S.prefs = (ctx) => {
    const L = ctx.lang, p = ctx.u.prefs || {}, emp = new Set(p.emp || []);
    const pays = [0, 10320, 12000, 15000];
    return panel(ctx, `${t(L, "pf_prefs_title")}\n${t(L, "pf_prefs_types")}`, [
      ...rows(["part", "full", "intern", "volunteer", "daily"].map((e) => btn(`${check(emp.has(e))}${t(L, `emp_${e}`)}`, `pf:e:${e}`)), 2),
      [btn(t(L, "min_pay", { v: p.min_pay ? `₩${p.min_pay.toLocaleString("en")}/h` : t(L, "any_pay") }), `pf:p:${pays[(pays.indexOf(p.min_pay || 0) + 1) % pays.length]}`)],
      [btn(`${check(ctx.u.weekend_only)}${t(L, "weekend_only")}`, "pf:w"), btn(`${t(L, "cats_title")} (${(p.cats || []).length})`, "pf:c")],
      navRow(L, "m:profile")], { img: "profile" });
  };
  S.cats = (ctx) => {
    const L = ctx.lang, have = new Set(ctx.u.prefs?.cats || []);
    return panel(ctx, `${t(L, "cats_title")}\n\n${t(L, "cats_hint")}`, [...rows(CATEGORIES.filter((c) => c.k !== "other").map((c) => btn(`${have.has(c.k) ? "✅" : c.e} ${t(L, `c_${c.k}`).replace(/^\S+\s/, "")}`, `pf:k:${c.k}`)), 3), navRow(L, "m:prefs")], { img: "profile" });
  };
  S.settings = (ctx) => {
    const L = ctx.lang, u = ctx.u;
    return panel(ctx, `${t(L, "set_title")}\n\n${t(L, "set_hint", { r: u.radius || 30 })}`, [
      [btn(t(L, "set_lang", { v: LOCALE_LABEL[L] }), "m:lang")],
      [btn(t(L, "set_radius", { v: u.radius || 30 }), "st:rad")],
      [btn(t(L, "set_alerts", { v: t(L, u.alerts ? "on" : "off") }), "st:al")],
      [btn(t(L, "set_weekend", { v: t(L, u.weekend_only ? "on" : "off") }), "st:wk")],
      [btn(t(L, "set_delete"), "st:del")], navRow(L, "m:more")], { img: "settings" });
  };

  // ---------------------------------------------------------------- premium
  S.premium = async (ctx) => {
    const L = ctx.lang, ent = await ctx.store.entitlement(ctx.u.id);
    const lines = [t(L, "pm_title"), "", t(L, "pm_body"), "", t(L, "free_jobs")];
    if (ent.premium) lines.push("", t(L, "pm_active", { d: new Date(ent.until * 1000 + 9 * 3600e3).toISOString().slice(0, 10) }));
    if (ent.credits) lines.push(t(L, "pm_credits", { n: ent.credits }));
    const kb = [];
    if (!payOn(ctx.env)) { lines.push("", t(L, "pm_soon")); kb.push([btn(t(L, "pm_join"), "pm:wait")], [btn(t(L, "pm_consult_req"), "bk:start")]); }
    else kb.push([btn(t(L, "pm_buy_month", { s: PRODUCTS.premium_30.stars }), "pm:buy:premium_30")], [btn(t(L, "pm_buy_pack", { s: PRODUCTS.ai_pack_50.stars }), "pm:buy:ai_pack_50")],
      [btn(t(L, "pm_consult", { s: PRODUCTS.consult_60.stars }), "bk:start")]);
    kb.push([btn(t(L, "pm_talk"), "pm:talk")], navRow(L, "m:more"));
    return panel(ctx, lines.join("\n"), kb, { img: "premium" });
  };

  S.static = (ctx, key, back = "m:more") => panel(ctx, t(ctx.lang, key) + (key === "safety_body" ? `\n\n${t(ctx.lang, "visa_disclaimer")}` : ""), [navRow(ctx.lang, back)], { img: key === "safety_body" ? "safety" : null });
  S.invite = (ctx) => {
    const L = ctx.lang, bot = ctx.env.BOT_USERNAME || "mehnatkash_korea_bot", link = `https://t.me/${bot}?start=ref_${ctx.u.id}`;
    return panel(ctx, `${t(L, "invite")}\n\n${t(L, "invite_text")}\n${link}`, [[urlBtn(t(L, "invite"), `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t(L, "invite_text"))}`)], navRow(L, "m:more")], { img: "home" });
  };
  void LIMITS; void province;
  return S;
}

// ------------------------------------------------------------------ search reach (radius → 2× → province → neighbours)
import { RADIUS_CHOICES } from "../config.js";   // F-03: one vocabulary for bot, API and Mini App
export { RADIUS_CHOICES };
const REACH_TARGET = 9, WIDE_KM = 150;
/** One normal search; if it has < 9 results, ONE wide (150 km) search, then pick the smallest step that reaches 9. ≤ 2 rank passes. */
export async function searchReach(store, u, q) {
  let res = await searchListings(store, u, q);
  const geo = u.lat !== null && u.lat !== undefined;
  if (q.nationwide || q.place?.prov || !geo || !["job", "intern"].includes(q.kind || "job")) return { res, reach: null };
  const r0 = q.radius ?? u.radius ?? 30;
  if (q.scope !== "prov" && res.length >= REACH_TARGET) return { res, reach: { k: "r", r: r0 } };
  const wide = await searchListings(store, u, { ...q, radius: WIDE_KM });
  const near = (x) => x.km === null || x.km === undefined;
  const steps = q.scope === "prov" ? [["prov", null]] : [["r2", r0 * 2], ["prov", null], ["near", WIDE_KM]];
  const test = { r2: (x, r) => (near(x) ? x.l.prov === u.prov : x.km <= r), prov: (x) => x.l.prov === u.prov, near: () => true };
  let out = res, reach = { k: "r", r: r0 };
  for (const [k, r] of steps) {
    const seen = new Set(), pick = [];
    const base = q.scope === "prov" ? res.filter((x) => test.prov(x)) : res;
    for (const x of base) { seen.add(x.l.id); pick.push(x); }
    const add = wide.filter((x) => !seen.has(x.l.id) && test[k](x, r)).sort((a, b) => (a.km ?? 999) - (b.km ?? 999) || b.score - a.score);
    out = pick.concat(add); reach = { k, r };
    if (out.length >= REACH_TARGET) break;
  }
  return { res: out, reach };
}
export function reachLine(L, reach, u) {
  const p = u.prov ? placeName(L, u.prov) : "";
  if (reach.k === "r") return t(L, "reach_r", { r: reach.r });
  if (reach.k === "r2") return t(L, "reach_r2", { r: reach.r });
  if (reach.k === "prov") return t(L, "reach_prov", { p });
  return t(L, "reach_near", { p, r: reach.r });
}
export function radiusRow(L, u, q) {
  const cur = q?.scope === "prov" ? "p" : String(u.radius || 30);
  return [...RADIUS_CHOICES.map((r) => btn(`${cur === String(r) ? "✅ " : ""}${r} km`, `rq:${r}`)), btn(`${cur === "p" ? "✅ " : ""}${t(L, "b_region")}`, "rq:p")];
}
