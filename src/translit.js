// Uzbek Latin → Cyrillic (reviewed mapping). Keeps HTML tags, {placeholders}, URLs, /commands, @handles,
// acronyms/brands (TOPIK, KIIP, Work24, JOBPLOY…), Hangul and emojis untouched.
const PAIRS = [["oʻ", "ў"], ["gʻ", "ғ"], ["o'", "ў"], ["g'", "ғ"], ["sh", "ш"], ["ch", "ч"], ["yo", "ё"], ["yu", "ю"], ["ya", "я"], ["ye", "е"]];
const ONE = { a: "а", b: "б", d: "д", e: "е", f: "ф", g: "г", h: "ҳ", i: "и", j: "ж", k: "к", l: "л", m: "м", n: "н", o: "о", p: "п", q: "қ",
  r: "р", s: "с", t: "т", u: "у", v: "в", x: "х", y: "й", z: "з", c: "к", w: "в", "ʼ": "ъ" };
const VOWELS = "aeiouаеиоуўэяюё";
const KEEP = new Set(["Mehnatkash", "Korea", "Premium", "Telegram", "Stars", "Meetup", "VisitKorea", "Socinet", "HiKorea", "Gimhae", "Haeundae", "Gwangju",
  "Busan", "BFIC", "GIC", "VMS", "Fellowship", "Asia", "POSCO", "Park", "Brain", "Pool", "Foundation", "Research", "Center", "Global", "Seoul", "Job", "Business", "IT", "AI", "JOBPLOY", "Work24"]);

function upperFirst(s, like) { return like && like[0] === like[0].toUpperCase() && like[0] !== like[0].toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s; }

function word(w) {
  if (!/[a-zA-Zʻʼ']/.test(w)) return w;
  // Brand + suffix: "Socinetʼda" → "Socinet’да"
  const ap = w.match(/^([A-Z][A-Za-z0-9-]*)[ʼ’'](\p{L}+)$/u);
  if (ap && (KEEP.has(ap[1]) || /[A-Z].*[A-Z]|\d|[a-z][A-Z]/.test(ap[1]))) return `${ap[1]}’${word(ap[2]).toLowerCase()}`;
  if (KEEP.has(w) || /\d/.test(w) || /[A-Z].*[A-Z]/.test(w) || /[a-z][A-Z]/.test(w)) return w;   // acronyms, brands, CamelCase, codes
  let out = "", i = 0;
  const lower = w.toLowerCase();
  while (i < w.length) {
    const two = lower.slice(i, i + 2);
    if (two === "yo" && "ʻ'".includes(lower[i + 2] || "")) { out += w[i] !== lower[i] ? "Й" : "й"; i += 1; continue; }   // yoʻ → йў
    if (lower.startsWith("tsi", i)) { out += w[i] !== lower[i] ? "Ц" : "ц"; i += 2; continue; }                      // -tsiya → -ция
    const pair = PAIRS.find(([l]) => l === two);
    if (pair) {
      let c = pair[1];
      if (two === "ye" && i > 0 && !VOWELS.includes(lower[i - 1])) c = "йе"; // keep "ye" after consonant as йе? standard: е; use е
      if (two === "ye") c = "е";
      const isUp = w[i] !== lower[i];
      out += isUp ? c.toUpperCase() : c; i += 2; continue;
    }
    const ch = lower[i];
    let c = ONE[ch];
    if (ch === "e" && (i === 0 || VOWELS.includes(lower[i - 1]))) c = "э";
    if (c === undefined) { out += w[i]; i++; continue; }
    out += w[i] !== ch ? c.toUpperCase() : c; i++;
  }
  return out;
}

export function uzToCyrl(text) {
  return String(text).split(/(<[^>]*>|\{[^}]*\}|https?:\/\/\S+|(?<![\p{L}\d])\/[a-z_]+|@[A-Za-z0-9_]+|[\p{L}ʻʼ’'0-9-]+)/u).map((seg) => {
    if (!seg || seg.startsWith("<") || seg.startsWith("{") || /^https?:/.test(seg) || (/^\/[a-z_]+$/.test(seg) && /^(start|menu|search|lang|help|delete|jobs|profile|settings|saved|cancel|reply|admin)$/.test(seg.slice(1))) || seg.startsWith("@")) return seg;
    if (/[\p{L}]/u.test(seg)) return seg.split("-").map(word).join("-");
    return seg;
  }).join("");
}

/** Cyrillic (Uzbek or Russian) → Latin, for free-text search ("Пусан кафе" → "pusan kafe"). */
const BACK = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo", "ж": "j", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
  "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "x", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "", "ы": "i",
  "ь": "", "э": "e", "ю": "yu", "я": "ya", "ў": "o", "қ": "q", "ғ": "g", "ҳ": "h" };
export function cyrlToLatin(text) {
  return String(text).toLowerCase().split("").map((c) => BACK[c] ?? c).join("");
}
