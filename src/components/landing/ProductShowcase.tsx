/**
 * The product itself, at size. These are captures of the running app - the real
 * dashboard and the real exam simulator - not drawings of them. Each band is a
 * split: the screen on one side, the sentence that explains it on the other,
 * alternating sides so the page stops repeating one layout.
 */
const BANDS = [
  {
    id: "your-day",
    kicker: "YOUR DAY, ON ONE SCREEN",
    title: "Open it and know what today needs.",
    body:
      "Fourteen questions due, the exam date counting down, the subject that is costing you marks, and the next topic to open. No dashboard theatre, no empty charts.",
    shot: "/landing/shot-dashboard.webp",
    shotWidth: 1280,
    shotHeight: 803,
    alt: "The RecallDose dashboard: questions due today, exam countdown, accuracy, mistake bank and the next seven days.",
    phone: null,
    points: ["Questions due today", "Exam countdown", "Weakest subject", "Next seven days"],
  },
  {
    id: "exam",
    kicker: "PRACTICE UNDER EXAM CONDITIONS",
    title: "Sit it like the real thing.",
    body:
      "A timed sitting with single-best-answer questions, answers saved as you go, and the reason for every option the moment you submit. Oral exams are marked on what you actually say.",
    shot: "/landing/shot-exams.webp",
    shotWidth: 1280,
    shotHeight: 875,
    alt: "The RecallDose exam simulator: three kinds of exam, theoretical and oral, with timed sittings.",
    phone: null,
    points: ["Timed sittings", "Answers saved as you go", "Reason for every option", "Oral exams"],
  },
];

import { useLanguage } from "../../lib/i18n";

const ProductShowcase = () => {
  const { t } = useLanguage();
  return (
  <section className="craft-showcase" id="product">
    {BANDS.map((band, index) => (
      <article className={"craft-show" + (index % 2 === 1 ? " craft-show--flip" : "")} key={band.id} id={band.id}>
        <div className="craft-show-copy">
          <span className="craft-kicker">{t(band.kicker)}</span>
          <h2>{t(band.title)}</h2>
          <p>{t(band.body)}</p>
          <ul className="craft-show-points">
            {band.points.map((point) => (
              <li key={point}>{t(point)}</li>
            ))}
          </ul>
        </div>
        <figure className="craft-show-screen">
          <div className="craft-frame">
            <span className="craft-frame-bar" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <img src={band.shot} alt={t(band.alt)} loading="lazy" decoding="async" width={band.shotWidth} height={band.shotHeight} />
          </div>
          {band.phone && (
            <div className="craft-frame-phone" aria-hidden="true">
              <img src={band.phone} alt="" loading="lazy" decoding="async" />
            </div>
          )}
        </figure>
      </article>
    ))}
  </section>
  );
};

export default ProductShowcase;
