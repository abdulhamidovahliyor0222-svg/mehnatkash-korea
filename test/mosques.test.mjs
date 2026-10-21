import test from "node:test";
import assert from "node:assert/strict";
import { MOSQUES, MOSQUE_CITIES } from "../src/mosque_data.js";
import { mqMenu, mqCard, onMosques, cityMosques } from "../src/ui/mosques.js";
test("mosques data: verified + community, no phones on unverified, cities sorted", () => {
  assert.ok(MOSQUES.some((m) => m.st === "verified") && MOSQUES.some((m) => m.st === "community"));
  assert.ok(MOSQUES.filter((m) => m.st !== "verified").every((m) => !m.p));
  for (let i = 1; i < MOSQUE_CITIES.length; i++) assert.ok(cityMosques(MOSQUE_CITIES[i - 1]).length >= cityMosques(MOSQUE_CITIES[i]).length);
});
test("mosque menu: 2 cols for long labels, paging, 4 languages, labelled map buttons, app link", () => {
  for (const L of ["uz", "ru", "en", "ko"]) {
    const m = mqMenu(L, 0, "https://x/app/halal/?f=mosque");
    assert.ok(m.kb[0][0].web_app);
    for (const row of m.kb) if (row[0].callback_data?.startsWith("mq:c:")) { assert.ok(row.length <= 3); if (row.length === 3) assert.ok(row.every((b) => [...b.text].length <= 9)); }
    assert.ok(m.kb.flat().some((b) => /^mq:m:1$/.test(b.callback_data || "")));
    const c = mqCard(L, 0, 0, "https://x");
    assert.match(c.kb[0][0].text, / — Kakao$/); assert.match(c.kb[1][0].text, / — Naver$/);
    assert.match(c.text, /✅|👥|⚠️/);
  }
  const ci = MOSQUE_CITIES.findIndex((c) => cityMosques(c).some((m) => m.st === "community"));
  const j = cityMosques(MOSQUE_CITIES[ci]).findIndex((m) => m.st === "community");
  assert.match(mqCard("uz", ci, j).text, /Hamjamiyat roʻyxatidan/);
});
test("mosques section is admin-only while MINIAPP_PUBLIC=false", async () => {
  const ctx = { env: { ADMIN_ID: "100000000", MINIAPP_PUBLIC: "false" }, u: { id: 1 }, lang: "uz" };
  assert.equal(await onMosques(ctx, "m", "0"), null);
});
