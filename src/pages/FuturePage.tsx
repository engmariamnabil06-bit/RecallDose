import { useEffect, useMemo, useState, type ChangeEvent, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Camera, Flame, GraduationCap, Pencil, Sparkles, Target, TrendingUp, X } from "lucide-react";
import AppMast from "../components/AppMast";
import AppRail from "../components/AppRail";
import { apiUrl } from "../lib/api";
import { apiMessage } from "../lib/apiMessage";
import { useLanguage } from "../lib/i18n";
import { hasEnoughForPercent } from "../lib/accuracy";
import { asArray, asNumber, asRecord } from "../lib/safe-payload";
import { curriculumPrograms } from "../data/curriculumMap";
import { fillLine, pickFutureLines, seedFrom, type FutureLineInput } from "../data/futureLines";
import "./future-page.css";

/**
 * The future page.
 *
 * A student picks a photo, writes the thing they are working toward and picks a
 * colour, and the page is built around it. What makes it more than a poster is
 * the bottom half: every number on it is read from their own account, so the
 * page moves when they study. Nothing on it is invented - a percentage needs
 * three answers behind it, and the faculty count only appears when the faculty
 * they saved is one the curriculum map knows.
 *
 * The lines are written copy from ../data/futureLines, not generated: the page
 * costs nothing to open and answers instantly.
 */

type Stats = {
  streak: number;
  answered: number;
  correct: number;
  subjectsTracked: number;
  weakest: { subject: string; accuracy: number } | null;
};

type Profile = { firstName: string; lastName: string; faculty: string; year: string; specialization: string };

type Saved = { dream: string; colour: string; photo: string | null; madeAt: string };

type SubjectRow = { subject: string };

const STORAGE_KEY = "recalldose.future-page.v1";

const COLOURS = [
  { id: "violet", hex: "#8E7BE0", label: "Violet" },
  { id: "rose", hex: "#D9648C", label: "Rose" },
  { id: "teal", hex: "#2FA6A0", label: "Teal" },
  { id: "amber", hex: "#D99A3C", label: "Amber" },
  { id: "blue", hex: "#4C7DF0", label: "Blue" },
  { id: "green", hex: "#3E9B63", label: "Green" },
];

const DEFAULT_COLOUR = COLOURS[0].hex;

/**
 * A subject name on a progress row and the same subject in the curriculum map
 * are not written the same way: "Anatomy" against "Human Anatomy", "Physiology"
 * against "Medical Physiology". The count of faculty subjects has to be right,
 * so both sides are reduced to the subject itself before they are compared. The
 * qualifier is only dropped when it leads the name, so "Oral Anatomy" stays its
 * own subject and does not count as Anatomy.
 */
const SUBJECT_QUALIFIERS = ["medical", "human", "general", "basic", "applied", "clinical", "introduction", "intro"];

function normaliseSubject(name: string): string {
  const words = name.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1 && SUBJECT_QUALIFIERS.includes(words[0])) words.shift();
  return words.join(" ");
}

function readSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Saved>;
    if (typeof parsed.dream !== "string" || !parsed.dream.trim()) return null;
    return {
      dream: parsed.dream,
      colour: typeof parsed.colour === "string" && parsed.colour ? parsed.colour : DEFAULT_COLOUR,
      photo: typeof parsed.photo === "string" ? parsed.photo : null,
      madeAt: typeof parsed.madeAt === "string" ? parsed.madeAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** A photo goes in the page at 560px square, so a phone photo does not fill the browser's storage. */
async function preparePhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("decode"));
    element.src = dataUrl;
  });
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const side = Math.min(width, height);
  if (!side) return dataUrl;
  const size = 560;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return dataUrl;
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.82);
}

