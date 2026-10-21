import { onMosques } from "./ui/mosques.js";
const secsToKstMidnight = () => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCHours(24, 0, 0, 0); return Math.max(60, Math.floor((d.getTime() - 9 * 3600e3 - Date.now()) / 1000)); };
import { transcribeVoice } from "./voice.js";
// Update router. Stateless: everything per-user lives in D1 (users.step, kv u:<id>:*).
import { Store } from "./store.js";
import { Telegram, TgError } from "./telegram.js";
import { t, guessLang, LOCALES, AI_LANG } from "./i18n.js";
import { LIMITS, VISAS } from "./config.js";
import { esc } from "./classify.js";
import { parseQuery, searchListings, placeName, profileComplete, scholarships, uniBySlug } from "./core/search.js";
import { province } from "./geo.js";
import { makeSections, mainKeyboard, keyboardAction, radiusRow } from "./ui/sections.js";
import { render, onSignupCallback, onSignupText, onLocation, go, langPicker, resumeStep } from "./ui/signup.js";
import { card, decodeJobId, encodeJobId } from "./ui/cards.js";
import { btn, urlBtn, navRow, panel, say, typing } from "./ui/kit.js";
import { draft, useQuota, unsafePrompt, genImage, editImage, runText, isQuotaErr, aiQuotaOff, withTimeout } from "./ai.js";
import { toggle as toggleReminder, validDate } from "./reminders.js";
import { sendInvoice, onPreCheckout, onSuccessfulPayment, paymentsOn, premiumUI } from "./payments.js";
import { onAdminCommand, isAdmin, relayToAdmin, notifyAdmin } from "./admin.js";
import { SCHOLARSHIPS } from "./curated.js";
import { onHalal, onHalalLocation, LOC_FLAG, aboutView, miniAppOn } from "./ui/halal.js";

const S = makeSections();
const CMD = /^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i;

export async function handleUpdate(env, update, { waitUntil = (p) => p, fetchImpl } = {}) {
  const store = await new Store(env.DB).init();
  const tg = new Telegram(env, fetchImpl);
  if (update.update_id !== undefined && !(await store.markUpdate(update.update_id))) return "duplicate";
  const base = { env, store, tg, waitUntil };
  try {
    if (update.callback_query) return await onCallback(base, update.callback_query);
    if (update.message) return await onMessage(base, update.message);
    if (update.inline_query) return await onInline(base, update.inline_query);
    if (update.pre_checkout_query) return await onPreCheckout(env, store, tg, update.pre_checkout_query);
    if (update.my_chat_member) return await onMyChatMember(base, update.my_chat_member);
    return "ignored";
  } catch (e) {
    console.error(JSON.stringify({ event: "update_failed", kind: Object.keys(update).find((k) => k !== "update_id"), error: String(e?.message || e).slice(0, 200) }));
    return "error";
  }
}

async function ctxFor(base, from, chatId, msgId = null) {
  let u = await base.store.user(from.id);
  const fresh = !u;
  if (!u) u = await base.store.createUser(from.id, guessLang(from.language_code));
  const ctx = { ...base, u, from, chatId, msgId, lang: LOCALES.includes(u.lang) ? u.lang : "uz", sections: S, fresh, _toast: null };
  ctx.toast = async (text, alert = false) => { ctx._toast = { text: String(text).slice(0, 190), show_alert: alert }; };
  return ctx;
}

async function limited(ctx) {
  const n = await ctx.store.hit(`rl:${ctx.u.id}`, 60);
  if (n === LIMITS.updates_per_min + 1) return "warn";
  return n > LIMITS.updates_per_min ? "drop" : null;
}

// ================================================================== callbacks
async function onCallback(base, cq) {
  const chat = cq.message?.chat;
  if (!chat || chat.type !== "private") { await base.tg.safe("answerCallbackQuery", { callback_query_id: cq.id }); return "group_cb"; }
  const ctx = await ctxFor(base, cq.from, chat.id, cq.message.message_id);
  const lim = await limited(ctx);
  if (lim) { await ctx.tg.safe("answerCallbackQuery", { callback_query_id: cq.id, text: t(ctx.lang, "rate_limited") }); return "limited"; }
  if (ctx.u.banned) { await ctx.tg.safe("answerCallbackQuery", { callback_query_id: cq.id }); return "banned"; }
  const data = String(cq.data || "");
  let answered = false;
  const answer = async () => { if (answered) return; answered = true; await ctx.tg.safe("answerCallbackQuery", { callback_query_id: cq.id, ...(ctx._toast || {}) }); };
  try {
    // Signup not finished: only signup buttons (and language) work; anything else re-renders the current step.
    if (ctx.u.step && !ctx.u.step.startsWith("in:") && !data.startsWith("s:")) {
      // Profile already usable (consent + visa) → leaving an edit/optional step is fine; otherwise re-render the step.
      if (profileComplete(ctx.u) && ctx.u.step !== "consent") { await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null; await ctx.store.kvDel(`u:${ctx.u.id}:edit`); }
      else { await ctx.toast(t(ctx.lang, "stale")); await answer(); await render(ctx, await resumeStep(ctx, ctx.u.step)); return "stale"; }
    }
    await route(ctx, data, answer);
  } catch (e) {
    if (e instanceof TgError && e.code === 403) return "blocked";
    console.error(JSON.stringify({ event: "cb_failed", data: data.slice(0, 20), error: String(e?.message || e).slice(0, 200) }));
    await ctx.toast(t(ctx.lang, "err"));
  } finally { await answer(); }
  return "cb";
}

