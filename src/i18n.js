import { S as S1 } from "./i18n_strings.js";
import { S2 } from "./i18n_extra.js";
import { S3 } from "./i18n_short.js";
const S = { ...S1, ...S2, ...S3 };
import { uzToCyrl } from "./translit.js";

export const LOCALES = ["uz", "uz_cyrl", "en", "ru"];
export const LOCALE_LABEL = { uz: "🇺🇿 Oʻzbekcha", uz_cyrl: "🇺🇿 Ўзбекча", en: "🇬🇧 English", ru: "🇷🇺 Русский" };
const cache = new Map();

export function raw(key, lang) {
  const e = S[key];
  if (!e) return key;
  if (lang === "uz_cyrl") {
    if (!cache.has(key)) cache.set(key, uzToCyrl(e.uz));
    return cache.get(key);
  }
  return e[lang] ?? e.en;
}
const CYRL_PARAMS = new Set(["name_uz"]);   // UI passes already-localized place names
export function t(lang, key, params = {}) {
  return raw(key, lang).replace(/\{(\w+)\}/g, (_, k) => {
    if (params[k] === undefined) return `{${k}}`;
    const v = String(params[k]);
    return lang === "uz_cyrl" && CYRL_PARAMS.has(k) ? uzToCyrl(v) : v;
  });
}
/** Language Telegram reports → our locale (default: Uzbek Latin). */
export function guessLang(code) {
  const c = String(code || "").toLowerCase();
  if (c.startsWith("uz")) return "uz";
  if (["ru", "kk", "ky", "tg", "be", "uk"].some((x) => c.startsWith(x))) return "ru";
  if (c.startsWith("en")) return "en";
  return "uz";   // Uzbek Latin is the default locale
}
/** Language name for AI prompts. */
export const AI_LANG = { uz: "Uzbek (Latin script, use ʻ and ʼ correctly)", uz_cyrl: "Uzbek (Cyrillic script)", en: "English", ru: "Russian" };
export { S };
