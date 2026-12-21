import React, { useEffect, useRef, useState } from 'react';
import { Caption, Closing, FileCard, Header, Paragraph } from '@instinct/files';
import narr1 from './assets/narration-1.mp3';
import narr2 from './assets/narration-2.mp3';
import spriteUrl from './assets/heart-strip.png';
import scene from './scene.json';

type Step = { id: string; start: number; kind: string; text: string; note?: string; draw?: string; image?: string };
type Phase = { audio: string; durationMs: number; steps: Step[] };

const PHASES = scene.phases as Phase[];
const P1 = PHASES[0].durationMs;
const TOTAL = P1 + PHASES[1].durationMs;
const GATE = scene.gate;

function useTyped(text: string, elapsed: number, speed = 22) {
    if (elapsed <= 0) return '';
    const chars = Math.min(text.length, Math.floor(elapsed / speed));
    return text.slice(0, chars);
}

function BoardStep({ step, elapsed, visible }: { step: Step; elapsed: number; visible: boolean }) {
    const typed = useTyped(step.text, elapsed);
    if (!visible) return null;
    const done = elapsed > step.text.length * 22;
    if (step.kind === 'title') return <div className={`step step-title ${done ? 'done' : ''}`}>
        <div className="step-title">
            <span className="tx"><span className="t">{typed}<span className="caret" /></span></span>
            {step.note && done && <span className="note">{step.note}</span>}
        </div>
    </div>;
    if (step.kind === 'image') return <div className={`step step-image ${done ? 'done' : ''}`}>
        <div className="step-image">
            <span className="t">{typed}<span className="caret" /></span>
            <div className={`heart ${done ? 'in' : ''}`} role="img" aria-label="مقطع في قلب بشري">
                <img src={spriteUrl} alt="" />
            </div>
        </div>
    </div>;
    if (step.kind === 'figure' && (step as any).image) return <div className={`step step-figure ${done ? 'done' : ''}`}>
        <div className="figure-wrap">
            {(step as any).line && <div className="figure-line">{(step as any).line}</div>}
            <img src={(step as any).image} alt={(step as any).caption || ''} />
            {(step as any).caption && <div className="figure-cap">{(step as any).caption}</div>}
            {(step as any).source && <div className="figure-src">{(step as any).source}</div>}
        </div>
    </div>;
    if (step.kind === 'diagram' && DIAG) return <div className={`step step-diagram ${done ? 'done' : ''}`}>
        <Diagram d={DIAG} elapsed={elapsed} />
    </div>;
    return <div className={`step step-line ${done ? 'done' : ''}`}>
        <div className="step-line">
            <span className="tx">
                <span className="t">{typed}<span className="caret" /></span>
                {step.draw === 'arrow' && <svg className={`ink arrow ${done ? 'in' : ''}`} viewBox="0 0 24 20" aria-hidden="true"><path d="M21 3 C 16 9, 10 13, 5 16" /><path d="M11 18 L 5 16 L 9 10" /></svg>}
                {step.draw === 'underline' && <svg className={`ink underline ${done ? 'in' : ''}`} viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true"><path d="M3 8 C 45 3, 130 4, 197 7" /></svg>}
                {step.draw === 'box' && <span className={`ink box ${done ? 'in' : ''}`} />}
            </span>
        </div>
    </div>;
}


type Diag = { caption: string; viewBox: string; nodes: any[]; edges: any[]; blocks: any[] };
const DIAG = (scene as any).diagram as Diag | undefined;

function Diagram({ d, elapsed }: { d: Diag; elapsed: number }) {
    const on = (t: number) => elapsed > t;
    return <div className="diagram-wrap">
        <svg className="diagram" viewBox={d.viewBox} role="img" aria-label={d.caption}>
            <defs>
                <marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 9 5 L 0 9" fill="none" stroke="#0e6f5c" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </marker>
            </defs>
            {d.edges.map((e) => <g key={e.id} className={`dg-edge ${on(e.reveal) ? 'in' : ''}`}>
                <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} markerEnd="url(#ah)" />
                {e.label && <text className="dg-lbl" x={e.x1 + 26} y={(e.y1 + e.y2) / 2 + 4} textAnchor="start">{e.label}</text>}
            </g>)}
            {d.nodes.map((n) => <g key={n.id} className={`dg-node ${on(n.reveal) ? 'in' : ''}`}>
                <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="9" />
                <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 5} textAnchor="middle">{n.label}</text>
            </g>)}
            {d.blocks.map((b) => <g key={b.id} className={`dg-block ${on(b.reveal) ? 'in' : ''}`}>
                <line x1={b.x - 20} y1={b.y} x2={b.x + 20} y2={b.y} />
                <text x={b.x - 26} y={b.y + 4} textAnchor="end">{b.label}</text>
            </g>)}
        </svg>
        <div className="dg-cap">{d.caption}</div>
    </div>;
}

