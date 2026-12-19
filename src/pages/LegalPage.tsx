import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, ArrowRight, ShieldCheck, FileText } from "lucide-react";
import { useMemo } from "react";
import { useLanguage } from "../lib/i18n";
import "./legal-page.css";

type Paragraph = { en: string; ar: string };
type Section = { heading: { en: string; ar: string }; body: Paragraph[] };

const privacySections: Section[] = [
  {
    heading: { en: "Information used by the platform", ar: "المعلومات التي تستخدمها المنصة" },
    body: [
      {
        en: "RecallDose may store account and study-profile details such as your name, email address, Egyptian university, faculty, academic year and selected specialty. Study tools can store your notes, flashcards, saved questions, progress and uploaded study materials.",
        ar: "قد تحتفظ RecallDose ببيانات الحساب والملف الدراسي، مثل الاسم والبريد الإلكتروني والجامعة المصرية والكلية والسنة الدراسية والتخصص المختار. وقد تحتفظ أدوات المذاكرة بمذكراتك وبطاقاتك وأسئلتك المحفوظة وتقدمك والمواد الدراسية التي رفعتها.",
      },
    ],
  },
  {
    heading: { en: "AI and uploaded course material", ar: "الذكاء الاصطناعي والمواد الدراسية المرفوعة" },
    body: [
      {
        en: "When you submit a question, lecture excerpt or extracted file content to an AI feature, that content is processed by the model providers the platform uses, in order to produce the study response you asked for. Keep API credentials on the server. Never upload patient-identifying information, medical records, or confidential university material that you are not permitted to share.",
        ar: "عندما ترسل سؤالًا أو مقطعًا من محاضرة أو نصًا مستخرجًا من ملف إلى إحدى أدوات الذكاء الاصطناعي، تتم معالجة هذا المحتوى عبر مزوّدي النماذج الذين تستخدمهم المنصة، لإنتاج الرد الدراسي الذي طلبته. تبقى بيانات الاعتماد الخاصة بالواجهات البرمجية على الخادم. لا ترفع بيانات تحدد هوية مريض، ولا سجلات طبية، ولا مواد جامعية سرية غير مسموح لك بمشاركتها.",
      },
      {
        en: "The medical answers in the tutor are produced by an external third-party model host, which receives your question and the material the answer is drawn from. The study tools, such as question generation, answer explanations, the review planner, oral-exam questions, lecture summaries and photo reading, are processed through Google's Gemini API, with a second provider as fallback.",
        ar: "تُنتَج الإجابات الطبية في المدرّس عبر مزوّد خارجي للنماذج، وهو طرف ثالث يستقبل سؤالك والمادة التي تُستخرج منها الإجابة. أما أدوات المذاكرة، مثل توليد الأسئلة وشرح الإجابات وخطة المراجعة وأسئلة الامتحان الشفوي وملخص المحاضرات وقراءة الصور، فتُعالج عبر واجهة Gemini من Google، مع مزوّد آخر كبديل.",
      },
      {
        en: "RecallDose currently uses the free tier of these AI services. On a free tier, the content you send may be used by the provider to improve its products, and may be reviewed by people. Do not send anything you would not want handled that way: no patient information, no medical records, and no confidential university material.",
        ar: "تستخدم RecallDose حاليًا الطبقة المجانية من خدمات الذكاء الاصطناعي هذه. وفي الطبقة المجانية قد يستخدم المزوّد المحتوى الذي ترسله لتحسين منتجاته، وقد يراجعه أشخاص. لذلك لا ترسل ما لا تقبل معالجته بهذه الطريقة: لا بيانات مرضى، ولا سجلات طبية، ولا مواد جامعية سرية.",
      },
    ],
  },
  {
    heading: { en: "What the oral exam sends to the model", ar: "ما يرسله الامتحان الشفوي إلى النموذج" },
    body: [
      {
        en: "The oral exam writes its questions from your own material, so it sends text to the model. When you choose one of your saved notes, up to 12,000 characters of it are sent. When you paste a section of a lecture into the exam, the text you pasted is sent the same way. Nothing else from your account goes with it: not your name, your email, your phone number or your account number.",
        ar: "يكتب الامتحان الشفوي أسئلته من مادتك الخاصة، ولذلك يرسل نصًا إلى النموذج. عند اختيار إحدى مذكراتك المحفوظة يُرسل منها ما يصل إلى ١٢٠٠٠ حرف. وعند لصق جزء من محاضرة داخل الامتحان، يُرسل النص الذي لصقته بالطريقة نفسها. ولا يُرسل معه أي شيء آخر من حسابك: لا اسمك، ولا بريدك الإلكتروني، ولا رقم هاتفك، ولا معرّف حسابك.",
      },
      {
        en: "Marking works the same way: the question, its four options, the answer key and the words your answer was transcribed into are sent to the model to be marked. A saved mistake can be explained the same way, with the passage from your notes that the explanation quotes.",
        ar: "والتصحيح يعمل بالطريقة نفسها: يُرسل السؤال واختياراته الأربعة والإجابة الصحيحة والكلمات التي حُوّلت إليها إجابتك إلى النموذج ليصححها. ويمكن أيضًا شرح أي خطأ محفوظ لديك بالطريقة نفسها، مع المقطع من مذكراتك الذي يقتبس منه الشرح.",
      },
    ],
  },
  {
    heading: { en: "File handling", ar: "التعامل مع الملفات" },
    body: [
      {
        en: "Uploaded files and extracted text are handled by the application server. The current development configuration uses server file storage; it must be backed by private durable storage and an appropriate retention policy before public production use. Do not treat this service as a medical-record repository or a long-term archive.",
        ar: "يتولى خادم التطبيق التعامل مع الملفات المرفوعة والنص المستخرج منها. الإعداد الحالي قيد التطوير يستخدم تخزين الملفات على الخادم، ويجب أن يستند إلى تخزين خاص دائم وسياسة احتفاظ مناسبة قبل الاستخدام العام في الإنتاج. لا تعتبر هذه الخدمة مستودعًا للسجلات الطبية ولا أرشيفًا طويل الأجل.",
      },
    ],
  },
  {
    heading: { en: "Security and account access", ar: "الأمان والوصول إلى الحساب" },
    body: [
      {
        en: "Use a unique password and sign out on shared devices. Do not send passwords, API keys, or other credentials through chat, notes or uploaded files. Access to account information is tied to your authenticated session.",
        ar: "استخدم كلمة مرور فريدة، وسجّل الخروج على الأجهزة المشتركة. لا ترسل كلمات المرور أو مفاتيح الواجهات البرمجية أو أي بيانات دخول أخرى عبر المحادثات أو المذكرات أو الملفات المرفوعة. الوصول إلى معلومات الحساب مرتبط بجلستك الموثقة بعد تسجيل الدخول.",
      },
    ],
  },
  {
    heading: { en: "Questions or deletion requests", ar: "الأسئلة وطلبات الحذف" },
    body: [
      {
        en: "We keep your data until you delete your account.",
        ar: "نحتفظ ببياناتك إلى أن تحذف حسابك.",
      },
      {
        en: "You can close your account and delete everything in it at any time from your profile. Until you do, your notes, uploads and answers stay tied to your account, and nothing is shared with another student.",
        ar: "يمكنك إغلاق حسابك وحذف كل ما فيه في أي وقت من صفحة ملفك الشخصي. وإلى أن تفعل ذلك، تبقى مذكراتك وملفاتك المرفوعة وإجاباتك مرتبطة بحسابك، ولا يُشارك منها شيء مع أي طالب آخر.",
      },
    ],
  },
];

