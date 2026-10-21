#!/usr/bin/env node
// Launch broadcast from the box. DEFAULT = DRY RUN (reads users from remote D1, prints counts, sends nothing).
//   node scripts/broadcast.mjs [--id launch]                       → dry run
//   BOT_TOKEN=… node scripts/broadcast.mjs --id launch --send --confirm launch   → real send (owner approval required)
// Photo + caption per saved language (uz/ru/en/ko; others → uz), ≤22 msg/s (<25), 429 retry_after honoured,
// 403 blocked users skipped + recorded, resumable (state file), JSONL logs in /workspace/logs/mehnatkash-broadcast/.
// Prefer the in-bot flow when possible: /announce_dry launch → /announce launch (preview to admin) → /announce_confirm launch <code>.
import fs from "node:fs"; import { execFileSync } from "node:child_process";
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ID = arg("--id") || "launch", SEND = process.argv.includes("--send"), CONFIRM = arg("--confirm");
const A = JSON.parse(fs.readFileSync(`announcements/${ID === "launch" ? "2026-10-20-launch" : ID}/captions.json`, "utf8"));
const PUBLIC_URL = (fs.readFileSync("wrangler.toml", "utf8").match(/^PUBLIC_URL = "([^"]+)"/m) || [])[1];
const LOG = "/workspace/logs/mehnatkash-broadcast"; fs.mkdirSync(LOG, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-"), logf = `${LOG}/${ID}-${SEND ? "send" : "dry"}-${stamp}.jsonl`;
const log = (o) => fs.appendFileSync(logf, JSON.stringify({ t: new Date().toISOString(), ...o }) + "\n");
const q = (sql) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "mehnatkash-korea", "--remote", "--json", "--command", sql], { encoding: "utf8", maxBuffer: 64 << 20 }))[0].results;
const users = q("SELECT id, lang FROM users WHERE banned = 0 AND step IS NULL ORDER BY id");
const blockedRow = q("SELECT value AS v FROM kv WHERE key = 'tg:blocked'")[0]; const blocked = new Set(blockedRow ? JSON.parse(blockedRow.v) : []);
const capLang = (l) => (A.caption[l] ? l : "uz");
const byLang = {}, byCaption = {}; let skip = 0;
for (const u of users) { if (blocked.has(u.id)) { skip++; continue; } byLang[u.lang || "?"] = (byLang[u.lang || "?"] || 0) + 1; byCaption[capLang(u.lang)] = (byCaption[capLang(u.lang)] || 0) + 1; }
const lens = Object.fromEntries(Object.entries(A.caption).map(([k, v]) => [k, [...v.replace(/<[^>]+>/g, "")].length]));
const summary = { id: ID, mode: SEND ? "send" : "dry-run", eligible: users.length - skip, blocked_skipped: skip, byLang, byCaption, captionChars: lens };
console.log(JSON.stringify(summary, null, 1)); log({ ev: "summary", ...summary });
if (Object.values(lens).some((n) => n > 1024)) { console.error("caption over 1024 chars"); process.exit(1); }
if (!SEND) { console.log("DRY RUN — nothing sent. Log:", logf); process.exit(0); }
if (CONFIRM !== ID || !process.env.BOT_TOKEN) { console.error("refusing: need --confirm <id> and BOT_TOKEN in env"); process.exit(2); }
const api = `https://api.telegram.org/bot${process.env.BOT_TOKEN}/`;
const stateF = `${LOG}/${ID}.state.json`; const st = fs.existsSync(stateF) ? JSON.parse(fs.readFileSync(stateF)) : { cursor: 0, sent: 0, blocked: 0, failed: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const u of users) {
  if (u.id <= st.cursor || blocked.has(u.id)) continue;
  const L = capLang(u.lang);
  const body = { chat_id: u.id, photo: `${PUBLIC_URL}/${A.image.replace("{lang}", (A.image_langs || []).includes(L) ? L : "uz")}`, caption: A.caption[L], parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: A.button[L] || "📱 MK App", web_app: { url: `${PUBLIC_URL}${A.webapp}?lang=${L}` } }]] } };
  for (let tries = 0; tries < 3; tries++) {
    const r = await fetch(api + "sendPhoto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch((e) => ({ ok: false, description: String(e) }));
    if (r.ok) { st.sent++; log({ ev: "sent", uid: u.id, lang: L }); break; }
    if (r.error_code === 429) { await sleep(((r.parameters?.retry_after || 3) + 1) * 1000); continue; }
    if (r.error_code === 403) { st.blocked++; log({ ev: "blocked", uid: u.id }); break; }
    st.failed++; log({ ev: "failed", uid: u.id, code: r.error_code, d: String(r.description).slice(0, 120) }); break;
  }
  st.cursor = u.id; fs.writeFileSync(stateF, JSON.stringify(st));
  await sleep(45);   // ≈22 msg/s
}
log({ ev: "done", ...st }); console.log("done", st);
