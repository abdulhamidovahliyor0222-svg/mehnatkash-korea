// Pre-generates Korean audio for all Learn phrases + Hangul letters (edge-tts, ko-KR-SunHiNeural) into assets/audio/ko/.
// Writes data/learn/audio-map.json {text: file}. Re-run after korean-lessons.json changes; existing files are kept.
import fs from "node:fs"; import crypto from "node:crypto"; import { execFileSync } from "node:child_process";
import { loadLearn, letterSay } from "./learn-data.mjs";
const L = loadLearn(); const texts = new Set();
L.lessons.forEach((l) => l.phrases.forEach((p) => p.ko && texts.add(p.ko)));
for (const x of [...(L.hangul?.consonants || []), ...(L.hangul?.vowels || [])]) texts.add(letterSay(x.char));
const map = {}; const TTS = process.env.EDGE_TTS || "/workspace/ttsenv/bin/edge-tts";
for (const t of texts) {
  const f = crypto.createHash("sha1").update(t).digest("hex").slice(0, 10) + ".mp3"; map[t] = f;
  const out = "assets/audio/ko/" + f;
  if (!fs.existsSync(out) || fs.statSync(out).size < 500) execFileSync(TTS, ["--voice", "ko-KR-SunHiNeural", "--text", t, "--write-media", out], { stdio: "ignore" });
}
fs.writeFileSync("data/learn/audio-map.json", JSON.stringify(map, null, 0));
console.log("audio", Object.keys(map).length);
