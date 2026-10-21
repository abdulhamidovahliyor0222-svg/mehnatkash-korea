// Students hub loader (AGEE data/students/*). Header-name based and tolerant: missing files/columns → empty; re-run on every build.
// Any value flagged unverified / secondary / old / prior-year / unannounced is marked unc:true and rendered as "unconfirmed — check official site".
import fs from "node:fs";
import { uniNote } from "./uni-notes.mjs";
const DIR = "data/students/";
export function parseCsv(t) {
  t = t.replace(/^\uFEFF/, ""); const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x.trim())) rows.push(row); row = []; } else f += c; }
  row.push(f); if (row.some((x) => x.trim())) rows.push(row);
  const h = (rows.shift() || []).map((x) => x.trim());
  return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, (r[i] || "").trim()])));
}
const read = (f) => { try { return parseCsv(fs.readFileSync(DIR + f, "utf8")); } catch { return []; } };
export const UNC = /unverified|secondary|\bold\b|prior[- ]year|unannounced|not extracted|unconfirmed|estimate|approx|expected|tbc|tba/i;
const ISO = /\b(20\d\d)-(\d\d)-(\d\d)\b/g;
const isoAll = (s) => [...String(s || "").matchAll(ISO)].map((m) => m[0]);
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");
const host = (u) => String(u || "").split(" ")[0].replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
const url1 = (u) => (String(u || "").match(/https?:\/\/\S+/) || [""])[0].replace(/[),.;]+$/, "");
const v = (s) => (s && !/^(unverified|unannounced|n\/a|-)$/i.test(s) ? s : "");
const F = (k, val) => (val ? [k, val, UNC.test(val)] : null);

