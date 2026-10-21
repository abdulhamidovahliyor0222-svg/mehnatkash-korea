// Learn Korean + New in Korea loader (AGEE data/learn). Tolerant to later updates; UNVERIFIED resources are dropped.
import fs from "node:fs";
import { parseCsv } from "./students-data.mjs";
const D = "data/learn/";
const UNC = /unverified|unconfirmed|not confirmed|\(\?\)|may vary|approx/i;
export function loadLearn() {
  let lessons = { lessons: [], hangul: null, last_checked: "" };
  try { lessons = JSON.parse(fs.readFileSync(D + "korean-lessons.json", "utf8")); } catch {}
  let res = []; try { res = parseCsv(fs.readFileSync(D + "free-resources.csv", "utf8")).filter((r) => r.url && !/UNVERIFIED/i.test(`${r.url_check} ${r.notes}`) && /^https?:\/\//.test(r.url)); } catch {}
  const guide = { sections: [], checked: "", sources: [] };
  try {
    const md = fs.readFileSync(D + "newcomer-guide.md", "utf8");
    guide.checked = (md.match(/last_checked:\s*([0-9-]+)/i) || [])[1] || "";
    let cur = null;
    for (const raw of md.split("\n")) { const l = raw.trim();
      const h = l.match(/^##\s+(?:\d+\.\s*)?(.+)/);
      if (h) { cur = { t: h[1].trim(), items: [] }; (/^sources$/i.test(cur.t) ? (cur.src = 1) : 0); guide.sections.push(cur); continue; }
      if (cur && /^([-*]|\d+\.)\s/.test(l)) cur.items.push({ x: l.replace(/^[-*]\s+/, ""), sub: /^\d+\./.test(l), unc: UNC.test(l) });
      else if (cur && /^\|/.test(l) && !/^\|[\s:|-]+\|$/.test(l) && !/^\|\s*Number/i.test(l)) { const c = l.slice(1, -1).split("|").map((x) => x.trim()); cur.items.push({ x: `${c[0]} — ${c[1]}`, tel: c[0].replace(/\*/g, ""), unc: UNC.test(l) }); }
    }
    const s = guide.sections.findIndex((x) => x.src); if (s >= 0) guide.sources = guide.sections.splice(s, 1)[0].items.map((i) => i.x);
  } catch {}
  let am = {}; try { am = JSON.parse(fs.readFileSync(D + "audio-map.json", "utf8")); } catch {}
  const au = {}; for (const l of lessons.lessons || []) for (const p of l.phrases || []) if (am[p.ko]) au[p.ko] = am[p.ko];
  for (const x of [...(lessons.hangul?.consonants || []), ...(lessons.hangul?.vowels || [])]) { const f = am[letterSay(x.char)]; if (f) au[x.char] = f; }
  return { au, v: lessons.version || "", checked: lessons.last_checked || "", rr: lessons.romanization || "", hangul: lessons.hangul || null,
    lessons: (lessons.lessons || []).map((l) => ({ id: l.id, title: l.title, level: l.level || 1, phrases: (l.phrases || []).map((p) => ({ ko: p.ko, rr: p.rr, uz: p.uz, ru: p.ru, en: p.en, tip: p.tip || null })) })),
    res: res.map((r) => ({ n: r.name, p: r.provider, ty: r.type, c: r.cost, l: r.languages, u: r.url, no: r.notes, lc: r.last_checked })), guide };
}

const CN = { "ㄱ": "기역", "ㄴ": "니은", "ㄷ": "디귿", "ㄹ": "리을", "ㅁ": "미음", "ㅂ": "비읍", "ㅅ": "시옷", "ㅇ": "이응", "ㅈ": "지읒", "ㅊ": "치읓", "ㅋ": "키읔", "ㅌ": "티읕", "ㅍ": "피읖", "ㅎ": "히읗", "ㄲ": "쌍기역", "ㄸ": "쌍디귿", "ㅃ": "쌍비읍", "ㅆ": "쌍시옷", "ㅉ": "쌍지읒" };
const VW = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
/** What a Hangul letter tile says aloud: consonant name (기역) or the vowel as a syllable with silent ㅇ (아). */
export const letterSay = (c) => CN[c] || (VW.includes(c) ? String.fromCharCode(0xac00 + 11 * 588 + VW.indexOf(c) * 28) : c);
