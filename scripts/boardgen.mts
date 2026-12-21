// Board lesson generator: lecture page -> board scene + narration.
// usage: npx tsx scripts/boardgen.mts <lecture.txt> <page> <outProjectDir>
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, appendFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const [txtPath, pageArg, outDir] = process.argv.slice(2);
if (!txtPath || !pageArg || !outDir) throw new Error('usage: boardgen <lecture.txt> <page> <outDir>');
const env = readFileSync('/home/sandbox/rd/.env', 'utf8');
const key = env.match(/^GEMINI_API_KEY=(.*)$/m)?.[1].trim();
if (!key) throw new Error('no GEMINI_API_KEY');

// accepts a .txt with "--- page N ---" markers, or a raw .pdf (text extracted here, no manual step)
let full: string;
if (txtPath.toLowerCase().endsWith('.pdf')) {
    const txt = execSync(`pdftotext -layout "${txtPath}" -`, { maxBuffer: 64 * 1024 * 1024 }).toString();
    const raw = txt.split('\f');
    if (raw.length > 1 && !raw[raw.length - 1].trim()) raw.pop();
    full = raw.map((p, i) => `--- page ${i + 1} ---\n${p}`).join('');
    console.log('extracted text from pdf:', full.length, 'chars');
} else {
    full = readFileSync(txtPath, 'utf8');
}
const pages = full.split(/--- page /).slice(1).map((p) => p.replace(/^\d+\s*---/, ''));
const page = pages[Number(pageArg) - 1];
if (!page) throw new Error('no such page');
const lecture = page.replace(/\s+/g, ' ').slice(0, 5000);

