# المحفوظ: سكشن المصادر القديم (Question resources)

> أرشيف للمرجع. الصفحة الحالية على `/question-resources` بقت **«مصادر مجانية»**.
> الملف ده محفوظ عشان نرجع له ونستلهم منه: نفس المحتوى، نفس التقسيم، ونفس ملاحظات الترخيص.
> الكود الأصلي موجود في تاريخ الجيت (ملف `src/pages/QuestionResources.tsx` قبل كوميت «Update RecallDose» اللي غيّر الصفحة).

## الشكل والتركيب

- **الراوت:** `/question-resources` (محمي بـ `ProtectedRoute`)، عنوان التاب: `Question resources · RecallDose`.
- **المكون:** `src/pages/QuestionResources.tsx` + ستايل `src/pages/question-resources.css`.
- **الهيكل:** `AppMast` + `AppRail` → هيدر (`qr-top`: رجوع لـ«Study workspace» + براند + `LanguageToggle`) → `qr-shell` → `qr-heading` (Eyebrow «ACADEMIC RESOURCE DIRECTORY» + h1 + وصف) → `qr-note` تحذير الترخيص → ثلاث مجموعات `qr-group` كل واحدة فيها `qr-grid` من `qr-card` → `qr-note qr-next-step` ختامي.
- **الكروت:** أيقونة حسب النوع (`bank` / `open` / `reference`)، تصنيف، اسم، وصف، سطر الوصول، صندوق تحذير `qr-caution`، ولينك «Open resource».
- **التفاعل:** كل مجموعة بتعرض أول 4 كروت وزرار «Show all in this group» يفتح الباقي (state `openGroups`).
- **الترجمة:** كل النصوص بتعدي على `t()` ومفاتيحها في `src/lib/i18n.tsx`.

## البيانات الأصلية (11 مصدر)

### مجموعة 1: Question banks & practice academies (`kind: bank`)

| الاسم | التصنيف | الوصول | اللينك |
| --- | --- | --- | --- |
| SimpleMed+ Question Bank | Pre-clinical medical MCQs | Free sample sets · account/premium limits apply | https://plus.simplemed.co.uk/quizzes |
| Elsevier ClinicalKey Student — Sample Questions | Publisher sample questions | Free sample questions · wider access may require institutional subscription | https://studenthub.elsevier.com/en/question-bank-medical/ |
| Pathway to Medicine | Multi-program practice | Free account-based practice | https://pathwaytomedicine.com/study/ |
| MDnerd MCQ Bank | Clinical and specialty MCQs | Free open-access practice | https://www.mdnerd.org/mcqs |
| DrSAQ | Short-answer and clinical reasoning | Free practice | https://drsaq.com/ |
| PYQPrep | Exam-style question practice | Free access according to provider | https://pyqprep.in/ |

وصف SimpleMed+: «Subject-based SBA practice across anatomy, physiology, pathology, pharmacology, embryology and body systems, with explanations.» — ملاحظة: «External practice only. Free access does not grant RecallDose permission to reproduce the questions or explanations.»

### مجموعة 2: Open materials for building RecallDose content (`kind: open`)

| الاسم | التصنيف | الوصول | اللينك |
| --- | --- | --- | --- |
| EnterMedSchool.org | Open medical-education resource catalog | Free resource catalog · non-commercial terms on the .org resource collection | https://www.entermedschool.org/en |
| OpenStax — Anatomy & Physiology (1e) | Open textbook for original question writing | Open textbook · CC BY 4.0 | https://openstax.org/books/anatomy-and-physiology/pages/preface |

ملاحظة EnterMedSchool: «The .org collection states non-commercial use and attribution. Because RecallDose may offer paid plans, do not adapt or redistribute these materials in paid product content without separate written permission. Link out only.»

ملاحظة OpenStax: «When adapting material, credit OpenStax and contributors, identify changes, and link the license. This is a textbook, not an official question bank; write original questions and review them.»

### مجموعة 3: Academic and biomedical references (`kind: reference`)

| الاسم | التصنيف | الوصول | اللينك |
| --- | --- | --- | --- |
| NCBI Bookshelf | Biomedical reference library | Free reading · rights vary by title | https://www.ncbi.nlm.nih.gov/books/ |
| PubMed Central — Open Access | Research-backed references | Free reading · reuse depends on each article license | https://pmc.ncbi.nlm.nih.gov/ |
| PubMed | Research discovery | Free search | https://pubmed.ncbi.nlm.nih.gov/ |

## نصوص الصفحة الأصلية (كما هي)

- Eyebrow: «ACADEMIC RESOURCE DIRECTORY»
- H1: «Build knowledge from *trusted sources.*»
- الوصف: «Curated question banks, medical academies and academic references for students across health-science programs.»
- صندوق التحذير: «Important: external access is not a content license» — «RecallDose links to these providers; it does not scrape or claim ownership of their questions. We can only import or adapt material when its exact license or written permission allows it. Imported questions must retain attribution, source URL, license details and academic-review status. Paid question banks and university exams are not copied into RecallDose.»
- عناوين المجموعات:
  1. «Question banks & practice academies» — «External platforms where students can practise. These are links, not imported question collections.»
  2. «Open materials for building RecallDose content» — «Resources whose individual license can support carefully attributed adaptation. Review each asset's terms before reuse.»
  3. «Academic and biomedical references» — «Reference sources for writing, checking and citing original educational questions.»
- الخاتمة: «How RecallDose will build its own trusted question bank» — «Prioritize original faculty/educator-written questions, student-contributed drafts and questions adapted from explicitly compatible open licenses. Keep every submission as DRAFT until the answer, explanation, source and academic reviewer are recorded and approved.»

## ملاحظات للاستلهام

- فكرة «صندوق التحذير» في كل كارت (الترخيص/الاستخدام) قوية وممكن ترجع تاني لو أضفنا مصادر مش مجانية.
- التقسيم بالـ `kind` (بنك أسئلة / مصدر مفتوح / مرجع) مفيد؛ السكشن الجديد بيقسم بالمادة والمرحلة بدل كده.
- زرار «Show all in this group» بيحل مشكلة الطول؛ السكشن الجديد بيستخدم فلاتر بدل الزرار.