/** Callback data that fell through to the default branch (QA: the callback audit test asserts this stays empty). */
export const UNHANDLED_CB = new Set();
async function route(ctx, data, answer) {
  let [a, b, c] = data.split(":");
  const L = () => ctx.lang;
  const clearInput = async () => { if (ctx.u.step?.startsWith("in:")) { await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null; } };
  if (a !== "s" && a !== "in" && a !== "ig" && a !== "bk") await clearInput();
  // Spec prefixes (home_/job_/flt_/apl_) are aliases of the existing routes — old callbacks keep working.
  const ALIAS = { home_jobs: "m:jobs", home_intern: "m:intern", home_schol: "m:schol", home_vol: "m:vol", home_exams: "m:exams", home_ai: "m:ai", home_profile: "m:profile", home_lang: "m:lang", flt_loc: "flt:loc", flt_pay: "flt:pay", flt_menu: "flt:menu" };
  if (ALIAS[data]) data = ALIAS[data];
  if (data.startsWith("job_")) data = "jd:" + data.slice(4);
  if (data.startsWith("apl_")) { const r = data.slice(4), k = r.lastIndexOf("_"); data = k > 0 ? `ah:${r.slice(0, k)}:${r.slice(k + 1)}` : `ah:${r}`; }
  [a, b, c] = data.split(":");
  switch (a) {
    case "noop": return null;
    case "hl": return onHalal(ctx, b, c, data.split(":")[3]);
    case "mq": return (await onMosques(ctx, b, c, data.split(":")[3])) ?? S.home(ctx);
    case "qa": { const q = await ctx.store.kvGet(`u:${ctx.u.id}:lastq`); return q ? askAI(ctx, q) : S.home(ctx); }
    case "flt": {
      const st = await ctx.store.kvGet(`u:${ctx.u.id}:res`);
      if (b === "pay") return panel(ctx, t(L(), "flt_pay_title"), [[btn("≥ ₩11,000/hr", "pf:p:11000"), btn("≥ ₩13,000/hr", "pf:p:13000")], [btn(t(L(), "any"), "pf:p:0")], [btn(t(L(), "back"), st ? "pg:cur" : "m:jobs")]]);
      if (b === "loc") return S.prefs(ctx);
      if (!st) return S.jobs(ctx);
      const q = st.q || {}, rows2 = [];
      const adj = [];
      if (q.cat || q.lang) adj.push(btn(t(L(), "rq_all"), "rq:all"));
      if (!q.nationwide) adj.push(btn(t(L(), "rq_nw"), "rq:nw"));
      if (adj.length) rows2.push(adj.slice(0, 3));
      if (!q.nationwide && !q.place?.prov && ctx.u.lat !== null && ctx.u.lat !== undefined) rows2.push(radiusRow(L(), ctx.u, q));
      rows2.push([btn(st.sort === "d" ? t(L(), "sort_best") : t(L(), "sort_deadline"), `so:${st.sort === "d" ? "b" : "d"}`), btn(t(L(), "b_salary"), "flt_pay")]);
      rows2.push([btn(t(L(), "b_results"), "pg:cur"), btn(t(L(), "home"), "m:home")]);
      return panel(ctx, t(L(), "flt_title"), rows2);
    }
    case "jd": return decodeJobId(data.slice(3)) ? S.listing(ctx, decodeJobId(data.slice(3))) : S.jobs(ctx);
    case "s": return onSignupCallback(ctx, b, data.split(":").slice(2).join(":"));
    case "l": {
      if (!LOCALES.includes(b)) return S.home(ctx);
      await ctx.store.patchUser(ctx.u.id, { lang: b }); ctx.u.lang = ctx.lang = b;
      await say(ctx, /^✅/.test(t(b, "saved")) ? t(b, "saved") : `✅ ${t(b, "saved")}`, { reply_markup: mainKeyboard(b) });
      ctx.msgId = null;
      return S.home(ctx);
    }
    case "m": {
      const map = { home: S.home, more: S.more, jobs: S.jobs, intern: S.intern, vol: S.vol, social: (x) => S.social(x, false), schol: (x) => S.schol(x), exams: S.exams, pf: S.portfolio,
        dl: S.deadlines, studio: S.studio, profile: S.profile, set: S.settings, pm: (x) => (premiumUI(x.env) ? S.premium(x) : S.profile(x)), lang: S.lang, prefs: S.prefs, saved: S.saved, invite: S.invite,
        help: (x) => S.static(x, "help_body"), halal: (x) => onHalal(x, "m"), about: (x) => { if (!miniAppOn(x)) return S.home ? S.home(x) : null; const v = aboutView(x.lang); return panel(x, v.text, v.kb); }, safety: (x) => S.static(x, "safety_body"),
        srch: (x) => askInput(x, "search", t(x.lang, "ask_search"), "m:home"),
        ai: (x) => S.portfolio(x), apps: (x) => S.apps(x) };
      return (map[b] || S.home)(ctx);
    }
    case "e": {
      const step = { age: "age", gender: "gender", nat: "nat", langs: "langs", korean: "korean", edu: "edu", visa: "visa", exp: "exp", loc: "loc", radius: "radius" }[b];
      if (!step) return S.profile(ctx);
      await ctx.store.kvSet(`u:${ctx.u.id}:edit`, 1);
      return go(ctx, step);
    }
    case "j": return S.search(ctx, { kind: "job", cat: b === "best" ? null : b, nationwide: c === "nw" }, b === "best" ? (c === "nw" ? t(L(), "nationwide") : t(L(), "best")) : t(L(), `c_${b}`));
    case "i": return S.search(ctx, { kind: "intern", lang: b === "any" ? null : b, nationwide: c === "nw" }, `${t(L(), "b_intern")}${b !== "any" ? ` · ${t(L(), `l_${b}`)}` : ""}`, { back: "m:intern" });
    case "v": return S.search(ctx, { kind: "volunteer", nationwide: true }, t(L(), "b_volunteer"), { back: "m:vol" });
    case "so2": return S.social(ctx, b === "nw");
    case "so3": {
      const cat = ["contest", "festival"].includes(b) ? b : "activity";
      // Festivals: nearest first within 50 km+ (exact coordinates); activities/contests are mostly online → nationwide.
      return S.search(ctx, { kind: "social", cat, nationwide: cat !== "festival", radius: cat === "festival" ? Math.max(ctx.u.radius || 30, 50) : undefined }, t(L(), `live_${cat === "activity" ? "activities" : cat === "contest" ? "contests" : "festivals"}`), { back: "m:social" });
    }
    case "sc": { const prefs = { ...(ctx.u.prefs || {}), schol_nw: b === "nw" }; await ctx.store.patchUser(ctx.u.id, { prefs }); ctx.u.prefs = prefs; return S.schol(ctx, b === "nw"); }
    case "pg": {
      const st = await ctx.store.kvGet(`u:${ctx.u.id}:res`);
      if (!st) return S.jobs(ctx);
      const p = b === "cur" ? st.page || 0 : +b || 0;
      if (b !== "cur") { st.page = p; await ctx.store.kvSet(`u:${ctx.u.id}:res`, st); }
      return S.page(ctx, p, st);
    }
    case "so": return S.sort(ctx, b);
    case "rq": return S.requery(ctx, b);
    case "sv": return S.savedAction(ctx, b, c);
    case "ah": { const id = decodeJobId(b); return id ? S.applyHelp(ctx, b, id, Number(c) || 1) : S.jobs(ctx); }
    case "fv": { const l = await ctx.store.listing(decodeJobId(b)); if (!l) return S.jobs(ctx); await S.toggleFav(ctx, l.id); return S.listing(ctx, l.id); }
    case "pe": return S.profileEdit(ctx);
    case "rp": {
      const enc = data.slice(3);
      return panel(ctx, t(L(), "report_ask"), [[btn(t(L(), "rr_scam"), `rr:s:${enc}`), btn(t(L(), "rr_closed"), `rr:c:${enc}`)], [btn(t(L(), "rr_discrim"), `rr:d:${enc}`), btn(t(L(), "rr_wrong"), `rr:w:${enc}`)], navRow(L(), "pg:cur")]);
    }
    case "rr": {
      const enc = data.split(":").slice(2).join(":"), ref = decodeJobId(enc), id = ref?.startsWith("ref:") ? (await ctx.store.listing(ref))?.id : ref;
      const reason = { s: "scam", c: "closed", d: "discriminatory", w: "wrong" }[b] || "other";
      if (id) {
        const r = await ctx.store.report(id, ctx.u.id, reason, LIMITS.reports_hide_at);
        if (r) { const l = await ctx.store.listing(id); ctx.waitUntil(notifyAdmin(ctx, `🚩 Report (${reason}) ${r.hidden ? "— AUTO-HIDDEN" : ""} ${r.reports}/${LIMITS.reports_hide_at}\n${esc(l?.title || id)}\n${esc(l?.url || "")}\nfrom ${ctx.u.id}`)); }
      }
      await ctx.toast(t(L(), "reported"));
      return S.page(ctx, 0);
    }
    case "x": return ({ topik: S.topik, kiip: S.kiip, eps: S.eps }[b] || S.exams)(ctx);
    case "fh": return S.formHelp(ctx, b);
    case "dl": {
      if (b !== "t") return S.deadlines(ctx);
      if ((c === "arc" || c === "course") && !(await ctx.store.hasReminder(ctx.u.id, c))) return askInput(ctx, `date:${c}`, `${t(L(), "ask_date")}${c === "arc" ? `\n${t(L(), "arc_privacy")}` : ""}`, "m:dl");
      const r = await toggleReminder(ctx.store, ctx.u, c);
      if (c === "arc" && !r.on) await ctx.store.patchUser(ctx.u.id, { arc_expiry: null });
      await ctx.toast(r.on ? t(L(), "remind_on", { what: t(L(), `dl_${c}`) }) : r.n === 0 && !r.on ? t(L(), "remind_off") : "");
      if (c === "topik") return S.topik(ctx);
      if (c === "kiip") return S.kiip(ctx);
      if (c === "schol") return S.deadlines(ctx);
      return S.deadlines(ctx);
    }
    case "sh": {
      const s = SCHOLARSHIPS.find((x) => x.id === data.slice(3));
      if (!s) return S.schol(ctx);
      const uni = s.uni ? uniBySlug(s.uni) : null;
      return runAI(ctx, "schol", { title: `${t(L(), s.t, { u: uni ? uni.en : "" })} (${s.org})` }, "m:schol");
    }
    case "ai": return aiButton(ctx, b, data.split(":").slice(2).join(":"));
    case "in": return inputButton(ctx, b, c);
    case "ig": return imageGen(ctx, b, "");
    case "un": return S.uniPick(ctx, +b || 0);
    case "us": {
      const uni = b === "-" ? null : uniBySlug(b);
      await ctx.store.patchUser(ctx.u.id, { uni: uni ? uni.slug : null }); ctx.u.uni = uni ? uni.slug : null;
      if (uni) await ctx.toast(t(L(), "uni_set", { u: uni.en }));
      return S.profile(ctx);
    }
    case "pf": return prefsButton(ctx, b, c);
    case "st": return settingsButton(ctx, b);
    case "pm": {
      if (b === "wait") { await ctx.store.joinWaitlist(ctx.u.id, "premium"); await ctx.toast(t(L(), "pm_joined"), true); return S.premium(ctx); }
      if (b === "buy") { if (!paymentsOn(ctx.env)) return S.premium(ctx); await sendInvoice(ctx, c); return null; }
      if (b === "talk") {
        const ent = await ctx.store.entitlement(ctx.u.id);
        if (premiumUI(ctx.env) && !ent.premium && !isAdmin(ctx.env, ctx.u.id)) { await ctx.toast(t(L(), "talk_only_premium"), true); return S.premium(ctx); }
        return askInput(ctx, "talk", t(L(), "talk_start"), premiumUI(ctx.env) ? "m:pm" : "m:profile");
      }
      return S.premium(ctx);
    }
    case "bk": return booking(ctx, b, c);
    default: UNHANDLED_CB.add(data); return S.home(ctx);
  }
}

