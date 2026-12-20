import { Link } from "react-router-dom";
import { ArrowLeft, Sparkles } from "lucide-react";
import { BoardSurface, type BoardVideo } from "./ExplainerPlayer";
import "../styles/explainers.css";

/**
 * Renders one board from a payload handed to the page, with no account and no
 * database. The clip builder uses it to photograph each line exactly as the
 * player draws it, so a rendered video can never drift from what a student sees.
 */
export default function BoardPreview() {
  const board = (window as unknown as { __BOARD__?: BoardVideo & { lecture?: string; kind: "theory" | "clinical" } }).__BOARD__;
  const params = new URLSearchParams(window.location.search);
  const at = Number(params.get("at") ?? "0");
  const revealAll = params.get("reveal") === "all";
  const bare = params.get("bare") === "1";
  if (!board) {
    return (
      <main className="ex-page">
        <p className="ex-error">مفيش بورد اتبعت للصفحة دي.</p>
      </main>
    );
  }
  if (bare) {
    // The clip frame: the board is the video, so the page furniture goes and the
    // only thing left under the board is the line that says where it came from.
    return (
      <main className="ex-page ex-page-bare">
        <div className="ex-bare-board">
          <BoardSurface board={board} atLine={Number.isFinite(at) ? at : 0} revealAll={revealAll} />
        </div>
        <p className="ex-bare-label" dir="auto">
          {board.lecture?.startsWith("demo") ? (
            <><bdi dir="ltr">AI</bdi> · شرح توضيحي للعرض، مش من محاضراتك</>
          ) : (
            <><bdi dir="ltr">AI</bdi> · شرح متولّد بالذكاء الاصطناعي من محاضرة <bdi>{board.lecture ?? ""}</bdi></>
          )}
        </p>
      </main>
    );
  }
  return (
    <main className="ex-page">
      <header className="ex-top">
        <Link to="/videos"><ArrowLeft size={16} /> كل الفيديوهات</Link>
        <span className="ex-brand"><bdi dir="ltr">RECALLDOSE</bdi><span aria-hidden="true"> · </span><span>شروحات بالذكاء الاصطناعي</span></span>
      </header>
      <section className="ex-head">
        <span className="ex-kicker"><Sparkles size={13} /> {board.kind === "clinical" ? "تطبيق إكلينيكي" : "شرح نظري"}</span>
        <h1>{board.title}</h1>
        <p>من محاضرة <bdi>{board.lecture ?? ""}</bdi> · الشرح مكتوب على السبورة كلمة كلمة مع الصوت.</p>
      </section>
      <BoardSurface board={board} atLine={Number.isFinite(at) ? at : 0} revealAll={revealAll} />
      <p className="ex-disclaimer">الفيديو اتولد بالذكاء الاصطناعي من محاضرة {board.lecture ?? ""}. راجعه مع المحاضرة الأصلية.</p>
    </main>
  );
}
