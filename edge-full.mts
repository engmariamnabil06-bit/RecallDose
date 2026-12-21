import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { writeFileSync } from 'node:fs';
import { splitForVoices } from './server/explainers/audio.ts';
const LINES = [
  'هنكلم عن مجموعة ARBs زي لوسارتان. الأدوية دي بتشتغل عن طريق قفل مستقبلات Angiotensin II في الجسم، فبتديك نفس مفعول ACE inhibitors.',
  'دلوقتي هنشوف Aliskiren، ده دوا بيمنع تحويل Angiotensinogen لانجيوتنسين واحد عن طريق تثبيت إنزيم الرينين، فبيقل الضغط.',
];
const AR = 'ar-EG-SalmaNeural', EN = 'en-GB-RyanNeural';
async function say(text: string, voice: string, rate: number) {
  for (let a = 0; a < 3; a++) {
    try {
      const tts = new MsEdgeTTS();
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = await tts.toStream(text, { rate } as any);
      const chunks: Buffer[] = [];
      await new Promise<void>((res, rej) => { audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
      tts.close();
      const b = Buffer.concat(chunks);
      if (b.length > 1000) return b;
    } catch (e: any) { console.log('retry', a, e.message); }
    await new Promise(r => setTimeout(r, 300));
  }
  return Buffer.alloc(0);
}
const rate = Number(process.argv[2] ?? '0.8');
for (const [i, line] of LINES.entries()) {
  const segs = splitForVoices(line).filter(s => s.text.replace(/[^\p{L}\p{N}]/gu, '').length >= 2);
  const parts: Buffer[] = [];
  for (const s of segs) parts.push(await say(s.text, s.lang === 'en' ? EN : AR, rate));
  const buf = Buffer.concat(parts);
  writeFileSync(`/tmp/e${rate}-${i + 1}.mp3`, buf);
  console.log('rate', rate, 'phase', i + 1, 'bytes', buf.length);
}