// ---------------------------------------------------------------- inputs (typed text after a button)
async function askInput(ctx, state, prompt, back) {
  await ctx.store.patchUser(ctx.u.id, { step: `in:${state}` }); ctx.u.step = `in:${state}`;
  await ctx.store.kvSet(`u:${ctx.u.id}:back`, back);
  const kb = [[btn(t(ctx.lang, "cancel"), back)]];
  if (state.startsWith("style:")) kb.unshift([btn(t(ctx.lang, "skip"), `ig:${state.slice(6)}`)]);
  return panel(ctx, prompt, kb);
}
async function inputButton(ctx, what, arg) {
  const L = ctx.lang;
  if (what === "about") return askInput(ctx, "about", t(L, "ask_about"), "m:pf");
  if (what === "improve") return askInput(ctx, "improve", t(L, "ask_text"), "m:pf");
  if (what === "name") return askInput(ctx, `name:${arg || "topik"}`, t(L, "ask_name"), `fh:${arg || "topik"}`);
  if (what === "style") return askInput(ctx, `style:${arg === "header" ? "header" : "banner"}`, t(L, "ask_style"), "m:studio");
  if (what === "photo") return askInput(ctx, "photo", t(L, "ask_photo"), "m:studio");
  if (what === "search") return askInput(ctx, "search", t(L, "ask_search"), "m:home");
  return S.home(ctx);
}
async function onInputText(ctx, text) {
  const L = ctx.lang, state = ctx.u.step.slice(3), back = (await ctx.store.kvGet(`u:${ctx.u.id}:back`)) || "m:home";
  const done = async () => { await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null; };
  const clip = String(text).slice(0, LIMITS.text_max);
  if (state === "about") { await done(); await ctx.store.patchUser(ctx.u.id, { cv: clip }); ctx.u.cv = clip; await say(ctx, t(L, "about_saved")); return S.portfolio(ctx); }
  if (state === "improve") { await done(); return runAI(ctx, "improve", { text: clip }, "m:pf"); }
  if (state.startsWith("name:")) { await done(); return runAI(ctx, "romanize", { text: clip.slice(0, 120) }, `fh:${state.slice(5)}`); }
  if (state.startsWith("style:")) { await done(); return imageGen(ctx, state.slice(6), clip.slice(0, 120)); }
  if (state.startsWith("date:")) {
    const item = state.slice(5), d = clip.trim();
    if (!validDate(d)) { await say(ctx, t(L, "bad_date")); return null; }
    await done();
    if (item === "arc") { await ctx.store.patchUser(ctx.u.id, { arc_expiry: d }); ctx.u.arc_expiry = d; }
    await toggleReminder(ctx.store, ctx.u, item, d);
    await say(ctx, t(L, "remind_on", { what: `${t(L, `dl_${item}`)} · ${d}` }));
    return S.deadlines(ctx);
  }
  if (state === "talk") { await relayToAdmin(ctx, ctx.msg); await say(ctx, t(L, "talk_sent"), { reply_markup: { inline_keyboard: [[btn(t(L, "cancel"), premiumUI(ctx.env) ? "m:pm" : "m:profile")]] } }); return null; }
  if (state === "bk_city" || state === "bk_slot") return booking(ctx, state === "bk_city" ? "city" : "slot", clip.slice(0, 80));
  if (state === "search") { await done(); return freeSearch(ctx, clip, { force: true }); }
  if (state === "photo") { await say(ctx, t(L, "ask_photo")); return null; }
  await done(); void back; return S.home(ctx);
}