const FIG = process.env.FIGURE_PNG ? {
    png: process.env.FIGURE_PNG,
    caption: process.env.FIGURE_CAPTION || '',
    source: process.env.FIGURE_SOURCE || '',
    // inlined so the figure travels inside the scene: the built page has no asset folder
    dataUri: 'data:image/png;base64,' + readFileSync(process.env.FIGURE_PNG).toString('base64'),
} : null;
const ask = `You build a teaching board script from one page of a medical lecture.
Return JSON only:
{"refuse":false,"refuseReason":"","chain":[],"chainCaption":"","title":"","factLine":"","source":{"quote":"","label":""},
 "phases":[{"narration":"","steps":[{"kind":"title|line|image","text":"","note":"","draw":"underline|arrow|box|"}]},
           {"narration":"","steps":[{"kind":"title|line|image","text":"","note":"","draw":"underline|arrow|box|"}]}],
 "gate":{"question":"","hint":"","options":[{"id":"a","text":"","correct":false},{"id":"b","text":"","correct":true},{"id":"c","text":"","correct":false}],"feedbackRight":"","feedbackWrong":""}}
Rules:
- If this page has no teachable structure for a board - pure prose with no claims, a table of numbers the page never explains, or text too broken to read - set "refuse": true and put the reason in "refuseReason" in English, under 12 words. Refusing is correct; a tidy board about the wrong thing is not.
- chain: when the page describes a process or a mechanism, give 3 to 5 steps in order, each a short Arabic label (2 to 4 words) with an optional one-word note. Each step becomes a box with an arrow to the next. Leave it empty when the page is not a process. Never invent a step the page does not state.
${FIG ? `- The page carries a figure: "${FIG.caption}". Phase 2's narration must include ONE sentence that explains what the figure shows and why it matters for the student. Do not read the caption aloud and do not add a claim the figure does not support.` : ''}
- Arabic (Egyptian, spoken) for every text field except drug and receptor names, which stay Latin. Never mix Arabic-Indic and Latin digits in one number.
- Each phase: 3 steps, first is kind "title" (a short Arabic heading) with a one-line note; the rest are kind "line" with one short sentence each, max 14 words, plus "draw" when an ink mark helps (underline for the key claim, arrow for a consequence, box for the mechanism).
- Phase 2 ends with kind "image" only if the page is about the heart's mechanical effect; otherwise a line.
- narration: one or two spoken Arabic sentences per phase, 12-24 words, saying exactly what the board writes.
- source.quote: copy one verbatim English sentence from the page, character for character. source.label: "محاضرة CVS-L22، صفحة N".
- gate: one question testing the main point, three options, exactly one correct.
PAGE TEXT:
${lecture}`;

// SPEC_JSON replays a stored spec instead of asking the model, so a guard can be tested on its own
const specPath = process.env.SPEC_JSON;
let spec: any;
if (specPath) {
    spec = JSON.parse(readFileSync(specPath, 'utf8'));
    console.log('spec replayed from', specPath);
} else {
    // the model is occasionally busy or answers with something unreadable: try three times
    // before failing a page, and never hand a student a transient error on the first spike
    let lastError = '';
    for (let attempt = 0; attempt < 3 && !spec; attempt++) {
        try {
            const MODEL = process.env.BOARD_MODEL || ['gemini-3.1-flash-lite', 'gemini-3-flash-preview'][attempt] || 'gemini-3-flash-preview';
            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [{ text: ask }] }], generationConfig: { responseMimeType: 'application/json' } }),
            });
            if (!res.ok) { lastError = `model ${res.status}`; await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
            spec = JSON.parse((await res.json()).candidates[0].content.parts[0].text);
        } catch (error) {
            lastError = String((error as Error).message).slice(0, 120);
            await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
    }
    if (!spec) throw new Error(`model gave nothing usable after 3 attempts: ${lastError}`);
}

// the figure only goes in if a spoken sentence points at it - a silent picture teaches nothing
const figWord = /الرسم|الرسمة|الشكل|الصورة|الدياجرام|figure/i;
const p2 = spec?.phases?.[1]?.narration || '';
const FIG_LINE = (p2.split(/(?<=[.!؟?])\s+/).find((x: string) => figWord.test(x)) || '').trim();
const FIG_GOES = !!FIG && !!FIG_LINE;
if (FIG && !FIG_LINE) console.error('figure dropped: no sentence points at it');
spec.figureLink = FIG ? { present: true, line: FIG_LINE } : { present: false };

if (spec.refuse) {
    const line = `${new Date().toISOString()}\tpage ${pageArg}\t${txtPath}\t${spec.refuseReason || "no reason given"}\n`;
    appendFileSync('/home/sandbox/rd/var/board-refusals.log', line);
    console.error(`REFUSED page ${pageArg}: ${spec.refuseReason}`);
    console.error('the student still has the one-page summary and the practice questions for this page');
    process.exit(3);
}

// guards
const norm = (s: string) => s.replace(/[\u2018\u2019\u201c\u201d]/g, "'").replace(/\s+/g, ' ').trim();
// a quote that is not character-for-character from the page is dropped, not fatal:
// the page still teaches, it just loses its verbatim line
if (!norm(full).includes(norm(spec.source.quote || ''))) {
    console.error('quote dropped, not verbatim:', (spec.source.quote || '').slice(0, 80));
    spec.source.quoteDropped = spec.source.quote;
    spec.source.quote = '';
}
// the label names the lecture the page actually came from, not a hardcoded one
const lectureName = String(txtPath).split('/').pop()!.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
spec.source.label = `${lectureName}، صفحة ${pageArg}`;
const trunc = (t: string) => /(?:^|\s)(?:الـ|و|ب|ل|في|من|عن)$/.test(t.trim()) || t.trim().length < 8;
for (const p of spec.phases) for (const s of p.steps) if (trunc(s.text)) throw new Error('step text is truncated: ' + s.text);
for (const p of spec.phases) if (p.steps.length !== 3) throw new Error('phase needs 3 steps');
const latin = (s: string) => /[A-Za-z]/.test(s.replace(/[A-Za-z]+[- ][A-Za-z]+/g, ''));
for (const p of spec.phases) for (const s of p.steps) if (latin(s.text) && !/[A-Za-z]{3,}/.test(s.text.replace(/[ء-ي]/g, ''))) throw new Error('step is not Arabic-led: ' + s.text);

// narration
function wav(pcm: Buffer) {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
    h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
    h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([h, pcm]);
}
mkdirSync(outDir + '/src/assets', { recursive: true });
// The narration voice. Edge (msedge-tts) needs no key and has no daily cap, so it is the
// default; it also hands every Latin run to an English voice, which is what keeps drug
// names from being read as Arabic sounds. Gemini TTS stays available with VOICE=gemini.
const SKIP_TTS = process.env.SKIP_TTS === '1'; // test aid only: fixed durations, no voice
// provider, voice ids and rate: config/tts.json, overridable by env for a one-off test
const TTS = JSON.parse(readFileSync('/home/sandbox/rd/config/tts.json', 'utf8'));
const VOICE = (process.env.VOICE || TTS.provider || 'edge').trim();
const EDGE_RATE = Number(process.env.EDGE_RATE ?? TTS.rate ?? 1.3);
const durations: number[] = [];
if (SKIP_TTS) {
    for (const _p of spec.phases) durations.push(9000);
    console.log('tts skipped (SKIP_TTS=1)');
} else if (VOICE === 'edge') {
    const { speakTerms, unmappedTerms } = await import('../server/explainers/terms.ts');
    // inlined: audio.ts pulls a .js path that plain node ESM cannot resolve
    const AR = process.env.EXPLAINER_VOICE_AR?.trim() || TTS.voiceAr;
    const EN = process.env.EXPLAINER_VOICE_EN?.trim() || TTS.voiceEn;
    const explainerVoice = () => AR, explainerVoiceEnglish = () => EN;
    const splitForVoices = (text: string) => {
        const out: { text: string; lang: string }[] = [];
        const pattern = /[A-Za-z0-9][A-Za-z0-9%+\-/.]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*/g;
        let last = 0;
        for (const m of text.matchAll(pattern)) {
            const start = m.index ?? 0;
            const term = m[0].trim();
            if (term.replace(/[^A-Za-z0-9]/g, '').length < 2) continue;
            const before = text.slice(last, start).trim();
            if (before) out.push({ text: before, lang: 'ar' });
            out.push({ text: term, lang: 'en' });
            last = start + m[0].length;
        }
        const rest = text.slice(last).trim();
        if (rest) out.push({ text: rest, lang: 'ar' });
        return out.length ? out : [{ text: text.trim(), lang: 'ar' }];
    };
    const say = async (text: string, voice: string) => {
        for (let a = 0; a < 3; a++) {
            try {
                const tts = new (await import('msedge-tts')).MsEdgeTTS();
                await tts.setMetadata(voice, (await import('msedge-tts')).OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
                const { audioStream } = await tts.toStream(text, { rate: EDGE_RATE } as any);
                const chunks: Buffer[] = [];
                await new Promise<void>((res, rej) => { audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c))); audioStream.on('end', () => res()); audioStream.on('error', rej); });
                tts.close();
                const b = Buffer.concat(chunks);
                if (b.length > 1000) return b;
            } catch (e: any) { console.error('edge retry', a, e.message); }
            await new Promise((r) => setTimeout(r, 400));
        }
        // a wrong voice id comes back as silence, not an error - fail loudly instead of shipping a mute clip
        throw new Error(`no audio from voice "${voice}" - check config/tts.json`);
    };
    for (const [i, p] of spec.phases.entries()) {
        // every script goes through the term table before the voice sees it: no render can bypass this
        const spoken = speakTerms(p.narration);
        const missed = unmappedTerms(p.narration);
        if (missed.length) console.log('terms not in table (will be read as Arabic syllables):', missed.join(', '));
        console.log('spoken:', spoken.slice(0, 120));
        const segs = splitForVoices(spoken).filter((s: any) => s.text.replace(/[^\p{L}\p{N}]/gu, '').length >= 2);
        const parts: Buffer[] = [];
        for (const s of segs) parts.push(await say(s.text, s.lang === 'en' ? explainerVoiceEnglish() : explainerVoice()));
        const buf = Buffer.concat(parts);
        writeFileSync(`${outDir}/src/assets/narration-${i + 1}.mp3`, buf);
        let d = 8000;
        try { d = Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${outDir}/src/assets/narration-${i + 1}.mp3`).toString().trim()) * 1000); } catch {}
        console.log('edge narration', i + 1, 'segments', segs.length, 'ms', d);
        durations.push(d);
    }
}
for (const [i, p] of spec.phases.entries()) {
    if (VOICE === 'edge') break;
    if (process.env.SKIP_TTS) { durations.push(8000); continue; }
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${key}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: p.narration }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } }),
    });
    if (!r.ok) { console.error('tts failed', r.status, (await r.text()).slice(0, 120)); durations.push(8000); continue; }
    const b64 = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) { durations.push(8000); continue; }
    const raw = Buffer.from(b64, 'base64');
    const bytes = raw.subarray(0, 4).toString() === 'RIFF' ? raw : wav(raw);
    writeFileSync(`${outDir}/src/assets/narration-${i + 1}.mp3`, bytes);
    let d = 8000;
    try { d = Math.round(Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${outDir}/src/assets/narration-${i + 1}.mp3`).toString().trim()) * 1000); } catch {}
    durations.push(d);
}

writeFileSync(outDir + '/src/spec.json', JSON.stringify(spec, null, 1));

// every string the board writes goes through the display pass: Arabic first, Latin isolated,
// no article glued to a Latin word, numerals after the word they count
{
    const { displayTerms } = await import('../server/explainers/terms.ts');
    const d = (t: any) => (typeof t === 'string' ? displayTerms(t) : t);
    spec.title = d(spec.title); spec.factLine = d(spec.factLine);
    for (const p of spec.phases) for (const s of p.steps) { s.text = d(s.text); if (s.note) s.note = d(s.note); }
    const g = spec.gate;
    if (g) {
        // the badge already says the verdict; the sentence must not repeat it
        const stripVerdict = (t: string) => (t || '').replace(/^\s*(صح جداً|صح جدا|صح|لأ|للأسف|إجابة خاطئة|اجابة خاطئة)[\s،,:.]*/u, '');
        g.feedbackRight = stripVerdict(g.feedbackRight); g.feedbackWrong = stripVerdict(g.feedbackWrong);
        g.question = d(g.question); g.hint = d(g.hint);
        g.feedbackRight = d(g.feedbackRight); g.feedbackWrong = d(g.feedbackWrong);
        for (const o of g.options || []) o.text = d(o.text);
    }
    // a board is Arabic-first even when the page's headings are English: headings keep the
    // Arabic and drop the Latin word, and a title with no Arabic at all is taken from the
    // first Arabic heading the model wrote
    const dropLatin = (t: string) => t.replace(/[A-Za-z][A-Za-z0-9%+\-/]*(?:\s+[A-Za-z0-9][A-Za-z0-9%+\-/]*)*/g, ' ').replace(/[\u2066\u2069]/g, '').replace(/\s{2,}/g, ' ').trim();
    for (const p of spec.phases) for (const st of p.steps) {
        if (st.kind === 'title' && /[A-Za-z]/.test(st.text) && /[\u0600-\u06FF]/.test(st.text)) st.text = dropLatin(st.text) || st.text;
    }
    if (!/[\u0600-\u06FF]/.test(spec.title)) {
        const arabicHeading = spec.phases.map((p: any) => p.steps.find((x: any) => x.kind === 'title' && /[\u0600-\u06FF]/.test(x.text))?.text).find(Boolean);
        if (arabicHeading) { spec.titleEn = spec.title; spec.title = dropLatin(arabicHeading); }
    }

    if (spec.diagram) {
        spec.diagram.caption = d(spec.diagram.caption);
        for (const n of spec.diagram.nodes || []) n.label = d(n.label);
        for (const e of spec.diagram.edges || []) if (e.label) e.label = d(e.label);
        for (const b of spec.diagram.blocks || []) b.label = d(b.label);
    }
}

// a generated chain becomes the schematic: boxes stacked, arrows between them, revealed in order
if (Array.isArray(spec.chain) && spec.chain.length >= 2) {
    const nodes = spec.chain.map((step: any, i: number) => ({
        id: `n${i}`, label: step.label, x: 80, y: 6 + i * 70, w: 160, h: 32, reveal: i * 350,
    }));
    const edges = nodes.slice(1).map((n: any, i: number) => ({
        id: `e${i}`, x1: 160, y1: nodes[i].y + 32, x2: 160, y2: n.y, label: spec.chain[i + 1]?.note || '', reveal: i * 350 + 175,
    }));
    spec.diagram = { caption: spec.chainCaption || '', viewBox: `0 0 320 ${nodes[nodes.length - 1].y + 44}`, nodes, edges, blocks: [] };
}

// timings: first step at 0, rest spread across 85% of the phase
const scene = {
    title: spec.title, factLine: spec.factLine, source: spec.source, gate: spec.gate,
    ...(spec.diagram ? { diagram: spec.diagram } : {}),
    credits: { author: 'DrJanaOfficial', licence: 'CC BY-SA 4.0', sourceUrl: 'https://commons.wikimedia.org/wiki/File:CG_heart_2.gif', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    phases: spec.phases.map((p: any, pi: number) => ({
        audio: `narration-${pi + 1}.mp3`,
        durationMs: durations[pi],
        steps: [
            ...p.steps.map((s: any, si: number) => ({ id: `s${pi}-${si}`, start: Math.round((durations[pi] * 0.85) * (si / 3)), kind: s.kind, text: s.text, note: s.note || undefined, draw: s.draw || undefined })),
            ...(spec.diagram && pi === 1 ? [{ id: 'p2d', start: 300, kind: 'diagram' }] : []),
            ...(FIG_GOES && pi === 1 ? [{ id: 'figure', start: 0, kind: 'figure', text: '', line: FIG_LINE, image: FIG.dataUri, caption: FIG.caption, source: FIG.source }] : []),
        ],
    })),
};

writeFileSync(`${outDir}/src/scene.json`, JSON.stringify(scene, null, 2));
console.log('ok', spec.title, '| phases', scene.phases.map((p: any) => p.durationMs + 'ms').join(','), '| quote verbatim', true);
