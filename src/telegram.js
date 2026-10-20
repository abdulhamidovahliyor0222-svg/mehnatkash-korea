// Bot API client. Token only in the BOT_TOKEN secret; never logged. Retries 429 (retry_after) and 5xx once or twice.
export class TgError extends Error {
  constructor(method, code, description, retryAfter) {
    super(`${method}: ${code} ${description}`);
    Object.assign(this, { method, code, description: description || "", retryAfter });
  }
}
import { decorate, flags, DECORATED_METHODS, looksLikeDecorationError } from "./ui/style.js";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Telegram {
  constructor(env, fetchImpl) {
    this.token = env.BOT_TOKEN;
    this.base = (env.TG_API_BASE || "https://api.telegram.org").replace(/\/$/, "");
    this.fetch = fetchImpl || ((...a) => fetch(...a));
    this.calls = 0;
    this.flags = flags(env);
    this.maxWait = 8000; // inside a webhook we can't wait long; cron passes a bigger budget
  }
  async call(method, params = {}, opts = {}) {
    const dec = DECORATED_METHODS.has(method) && !(params instanceof FormData) && !Telegram.decorOff ? decorate(params, this.flags) : null;
    if (!dec) return this.rawCall(method, params, opts);
    try { return await this.rawCall(method, dec, opts); } catch (e) {
      if (!(e instanceof TgError) || e.code !== 400 || !looksLikeDecorationError(e.description)) throw e;
      console.warn(JSON.stringify({ event: "tg_decor_rejected", method, error: e.description.slice(0, 160) }));
      if (/style|icon|custom|tg-emoji/i.test(e.description)) Telegram.decorOff = true;   // this isolate: stop sending them
      return this.rawCall(method, params, opts);
    }
  }
  async rawCall(method, params = {}, { tries = 3 } = {}) {
    for (let attempt = 1; ; attempt++) {
      this.calls++;
      let res, data;
      try {
        const isForm = params instanceof FormData;
        res = await this.fetch(`${this.base}/bot${this.token}/${method}`, isForm ? { method: "POST", body: params } : {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify(params, (k, v) => (v === null || v === undefined ? undefined : v)) });
      } catch (e) {
        if (attempt < tries) { await sleep(300 * attempt); continue; }
        throw new TgError(method, 0, `network: ${e?.name || "error"}`);
      }
      try { data = await res.json(); } catch { data = { ok: false, description: `HTTP ${res.status}` }; }
      if (data.ok) return data.result;
      const code = data.error_code || res.status;
      const ra = data.parameters?.retry_after;
      if ((code === 429 || code >= 500) && attempt < tries) {
        const wait = Math.min((ra || attempt) * 1000, this.maxWait);
        if (code === 429 && ra * 1000 > this.maxWait) throw new TgError(method, code, data.description, ra);
        await sleep(wait); continue;
      }
      throw new TgError(method, code, data.description, ra);
    }
  }
  async safe(method, params) {
    try { return await this.call(method, params); } catch (e) {
      if (!(e instanceof TgError)) throw e;
      console.warn(JSON.stringify({ event: "tg_failed", method, code: e.code, error: e.description.slice(0, 160) }));
      return null;
    }
  }
  async sendPhotoBytes(chatId, bytes, extra = {}) {
    const f = new FormData();
    f.append("chat_id", String(chatId));
    f.append("photo", new Blob([bytes], { type: "image/jpeg" }), "image.jpg");
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null) f.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    return await this.call("sendPhoto", f);
  }
  async download(fileId, maxBytes = 5_000_000) {
    const f = await this.call("getFile", { file_id: fileId });
    if (!f?.file_path || (f.file_size && f.file_size > maxBytes)) throw new Error("file too large");
    const res = await this.fetch(`${this.base}/file/bot${this.token}/${f.file_path}`);
    if (!res.ok) throw new Error(`download ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}
