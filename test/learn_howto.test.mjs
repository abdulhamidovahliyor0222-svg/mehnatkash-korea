import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadLearn } from "../scripts/learn-data.mjs";
import { APP_HTML } from "../src/app_assets.js";

test("learn loader: lessons with ko/rr/uz/ru/en, UNVERIFIED resources hidden, guide sections parsed", () => {
  const L = loadLearn();
  assert.ok(L.lessons.length >= 10);
  for (const l of L.lessons) for (const p of l.phrases) for (const k of ["ko", "rr", "uz", "ru", "en"]) assert.ok(p[k], `${l.id} ${k}`);
  assert.ok(!L.res.some((r) => /KOCW|EPS-TOPIK info/.test(r.n)), "UNVERIFIED resources must be hidden");
  assert.ok(L.guide.sections.some((s) => /ARC|Residence/.test(s.t) && s.items.some((i) => /35,000 KRW/.test(i.x))));
  assert.ok(L.guide.sections.some((s) => s.items.some((i) => i.tel === "1345")));
});
const js = APP_HTML.split("<script>")[1];
test("app bundle: learn + guide + how-to screens, emergency card, beta link", () => {
  for (const s of ["learn(", "phrase(", "hangul(", "guide(", "guided(", "howto(", "jobd("]) assert.ok(js.includes(s), s);
  for (const n of ['tel:${n}', '["112","em_police"]', '["1345","em_imm"]', '["1330","em_travel"]']) assert.ok(js.includes(n), n);
  assert.match(js, /report_mis/); assert.match(js, /\/audio\/ko\//);
});
test("how-to guides: 6 types in uz/ru/en, never-submit rule, legal note on visa/jobs, scam warnings, Example marks", () => {
  const src = fs.readFileSync("public/app/howto.js", "utf8");
  const HOWTO = new Function(src.slice(0, src.indexOf("const H=")) + "return HOWTO;")();
  assert.deepEqual(Object.keys(HOWTO).sort(), ["jobs", "lang", "sch", "topik", "uni", "visa"]);
  for (const [k, g] of Object.entries(HOWTO)) {
    for (const part of [g.t, ...g.steps.map((s) => s[0]), ...g.docs, ...g.mist]) for (const l of ["en", "uz", "ru"]) assert.ok(part[l], `${k} ${l}`);
    assert.match(g.link[1], /^https:\/\//); assert.ok(g.link[0].length > 2);
  }
  assert.ok(HOWTO.visa.legal && HOWTO.jobs.legal);
  assert.ok(Object.values(HOWTO).some((g) => g.steps.some((s) => s[1])), "uncertain steps marked Example");
  assert.match(HOWTO.jobs.mist.map((m) => m.en).join(" "), /passport or ARC/);
  assert.match(js, /no_submit:"We never submit applications or forward your CV/);
  assert.match(js, /scam1:"Never pay any fee to get a job\."/);
  assert.ok(js.includes('go("jobd",{l:c.items[+a.dataset.i]})'), "job cards open the detail with the How-to panel");
});
test("typography: no mid-word breaks, localized Hijri months, short strip header", () => {
  assert.ok(!/overflow-wrap:anywhere|hyphens:auto|word-break:break-all/.test(APP_HTML));
  assert.match(js, /"Jumodul avval"/); assert.match(js, /"джумада аль-уля"/); assert.match(js, /"주마달 울라"/);
  assert.match(js, /soon_strip:"Muddatlar yaqin"/);
  const uz = js.slice(js.indexOf("\nuz:{app:"), js.indexOf("\nru:{"));
  assert.ok(!/[OoGg]['’‘`]/.test(uz), "Uzbek uses U+02BB for oʻ/gʻ");
});
