// End-to-end QA as a synthetic user in every locale, through the real update router (handleUpdate) with a local D1
// loaded with a snapshot of production listings, a fake Telegram and fake AI. Nothing leaves the box.
// Usage: node scripts/qa_e2e.mjs /tmp/prod_listings.json [/tmp/lk_rows.json]  → /workspace/mk-build-shots/qa_<locale>.txt + qa_report.json
import { readFileSync, writeFileSync } from "node:fs";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, send, tap, raw, lastButtons, lastText, nextUid } from "../test/helpers.mjs";
import { Store } from "../src/store.js";
import { S as STR } from "../src/i18n.js";

const OUT = "/workspace/mk-build-shots";
const snap = JSON.parse(readFileSync(process.argv[2], "utf8"));
const prod = snap[0]?.results || snap;
const extra = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : [];
await platform();
const env = await makeEnv({ PUBLIC_URL: "https://mehnatkash-korea.allen-ali.workers.dev" });
const report = {};
const KEYS = new Set(Object.keys(STR));
const EN_WORDS = /\b(the|and|your|with|jobs?|search|apply|source|posted|until|find|nothing|matches|whole|near|back|home|step|choose|open|report|share|saved?|weekend|deadline|internships?|volunteer|contest|activities)\b/gi;

for (const L of ["uz", "uz_cyrl", "en", "ru"]) {
  await resetDb(env.DB);
  const store = new Store(env.DB);
  await store.upsertListings(prod.map((r) => ({ ...r })));
  if (extra.length) await store.upsertListings(extra);
  const net = fakeNet();
  const id = nextUid() + 900000000;      // synthetic test chat id (never a real user)
  const log = [], issues = [];
  let lastIdx = 0;
  const grab = (label) => {
    const out = net.tg.slice(lastIdx); lastIdx = net.tg.length;
    log.push(`\n===== ${label} =====`);
    for (const c of out) {
      const p = c.params;
      if (c.method === "answerCallbackQuery") { if (p.text) log.push(`[toast] ${p.text}`); continue; }
      if (c.method === "sendChatAction") continue;
      if (c.method === "answerInlineQuery") { log.push(`[inline] ${p.results.length} results: ${p.results.slice(0, 3).map((r) => r.title).join(" | ")}${p.button ? ` · button: ${p.button.text}` : ""}`); if (!p.results.length) issues.push(`${label}: inline empty`); continue; }
      const text = p.text || p.caption || "";
      log.push(`[${c.method}]${p.link_preview_options?.url ? ` (header ${p.link_preview_options.url.split("/").pop()})` : ""}\n${text}`);
      const kb = p.reply_markup?.inline_keyboard || p.reply_markup?.keyboard;
      if (kb) log.push(kb.map((row) => row.map((b) => `[${b.text}${b.callback_data ? ` → ${b.callback_data}` : b.url ? " ↗" : ""}]`).join(" ")).join("\n"));
      // checks
      const btnTexts = (kb || []).flat().map((b) => b.text);
      for (const s of [text, ...btnTexts]) {
        if (/\{[a-z_]+\}/.test(s)) issues.push(`${label}: placeholder left: ${s.match(/\{[a-z_]+\}/)[0]}`);
        for (const w of String(s).split(/[\s·:()]+/)) if (KEYS.has(w) && /_/.test(w)) issues.push(`${label}: raw key ${w}`);
      }
      if (L !== "en") {
        const plain = text.replace(/<[^>]+>/g, " ").replace(/“[^”]*”|"[^"]*"/g, " ");
        for (const line of plain.split("\n")) { const m = line.match(EN_WORDS) || []; if (m.length >= 2 && !/JOBPLOY|Linkareer|K-HIRE|Work24|Seoul|Busan|Study in Korea|HiKorea|Global|KIIP|TOPIK|EPS|1365|@/.test(line)) issues.push(`${label}: English? "${line.trim().slice(0, 90)}"`); }
        for (const b of btnTexts) { const m = b.match(EN_WORDS) || []; if (m.length >= 1 && !/JOBPLOY|Linkareer|K-HIRE|Work24|TOPIK|KIIP|EPS/.test(b)) issues.push(`${label}: English button "${b}"`); }
      }
      if (L === "uz_cyrl" && /[a-z]{4,}/i.test(text.replace(/<[^>]+>|https?:\S+|@\w+|[A-Za-z0-9._-]+\.(kr|com|go\.kr)\S*/g, "").replace(/\b(K-HIRE|JOBPLOY|Work24|Linkareer|TOPIK|KIIP|EPS|HiKorea|ARC|Premium|Mehnatkash|Korea|Stars|Seoul|Busan|Study|in|D-\d|E-\d|F-\d|AI|CV|Global|Center|BotFather)\b/g, "")) && !/Haeundae|Gangnam|gu\b|si\b/.test(text))
        issues.push(`${label}: Latin text in Cyrillic UI: "${(text.replace(/<[^>]+>/g, "").match(/[^\n]*[a-z]{4,}[^\n]*/i) || [""])[0].slice(0, 90)}"`);
      if (text && text.replace(/<[^>]+>/g, "").trim().length < 15 && c.method !== "deleteMessage") issues.push(`${label}: very short message "${text}"`);
    }
  };
  const reset = () => env.DB.prepare("DELETE FROM counters").run();   // QA taps faster than the 40/min abuse limit
  const S = async (txt, lbl, msgExtra) => { await reset(); await send(env, net, id, txt, { lang: L === "uz_cyrl" ? "uz" : L, msg: msgExtra }); grab(lbl || `send ${txt}`); };
  const T = async (d, lbl) => { await reset(); await tap(env, net, id, d); grab(lbl || `tap ${d}`); };

  // ---- signup
  await S("/start");
  await T(`s:lang:${L}`); await T("s:consent:yes"); await S("24", "age 24");
  await T("s:gender:male"); await T("s:nat:uzbekistan"); await T("s:langs:t.en"); await T("s:langs:t.uz"); await T("s:langs:t.ru"); await T("s:langs:done");
  await T("s:korean:3"); await T("s:edu:student"); await S("Computer Science", "major"); await T("s:year:2");
  await T("s:visa:D-2"); await T("s:exp:t.kitchen"); await T("s:exp:t.cafe"); await T("s:exp:done"); await T("s:loc:pick"); await T("s:prov:busan"); await T("s:district:26350"); await T("s:radius:15"); await T("s:summary:ok");
  const u = await store.user(id);
  if (!u || u.step) issues.push(`signup not finished (step=${u?.step})`);
  // ---- sections
  for (const d of ["m:home", "m:jobs", "j:best", "pg:1", "pg:0", "so:b", "j:cafe", "j:restaurant", "j:best:nw", "m:intern", "i:any", "i:any:nw", "i:en", "m:vol", "v:live", "m:social", "so3:activity", "so3:contest", "so3:festival", "so2:nw",
    "m:schol", "sc:nw", "m:exams", "x:topik", "x:kiip", "x:eps", "fh:topik", "m:dl", "dl:t:topik", "m:dl", "m:pf", "m:more", "m:studio", "m:safety", "m:pm", "pm:wait", "m:profile", "m:prefs", "pf:c", "m:set",
    "st:rad", "st:rad", "st:rad", "j:best", "m:saved", "m:invite", "m:help", "m:lang"]) await T(d);
  // results: report + share
  await T("j:best:nw", "results (nationwide) for report/share");
  const job = lastButtons(net).find((b) => b?.startsWith("job_"));
  if (!job) issues.push("no job_ button on results"); else {
    await T(job, "detail"); const enc = job.slice(4);
    const d = lastButtons(net); if (!d.some((b) => b?.startsWith("rp:"))) issues.push("no report on detail");
    await T(`fv:${enc}`, "save fav");
    for (const n of [1, 2, 3, 4]) await T(`apl_${enc}_${n}`, `apply step ${n}`);
    await T(`rp:${enc}`); await T(`rr:w:${enc}`);
  }
  await T("flt_menu", "filters"); await T("home_profile"); await T("pe"); await T("m:apps");
  await T("sv:add", "save search"); await T("m:saved");
  // free text
  report.search = report.search || {};
  for (const q of ["kafe Pusan", "кафе Пусан", "cafe Busan", "Пусанда кафе иши", "kafee Pusanda", "oshxna Pusanda", "кухня Пусан", "kitchen Busan", "svarshik", "Haeundae convenience store", "편의점 해운대", "amaliyot Seul", "volontyor", "festival Busan", "coffee barista job in Seoul", "coffee barista job in Busan", "Pusanda oshxonada ish", "работа на заводе в Ансане", "part-time cafe near me", "How do I get a part-time permit on D-2?"]) {
    await S(q, `search "${q}"`);
    const st = await store.kvGet(`u:${id}:res`);
    (report.search[q] ||= {})[L] = { n: st?.items?.length || 0, prov: st?.q?.place?.prov || null, cat: st?.q?.cat || null, kind: st?.q?.kind || null, terms: (st?.q?.terms || []).map((g) => g.k) };
  }
  // inline
  for (const q of ["cafe Busan", "kafe Pusan", "кафе Пусан", "ish Pusan"]) {
    await reset(); await raw(env, net, { inline_query: { id: `iq${q}`, from: { id, language_code: L === "uz_cyrl" ? "uz" : L }, query: q, offset: "" } }); grab(`inline "${q}"`);
    const a = net.tg.filter((c) => c.method === "answerInlineQuery").at(-1)?.params;
    if (!a?.results?.length) issues.push(`inline "${q}" returned nothing`);
    else if (a.next_offset) { await reset(); await raw(env, net, { inline_query: { id: `iq2${q}`, from: { id, language_code: "en" }, query: q, offset: a.next_offset } }); const b = net.tg.filter((c) => c.method === "answerInlineQuery").at(-1)?.params; if (!b?.results?.length) issues.push(`inline "${q}" page 2 empty`); }
  }
  // delete
  await S("/delete"); await T("st:delok");
  if (await store.user(id)) issues.push("/delete did not erase the user");
  writeFileSync(`${OUT}/qa_${L}.txt`, log.join("\n"));
  report[L] = { messages: net.tg.length, issues: [...new Set(issues)] };
  console.log(L, net.tg.length, "calls,", report[L].issues.length, "issues");
}
for (const L of Object.keys(report)) if (report[L]?.issues) report[L].issues = report[L].issues.slice(0, 60);
writeFileSync(`${OUT}/qa_report.json`, JSON.stringify(report, null, 1));
await disposePlatform();
