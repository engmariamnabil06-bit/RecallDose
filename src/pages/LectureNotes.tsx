import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileAudio, Link2, Loader2, Trash2, Upload } from "lucide-react";
import { apiUrl } from "../lib/api";
import AppMast from "../components/AppMast";
import LectureMap, { type LectureMap as MapData } from "../components/LectureMap";
import AppRail from "../components/AppRail";
import "./lecture-notes.css";

/**
 * The page where a student drops a lecture and reads the note that comes back.
 *
 * Two entry points, one result: a file from their phone, or a link they paste. A
 * link that cannot be fetched is refused here, in Arabic, with what to do instead,
 * so nobody waits two minutes for a job that was never going to work. While the
 * note is being written the page shows which stage it is in, because a lecture
 * takes minutes and a blank screen reads as broken.
 */

type NoteSummary = {
  id: string;
  title: string;
  status: "queued" | "transcribing" | "structuring" | "ready" | "failed";
  sourceKind: "upload" | "link";
  createdAt: string;
  sections: number;
  figures: number;
};

type NotePoint = { text: string; at: number; quote: string };
type NoteTerm = { term: string; meaning: string; arabic: string; at: number };
type NoteFigure = { at: number; caption: string; storageKey: string; width: number; height: number };
type NoteSection = { heading: string; arabicHeading: string; at: number; points: NotePoint[]; terms: NoteTerm[]; figures: NoteFigure[] };
type NoteQuestion = { stem: string; answer: string; at: number; quote: string };
type NoteGap = { from: number; to: number; reason: string };
type PracticalItem = { prompt: string; answer: string; at: number; quote: string };
type FullNote = {
  locked?: boolean;
  title: string;
  sections: NoteSection[];
  questions: NoteQuestion[];
  practical: PracticalItem[];
  gaps: NoteGap[];
  durationSeconds: number;
  transcriber: string;
  dropped: number;
  createdAt: string;
};

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
const hasArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

