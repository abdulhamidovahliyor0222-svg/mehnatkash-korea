// Signup state machine: language → 3 steps (Step x/3) → first results (with a one-line summary). Visa is required; the other
// questions can be skipped. Every step has Back/Cancel; stale buttons re-render the current step.
import { t, LOCALES, LOCALE_LABEL } from "../i18n.js";
import { VISAS, RADIUS_CHOICES } from "../config.js";
import { CATEGORIES } from "../classify.js";
export const EXP_CATS = CATEGORIES.filter((c) => c.k !== "other");
import { PROVINCES, province, districtsOf, districtByCode, nearestDistrict } from "../geo.js";
import { placeName } from "../core/search.js";
import { btn, rows, panel, say, check } from "./kit.js";

export const NATS = ["uzbekistan", "kazakhstan", "kyrgyzstan", "tajikistan", "russia", "vietnam", "nepal", "indonesia", "mongolia", "china", "other"];
export const LANGS = ["ko", "en", "uz", "ru", "zh", "ja"];
export const EDUS = ["hs", "student", "prospective", "bachelor", "master", "none"];
// Short front flow (owner 2026-10-21 13:38 KST): lang → consent (1/3) → visa (2/3) → loc/prov/district + radius (3/3) → results.
// age, gender, nat, langs, korean, edu/major/year, exp are no longer asked up front; they stay editable from the profile (e:<step>).
// 13:50 KST: consent step removed — consent is implicit when the language is picked; privacy + scam note sit on top of the visa screen.
const NUM = { visa: 1, loc: 2, prov: 2, district: 2, radius: 2 };
export const TOTAL = 2;
/** Profile-edit chains (old groups): langs→korean and edu→major→year continue; everything else returns to the profile. */
const GROUP = { consent: 1, age: 2, gender: 3, nat: 4, langs: 5, korean: 5, edu: 6, major: 6, year: 6, visa: 7, exp: 7, loc: 8, prov: 8, district: 8, radius: 8 };
export const PROFILE_ONLY = new Set(["age", "gender", "nat", "langs", "korean", "edu", "major", "year", "exp"]);
const PREV = { consent: "lang", visa: "lang", loc: "visa", prov: "loc", district: "prov", radius: "loc", summary: "radius",
  age: "consent", gender: "consent", nat: "consent", langs: "consent", korean: "langs", edu: "consent", major: "edu", year: "major", exp: "visa" };
const front = (u) => (u.visa ? "loc" : "visa");

export const isEditing = async (ctx) => !!(await ctx.store.kvGet(`u:${ctx.u.id}:edit`));

export function nextStep(step, u) {
  switch (step) {
    case "lang": return front(u);
    case "consent": return "visa";
    case "visa": return "loc";
    case "loc": case "prov": case "district": return "radius";
    case "radius": return "summary";
    // profile-only fields: continue inside their edit group, otherwise the next valid front step (never stuck)
    case "langs": return "korean";
    case "edu": return u.edu === "student" || u.edu === "prospective" ? "major" : front(u);
    case "major": return u.edu === "student" ? "year" : front(u);
    case "age": case "gender": case "nat": case "korean": case "year": return front(u);
    case "exp": return "loc";
    default: return null;
  }
}

/** Where to resume a user whose saved step was removed from the front flow (not while editing from the profile). */
export async function resumeStep(ctx, step) {
  if (step === "consent") {   // old consent screen → implicit consent, continue at visa
    const p = { step: front(ctx.u), ...(ctx.u.consent_at ? {} : { consent_at: Math.floor(Date.now() / 1000) }) };
    await ctx.store.patchUser(ctx.u.id, p); Object.assign(ctx.u, p); return p.step;
  }
  if (!PROFILE_ONLY.has(step) || (await isEditing(ctx))) return step;
  const nx = front(ctx.u);
  await ctx.store.patchUser(ctx.u.id, { step: nx }); ctx.u.step = nx;
  return nx;
}
/** Profile fields not filled yet (for the gentle "complete your profile" prompt). */
export function missingProfile(u) {
  const m = [];
  if (u.age == null) m.push("pr_age"); if (!u.gender) m.push("pr_gender"); if (!u.nationality) m.push("pr_nat");
  if (!(u.langs || []).length) m.push("pr_langs"); if (u.korean == null) m.push("pr_korean"); if (!u.edu) m.push("pr_edu");
  if (!(u.prefs?.exp || []).length) m.push("pr_exp");
  return m;
}

