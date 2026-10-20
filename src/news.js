// News board: official/allowed RSS only (Yonhap English RSS — headline + link + date; summaries are ours, 1–2 lines).
// Runs from the cron at most every 3 h (kv news:last), ETag + content-hash change check, ≤20 inserts/run, table capped at 150 rows.
// AI summaries only for NEW items (≤4 per run) via the existing runText path.
import { runText } from "./ai.js";
export const NEWS_EVERY_MS = 3 * 3600e3;
export const FEEDS = [
  { id: "yna_national", name: "Yonhap News Agency", url: "https://en.yna.co.kr/RSS/national.xml" },
  { id: "yna_all", name: "Yonhap News Agency", url: "https://en.yna.co.kr/RSS/news.xml" },
];
const TOPICS = [
  ["visa", /\b(visa|visas|immigra\w*|foreign (resident|national|worker|nationals)s?|E-9|E-7|D-2|D-4|H-2|F-4|employment permit|deport\w*|undocumented|illegal (stay|resident)|alien registration|naturali[sz]\w*|migrant\w*|refugee\w*)\b/i],
  ["students", /\b(international students?|foreign students?|universit(y|ies)|scholarships?|TOPIK|Korean language test|study abroad|GKS)\b/i],
  ["labor", /\b(minimum wage|wages?|labor|labour|workers?|employment|jobs?|unemploy\w*|industrial accident|workplace|hiring|job seekers?)\b/i],
];
export const classify = (title, desc = "") => { const t = `${title} ${desc}`; for (const [k, re] of TOPICS) if (re.test(t)) return k; return null; };
const unx = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tag = (x, n) => { const m = x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, "i")); return m ? unx(m[1]) : ""; };
export function parseRss(xml, max = 120) {
  const out = []; const re = /<item[\s>][\s\S]*?<\/item>/gi; let m;
  while ((m = re.exec(xml)) && out.length < max) {
    const x = m[0], url = tag(x, "link") || tag(x, "guid"), title = tag(x, "title");
    if (!url || !title || !/^https:\/\//.test(url)) continue;
    const pub = Date.parse(tag(x, "pubDate") || tag(x, "dc:date")) || Date.now();
    out.push({ title: title.slice(0, 220), url: url.slice(0, 400), pub: Math.floor(pub / 1000), desc: tag(x, "description").slice(0, 500) });
  }
  return out;
}
async function sha(s) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join(""); }
const LANGS = { uz: "Uzbek (Latin script)", ru: "Russian", en: "English", ko: "Korean" };
export async function summarize(env, item, fetchImpl) {
  const sys = `Summarize this news item for foreigners living in Korea in 1-2 short sentences per language, strictly from the given text (no new facts, no advice). Return ONLY minified JSON: {"uz":"...","ru":"...","en":"...","ko":"..."}. Languages: ${Object.values(LANGS).join(", ")}.`;
  const out = await runText(env, [{ role: "system", content: sys }, { role: "user", content: `Title: ${item.title}\nText: ${item.desc}` }], { maxTokens: 420, fetchImpl, timeoutMs: 15000 });
  const j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  return Object.fromEntries(Object.keys(LANGS).map((k) => [k, String(j[k] || "").slice(0, 300)]).filter(([, v]) => v));
}
export async function runNews(env, store, { fetchImpl = (...a) => fetch(...a), now = Date.now(), force = false } = {}) {
  const last = await store.kvGet("news:last");
  if (!force && last && now - last < NEWS_EVERY_MS) return { skipped: "interval" };
  await store.kvSet("news:last", now);
  const db = env.DB, res = { feeds: [], inserted: 0, summarized: 0 };
  const fresh = [];
  for (const f of FEEDS) {
    const st = (await store.kvGet(`news:feed:${f.id}`)) || {};
    try {
      const r = await fetchImpl(f.url, { headers: { "user-agent": "MehnatkashKoreaBot/1.0 (+https://t.me/mehnatkash_korea_bot)", ...(st.etag ? { "if-none-match": st.etag } : {}) } });
      if (r.status === 304) { res.feeds.push([f.id, "304"]); continue; }
      if (!r.ok) { res.feeds.push([f.id, `http ${r.status}`]); continue; }
      const xml = await r.text(), items = parseRss(xml), h = await sha(items.map((i) => i.url).join("|"));
      if (h === st.hash) { res.feeds.push([f.id, "unchanged"]); continue; }
      await store.kvSet(`news:feed:${f.id}`, { etag: r.headers.get("etag") || null, hash: h });
      let kept = 0;
      for (const it of items) { const topic = classify(it.title, it.desc); if (!topic) continue; kept++; fresh.push({ ...it, topic, src: f.name, id: await sha(it.url) }); }
      res.feeds.push([f.id, `items ${items.length}, matched ${kept}`]);
    } catch (e) { res.feeds.push([f.id, String(e?.message || e).slice(0, 80)]); }
  }
  // de-dupe + only new ids (one read), cap 20 inserts
  const uniq = [...new Map(fresh.map((x) => [x.id, x])).values()].sort((a, b) => b.pub - a.pub);
  if (uniq.length) {
    const ids = uniq.map((x) => x.id), known = new Set();
    const { results } = await db.prepare(`SELECT id FROM news WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all();
    results.forEach((r) => known.add(r.id));
    const add = uniq.filter((x) => !known.has(x.id)).slice(0, 20), t = Math.floor(now / 1000);
    if (add.length) await db.batch(add.map((x) => db.prepare("INSERT OR IGNORE INTO news (id, src, topic, title, url, pub, ts) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(x.id, x.src, x.topic, x.title, x.url, x.pub, t)));
    res.inserted = add.length;
    for (const x of add.slice(0, 4)) {
      try { const s = await summarize(env, x, fetchImpl); if (Object.keys(s).length) { await db.prepare("UPDATE news SET sum = ? WHERE id = ?").bind(JSON.stringify(s), x.id).run(); res.summarized++; } } catch (e) { res.ai_error = String(e?.message || e).slice(0, 60); }
    }
    if (add.length) await db.prepare("DELETE FROM news WHERE id NOT IN (SELECT id FROM news ORDER BY pub DESC LIMIT 150)").run();
  }
  await store.sourceRun("news", "rss", true, res.inserted, JSON.stringify(res.feeds).slice(0, 200));
  console.log(JSON.stringify({ event: "news", ...res }));
  return res;
}
