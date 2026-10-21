// Callback audit: walk every inline button reachable from the home panel (admin + normal user, uz/en) and assert
// that each callback_data has a handler (never falls into route()'s default branch) and never errors.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { platform, disposePlatform, resetDb, makeEnv, fakeNet, tap, send, signup, nextUid, ADMIN } from "./helpers.mjs";
import { UNHANDLED_CB } from "../src/bot.js";
import { t } from "../src/i18n.js";

let env;
before(async () => { const { env: e } = await platform(); await resetDb(e.DB); env = await makeEnv({ MINIAPP_PUBLIC: "false", PUBLIC_URL: "https://example.workers.dev" }); });
after(disposePlatform);

const SKIP = /^(st:delok|s:restart|s:|pm:buy|ig:|noop$)/; // destructive / signup / paid / image-gen

async function walk(id, lang, cap = 500) {
  const net = fakeNet(); 
  await signup(env, net, id, { lang });
  const seen = new Set(), queue = ["m:home"], bad = [], errs = [];
  const errText = t(lang, "err");
  while (queue.length && seen.size < cap) {
    const d = queue.shift(); if (seen.has(d)) continue; seen.add(d);
    await env.DB.prepare("DELETE FROM counters WHERE key LIKE 'rl:%'").run();
    const n0 = net.tg.length; UNHANDLED_CB.clear();
    await tap(env, net, id, d);
    if (UNHANDLED_CB.size) bad.push(d);
    const fresh = net.tg.slice(n0);
    if (fresh.some((c) => c.method === "answerCallbackQuery" && c.params.text === errText)) errs.push(d);
    for (const c of fresh) for (const b of c.params.reply_markup?.inline_keyboard?.flat() || []) if (b.callback_data && !SKIP.test(b.callback_data) && !seen.has(b.callback_data)) queue.push(b.callback_data);
  }
  return { seen: seen.size, bad, errs };
}

test("every reachable bot button has a handler and does not error (admin, uz)", { timeout: 600000 }, async () => {
  const r = await walk(ADMIN, "uz"); console.log("walked", r.seen); assert.ok(r.seen > 40, `walked ${r.seen}`);
  assert.deepEqual(r.bad, [], "unhandled callbacks"); assert.deepEqual(r.errs, [], "callbacks that errored");
});
test("every reachable bot button has a handler and does not error (user, en)", { timeout: 600000 }, async () => {
  const r = await walk(nextUid(), "en"); console.log("walked", r.seen); assert.ok(r.seen > 40, `walked ${r.seen}`);
  assert.deepEqual(r.bad, [], "unhandled callbacks"); assert.deepEqual(r.errs, [], "callbacks that errored");
});
