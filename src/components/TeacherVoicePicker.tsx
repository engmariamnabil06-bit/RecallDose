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
import { useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import { useTeacherVoice } from "../lib/teacher-voice";
import { deviceVoiceFor } from "../lib/device-voice";

// The recorded sample, one clip per language, in the same teacher voice the
// cards and the viva use. The phone's own speech is only the fallback.
const CLIP: Record<string, string> = {
  ar: "/audio/teacher-voice-ar.mp3",
  en: "/audio/teacher-voice-en.mp3",
};

const SAMPLE = {
  ar: "أنا مدرسك على ريكولدوز. هنمشي مع بعض خطوة بخطوة.",
  en: "I am your teacher on RecallDose. We will go through this one step at a time.",
};

export function TeacherVoicePicker() {
  const { t, language } = useLanguage();
  const { current, teachers, saving, choose } = useTeacherVoice();
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [previewNote, setPreviewNote] = useState("");

  // The recorded clip is what she hears; the device voice is the fallback when a
  // clip is missing, and if neither can play the block says so instead of going
  // quiet.
  const clipRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { clipRef.current?.pause(); }, []);

  function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
    return new Promise((resolve) => {
      const synth = window.speechSynthesis;
      const now = synth.getVoices();
      if (now.length) return resolve(now);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        synth.removeEventListener("voiceschanged", finish);
        resolve(synth.getVoices());
      };
      synth.addEventListener("voiceschanged", finish);
      window.setTimeout(finish, 700);
    });
  }

  function speakOnDevice(text: string, teacherNameEn: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve(false);
      void waitForVoices().then((voices) => {
        if (!voices.length) return resolve(false);
        const utterance = new SpeechSynthesisUtterance(text);
        const voice = deviceVoiceFor(text, teacherNameEn);
        if (voice) utterance.voice = voice;
        utterance.lang = language === "ar" ? "ar-EG" : "en-GB";
        utterance.rate = 0.95;
        let started = false;
        utterance.onstart = () => { started = true; };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
        window.setTimeout(() => resolve(started || window.speechSynthesis.speaking), 1200);
      });
    });
  }

  async function preview(teacherNameEn: string) {
    setPreviewNote("");
    const src = CLIP[language] ?? CLIP.en;
    const reuse = clipRef.current && clipRef.current.getAttribute("src") === src;
    const audio = reuse ? clipRef.current! : new Audio(src);
    clipRef.current = audio;
    audio.setAttribute("src", src);
    try {
      audio.currentTime = 0;
      await audio.play();
      return;
    } catch {
      // No clip on this device, or playback refused: use the phone's voice.
    }
    const spoke = await speakOnDevice(language === "ar" ? SAMPLE.ar : SAMPLE.en, teacherNameEn);
    if (!spoke) {
      setPreviewNote(t("Nothing can play here: the sample clip did not load and this device has no voice for it. Try again in Chrome, Safari or Edge."));
    }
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
      {previewNote && <p className="insight-error" role="status">{previewNote}</p>}
      {saved && <p className="insight-success" role="status">{saved}</p>}
      {error && <p className="insight-error" role="alert">{error}</p>}
    </section>
  );
}
