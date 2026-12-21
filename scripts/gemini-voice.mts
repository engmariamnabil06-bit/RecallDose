// Gemini TTS: text -> wav. usage: gemini-voice.mts <voice> <out.wav> <text file> [model]
import { readFileSync, writeFileSync } from 'node:fs';
const [voice, out, txt, modelArg] = process.argv.slice(2);
const model = modelArg || 'gemini-2.5-flash-preview-tts';
const key = (readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m) || [])[1].trim().replace(/^"|"$/g, '');
const text = readFileSync(txt, 'utf8').trim();
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }),
});
const body = await res.json();
if (!res.ok) { console.error('HTTP', res.status, JSON.stringify(body).slice(0, 300)); process.exit(1); }
const b64 = body.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
if (!b64) { console.error('no audio', JSON.stringify(body).slice(0, 300)); process.exit(1); }
const pcm = Buffer.from(b64, 'base64');
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
writeFileSync(out, Buffer.concat([h, pcm]));
console.log('ok', voice, model, 'bytes', pcm.length);
