import React, { useState } from 'react';
import { Caption, Closing, FileCard, Header, Paragraph } from '@instinct/files';
import data from './cards.json';

type Card = { nameEn: string; nameAr: string; classEn: string; classAr: string; usesAr: string[]; sideAr: string[]; memoryAr: string; quote: string };
const CARDS = data.cards as Card[];

export function App() {
    const [i, setI] = useState(0);
    const [flipped, setFlipped] = useState(false);
    const c = CARDS[i];
    const go = (d: number) => { setFlipped(false); setI((p) => (p + d + CARDS.length) % CARDS.length); };
    return <FileCard lang="ar" dir="rtl">
        <Header title="تبسيط الأدوية" fact="من محاضرة CVS-L22" factKnown
            intro="كارت لكل دواء: اسمه وتصنيفه، استخداماته، أعراضه الجانبية، وجملة تثبّتها. الـAI هو اللي كتب المحتوى من المحاضرة." />

        <div className="deck">
            <div className={`flip ${flipped ? 'on' : ''}`}>
                <button type="button" className="face front" onClick={() => setFlipped(true)} aria-label={`${c.nameAr}، اضغط لعرض التفاصيل`}>
                    <span className="cls" dir="auto">{c.classAr} <span className="en" dir="ltr">{c.classEn}</span></span>
                    <span className="nm" dir="auto">{c.nameAr}</span>
                    <span className="en big" dir="ltr">{c.nameEn}</span>
                    <span className="hint">اضغط الكارت</span>
                </button>
                <div className="face back">
                    <div className="row"><b>الاستخدامات</b><ul>{c.usesAr.map((u) => <li key={u}>{u}</li>)}</ul></div>
                    <div className="row"><b>الأعراض الجانبية</b><ul>{c.sideAr.map((s) => <li key={s}>{s}</li>)}</ul></div>
                    <div className="mem"><b>جملة تثبيت</b> {c.memoryAr}</div>
                    <button type="button" className="back-btn" onClick={() => setFlipped(false)}>رجوع</button>
                </div>
            </div>
            <div className="ctrl">
                <button type="button" onClick={() => go(-1)}>السابق</button>
                <span className="count" dir="ltr">{i + 1} / {CARDS.length}</span>
                <button type="button" onClick={() => go(1)}>التالي</button>
            </div>
        </div>

        <div className="src"><b>السطر اللي الكارت مبني عليه</b><blockquote dir="ltr" lang="en">"{c.quote}"</blockquote></div>
        <Paragraph>الاسم والتصنيف والاستخدامات والأعراض كلها متولّدة من نص المحاضرة، وجملة التثبيت وسيلة حفظ مش معلومة من المحاضرة.</Paragraph>
        <Caption>كروت متولّدة من محاضرة CVS-L22 — الـAI كتب المحتوى</Caption>
        <Closing>المحتوى متولّد من نص المحاضرة ومطابَق عليها؛ جملة التثبيت وسيلة حفظ.</Closing>
    </FileCard>;
}
