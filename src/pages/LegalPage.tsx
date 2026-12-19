import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, ShieldCheck, FileText } from "lucide-react";
import { useMemo } from "react";
import { useLanguage } from "../lib/i18n";
import "./legal-page.css";

export default function LegalPage() {
  const { t, isArabic } = useLanguage();
  const location = useLocation();
  const isPrivacy = useMemo(() => location.pathname === "/privacy", [location.pathname]);
  return (
    <main className="legal-page">
      <header className="legal-top"><Link to="/"><ArrowLeft size={16}/> Back to RecallDose</Link><span><b>R</b> RECALLDOSE</span></header>
      <article className="legal-card">
        <span className="legal-kicker">{isPrivacy ? <ShieldCheck size={16}/> : <FileText size={16}/>} RECALLDOSE · {isPrivacy ? t("PRIVACY INFORMATION") : t("TERMS OF USE")}</span>
        <h1>{isPrivacy ? t("Your study data and privacy") : t("Terms for using RecallDose")}</h1>
        <p className="legal-updated">Last updated: 13 December 2026</p>
        {isPrivacy ? (
          <>
            <h2>Information used by the platform</h2>
            <p>RecallDose may store account and study-profile details such as your name, email address, Egyptian university, faculty, academic year and selected specialty. Study tools can store your notes, flashcards, saved questions, progress and uploaded study materials.</p>
            <h2>AI and uploaded course material</h2>
            <p>When you submit a question, lecture excerpt or extracted file content to an AI feature, that content is processed by the medical-model endpoint configured by the platform operator to produce the requested study response. Keep API credentials on the server. Never upload patient-identifying information, medical records, or confidential university material that you are not permitted to share.</p>
            <h3>What the oral exam sends to the model</h3>
            <p>The oral exam writes its questions from your own material, so it sends text to the model. When you pick one of your saved notes, up to 12,000 characters of that note are sent. When you paste a section of a lecture into the exam, that pasted text is sent the same way. Nothing else from your account goes with it: not your name, your email, your phone number or your account id.</p>
            <p>Marking works the same way. The question, its four options, the answer key and the words your answer was transcribed into are sent to the model to be marked. Mistakes you have saved can also be explained the same way, together with the passage from your own notes that the explanation quotes.</p>
            {isArabic ? (
              <p dir="rtl" lang="ar">الامتحان الشفوي بيكتب أسئلته من مادتك انتي، فبيبعت نص للموديل. لما تختاري واحدة من مذكراتك، بيتبعت منها لحد ١٢٠٠٠ حرف. ولما تلصقي جزء من المحاضرة في الامتحان، النص اللي لصقتيه بيتبعت بنفس الطريقة. مفيش حاجة تانية من حسابك بتتبعت معاه: لا اسمك، ولا إيميلك، ولا رقم تليفونك، ولا رقم حسابك.</p>
            ) : (
              <p>The oral exam writes its questions from your own material, so it sends text to the model. When you choose one of your saved notes, up to 12,000 characters of it are sent. When you paste a section of a lecture into the exam, the text you pasted is sent the same way. Nothing else from your account goes with it: not your name, your email, your phone number or your account number.</p>
            )}
            {isArabic ? (
              <p dir="rtl" lang="ar">التصحيح بيشتغل بنفس الطريقة: السؤال، واختياراته الأربعة، والإجابة الصح، والكلام اللي اتسمع منك بيتحول لنص وبيتبعت للموديل علشان يتصحح. وأي غلطة محفوظة عندك ممكن تتشرح بنفس الطريقة، ومعاها المقطع من مذكراتك اللي الشرح بيقتبس منه.</p>
            ) : (
              <p>Marking works the same way: the question, its four options, the answer key and the words your answer was transcribed into are sent to the model to be marked. A saved mistake can be explained the same way, with the passage from your notes that the explanation quotes.</p>
            )}
            <h2>File handling</h2>
            <p>Uploaded files and extracted text are handled by the application server. The current development configuration uses server file storage; it must be backed by private durable storage and an appropriate retention policy before public production use. Do not treat this service as a medical-record repository or a long-term archive.</p>
            <h2>Security and account access</h2>
            <p>Use a unique password and sign out on shared devices. Do not send passwords, API keys, or other credentials through chat, notes or uploaded files. Access to account information is tied to your authenticated session.</p>
            <h2>Questions or deletion requests</h2>
            <p>You can close your account and delete everything in it at any time from your profile. Until you do, your notes, uploads and answers stay tied to your account, and nothing is shared with another student.</p>
          </>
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
        <div className="legal-links"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/plans">Membership plans</Link></div>
      </article>
      <footer className="legal-footer">© {new Date().getFullYear()} RecallDose · Designed & developed by <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer">Mariam Nabil Awad</a></footer>
    </main>
  );
}