export default function LectureNotes() {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [note, setNote] = useState<FullNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [budget, setBudget] = useState<{ limitMinutes: number; usedMinutes: number; remainingMinutes: number } | null>(null);
  const [map, setMap] = useState<MapData | null>(null);
  const [fullNotes, setFullNotes] = useState(true);

  const load = async () => {
    const response = await fetch(apiUrl("/api/lecture-notes"), { credentials: "include" });
    if (!response.ok) return;
    const payload = await response.json();
    setNotes(payload.notes ?? []);
    setBudget(payload.budget ?? null);
  };

  useEffect(() => {
    void load();
  }, []);

  // A note is written in the background; the page asks again until it is ready.
  useEffect(() => {
    if (!openId) return;
    let stop = false;
    const poll = async () => {
      const response = await fetch(apiUrl(`/api/lecture-notes/${openId}`), { credentials: "include" });
      if (response.ok && !stop) {
        const payload = await response.json();
        setNote(payload.note ?? null);
        setMap(payload.map ?? null);
        setFullNotes(payload.fullNotes !== false);
        setError(payload.error ?? "");
        if (payload.status === "ready" || payload.status === "failed") return;
      }
      if (!stop) window.setTimeout(poll, 4000);
    };
    void poll();
    return () => {
      stop = true;
    };
  }, [openId]);

  const startLink = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch(apiUrl("/api/lecture-notes/link"), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: link, title }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "اللينك مش هينفع نجيبه منه. نزّلي المحاضرة وارفعيها كملف.");
        return;
      }
      setLink("");
      setTitle("");
      await load();
      setOpenId(payload.id);
    } finally {
      setBusy(false);
    }
  };

  const startUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      if (title) body.append("title", title);
      const response = await fetch(apiUrl("/api/lecture-notes/upload"), { method: "POST", credentials: "include", body });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "الملف مش هينفع. ارفعي فيديو أو صوت للمحاضرة.");
        return;
      }
      setTitle("");
      await load();
      setOpenId(payload.id);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    await fetch(apiUrl(`/api/lecture-notes/${id}`), { method: "DELETE", credentials: "include" });
    if (openId === id) {
      setOpenId(null);
      setNote(null);
    }
    await load();
  };

  return (
    <div className="ln-page" dir="rtl">
      <AppMast />
      <div className="ln-shell">
        <AppRail />
        <main className="ln-main">
          <header className="ln-head">
            <h1>محاضرة → مذكرة</h1>
            <p>ارفعي تسجيل المحاضرة أو حطي لينك مباشر للملف، وهتلاقي مذكرة مرتبة: العناوين بترتيب الدكتور، النقط اللي قالها، المصطلحات بالإنجليزي وشرحها بالعربي، والشغل اللي على السبورة في مكانه.</p>
          </header>

          {budget ? (
            <p className="ln-budget">
              فاضلك <b>{budget.remainingMinutes}</b> دقيقة صوت جديدة من {budget.limitMinutes} الأسبوع ده.
              المحاضرة اللي موجودة عندنا بالفعل مش بتتحسب عليك.
            </p>
          ) : null}

          <div className="ln-entry">
            <label className={`ln-drop ${busy ? "is-busy" : ""}`}>
              <input type="file" accept="audio/*,video/*" onChange={startUpload} disabled={busy} />
              {busy ? <Loader2 className="spin" size={18} /> : <Upload size={18} />}
              <span>ارفعي ملف المحاضرة</span>
              <small>mp4 · mp3 · m4a · wav · webm — حتى 700 ميجا</small>
            </label>

            <form className="ln-link" onSubmit={startLink}>
              <div className="ln-link-row">
                <Link2 size={18} />
                <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://…/lecture.mp4" dir="ltr" />
              </div>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="اسم المحاضرة (اختياري)" />
              <button type="submit" disabled={busy || link.trim().length === 0}>
                {busy ? <Loader2 className="spin" size={16} /> : <FileAudio size={16} />} اعملي المذكرة
              </button>
              <p className="ln-hint">لينكات يوتيوب وفيسبوك مش مسموح نسحب منها الصوت. نزّلي المحاضرة عندك وارفعيها، أو حطي لينك مباشر للملف أو لينك درايف.</p>
            </form>
          </div>

          {error ? <p className="ln-error">{error}</p> : null}

          <ul className="ln-list">
            {notes.map((item) => (
              <li key={item.id} className={openId === item.id ? "is-open" : ""}>
                <button type="button" onClick={() => setOpenId(item.id)}>
                  <b>{item.title}</b>
                  <span className={`ln-status s-${item.status}`}>
                    {item.status === "ready" ? `${item.sections} أقسام · ${item.figures} أشكال` : item.status === "failed" ? "فشلت" : "جاري التحويل…"}
                  </span>
                </button>
                <button type="button" className="ln-del" onClick={() => remove(item.id)} aria-label="امسحي المذكرة">
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>

          {map ? (
            <section className="ln-map">
              <div className="ln-map-head">
                <h2>خريطة المحاضرة</h2>
                <button type="button" className="ln-pdf" onClick={() => window.print()}>تحميل PDF</button>
              </div>
              <p className="ln-map-sub">{map.nodes.length} فكرة · {map.edges.length} رابط · بترتيب المحاضرة</p>
              <LectureMap map={map} />
            </section>
          ) : null}

          {note && !fullNotes ? (
            <p className="ln-locked">الخريطة دي مجانية. المذكرة الكاملة — التفاصيل والمصطلحات و«اختبر نفسك» — في الخطة المدفوعة.</p>
          ) : null}

          {note && fullNotes ? (
            <article className="ln-note">
              <div className="ln-note-head">
                <h2>{note.title}</h2>
                <button type="button" className="ln-pdf" onClick={() => window.print()}>تحميل PDF</button>
              </div>
              <p className="ln-meta">
                مدة التسجيل {clock(note.durationSeconds)} · {note.sections.length} أقسام ·{" "}
                {note.sections.reduce((total, section) => total + section.points.length, 0)} نقطة ·{" "}
                {note.sections.reduce((total, section) => total + section.figures.length, 0)} شكل
              </p>

              {note.sections.map((section, index) => (
                <section key={`${section.at}-${index}`} className="ln-section">
                  <header>
                    <span className="ln-num">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h3>{section.arabicHeading || section.heading}</h3>
                      <h4 dir="ltr">{section.heading}</h4>
                    </div>
                    <span className="ln-t">{clock(section.at)}</span>
                  </header>

                  <ol className="ln-points">
                    {section.points.map((point, pointIndex) => (
                      <li key={pointIndex}>
                        <span className="ln-t">{clock(point.at)}</span>
                        <p dir={hasArabic(point.text) ? "rtl" : "ltr"}>{point.text}</p>
                      </li>
                    ))}
                  </ol>

                  {section.terms.length ? (
                    <div className="ln-terms">
                      <h5>مصطلحات <span>Key terms</span></h5>
                      {section.terms.map((term, termIndex) => (
                        <div key={termIndex} className="ln-term">
                          <b dir="ltr">{term.term}</b>
                          <span>{term.arabic}</span>
                          <small dir="ltr">{term.meaning}</small>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {section.figures.length ? (
                    <div className="ln-figures">
                      {section.figures.map((figure, figureIndex) => (
                        <figure key={figureIndex}>
                          <img src={apiUrl(`/api/lecture-notes/figures/${figure.storageKey}`)} alt="" />
                          <figcaption>
                            <span className="ln-t">{clock(figure.at)}</span> {figure.caption}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  ) : null}
                </section>
              ))}

              {note.gaps.length ? (
                <div className="ln-gaps">
                  <h3>حاجات مش واضحة في التسجيل</h3>
                  <ul>
                    {note.gaps.map((gap, index) => (
                      <li key={index}>
                        <span className="ln-t">
                          {clock(gap.from)} – {clock(gap.to)}
                        </span>
                        <p>{gap.reason}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {note.practical?.length ? (
                <div className="ln-practical">
                  <h3>امتحان العملي</h3>
                  <p className="ln-practical-sub">أسئلة الدكتور بيسألها كده في العملي، وإجابة كل سؤال اللي المفروض تسمعها.</p>
                  <ol>
                    {note.practical.map((item, index) => (
                      <li key={index}>
                        <p className="q" dir={hasArabic(item.prompt) ? "rtl" : "ltr"}>{item.prompt}</p>
                        <p className="a" dir={hasArabic(item.answer) ? "rtl" : "ltr"}>{item.answer}</p>
                        <span className="ln-t">{clock(item.at)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {note.questions.length ? (
                <div className="ln-quiz">
                  <h3>اختبر نفسك</h3>
                  <ol>
                    {note.questions.map((question, index) => (
                      <li key={index}>
                        <p className="q">{question.stem}</p>
                        <p className="a">{question.answer}</p>
                        <span className="ln-t">{clock(question.at)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </article>
          ) : null}

          <p className="ln-foot">
            <Link to="/study-tools">كل أدوات المذاكرة</Link>
          </p>
        </main>
      </div>
    </div>
  );
}
