import test from "node:test";
import assert from "node:assert/strict";
import { decorate, styleFor, ICONS } from "../src/ui/style.js";
import { Telegram } from "../src/telegram.js";
import { menuView } from "../src/ui/halal.js";

const on = { style: true, emoji: true };
test("style: colors by role", () => {
  assert.equal(styleFor({ text: "Yes", callback_data: "st:delok" }), "danger");
  assert.equal(styleFor({ text: "🏠 Menu", callback_data: "m:home" }), "primary");
  assert.equal(styleFor({ text: "💼 Jobs", callback_data: "home_jobs" }), "success");
  assert.equal(styleFor({ text: "x", callback_data: "zz" }), null);
});
test("emoji: icon + fallback text, tg-emoji header, ids numeric, off = untouched", () => {
  for (const id of Object.values(ICONS)) assert.match(id, /^\d{19}$/);
  const p = { chat_id: 1, text: "🍽 <b>Halal food</b>", parse_mode: "HTML", reply_markup: { inline_keyboard: menuView("en").kb } };
  const d = decorate(p, on);
  assert.match(d.text, /^<tg-emoji emoji-id="\d+">🍽<\/tg-emoji> <b>/);
  const home = d.reply_markup.inline_keyboard.flat().find((b) => b.callback_data === "m:home");
  assert.equal(home.icon_custom_emoji_id, ICONS["🏠"]); assert.equal(home.style, "primary"); assert.ok(home.text.length > 0);
  assert.equal(p.reply_markup.inline_keyboard.flat().find((b) => b.callback_data === "m:home").icon_custom_emoji_id, undefined);
  assert.equal(decorate(p, { style: false, emoji: false }), null);
});
test("send layer: rejected decoration → strip and retry with plain params", async () => {
  const sent = [];
  const fetchImpl = async (url, init) => { const b = JSON.parse(init.body); sent.push(b);
    return new Response(JSON.stringify(b.reply_markup.inline_keyboard[0][0].style ? { ok: false, error_code: 400, description: "Bad Request: invalid button style" } : { ok: true, result: { message_id: 5 } })); };
  Telegram.decorOff = false;
  const tg = new Telegram({ BOT_TOKEN: "1:x", BUTTON_STYLE_ENABLED: "true", CUSTOM_EMOJI_ENABLED: "true" }, fetchImpl);
  const r = await tg.call("sendMessage", { chat_id: 1, text: "hi", reply_markup: { inline_keyboard: [[{ text: "🏠 Menu", callback_data: "m:home" }]] } });
  assert.equal(r.message_id, 5); assert.equal(sent.length, 2); assert.equal(sent[1].reply_markup.inline_keyboard[0][0].text, "🏠 Menu");
  assert.equal(Telegram.decorOff, true); Telegram.decorOff = false;
});
test("style: city buttons neutral, pager blue, media caption gets tg-emoji", () => {
  assert.equal(styleFor({ text: "Seoul (19)", callback_data: "hl:c:0:0" }), null);
  assert.equal(styleFor({ text: "▶", callback_data: "hl:p:0:1" }), "primary");
  const d = decorate({ media: { type: "photo", media: "x", caption: "🍽 <b>A</b>", parse_mode: "HTML" } }, { style: true, emoji: true });
  assert.match(d.media.caption, /^<tg-emoji/);
});
test("icons: halal = fork&knife (not ☰ menu), maps = pin, scholarships no extra 💰, home/pager plain", () => {
  const kb = [[{ text: "🍽 Halal food", callback_data: "m:halal" }, { text: "🎓💰 Scholarships", callback_data: "home_schol" }], [{ text: "📍 Kakao Map", url: "https://k" }, { text: "🏠 Menu", callback_data: "m:home" }, { text: "▶", callback_data: "hl:p:0:1" }]];
  const d = decorate({ reply_markup: { inline_keyboard: kb } }, { style: true, emoji: true }).reply_markup.inline_keyboard.flat();
  assert.equal(d[0].icon_custom_emoji_id, "5386546333928682436"); assert.notEqual(d[0].icon_custom_emoji_id, "5875271289605722323");
  assert.equal(d[1].text, "Scholarships"); assert.equal(d[2].icon_custom_emoji_id, "5386322802355760370");
  assert.equal(d[3].icon_custom_emoji_id, undefined); assert.equal(d[4].icon_custom_emoji_id, undefined);
  const h = decorate({ text: "🎓💰 <b>S</b>", parse_mode: "HTML" }, { style: false, emoji: true }).text;
  assert.match(h, /^<tg-emoji emoji-id="5386372946098939555">🎓<\/tg-emoji> <b>/);
});