export function loadStudents() {
  const out = { uni: [], sch: [], lang: [], topik: [], visa: "", files: {} };
  // Universities (PARTIAL; AGEE still filling)
  read("universities.csv").forEach((r, i) => {
    const unc = !/^official$/i.test((r.date_flag || "").trim()), ev = [];
    for (const [term, lv] of [["spring2027", "ug"], ["fall2027", "ug"], ["spring2027", "grad"], ["fall2027", "grad"]]) {
      const o = isoAll(r[`${term}_${lv}_open`])[0], c = isoAll(r[`${term}_${lv}_close`])[0];
      if (o || c) ev.push({ k: `${term.startsWith("spring") ? "spring" : "fall"}_${lv}`, o: o || null, c: c || null, unc });
    }
    const name = r.name_en || r.name || ""; if (!name) return;
    out.uni.push({ id: "u" + i, t: name, ko: r.name_ko || "", city: r.city || "", url: url1(r.intl_admissions_url) || url1(r.source_url), src: url1(r.source_url), lc: r.last_checked || "",
      levels: [...new Set(ev.map((e) => e.k.split("_")[1]))], en: /^(yes|y|true)/i.test(r.english_track || ""), topik: v(r.topik_requirement), ev,
      f: [F("tuition", v(r.tuition_range_krw)), F("topik_req", v(r.topik_requirement)), F("lang_req", v(r.language_requirement)), F("eng_track", v(r.english_track)), F("dorm", v(r.dorm)),
        r.notes_prior_year_pattern ? ["pattern", r.notes_prior_year_pattern, true] : null].filter(Boolean),
      pn: uniNote(r.notes_prior_year_pattern), flag: r.date_flag || "", unc,
      uzRow: [r.topik_requirement, r.language_requirement, r.notes_prior_year_pattern].join("; ").split(/;|\(/).filter((x) => /uzbek/i.test(x)).map((x) => x.replace(/\)$/, "").trim()) });
  });
  // Country-specific requirement notes: data/students/country-notes.csv + any Uzbek-specific clause in the row itself
  const CN = read("country-notes.csv");
  for (const u of out.uni) {
    const raw = read.cache?.[u.id];
    u.cn = CN.filter((n) => n.name_en === u.t).map((n) => ({ c: (n.country || "").toUpperCase(), t: n.note, src: url1(n.source_url), lc: n.last_checked, unc: UNC.test(n.note) }));
  }
  // Scholarships
  read("scholarships.csv").forEach((r, i) => {
    const dw = r.deadline_window || "", d = isoAll(dw.split(/;|results?/i)[0]), unc = !/^yes$/i.test(r.verified || "") || UNC.test(dw);
    const el = r.eligibility || "", noUz = /uzbekistan/i.test(el) && /exclud|not (eligible|open)|except|\bnot uzbekistan|no uzbekistan/i.test(el);
    out.sch.push({ id: "s" + i, t: r.name, prov: r.provider || "", level: r.level || "", cov: r.coverage || "", el, noUz, win: dw, closed: /closed/i.test(dw),
      ev: d.length ? [{ k: "apply", o: d.length > 1 ? d[0] : null, c: d[d.length - 1], unc }] : [], url: url1(r.apply_url) || url1(r.source_url), src: url1(r.source_url), lc: r.last_checked || "", unc });
  });
  // Language schools (D-4)
  read("language-schools.csv").forEach((r, i) => {
    const ev = [], s = r.application_deadlines || "";
    for (const part of s.split(";")) {
      const m = part.match(/(Spring|Summer|Autumn|Fall|Winter)\s+([A-Z][a-z]{2})\w*\s+(\d{1,2})\s*[-–~]\s*(?:([A-Z][a-z]{2})\w*\s+)?(\d{1,2})\s*,?\s*(20\d\d)/);
      if (!m) continue; const y = +m[6], m2 = MON[(m[4] || m[2]).toLowerCase()], m1 = MON[m[2].toLowerCase()];
      ev.push({ k: m[1].toLowerCase().replace("fall", "autumn"), o: `${m1 > m2 ? y - 1 : y}-${pad(m1)}-${pad(+m[3])}`, c: `${y}-${pad(m2)}-${pad(+m[5])}`, unc: UNC.test(part) });
    }
    out.lang.push({ id: "l" + i, t: r.institute_name || r.university_en, uni: r.university_en || "", city: r.city || "", ev, url: url1(r.url) || url1(r.source_url), src: url1(r.source_url), lc: r.last_checked || "",
      f: [F("terms", r.term_starts_2027), F("deadlines", s), F("fee_term", r.fee_per_term_krw), F("app_fee", r.application_fee)].filter(Boolean), unc: UNC.test(s) });
  });
  // TOPIK and other tests
  read("topik-2026-27.csv").forEach((r, i) => {
    const unc = UNC.test(`${r.notes} ${r.test_date}`), td = isoAll(r.test_date)[0], rw = r.registration_window || "", ev = [];
    const rm = rw.match(/(20\d\d)-(\d\d)-(\d\d)\s*\.\.\s*(?:(\d\d)-)?(\d\d)/);
    if (rm) ev.push({ k: "reg", o: `${rm[1]}-${rm[2]}-${rm[3]}`, c: `${rm[1]}-${rm[4] || rm[2]}-${rm[5]}`, unc: unc || UNC.test(rw) });
    if (td) ev.push({ k: "test", o: null, c: td, unc });
    out.topik.push({ id: "t" + i, t: r.exam_round, region: r.region || "", year: r.year || "", test: r.test_date, reg: rw, res: r.result_date || "", note: r.notes || "", ev,
      src: url1(r.source_url), srcNote: r.source_url && !/^https?:\/\/\S+$/.test(r.source_url) ? r.source_url.replace(/^https?:\/\/\S+\s*/, "") : "", lc: r.last_checked || "", unc });
  });
  // Visa guide markdown → small safe HTML (headings, bullets, bold/italic, links); [easylaw] marked secondary.
  try {
    const md = fs.readFileSync(DIR + "visa-guide.md", "utf8"), esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inl = (s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="#" data-u="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1<i>$2</i>").replace(/\[easylaw\]/gi, '<span class="ch unc">easylaw · secondary</span>');
    let h = "", inList = false, inTbl = false;
    for (const line of md.split("\n")) {
      const l = line.trimEnd(), close = () => { if (inList) { h += "</ul>"; inList = false; } if (inTbl) { h += "</table>"; inTbl = false; } };
      if (/^#\s/.test(l)) continue;
      if (/^#{2,4}\s/.test(l)) { close(); const n = l.match(/^#+/)[0].length; h += `<h${n + 1} class="vg">${inl(l.replace(/^#+\s*/, ""))}</h${n + 1}>`; }
      else if (/^\s*[-*]\s/.test(l)) { if (!inList) { close(); h += "<ul>"; inList = true; } h += `<li>${inl(l.replace(/^\s*[-*]\s/, ""))}</li>`; }
      else if (/^\|/.test(l)) { if (/^\|[\s:-|]+\|$/.test(l)) continue; if (!inTbl) { close(); h += '<table class="vt">'; inTbl = true; } h += "<tr>" + l.slice(1, -1).split("|").map((c) => `<td>${inl(c.trim())}</td>`).join("") + "</tr>"; }
      else if (l.trim()) { close(); h += `<p>${inl(l)}</p>`; } else close();
    }
    out.visa = h; out.visaChecked = (md.match(/Last checked:\s*([0-9-]+)/i) || [])[1] || "";
  } catch {}
  for (const k of ["uni", "sch", "lang", "topik"]) out.files[k] = out[k].length;
  return out;
}
