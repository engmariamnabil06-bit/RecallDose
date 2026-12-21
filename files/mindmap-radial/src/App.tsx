import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Caption, Closing, FileCard, Header } from '@instinct/files';
import map from './map.json';

type Branch = { heading: string; body: string; tags?: string[]; drugs?: string[]; excerpt: string; lines?: [number, number] };

type Path = { d: string; key: string };

export function App() {
    const branches = map.branches as Branch[];
    const [openSrc, setOpenSrc] = useState<number | null>(null);
    const wrap = useRef<HTMLDivElement | null>(null);
    const centre = useRef<HTMLDivElement | null>(null);
    const cards = useRef<(HTMLDivElement | null)[]>([]);
    const [paths, setPaths] = useState<Path[]>([]);
    const [size, setSize] = useState({ w: 0, h: 0 });

    const draw = useCallback(() => {
        const box = wrap.current?.getBoundingClientRect();
        const hub = centre.current?.getBoundingClientRect();
        if (!box || !hub) return;
        const cx = hub.left - box.left + hub.width / 2;
        const cy = hub.top - box.top + hub.height / 2;
        const next: Path[] = [];
        cards.current.forEach((el, i) => {
            if (!el) return;
            const r = el.getBoundingClientRect();
            const left = r.left - box.left;
            const top = r.top - box.top;
            const isLeft = left + r.width / 2 < cx;
            const stacked = top > hub.top - box.top + hub.height;
            let ex: number;
            let ey: number;
            if (stacked) {
                ex = left + r.width / 2;
                ey = top;
            } else {
                ex = isLeft ? left + r.width : left;
                ey = top + r.height / 2;
            }
            const side = i % 2 === 0 ? -1 : 1;
            const bow = Math.min(70, (box.width || 360) * 0.2);
            const c1x = stacked ? cx : (cx + ex) / 2;
            const c1y = stacked ? cy + (ey - cy) * 0.5 : cy;
            const c2x = stacked ? cx : (cx + ex) / 2;
            next.push({ key: `p${i}`, d: `M ${cx} ${cy} C ${c1x} ${c1y}, ${c2x} ${ey}, ${ex} ${ey}` });
        });
        setPaths(next);
        setSize({ w: box.width, h: box.height });
    }, []);

    useLayoutEffect(() => { draw(); }, [draw, openSrc]);
    useEffect(() => {
        const onResize = () => draw();
        window.addEventListener('resize', onResize);
        const t = setTimeout(draw, 300);
        return () => { window.removeEventListener('resize', onResize); clearTimeout(t); };
    }, [draw]);

    return <FileCard lang="ar" dir="rtl">
        <Header title={map.title} fact="خطة ذهنية من محاضرة CVS-L22" factKnown intro="المركز في النص والفروع حواليه. كل فرع سؤال وإجابته القصيرة، وتحت كل فرع زر يفتح السطور اللي الفرع اتبنى عليها." />

        <div className="map-shell" ref={wrap}>
            <svg className="wires" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden>
                {paths.map((p) => <path key={p.key} d={p.d} />)}
            </svg>

            <div className="hub" ref={centre}>
                <span className="hub-ar">{map.center}</span>
                {map.centerEn && map.centerEn.toLowerCase() !== map.center.toLowerCase() && <span className="hub-en" dir="ltr">{map.centerEn}</span>}
            </div>

            <div className="col col-start">
                {branches.slice(0, 3).map((b, i) => <Card key={b.heading} branch={b} index={i} openSrc={openSrc} setOpenSrc={setOpenSrc} refCb={(el) => { cards.current[i] = el; }} />)}
            </div>
            <div className="col col-end">
                {branches.slice(3, 6).map((b, i) => <Card key={b.heading} branch={b} index={i + 3} openSrc={openSrc} setOpenSrc={setOpenSrc} refCb={(el) => { cards.current[i + 3] = el; }} />)}
            </div>
        </div>

        <Caption>خطة ذهنية متولّدة بالذكاء الاصطناعي من محاضرة CVS-L22 Pharmacology، واتأكدت ضد المحاضرة الأصلية</Caption>

        <Closing>كل فرع في الخريطة مربوط بسطور من المحاضرة، وزر «السطور» تحت كل فرع بيعرضها. المركز والفروع والأسئلة والأدوية كلها اتولّدت من نص المحاضرة.</Closing>
    </FileCard>;
}

function Card({ branch, index, openSrc, setOpenSrc, refCb }: {
    branch: Branch;
    index: number;
    openSrc: number | null;
    setOpenSrc: (n: number | null) => void;
    refCb: (el: HTMLDivElement | null) => void;
}) {
    const open = openSrc === index;
    return <div className={`node ${open ? 'open' : ''}`} ref={refCb}>
        <h3>{branch.heading}</h3>
        <p>{branch.body}</p>
        {!!branch.drugs?.length && <div className="chips">
            {branch.drugs.map((d) => <span key={d} className="chip" dir="ltr">{d}</span>)}
        </div>}
        <button type="button" className="src-toggle" onClick={() => setOpenSrc(open ? null : index)} aria-expanded={open}>
            {open ? 'اقفل السطور' : 'السطور'}
        </button>
        {open && <blockquote dir="ltr" lang="en">
            {branch.excerpt}
            {branch.lines && <span className="lines">L{branch.lines[0]}–{branch.lines[1]}</span>}
        </blockquote>}
    </div>;
}