// ---------------------------------------------------------------- prefs / settings
async function prefsButton(ctx, b, c) {
  const p = { ...(ctx.u.prefs || {}) };
  if (b === "e") { const s = new Set(p.emp || []); s.has(c) ? s.delete(c) : s.add(c); p.emp = [...s]; }
  if (b === "p") p.min_pay = +c || 0;
  if (b === "w") { const w = ctx.u.weekend_only ? 0 : 1; await ctx.store.patchUser(ctx.u.id, { weekend_only: w }); ctx.u.weekend_only = w; return S.prefs(ctx); }
  if (b === "c") return S.cats(ctx);
  if (b === "k") { const s = new Set(p.cats || []); s.has(c) ? s.delete(c) : s.add(c); p.cats = [...s]; await ctx.store.patchUser(ctx.u.id, { prefs: p }); ctx.u.prefs = p; return S.cats(ctx); }
  await ctx.store.patchUser(ctx.u.id, { prefs: p }); ctx.u.prefs = p;
  return S.prefs(ctx);
}
async function settingsButton(ctx, b) {
  const L = ctx.lang, u = ctx.u;
  if (b === "rad") { const r = { 10: 30, 15: 30, 30: 50, 50: 10 }[u.radius] || 30; await ctx.store.patchUser(u.id, { radius: r }); u.radius = r; return S.settings(ctx); }
  if (b === "al") { const v = u.alerts ? 0 : 1; await ctx.store.patchUser(u.id, { alerts: v }); u.alerts = v; if (v) await ctx.toast(t(L, "alerts_hint"), true); return S.settings(ctx); }
  if (b === "wk") { const v = u.weekend_only ? 0 : 1; await ctx.store.patchUser(u.id, { weekend_only: v }); u.weekend_only = v; return S.settings(ctx); }
  if (b === "del") return panel(ctx, t(L, "del_confirm"), [[btn(t(L, "yes"), "st:delok"), btn(t(L, "no"), "m:set")]]);
  if (b === "delok") { await ctx.store.deleteUser(u.id); return panel(ctx, t(L, "deleted"), null); }
  return S.settings(ctx);
}

// ---------------------------------------------------------------- booking (consulting) — never paid for job search
async function booking(ctx, b, v) {
  const L = ctx.lang, key = `u:${ctx.u.id}:bk`;
  const bk = (await ctx.store.kvGet(key)) || {};
  if (b === "start") {
    await ctx.store.kvSet(key, {});
    return panel(ctx, `${t(L, "bk_title")}\n\n${t(L, "bk_topic")}`, [[btn(t(L, "bk_t_job"), "bk:t:job"), btn(t(L, "bk_t_forms"), "bk:t:forms")], [btn(t(L, "bk_t_visa"), "bk:t:visa"), btn(t(L, "bk_t_study"), "bk:t:study")], navRow(L, "m:pm")]);
  }
  if (b === "t") { bk.topic = v; await ctx.store.kvSet(key, bk); return panel(ctx, t(L, "bk_mode"), [[btn(t(L, "bk_online"), "bk:m:online"), btn(t(L, "bk_inperson"), "bk:m:inperson")], navRow(L, "bk:start")]); }
  if (b === "m") { bk.mode = v; await ctx.store.kvSet(key, bk); return panel(ctx, t(L, "bk_lang"), [[btn(t(L, "l_uz"), "bk:l:uz"), btn(t(L, "l_ru"), "bk:l:ru")], [btn(t(L, "l_en"), "bk:l:en"), btn(t(L, "l_ko"), "bk:l:ko")], navRow(L, "bk:start")]); }
  if (b === "l") { bk.lang = v; await ctx.store.kvSet(key, bk); return askInput(ctx, "bk_city", t(L, "bk_city"), "m:pm"); }
  if (b === "city") { bk.city = v; await ctx.store.kvSet(key, bk); return askInput(ctx, "bk_slot", t(L, "bk_slot"), "m:pm"); }
  if (b === "slot") {
    bk.slot = v; await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null;
    const id = await ctx.store.addBooking({ user_id: ctx.u.id, topic: bk.topic, slot: bk.slot, lang: bk.lang, city: bk.city, mode: bk.mode });
    await ctx.store.kvDel(key);
    ctx.waitUntil(notifyAdmin(ctx, `📅 Booking #${id} from ${ctx.u.id}: ${bk.topic} · ${bk.mode} · ${bk.lang} · ${esc(bk.city)} · ${esc(bk.slot)}`));
    ctx.msgId = null;
    if (bk.topic === "job") return panel(ctx, t(L, "consult_job_free", { id }), [navRow(L, "m:pm")]);   // never charge job seekers
    if (paymentsOn(ctx.env)) { await say(ctx, t(L, "bk_done", { id })); await sendInvoice(ctx, "consult_60", String(id)); return null; }
    return panel(ctx, t(L, "bk_waitlist", { id }), [navRow(L, "m:pm")]);
  }
  return S.premium(ctx);
}

// ---------------------------------------------------------------- AI
async function aiButton(ctx, task, arg) {
  const map = { cv: "cv", intro: "intro", co: "cover", ms: "msg", ti: "tips", tr: "translate", fs: "form_steps", fa: "form_answers" };
  const tk = map[task];
  if (!tk) return S.portfolio(ctx);
  if ((tk === "cv" || tk === "intro") && !ctx.u.cv) { await ctx.toast(t(ctx.lang, "need_about"), true); return S.portfolio(ctx); }
  let extra = {}, back = "m:pf";
  if (["cover", "msg", "tips", "translate"].includes(tk)) {
    const l = await ctx.store.listing(decodeJobId(arg));
    if (!l) return S.jobs(ctx);
    extra = { title: l.title, company: l.company || "", place: l.place || "", pay: l.pay_text || "", shift: l.shift || "", visa_line: l.visa_line || "" }; back = `ah:${arg}`;
  }
  if (tk === "form_steps" || tk === "form_answers") {
    const what = { topik: ["TOPIK", "https://www.topik.go.kr"], kiip: ["KIIP (Socinet)", "https://www.socinet.go.kr"], eps: ["EPS-TOPIK", "https://epstopik.hrdkorea.or.kr"] }[arg] || ["TOPIK", "https://www.topik.go.kr"];
    extra = { what: what[0], url: what[1] }; back = `fh:${arg}`;
  }
  return runAI(ctx, tk, extra, back, `ai:${task}:${arg || ""}`.slice(0, 64));
}

