// Regression: iOS Korean audio (static mp3), prayer times screen, and "every home tile has a route that renders".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadLearn, letterSay } from "../scripts/learn-data.mjs";

const html = fs.readFileSync("public/app/index.html", "utf8"), learn = fs.readFileSync("public/app/learn.js", "utf8");

test("every Learn phrase and Hangul letter has a pre-generated mp3 inside the free-plan asset limits", () => {
  const L = loadLearn(); const files = fs.readdirSync("assets/audio/ko");
  const phrases = L.lessons.flatMap((l) => l.phrases.map((p) => p.ko));
  assert.ok(phrases.length >= 190);
  for (const k of phrases) { assert.ok(L.au[k], `no audio for ${k}`); assert.ok(files.includes(L.au[k])); }
  for (const x of [...L.hangul.consonants, ...L.hangul.vowels]) { assert.ok(L.au[x.char], `no audio for letter ${x.char}`); assert.ok(letterSay(x.char)); }
  assert.equal(letterSay("ㄱ"), "기역"); assert.equal(letterSay("ㅏ"), "아");
  let n = 0; for (const f of fs.readdirSync("assets", { recursive: true })) { const st = fs.statSync("assets/" + f); if (st.isFile()) { n++; assert.ok(st.size < 25 * 1024 * 1024); assert.ok(!/\.html?$/.test(f), "no HTML in static assets"); } }
  assert.ok(n < 20000);
  assert.match(fs.readFileSync("wrangler.toml", "utf8"), /\[assets\]\s*\ndirectory = "\.\/assets"/);
});

test("Korean playback uses <audio> with playbackRate (0.6× slow) and speechSynthesis only as fallback", () => {
  assert.match(learn, /new Audio\("\/audio\/ko\/"\+f\)/);
  assert.match(learn, /playbackRate=rate/);
  assert.match(learn, /speakKo\(p\.ko,0\.6\)/);
  assert.match(learn, /KA\.onerror=fb/);
});

test("read-aloud fails gracefully with a toast when there is no voice", () => {
  assert.match(html, /function toast\(m\)/);
  assert.match(html, /return noVoice\(\)/);
  for (const l of ["uz", "ru", "en", "ko"]) assert.match(html, new RegExp(`NOV=\\{[^}]*${l}:"`));
});

test("prayer tile opens a prayer times screen (today + 7 days, city + method)", () => {
  assert.doesNotMatch(html, /scrollIntoView/);
  assert.match(html, /SCREENS\.prayer=/);
  assert.match(html, /\[\.\.\.Array\(7\)\]/);
  assert.match(html, /id="prc"[\s\S]*id="prm"/);
});

test("every home tile resolves to a screen that exists", () => {
  const groups = JSON.parse(html.match(/const HGROUPS=(\[.*?\]\]\]);/)[1].replace(/(\w+)(?=")/g, "$1"));
  const tiles = [...groups.flatMap((g) => g[1]), ...[...(html.match(/const TILES=.*;/)[0] + html.match(/const STUD=.*;/)[0]).matchAll(/\["(\w+)","[^"]+"(?:,1)?\]/g)].map((m) => m[1])];
  const all = html + fs.readFileSync("public/app/students.js", "utf8") + learn + fs.readFileSync("public/app/howto.js", "utf8");
  const screens = new Set([...all.matchAll(/(?:^|[\s,{])(\w+)\([a-z,{}]*\)\{/gm)].map((m) => m[1]).concat([...all.matchAll(/SCREENS\.(\w+)=/g)].map((m) => m[1])));
  const special = { uni: 1, sch: 1, lang: 1, topik: 1, visa: 1, jobguide: 1, howto: 1, intern: 1, volunteer: 1, halal: 1, mosques: 1 };
  for (const t of new Set(tiles)) assert.ok(special[t] || screens.has(t), `tile ${t} has no screen`);
});
