// Re-voices a board scene with pacing controls, then rewrites the scene timings to match.
// env: RATE (default 1.3), SENTENCE_PAUSE_MS, TERM_SEPARATE=1, TERM_RATE_MULT, TERM_GAP_MS, VOICE_AR
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const dir = process.argv[2];
const scene = JSON.parse(readFileSync(`${dir}/src/scene.json`, 'utf8'));
const spec = JSON.parse(readFileSync(`${dir}/src/spec.json`, 'utf8'));
const TTS = JSON.parse(readFileSync('/home/sandbox/rd/config/medical_terms.json', 'utf8'));
const rate = Number(process.env.RATE ?? '1.3');
const pause = Number(process.env.SENTENCE_PAUSE_MS ?? '0');
const termSeparate = process.env.TERM_SEPARATE === '1';
const termRate = rate * Number(process.env.TERM_RATE_MULT ?? '0.92');
const termGap = Number(process.env.TERM_GAP_MS ?? '220');
const voice = process.env.VOICE_AR || 'ar-EG-SalmaNeural';
const voiceEn = 'en-GB-RyanNeural';
const spoken = (t: string) => {
  // the same term table the generator uses, so the voice hears what it always hears
  const m = TTS;
  let out = t;
  for (const term of Object.keys(m.terms).sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`(?:الـ\\s*)?${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'gi'), m.terms[term]);
  }
  return out;
};
mkdirSync(`${dir}/src/assets`, { recursive: true });
const tmp = '/tmp/boa';
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

async function say(text: string, v: string, r: number, out: string) {
  for (let a = 0; a < 3; a++) {
    try {
      const tts = new MsEdgeTTS();
      await tts.setMetadata(v, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = await tts.toStream(text, { rate: r } as any);
      const chunks: Buffer[] = [];
      await new Promise<void>((res, rej) => { audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
      tts.close();
      const b = Buffer.concat(chunks);
      if (b.length > 1000) { writeFileSync(out, b); return; }
    } catch {}
  }
  throw new Error(`no audio from ${v} for: ${text.slice(0, 40)}`);
}
function silence(ms: number, out: string) {
  execSync(`ffmpeg -y -loglevel error -f lavfi -i anullsrc=r=24000:cl=mono -t ${(ms / 1000).toFixed(2)} -c:a libmp3lame -b:a 48k ${out}`);
}
function concat(parts: string[], out: string) {
  const list = `${tmp}/list.txt`;
  writeFileSync(list, parts.map((p) => `file '${p}'`).join('\n'));
  execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i ${list} -c:a libmp3lame -b:a 48k ${out}`);
}

const durations: number[] = [];
for (const [i, phase] of spec.phases.entries()) {
  // variant 2 keeps the Latin terms Latin: they are spoken by the English voice, separately
  const text = termSeparate ? phase.narration : spoken(phase.narration);
  const sentences = text.split(/(?<=[.!؟?])\s+/).filter(Boolean);
  const parts: string[] = [];
  let n = 0;
  const push = async (t: string, v: string, r: number) => {
    const f = `${tmp}/s${i}-${n++}.mp3`;
    await say(t, v, r, f);
    parts.push(f);
  };
  for (const [si, sentence] of sentences.entries()) {
    if (termSeparate) {
      // Arabic run, then the Latin term on its own and slower, then a gap, then on
      const bits = sentence.split(/([A-Za-z][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*)/g).filter((b) => b.trim());
      for (const bit of bits) {
        const isLatin = /^[A-Za-z]/.test(bit.trim());
        await push(bit.trim(), isLatin ? voiceEn : voice, isLatin ? termRate : rate);
        if (isLatin) { const f = `${tmp}/g${n++}.mp3`; silence(termGap, f); parts.push(f); }
      }
    } else {
      await push(sentence, voice, rate);
    }
    if (pause > 0 && si < sentences.length - 1) { const f = `${tmp}/p${n++}.mp3`; silence(pause, f); parts.push(f); }
  }
  const out = `${dir}/src/assets/narration-${i + 1}.mp3`;
  concat(parts, out);
  const d = Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${out}`).toString().trim()) * 1000);
  durations.push(d);
  console.log('phase', i + 1, 'ms', d, 'sentences', sentences.length);
}

// timings follow the new audio, same rule as the generator
scene.phases = scene.phases.map((p: any, pi: number) => ({
  ...p,
  durationMs: durations[pi],
  steps: p.steps.map((s: any) =>
    s.kind === 'figure' || s.kind === 'diagram' ? s : { ...s, start: Math.round(durations[pi] * 0.85 * (Number(s.id.split('-')[1]) / 3)) },
  ),
}));
writeFileSync(`${dir}/src/scene.json`, JSON.stringify(scene, null, 2));
console.log('scene timings updated', durations.join(','));
