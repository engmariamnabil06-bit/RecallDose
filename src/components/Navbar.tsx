import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { ThemeToggleButton } from "./ThemeProvider";

const Navbar = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="navbar rd-navbar">
      <div className="navbar-container rd-navbar-container">
        <a href="/" className="logo rd-logo" onClick={closeMenu} aria-label="RecallDose home">
          <span className="logo-mark">R</span>
          <span className="logo-text">RECALLDOSE</span>
        </a>

        <nav
          className={menuOpen ? "nav-links rd-nav-links is-open" : "nav-links rd-nav-links"}
          id="rd-primary-navigation"
          aria-label="Main navigation"
        >
          <a href="#how-it-works" onClick={closeMenu}>How it works</a>
          <a href="#question-bank" onClick={closeMenu}>Study areas</a>
          <a href="#clinical-practice" onClick={closeMenu}>Oral practice</a>
          <a href="#features" onClick={closeMenu}>Platform</a>
          <a href="#plans" onClick={closeMenu}>Plans</a>
          <a href="#faq" onClick={closeMenu}>FAQ</a>
        </nav>

        <div className="nav-actions rd-nav-actions">
          <ThemeToggleButton className="rd-theme-nav-toggle" compact />
          <a href="/login" className="login-link">Log in</a>
          <a href="/register" className="nav-button">
            Start your journey <ArrowUpRight size={15} />
          </a>
        </div>

        <button
          type="button"
          className="rd-nav-toggle"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-controls="rd-primary-navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
    </header>
  );
};

export default Navbar;
