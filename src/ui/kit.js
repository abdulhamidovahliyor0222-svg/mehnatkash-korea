// Small UI kit: buttons, in-place panels (header image via link preview), safe edits.
import { t } from "../i18n.js";
import { TgError } from "../telegram.js";

export const btn = (text, data, style) => ({ text, callback_data: String(data).slice(0, 64), ...(style ? { style } : {}) });   // style: success | primary | danger (Bot API 9.4)
export const urlBtn = (text, url) => ({ text, url });
export const rows = (items, n = 2) => { const out = []; for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n)); return out; };
export const navRow = (lang, back = "m:home") => [btn(t(lang, "back"), back), btn(t(lang, "home"), "m:home")];
export const check = (on) => (on ? "✅ " : "▫️ ");

/** Fit Telegram's 4096 limit without cutting a tag/entity: cut at the last line break. */
export const fitText = (s, n = 4096) => { s = String(s); if (s.length <= n) return s; const c = s.slice(0, n - 2), k = c.lastIndexOf("\n"); return (k > n * 0.5 ? c.slice(0, k) : c.replace(/<[^>]*$|&[a-z#0-9]*$/i, "")) + "\n…"; };

let headerCache = { at: 0, set: new Set() };
// UI spec 2026-10-19: one blue "M" header family, only on Home and the major sections; other screens are text-only.
export const HEADERS_V2 = ["home", "jobs", "internships", "volunteering", "social", "scholarships", "exams", "deadlines", "safety", "profile", "empty", "halal"];
const HEADER_ALIAS = { intern: "internships", volunteer: "volunteering", schol: "scholarships", portfolio: null, studio: null, premium: null, settings: null, signup: null };
export async function headerUrl(ctx, name) {
  if (!name || !ctx.env.PUBLIC_URL) return null;
  if (Date.now() - headerCache.at > 600e3) {
    const list = (await ctx.store.kvGet("hdr:list")) || [];
    headerCache = { at: Date.now(), set: new Set(list) };
  }
  name = HEADER_ALIAS[name] ?? name;
  return name && headerCache.set.has(name) ? `${ctx.env.PUBLIC_URL}/assets-dyn/${name}.jpg?v=4` : null;
}
export const resetHeaderCache = () => { headerCache = { at: 0, set: new Set() }; };

/** Show a panel: edit the callback's message in place, else send a new one. */
export async function panel(ctx, text, keyboard, { img = null, fresh = false } = {}) {
  const url = await headerUrl(ctx, img);
  const params = {
    chat_id: ctx.chatId, text: fitText(text), parse_mode: "HTML",
    link_preview_options: url ? { url, show_above_text: true, prefer_large_media: true } : { is_disabled: true },
    reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
  };
  if (ctx.msgId && !fresh) {
    try { return await ctx.tg.call("editMessageText", { ...params, message_id: ctx.msgId }); } catch (e) {
      if (e instanceof TgError && /not modified/i.test(e.description)) return null;
      if (!(e instanceof TgError) || e.code === 429) throw e;
    }
  }
  const m = await ctx.tg.call("sendMessage", params);
  ctx.msgId = m?.message_id;
  return m;
}
export async function say(ctx, text, extra = {}) {
  return await ctx.tg.call("sendMessage", { chat_id: ctx.chatId, text: fitText(text), parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });
}
export const typing = (ctx, action = "typing") => ctx.tg.safe("sendChatAction", { chat_id: ctx.chatId, action });