async function runAI(ctx, task, extra, back, retry = null) {
  const L = ctx.lang;
  const ent = await ctx.store.entitlement(ctx.u.id);
  const q = await useQuota(ctx.store, ctx.u.id, "ai", ent);
  if (!q.ok) return panel(ctx, t(L, q.reason === "global" ? "ai_busy" : premiumUI(ctx.env) ? "ai_limit" : "ai_limit_free", { n: q.limit }), [...(premiumUI(ctx.env) ? [[btn(t(L, "b_premium"), "m:pm")]] : []), navRow(L, back)]);
  await typing(ctx);
  const wait = await say(ctx, t(L, "ai_wait"));
  // The placeholder is ALWAYS replaced: draft, or a short error with Retry. Hard 20 s AI timeout keeps us inside
  // the 30 s waitUntil budget; a rejected HTML edit falls back to plain text, then to a new message.
  const put = async (text, kb, html) => {
    const p = { chat_id: ctx.chatId, text, link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: kb } };
    if (wait?.message_id && (await ctx.tg.safe("editMessageText", { ...p, message_id: wait.message_id, ...(html ? { parse_mode: "HTML" } : {}) }))) return;
    const plain = { ...p, text: html ? text.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : text };
    if (wait?.message_id && (await ctx.tg.safe("editMessageText", { ...plain, message_id: wait.message_id }))) return;
    await ctx.tg.safe("sendMessage", plain);
  };
  const job = (async () => {
    const t0 = Date.now();
    let out;
    try { out = await draft(ctx.env, L, task, ctx.u, extra, { timeoutMs: Number(ctx.env.AI_TIMEOUT_MS) || 20000 }); if (!out) throw new Error("empty"); } catch (e) {
      console.warn(JSON.stringify({ event: "ai_failed", task, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 120) }));
      const quota = isQuotaErr(e);
      await put(t(L, quota ? "ai_quota" : "ai_fail"), [...(retry && !quota ? [[btn(t(L, "b_retry"), retry)]] : []), navRow(L, back)], false);
      return;
    }
    console.log(JSON.stringify({ event: "ai_ok", task, ms: Date.now() - t0, chars: out.length }));
    const body = esc(String((out) ?? "").slice(0, 3600));
    const text = `${body}\n\n${t(L, "ai_draft_note")}\n${t(L, "drafts_private")}${q.left !== undefined ? `\n${t(L, "ai_left", { n: q.left })}` : ""}`;
    await put(text, [navRow(L, back)], true);
  })().catch((e) => console.error(JSON.stringify({ event: "ai_job_crash", error: String(e?.message || e).slice(0, 120) })));
  ctx.waitUntil(job);
  return null;
}

async function imageGen(ctx, kind, style) {
  const L = ctx.lang;
  await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null;
  if (unsafePrompt(style)) return panel(ctx, t(L, "img_blocked"), [navRow(L, "m:studio")], { fresh: true });
  const ent = await ctx.store.entitlement(ctx.u.id);
  const q = await useQuota(ctx.store, ctx.u.id, "img", ent);
  if (!q.ok) return panel(ctx, t(L, q.reason === "global" ? "ai_busy" : "img_limit", { n: q.limit }), [...(premiumUI(ctx.env) ? [[btn(t(L, "b_premium"), "m:pm")]] : []), navRow(L, "m:studio")], { fresh: true });
  await typing(ctx, "upload_photo");
  const wait = await say(ctx, t(L, "img_wait"));
  ctx.waitUntil((async () => {
    try {
      const bytes = await withTimeout(genImage(ctx.env, kind === "header" ? "header" : "banner", style), 20000);
      await ctx.tg.sendPhotoBytes(ctx.chatId, bytes, { caption: t(L, "img_done"), reply_markup: { inline_keyboard: [navRow(L, "m:studio")] } });
      await ctx.tg.safe("deleteMessage", { chat_id: ctx.chatId, message_id: wait.message_id });
    } catch (e) {
      console.warn(JSON.stringify({ event: "img_failed", error: String(e?.message || e).slice(0, 120) }));
      await ctx.tg.safe("editMessageText", { chat_id: ctx.chatId, message_id: wait.message_id, text: t(L, "img_fail") });
    }
  })());
  return null;
}

async function photoEdit(ctx, msg) {
  const L = ctx.lang;
  await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null;
  if (unsafePrompt(msg.caption || "")) return say(ctx, t(L, "img_blocked"));
  const ent = await ctx.store.entitlement(ctx.u.id);
  const q = await useQuota(ctx.store, ctx.u.id, "img", ent);
  if (!q.ok) return say(ctx, t(L, q.reason === "global" ? "ai_busy" : "img_limit", { n: q.limit }));
  const ph = [...msg.photo].sort((a, b) => b.width * b.height - a.width * a.height).find((p) => (p.file_size || 0) < 4_000_000) || msg.photo[0];
  await typing(ctx, "upload_photo");
  const wait = await say(ctx, t(L, "img_wait"));
  ctx.waitUntil((async () => {
    try {
      const out = await withTimeout((async () => editImage(ctx.env, await ctx.tg.download(ph.file_id, 4_000_000)))(), 20000);
      await ctx.tg.sendPhotoBytes(ctx.chatId, out, { caption: t(L, "img_done"), reply_markup: { inline_keyboard: [navRow(L, "m:studio")] } });
      await ctx.tg.safe("deleteMessage", { chat_id: ctx.chatId, message_id: wait.message_id });
    } catch (e) {
      console.warn(JSON.stringify({ event: "edit_failed", error: String(e?.message || e).slice(0, 120) }));
      await ctx.tg.safe("editMessageText", { chat_id: ctx.chatId, message_id: wait.message_id, text: t(L, "img_fail") });
    }
  })());
  return null;
}