// ------------------------------------------------------------------ value labels (profile + summary)
export const val = {
  gender: (L, v) => (v ? t(L, v) : t(L, "not_set")),
  nat: (L, v) => (v ? t(L, `n_${v}`) : t(L, "not_set")),
  langs: (L, v) => (v?.length ? v.map((x) => t(L, `l_${x}`)).join(", ") : t(L, "not_set")),
  korean: (L, v) => (v !== null && v !== undefined ? t(L, `k${v}`) : t(L, "not_set")),
  edu: (L, u) => (u.edu ? `${t(L, `e_${u.edu}`)}${u.major ? ` · ${u.major}` : ""}${u.edu === "student" && u.study_year !== null && u.study_year !== undefined ? ` · ${t(L, `y${u.study_year}`)}` : ""}` : t(L, "not_set")),
  visa: (L, v) => (v === "Other" ? t(L, "visa_Other") : v || t(L, "not_set")),
  loc: (L, u) => (u.prov ? placeName(L, u.prov, u.code) : t(L, "nationwide")),
};
export function profileLines(L, u) {
  return [
    `${t(L, "pr_age")}: ${u.age ?? t(L, "not_set")}`, `${t(L, "pr_gender")}: ${val.gender(L, u.gender)}`, `${t(L, "pr_nat")}: ${val.nat(L, u.nationality)}`,
    `${t(L, "pr_langs")}: ${val.langs(L, u.langs)}`, `${t(L, "pr_korean")}: ${val.korean(L, u.korean)}`, `${t(L, "pr_edu")}: ${val.edu(L, u)}`,
    `${t(L, "pr_visa")}: <b>${val.visa(L, u.visa)}</b>`, `${t(L, "pr_exp")}: ${(u.prefs?.exp || []).length ? u.prefs.exp.map((c) => t(L, `c_${c}`)).join(", ") : t(L, "not_set")}`, `${t(L, "pr_loc")}: ${val.loc(L, u)}`, `${t(L, "pr_radius")}: ${t(L, "km", { n: u.radius || 15 })}`,
  ].join("\n");
}

// ------------------------------------------------------------------ rendering
function frame(ctx, step, body, kb, { back = true } = {}) {
  const L = ctx.lang;
  const head = ctx._editing ? `${t(L, "edit_head")}\n\n`
    : NUM[step] ? `<b>${t(L, "step", { n: NUM[step], total: TOTAL })}</b> ${"●".repeat(NUM[step])}${"○".repeat(TOTAL - NUM[step])}\n\n` : "";
  const nav = [];
  if (back && PREV[step]) nav.push(btn(t(L, "back"), `s:back:${step}`));
  nav.push(btn(t(L, "cancel"), `s:cancel:${step}`));
  return panel(ctx, head + body, [...kb, nav], { img: "signup" });
}

export async function langPicker(ctx, prefix = "l") {
  return panel(ctx, "🌐 <b>Tilni tanlang · Тилни танланг\nChoose your language · Выберите язык</b>", rows(LOCALES.map((l) => btn(LOCALE_LABEL[l], `${prefix}:${l}`)), 2), { img: "signup" });
}

