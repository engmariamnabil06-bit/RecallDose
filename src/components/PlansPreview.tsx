import { Link } from "react-router-dom";
import { useLanguage } from "../lib/i18n";
import { ArrowRight, Check, Clock3, Crown, GraduationCap, WalletCards, Zap } from "lucide-react";

import SectionScreen from "./landing/SectionScreen";
const plans = [
  {
    id: "free",
    name: "Free",
    icon: GraduationCap,
    status: "AVAILABLE",
    statusClass: "is-available",
    price: "Free",
    description: "Your permanent study space, with a 60-day trial of available features for new accounts.",
    features: [
      "Personal dashboard and daily study plan",
      "Notes, flashcards and available practice questions",
      "Mistake review and essential progress tracking",
    ],
    action: "Create a free account",
    href: "/register",
  },
  {
    id: "plus",
    name: "Student Plus",
    icon: Zap,
    status: "COMING SOON",
    statusClass: "is-coming",
    price: "Price announced later",
    description: "More guided learning and revision support.",
    features: [
      "Everything in Free",
      "Medical AI Tutor, Dr. Subject and Mistake Explainer",
      "Lecture simplification, mnemonics and AI flashcards",
      "More lecture, revision and study-material capacity",
    ],
    action: "View planned benefits",
    href: "/plans#plan-plus",
  },
  {
    id: "pro",
    name: "Pro",
    icon: Crown,
    status: "COMING SOON",
    statusClass: "is-coming",
    price: "Price announced later",
    description: "A higher-capacity workspace for intensive study.",
    features: [
      "Everything in Student Plus",
      "AI Oral Exam and Lecture-Grounded study",
      "University-style exam coaching from your reference papers",
      "Advanced Anatomy, Pharmacology and other medical subject modes",
    ],
    action: "View planned benefits",
    href: "/plans#plan-pro",
  },
];

export default function PlansPreview() {
  const { t } = useLanguage();
  return (
    <section className="home-plans-section" id="plans" aria-labelledby="home-plans-title">
      <div className="home-plans-orb home-plans-orb-one" aria-hidden="true" />
      <div className="home-plans-orb home-plans-orb-two" aria-hidden="true" />
      <div className="home-plans-inner">
        <div className="home-plans-heading">
          <span className="home-plans-eyebrow"><WalletCards size={15} /> RECALLDOSE MEMBERSHIP</span>
          <h2 id="home-plans-title">{t("A plan for every")} <em>{t("study stage.")}</em></h2>
          <p>{t("New accounts get 60 days to explore the available study features, then keep the essential Free workspace. Student Plus and Pro are being prepared, with their benefits and prices shown before paid access opens.")}</p>
        </div>

        <div className="home-plans-grid">
          {plans.map((plan) => {
            const Icon = plan.icon;
            return (
              <article className={`home-plan-card ${plan.id === "plus" ? "home-plan-featured" : ""}`} key={plan.id}>
                <div className="home-plan-card-top">
                  <span className="home-plan-icon"><Icon size={20} /></span>
                  <span className={`home-plan-status ${plan.statusClass}`}>
                    {plan.status === "AVAILABLE" ? <Check size={12} /> : <Clock3 size={12} />}
                    {t(plan.status)}
                  </span>
                </div>
                <h3>{plan.name}</h3>
                <p className="home-plan-description">{t(plan.description)}</p>
                {plan.price !== plan.name && <div className="home-plan-price">{t(plan.price)}</div>}
                <ul>
                  {plan.features.map((feature) => (
                    <li key={feature}><Check size={15} /><span>{t(feature)}</span></li>
                  ))}
                </ul>
                <Link className={`home-plan-action ${plan.id === "free" ? "primary" : "secondary"}`} to={plan.href}>
                  {t(plan.action)}<ArrowRight size={15} />
                </Link>
              </article>
            );
          })}
        </div>

        <div className="home-plans-payments">
          <div>
            <strong>{t("Payment options planned for Egypt")}</strong>
            <span>{t("No payment is collected now. Checkout will open only after provider onboarding and security checks.")}</span>
          </div>
          <div className="home-payment-badges">
            <span>Fawry Plus <b>{t("Coming soon")}</b></span>
            <span>Orange Wallet <b>{t("Coming soon")}</b></span>
          </div>
          <Link to="/plans">{t("Compare all plan benefits")} <ArrowRight size={15} /></Link>
        </div>
      </div>
    

      <SectionScreen
        src="/landing/shot-plans.png"
        alt="The plans page: the free workspace and the paid levels still being prepared."
      />
    </section>
  );
}
