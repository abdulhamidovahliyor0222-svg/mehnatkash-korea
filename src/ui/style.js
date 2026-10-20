// Bot API 9.4 button styles + custom emoji icons (pack: t.me/addemoji/TgAndroidIcons "Telegram Android Icons", IDs checked via getStickerSet 2026-10-20).
// Toggles: env BUTTON_STYLE_ENABLED / CUSTOM_EMOJI_ENABLED ("true" = on). Text always keeps a normal emoji fallback; the send layer strips & retries on rejection.
// Chosen 2026-10-20 after visual review of thumbnails; all needs_repainting (follow text colour). A = Icons_by_Any (t.me/addemoji/Icons_by_Any), T = TgAndroidIcons.
// No icon on purpose: 🏠 (no house glyph in either pack), ◀/▶ pager, 📨 invite — they keep the plain emoji.
export const ICONS = {
  "💼": "5967389567781703494",   // T briefcase — jobs
  "🎓💰": "5386372946098939555", // A trophy — scholarships
  "🎓": "5386851001728788485",   // A graduation cap — internships
  "🤝": "5386663367492528829",   // A handshake — volunteering
  "📝": "5386658707453011951",   // A open book — exams
  "🤖": "5931415565955503486",   // T robot — AI help
  "🍽": "5386546333928682436",   // A fork & knife — halal food
  "👤": "5879770735999717115",   // T person in circle — profile
  "🌐": "5388860453717832186",   // A globe — language
  "⬅️": "5386670230850267660",   // A arrow left — back
  "📍": "5386322802355760370",   // A map pin — Kakao/Naver map, share location
  "🏙": "5386694896847447915",   // A folded map with pin — cities
  "💬": "5386435927499368659",   // A envelope — talk to admin
  "⏰": "5386730996047572524",   // A alarm clock — deadlines
  "🚨": "5388947353791130731",   // A siren — safety
  "⚙️": "5386546699000900462",   // A gear — settings
  "❓": "5386720808385142159",   // A question badge — help
  "🎨": "5386681518024321450",   // A palette — image studio
  "⭐": "5386828178272579184",   // A star — saved
  "🔍": "5874960879434338403",   // T magnifier — search
  "🔎": "5874960879434338403",
  "🛵": "5386546552972011381",   // A basket — online shops & catering
};
const KEYS = Object.keys(ICONS).sort((a, b) => b.length - a.length);
const lead = (s) => KEYS.find((k) => s.startsWith(k) || s.startsWith(k.replace("\uFE0F", "")));
const DANGER = /(^|:)(del|delok|cancel|stop|off|unsub|ann_cancel)(:|$)|^st:del/;
const SUCCESS = /^(home_jobs|j:best|ah:|apl_|s:consent:yes|hl:loc|pg:cur|.*:done$|.*:yes$|bk:ok)/;
const PRIMARY = /^(m:home|m:more|hl:m|hl:p:|pg:(next|prev))/;
export function styleFor(b) {
  const d = b.callback_data || "", tx = b.text || "";
  if (DANGER.test(d) || /^(🗑|❌|⛔|🛑)/.test(tx)) return "danger";
  if (SUCCESS.test(d)) return "success";
  if (PRIMARY.test(d) || /^(⬅️|➡️|◀|▶|🏠)/.test(tx)) return "primary";
  return null;
}
export const flags = (env = {}) => ({ style: env.BUTTON_STYLE_ENABLED === "true", emoji: env.CUSTOM_EMOJI_ENABLED === "true" });
/** Returns decorated copy of params, or null if nothing changed. */
export function decorate(params, f) {
  if (!f.style && !f.emoji) return null;
  let changed = false; const out = { ...params };
  const kb = params.reply_markup?.inline_keyboard;
  if (Array.isArray(kb)) {
    out.reply_markup = { ...params.reply_markup, inline_keyboard: kb.map((row) => row.map((b) => {
      const n = { ...b };
      if (f.style && !n.style) { const s = styleFor(b); if (s) { n.style = s; changed = true; } }
      if (f.emoji && !n.icon_custom_emoji_id && typeof b.text === "string") {
        const k = lead(b.text);
        if (k) { n.icon_custom_emoji_id = ICONS[k]; const rest = b.text.slice(b.text.startsWith(k) ? k.length : k.replace("\uFE0F", "").length).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, ""); if (rest) n.text = rest; changed = true; }
      }
      return n;
    })) };
  }
  const tge = (s) => { const k = lead(s); return k ? `<tg-emoji emoji-id="${ICONS[k]}">${Array.from(k)[0]}${k.includes("\uFE0F") && Array.from(k).length === 2 ? "\uFE0F" : ""}</tg-emoji>${s.slice(s.startsWith(k) ? k.length : k.replace("\uFE0F", "").length)}` : null; };
  if (f.emoji && params.parse_mode === "HTML") for (const fld of ["text", "caption"]) {
    const s = typeof params[fld] === "string" ? tge(params[fld]) : null; if (s) { out[fld] = s; changed = true; }
  }
  if (f.emoji && params.media?.parse_mode === "HTML" && typeof params.media.caption === "string") {
    const s = tge(params.media.caption); if (s) { out.media = { ...params.media, caption: s }; changed = true; }
  }
  return changed ? out : null;
}
export const DECORATED_METHODS = new Set(["sendMessage", "editMessageText", "sendPhoto", "editMessageCaption", "editMessageReplyMarkup", "editMessageMedia"]);
export const looksLikeDecorationError = (desc = "") => /style|icon|custom.?emoji|emoji|button|tg-emoji|entit|can't parse|DOCUMENT_INVALID/i.test(desc);