export default function LegalPage() {
  const { t, isArabic } = useLanguage();
  const location = useLocation();
  const isPrivacy = useMemo(() => location.pathname === "/privacy", [location.pathname]);
  return (
    <main className="legal-page">
      <header className="legal-top"><Link to="/">{isArabic ? <ArrowRight size={16}/> : <ArrowLeft size={16}/>} {t("Back to RecallDose")}</Link><span><b>R</b> RECALLDOSE</span></header>
      <article className="legal-card">
        <span className="legal-kicker">{isPrivacy ? <ShieldCheck size={16}/> : <FileText size={16}/>} RECALLDOSE · {isPrivacy ? t("PRIVACY INFORMATION") : t("TERMS OF USE")}</span>
        <h1>{isPrivacy ? t("Your study data and privacy") : t("Terms for using RecallDose")}</h1>
        <p className="legal-updated">{t("Last updated: 13 December 2026")}</p>
        {isPrivacy ? (
          privacySections.map((section) => (
            <section key={section.heading.en}>
              <h2>{isArabic ? section.heading.ar : section.heading.en}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph.en}>{isArabic ? paragraph.ar : paragraph.en}</p>
              ))}
            </section>
          ))
        ) : (
          <>
            <h2>Educational purpose only</h2>
            <p>RecallDose is a learning and revision platform for medical and health-science students. Its content, AI responses, question explanations and study plans are educational aids only. They are not medical advice, diagnosis, prescribing instructions, clinical decision support or a substitute for an instructor, clinician, official course material or current authoritative references.</p>
            <h2>Verify medical information</h2>
            <p>Medical knowledge, drug information, guidelines and curricula change. You are responsible for checking answers against current course-approved resources and for following your university's official study plan and examination rules.</p>
            <h2>Use of uploads</h2>
            <p>Only upload files you have the right to use. Do not submit patient-identifying information, clinical records, passwords, confidential examinations or material whose sharing is prohibited by your university or its rights holder.</p>
            <h2>Accounts and acceptable use</h2>
            <p>Keep your login details private. Do not attempt to access another learner's information, disrupt the service, reverse engineer security controls, or use the platform to make real-patient treatment decisions.</p>
            <h2>Membership and payments</h2>
            <p>Free, Student Plus and Pro describe the planned membership structure. Paid prices, quotas, renewal terms and checkout will be shown before activation. Fawry Plus and Orange Wallet are currently planned payment methods only; no payment is collected through this website at this stage.</p>
          </>
        )}
        <div className="legal-links"><Link to="/terms">{t("Terms")}</Link><Link to="/privacy">{t("Privacy")}</Link><Link to="/plans">{t("Membership plans")}</Link></div>
      </article>
      <footer className="legal-footer">© {new Date().getFullYear()} RecallDose · {t("Designed & developed by")} <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer">Mariam Nabil Awad</a></footer>
    </main>
  );
}
