// Voice/audio → text via Workers AI Whisper. Audio is never stored or logged; the transcript is used like typed text.
import { withTimeout, isQuotaErr, aiQuotaOff, GEMINI_MODEL } from "./ai.js";
export const STT_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const VOICE_MAX_SEC = 60, VOICE_MAX_BYTES = 1_000_000;
const STT_LANG = { uz: "uz", uz_cyrl: "uz", ru: "ru", en: "en" };

const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

/** → { text } on success, { error: "too_long" | "quota" | "failed" | "empty" } otherwise. */
export async function transcribeVoice(env, tg, msg, lang = "uz") {
  const v = msg.voice || msg.audio || (msg.video_note ? { ...msg.video_note, mime_type: "video/mp4" } : null);
  if (!v?.file_id) return { error: "failed" };
  if ((v.duration || 0) > VOICE_MAX_SEC || (v.file_size || 0) > VOICE_MAX_BYTES) return { error: "too_long" };
  if (!env.AI && !env.GEMINI_API_KEY) return { error: "failed" };
  let bytes;
  try { bytes = await tg.download(v.file_id, VOICE_MAX_BYTES); } catch (e) { console.warn(JSON.stringify({ event: "stt_download_failed", error: String(e?.message || e).slice(0, 80) })); return { error: "failed" }; }
  const audio = b64(bytes);
  let quota = false;
  // 1) Workers AI Whisper (skipped while the daily neuron allocation is used up — error 4006).
  if (!aiQuotaOff()) {
    try {
      const r = await withTimeout(env.AI.run(STT_MODEL, { audio, language: STT_LANG[lang] || undefined, task: "transcribe", vad_filter: true }), 20000);
      const text = clean(r?.text || r?.transcription_info?.text);
      if (text) return { text };
    } catch (e) {
      quota = isQuotaErr(e);
      console.warn(JSON.stringify({ event: "stt_failed", provider: "cf", quota, error: String(e?.message || e).slice(0, 80) }));
    }
  } else quota = true;
  // 2) Fallback: Gemini (existing GEMINI_API_KEY) with the OGG/Opus bytes inline — Telegram voice notes are audio/ogg.
  if (env.GEMINI_API_KEY) {
    try {
      const text = clean(await geminiTranscribe(env, audio, v.mime_type || "audio/ogg", lang, env.fetchImpl || fetch));
      if (text) return { text };
    } catch (e) { console.warn(JSON.stringify({ event: "stt_failed", provider: "gemini", error: String(e?.message || e).slice(0, 80) })); }
  }
  return { error: quota ? "quota" : "failed" };
}

const clean = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 300);
const LANG_NAME = { uz: "Uzbek", uz_cyrl: "Uzbek", ru: "Russian", en: "English" };
export async function geminiTranscribe(env, audioB64, mime, lang, fetchImpl = fetch) {
  const model = env.GEMINI_MODEL || GEMINI_MODEL;
  const res = await withTimeout(fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [
      { text: `Transcribe this short voice message verbatim (likely ${LANG_NAME[lang] || "Uzbek"}, Russian, English or Korean). Output only the transcript, nothing else. If there is no speech, output nothing.` },
      { inline_data: { mime_type: String(mime).split(";")[0] || "audio/ogg", data: audioB64 } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 200 } }),
  }), 15000);
  if (!res.ok) throw new Error(`gemini HTTP ${res.status}`);
  const d = await res.json();
  return (d?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join(" ");
}
