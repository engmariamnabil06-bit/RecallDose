// Figure extractor: a lecture page -> the page's own figure, cropped, or a plain "no figure".
// usage: npx tsx scripts/figure.mts <lecture.pdf> <page> <outDir>
// One vision call per page. It never invents a figure: if the page has none, it says so.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const [pdf, pageArg, outDir] = process.argv.slice(2);
if (!pdf || !pageArg || !outDir) throw new Error('usage: figure <pdf> <page> <outDir>');
const page = Number(pageArg);
const key = readFileSync('/home/sandbox/rd/.env', 'utf8').match(/^GEMINI_API_KEY=(.*)$/m)?.[1].trim();
if (!key) throw new Error('no GEMINI_API_KEY');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const png = `${outDir}/page-${page}.png`;
if (pdf.toLowerCase().endsWith('.png')) execSync(`cp "${pdf}" ${png}`);
else execSync(`pdftoppm -f ${page} -l ${page} -r 110 -png -singlefile "${pdf}" ${outDir}/page-${page}`);
const b64 = readFileSync(png).toString('base64');

const dims0 = execSync(`ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 ${png}`).toString().trim().split(',');
const prompt = `This is page ${page} of a medical pharmacology lecture. The image is ${dims0[0]} pixels wide and ${dims0[1]} pixels high.
Decide whether the page contains a DIAGRAM or FIGURE or PICTURE (a drawing, chart, pathway, anatomical illustration or table image) as opposed to only text, headings and bullet points.
Return strict JSON:
{"hasFigure": true|false, "bbox": [x0,y0,x1,y1], "caption_ar": "...", "kind": "diagram|chart|anatomy|table|photo"}
Rules:
- bbox is [x0,y0,x1,y1] in PIXELS of this image, origin top-left, and must tightly contain the figure only.
- If the page has only text, set hasFigure false and bbox [0,0,0,0].
- caption_ar is one short Arabic line naming what the figure shows, taken from the page's own words. Never describe anything the page does not show.`;

const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: 'image/png', data: b64 } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
});
if (!r.ok) { console.error('vision failed', r.status, (await r.text()).slice(0, 160)); process.exit(1); }
const text = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
let spec: any;
try { spec = JSON.parse(text); } catch { console.error('bad json', text.slice(0, 200)); process.exit(1); }
writeFileSync(`${outDir}/figure-${page}.json`, JSON.stringify({ page, ...spec }, null, 1));

if (!spec.hasFigure) { console.log(`page ${page}: no figure`); process.exit(0); }
let [x0, y0, x1, y1] = spec.bbox.map(Number);
const dims = execSync(`ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 ${png}`).toString().trim().split(',');
const W = Number(dims[0]), H = Number(dims[1]);
// the model may answer in fractions (0-1) or in page pixels; accept both
if (Math.max(x0, y0, x1, y1) > 1.5) { x0 /= W; y0 /= H; x1 /= W; y1 /= H; }
x0 = Math.min(Math.max(x0, 0), 1); y0 = Math.min(Math.max(y0, 0), 1);
x1 = Math.min(Math.max(x1, 0), 1); y1 = Math.min(Math.max(y1, 0), 1);
if (x1 - x0 < 0.02 || y1 - y0 < 0.02) { console.log(`page ${page}: bbox too small, ignored`); process.exit(0); }
const w = Math.max(8, Math.round((x1 - x0) * W)), h = Math.max(8, Math.round((y1 - y0) * H));
const x = Math.max(0, Math.round(x0 * W)), y = Math.max(0, Math.round(y0 * H));
execSync(`ffmpeg -y -loglevel error -i ${png} -vf "crop=${w}:${h}:${x}:${y}" ${outDir}/figure-${page}.png`);
console.log(`page ${page}: figure ${w}x${h} at ${x},${y} | ${spec.kind} | ${spec.caption_ar}`);
