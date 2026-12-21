// Builds the page 7 narration package: runs, timings, and the English term audio on its own.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const OUT = '/downloads/p7-narration-package';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(`${OUT}/terms-en`, { recursive: true });
const spec = JSON.parse(readFileSync('/tmp/lk/v4/src/spec.json', 'utf8'));
const terms = JSON.parse(readFileSync('/home/sandbox/rd/config/medical_terms.json', 'utf8'));
const AR = 'ar-EG-SalmaNeural', EN = 'en-GB-RyanNeural', RATE = 0.85, EN_RATE = 1.0, SEAM = 160;

const sayEnglish = (t: string) => t
  .replace(/\bII\b/g, 'two').replace(/\bIII\b/g, 'three').replace(/\bIV\b/g, 'four')
  .replace(/\bARBs\b/g, 'A R Bs').replace(/\bARB\b/g, 'A R B').replace(/\bACE\b/g, 'A C E');

async function say(text: string, voice: string, rate: number, out: string) {
  const t = new MsEdgeTTS();
  await t.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = await t.toStream(text, { rate } as any);
  const chunks: Buffer[] = [];
  await new Promise<void>((res, rej) => { audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
  t.close();
  const b = Buffer.concat(chunks);
  if (b.length < 1000) throw new Error('no audio for ' + text.slice(0, 30));
  writeFileSync(out, b);
}
const dur = (f: string) => Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString().trim()) * 1000);

const runs: any[] = [];
let cursor = 0, phaseStart: number[] = [], n = 0;
for (const [pi, phase] of spec.phases.entries()) {
  phaseStart.push(cursor);
  const chunks = (phase.narration as string).split(/([A-Za-z][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*)/g).filter((x: string) => x && x.trim());
  for (const [ci, chunkRaw] of chunks.entries()) {
    // an article left dangling in front of a Latin term is dropped: Arabic never says "الـ" then a Latin word
    const chunk = chunkRaw.trim().replace(/^[.،,]\s*/, '').replace(/\s*الـ?\s*$/, (m) => (/^[A-Za-z]/.test((chunkRaw || '').trim()) ? m : '')).trim();
    const isLatin = /^[A-Za-z]/.test(chunk);
    const f = `${OUT}/run-${pi + 1}-${ci}.mp3`;
    const en = isLatin ? sayEnglish(chunk) : undefined;
    await say(en ?? chunk, isLatin ? EN : AR, isLatin ? EN_RATE : RATE, f);
    const d = dur(f);
    runs.push({ phase: pi + 1, index: ci, lang: isLatin ? 'en' : 'ar', text: chunk, spokenAs: en, file: `run-${pi + 1}-${ci}.mp3`, startMs: cursor, durationMs: d, gapAfterMs: SEAM });
    if (isLatin) copyFileSync(f, `${OUT}/terms-en/term-${pi + 1}-${ci}.mp3`);
    cursor += d + SEAM;
    n++;
  }
}
const totalMs = cursor - SEAM;
writeFileSync(`${OUT}/runs.json`, JSON.stringify({
  lecture: 'CVS-L22 page 7', voiceAr: AR, voiceEn: EN, arabicRate: RATE, englishRate: EN_RATE, seamMs: SEAM,
  totalMs, phaseStartMs: phaseStart,
  runs,
}, null, 2));
writeFileSync(`${OUT}/terms-display.json`, JSON.stringify({ terms: terms.terms, display: terms.display, numerals: terms.numerals, numerals_after: terms.numerals_after }, null, 2));
writeFileSync(`${OUT}/script.txt`, spec.phases.map((p: any, i: number) => `PHASE ${i + 1}\n${p.narration}`).join('\n\n'));
console.log('runs', n, 'totalMs', totalMs, 'terms', Object.keys(terms.terms).length);
