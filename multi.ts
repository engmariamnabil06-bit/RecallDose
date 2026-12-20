import fs from "node:fs";
import { speakLine } from "./server/explainers/board.js";
const LINE = "المحاضرة بتقول إن الـ Digoxin بيحسن الأعراض ويقلل دخول المستشفى، بس مش بيقلل الوفيات.";
const voices = ["en-US-AndrewMultilingualNeural", "en-US-AvaMultilingualNeural", "de-DE-SeraphinaMultilingualNeural", "fr-FR-VivienneMultilingualNeural"];
for (const v of voices) {
  try {
    const out = await speakLine(LINE, v);
    fs.writeFileSync(`/downloads/voice-multi-${v}.mp3`, out.buffer);
    console.log("OK", v, out.durationMs, out.buffer.length);
  } catch (e) { console.log("FAIL", v, String(e).slice(0, 70)); }
}
process.exit(0);
