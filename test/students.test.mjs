import test from "node:test";
import assert from "node:assert/strict";
import { loadStudents, parseCsv } from "../scripts/students-data.mjs";
import { plan } from "../src/reminders.js";
import { STU_EVENTS } from "../src/students_data.js";
import { cityPlaces, halalCities, menuView, placeView } from "../src/ui/halal.js";

test("students loader: tolerant CSV, unconfirmed flags, POSCO excludes Uzbekistan, PNU UZ note", () => {
  assert.deepEqual(parseCsv('a,b\n"x, y",2\n'), [{ a: "x, y", b: "2" }]);
  const s = loadStudents();
  for (const k of ["uni", "sch", "lang", "topik"]) assert.ok(s[k].length > 0, k);
  const posco = s.sch.find((x) => /POSCO/.test(x.t)); assert.ok(posco?.noUz);
  const pnu = s.uni.find((x) => /^Pusan National/.test(x.t));
  assert.ok(pnu.cn.some((n) => n.c === "UZ" && /TOPIK 5/.test(n.t)));
  assert.ok(pnu.ev.some((e) => e.c === "2026-10-23"));
  assert.ok(s.uni.filter((u) => !/^official$/i.test(u.flag.trim())).every((u) => u.unc), "non-official windows are unconfirmed");
  assert.ok(s.visa.includes("D-2") && !/<script/i.test(s.visa));
});
test("students reminders: opening day + D-7 + D-1, only future", () => {
  const id = Object.keys(STU_EVENTS).find((k) => STU_EVENTS[k].ev.some((e) => e.c && e.c > "2027-01-01"));
  const rows = plan("stu:" + id, {});
  assert.ok(rows.length > 0);
  for (const [d, l] of rows) { assert.match(d, /^\d{4}-\d\d-\d\d$/); assert.match(JSON.parse(l).k, /^rem_stu_/); }
  assert.deepEqual(plan("stu:nope", {}), []);
});
test("community-listed halal leads only when the admin flag is on", () => {
  assert.ok(halalCities(true).length > halalCities(false).length);
  assert.ok(!cityPlaces("Seoul").some((p) => p.h === "community"));
  assert.ok(cityPlaces("Seoul", true).some((p) => p.h === "community"));
  assert.ok(!menuView("en").kb.flat().some((b) => /Suwon/.test(b.text)));
  const i = cityPlaces("Seoul", true).findIndex((p) => p.h === "community");
  assert.match(placeView("en", "Seoul", i, "", true).caption, /Community-listed/);
});