export function App() {
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [answer, setAnswer] = useState<typeof GATE.options[number] | null>(null);
    const a1 = useRef<HTMLAudioElement | null>(null);
    const a2 = useRef<HTMLAudioElement | null>(null);
    const raf = useRef<number | null>(null);
    const last = useRef<number | null>(null);
    const askedRef = useRef(false);

    const debugT = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('t') : null;
    // offline video renderer: puppeteer sets window.__t / window.__answer, no navigation per frame
    useEffect(() => {
        const p = new URLSearchParams(window.location.search);
        if (p.get('render') !== '1') return;
        let raf = 0;
        const loop = () => {
            const w = window as any;
            if (typeof w.__t === 'number') {
                setT(w.__t);
                setPlaying(false);
                setAnswer(w.__answer ? GATE.options.find((o: any) => o.id === w.__answer) ?? null : null);
            }
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, []);
    useEffect(() => { if (debugT) { setT(Number(debugT)); setPlaying(false); } }, []);

    useEffect(() => {
        if (!playing) { last.current = null; return; }
        const tick = (now: number) => {
            const prev = last.current ?? now;
            last.current = now;
            setT((current) => {
                const next = current + (now - prev);
                if (next >= TOTAL) { setPlaying(false); return TOTAL; }
                if (!askedRef.current && next >= P1 && answer === null) {
                    askedRef.current = true;
                    setPlaying(false);
                    return P1;
                }
                return next;
            });
            raf.current = requestAnimationFrame(tick);
        };
        raf.current = requestAnimationFrame(tick);
        return () => { if (raf.current) cancelAnimationFrame(raf.current); };
    }, [playing, answer]);

    useEffect(() => {
        const inSecond = t >= P1;
        const el = inSecond ? a2.current : a1.current;
        if (!el) return;
        if (playing) { void el.play().catch(() => {}); } else { el.pause(); }
    }, [playing, t >= P1]);

    const start = () => {
        askedRef.current = false;
        setAnswer(null);
        setT(0);
        if (a1.current) a1.current.currentTime = 0;
        if (a2.current) a2.current.currentTime = 0;
        setPlaying(true);
    };
    const pick = (o: typeof GATE.options[number]) => { setAnswer(o); setTimeout(() => setPlaying(true), 2200); };

    const showGate = t >= P1 && answer === null;
    const phaseIndex = t >= P1 ? 1 : 0;
    const renderIndex = showGate ? 0 : phaseIndex;
    const localT = renderIndex === 0 ? Math.min(t, P1 - 1) : t - P1;
    const steps = PHASES[renderIndex].steps;
    const visible = (i: number) => localT >= steps[i].start;
    const idle = !playing && t === 0;
    const anyVisible = steps.some((_, i) => visible(i)) && !idle;

    return <FileCard lang="ar" dir="rtl">
        <Header title={scene.title} fact={scene.factLine} factKnown intro="البورد بيترسم ويكتب مع الصوت خطوة بخطوة. الفيديو بيقف عند سؤال، وبعد ما تجاوب يكمل رسمه." />

        <div className="board-wrap">
            <div className="board">
                <div className="board-inner">
                    {steps.map((step, i) => <BoardStep
                        key={step.id}
                        step={step}
                        visible={idle ? i === 0 : visible(i)}
                        elapsed={idle && i === 0 ? step.text.length * 22 : localT - step.start}
                    />)}
                    {!anyVisible && <div className="board-idle">{idle ? 'اضغط «شغّل» والبورد هيبدأ يرسم مع الصوت' : ''}</div>}
                    {renderIndex === 1 && <div className="phase-badge">بعد الإجابة</div>}
                </div>
            </div>

            <div className="bar"><span style={{ width: `${Math.round((t / TOTAL) * 100)}%` }} /></div>
            <div className="controls">
                <button type="button" onClick={() => (playing ? setPlaying(false) : (t >= TOTAL ? start() : setPlaying(true)))}>
                    {playing ? 'وقّف' : t >= TOTAL ? 'من الأول' : 'شغّل'}
                </button>
                <button type="button" className="ghost" onClick={start}>من الأول</button>
                <span className="time">{Math.round(t / 1000)} / {Math.round(TOTAL / 1000)} ث</span>
            </div>
        </div>

        {showGate && <div className="gate">
            <h2>{GATE.question}</h2>
            <p className="hint">{GATE.hint}</p>
            {GATE.options.map((o) => <button key={o.id} type="button" className="opt" onClick={() => pick(o)}>
                <b>{o.id === 'a' ? 'أ' : o.id === 'b' ? 'ب' : 'ج'}</b><span>{o.text}</span>
            </button>)}
        </div>}

        {answer && <div className={`feedback ${answer.correct ? 'ok' : 'no'}`}>
            <b>{answer.correct ? 'صح.' : 'لأ.'}</b> {answer.correct ? GATE.feedbackRight : GATE.feedbackWrong}
        </div>}

        <audio ref={a1} src={narr1} preload="auto" />
        <audio ref={a2} src={narr2} preload="auto" />

        <Paragraph>كل سطر بيظهر على البورد في اللحظة اللي الصوت بيقولها، والرسمة بتكمّل السطر. القلب بيظهر جوّه الرسم، مش لوحده.</Paragraph>

        <div className="src-card">
            <div className="src-label">السطر اللي البورد مبني عليه</div>
            <blockquote dir="ltr" lang="en">"{scene.source.quote}"</blockquote>
            <div className="src-meta">{scene.source.label}</div>
        </div>

        <Caption>بورد متولّد من محاضرة CVS-L22 — صوت Gemini</Caption>

        <Closing>
            موديل القلب: {scene.credits.author}، رخصة {scene.credits.licence}، من ويكيميديا كومنز، File:CG heart 2.gif — {scene.credits.sourceUrl} — ومحوّل لشرايط فريمات بنفس الرخصة ({scene.credits.licenceUrl}).
        </Closing>
    </FileCard>;
}