// ================================================================== messages
async function onMessage(base, msg) {
  if (!msg.from || msg.from.is_bot) return "bot";
  if (msg.chat.type === "group" || msg.chat.type === "supergroup") return onGroupMessage(base, msg);
  if (msg.chat.type !== "private") return "ignored";
  if (msg.successful_payment) {
    const ctx = await ctxFor(base, msg.from, msg.chat.id);
    const p = await onSuccessfulPayment(base.env, base.store, base.tg, msg);
    await say(ctx, t(ctx.lang, "paid_ok", { what: p || "" }));
    await notifyAdmin(ctx, `⭐ Payment ${msg.successful_payment.total_amount} XTR · ${p} · user ${msg.from.id} · charge ${msg.successful_payment.telegram_payment_charge_id}`);
    return "paid";
  }
  const ctx = await ctxFor(base, msg.from, msg.chat.id);
  ctx.msg = msg;
  const lim = await limited(ctx);
  if (lim === "drop") return "limited";
  if (lim === "warn") { await say(ctx, t(ctx.lang, "rate_limited")); return "limited"; }
  if (ctx.u.banned) return "banned";
  await ctx.store.patchUser(ctx.u.id, { seen_at: Math.floor(Date.now() / 1000) });
  let text = String(msg.text || "").trim();
  // 🎤 Voice/audio → transcript, then handled exactly like typed text (talk-to-admin still relays the voice itself).
  if (!text && (msg.voice || msg.audio || msg.video_note) && ctx.u.step !== "in:talk") {
    if ((await ctx.store.hit(`voice:${ctx.u.id}`, secsToKstMidnight())) > LIMITS.voice_per_day) return say(ctx, t(ctx.lang, "voice_limit", { n: LIMITS.voice_per_day })).then(() => "voice_limit");
    const r = await transcribeVoice(base.env, base.tg, msg, ctx.lang);
    if (!r.text) return say(ctx, t(ctx.lang, r.error === "too_long" ? "voice_too_long" : r.error === "quota" ? "voice_busy" : "voice_failed")).then(() => "voice_failed");
    text = r.text;
    await say(ctx, `🎤 ${t(ctx.lang, "voice_heard")}: <i>${esc(text)}</i>`);
  }

  // Admin tools first (Ali only). Admin replies to relayed messages go back to the user.
  if (isAdmin(base.env, msg.from.id)) { const r = await onAdminCommand(ctx, msg); if (r) return r; }

  const m = text.match(CMD);
  if (m) return onCommand(ctx, m[1].toLowerCase(), (m[2] || "").trim());

  if (msg.location) {
    if (["loc", "district", "prov"].includes(ctx.u.step)) return onLocation(ctx, msg.location);
    if (await ctx.store.kvGet(LOC_FLAG(ctx.u.id))) { await say(ctx, "📍", { reply_markup: mainKeyboard(ctx.lang) }); return onHalalLocation(ctx, msg.location); }
    return say(ctx, "📍", { reply_markup: mainKeyboard(ctx.lang) });
  }
  if (msg.photo) {
    if (ctx.u.step === "in:photo") return photoEdit(ctx, msg);
    if (ctx.u.step === "in:talk") { await relayToAdmin(ctx, msg); return say(ctx, t(ctx.lang, "talk_sent")); }
    return say(ctx, t(ctx.lang, "photo_only_studio"));
  }
  if (ctx.u.step === "in:talk" && !text) { await relayToAdmin(ctx, msg); return say(ctx, t(ctx.lang, "talk_sent")); }
  if (!text) return "empty";
  if (ctx.u.step === "lang") return langPicker(ctx, "s:lang");
  if (ctx.u.step && !ctx.u.step.startsWith("in:") && profileComplete(ctx.u) && keyboardAction(text)) { await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null; await ctx.store.kvDel(`u:${ctx.u.id}:edit`); }
  if (ctx.u.step && !ctx.u.step.startsWith("in:")) { if (await onSignupText(ctx, text)) return "signup"; }
  if (!profileComplete(ctx.u) && !ctx.u.step) return startSignup(ctx);
  const kb = keyboardAction(text);
  if (kb) {
    if (ctx.u.step?.startsWith("in:")) await ctx.store.patchUser(ctx.u.id, { step: null }), (ctx.u.step = null);
    if (kb === "kb_menu") return S.home(ctx);
    if (kb === "kb_jobs") return S.jobs(ctx);
    if (kb === "kb_saved") return S.saved(ctx);
    if (kb === "kb_profile") return S.profile(ctx);
    if (kb === "kb_lang") return S.lang(ctx);
    if (kb === "kb_search") return askInput(ctx, "search", t(ctx.lang, "ask_search"), "m:home");
  }
  if (ctx.u.step?.startsWith("in:")) return onInputText(ctx, text);
  return freeSearch(ctx, text);
}

async function startSignup(ctx) {
  await ctx.store.patchUser(ctx.u.id, { step: "lang" }); ctx.u.step = "lang";
  return langPicker(ctx, "s:lang");
}

async function onCommand(ctx, cmd, arg) {
  const L = ctx.lang;
  if (cmd === "start") return onStart(ctx, arg);
  if (!profileComplete(ctx.u) && !["help", "lang", "language", "delete"].includes(cmd)) {
    if (ctx.u.step && ctx.u.step !== "lang") return render(ctx, await resumeStep(ctx, ctx.u.step));
    return startSignup(ctx);
  }
  if (ctx.u.step?.startsWith("in:")) { await ctx.store.patchUser(ctx.u.id, { step: null }); ctx.u.step = null; }
  switch (cmd) {
    case "menu": return S.home(ctx);
    case "lang": case "language": return S.lang(ctx);
    case "help": return S.static(ctx, "help_body", "m:home");
    case "search": return arg ? freeSearch(ctx, arg, { force: true }) : askInput(ctx, "search", t(L, "ask_search"), "m:home");
    // Hidden aliases (not in the command menu): kept for muscle memory and older docs.
    case "jobs": return S.jobs(ctx);
    case "profile": return S.profile(ctx);
    case "prefs": return S.prefs(ctx);
    case "settings": return S.settings(ctx);
    case "saved": return S.saved(ctx);
    case "portfolio": return S.portfolio(ctx);
    case "exams": return S.exams(ctx);
    case "deadlines": return S.deadlines(ctx);
    case "premium": return premiumUI(ctx.env) ? S.premium(ctx) : S.home(ctx);
    case "delete": return panel(ctx, t(L, "del_confirm"), [[btn(t(L, "yes"), "st:delok"), btn(t(L, "no"), "m:home")]]);
    default: return say(ctx, t(L, "unknown"), { reply_markup: mainKeyboard(L) });
  }
}

/** /start [job_<id> | ref_<uid> | uni_<slug> | city_<prov>] */
async function onStart(ctx, arg) {
  const L = ctx.lang, u = ctx.u;
  const [kind, ...rest] = String(arg || "").split("_");
  const val = rest.join("_");
  if (kind === "ref" && ctx.fresh && /^\d+$/.test(val) && +val !== u.id) await ctx.store.patchUser(u.id, { ref: +val });
  if (kind === "uni" && uniBySlug(val)) { await ctx.store.patchUser(u.id, { uni: val }); u.uni = val; }
  if (["job", "city", "uni"].includes(kind) && !profileComplete(u)) await ctx.store.kvSet(`u:${u.id}:pending`, { kind, val });
  if (!profileComplete(u)) {
    if (kind === "ref" && ctx.fresh) await say(ctx, t(L, "ref_hi"));
    if (u.step && u.step !== "lang") return render(ctx, await resumeStep(ctx, u.step));
    return startSignup(ctx);
  }
  if (u.step) { await ctx.store.patchUser(u.id, { step: null }); u.step = null; }
  await say(ctx, "🇰🇷", { reply_markup: mainKeyboard(L) }); ctx.msgId = null;
  return openDeepLink(ctx, kind, val) || S.home(ctx);
}
function openDeepLink(ctx, kind, val) {
  const L = ctx.lang;
  if (kind === "job") { const id = decodeJobId(val); if (id) return S.listing(ctx, id); }
  if (kind === "city") { const p = province(val); if (p) return S.search(ctx, { kind: "job", place: { prov: p.k, code: null, lat: p.lat, lng: p.lng } }, t(L, "city_view", { p: placeName(L, p.k) })); }
  if (kind === "uni" && uniBySlug(val)) return S.schol(ctx, true);
  if (kind === "voice") return say(ctx, t(L, "voice_tip"));
  return null;
}
// Called by sections.afterSignup through ctx.sections: show pending deep link instead of default results.
S.afterSignupDefault = S.afterSignup;
S.afterSignup = async (ctx) => {
  const pending = await ctx.store.kvGet(`u:${ctx.u.id}:pending`);
  if (pending) {
    await ctx.store.kvDel(`u:${ctx.u.id}:pending`);
    await say(ctx, t(ctx.lang, "done_signup"), { reply_markup: mainKeyboard(ctx.lang) }); ctx.msgId = null;
    const r = openDeepLink(ctx, pending.kind, pending.val);
    if (r) return r;
  }
  return S.afterSignupDefault(ctx);
};

