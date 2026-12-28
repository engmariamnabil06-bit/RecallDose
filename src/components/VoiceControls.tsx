import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { useLanguage } from "../lib/i18n";
import "./voice-controls.css";
import { deviceVoiceFor } from "../lib/device-voice";
import { teacherNameEn } from "../lib/teacher-voice";

type SpeechAlternativeLike = { transcript?: string };
type SpeechResultLike = { 0?: SpeechAlternativeLike; length?: number };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechResultLike> };
type SpeechRecognitionErrorLike = { error?: string };
type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

type VoiceControlsProps = {
  text?: string;
  onTranscript: (transcript: string) => void;
  disabled?: boolean;
  label?: string;
  /** The language of the question or the material, so voice follows it instead of defaulting to English. */
  preferredLanguage?: "en-US" | "ar-EG";
};

const ARABIC = /[\u0600-\u06FF]/;

/** True when the text is mostly Arabic, which decides which voice reads it. */
function isArabicText(value: string): boolean {
  const letters = value.replace(/[^\p{L}]/gu, "");
  if (!letters) return false;
  let arabic = 0;
  for (const character of letters) if (ARABIC.test(character)) arabic += 1;
  return arabic / letters.length > 0.3;
}

export default function VoiceControls({ text = "", onTranscript, disabled = false, label = "AI response", preferredLanguage }: VoiceControlsProps) {
  const { t, tn } = useLanguage();
  const [language, setLanguage] = useState(preferredLanguage || "en-US");
  const [chosenByHand, setChosenByHand] = useState(false);
  // The question or the material decides the language until the student picks one.
  useEffect(() => {
    if (!chosenByHand && preferredLanguage && preferredLanguage !== language) setLanguage(preferredLanguage);
  }, [preferredLanguage, chosenByHand, language]);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice(t("Voice input is not supported by this browser. Try a recent version of Chrome or Edge."));
      return;
    }
    try {
      const recognition = new Recognition();
      recognition.lang = language;
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((result) => result[0]?.transcript || "")
          .join(" ")
          .trim();
        if (transcript) onTranscript(transcript);
      };
      recognition.onerror = (event) => {
        setNotice(event.error === "not-allowed"
          ? t("Microphone permission was blocked. Allow microphone access in your browser settings.")
          : t("Voice input stopped. You can type your question instead."));
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setNotice(t("Your browser handles voice recognition. Avoid speaking patient names or identifying details."));
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setNotice(t("Could not start the microphone. Check browser permission and try again."));
    }
  }

  function toggleSpeaking() {
    if (!("speechSynthesis" in window)) {
      setNotice(t("Read-aloud is not supported by this browser."));
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const cleanText = text
      .replace(/```[\s\S]*?```/g, " code block omitted ")
      .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
      .replace(/\$([^$]+)\$/g, "$1")
      .replace(/[#*_`>|]/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 7000);
    if (!cleanText) {
      setNotice(t("There is no response to read aloud yet."));
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    // An Arabic answer read by an English voice is nonsense, so the answer's own
    // language wins over the selector.
    const speakLanguage = isArabicText(cleanText) ? "ar-EG" : language;
    utterance.lang = speakLanguage;
    // The student's own teacher reads it, when the device has a voice by that name.
    const match = deviceVoiceFor(cleanText, teacherNameEn());
    // Reading Arabic with an English voice is noise, not help. When the device has
    // no voice in the text's own language, say so in the student's language and
    // tell them where to add one, instead of playing something that sounds broken.
    const wanted = speakLanguage.slice(0, 2).toLowerCase();
    const hasRightVoice = Boolean(match && (match.lang ?? "").toLowerCase().replace("_", "-").startsWith(wanted));
    if (!hasRightVoice) {
      setNotice(tn("This device has no {language} voice installed, so it cannot read this out loud properly. Add one in your phone or browser settings, then try again.", {
        language: wanted === "ar" ? t("Arabic") : t("English"),
      }));
      return;
    }
    utterance.voice = match!;
    utterance.rate = 0.96;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
    setNotice(t("Read-aloud uses the speech voice available on your device; it is not a separate medical AI model."));
  }

  return (
    <div className="voice-controls" aria-label={t("Voice tools")}>
      <label className="voice-language">
        <span>{t("Voice language")}</span>
        <select value={language} onChange={(event) => { setChosenByHand(true); setLanguage(event.target.value === "ar-EG" ? "ar-EG" : "en-US"); }} disabled={disabled || listening || speaking}>
          <option value="en-US">{t("English")}</option>
          <option value="ar-EG">العربية المصرية</option>
        </select>
      </label>
      <button type="button" className={listening ? "voice-button is-active" : "voice-button"} onClick={toggleListening} disabled={disabled} aria-pressed={listening}>
        {listening ? <MicOff size={16} /> : <Mic size={16} />}
        {listening ? t("Stop voice input") : t("Ask by voice")}
      </button>
      <button type="button" className={speaking ? "voice-button is-active" : "voice-button"} onClick={toggleSpeaking} disabled={disabled || !text.trim()} aria-pressed={speaking} aria-label={`${speaking ? "Stop" : "Read"} ${label}`}>
        {speaking ? <VolumeX size={16} /> : <Volume2 size={16} />}
        {speaking ? t("Stop reading") : t("Read response")}
      </button>
      {notice && <span className="voice-notice" role="status">{notice}</span>}
    </div>
  );
}
