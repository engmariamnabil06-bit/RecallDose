/**
 * The voice a phone uses when it reads something out loud.
 *
 * Listen and the deck read-aloud speak through the device itself, not through
 * the server: no audio file, no cost, and it works offline. The device decides
 * which voices exist, so the exact voice still varies by phone; what this fixes
 * is the language, so Arabic text is read by an Arabic voice and English by an
 * English one instead of everything going through whichever voice happened to
 * be listed first.
 *
 * The Arabic test is the same one the card MP3s use (server/study-tools/voice.ts),
 * so a card that gets the Arabic server voice also gets the Arabic device voice.
 */
export function isMostlyArabic(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06ff]/g) ?? []).length;
  const letters = (text.match(/[A-Za-z\u0600-\u06ff]/g) ?? []).length;
  return letters > 0 && arabic / letters > 0.4;
}

/**
 * The best device voice for this text: the student's own teacher when the phone
 * has a voice with their name, then Egyptian Arabic (or English), then any voice
 * in that language.
 *
 * The teacher is the same person the server-side recordings use, so a student
 * who hears Salma in a card video hears Salma in listen too. Phones install
 * different voices, so the name match is best-effort: when the phone has no
 * voice by that name, the language still decides, which is what matters most.
 */
export function deviceVoiceFor(text: string, teacherName?: string | null): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const lang = (voice: SpeechSynthesisVoice) => (voice.lang ?? "").toLowerCase().replace("_", "-");
  const arabic = isMostlyArabic(text);
  const order = arabic ? ["ar-eg", "ar"] : ["en-gb", "en-us", "en"];
  if (teacherName) {
    const wanted = teacherName.toLowerCase();
    const named = voices.find((voice) =>
      `${voice.name ?? ""} ${voice.voiceURI ?? ""}`.toLowerCase().includes(wanted));
    if (named) return named;
  }
  for (const prefix of order) {
    const match = voices.find(voice => lang(voice).startsWith(prefix));
    if (match) return match;
  }
  // Nothing in the wanted language is installed: the device default still reads
  // the words, just with an accent, which is better than silence.
  return voices.find(voice => voice.default) ?? voices[0] ?? null;
}

/**
 * What will actually speak, said in words the page can show.
 *
 * The picker offers four teachers, but a phone or a laptop only has the voices
 * its own engine installed, and those are never named Salma or Laith. Until now
 * that mismatch was silent: the student changed the teacher, heard the same
 * voice, and was told nothing. This resolves the voice once and reports it, so
 * the page can say the truth instead of implying the teacher always speaks.
 */
export type SpokenVoice = {
  /** The voice that will speak, when there is one. */
  voice: SpeechSynthesisVoice | null;
  /** Its name, for the page to print. */
  name: string | null;
  /** Its language tag, for the page to print. */
  lang: string | null;
  /** True only when the device voice is the teacher the student picked. */
  isTeacher: boolean;
  /** A sentence the page can show, in plain English; the page translates it. */
  status: "teacher" | "other-voice" | "no-voices" | "no-speech";
};

export function resolveSpokenVoice(text: string, teacherName?: string | null): SpokenVoice {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { voice: null, name: null, lang: null, isTeacher: false, status: "no-speech" };
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return { voice: null, name: null, lang: null, isTeacher: false, status: "no-voices" };
  const voice = deviceVoiceFor(text, teacherName);
  if (!voice) return { voice: null, name: null, lang: null, isTeacher: false, status: "no-voices" };
  const wanted = (teacherName ?? "").toLowerCase();
  const isTeacher = Boolean(wanted) && `${voice.name ?? ""} ${voice.voiceURI ?? ""}`.toLowerCase().includes(wanted);
  return { voice, name: voice.name ?? null, lang: voice.lang ?? null, isTeacher, status: isTeacher ? "teacher" : "other-voice" };
}
