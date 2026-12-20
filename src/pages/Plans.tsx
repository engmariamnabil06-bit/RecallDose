import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Check, Clock3, Crown, GraduationCap,
  ShieldCheck, Sparkles, WalletCards, Zap, BookOpen, Brain,
  FileText, Stethoscope, ClipboardList, type LucideIcon,
} from "lucide-react";
import { apiUrl } from "../lib/api";
import { useLanguage } from "../lib/i18n";
import Footer from "../components/Footer";
import "./plans.css";

type Membership = {
  plan: string;
  status: string;
  trialDaysRemaining: number;
  trialEndsAt: string;
  message: string;
  paymentEnabled: boolean;
  limits?: { aiPerMonth: number | null };
};

type Plan = {
  id: "free" | "plus" | "pro";
  name: string;
  eyebrow: string;
  subtitle: string;
  price: string;
  priceNote: string;
  icon: LucideIcon;
  featured?: boolean;
  included: string[];
  future: string[];
  note: string;
};

const platformFeatures = (t: (s: string) => string) => [
  {
    icon: Stethoscope,
    title: t("AI tutor on a medical model"),
    body: t("Ask a medical question and get an answer from a medical-tuned model, with the reasoning laid out. When its shared daily capacity is used up, a general model answers instead and says so at the top of the reply."),
  },
  {
    icon: FileText,
    title: t("Upload a lecture and have it read"),
    body: t("Upload a text PDF, TXT or MD file and the text is extracted for you, ready to study from or to send into the AI as material."),
  },
  {
    icon: Brain,
    title: t("Flashcards with a memory hook"),
    body: t("Save cards by subject, with a memory hook on the back, or ask the AI to write them from your own material."),
  },
  {
    icon: ClipboardList,
    title: t("Practice exams with the clock running"),
    body: t("Sit a timed exam with the answers hidden until you submit. Every wrong answer lands in your mistake bank."),
  },
  {
    icon: BookOpen,
    title: t("Notes by subject"),
    body: t("Keep your own notes, organised by subject, with no cap on how many you save."),
  },
  {
    icon: Sparkles,
    title: t("Study planner"),
    body: t("A plan built around your exam dates, so you know what to revise each day."),
  },
  {
    icon: ShieldCheck,
    title: t("Weak spots and mistake review"),
    body: t("See the topics you keep missing, and go back over the questions you got wrong."),
  },
  {
    icon: Zap,
    title: t("Daily dose"),
    body: t("A short set each day to keep your streak going and your recall sharp."),
  },
];

const planCards = (freeAiPerMonth: number | null, t: (s: string) => string, tn: (s: string, v: Record<string, string | number>) => string): Plan[] => [
  {
    id: "free",
    name: "Free",
    eyebrow: t("Your permanent study space"),
    subtitle: t("Everything you need to revise, with no card and no payment details."),
    icon: GraduationCap,
    price: "Free",
    priceNote: t("No card or payment details required"),
    included: [
      t("Dashboard, daily study plan, notes, flashcards, question practice and mistake review"),
      t("Progress tracking and the core curriculum"),
      tn("{n} AI requests a month across the tutor and the study tools", { n: freeAiPerMonth ?? 200 }),
      t("Unlimited saved notes, 5 uploads a day and 4 MB per file"),
    ],
    future: [],
    note: tn("After the 60-day trial this is what stays. Your {n} AI requests are your own, per calendar month, and reset at the start of the next one. They are counted separately from the medical model's shared daily capacity. Your notes are not capped on any plan.\n\nThe tutor answers from your own material whenever you have uploaded it. When it cannot, it gives a general answer and marks it as general, with a prompt to upload a lecture so the next answer comes from your notes.\n\nWhat it does then depends on what you ask. A clinical practice vignette, the kind that gives an age, a sex and findings but describes no real person, is answered from general medical knowledge even if you have uploaded nothing. A concept question with no material of yours to work from asks you for the material first, so you are never shown an answer that looks like it came from your lecture when it did not.\n\nBoth are study support only: not a diagnosis, and not care for a real patient.", { n: freeAiPerMonth ?? 200 }),
  },
  {
    id: "plus",
    name: "Student Plus",
    eyebrow: t("For everyday study progress"),
    subtitle: t("The same workspace, without the monthly AI count."),
    icon: Zap,
    featured: true,
    price: t("Price to be announced"),
    priceNote: t("Monthly and annual options planned"),
    included: [
      t("Everything in Free"),
      t("No monthly AI count: the tutor and the study tools keep answering while the plan is active"),
      t("The study planner and weakness analysis, which stop at the end of the trial on Free"),
      t("Unlimited saved notes, 40 uploads a day and 4 MB per file"),
    ],
    future: [
      t("Photo and OCR reading: photograph a page or a slide and have its text read for you"),
      t("Longer medical-model answers, so the medical model keeps answering after the shared daily capacity is gone"),
      t("Price and checkout, to be announced"),
    ],
    note: t("Paid access is not open yet, so nothing on this page can be bought today. While a paid plan is active the AI count is unlimited under fair use. Notes are never capped on any plan; the upload and file-size numbers above are the ones the server enforces now."),
  },
  {
    id: "pro",
    name: "Pro",
    eyebrow: t("For intensive study periods"),
    subtitle: t("The same features as Student Plus, with the largest daily upload count."),
    icon: Crown,
    price: t("Price to be announced"),
    priceNote: t("Monthly and annual options planned"),
    included: [
      t("Everything in Student Plus"),
      t("Unlimited saved notes, 80 uploads a day and 4 MB per file"),
    ],
    future: [
      t("AI Oral Exam, one question at a time, with written answers graded"),
      t("Photo and OCR reading for scanned pages and photographed slides"),
      t("The longest medical-model answers of the three plans"),
    ],
    note: t("Same features as Student Plus. What Pro adds today is a larger daily upload count, with the same file size and no note limit. The upload number is enforced by the server, and the planned items above are not built yet."),
  },
];