// ---------------------------------------------------------------- free text: rules first, Workers AI only as fallback
const QUESTION_RE = /\?\s*$|^(how|what|when|where|why|which|can|could|is|are|do|does|should|qanday|qanaqa|nima|nimaga|qachon|qayer\S*|nega|mumkinmi|qancha|как|какой|какая|что|когда|где|почему|зачем|можно|сколько|нужно ли)(?=[\s?,.!]|$)/i;
const TOPIC_RE = /visa|viza|виз[аыуе]|візa|topik|kiip|eps\b|arc\b|permit|ruxsat|разрешени|hikorea|1345|soliq|налог|tax|insurance|sugʻurta|sug'urta|страхов|contract|shartnoma|договор|maosh\s?olmad|зарплат\S* не|unpaid|deport|overstay|immigration|immigratsiya|иммиграц/i;
/** What the rules understood from free text: "search" (with filters), "question" (needs an answer) or "unclear". */
export function freeIntent(text) {
  const q = parseQuery(text);
  const filters = !!(q.cat || q.prov || q.emp || q.weekend || q.lang || q.kind !== "job" || q.terms?.length || /near me|yaqin|рядом|근처/i.test(text));
  const jobWord = /\b(ish|ishi|ishlar|job|jobs|work|работ\S*|вакан\S*|subhalt|알바|일자리|채용|구인|part[-\s]?time)\b/i.test(text);
  if (QUESTION_RE.test(text.trim()) && (TOPIC_RE.test(text) || !(q.prov || q.cat))) return { kind: "question", q };
  if (TOPIC_RE.test(text) && !q.prov) return { kind: "question", q };
  if (filters || jobWord) return { kind: "search", q };
  return { kind: "unclear", q };
}
async function askAI(ctx, text) {
  const L = ctx.lang;
  const n = await ctx.store.hit(`qa:${ctx.u.id}`, 86400);
  if (n > (LIMITS.qa_per_day || 15) || !ctx.env.AI) return panel(ctx, `${t(L, "qa_title")}\n${t(L, "qa_limit")}`, [[btn(t(L, "b_jobs"), "m:jobs"), btn(t(L, "kb_search"), "m:srch")], navRow(L)]);
  await typing(ctx);
  const sys = `You are the assistant of Mehnatkash Korea, a free Telegram bot for foreigners (mostly Uzbek, Russian-speaking) living in Korea. Answer in ${AI_LANG[L] || AI_LANG.uz}, at most 5 short lines, plain text, no markdown. Topics: jobs, visas (D-2, D-4, E-9, E-7, H-2, F-4…), part-time permits (시간제취업 허가), TOPIK, KIIP, EPS-TOPIK, how to apply, wages (2026 minimum ₩10,320/h), safety. Never invent phone numbers or links other than 1345, HiKorea (hikorea.go.kr), topik.go.kr, socinet.go.kr, work24.go.kr. If the user is actually asking to FIND jobs/internships/volunteering, reply with exactly one line: SEARCH: <short English query with job type and city>. User profile: visa ${ctx.u.visa || "?"}, city ${ctx.u.prov || "?"}.`;
  let out = "";
  try { out = String(await runText(ctx.env, [{ role: "system", content: sys }, { role: "user", content: String(text).slice(0, 500) }], { maxTokens: 220, timeoutMs: 15000 }) || "").trim(); } catch (e) { console.warn(JSON.stringify({ event: "qa_failed", error: String(e?.message || e).slice(0, 120) })); out = ""; }
  const m = out.match(/^SEARCH:\s*(.{2,80})/m);
  if (m) return freeSearch(ctx, m[1], { force: true });
  if (!out) {
    // AI down (quota/timeout): non-AI answer. Questions → a short section menu + Retry; anything else → keyword search.
    if (!TOPIC_RE.test(text) && !QUESTION_RE.test(text)) return freeSearch(ctx, text, { force: true });
    await ctx.store.kvSet(`u:${ctx.u.id}:lastq`, String(text).slice(0, 300));
    return panel(ctx, `${t(L, "qa_title")}\n${t(L, aiQuotaOff() && !ctx.env.GEMINI_API_KEY ? "ai_quota" : "qa_fail")}`,
      [...(aiQuotaOff() && !ctx.env.GEMINI_API_KEY ? [] : [[btn(t(L, "b_retry"), "qa:r")]]), [btn(t(L, "b_jobs"), "m:jobs"), btn(t(L, "b_exams"), "m:exams"), btn(t(L, "b_safety"), "m:safety")], navRow(L)]);
  }
  return panel(ctx, `${t(L, "qa_title")}\n${esc(String((out.replace(/[*#`_]/g, "")) ?? "").slice(0, 1200))}\n\n${t(L, "visa_disclaimer")}\n${t(L, "qa_ai_note")}`,
    [[btn(t(L, "b_jobs"), "m:jobs"), btn(t(L, "kb_search"), "m:srch")], navRow(L)]);
}

async function freeSearch(ctx, text, { force = false } = {}) {
  const L = ctx.lang;
  if (!force) { const it = freeIntent(text); if (it.kind !== "search") return askAI(ctx, text); }
  const q = parseQuery(text);
  if (q.kind === "scholarship") return S.schol(ctx);
  if (q.kind === "social") return S.social(ctx, !!q.nationwide);
  const n = await ctx.store.hit(`sr:${ctx.u.id}`, 60);
  if (n > LIMITS.searches_per_min) return say(ctx, t(L, "rate_limited"));
  const place = q.prov ? { prov: q.prov, code: q.code, lat: q.lat, lng: q.lng } : null;
  const label = [q.cat ? t(L, `c_${q.cat}`) : q.kind === "intern" ? t(L, "b_intern") : q.kind === "volunteer" ? t(L, "b_volunteer") : t(L, "b_jobs"),
    place ? placeName(L, q.prov, q.code) : q.nationwide ? t(L, "nationwide") : null, q.emp ? t(L, `emp_${q.emp}`) : null, q.weekend ? t(L, "weekend_only") : null].filter(Boolean).join(" · ");
  ctx.msgId = null;   // results come as a new message whose header shows what was understood ("☕ Café · Busan")
  return S.search(ctx, { kind: q.kind === "scholarship" ? "job" : q.kind, cat: q.cat, lang: q.lang, nationwide: q.nationwide, place, emp: q.emp, weekend: q.weekend, terms: q.terms }, label, { back: "m:jobs" });
}

// ================================================================== inline mode (share listings)
async function onInline(base, iq) {
  const { store, tg, env } = base;
  const u = (await store.user(iq.from.id)) || { id: iq.from.id, lang: guessLang(iq.from.language_code), visa: "Other", langs: [], prefs: {}, radius: 50 };
  const L = LOCALES.includes(u.lang) ? u.lang : "uz";
  const bot = env.BOT_USERNAME || "mehnatkash_korea_bot";
  const qtext = String(iq.query || "").trim().slice(0, 100);
  let list = [];
  const jm = qtext.match(/^job_([a-z]_[A-Za-z0-9-]+)$/);
  if (jm) { const l = await store.listing(decodeJobId(jm[1])); if (l && !l.hidden && !l.flag) list = [{ l, km: null, why: [] }]; }
  else {
    const q = parseQuery(qtext);
    const place = q.prov ? { prov: q.prov, code: q.code, lat: q.lat, lng: q.lng } : null;
    list = await searchListings(store, { ...u, visa: u.visa || "Other" }, { kind: ["intern", "volunteer", "social"].includes(q.kind) ? q.kind : "job", cat: q.cat, place, terms: q.terms, nationwide: !place && (!u.prov || q.nationwide) });
  }
  // Inline pagination: 10 per page, up to 50 (Telegram asks for the next page with `offset`).
  const off = Math.max(0, Math.min(40, parseInt(iq.offset || "0", 10) || 0));
  const nextOffset = list.length > off + 10 && off + 10 < 50 ? String(off + 10) : "";
  list = list.slice(off, off + 10);
  await store.ensureRefs(list.map((r) => r.l.id));
  const results = list.map((r) => {
    const enc = encodeJobId(r.l.id);
    return { type: "article", id: enc.slice(0, 60), title: r.l.title.slice(0, 100), description: [r.l.company, r.l.prov ? placeName(L, r.l.prov) : "", r.l.pay_text].filter(Boolean).join(" · ").slice(0, 200),
      input_message_content: { message_text: `${card(L, r, null, { compact: true })}\n\n${t(L, "res_scam")}`, parse_mode: "HTML", link_preview_options: { is_disabled: true } },
      reply_markup: { inline_keyboard: [[urlBtn(t(L, "b_apply_help"), `https://t.me/${bot}?start=job_${enc}`)]] } };
  });
  await tg.call("answerInlineQuery", { inline_query_id: iq.id, results, cache_time: 300, is_personal: true, next_offset: nextOffset,
    button: results.length ? undefined : { text: t(L, "inline_none"), start_parameter: "inline" } });
  return "inline";
}

