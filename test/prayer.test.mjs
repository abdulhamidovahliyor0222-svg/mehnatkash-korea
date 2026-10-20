import test from "node:test"; import assert from "node:assert/strict";
import { prayerTimes, hm } from "../src/prayer.js";
const near = (got, want, tol, k) => { const [h, m] = want.split(":").map(Number); assert.ok(Math.abs(got - (h * 60 + m)) <= tol, `${k}: ${hm(got)} vs ${want}`); };
const K = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];
test("Seoul 2026-10-20 KMF (MWL, Shafi, Fajr +2) at 37.6/127.0", () => {
  const t = prayerTimes(new Date(2026, 9, 20), 37.6, 127.0, "MWL", 1);
  ["05:19", "06:44", "12:17", "15:22", "17:49", "19:11"].forEach((w, i) => near(t[K[i]], w, 1, K[i]));
});
test("Busan 2026-10-20", () => {
  const t = prayerTimes(new Date(2026, 9, 20), 35.1796, 129.0756, "MWL", 1);
  near(t.fajr, "05:11", 2, "fajr");
  ["06:34", "12:08", "15:16", "17:43", "19:03"].forEach((w, i) => near(t[K[i + 1]], w, 1, K[i + 1]));
});
test("Hanafi Asr is later than Shafi", () => {
  const a = prayerTimes(new Date(2026, 9, 20), 37.6, 127.0, "MWL", 1), b = prayerTimes(new Date(2026, 9, 20), 37.6, 127.0, "MWL", 2);
  assert.ok(b.asr - a.asr > 30);
});
