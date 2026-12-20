import fs from "node:fs";
const key = (process.env.GEMINI_API_KEY || "").trim();
const LINE = "المحاضرة بتقول إن الـ Digoxin بيحسن الأعراض ويقلل دخول المستشفى، بس مش بيقلل الوفيات.";
const models = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"];
for (const model of models) {
  const body = { contents: [{ parts: [{ text: LINE }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } } };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  if (res.ok) {
    const data = JSON.parse(text);
    const part = data.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
    if (part) {
      fs.writeFileSync(`/tmp/${model}.pcm`, Buffer.from(part.inlineData.data, "base64"));
      console.log("OK", model, part.inlineData.mimeType, part.inlineData.data.length);
    } else console.log("NOAUDIO", model, text.slice(0, 120));
  } else {
    const j = JSON.parse(text);
    console.log("FAIL", model, res.status, (j.error?.status ?? "") + " " + (j.error?.message ?? "").slice(0, 90));
  }
}
process.exit(0);
