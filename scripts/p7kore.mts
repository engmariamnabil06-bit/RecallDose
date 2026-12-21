// Page 7 narration: Gemini Kore for the Arabic phrases, one English voice for the terms,
// whole utterances never trimmed, 350 ms breaths around a term.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const OUT = '/downloads/p7-kore';
mkdirSync(`${OUT}/parts`, { recursive: true });
const spec = JSON.parse(readFileSync('/tmp/lk/v4/src/spec.json', 'utf8'));
const key = (readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m) || [])[1].trim().replace(/^"|"$/g, '');
const AR_VOICE = process.env.AR_VOICE || 'Kore';
const AR_MODEL = process.env.AR_MODEL || 'gemini-2.5-flash-preview-tts';
const EN_VOICE = 'en-GB-RyanNeural';
const PAUSE = Number(process.env.PAUSE_MS ?? '350');

const sayEnglishText = (t: string) => t
  .replace(/\bII\b/g, 'two').replace(/\bIII\b/g, 'three').replace(/\bIV\b/g, 'four')
  .replace(/\bARBs\b/g, 'A R Bs').replace(/\bARB\b/g, 'A R B').replace(/\bACE\b/g, 'A C E');

async function gemini(text: string, out: string) {
  if (existsSync(out) && Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${out}`).toString().trim()) > 0.2) return; // resume
  for (let attempt = 0; attempt < 6; attempt++) {
    try { return await geminiOnce(text, out); }
    catch (e) {
      if (!String((e as Error).message).includes('429')) throw e;
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
  throw new Error('gemini quota: gave up after 6 tries');
}
async function geminiOnce(text: string, out: string) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${AR_MODEL}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: AR_VOICE } } } } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`gemini ${res.status} ${JSON.stringify(body).slice(0, 160)}`);
  const b64 = body.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!b64) throw new Error('gemini: no audio');
  const pcm = Buffer.from(b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(out, Buffer.concat([h, pcm]));
}
async function edge(text: string, out: string) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const t = new MsEdgeTTS();
  await t.setMetadata(EN_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = await t.toStream(text, { rate: 1.0 } as any);
  const c: Buffer[] = [];
  await new Promise<void>((res, rej) => { audioStream.on('data', (x: Buffer) => c.push(Buffer.from(x))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
  t.close();
  writeFileSync(out, Buffer.concat(c));
}
const dur = (f: string) => Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString().trim()) * 1000);
const norm = (f: string, target = -16) => {
  const g = `${f}.norm.mp3`;
  execSync(`ffmpeg -y -loglevel error -i ${f} -af loudnorm=I=${target}:TP=-2:LRA=7 -ar 24000 -ac 1 ${g}`);
  execSync(`mv ${g} ${f}`);
};
const silence = (ms: number, out: string) => execSync(`ffmpeg -y -loglevel error -f lavfi -i anullsrc=r=24000:cl=mono -t ${(ms / 1000).toFixed(3)} -c:a libmp3lame -b:a 48k ${out}`);

const parts: string[] = [];
const runs: any[] = [];
let n = 0;
for (const [pi, phase] of spec.phases.entries()) {
  const chunks = (phase.narration as string).split(/([A-Za-z][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*)/g)
    .map((x: string) => x.trim()).filter(Boolean)
    .map((x: string) => x.replace(/^[.،,]\s*/, '').replace(/\s*الـ?$/, '').trim())
    .filter(Boolean);
  for (const [ci, chunk] of chunks.entries()) {
    const isLatin = /^[A-Za-z]/.test(chunk);
    const f = `${OUT}/parts/${pi + 1}-${ci}.mp3`;
    if (isLatin) await edge(sayEnglishText(chunk), f); else await gemini(chunk, f);
    norm(f);
    const d = dur(f);
    runs.push({ phase: pi + 1, index: ci, lang: isLatin ? 'en' : 'ar', text: chunk, file: f, durationMs: d });
    if (runs.length > 1) { const s = `${OUT}/parts/gap-${n++}.mp3`; silence(PAUSE, s); parts.push(s); }
    parts.push(f);
  }
}
const list = `${OUT}/list.txt`;
writeFileSync(list, parts.map((p) => `file '${p}'`).join('\n'));
execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i ${list} -c:a libmp3lame -b:a 128k ${OUT}/page7-kore.mp3`);
let cursor = 0;
for (const r of runs) { r.startMs = cursor; cursor += r.durationMs + PAUSE; }
writeFileSync(`${OUT}/runs.json`, JSON.stringify({ voice: AR_VOICE, model: AR_MODEL, englishVoice: EN_VOICE, pauseMs: PAUSE, totalMs: dur(`${OUT}/page7-kore.mp3`), runs }, null, 2));
console.log('runs', runs.length, 'total', dur(`${OUT}/page7-kore.mp3`), 'ms');