export default function FuturePage() {
  const { t, tn, isArabic } = useLanguage();

  const [stats, setStats] = useState<Stats | null>(null);
  const [profile, setProfile] = useState<Profile>({ firstName: "", lastName: "", faculty: "", year: "", specialization: "" });
  const [userId, setUserId] = useState("");
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [saved, setSaved] = useState<Saved | null>(() => readSaved());
  const [editing, setEditing] = useState(() => !readSaved());
  const [draft, setDraft] = useState<Saved>(() => {
    const stored = readSaved();
    return stored ?? { dream: "", colour: DEFAULT_COLOUR, photo: null, madeAt: new Date().toISOString() };
  });
  const [formError, setFormError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [dashboardResponse, profileResponse] = await Promise.all([
          fetch(apiUrl("/api/dashboard"), { credentials: "include" }),
          fetch(apiUrl("/api/auth/profile"), { credentials: "include" }),
        ]);
        const dashboardPayload = await dashboardResponse.json().catch(() => ({}));
        if (!dashboardResponse.ok) throw new Error(apiMessage(dashboardPayload, t, "Could not load your numbers. Try again."));
        const profilePayload = await profileResponse.json().catch(() => ({}));
        if (!alive) return;

        const statsRecord = asRecord(dashboardPayload?.stats, {
          dayStreak: 0, questionsRecalled: 0, correctAnswers: 0, subjectsTracked: 0,
        });
        const weakest = dashboardPayload?.weakestSubject as { subject?: unknown; accuracy?: unknown } | null | undefined;
        setStats({
          streak: asNumber(statsRecord.dayStreak),
          answered: asNumber(statsRecord.questionsRecalled),
          correct: asNumber(statsRecord.correctAnswers),
          subjectsTracked: asNumber(statsRecord.subjectsTracked),
          weakest: weakest && typeof weakest.subject === "string"
            ? { subject: weakest.subject, accuracy: asNumber(weakest.accuracy) }
            : null,
        });
        setSubjects(asArray<SubjectRow>(dashboardPayload?.subjects).filter((row) => row && typeof row.subject === "string"));

        const user = asRecord(profilePayload?.user, { id: "", firstName: "", lastName: "" });
        const savedProfile = asRecord(profilePayload?.profile, { university: "", faculty: "", year: "", specialization: "" });
        setUserId(typeof user.id === "string" ? user.id : "");
        setProfile({
          firstName: typeof user.firstName === "string" ? user.firstName : "",
          lastName: typeof user.lastName === "string" ? user.lastName : "",
          faculty: typeof savedProfile.faculty === "string" ? savedProfile.faculty : "",
          year: typeof savedProfile.year === "string" ? savedProfile.year : "",
          specialization: typeof savedProfile.specialization === "string" ? savedProfile.specialization : "",
        });
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : t("Could not load your numbers. Try again."));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [t]);

  const answered = stats?.answered ?? 0;
  const correct = stats?.correct ?? 0;
  const streak = stats?.streak ?? 0;
  const accuracy = hasEnoughForPercent(answered) && answered > 0 ? Math.round((correct / answered) * 100) : null;

  /**
   * How much of the student's own faculty material they have touched. The
   * subject list comes from the same curriculum map the curriculum page uses,
   * and a subject counts once the student has progress rows in it.
   */
  const coverage = useMemo(() => {
    const faculty = profile.faculty.trim().toLowerCase();
    if (!faculty) return null;
    const program = curriculumPrograms.find((item) => item.name.toLowerCase() === faculty);
    if (!program) return null;
    const track = profile.specialization ? program.trackSubjects?.[profile.specialization] ?? [] : [];
    const list = [...program.subjects, ...track];
    if (!list.length) return null;
    const studied = new Set(subjects.map((row) => normaliseSubject(row.subject)));
    const touched = list.filter((subject) => studied.has(normaliseSubject(subject.name))).length;
    return { touched, total: list.length, program: isArabic ? program.nameAr : program.name };
  }, [profile.faculty, profile.specialization, subjects, isArabic]);

  const todayKey = new Date().toISOString().slice(0, 10);
  const lineInput: FutureLineInput = {
    name: profile.firstName.trim(),
    dream: saved?.dream?.trim() || draft.dream.trim(),
    streak,
    answered,
    accuracy,
    weakest: stats?.weakest?.subject ?? null,
  };
  const lines = useMemo(
    () => pickFutureLines(lineInput, seedFrom([userId, todayKey, streak, answered])).map((line) => fillLine(isArabic ? line.ar : line.en, lineInput)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, todayKey, streak, answered, accuracy, lineInput.weakest, lineInput.dream, lineInput.name, isArabic],
  );

  function persist(next: Saved) {
    setSaved(next);
    setEditing(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setNotice("");
    } catch {
      setNotice(t("This device would not store the photo, so the page lasts until you close the tab."));
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dream = draft.dream.trim();
    if (!dream) { setFormError(t("Write your dream first.")); return; }
    setFormError("");
    persist({ ...draft, dream, madeAt: new Date().toISOString() });
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFormError("");
    setPhotoBusy(true);
    try {
      const photo = await preparePhoto(file);
      setDraft((current) => ({ ...current, photo }));
    } catch {
      setFormError(t("That photo could not be read. Try a different one."));
    } finally {
      setPhotoBusy(false);
    }
  }

  function startEditing() {
    if (saved) setDraft(saved);
    setFormError("");
    setEditing(true);
  }

  function cancelEditing() {
    if (saved) setDraft(saved);
    setFormError("");
    setEditing(false);
  }

  const shown = saved ?? draft;
  const initials = `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.trim().toUpperCase() || "R";
  const posterStyle = { "--fp-colour": shown.colour } as CSSProperties;
  // Latin digits in Arabic too: the numbers on the page are Latin, so the date
  // beside them reads as the same kind of number.
  const madeLabel = new Date(shown.madeAt).toLocaleDateString(isArabic ? "ar-EG-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <main className="future-page ed-shell">
      <AppMast />
      <AppRail />
      <div className="fp-wrap">
        <header className="fp-head">
          <Link to="/dashboard" className="fp-back">{isArabic ? <ArrowRight size={16} /> : <ArrowLeft size={16} />} {t("Back to Dashboard")}</Link>
          <span className="fp-kicker"><Sparkles size={15} /> {t("YOUR FUTURE PAGE")}</span>
          <h1>{t("The page you are working toward.")}</h1>
          <p>{t("A photo, your dream and your colour, carried on the numbers you are actually building. It moves as you study.")}</p>
        </header>

        {error && <p className="fp-error" role="alert">{error}</p>}
        {notice && <p className="fp-note" role="status">{notice}</p>}

        {editing ? (
          <form className="fp-editor" onSubmit={generate}>
            <div className="fp-editor-head">
              <h2>{saved ? t("Edit your page") : t("Make your page")}</h2>
              {saved && <button type="button" className="fp-link" onClick={cancelEditing}><X size={14} /> {t("Cancel")}</button>}
            </div>

            <div className="fp-field fp-field-photo">
              <span className="fp-label">{t("Photo")}</span>
              <div className="fp-photo-row">
                <span className="fp-portrait fp-portrait-small" style={posterStyle} aria-hidden="true">
                  {draft.photo ? <img src={draft.photo} alt="" /> : <span>{initials}</span>}
                </span>
                <div className="fp-photo-actions">
                  <label className="fp-photo-button">
                    <input type="file" accept="image/*" onChange={(event) => void choosePhoto(event)} />
                    <Camera size={16} /> {photoBusy ? t("Reading…") : draft.photo ? t("Change photo") : t("Add a photo")}
                  </label>
                  {draft.photo && <button type="button" className="fp-link" onClick={() => setDraft((current) => ({ ...current, photo: null }))}>{t("Remove")}</button>}
                  <p className="fp-hint">{t("A photo of you, or the place you are trying to get to.")}</p>
                </div>
              </div>
            </div>

            <label className="fp-field">
              <span className="fp-label">{t("Your dream")}</span>
              <input
                className="fp-input"
                value={draft.dream}
                maxLength={90}
                onChange={(event) => { setDraft((current) => ({ ...current, dream: event.target.value })); setFormError(""); }}
                placeholder={t("I will be a plastic surgeon")}
              />
              <span className="fp-hint">{t("Write it the way you would say it out loud.")}</span>
            </label>

            <div className="fp-field">
              <span className="fp-label">{t("Your colour")}</span>
              <div className="fp-swatches" role="radiogroup" aria-label={t("Your colour")}>
                {COLOURS.map((colour) => <button
                  key={colour.id}
                  type="button"
                  role="radio"
                  aria-checked={draft.colour.toLowerCase() === colour.hex.toLowerCase()}
                  aria-label={t(colour.label)}
                  className={`fp-swatch${draft.colour.toLowerCase() === colour.hex.toLowerCase() ? " is-on" : ""}`}
                  style={{ background: colour.hex }}
                  onClick={() => setDraft((current) => ({ ...current, colour: colour.hex }))}
                />)}
                <label className="fp-swatch-custom">
                  <input type="color" value={draft.colour} onChange={(event) => setDraft((current) => ({ ...current, colour: event.target.value }))} aria-label={t("Another colour")} />
                  <span>{t("Another colour")}</span>
                </label>
              </div>
            </div>

            {formError && <p className="fp-error" role="alert">{formError}</p>}

            <button type="submit" className="fp-primary" disabled={loading && !stats}>
              <Sparkles size={16} /> {saved ? t("Update my page") : t("Generate my page")}
            </button>
            <p className="fp-hint">{t("Your numbers come from your RecallDose account, so they are already on the page.")}</p>
          </form>
        ) : (
          <>
            <article className="fp-poster" style={posterStyle}>
              <div className="fp-poster-top">
                <span className="fp-poster-brand">RecallDose</span>
                <span className="fp-poster-date">{madeLabel}</span>
              </div>

              <div className="fp-portrait">
                {shown.photo ? <img src={shown.photo} alt={t("Your photo")} /> : <span>{initials}</span>}
              </div>

              <p className="fp-poster-who">
                {[`${profile.firstName} ${profile.lastName}`.trim(), profile.faculty, profile.year].filter(Boolean).join(" · ")}
              </p>

              <h2 className="fp-dream">{shown.dream}</h2>

              <p className="fp-line">{lines[0]}</p>

              <ul className="fp-stats">
                <li className="fp-stat"><Flame size={15} /><strong>{streak}</strong><span>{t("day streak")}</span></li>
                <li className="fp-stat">
                  <Target size={15} />
                  <strong>{accuracy === null ? correct : `${accuracy}%`}</strong>
                  <span>{accuracy === null ? t("correct answers") : t("accuracy")}</span>
                </li>
                <li className="fp-stat"><TrendingUp size={15} /><strong>{answered}</strong><span>{t("questions answered")}</span></li>
                <li className="fp-stat">
                  <GraduationCap size={15} />
                  <strong>{coverage ? `${coverage.touched}/${coverage.total}` : stats?.subjectsTracked ?? 0}</strong>
                  <span>{coverage ? t("faculty subjects") : t("subjects tracked")}</span>
                </li>
              </ul>

              <p className="fp-line fp-line-quiet">{lines[1]}</p>
              <p className="fp-line fp-line-quiet">{lines[2]}</p>

              <div className="fp-poster-foot">
                <span>{coverage ? tn("of {total} in {program}", { total: coverage.total, program: coverage.program }) : t("every subject you open is one more on the page")}</span>
                <span>{tn("Updated {date}", { date: madeLabel })}</span>
              </div>
            </article>

            <div className="fp-actions">
              <button type="button" className="fp-secondary" onClick={startEditing}><Pencil size={15} /> {t("Edit my page")}</button>
              <p className="fp-hint">{t("Saved on this device. Your numbers are read live from your account every time the page opens.")}</p>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
