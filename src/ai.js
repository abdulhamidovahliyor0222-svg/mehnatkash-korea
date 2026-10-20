// AI helpers: swappable text provider (Workers AI by default, any OpenAI-compatible API via env), image generation /
// light edits on Workers AI, per-user daily quotas, a global cap and a prompt safety filter. Drafts only — nothing is sent anywhere.
import { LIMITS } from "./config.js";
import { AI_LANG } from "./i18n.js";

// gemma-4 took 18–25 s+ per draft live (2026-10-19) → past the 30 s waitUntil budget. llama-3.3-70b-fast: 3–9 s.
export const TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const TEXT_FALLBACK = "@cf/meta/llama-3.1-8b-instruct-fast";
export const IMG_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const EDIT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";

const kstMidnight = () => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCHours(24, 0, 0, 0); return Math.floor((d.getTime() - 9 * 3600e3) / 1000); };
const secsToMidnight = () => Math.max(60, kstMidnight() - Math.floor(Date.now() / 1000));

/** Check + consume quota. Returns { ok, left, reason: "user"|"global" }. */
export async function useQuota(store, uid, kind, ent) {
  const isImg = kind === "img";
  const perDay = ent?.premium ? (isImg ? LIMITS.img_premium_per_day : LIMITS.ai_premium_per_day) : (isImg ? LIMITS.img_free_per_day : LIMITS.ai_free_per_day);
  const g = await store.peek(`${kind}g`);
  if (g >= (isImg ? LIMITS.img_global_per_day : LIMITS.ai_global_per_day)) return { ok: false, reason: "global", limit: perDay };
  const used = await store.peek(`${kind}:${uid}`);
  if (used >= perDay) {
    if (ent?.credits > 0 && (await store.useCredit(uid))) { await store.hit(`${kind}g`, secsToMidnight()); return { ok: true, left: 0, credit: true }; }
    return { ok: false, reason: "user", limit: perDay };
  }
  await store.hit(`${kind}:${uid}`, secsToMidnight());
  await store.hit(`${kind}g`, secsToMidnight());
  return { ok: true, left: perDay - used - 1 };
}
export async function quotaLeft(store, uid, kind, ent) {
  const perDay = ent?.premium ? (kind === "img" ? LIMITS.img_premium_per_day : LIMITS.ai_premium_per_day) : (kind === "img" ? LIMITS.img_free_per_day : LIMITS.ai_free_per_day);
  return Math.max(0, perDay - (await store.peek(`${kind}:${uid}`))) + (ent?.credits || 0);
}

// ------------------------------------------------------------------ safety
const BLOCK = [
  /passport|pasport|паспорт|여권/i, /\bid ?card|identity card|외국인등록증|신분증|\barc\b|residence card|удостоверени/i,
  /diploma|degree certificate|certificate|transcript|диплом|аттестат|сертификат|졸업증명|성적증명|자격증|guvohnoma|diplom|sertifikat/i,
  /visa (sticker|stamp)|비자 스티커|driver'?s? licen[cs]e|운전면허|права водител/i, /bank (card|statement)|통장|выписк|банковск/i,
  /\bnud(e|ity)|naked|nsfw|porn|sex|эрот|голы|야한|누드|yalangʻoch/i, /gore|blood|kill|weapon|gun|оружи|총기|qurol/i,
  /\b(child|kid|minor)s?\b.*(bikini|nude|sexy)/i, /deepfake|face ?swap|someone else'?s face/i, /stamp|seal|도장|печать|muhr/i,
];
export const unsafePrompt = (s) => BLOCK.some((re) => re.test(String(s || "")));
const clean = (s, n = 600) => String(s || "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);

// ------------------------------------------------------------------ text
function textResult(r) {
  if (!r) return "";
  if (typeof r === "string") return r;
  if (r.response) return typeof r.response === "string" ? r.response : JSON.stringify(r.response);
  const c = r.choices?.[0]?.message?.content ?? r.result?.response;
  return typeof c === "string" ? c : "";
}

/** Rejects after ms — Workers AI calls can hang past the 30 s waitUntil budget, which silently kills the edit. */
export const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`ai timeout ${ms}ms`)), ms))]);
// Workers AI daily quota (error 4006) → stop calling until the 00:00 UTC reset (per isolate; saves wasted calls).
let aiOffUntil = 0;
export const aiQuotaOff = () => Date.now() < aiOffUntil;
export const _resetAiQuota = () => { aiOffUntil = 0; };
export const isQuotaErr = (e) => /4006|daily free allocation|ai quota/i.test(String(e?.message || e));
export const SMALL_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
export const GEMINI_MODEL = "gemini-flash-lite-latest";   // 2026-10-20 live: flash-latest timed out / 503, 2.0/2.5-flash 404, lite ~0.7 s

