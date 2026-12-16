import { Link } from "react-router-dom";

const NotFound = () => (
  <main className="plans-page">
    <header className="plans-top">
      <Link to="/">Back to RecallDose</Link>
      <Link to="/" className="plans-brand" aria-label="RecallDose home"><span>R</span> RECALLDOSE</Link>
    </header>
    <section className="plans-hero">
      <span className="plans-eyebrow">PAGE NOT FOUND</span>
      <h1>That page is not here.</h1>
      <p>The link may be old, or the page may have moved. Your notes, recall sessions and mistake bank are untouched.</p>
      <p><Link to="/dashboard">Go to your workspace</Link></p>
    </section>
  </main>
);

export default NotFound;
