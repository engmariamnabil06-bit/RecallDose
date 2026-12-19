import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, Film, ImageIcon, Sparkles, Wand2 } from "lucide-react";
import { apiUrl } from "../lib/api";
import "../styles/explainers.css";

type VideoRow = {
  id: string;
  title: string;
  status: string;
  beats: number;
  withImages: number;
  sourceLectureName: string | null;
  voice: string | null;
  error: string | null;
  createdAt: string;
  mine: boolean;
  topic: { id: string; name: string } | null;
  subject: { id: string; name: string } | null;
  faculty: { id: string; name: string } | null;
};

type Faculty = { id: string; name: string; subjects: { id: string; name: string; topics: { id: string; name: string }[] }[] };
type Lecture = { fileId: string; name: string; readable: boolean; characters: number };

/**
 * The videos a student can watch, and the form that writes a new one.
 *
 * A video belongs to a topic, so the list is grouped by subject: that is how a
 * student arrives - "I am revising pharmacology" - and it is how a wrong answer
 * finds its explanation later.
 */
export default function Explainers() {
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [fileId, setFileId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; videoId?: string } | null>(null);

  const loadVideos = async () => {
    const response = await fetch(apiUrl("/api/explainers"), { credentials: "include" });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) setVideos(payload.videos ?? []);
  };

  useEffect(() => {
    void (async () => {
      try {
        const [videoResponse, curriculumResponse, lectureResponse] = await Promise.all([
          fetch(apiUrl("/api/explainers"), { credentials: "include" }),
          fetch(apiUrl("/api/explainers/curriculum"), { credentials: "include" }),
          fetch(apiUrl("/api/study-tools/lectures"), { credentials: "include" }),
        ]);
        const videoPayload = await videoResponse.json().catch(() => ({}));
        const curriculumPayload = await curriculumResponse.json().catch(() => ({}));
        const lecturePayload = await lectureResponse.json().catch(() => ({}));
        if (videoResponse.ok) setVideos(videoPayload.videos ?? []);
        if (curriculumResponse.ok) setFaculties(curriculumPayload.faculties ?? []);
        if (lectureResponse.ok) setLectures((lecturePayload.lectures ?? []).filter((lecture: Lecture) => lecture.readable));
      } catch {
        setError("تعذّر تحميل الصفحة. جرّب تحديثها.");
      }
    })();
  }, []);

  const grouped = useMemo(() => {
    const groups = new Map<string, VideoRow[]>();
    for (const video of videos) {
      const key = video.subject?.name ?? "بدون مادة";
      const list = groups.get(key) ?? [];
      list.push(video);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [videos]);

  async function generate() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice(null);
    try {
      const response = await fetch(apiUrl("/api/explainers"), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId, topicId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "الفيديو ما اتعملش.");
      setNotice({ text: payload.note ?? "الفيديو جاهز.", videoId: payload.video?.id });
      await loadVideos();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "الفيديو ما اتعملش.");
    } finally {
      setBusy(false);
    }
  }

  const canGenerate = Boolean(fileId && topicId) && !busy;

  return (
    <main className="ex-page">
      <header className="ex-top">
        <Link to="/dashboard"><ArrowLeft size={16} /> الرئيسية</Link>
        <span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi><span aria-hidden="true"> · </span><span>شروحات بالذكاء الاصطناعي</span></span>
      </header>

      <section className="ex-head">
        <span className="ex-kicker"><Sparkles size={13} /> فيديوهات الشرح</span>
        <h1>كل توبيك وليه فيديو شرح.</h1>
        <p>
          الذكاء الاصطناعي بيكتب سكريبت من محاضرتك أنت، بصوت عربي وشرائح، وبيستعين بأشكال المحاضرة نفسها. الفيديو مربوط
          بالتوبيك، فأي سؤال تغلط فيه بتلاقي زرار يوديك لشرح توبيكه.
        </p>
      </section>

      {lectures.length > 0 && (
        <section className="ex-panel">
          <h2><Wand2 size={15} style={{ verticalAlign: "-2px", marginInlineEnd: 6 }} /> اعمل فيديو من محاضرة</h2>
          <div className="ex-form">
            <label>
              المحاضرة
              <select value={fileId} onChange={(event) => setFileId(event.target.value)}>
                <option value="">اختار محاضرة</option>
                {lectures.map((lecture) => (
                  <option key={lecture.fileId} value={lecture.fileId}>{lecture.name}</option>
                ))}
              </select>
            </label>
            <label>
              التوبيك
              <select value={topicId} onChange={(event) => setTopicId(event.target.value)}>
                <option value="">اختار توبيك</option>
                {faculties.map((faculty) => (
                  <optgroup key={faculty.id} label={faculty.name}>
                    {faculty.subjects.flatMap((subject) =>
                      subject.topics.map((topic) => (
                        <option key={topic.id} value={topic.id}>{subject.name} — {topic.name}</option>
                      )),
                    )}
                  </optgroup>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => void generate()} disabled={!canGenerate}>
              {busy ? "بيكتب الفيديو…" : "اعمل الفيديو"}
            </button>
          </div>
          <p className="ex-note">
            سكريبت واحد لكل توبيك، بيتحفظ. التكلفة: طلب واحد للذكاء الاصطناعي، وبعده مفيش أي تكلفة للمشاهدة. الصوت بيتعمل
            مرة واحدة ويتخزن.
          </p>
          {busy && <p className="ex-note">الكتابة بتاخد من ٢٠ لـ٦٠ ثانية حسب طول المحاضرة.</p>}
          {notice && (
            <p className="ex-success">
              {notice.text}{" "}
              {notice.videoId && <Link to={`/videos/${notice.videoId}`} style={{ color: "#9ee6b8" }}>اتفرج عليه</Link>}
            </p>
          )}
          {error && <p className="ex-error">{error}</p>}
        </section>
      )}

      {videos.length === 0 ? (
        <p className="ex-empty">
          مفيش فيديوهات لسه. {lectures.length === 0 ? "ارفع محاضرة من صفحة الأدوات الدراسية الأول، وبعدين ارجع هنا." : "اختار محاضرة وتوبيك من الفورم فوق."}
        </p>
      ) : (
        grouped.map(([subjectName, rows]) => (
          <section key={subjectName} className="ex-panel">
            <h2><BookOpen size={15} style={{ verticalAlign: "-2px", marginInlineEnd: 6 }} /> {subjectName}</h2>
            <div className="ex-grid">
              {rows.map((video) => (
                <article className="ex-card" key={video.id}>
                  <div className="ex-card-top">
                    <h3>{video.title}</h3>
                    <span className="ex-chip"><Film size={12} /> {video.beats} شرائح</span>
                  </div>
                  <div className="ex-card-meta">
                    <span>{video.topic?.name ?? "بدون توبيك"}</span>
                    {video.withImages > 0 && <span><ImageIcon size={12} style={{ verticalAlign: "-2px" }} /> {video.withImages === 1 ? "شكل واحد من المحاضرة" : `${video.withImages} أشكال من المحاضرة`}</span>}
                    <span>من: {video.sourceLectureName ?? "محاضرة"}</span>
                  </div>
                  <Link className="ex-watch" to={`/videos/${video.id}`}>اتفرج على الشرح</Link>
                </article>
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