async function gemini(env, messages, maxTokens, ms, fetchImpl) {
  const base = (env.GEMINI_BASE_URL || GEMINI_BASE).replace(/\/$/, "");
  const res = await withTimeout(fetchImpl(`${base}/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${env.GEMINI_API_KEY}` },
    body: JSON.stringify({ model: env.GEMINI_MODEL || GEMINI_MODEL, messages, max_tokens: maxTokens, temperature: 0.4,
      ...((env.GEMINI_REASONING || "low") !== "off" ? { reasoning_effort: env.GEMINI_REASONING || "low" } : {}) }) }), ms);
  if (!res.ok) throw new Error(`gemini http ${res.status}`);
  return textResult(await res.json()).trim();
}

/**
 * Text generation with a fallback chain. Workers AI: llama-3.1-8b-fast for short tasks, 70b-fast for long drafts
 * (long=true). On Workers AI quota (4006) / timeout / error → Gemini (OpenAI-compatible) when GEMINI_API_KEY is set.
 * While the 4006 cooldown is active, Gemini goes first and Workers AI is skipped.
 */
export async function runText(env, messages, { maxTokens = 400, fetchImpl = fetch, timeoutMs = 20000, long = false } = {}) {
  const deadline = Date.now() + timeoutMs;
  if (env.AI_PROVIDER === "openai" && env.AI_BASE_URL && env.AI_API_KEY) {
    const res = await fetchImpl(`${env.AI_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({ model: env.AI_TEXT_MODEL || "gpt-4o-mini", messages, max_tokens: maxTokens, temperature: 0.4 }) });
    if (!res.ok) throw new Error(`ai http ${res.status}`);
    return textResult(await res.json()).trim();
  }
  const ok = (out) => out && (out.length >= 20 || maxTokens <= 250);
  const hasGemini = !!env.GEMINI_API_KEY;
  const steps = [];
  if (env.AI && !aiQuotaOff()) {
    const wm = long ? [env.AI_TEXT_MODEL || TEXT_MODEL, env.AI_SMALL_MODEL || SMALL_MODEL] : [env.AI_SMALL_MODEL || SMALL_MODEL];
    for (const m of wm) steps.push(["cf", m]);
  }
  if (hasGemini) steps.push(["gemini"]);
  if (!steps.length) throw new Error(aiQuotaOff() ? "ai quota cooldown (4006)" : "no AI binding");
  let lastErr;
  for (const [i, [kind, m]] of steps.entries()) {
    const rest = steps.length - i;
    // leave time for later steps: this one gets its share of what remains (first of 2+ gets ~60%)
    const left = deadline - Date.now(), share = rest > 1 ? Math.round(left * 0.6) : left;
    if (share < 2500) { lastErr = lastErr || new Error("ai timeout"); break; }
    try {
      if (kind === "gemini") { const out = await gemini(env, messages, maxTokens, share, fetchImpl); if (ok(out)) return out; continue; }
      if (aiQuotaOff()) continue;
      const r = await withTimeout(env.AI.run(m, { messages, max_tokens: maxTokens, temperature: 0.4 }), share);
      const out = textResult(r).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (ok(out)) return out;
    } catch (e) {
      lastErr = e;
      if (kind === "cf" && isQuotaErr(e)) { const d = new Date(); aiOffUntil = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); }
    }
  }
  throw lastErr || new Error("empty AI answer");
}

function profileLine(u) {
  return clean([u.age && `age ${u.age}`, u.gender, u.nationality && `from ${u.nationality}`, u.visa && `visa ${u.visa}`,
    u.korean !== null && u.korean !== undefined && `Korean TOPIK ~${u.korean}`, u.langs?.length && `speaks ${u.langs.join(", ")}`,
    u.edu && `education: ${u.edu}${u.major ? ` (${u.major})` : ""}`, u.place && `lives in ${u.place}`].filter(Boolean).join("; "), 400);
}

const SYSTEM = (lang) => `You are Mehnatkash Korea's writing assistant for foreigners in South Korea (mostly from Central Asia).
Write ONLY in ${AI_LANG[lang] || "English"}, except text meant for a Korean employer, which you write in polite Korean (존댓말) followed by a short translation.
Rules: produce a DRAFT the user will review and send themselves; never claim to submit or send anything; never invent degrees, jobs, certificates or visa status —
use only facts the user gave, and mark missing details as [brackets]. Never ask for or include passport/ARC/bank numbers. Be concise, warm and practical. Plain text, short paragraphs, emojis sparingly.`;

export const TASKS = {
  cv: (u, x) => `Write a one-page CV (sections: Profile, Education, Experience, Skills, Languages) from these facts.\nProfile: ${profileLine(u)}\nUser's own notes: ${clean(u.cv, 1500)}`,
  intro: (u, x) => `Write a Korean-style self-introduction (자기소개서) of ~250 words with 4 short parts: growth/background, strengths, motivation, goals. Facts: ${profileLine(u)}. Notes: ${clean(u.cv, 1500)}`,
  improve: (u, x) => `Improve this text for a job/scholarship application, keep the meaning, fix grammar, make it professional:\n"""${clean(x.text, 1500)}"""`,
  cover: (u, x) => `Draft a short cover letter for this posting.\nPosting: ${clean(x.title)} at ${clean(x.company)} in ${clean(x.place)}; pay ${clean(x.pay)}.\nApplicant: ${profileLine(u)}. Notes: ${clean(u.cv, 1000)}`,
  msg: (u, x) => `Draft a short, polite first message to the employer (Korean, 존댓말) asking to apply for "${clean(x.title)}" at ${clean(x.company)}: introduce yourself, visa ${clean(u.visa)}, availability [days/hours], ask about interview. Then give the translation. Applicant: ${profileLine(u)}`,
  translate: (u, x) => `Translate this Korean job posting for a foreign applicant and explain it in plain words (5 short lines max): job title, employer, place, pay, hours. Then list 2–3 things to ask the employer (visa accepted? hours? contract?). Posting: title "${clean(x.title)}", employer ${clean(x.company)}, place ${clean(x.place)}, pay ${clean(x.pay)}, hours ${clean(x.shift)}, visa note ${clean(x.visa_line)}.`,
  tips: (u, x) => `Give 6 practical interview tips and 5 likely questions (with short sample answers) for "${clean(x.title)}" at ${clean(x.company)} in Korea. Include what documents to bring (contract check, no fees), and visa notes for ${clean(u.visa)}. Applicant: ${profileLine(u)}`,
  schol: (u, x) => `Draft a study plan / motivation outline (bullet points + a 150-word sample paragraph) for the scholarship "${clean(x.title)}". Applicant: ${profileLine(u)}. Notes: ${clean(u.cv, 1000)}`,
  form_steps: (u, x) => `Explain step by step how to fill in the official ${clean(x.what)} application online (${clean(x.url)}): account sign-up, which fields are tricky, photo requirements (say "check the exact size on the site" when unsure), how to write the name exactly as in the passport, how payment works (bank transfer/card; the user pays themselves), and what to screenshot at the end. Short numbered steps.`,
  form_answers: (u, x) => `Pre-draft the typical answers the user will need for the ${clean(x.what)} application, as a copy-paste list (field: answer), from: ${profileLine(u)}. Mark unknown fields as [fill in]. Do not include document numbers.`,
  romanize: (u, x) => `Romanize this personal name for Korean official forms: "${clean(x.text, 120)}". Give: 1) the passport-style Latin spelling (SURNAME Given names, uppercase), 2) the usual Korean Hangul spelling, 3) a reminder that forms must match the passport exactly. Short.`,
};

const LONG_TASKS = new Set(["cv", "cover", "form_steps", "intro", "improve", "schol"]);
export async function draft(env, lang, task, user, extra = {}, opts = {}) {
  const msg = [{ role: "system", content: SYSTEM(lang) }, { role: "user", content: TASKS[task](user, extra) }];
  const long = LONG_TASKS.has(task);
  return await runText(env, msg, { maxTokens: task === "romanize" ? 120 : long ? 550 : 300, long, ...opts });
}

// ------------------------------------------------------------------ images
const STYLE = {
  banner: (s) => `Professional clean profile banner, abstract modern shapes, soft gradient, subtle Korea-inspired motif, ${s || "navy and teal, minimal"}, no text, no letters, no people, no logos, high quality`,
  header: (s) => `Elegant CV header background, minimal geometric lines, light paper texture, ${s || "calm blue accents, corporate"}, lots of empty space for text, no text, no letters, no logos`,
  edit: () => "Light professional retouch of this portrait: keep the same person and face exactly, neutral light-grey studio background, soft even lighting, tidy, natural skin, no changes to identity, no added text",
};
export const imgPrompt = (kind, style) => STYLE[kind](clean(style, 120));

function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

/** Returns JPEG/PNG bytes. */
export async function genImage(env, kind, style) {
  if (!env.AI) throw new Error("no AI binding");
  const r = await env.AI.run(env.AI_IMG_MODEL || IMG_MODEL, { prompt: imgPrompt(kind, style), steps: 4 });
  if (r?.image) return b64ToBytes(r.image);
  if (r instanceof ReadableStream) return new Uint8Array(await new Response(r).arrayBuffer());
  throw new Error("no image");
}
/** Light edit of an uploaded photo (bytes) with FLUX.2 klein (multipart, reference image). */
export async function editImage(env, bytes) {
  if (!env.AI) throw new Error("no AI binding");
  const form = new FormData();
  form.append("prompt", imgPrompt("edit"));
  form.append("input_image_0", new Blob([bytes], { type: "image/jpeg" }), "photo.jpg");
  form.append("width", "768"); form.append("height", "1024");
  const fr = new Response(form);
  const r = await env.AI.run(env.AI_EDIT_MODEL || EDIT_MODEL, { multipart: { body: fr.body, contentType: fr.headers.get("content-type") } });
  if (r?.image) return b64ToBytes(r.image);
  throw new Error("no image");
}
