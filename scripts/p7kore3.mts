// Page 7 in Gemini Kore, rebuilt: every Arabic phrase is a complete clause that ends in a full
// stop before a term, each part's tail is measured before it is accepted, and one gain covers
// the assembled file. A part that ends hot is refused rather than shipped.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const OUT = '/downloads/p7-kore3';
mkdirSync(`${OUT}/parts`, { recursive: true });
const key = (readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m) || [])[1].trim().replace(/^"|"$/g, '');
const AR_MODEL = process.env.AR_MODEL || 'gemini-3.8-flash-lite-tts';
const AR_VOICE = process.env.AR_VOICE || 'Kore';
const PAUSE = 350;

const SEGMENTS: [string, 'ar' | 'en'][] = [
  ['بصّ، دلوقتي هنشوف مجموعة أدوية مهمة.', 'ar'], ['ARBs.', 'en'],
  ['منها دواء اسمه.', 'ar'], ['Losartan.', 'en'],
  ['بيشتغل إزاي؟ بيقفل مستقبلات.', 'ar'], ['Angiotensin II.', 'en'],
  ['ولما المستقبلات دي تتقفل، الضغط يقل.', 'ar'],
  ['وخلّي بالك، فيه كمان دوا اسمه.', 'ar'], ['Aliskiren.', 'en'],
  ['ده بيمسك إنزيم اسمه.', 'ar'], ['Renin.', 'en'],
  ['بيمسكه مباشرة، فبيقل تكوين.', 'ar'], ['Angiotensin II.', 'en'],
  ['في الجسم.', 'ar'],
];
const enText = (t: string) => t.replace(/\bII\b/g, 'two').replace(/\bARBs\b/g, 'A R Bs').replace(/\bACE\b/g, 'A C E');

async function geminiOnce(text: string, out: string) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${AR_MODEL}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: AR_VOICE } } } } }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 120)}`);
  const b64 = body.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!b64) throw new Error('no audio');
  const pcm = Buffer.from(b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(out, Buffer.concat([h, pcm]));
}
async function gemini(text: string, out: string) {
  if (existsSync(out)) return;
  for (let a = 0; a < 4; a++) {
    try { return await geminiOnce(text, out); }
    catch (e) { if (!String((e as Error).message).includes('429')) throw e; await new Promise((r) => setTimeout(r, 20000)); }
  }
  throw new Error('quota: gave up');
}
async function edge(text: string, out: string) {
  if (existsSync(out)) return;
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const t = new MsEdgeTTS();
  await t.setMetadata('en-GB-RyanNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = await t.toStream(text, { rate: 1.0 } as any);
  const c: Buffer[] = [];
  await new Promise<void>((res, rej) => { audioStream.on('data', (x: Buffer) => c.push(Buffer.from(x))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
  t.close();
  writeFileSync(out, Buffer.concat(c));
}
const dur = (f: string) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${f}`).toString().trim());
function meanDb(f: string, ss?: number, t?: number) {
  const args = ['-hide_banner'];
  if (ss !== undefined) args.push('-ss', String(ss));
  if (t !== undefined) args.push('-t', String(t));
  args.push('-i', f, '-af', 'volumedetect', '-f', 'null', '-');
  const out = execSync(`ffmpeg ${args.join(' ')} 2>&1 || true`).toString();
  const m = out.match(/mean_volume:\s*(-?[0-9.]+)/);
  return m ? Number(m[1]) : null;
}
const silence = (ms: number, out: string) => { if (!existsSync(out)) execSync(`ffmpeg -y -loglevel error -f lavfi -i anullsrc=r=24000:cl=mono -t ${(ms / 1000).toFixed(3)} -c:a libmp3lame -b:a 48k ${out}`); };

const parts: string[] = [];
const report: any[] = [];
let n = 0;
for (const [text, lang] of SEGMENTS) {
  const f = `${OUT}/parts/${String(n).padStart(2, '0')}-${lang}.mp3`;
  if (lang === 'ar') await gemini(text, f); else await edge(enText(text), f);
  const d = dur(f);
  const whole = meanDb(f);
  const tail = meanDb(f, Math.max(0, d - 0.06), 0.06);
  const hot = lang === 'ar' && tail !== null && whole !== null && tail > whole - 10;
  report.push({ n, lang, text, durMs: Math.round(d * 1000), wholeDb: whole, tailDb: tail, tailOk: !hot });
  if (hot) { console.error(`REFUSED part ${n} ends hot: tail ${tail} dB against mean ${whole} dB :: ${text}`); process.exit(3); }
  if (parts.length) { const g = `${OUT}/parts/gap-${n}.mp3`; silence(PAUSE, g); parts.push(g); }
  parts.push(f);
  n++;
}
writeFileSync(`${OUT}/list.txt`, parts.map((p) => `file '${p}'`).join('\n'));
execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i ${OUT}/list.txt -c:a libmp3lame -b:a 128k ${OUT}/raw.mp3`);
execSync(`ffmpeg -y -loglevel error -i ${OUT}/raw.mp3 -af loudnorm=I=-16:TP=-2:LRA=9 -ar 44100 -ac 1 -c:a libmp3lame -b:a 128k ${OUT}/page7-kore.mp3`);
writeFileSync(`${OUT}/tails.json`, JSON.stringify({ voice: AR_VOICE, model: AR_MODEL, pauseMs: PAUSE, totalMs: Math.round(dur(`${OUT}/page7-kore.mp3`) * 1000), parts: report }, null, 2));
console.log('parts', n, 'total', Math.round(dur(`${OUT}/page7-kore.mp3`) * 1000), 'ms');