export default function Plans() {
  const { t, tn } = useLanguage();
  // The number comes from the same server value the gate enforces, so the page
  // cannot promise an allowance the API refuses.

  const [membership, setMembership] = useState<Membership | null>(null);
  const [membershipLoading, setMembershipLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/plans/me"), { credentials: "include" })
      .then(async (response) => {
        if (response.status === 401) return null;
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || t("Membership status is temporarily unavailable."));
        return payload as Membership;
      })
      .then((payload) => {
        if (active && payload) setMembership(payload);
      })
      .catch(() => undefined)
      .finally(() => { if (active) setMembershipLoading(false); });
    return () => { active = false; };
  }, []);

  const isTrial = membership?.status === "TRIALING" && membership.trialDaysRemaining > 0;
  // The same server value the AI gate enforces, so the card and the API agree.
  const plans = planCards(membership?.limits?.aiPerMonth ?? 200, t, tn);

  return (
    <>
    <main className="plans-page">
      <header className="plans-top">
        <Link to="/"><ArrowLeft size={16} /> {t("Back to RecallDose")}</Link>
        <Link to="/" className="plans-brand" aria-label={t("RecallDose home")}><span>R</span> RECALLDOSE</Link>
      </header>

      <section className="plans-hero">
        <span className="plans-eyebrow"><WalletCards size={15} /> {t("MEMBERSHIP & PLANS")}</span>
        <h1>{t("A better way to build your")} <em>{t("study rhythm.")}</em></h1>
        <p>{t("Three membership levels. Start with 60 days of access to everything, then keep your Free workspace for as long as you need it. Nothing is charged today: the paid plans are not open yet, and their prices will be published before checkout launches.")}</p>
        <div className="plans-trial-note">
          <span className="plans-trial-icon"><Clock3 size={18} /></span>
          <div>
            <strong>{t("60 days to explore RecallDose")}</strong>
            <span>{t("No payment details required. When the trial ends, your account continues on Free. Paid plans are not open yet; what each one adds is listed below, and their prices will be published before checkout launches.")}</span>
          </div>
        </div>
        {!membershipLoading && membership && (
          <p className="plans-membership-status" role="status">
            {isTrial ? (membership.trialDaysRemaining === 1 ? tn("Your trial is active — {days} day remaining.", { days: membership.trialDaysRemaining }) : tn("Your trial is active — {days} days remaining.", { days: membership.trialDaysRemaining })) : membership.message}
          </p>
        )}
      </section>

      <section className="plans-features" aria-label={t("What you can do on RecallDose today")}>
        <span className="plans-eyebrow"><Sparkles size={15} /> {t("WHAT YOU CAN DO TODAY")}</span>
        <h2>{t(t("Everything below is built and working."))}</h2>
        <p>{t("These are the parts of RecallDose a student can use right now. Which plan you need for each is spelled out in the tiers underneath.")}</p>
        <div className="plans-feature-grid">
          {platformFeatures(t).map((feature) => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className="plans-feature">
                <span className="plans-feature-icon"><Icon size={18} /></span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="plans-grid" aria-label={t("RecallDose membership plans")}>
        {plans.map((plan) => {
          const Icon = plan.icon;
          return (
            <article id={`plan-${plan.id}`} key={plan.id} className={`plans-card ${plan.featured ? "plans-featured" : ""}`}>
              {plan.featured && <span className="plans-popular">{t(t("PLANNED STUDENT FAVORITE"))}</span>}
              <span className="plans-card-eyebrow">{plan.eyebrow}</span>
              <span className="plans-icon"><Icon size={21} /></span>
              <h2>{t(plan.name)}</h2>
              <p className="plans-subtitle">{plan.subtitle}</p>
              {plan.price !== plan.name && <div className="plans-price"><strong>{t(plan.price)}</strong><span>{plan.priceNote}</span></div>}

              <div className="plans-feature-group">
                <h3><Check size={14} /> {t("Core features")}</h3>
                <ul>{plan.included.map((feature) => <li key={feature}><Check size={15} /><span>{feature}</span></li>)}</ul>
              </div>
              <div className="plans-feature-group plans-future-group">
                <h3><Sparkles size={14} /> {t("Planned plan benefits")}</h3>
                <ul>{plan.future.map((feature) => <li key={feature}><Sparkles size={14} /><span>{feature}</span></li>)}</ul>
              </div>
              <p className="plans-limit">
                {plan.note}
              </p>
              {plan.id === "free" ? (
                <Link className="plans-action plans-action-secondary" to="/register">{t("Create a free account")} <ArrowRight size={15} /></Link>
              ) : (
                <button className="plans-action plans-action-disabled" type="button" disabled aria-disabled="true">{t("Paid access opens later")} <Clock3 size={15} /></button>
              )}
            </article>
          );
        })}
      </section>

      {/*
        The engineering note that used to sit here (model families, checkpoints,
        licences, the Medical Brain layer) is deliberately not on a student's
        screen: it reads as internal notes. The substance lives in
        server/ai/medical-brain.ts and server/ai/providers.ts, where the model
        families and the safety rules are actually enforced. What a medical
        student does need in front of them is the one line below.
      */}
      <p className="plans-study-aid">
        <span lang="en">{t(t("A study aid, not a substitute for a doctor's judgement."))}</span>
        <span lang="ar" dir="rtl">أداة مساعدة للدراسة، وليست بديلاً عن حكم الطبيب.</span>
      </p>

      <section className="plans-payments">
        <div className="plans-payment-copy">
          <ShieldCheck size={22} />
          <div>
            <h2>{t(t("Payment methods are prepared, not activated"))}</h2>
            <p>{t("No checkout is connected and no payment is collected. Final prices, limits, renewal terms and cancellation details will appear before subscriptions open.")}</p>
          </div>
        </div>
        <div className="plans-methods">
          <span>{t(t("Planned payment options in Egypt"))}</span>
          <strong>Fawry Plus <small>{t(t("Coming soon"))}</small></strong>
          <strong>Orange Wallet <small>{t(t("Coming soon"))}</small></strong>
          <small>{t(t("Activation depends on merchant onboarding, provider approval and secure webhook testing."))}</small>
        </div>
      </section>

      <div className="plans-benefit-summary" aria-label={t("Plan highlights")}>
        <span><BookOpen size={16} /> {t("Study workspace")}</span>
        <span><FileText size={16} /> {t("Lecture tools")}</span>
        <span><ClipboardList size={16} /> {t("Exam practice")}</span>
        <span><Stethoscope size={16} /> {t("Medical AI learning")}</span>
      </div>

      <p className="plans-footnote">{t("RecallDose is an independent learning platform. Its starter curriculum is an organizational guide, not an official university syllabus or a substitute for your faculty's teaching materials. AI outputs are study aids and must be checked against trusted course references.")}</p>
    </main>
    <Footer />
    </>
  );
}
