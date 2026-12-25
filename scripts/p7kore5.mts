// Page 7 on gemini-2.5-flash-preview-tts: one call per phase, whole utterance, tail measured.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
const OUT = '/downloads/p7-kore5';
mkdirSync(`${OUT}/parts`, { recursive: true });
const spec = JSON.parse(readFileSync('/tmp/lk/v4/src/spec.json', 'utf8'));
const key = (readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m) || [])[1].trim().replace(/^"|"$/g, '');
const MODEL = 'gemini-2.5-flash-preview-tts';
const VOICE = process.env.AR_VOICE || 'Kore';
const only = process.argv[2] ? Number(process.argv[2]) : 0;

async function call(text: string, out: string) {
  if (existsSync(out)) return;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 140)}`);
  const pcm = Buffer.from(body.candidates[0].content.parts[0].inlineData.data, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(out, Buffer.concat([h, pcm]));
}
const dur = (f: string) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString().trim());
const vol = (f: string, secs: number) => {
  const o = execSync(`ffmpeg -hide_banner -sseof -${secs} -i ${f} -af volumedetect -f null - 2>&1 || true`).toString();
  const m = o.match(/mean_volume:\s*(-?[0-9.]+)/); const p = o.match(/max_volume:\s*(-?[0-9.]+)/);
  return { mean: m ? Number(m[1]) : null, peak: p ? Number(p[1]) : null };
};
const report: any[] = [];
for (const [i, phase] of spec.phases.entries()) {
  if (only && i + 1 !== only) continue;
  const f = `${OUT}/parts/phase-${i + 1}.wav`;
  await call(phase.narration, f);
  const d = dur(f);
  report.push({ phase: i + 1, durMs: Math.round(d * 1000), tail60: vol(f, '0.06'), tail250: vol(f, '0.25') });
}
console.log(JSON.stringify(report, null, 1));
writeFileSync(`${OUT}/tail-${only || 'all'}.json`, JSON.stringify(report, null, 1));
