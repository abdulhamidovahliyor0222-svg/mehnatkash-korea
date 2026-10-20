// Deadline tracker: builds reminder rows (sent by the cron at 08:00 KST). Labels are i18n keys + params,
// rendered in the user's language at send time.
import { TOPIK, KIIP } from "./curated.js";
import { scholarships } from "./core/search.js";
import { STU_EVENTS } from "./students_data.js";

const day = (d, plus = 0) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + plus); return x.toISOString().slice(0, 10); };
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const L = (k, p = {}) => JSON.stringify({ k, p });

export function plan(item, u, date = null) {
  const now = today(), out = [];
  if (item === "topik") for (const s of TOPIK.sessions) {
    if (s.reg[0] >= now) out.push([s.reg[0], L("rem_topik_open", { type: s.type, n: s.n, r1: s.reg[0], r2: s.reg[1], url: TOPIK.url })]);
    if (s.reg[1] >= now) out.push([s.reg[1], L("rem_topik_close", { type: s.type, n: s.n, url: TOPIK.url })]);
  }
  if (item === "kiip") for (let m = 1; m <= 6; m++) { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m); out.push([d.toISOString().slice(0, 10), L("rem_kiip", { url: KIIP.url })]); }
  if (item === "schol") {
    const MONTH = { "feb-mar": 2, "sep-oct": 9, spring: 3 };
    for (const s of scholarships(u, { nationwide: true }).filter((x) => MONTH[x.window]).slice(0, 6)) {
      const d = new Date(Date.now() + 9 * 3600e3); let y = d.getUTCFullYear(); const m = MONTH[s.window];
      let due = `${y}-${String(m).padStart(2, "0")}-01`; if (due < now) due = `${y + 1}-${String(m).padStart(2, "0")}-01`;
      out.push([day(due, -7), L("rem_schol", { what: s.org, url: s.url })]);
    }
  }
  if (item === "arc" && date) for (const back of [120, 60, 30, 7]) { const d = day(date, -back); if (d >= now) out.push([d, L("rem_arc", { d: date })]); }
  if (item === "course" && date) for (const back of [7, 1, 0]) { const d = day(date, -back); if (d >= now) out.push([d, L("rem_course", { d: date })]); }
  // Students hub (Mini App): item "stu:<id>" → opening day, D-7 and D-1 before close. Data from data/students (build-time).
  if (item.startsWith("stu:")) { const it = STU_EVENTS[item.slice(4)]; if (it) for (const e of it.ev) {
    if (e.o && e.o >= now) out.push([e.o, L("rem_stu_open", { t: it.t, d: e.c || e.o, url: it.url })]);
    if (e.c) for (const back of [7, 1]) { const d = day(e.c, -back); if (d >= now) out.push([d, L("rem_stu_close", { t: it.t, d: e.c, n: back, url: it.url })]); }
  } }
  return out;
}

export async function toggle(store, u, item, date = null) {
  if (await store.hasReminder(u.id, item) && !date) { await store.delReminders(u.id, item); return { on: false, n: 0 }; }
  await store.delReminders(u.id, item);
  const rows = plan(item, u, date);
  for (const [due, label] of rows) await store.addReminder(u.id, item, due, label);
  return { on: rows.length > 0, n: rows.length };
}
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && s >= today() && s <= day(today(), 3 * 366);
