// Page 7 in Gemini Kore: ONE call per phase, the whole spoken paragraph with the Latin terms
// left in. The voice code-switches, so there is no English layer and no seam to cut.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
const OUT = '/downloads/p7-kore4';
mkdirSync(`${OUT}/parts`, { recursive: true });
const spec = JSON.parse(readFileSync('/tmp/lk/v4/src/spec.json', 'utf8'));
const key = (readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m) || [])[1].trim().replace(/^"|"$/g, '');
const MODEL = process.env.AR_MODEL || 'gemini-3.8-flash-lite-tts';
const VOICE = process.env.AR_VOICE || 'Kore';

async function call(text: string, out: string) {
  if (existsSync(out)) return;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 120)}`);
  const pcm = Buffer.from(body.candidates[0].content.parts[0].inlineData.data, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(out, Buffer.concat([h, pcm]));
}
const dur = (f: string) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString().trim());
const parts: string[] = [];
const report: any[] = [];
for (const [i, phase] of spec.phases.entries()) {
  const f = `${OUT}/parts/phase-${i + 1}.wav`;
  await call(phase.narration, f);
  const d = dur(f);
  const mean = (ss?: number, t?: number) => { const a = ['-hide_banner']; if (ss !== undefined) a.push('-ss', String(ss)); if (t !== undefined) a.push('-t', String(t)); a.push('-i', f, '-af', 'volumedetect', '-f', 'null', '-'); const o = execSync(`ffmpeg ${a.join(' ')} 2>&1 || true`).toString(); const m = o.match(/mean_volume:\s*(-?[0-9.]+)/); return m ? Number(m[1]) : null; };
  report.push({ phase: i + 1, text: phase.narration, durMs: Math.round(d * 1000), meanDb: mean(), tail60msDb: mean(Math.max(0, d - 0.06), 0.06) });
  parts.push(f);
}
execSync(`ffmpeg -y -loglevel error -f lavfi -i anullsrc=r=24000:cl=mono -t 0.40 -c:a libmp3lame -b:a 48k ${OUT}/parts/gap.mp3`);
writeFileSync(`${OUT}/list.txt`, [parts[0], `${OUT}/parts/gap.mp3`, parts[1]].map((p) => `file '${p}'`).join('\n'));
execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i ${OUT}/list.txt -c:a libmp3lame -b:a 128k ${OUT}/raw.mp3`);
execSync(`ffmpeg -y -loglevel error -i ${OUT}/raw.mp3 -af loudnorm=I=-16:TP=-2:LRA=9 -ar 44100 -ac 1 -c:a libmp3lame -b:a 128k ${OUT}/page7-kore.mp3`);
writeFileSync(`${OUT}/report.json`, JSON.stringify({ voice: VOICE, model: MODEL, totalMs: Math.round(dur(`${OUT}/page7-kore.mp3`) * 1000), phases: report }, null, 2));
console.log(JSON.stringify(report));
