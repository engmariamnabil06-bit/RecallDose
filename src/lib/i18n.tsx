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
  "Specialization": "التخصص",
  "Saving…": "بنحفظ…",
  "Profile saved.": "الملف اتحفظ.",
  "Could not save your profile.": "مش قادرين نحفظ ملفك.",
  "Type DELETE to confirm": "اكتب DELETE للتأكيد",
  "Your password": "كلمة السر",
  "Could not close the account.": "مش قادرين نقفل الحساب.",
  "Could not load your oral exam reports.": "مش قادرين نحمّل تقارير الامتحان الشفهي.",
  "Could not open that report.": "مش قادرين نفتح التقرير ده.",
  "Definitions": "التعريفات",
  "Numbers to remember": "أرقام مهمة للحفظ",
  "Practice questions": "أسئلة تدريب",
  "Mnemonic or a light line that makes it stick (optional)": "مفتاح حفظ أو جملة تخليها تثبت (اختياري)",
  "Figure from your own material (optional)": "صورة من مادتك (اختياري)",
  "No figure, clean text front": "بدون صورة، وش قدامي نص نضيف",
  "Note title": "عنوان الملاحظة",
  "No notes yet": "مفيش ملاحظات لسه",
  "No lectures yet": "مفيش محاضرات لسه",
  "Create your first note or import a .txt, .md, or .csv file.": "اعمل أول ملاحظة أو استورد ملف .txt أو .md أو .csv.",
  "Add a few cards, then test yourself without looking at the answer.": "ضيف كام بطاقة، وبعدين اختبر نفسك من غير ما تبص على الإجابة.",
  "Flip for the answer": "اقلب وشوف الإجابة",
  "Flip back to the question": "ارجع للسؤال",
  "Keep it honest: try to recall before revealing.": "خلّيها بجد: حاول تفتكر قبل ما تكشف.",
  "Front — prompt": "الوش — السؤال",
  "Back — answer": "الضهر — الإجابة",
  "How the lecture runs": "المحاضرة بتمشي إزاي",
  "A few seconds a card, spoken by this device.": "كام ثانية للبطاقة، بصوت الجهاز.",
  "Download the video": "نزّل الفيديو",
  "Make knowledge ": "خلّي المعرفة ",
  "Next ": "التالي ",
  "Upload a lecture PDF, a photo of your notes, or a text file, review the extracted text, then send the material to an AI learning mode.": "ارفع PDF محاضرة أو صورة من ملاحظاتك أو ملف نص، راجع النص المستخرج، وبعدين ابعته لوضع تعلّم بالذكاء الاصطناعي.",
  "Answer": "إجابة",
  "Download original": "نزّل الأصل",
  "Extracted text": "النص المستخرج",
  "Only files belonging to your signed-in account should appear here.": "المفروض تظهر هنا بس الملفات اللي على حسابك.",
  "Open text": "افتح النص",
  "Practice questions from this file": "أسئلة تدريب من الملف ده",
  "Sit an exam on your lectures": "امتحن على محاضراتك",
  "Turn your notes into": "حوّل ملاحظاتك لـ",
  "Upload a lecture file": "ارفع ملف محاضرة",
  "Your uploaded files": "ملفاتك المرفوعة",
  "Your uploaded lecture files will appear here after a successful upload.": "ملفات محاضراتك هتظهر هنا بعد الرفع.",
  "understanding.": "فهم.",
  "Choose a file": "اختار ملف",
  "Choose another file": "اختار ملف تاني",
  "Could not open extracted text.": "مش قادرين نفتح النص المستخرج.",
  "Could not open this file.": "مش قادرين نفتح الملف ده.",
  "File uploaded and text extracted. Review the extracted text before using it.": "الملف اترفع والنص اتستخرج. راجع النص قبل ما تستخدمه.",
  "File uploaded, but no readable text was found. Try a clearer scan or a text-based PDF.": "الملف اترفع، بس مفيش نص مقروء. جرّب سكان أوضح أو PDF نصي.",
  "Loaded previously extracted text.": "تم تحميل النص المستخرج قبل كده.",
  "No extracted text is saved for this file. Upload it again after checking the scan quality.": "مفيش نص محفوظ للملف ده. ارفعه تاني بعد ما تتأكد من جودة السكان.",
  "No question could be built from this file without inventing material.": "مفيش سؤال اتبنى من الملف ده من غير ما نخترع مادة.",
  "PDF, text or a photo of the page": "PDF أو نص أو صورة الصفحة",
  "Practice questions could not be built from this file.": "مش قادرين نبني أسئلة تدريب من الملف ده.",
  "Review extracted text": "راجع النص المستخرج",
  "Something went wrong.": "حصلت مشكلة.",
  "Tap to choose a file": "دوس تختار ملف",
  "The browser could not prepare this photo.": "المتصفح مش قادر يجهّز الصورة دي.",
  "The selected file is empty (0 bytes). Download or re-export it, then choose it again.": "الملف اللي اخترته فاضي (٠ بايت). نزّله أو صدّره تاني وجرّب.",
  "This file is empty (0 bytes). Download or re-export the original before uploading.": "الملف فاضي (٠ بايت). نزّل الأصل أو صدّره تاني قبل الرفع.",
  "This file is larger than the 4 MB limit for documents. Choose a smaller file, or export it as a photo.": "الملف أكبر من ٤ ميجا المسموح للمستندات. اختار ملف أصغر أو صدّره كصورة.",
  "This file is larger than the 4 MB limit for documents.": "الملف أكبر من ٤ ميجا المسموح للمستندات.",
  "EXAM SIMULATOR": "محاكي الامتحانات",
  "Anatomy Recall": "مراجعة التشريح",
  "Anatomy Tutor": "مدرّس التشريح",
  "Biochemistry": "الكيمياء الحيوية",
  "Case Coach": "مدرّب الحالات",
  "Compare Concepts": "قارن المفاهيم",
  "Dr. Subject": "د. المادة",
  "Flashcard Creator": "صانع البطاقات",
  "Histology": "الهستولوجي",
  "Immunology": "المناعة",
  "Lecture Simplifier": "تبسيط المحاضرة",
  "Microbiology": "الميكروبيولوجي",
  "Mistake Explainer": "شرح الأخطاء",
  "Mnemonic Builder": "صانع الحفظ",
  "Pathology": "الباثولوجي",
  "Pharmacology": "الفارماكولوجي",
  "Physiology": "الفسيولوجي",
  "Quiz Generator": "مولّد الكويز",
  "Study Plan AI": "خطة مذاكرة ذكية",
  "University Exam Coach": "مدرّب امتحانات الجامعة",
  "A private lesson built around your exact mistakes.": "درس خاص مبني على غلطاتك بالظبط.",
  "Acronyms, stories and memory cues without changing facts.": "اختصارات وقصص ومفاتيح حفظ من غير ما تغيّر الحقائق.",
  "Atomic cards designed for retrieval and spaced review.": "بطاقات صغيرة للاسترجاع والمراجعة المتباعدة.",
  "Cells, molecules and immune response sequences.": "خلايا وجزيئات وتسلسل الاستجابة المناعية.",
  "Etiology, pathogenesis, morphology and complications.": "الأسباب والتطور والشكل والمضاعفات.",
  "Find the misconception and why the distractor is wrong.": "اكتشف الفكرة الغلط وليه الاختيار المشتّت غلط.",
  "Guided reasoning, not patient-specific advice.": "تفكير موجّه، مش نصيحة لحالة معينة.",
  "MOA, indications, adverse effects and interactions.": "الميكانيزم والاستخدامات والأعراض الجانبية والتفاعلات.",
  "Mechanisms, regulation, graphs and clinical links.": "الميكانيزمات والتنظيم والرسومات والروابط الإكلينيكية.",
  "Organism profiles, virulence and lab identification.": "ملفات الميكروبات والضراوة والتعرّف المعملي.",
  "Pathway maps, regulation, inputs and outputs.": "خرايط المسارات والتنظيم والمدخلات والمخرجات.",
  "Plain-language explanations and a faithful recap.": "شرح بلغة بسيطة وتلخيص أمين.",
  "Practice questions with answer key and rationales.": "أسئلة تدريب مع الإجابات والأسباب.",
  "Prioritized study actions informed by your Recall Twin.": "خطوات مذاكرة مرتبة حسب الأولوية بناءً على مراجعتك.",
  "Regions, relations, supply, innervation and clinical links.": "المناطق والعلاقات والتغذية العصبية والروابط الإكلينيكية.",
  "Relations, attachments, supply and innervation drills.": "تدريب على العلاقات والارتباطات والتغذية.",
  "Similarities, differences and common confusions.": "التشابه والاختلاف والالتباسات الشائعة.",
  "Simulated MCQ, T/F, matching, short notes and essays.": "محاكاة اختيار من متعدد وصح/غلط ومطابقة ونقاط قصيرة ومقالي.",
  "Step-by-step lessons and self-checks.": "دروس خطوة بخطوة واختبارات ذاتية.",
  "Tissue layers, cells, identifying features and comparisons.": "طبقات الأنسجة والخلايا والصفات المميزة والمقارنات.",
  "Ask about": "اسأل عن",
  "AI learning modules": "وحدات التعلّم بالذكاء الاصطناعي",
  "Choose a region, nerve, muscle or organ…": "اختار منطقة أو عصب أو عضلة أو عضو…",
  "Choose a topic or ask for a fictional educational case…": "اختار موضوع أو اطلب حالة تعليمية افتراضية…",
  "Choose a topic or paste lecture material to turn into a quiz…": "اختار موضوع أو الزق مادة محاضرة تتحول لكويز…",
  "10 questions": "١٠ أسئلة",
  "20 questions": "٢٠ سؤال",
  "Working…": "بنجهّز…",
  "Show fewer modes": "اعرض أوضاع أقل",
  "Show all": "اعرض كل",
  "modes": "أوضاع",
  "Hide lecture notes": "اخفي ملاحظات المحاضرة",
  "Lecture notes (required)": "ملاحظات المحاضرة (مطلوبة)",
  "Ask for adjustments to your next study sessions…": "اطلب تعديلات لجلساتك الجاية…",
  "Build a clear mental map of the human body.": "ابني خريطة ذهنية واضحة لجسم الإنسان.",
  "Understand the concept, not just memorize it.": "افهم المفهوم، مش تحفظه بس.",
  "Connect drug classes, mechanisms and effects.": "اربط مجموعات الأدوية بالميكانيزم والتأثير.",
  "Understand how the body works step by step.": "افهم الجسم خطوة بخطوة.",
  "Connect causes to disease mechanisms.": "اربط الأسباب بميكانيزمات المرض.",
  "Upload a previous exam or lecture. The AI will study its question style and create a new exam in a similar format.": "ارفع امتحان قديم أو محاضرة. الذكاء الاصطناعي هيدرس شكل الأسئلة ويعمل امتحان جديد بنفس النمط.",
  "The AI will create a balanced exam from your study notes.": "الذكاء الاصطناعي هيعمل امتحان متوازن من ملاحظاتك.",
  "The AI will create challenging questions that test analysis, application and connections between concepts in your study notes.": "الذكاء الاصطناعي هيعمل أسئلة صعبة تختبر التحليل والتطبيق والربط بين المفاهيم في ملاحظاتك.",
  "Give the AI at least one section from your lecture or a previous exam from your faculty. It will analyze the wording, depth, difficulty and question patterns, then create new practice questions in a similar style. It will not copy or claim generated questions are authentic past-paper questions.": "ادّي الذكاء الاصطناعي قسم واحد على الأقل من محاضرتك أو امتحان قديم من كليتك. هيحلل الصياغة والعمق والصعوبة ونمط الأسئلة، وبعدين يعمل أسئلة تدريب جديدة بنفس الأسلوب. مش هينسخ ولا هيدّعي إن الأسئلة المولّدة امتحانات حقيقية.",
  "Upload lecture section / previous exam": "ارفع جزء من المحاضرة / امتحان قديم",
  "Supported uploads: text PDF, scanned image and text files. Review extracted text before sending it to AI.": "الملفات المدعومة: PDF نصي، صورة ممسوحة، وملفات نص. راجع النص المستخرج قبل ما تبعته للذكاء الاصطناعي.",
  "You can also paste text from your previous exam or lecture here…": "تقدر كمان تلزق نص من امتحانك القديم أو محاضرتك هنا…",
  "Paste a short excerpt from your lecture, a textbook topic or Recall Twin study metrics…": "الزق مقتطف قصير من محاضرتك أو موضوع من كتاب أو أرقام مراجعتك…",
  "While that is being connected:": "وفي الوقت اللي ده بيتربط:",
  "or": "أو",
  "Your notes, flashcards and mistake bank keep working.": "ملاحظاتك وبطاقاتك وبنك الأخطاء شغالين.",
  "Educational support only, not medical advice. Voice input and read-aloud use your browser/device speech services; do not dictate patient-identifying details.": "دعم تعليمي بس، مش نصيحة طبية. الإدخال الصوتي والقراءة بيستخدموا خدمات الجهاز؛ متملّيش تفاصيل تعرّف المريض.",
  "Egypt's First All-in-One AI-Powered Medical Learning Platform.": "أول منصة تعليم طبي متكاملة بالذكاء الاصطناعي في مصر.",
  "Learn Smarter. Understand Deeper. Remember Longer.": "اتعلّم أذكى. افهم أعمق. افتكر أطول.",
  "Created by": "من عمل",
  "Learn. Recall. Practice. Master.": "اتعلّم. راجع. اتمرّن. اتقن.",
  "Educational support only. RecallDose does not diagnose, prescribe, or replace clinical supervision or official university teaching.": "دعم تعليمي بس. RecallDose مش بيشخّص ولا بيكتب علاج ولا بديل عن الإشراف الطبي أو تدريس الجامعة.",
  "Platform links": "روابط المنصة",
  "Platform": "المنصة",
  "Egyptian medical curricula": "مناهج كليات الطب المصرية",
  "Study workspace": "مساحة المذاكرة",
  "Lecture upload & OCR": "رفع المحاضرات وقراءة الصور",
  "Question resources": "مصادر الأسئلة",
  "Medical AI learning": "تعلّم بالذكاء الاصطناعي",
  "Oral exam & lecture AI": "الامتحان الشفهي وذكاء المحاضرات",
  "Membership and payment links": "روابط الاشتراك والدفع",
  "Plans & payments": "الخطط والدفع",
  "Free plan": "الخطة المجانية",
  "Coming soon": "قريبًا",
  "Paid checkout is not active. No payments are collected yet.": "الدفع مش مفعّل. مفيش أي مبالغ بتتحصّل حاليًا.",
  "Account and policies": "الحساب والسياسات",
  "Account & policies": "الحساب والسياسات",
  "Log in": "تسجيل الدخول",
  "Create an account": "إنشاء حساب",
  "Reset password": "استعادة كلمة السر",
  "Terms of use": "شروط الاستخدام",
  "Privacy policy": "سياسة الخصوصية",
  "Your daily dose of medical recall. A focused learning workspace for medical and health-science students in Egypt.": "جرعتك اليومية من المراجعة الطبية. مساحة مذاكرة مركّزة لطلبة الطب والعلوم الصحية في مصر.",
  "Platform commitments": "التزامات المنصة",
  "Study-first": "المذاكرة أولًا",
  "Egypt-focused": "مركّز على مصر",
  "Health-science learning": "علوم صحية",
  "©": "©",
  "All rights reserved.": "كل الحقوق محفوظة.",
  "Back to top": "لأعلى الصفحة",
  "AI TUTOR": "المدرّس الذكي",
  "AI-generated practice": "تدريب مولّد بالذكاء الاصطناعي",
  "Choose your exam level": "اختار مستوى الامتحان",
  "Deeper application": "تطبيق أعمق",
  "For a realistic university-level exam": "لنمط امتحان جامعي حقيقي",
  "Four ways in. Everything else is one tap away.": "أربع طرق للبدء. وأي حاجة تانية على بعد ضغطة.",
  "Hard": "صعب",
  "Medium": "متوسط",
  "Easy": "سهل",
  "MCQ only": "اختيار من متعدد بس",
  "Match an uploaded file": "من ملف رفعته",
  "Match uploaded file / mixed": "من ملف رفعته / مختلط",
  "Number of questions": "عدد الأسئلة",
  "Pick a mode, ask your question, and the lesson lands in this space.": "اختار طريقة، اسأل سؤالك، والدرس هيظهر هنا.",
  "Question format": "شكل الأسئلة",
  "Questions use your study notes. Study aid only, not medical advice.": "الأسئلة من ملاحظاتك. مساعدة دراسية بس، مش نصيحة طبية.",
  "Short answer / essay": "إجابة قصيرة / مقال",
  "True / False only": "صح / غلط بس",
  "University level": "مستوى جامعي",
  "Voice": "صوت",
  "While that is being connected: ": "وفي الوقت اللي ده بيتربط: ",
  "Your answer appears here": "إجابتك هتظهر هنا",
  "Your question": "سؤالك",
  "sit a practice exam": "امتحن امتحان تدريبي",
  "start a recall session": "ابدأ جلسة مراجعة",
  "your material.": "مادتك.",
  "Ask →": "اسأل →",
  "Ask about a concept, pathway, process or lecture…": "اسأل عن مفهوم أو مسار أو عملية أو محاضرة…",
  "Ask about a disease process or pathology topic…": "اسأل عن مرض أو موضوع باثولوجي…",
  "Ask about a drug, class, mechanism or adverse effect…": "اسأل عن دواء أو مجموعة أو ميكانيزم أو عرض جانبي…",
  "Ask about a process, feedback loop or mechanism…": "اسأل عن عملية أو حلقة تغذية راجعة أو ميكانيزم…",
  "Ask about a region, structure, nerve, vessel or relation…": "اسأل عن منطقة أو تركيب أو عصب أو وعاء أو علاقة…",
  "Ask about cells, antibodies or immune mechanisms…": "اسأل عن خلايا أو أجسام مضادة أو مناعة…",
  "Build a quiz with answers and explanations": "اعمل كويز بإجابات وشرح",
  "Add lecture notes (optional)": "ضيف ملاحظات المحاضرة (اختياري)",
  "Checking study AI…": "بنتأكد من المدرّس الذكي…",
  "Open my profile": "افتح ملفي",
  "RECALL ENGINE": "محرّك المراجعة",
  "ONE THING FIRST": "حاجة واحدة الأول",
  "Add your faculty, then start.": "حدّد كليتك وبعدها ابدأ.",
  "TODAY'S SESSION": "جلسة النهاردة",
  "Your personalized recall is ready.": "مراجعتك المخصصة جاهزة.",
  "Let's see what you really remember.": "خلّينا نشوف فاكر إيه بجد.",
  "Your Recall Engine will test your memory, understand your mistakes, and learn what you need to review next.": "محرّك المراجعة هيختبر ذاكرتك، ويفهم غلطاتك، ويعرف إيه اللي محتاج تراجعه بعد كده.",
  "Your recall questions come from the subjects in your faculty. Set": "أسئلة المراجعة بتيجي من مواد كليتك. حدّد",
  "in your profile, save it, and the session will start from there.": "في ملفك، احفظه، والجلسة هتبدأ من هناك.",
  "A focused review is another step toward long-term retention.": "مراجعة مركّزة خطوة كمان ناحية إن المعلومة تفضل معاك.",
  "Back to dashboard": "رجوع إلى لوحة التحكم",
  "Correct answer:": "الإجابة الصحيحة:",
  "Correct": "صح",
  "Incorrect": "غلط",
  "No questions available.": "مفيش أسئلة متاحة.",
  "Preparing your recall session.": "بنجهّز جلسة المراجعة.",
  "Review mistakes": "راجع الأخطاء",
  "SESSION COMPLETE": "خلصت الجلسة",
  "Skipped": "اتخطى",
  "Total": "الإجمالي",
  "We couldn't start your session.": "مش قادرين نبدأ جلستك.",
  "Your recall, measured.": "مراجعتك، بالقياس.",
  "AI explanation unavailable": "شرح الذكاء الاصطناعي مش متاح",
  "Back to Recall": "رجوع للمراجعة",
  "Check Answer →": "اتأكد من الإجابة →",
  "Checking...": "بنتأكد...",
  "Correct answer.": "إجابة صحيحة.",
  "Could not start recall session.": "مش قادرين نبدأ جلسة المراجعة.",
  "Could not submit answer.": "مش قادرين نسلّم الإجابة.",
  "Finish Session": "خلّص الجلسة",
  "Good recall. Keep building on this concept.": "مراجعة كويسة. كمّل على المفهوم ده.",
  "Incorrect answer.": "إجابة غلط.",
  "Next Question →": "السؤال اللي بعده →",
  "Open my profile →": "افتح ملفي →",
  "Something went wrong while starting your recall session.": "حصلت مشكلة وإحنا بنبدأ الجلسة.",
  "Something went wrong while submitting your answer.": "حصلت مشكلة وإحنا بنسلّم إجابتك.",
  "Study aid only, quoted from your own material. It is not medical advice.": "مساعدة دراسية بس، مقتبسة من مادتك. مش نصيحة طبية.",
  "Study aid only. It is not medical advice.": "مساعدة دراسية بس. مش نصيحة طبية.",
  "This question has been added to your mistake history for review.": "السؤال ده اتضاف لسجل الأخطاء للمراجعة.",
  "Home": "الرئيسية",
  "YOUR PROGRESS": "تقدمك",
  "LEARN": "التعلّم",
  "choose them here": "اختارهم من هنا",
  "Next up this week is": "الجاي الأسبوع ده",
  "Ten minutes of recall now moves it up the schedule.": "عشر دقايق مراجعة دلوقتي بيقدّمه في الجدول.",
  "Answer a few questions and this card will tell you exactly what to do next.": "جاوب كام سؤال والكارت ده هيقولك بالظبط تعمل إيه بعد كده.",
  "Start today’s recall": "ابدأ مراجعة النهاردة",
  "Everything else is in the menu: exams, progress, review schedule, plans.": "كل الباقي في القائمة: الامتحانات، التقدم، جدول المراجعة، الخطط.",
  "ACCURACY": "الدقة",
  "All tools": "كل الأدوات",
  "Back to login": "رجوع لتسجيل الدخول",
  "DAY STREAK": "أيام متتابعة",
  "DUE TODAY": "مستحق النهاردة",
  "Educational support, not a substitute for clinical guidance.": "دعم تعليمي، ومش بديل عن الإرشاد الطبي.",
  "Exam Builder": "بناء الامتحان",
  "Keep going": "كمّل",
  "Medical Student": "طالب طب",
  "Mistake bank": "بنك الأخطاء",
  "Notes & Flashcards": "ملاحظات وبطاقات",
  "PDF, photo or text": "PDF أو صورة أو نص",
  "PICK UP WHERE YOU LEFT OFF": "كمّل من حيث وقفت",
  "Plans & Membership": "الخطط والاشتراك",
  "Preparing your recall space…": "بنجهّز مساحة المراجعة…",
  "Question Bank Admin": "إدارة بنك الأسئلة",
  "RECALLDOSE · Your knowledge, connected.": "RECALLDOSE · معرفتك كلها في مكان واحد.",
  "Search results": "نتائج البحث",
  "Start today’s recall": "ابدأ مراجعة النهاردة",
  "Upload & OCR": "ارفع المحاضرة",
  "Upload a lecture instead": "ارفع محاضرة بدل كده",
  "Upload a lecture": "ارفع محاضرة",
  "WORKSPACE": "مساحة العمل",
  "We couldn’t load your recall space": "مش قادرين نحمّل مساحة المراجعة",
  "Analytics": "التحليلات",
  "Anatomy Lab": "معمل التشريح",
  "Close menu": "اقفل القائمة",
  "Close navigation": "اقفل التنقل",
  "Could not sign out. Please try again.": "مش قادرين نسجّل الخروج. جرّب تاني.",
  "Could not sign out.": "مش قادرين نسجّل الخروج.",
  "Dismiss": "إغلاق",
  "Flashcards": "بطاقات المراجعة",
  "Mistake Bank": "بنك الأخطاء",
  "No wrong answers waiting. Missed questions land here.": "مفيش إجابات غلط مستنية. الأسئلة اللي تفوتك بتتجمع هنا.",
  "Open menu": "افتح القائمة",
  "Pharma Memory Lab": "معمل الفارما",
  "Please sign in and try again.": "سجّل الدخول وجرّب تاني.",
  "Recall Twin": "المراجعة المزدوجة",
  "Review Schedule": "جدول المراجعة",
  "Search your subjects": "دوّر في موادك",
  "Search your subjects…": "دوّر في موادك…",
  "Set your faculty and year": "حدّد كليتك وسنتك",
  "Sign out": "تسجيل الخروج",
  "Signing out…": "بنسجّل الخروج…",
  "Start with one recall session": "ابدأ بجلسة مراجعة واحدة",
  "Subjects & Curriculum": "المواد والمنهج",
  "Unable to load dashboard data.": "مش قادرين نحمّل بيانات لوحة التحكم.",
  "Unable to load your dashboard.": "مش قادرين نحمّل لوحة التحكم.",
  "Year not selected": "السنة مش محددة",
  "Your numbers": "أرقامك",
  "Your profile": "ملفك الشخصي",
  "Your session could not be loaded. Please sign in again.": "مش قادرين نحمّل جلستك. سجّل الدخول تاني.",
  "Back to Dashboard": "رجوع إلى لوحة التحكم",
  "Your knowledge, connected.": "معرفتك مترابطة.",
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
