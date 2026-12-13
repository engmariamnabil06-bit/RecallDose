import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Check, Clock3, Crown, GraduationCap,
  ShieldCheck, Sparkles, WalletCards, Zap, BookOpen, Brain,
  FileText, Stethoscope, ClipboardList, type LucideIcon,
} from "lucide-react";
import { apiUrl } from "../lib/api";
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

const planCards = (freeAiPerMonth: number | null): Plan[] => [
  {
    id: "free",
    name: "Free",
    eyebrow: "Your permanent study space",
    subtitle: "Keep the essentials after your complimentary trial ends.",
    icon: GraduationCap,
    price: "Free",
    priceNote: "No card or payment details required",
    included: [
      "Personal dashboard, daily study plan and core curriculum",
      "Notes, saved flashcards and question practice",
      "Mistake review and essential progress tracking",
      "Access to available learning resources and study tools",
      `${freeAiPerMonth ?? 200} AI uses per month with the medical-only AI tutor`,
    ],
    future: [
      "Basic voice dictation and read-aloud through supported browsers",
      "Basic saved-material and study-history capacity",
    ],
    note: `The Free workspace stays available after the 60-day trial. Your ${freeAiPerMonth ?? 200} AI uses are per calendar month and reset at the start of the next one; when they run out, notes, flashcards, question practice, mistakes and progress keep working.`,
  },
  {
    id: "plus",
    name: "Student Plus",
    eyebrow: "For everyday study progress",
    subtitle: "More guided learning and revision support across the semester.",
    icon: Zap,
    featured: true,
    price: "Price to be announced",
    priceNote: "Monthly and annual options planned",
    included: [
      "Everything in Free",
      "Expanded exam practice and topic-level progress insights",
      "More room for saved notes, cards and lecture materials",
      "Structured revision planning and subject workspaces",
    ],
    future: [
      "Medical AI Tutor, Dr. Subject and Mistake Explainer",
      "Lecture simplification, mnemonics and AI flashcard creation",
      "Unlimited medical AI requests while the plan is active",
      "Voice question input and response read-aloud where supported",
    ],
    note: "Designed for regular revision. AI requests are unlimited while the plan is active; document and saved-study capacity will be confirmed before paid plans open.",
  },
  {
    id: "pro",
    name: "Pro",
    eyebrow: "For intensive study periods",
    subtitle: "A higher-capacity workspace for advanced medical learning.",
    icon: Crown,
    price: "Price to be announced",
    priceNote: "Monthly and annual options planned",
    included: [
      "Everything in Student Plus",
      "The highest planned document and saved-study capacity",
      "Deeper performance insights and revision recommendations",
    ],
    future: [
      "AI Oral Exam with one-question-at-a-time assessment",
      "Lecture-Grounded Answers using uploaded course material",
      "University-style exam coaching from your own reference papers",
      "Advanced Anatomy, Pharmacology and subject-specific medical modes",
      "MedGemma 2 multimodal workflows when validated and enabled",
      "Unlimited medical AI requests, including the AI Oral Exam",
    ],
    note: "Built for heavier study use. AI requests are unlimited while the plan is active; document storage and saved-study capacity have fair-use limits that will be stated clearly before checkout launches.",
  },
];

