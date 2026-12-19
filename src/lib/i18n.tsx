import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * The site reads English unless the student switches it.
 *
 * The choice is kept in two places: localStorage so the next visit on the same
 * device opens in the same language before the account is even loaded, and the
 * student's profile so it follows them to another device. Arabic is a
 * translation of the English page, not a separate page, so a string that has no
 * Arabic entry falls back to the English one instead of showing nothing.
 */
export type Language = "en" | "ar";

const STORAGE_KEY = "rd-language";

type LanguageContextValue = {
  language: Language;
  setLanguage: (next: Language) => void;
  toggle: () => void;
  t: (english: string) => string;
  isArabic: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** Arabic for the strings that are translated so far, keyed by the English text. */
const ARABIC: Record<string, string> = {
  "Dashboard": "لوحة التحكم",
  "Recall": "المراجعة",
  "Recall session": "جلسة مراجعة",
  "AI Tutor": "المدرّس الذكي",
  "Advanced tutor": "المدرّس المتقدم",
  "Exams": "الامتحانات",
  "Lecture exams": "امتحانات المحاضرات",
  "Oral exam": "الامتحان الشفهي",
  "Study tools": "أدوات المذاكرة",
  "Question bank": "بنك الأسئلة",
  "Resources": "المصادر",
  "Profile": "الملف الشخصي",
  "Plans": "الخطط",
  "Sign out": "تسجيل الخروج",
  "Sign in": "تسجيل الدخول",
  "Sign up": "إنشاء حساب",
  "Back to Dashboard": "رجوع إلى لوحة التحكم",
  "Exam simulator": "محاكي الامتحانات",
  "Practice under exam conditions.": "اتدرّب على ظروف الامتحان.",
  "Three kinds of exam": "ثلاثة أنواع من الامتحانات",
  "Each one is marked differently, so they are kept apart rather than mixed into one list.": "كل نوع بيتصحّح بطريقة مختلفة، عشان كده كل واحد لوحده مش مخلوطين في قائمة واحدة.",
  "Theoretical": "نظري",
  "Multiple choice · timed": "اختيار من متعدد · بمؤقت",
  "This page": "الصفحة دي",
  "Ten to twenty single-best-answer questions. Answers save as you go, and the result with the reason for each answer appears the moment you submit.": "من ١٠ لـ٢٠ سؤال اختيار من متعدد. الإجابات بتتحفظ أول بأول، والنتيجة مع سبب كل إجابة بتظهر أول ما تسلّم.",
  "Oral": "شفهي",
  "Viva with the AI examiner": "امتحان شفهي مع الممتحن الذكي",
  "Marked on what you say": "بيتصحّح على كلامك",
  "You are asked to explain a topic out loud and the examiner marks the points your answer made and the ones it missed.": "بيتطلب منك تشرح موضوع بصوت عالي، والممتحن بيحدد النقط اللي قلتها واللي فاتتك.",
  "Open the oral exam": "افتح الامتحان الشفهي",
  "Practical": "عملي",
  "Images and stations": "صور ومحطات",
  "Being added": "بيتضاف قريبًا",
  "A drug box, a specimen, a slide, an ECG or an anatomical drawing, with the question on the image. This is the next exam type going in.": "علبة دواء، عيّنة، شريحة، رسم قلب، أو رسم تشريحي، والسؤال على الصورة. ده نوع الامتحان اللي جاي.",
  "Available exams": "الامتحانات المتاحة",
  "Continue an active attempt": "كمّل محاولة مفتوحة",
  "Resume exam": "كمّل الامتحان",
  "Start exam": "ابدأ الامتحان",
  "Submit exam and see result": "سلّم وشوف النتيجة",
  "Your exam analytics": "تحليل امتحاناتك",
  "Your exam result.": "نتيجة امتحانك.",
  "Mixed questions": "أسئلة متنوعة",
  "Untimed": "بدون وقت",
  "Your profile": "ملفك الشخصي",
  "Save profile": "احفظ الملف",
  "Faculty / program": "الكلية / البرنامج",
  "Academic year": "السنة الدراسية",
  "University / institution": "الجامعة / المؤسسة",
  "First name": "الاسم الأول",
  "Last name": "اسم العائلة",
};

function readStored(): Language {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readStored);

  // The document itself carries the direction, so every page, modal and native
  // control flips together instead of each page guessing.
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  // A signed-in student's saved choice wins over this device's memory.
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        const saved = data.language === "ar" ? "ar" : data.language === "en" ? "en" : null;
        if (saved && saved !== readStored()) setLanguageState(saved);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode */ }
    // Saving to the account is best effort: a visitor who is not signed in still
    // keeps the choice on this device.
    fetch("/api/auth/profile", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: next }),
    }).catch(() => {});
  }, []);

  const value = useMemo<LanguageContextValue>(() => ({
    language,
    setLanguage,
    toggle: () => setLanguage(language === "ar" ? "en" : "ar"),
    t: (english: string) => (language === "ar" ? ARABIC[english] ?? english : english),
    isArabic: language === "ar",
  }), [language, setLanguage]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("useLanguage must be used inside LanguageProvider");
  return value;
}

/** The AR/EN control. It sits in the navbar and on every page shell. */
export function LanguageToggle({ className = "" }: { className?: string }) {
  const { language, setLanguage } = useLanguage();
  return (
    <div className={`lang-toggle ${className}`.trim()} role="group" aria-label="Language">
      <button type="button" className={language === "en" ? "is-active" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
      <button type="button" className={language === "ar" ? "is-active" : ""} aria-pressed={language === "ar"} onClick={() => setLanguage("ar")}>عربي</button>
    </div>
  );
}
