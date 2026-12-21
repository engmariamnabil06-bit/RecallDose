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