export default function Plans() {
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
        if (!response.ok) throw new Error(payload.message || "Membership status is temporarily unavailable.");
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
  const plans = planCards(membership?.limits?.aiPerMonth ?? 200);

  return (
    <>
    <main className="plans-page">
      <header className="plans-top">
        <Link to="/"><ArrowLeft size={16} /> Back to RecallDose</Link>
        <Link to="/" className="plans-brand" aria-label="RecallDose home"><span>R</span> RECALLDOSE</Link>
      </header>

      <section className="plans-hero">
        <span className="plans-eyebrow"><WalletCards size={15} /> MEMBERSHIP & PLANS</span>
        <h1>A better way to build your <em>study rhythm.</em></h1>
        <p>Explore the three membership levels planned for RecallDose. Start with 60 days of access to the platform's available study features, then keep your essential Free workspace for as long as you need it.</p>
        <div className="plans-trial-note">
          <span className="plans-trial-icon"><Clock3 size={18} /></span>
          <div>
            <strong>60 days to explore RecallDose</strong>
            <span>No payment details required. When the trial ends, your account continues on Free unless you choose a paid plan after checkout becomes available.</span>
          </div>
        </div>
        {!membershipLoading && membership && (
          <p className="plans-membership-status" role="status">
            {isTrial ? `Your trial is active — ${membership.trialDaysRemaining} day${membership.trialDaysRemaining === 1 ? "" : "s"} remaining.` : membership.message}
          </p>
        )}
      </section>

      <section className="plans-grid" aria-label="RecallDose membership plans">
        {plans.map((plan) => {
          const Icon = plan.icon;
          return (
            <article id={`plan-${plan.id}`} key={plan.id} className={`plans-card ${plan.featured ? "plans-featured" : ""}`}>
              {plan.featured && <span className="plans-popular">PLANNED STUDENT FAVORITE</span>}
              <span className="plans-card-eyebrow">{plan.eyebrow}</span>
              <span className="plans-icon"><Icon size={21} /></span>
              <h2>{plan.name}</h2>
              <p className="plans-subtitle">{plan.subtitle}</p>
              <div className="plans-price"><strong>{plan.price}</strong><span>{plan.priceNote}</span></div>

              <div className="plans-feature-group">
                <h3><Check size={14} /> Core features</h3>
                <ul>{plan.included.map((feature) => <li key={feature}><Check size={15} /><span>{feature}</span></li>)}</ul>
              </div>
              <div className="plans-feature-group plans-future-group">
                <h3><Sparkles size={14} /> Planned plan benefits</h3>
                <ul>{plan.future.map((feature) => <li key={feature}><Sparkles size={14} /><span>{feature}</span></li>)}</ul>
              </div>
              <p className="plans-limit">{plan.note}</p>
              {plan.id === "free" ? (
                <Link className="plans-action plans-action-secondary" to="/register">Create a free account <ArrowRight size={15} /></Link>
              ) : (
                <button className="plans-action plans-action-disabled" type="button" disabled aria-disabled="true">Paid access opens later <Clock3 size={15} /></button>
              )}
            </article>
          );
        })}
      </section>

      <section className="plans-ai-note">
        <Brain size={19} />
        <div>
          <strong>Medical-only AI architecture — not a general chatbot</strong>
          <p>MedGemma 2 is the primary candidate for the medical foundation model, with only medically tuned alternatives such as Med42, BioMistral or Meditron accepted as failover models. RecallDose Medical Brain adds structured teaching, source handling, retrieval checks and safety rules; it is a software layer, not a separately trained foundation model. A medical model name is not a safety guarantee: each exact checkpoint, its license and its advisory must be reviewed, then it must pass clinician-reviewed medical-education tests before production use. Some research model cards explicitly warn against production medical generation. General-purpose Gemini is not used for medical answers.</p>
          <p className="plans-model-note">Voice input and read-aloud are prepared as browser/device speech features. A separate medical speech pipeline (such as MedASR or MedGemma 2 E4B audio) can be connected after testing; speech output is not itself a medical answer model.</p>
          <a className="plans-model-link" href="https://developers.google.com/health-ai-developer-foundations/medgemma/" target="_blank" rel="noopener noreferrer">Official MedGemma documentation ↗</a>
        </div>
      </section>

      <section className="plans-payments">
        <div className="plans-payment-copy">
          <ShieldCheck size={22} />
          <div>
            <h2>Payment methods are prepared, not activated</h2>
            <p>No checkout is connected and no payment is collected. Final prices, limits, renewal terms and cancellation details will appear before subscriptions open.</p>
          </div>
        </div>
        <div className="plans-methods">
          <span>Planned payment options in Egypt</span>
          <strong>Fawry Plus <small>Coming soon</small></strong>
          <strong>Orange Wallet <small>Coming soon</small></strong>
          <small>Activation depends on merchant onboarding, provider approval and secure webhook testing.</small>
        </div>
      </section>

      <div className="plans-benefit-summary" aria-label="Plan highlights">
        <span><BookOpen size={16} /> Study workspace</span>
        <span><FileText size={16} /> Lecture tools</span>
        <span><ClipboardList size={16} /> Exam practice</span>
        <span><Stethoscope size={16} /> Medical AI learning</span>
      </div>

      <p className="plans-footnote">RecallDose is an independent learning platform. Its starter curriculum is an organizational guide, not an official university syllabus or a substitute for your faculty's teaching materials. AI outputs are study aids and must be checked against trusted course references.</p>
    </main>
    <Footer />
    </>
  );
}