export async function render(ctx, step) {
  const L = ctx.lang, u = ctx.u, k = (s, v) => `s:${s}:${v}`;
  if (ctx._editing === undefined && step !== "lang" && step !== "summary") ctx._editing = await isEditing(ctx);
  switch (step) {
    case "lang": return langPicker(ctx, "s:lang");
    case "consent":
      return frame(ctx, step, `${t(L, "welcome")}\n\n${t(L, "privacy")}\n\n${t(L, "scam_onboard")}`, [[btn(t(L, "agree"), k(step, "yes")), btn(t(L, "decline"), k(step, "no"))]], { back: false });
    case "age": return frame(ctx, step, t(L, "ask_age"), [[btn(t(L, "skip"), k(step, "skip"))]]);
    case "gender": return frame(ctx, step, t(L, "ask_gender"), [[btn(t(L, "male"), k(step, "male")), btn(t(L, "female"), k(step, "female"))], [btn(t(L, "skip"), k(step, "skip"))]]);
    case "nat": return frame(ctx, step, t(L, "ask_nat"), [...rows(NATS.map((n) => btn(t(L, `n_${n}`), k(step, n))), 2), [btn(t(L, "skip"), k(step, "skip"))]]);
    case "langs": {
      const have = new Set(u.langs || []);
      return frame(ctx, step, t(L, "ask_langs"), [...rows(LANGS.map((x) => btn(`${check(have.has(x))}${t(L, `l_${x}`)}`, k(step, `t.${x}`))), 2), [btn(t(L, "done"), k(step, "done"))]]);
    }
    case "korean": return frame(ctx, step, t(L, "ask_korean"), rows([0, 1, 2, 3, 4, 5, 6].map((n) => btn(`${n === +u.korean && u.korean !== null ? "✅ " : ""}${t(L, `k${n}`)}`, k(step, n))), 2));
    case "edu": return frame(ctx, step, t(L, "ask_edu"), [...rows(EDUS.map((e) => btn(t(L, `e_${e}`), k(step, e))), 2), [btn(t(L, "skip"), k(step, "skip"))]]);
    case "major": return frame(ctx, step, t(L, "ask_major"), [[btn(t(L, "skip"), k(step, "skip"))]]);
    case "year": return frame(ctx, step, t(L, "ask_year"), rows([0, 1, 2, 3, 4, 5].map((n) => btn(t(L, `y${n}`), k(step, n))), 3));
    case "visa": return frame(ctx, step, `${ctx._editing ? "" : `${t(L, "welcome")}\n\n${t(L, "privacy")}\n${t(L, "scam_onboard")}\n<i>${t(L, "agree_note")}</i>\n\n`}${t(L, "ask_visa")}`, rows(VISAS.map((v) => btn(`${v === u.visa ? "✅ " : "🛂 "}${v === "Other" ? t(L, "visa_Other") : v}`, k(step, v))), 3));
    case "exp": {
      const have = new Set(u.prefs?.exp || []);
      return frame(ctx, step, t(L, "ask_exp"), [...rows(EXP_CATS.map((c) => btn(`${have.has(c.k) ? "✅" : c.e} ${t(L, `c_${c.k}`).replace(/^\S+\s/, "")}`, k(step, `t.${c.k}`))), 3),
        [btn(t(L, "done"), k(step, "done")), btn(t(L, "skip"), k(step, "skip"))]]);
    }
    case "loc": return frame(ctx, step, t(L, "ask_loc"), [[btn(t(L, "share_loc"), k(step, "share")), btn(t(L, "pick_city"), k(step, "pick"))], [btn(t(L, "skip_loc"), k(step, "skip"))]]);
    case "prov": return frame(ctx, step, t(L, "ask_prov"), rows(PROVINCES.map((p) => btn(`📍 ${placeName(L, p.k)}`, k(step, p.k))), 3));
    case "district": {
      const p = province(u.prov); const page = ctx.page || 0; const all = districtsOf(u.prov).filter((d) => !d.city || districtsOf(u.prov).length < 4);
      const per = 12, slice = all.slice(page * per, page * per + per);
      const kb = [[btn(t(L, "whole_prov", { p: placeName(L, p.k) }), k(step, "P"))], ...rows(slice.map((d) => btn(d.en, k(step, d.c))), 3)];
      const pn = [];
      if (page > 0) pn.push(btn(t(L, "prev"), `s:dpg:${page - 1}`));
      if ((page + 1) * per < all.length) pn.push(btn(t(L, "next"), `s:dpg:${page + 1}`));
      if (pn.length) kb.push(pn);
      return frame(ctx, step, t(L, "ask_district", { p: placeName(L, p.k) }), kb);
    }
    case "radius": return frame(ctx, step, `${u.prov ? t(L, "loc_saved", { p: placeName(L, u.prov, u.code) }) + "\n\n" : ""}${t(L, "ask_radius")}`,
      [RADIUS_CHOICES.map((r) => btn(`${r === u.radius ? "✅ " : "📏 "}${t(L, "km", { n: r })}`, k(step, r)))]);
    case "summary":
      return panel(ctx, `${t(L, "summary")}\n\n${profileLines(L, u)}`, [[btn(t(L, "confirm"), "s:summary:ok")], [btn(t(L, "edit"), "s:summary:edit"), btn(t(L, "restart"), "s:summary:restart")]], { img: "signup" });
    default: return null;
  }
}