// ================================================================== groups
const SCAM_RE = /(t\.me\/(joinchat|\+)|bit\.ly|tinyurl|wa\.me\/|비자\s*(판매|팝니다|만들어)|visa\s*(for\s*sale|sell|selling)|виз[ау]\s*(продаю|продаж|за деньги|сделаю)|предоплат|оплата\s*вперед|보증금\s*입금|deposit\s*first|usdt|\bcrypto\b|крипт|ish\s*uchun\s*pul|oldindan\s*toʻlov)/i;
async function onMyChatMember(base, upd) {
  const chat = upd.chat;
  if (chat.type !== "group" && chat.type !== "supergroup") return "ignored";
  const st = upd.new_chat_member?.status;
  const cur = (await base.store.kvGet(`grp:${chat.id}`)) || {};
  if (st === "left" || st === "kicked") { await base.store.kvDel(`grp:${chat.id}`); return "left"; }
  const wasIn = !!cur.in;
  await base.store.kvSet(`grp:${chat.id}`, { ...cur, in: 1, admin: st === "administrator" ? 1 : 0 });
  if (!wasIn) {
    const L = guessLang(upd.from?.language_code);
    await base.tg.safe("sendMessage", { chat_id: chat.id, text: `${t(L, "group_hi", { p: cur.prov ? placeName(L, cur.prov) : "🇰🇷" })}\n${t(L, "group_setcity")}`, parse_mode: "HTML" });
  }
  return "member";
}
async function onGroupMessage(base, msg) {
  const { store, tg, env } = base;
  const g = (await store.kvGet(`grp:${msg.chat.id}`)) || {};
  const L = guessLang(msg.from.language_code);
  const text = String(msg.text || msg.caption || "");
  const bot = env.BOT_USERNAME || "mehnatkash_korea_bot";
  if (g.admin && SCAM_RE.test(text)) {
    const m = await tg.safe("getChatMember", { chat_id: msg.chat.id, user_id: msg.from.id });
    if (m && !["administrator", "creator"].includes(m.status)) {
      await tg.safe("deleteMessage", { chat_id: msg.chat.id, message_id: msg.message_id });
      if ((await store.hit(`gscam:${msg.chat.id}`, 600)) === 1) await tg.safe("sendMessage", { chat_id: msg.chat.id, text: t(L, "group_scam_del") });
      return "scam_deleted";
    }
  }
  const m = text.match(CMD);
  if (!m) return "group_text";
  if (/@/.test(text.split(/\s/)[0]) && !new RegExp(`@${bot}\\b`, "i").test(text.split(/\s/)[0])) return "other_bot";
  const cmd = m[1].toLowerCase(), arg = (m[2] || "").trim();
  if ((await store.hit(`grl:${msg.chat.id}`, 60)) > 10) return "limited";
  if (cmd === "city") {
    const mem = await tg.safe("getChatMember", { chat_id: msg.chat.id, user_id: msg.from.id });
    if (!mem || !["administrator", "creator"].includes(mem.status)) return tg.safe("sendMessage", { chat_id: msg.chat.id, text: t(L, "group_admin_only"), reply_to_message_id: msg.message_id });
    const q = parseQuery(arg);
    if (!q.prov) return tg.safe("sendMessage", { chat_id: msg.chat.id, text: t(L, "group_setcity") });
    await store.kvSet(`grp:${msg.chat.id}`, { ...g, in: 1, prov: q.prov, code: q.code, lat: q.lat, lng: q.lng });
    return tg.safe("sendMessage", { chat_id: msg.chat.id, text: t(L, "city_set", { p: placeName(L, q.prov, q.code) }) });
  }
  if (cmd === "jobs" || cmd === "search") {
    if (!g.prov) return tg.safe("sendMessage", { chat_id: msg.chat.id, text: t(L, "group_setcity") });
    const q = parseQuery(arg);
    const guest = { id: 0, visa: "Other", langs: [], prefs: {}, radius: 50, prov: g.prov, code: g.code, lat: g.lat, lng: g.lng, korean: "0" };
    const list = (await searchListings(store, guest, { kind: q.kind === "intern" ? "intern" : "job", cat: q.cat, radius: 50 })).slice(0, 3);
    const body = list.length ? list.map((r, i) => card(L, r, i, { compact: true })).join("\n\n") : t(L, "res_none");
    return tg.safe("sendMessage", { chat_id: msg.chat.id, text: `${t(L, "city_view", { p: placeName(L, g.prov, g.code) })}\n\n${body}\n\n${t(L, "res_scam")}`, parse_mode: "HTML",
      link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[urlBtn(t(L, "group_open_bot"), `https://t.me/${bot}?start=city_${g.prov}`)]] } });
  }
  return "group_cmd";
}
void VISAS; void scholarships; void TgError;
