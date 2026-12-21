/**
 * The student's teacher voice, changeable from their own settings.
 *
 * One teacher for the whole app: the same voice reads a card's video, listen and
 * the viva, and it stays theirs until they change it here. A voice someone does
 * not like should be one click from being replaced, not a support request.
 *
 * The preview is the phone speaking locally, so listening to all four costs
 * nothing and spends no AI request.
 */
import { useState } from "react";
import { Volume2 } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import { useTeacherVoice } from "../lib/teacher-voice";
import { deviceVoiceFor } from "../lib/device-voice";

const SAMPLE = {
  ar: "أنا مدرسك على ريكولدوز. هنمشي مع بعض خطوة بخطوة.",
  en: "I am your teacher on RecallDose. We will go through this one step at a time.",
};

export function TeacherVoicePicker() {
  const { t, language } = useLanguage();
  const { current, teachers, saving, choose } = useTeacherVoice();
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  function preview(teacherNameEn: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const text = language === "ar" ? SAMPLE.ar : SAMPLE.en;
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = deviceVoiceFor(text, teacherNameEn);
    if (voice) utterance.voice = voice;
    utterance.lang = language === "ar" ? "ar-EG" : "en-GB";
    utterance.rate = 0.95;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  async function pick(teacherId: string) {
    setError("");
    setSaved("");
    const ok = await choose(teacherId);
    if (ok) setSaved(t("Saved. This is your teacher from now on."));
    else setError(t("The voice could not be changed. Try again."));
  }

  if (!teachers.length) return null;

  return (
    <section className="insight-panel teacher-voice">
      <div className="insight-panel-title">
        <Volume2 size={19} />
        <div>
          <h2>{t("Teacher voice")}</h2>
          <p className="insight-note">{t("One teacher reads your cards, your listen sessions and your viva, in the same voice every time. Change it here whenever you like.")}</p>
        </div>
      </div>
      <div className="teacher-voice-list" role="radiogroup" aria-label={t("Teacher voice")}>
        {teachers.map((teacher) => {
          const isCurrent = teacher.id === current;
          return (
            <div className={`teacher-voice-row ${isCurrent ? "is-current" : ""}`} key={teacher.id}>
              <button
                type="button"
                role="radio"
                aria-checked={isCurrent}
                className="teacher-voice-pick"
                disabled={saving}
                onClick={() => void pick(teacher.id)}
              >
                <span className="teacher-voice-dot" aria-hidden="true" />
                <strong>{language === "ar" ? teacher.name : teacher.nameEn}</strong>
                {isCurrent && <small>{t("Your teacher")}</small>}
              </button>
              <button type="button" className="teacher-voice-hear" onClick={() => preview(teacher.nameEn)}>
                <Volume2 size={15} />{t("Hear")}
              </button>
            </div>
          );
        })}
      </div>
      <p className="insight-note">{t("The preview speaks with your phone's own voice. The cards and videos use the same teacher.")}</p>
      {saved && <p className="insight-success" role="status">{saved}</p>}
      {error && <p className="insight-error" role="alert">{error}</p>}
    </section>
  );
}
