import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Check, Clock3, Crown, GraduationCap,
  ShieldCheck, Sparkles, WalletCards, Zap,
} from "lucide-react";
import { apiUrl } from "../lib/api";
import "./plans.css";

type Membership = {
  plan: string;
  status: string;
  trialDaysRemaining: number;
  trialEndsAt: string;
  message: string;
  paymentEnabled: boolean;
};

const plans = [
  {
    id: "free", name: "Free", eyebrow: "A steady start",
    subtitle: "The essential study space that stays yours after the trial.",
    icon: GraduationCap, price: "Free", priceNote: "No card required",
    features: [
      "Personal study dashboard and daily study tasks",
      "Core notes, flashcards and saved learning material",
      "Practice with available question-bank content",
      "Mistake review and basic progress tracking",
      "Access to the starter medical and health-science curriculum",
    ],
    limits: "Essential study tools with fair-use limits.",
  },
  {
    id: "plus", name: "Student Plus", eyebrow: "For everyday progress",
    subtitle: "More room for structured revision throughout the semester.",
    icon: Zap, featured: true, price: "Launch pricing soon",
    priceNote: "Monthly and annual options planned",
    features: [
      "Everything in Free",
      "Expanded study-material and revision limits",
      "Deeper exam review and topic-level progress",
      "More practice sessions and saved study sets",
      "Organized lecture workspace and revision planning",
    ],
    limits: "Final quotas will be published before paid access opens.",
  },
  {
    id: "pro", name: "Pro", eyebrow: "For intensive study",
    subtitle: "A higher-capacity workspace for demanding study periods.",
    icon: Crown, price: "Launch pricing soon",
    priceNote: "Monthly and annual options planned",
    features: [
      "Everything in Student Plus",
      "Higher study-material and processing allowances",
      "Advanced learning analytics and revision insights",
      "More detailed exam-performance breakdowns",
      "Early access to new non-AI study workflows",
    ],
    limits: "Capacity and included allowances will be stated clearly at launch.",
  },
];

export default function Plans() {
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
      .catch(() => {
        // Public plan information remains available if membership status cannot load.
      })
      .finally(() => {
        if (active) setMembershipLoading(false);
      });
    return () => { active = false; };
  }, []);

  const isTrial = membership?.status === "TRIALING" && membership.trialDaysRemaining > 0;

  return (
    <main className="plans-page">
      <header className="plans-top">
        <Link to="/"><ArrowLeft size={16} /> Back to RecallDose</Link>
        <Link to="/" className="plans-brand" aria-label="RecallDose home"><span>R</span> RECALLDOSE</Link>
      </header>

      <section className="plans-hero">
        <span className="plans-eyebrow"><WalletCards size={15} /> MEMBERSHIP & PLANS</span>
        <h1>A better way to build your <em>study rhythm.</em></h1>
        <p>
          Start with 60 days of complimentary access to the platform's currently available study tools.
          After your trial, your essential Free workspace remains available. Choose an upgrade only when it suits you.
        </p>
        <div className="plans-trial-note">
          <span className="plans-trial-icon"><Clock3 size={18} /></span>
          <div>
            <strong>60 days to explore RecallDose</strong>
            <span>No payment details required. Your account moves to Free after the trial unless you choose an available paid plan in the future.</span>
          </div>
        </div>
        {!membershipLoading && membership && (
          <p className="plans-membership-status" role="status">
            {isTrial
              ? `Your trial is active — ${membership.trialDaysRemaining} day${membership.trialDaysRemaining === 1 ? "" : "s"} remaining.`
              : membership.message}
          </p>
        )}
      </section>

      <section className="plans-grid" aria-label="RecallDose membership plans">
        {plans.map((plan) => {
          const Icon = plan.icon;
          return (
            <article key={plan.id} className={`plans-card ${plan.featured ? "plans-featured" : ""}`}>
              {plan.featured && <span className="plans-popular">MOST POPULAR</span>}
              <span className="plans-card-eyebrow">{plan.eyebrow}</span>
              <span className="plans-icon"><Icon size={21} /></span>
              <h2>{plan.name}</h2>
              <p className="plans-subtitle">{plan.subtitle}</p>
              <div className="plans-price"><strong>{plan.price}</strong><span>{plan.priceNote}</span></div>
              <ul>{plan.features.map((feature) => <li key={feature}><Check size={16} /><span>{feature}</span></li>)}</ul>
              <p className="plans-limit">{plan.limits}</p>
              {plan.id === "free" ? (
                <Link className="plans-action plans-action-secondary" to="/register">Create a free account<ArrowRight size={15} /></Link>
              ) : (
                <button className="plans-action plans-action-disabled" type="button" disabled aria-disabled="true">
                  Join the launch list<Clock3 size={15} />
                </button>
              )}
            </article>
          );
        })}
      </section>

      <section className="plans-ai-note">
        <Sparkles size={19} />
        <div>
          <strong>Specialist study assistance is being prepared</strong>
          <p>AI-powered tutoring and generation tools will be introduced after their quality, availability and usage limits are verified. They are not represented as active plan benefits yet.</p>
        </div>
      </section>

      <section className="plans-payments">
        <div className="plans-payment-copy">
          <ShieldCheck size={22} />
          <div>
            <h2>Clear terms before any payment</h2>
            <p>Paid checkout is not active. No payment is collected on this page. Final prices, included limits, renewal and cancellation terms will be shown before subscriptions open.</p>
          </div>
        </div>
        <div className="plans-methods">
          <span>Payment methods planned for Egypt</span>
          <strong>Fawry Plus</strong><strong>Orange Wallet</strong>
          <small>Subject to merchant onboarding and provider approval.</small>
        </div>
      </section>

      <p className="plans-footnote">
        RecallDose is an independent learning platform. Its starter curriculum is an organizational guide, not an official university syllabus or a substitute for your faculty's teaching materials.
      </p>
      <footer className="plans-footer">
        <span>© 2026 RecallDose</span>
        <a href="https://mariamnabilawad.vercel.app/" target="_blank" rel="noopener noreferrer">Designed & developed by Mariam Nabil Awad</a>
      </footer>
    </main>
  );
}
