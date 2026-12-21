// Re-voices a board scene with pacing controls, then rewrites the scene timings to match.
// env: RATE (default 1.3), SENTENCE_PAUSE_MS, TERM_SEPARATE=1, TERM_RATE_MULT, TERM_GAP_MS, VOICE_AR
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const dir = process.argv[2];
const scene = JSON.parse(readFileSync(`${dir}/src/scene.json`, 'utf8'));
const spec = JSON.parse(readFileSync(`${dir}/src/spec.json`, 'utf8'));
const TTS = JSON.parse(readFileSync('/home/sandbox/rd/config/medical_terms.json', 'utf8'));
const rate = Number(process.env.RATE ?? '1.3');
const pause = Number(process.env.SENTENCE_PAUSE_MS ?? '0');
const termSeparate = process.env.TERM_SEPARATE === '1';
// runs, not terms: Arabic stays one continuous call per phase, Latin is spoken by the English
// voice at its natural rate and spliced back where it belongs
const RUNS = process.env.RUNS === '1';
const enRate = Number(process.env.EN_RATE ?? '1.0');
const seam = Number(process.env.SEAM_MS ?? '160');
const TTS_CFG = JSON.parse(readFileSync('/home/sandbox/rd/config/tts.json', 'utf8'));
const CLONE = process.env.CLONE === '1' || TTS_CFG.clone?.enabled === true;
const cloneCmd = process.env.CLONE_CMD || TTS_CFG.clone?.command || '';
const cloneRef = process.env.CLONE_REF || TTS_CFG.clone?.voiceRef || '';
// a cloned voice is called through one command so the engine can change without touching this
function sayCloned(text: string, out: string) {
  if (!cloneCmd) throw new Error('cloned voice is switched on but no command is configured: set clone.command in config/tts.json (or CLONE_CMD) to something that takes --ref, --text and --out');
  const txt = `${tmp}/clone-${Date.now()}.txt`;
  writeFileSync(txt, text);
  execSync(`${cloneCmd} --ref "${cloneRef}" --text "${txt}" --out "${out}"`, { stdio: 'inherit' });
  if (!existsSync(out)) throw new Error('the cloned-voice command produced no file');
}
const sayEnglish = (t: string) => t
    .replace(/\bII\b/g, 'two').replace(/\bIII\b/g, 'three').replace(/\bIV\b/g, 'four')
    .replace(/\bARBs\b/g, 'A R Bs').replace(/\bARB\b/g, 'A R B')
    .replace(/\bACE\b/g, 'A C E').replace(/\bACEIs\b/g, 'A C E inhibitors');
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
  // run mode keeps the Latin terms Latin: the English voice says them, the Arabic voice never sees them
  const text = (termSeparate || RUNS) ? phase.narration : spoken(phase.narration);
  const stripDiacritics = process.env.STRIP_DIACRITICS === '1';
  const clean = (t: string) => (stripDiacritics ? t.replace(/[\u064B-\u0652\u0670]/g, '') : t);
  let sentences = text.split(/(?<=[.!؟?])\s+/).filter(Boolean);
  // one call per phrase, not per clause: merge short sentences so the voice has enough to shape
  const maxWords = Number(process.env.MERGE_WORDS ?? '0');
  if (maxWords > 0) {
    const merged: string[] = [];
    let cur = '';
    for (const s of sentences) {
      const next = cur ? `${cur} ${s}` : s;
      if (cur && next.split(/\s+/).length > maxWords) { merged.push(cur); cur = s; } else { cur = next; }
    }
    if (cur) merged.push(cur);
    sentences = merged;
  }
  sentences = sentences.map(clean);
  const parts: string[] = [];
  let n = 0;
  const push = async (t: string, v: string, r: number) => {
    const f = `${tmp}/s${i}-${n++}.mp3`;
    await say(t, v, r, f);
    parts.push(f);
  };
  if (RUNS) {
    // split the whole phase by script, keep Arabic runs whole
    const chunks = text.split(/([A-Za-z][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*)/g).filter((x) => x && x.trim());
    for (const [ci, chunk] of chunks.entries()) {
      const isLatin = /^[A-Za-z]/.test(chunk.trim());
      console.log('  chunk', ci, isLatin ? 'EN' : 'AR', JSON.stringify(chunk.trim().slice(0, 40)));
      if (isLatin) {
        await push(sayEnglish(chunk.trim()), voiceEn, enRate);
        if (ci < chunks.length - 1) { const f = `${tmp}/g${n++}.mp3`; silence(seam, f); parts.push(f); }
      } else if (CLONE) {
        const f = `${tmp}/c${i}-${n++}.mp3`;
        sayCloned(chunk.trim(), f);
        parts.push(f);
        if (ci < chunks.length - 1) { const g = `${tmp}/g${n++}.mp3`; silence(seam, g); parts.push(g); }
      } else {
        await push(chunk.trim(), voice, rate);
        if (ci < chunks.length - 1) { const f = `${tmp}/g${n++}.mp3`; silence(seam, f); parts.push(f); }
      }
    }
    const outR = `${dir}/src/assets/narration-${i + 1}.mp3`;
    concat(parts, outR);
    const dR = Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${outR}`).toString().trim()) * 1000);
    durations.push(dR);
    console.log('phase', i + 1, 'ms', dR, 'runs', chunks.length);
    continue;
  }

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