// ------------------------------------------------------------------ transitions
export async function go(ctx, step, patch = {}) {
  patch.step = step;
  await ctx.store.patchUser(ctx.u.id, patch);
  Object.assign(ctx.u, patch);
  if (step === null) return null;
  return render(ctx, step);
}

/** After a step's value is stored: next step, or back to the profile when editing. */
export async function advance(ctx, from, patch = {}) {
  Object.assign(ctx.u, patch);
  const nx = nextStep(from, ctx.u);
  const editing = await isEditing(ctx);
  const sameGroup = (a, b) => GROUP[a] && GROUP[a] === GROUP[b];
  if (editing && !(nx && sameGroup(from, nx)) && !(from === "loc" || from === "prov" || from === "district")) {
    await ctx.store.kvDel(`u:${ctx.u.id}:edit`);
    await ctx.store.patchUser(ctx.u.id, { ...patch, step: null }); ctx.u.step = null;
    return ctx.sections.profile(ctx);
  }
  if (nx === "summary") { await go(ctx, null, patch); return ctx.sections.afterSignup(ctx); }   // summary folded into the first results
  return go(ctx, nx, patch);
}

/** Callback "s:<step>:<value>". Returns true when handled. */
export async function onSignupCallback(ctx, step, v) {
  const u = ctx.u, L = ctx.lang;
  if (step === "back") {
    if (v !== u.step) return stale(ctx);
    if (await isEditing(ctx) && !["korean", "major", "year", "district", "radius", "prov"].includes(v)) { await ctx.store.kvDel(`u:${u.id}:edit`); await go(ctx, null); return ctx.sections.profile(ctx); }
    return go(ctx, PREV[v] || "lang");
  }
  if (step === "cancel") {
    if (await isEditing(ctx) || u.consent_at && u.visa && u.step !== "consent") { await ctx.store.kvDel(`u:${u.id}:edit`); await go(ctx, null); return ctx.sections.home(ctx); }
    await ctx.store.deleteUser(u.id);
    return panel(ctx, t(L, "declined"), null);
  }
  if (step === "dpg") { if (u.step !== "district") return stale(ctx); ctx.page = +v || 0; return render(ctx, "district"); }
  if (step === "lang") {
    await ctx.store.patchUser(u.id, { lang: v }); u.lang = ctx.lang = v;
    return advance(ctx, "lang", ctx.u.consent_at ? {} : { consent_at: Math.floor(Date.now() / 1000) });   // implicit consent
  }
  if (step === "summary") {
    if (u.step !== "summary") return stale(ctx);
    if (v === "ok") { await go(ctx, null); return ctx.sections.afterSignup(ctx); }
    if (v === "restart") return go(ctx, "visa");
    await go(ctx, null); return ctx.sections.profile(ctx);
  }
  if (step !== u.step) return stale(ctx);
  switch (step) {
    case "consent":
      if (v === "no") { await ctx.store.deleteUser(u.id); return panel(ctx, t(L, "declined"), null); }
      return advance(ctx, step, { consent_at: Math.floor(Date.now() / 1000) });
    case "age": return advance(ctx, step, v === "skip" ? {} : {});
    case "gender": return advance(ctx, step, { gender: v === "skip" ? null : v });
    case "nat": return advance(ctx, step, { nationality: v === "skip" ? null : v });
    case "langs": {
      if (v === "done") return advance(ctx, step, { langs: u.langs || [] });
      const x = v.slice(2); const s = new Set(u.langs || []); s.has(x) ? s.delete(x) : s.add(x);
      const langs = LANGS.filter((l) => s.has(l));
      await ctx.store.patchUser(u.id, { langs }); u.langs = langs;
      return render(ctx, "langs");
    }
    case "korean": return advance(ctx, step, { korean: String(Math.max(0, Math.min(6, +v || 0))) });
    case "edu": return advance(ctx, step, v === "skip" ? { edu: null } : { edu: v, ...(v !== "student" ? { study_year: null } : {}) });
    case "major": return advance(ctx, step, {});
    case "year": return advance(ctx, step, { study_year: +v });
    case "visa": if (!VISAS.includes(v)) return stale(ctx); return advance(ctx, step, { visa: v });
    case "exp": {
      if (v === "done" || v === "skip") return advance(ctx, step, {});
      const c = v.slice(2); if (!EXP_CATS.some((x) => x.k === c)) return stale(ctx);
      const p = { ...(u.prefs || {}) }; const s = new Set(p.exp || []); s.has(c) ? s.delete(c) : s.add(c); p.exp = [...s];
      await ctx.store.patchUser(u.id, { prefs: p }); u.prefs = p;
      return render(ctx, "exp");
    }
    case "loc":
      if (v === "skip") return advance(ctx, step, { prov: null, code: null, lat: null, lng: null, place: null });
      if (v === "pick") return go(ctx, "prov");
      await say(ctx, t(L, "loc_hint"), { reply_markup: { keyboard: [[{ text: t(L, "share_loc"), request_location: true }], [{ text: t(L, "cancel") }]], resize_keyboard: true, one_time_keyboard: true } });
      return null;
    case "prov": { const p = province(v); if (!p) return stale(ctx); ctx.page = 0; return go(ctx, "district", { prov: p.k, code: null, lat: p.lat, lng: p.lng, place: p.en }); }
    case "district": {
      if (v === "P") { const p = province(u.prov); return advance(ctx, step, { code: null, lat: p.lat, lng: p.lng, place: p.en }); }
      const d = districtByCode(v); if (!d) return stale(ctx);
      return advance(ctx, step, { prov: d.p, code: d.c, lat: d.lat, lng: d.lng, place: d.en });
    }
    case "radius": return advance(ctx, step, { radius: RADIUS_CHOICES.includes(+v) ? +v : 30 });
  }
  return stale(ctx);
}

export async function stale(ctx) {
  await ctx.toast(t(ctx.lang, "stale"));
  if (ctx.u.step) return render(ctx, ctx.u.step);
  return ctx.sections.home(ctx);
}

/** Text typed while a signup step expects input. Returns true if consumed. */
export async function onSignupText(ctx, text) {
  const u = ctx.u, L = ctx.lang;
  if (u.step === "age") {
    const n = parseInt(String(text).replace(/[^\d]/g, ""), 10);
    if (!(n >= 16 && n <= 80)) { await say(ctx, t(L, "bad_age")); return true; }
    ctx.msgId = null; await advance(ctx, "age", { age: n }); return true;
  }
  if (u.step === "major") { ctx.msgId = null; await advance(ctx, "major", { major: String(text).slice(0, 80) }); return true; }
  if (u.step === "loc" && text === t(L, "cancel")) { await say(ctx, "👌", { reply_markup: { remove_keyboard: true } }); ctx.msgId = null; await render(ctx, "loc"); return true; }
  if (u.step && u.step !== "summary") { ctx.msgId = null; await render(ctx, u.step); return true; }
  return false;
}

/** Shared location (signup step 8 or later from profile/settings). */
export async function onLocation(ctx, loc) {
  const L = ctx.lang;
  const { latitude: lat, longitude: lng } = loc;
  if (!(lat > 33 && lat < 38.7 && lng > 124.5 && lng < 131.9)) { await say(ctx, t(L, "loc_outside"), { reply_markup: { remove_keyboard: true } }); ctx.msgId = null; return go(ctx, "prov"); }
  const d = nearestDistrict(lat, lng);
  await say(ctx, t(L, "loc_saved", { p: placeName(L, d.p, d.c) }), { reply_markup: { remove_keyboard: true } });
  ctx.msgId = null;
  return advance(ctx, ctx.u.step === "loc" ? "loc" : "district", { prov: d.p, code: d.c, lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000, place: d.en });
}
