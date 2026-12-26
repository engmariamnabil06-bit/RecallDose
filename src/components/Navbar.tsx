import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { ThemeToggleButton } from "./ThemeProvider";
import { LanguageToggle, useLanguage } from "../lib/i18n";

const Navbar = () => {
  const { t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="navbar rd-navbar">
      <div className="navbar-container rd-navbar-container">
        <a href="/" className="logo rd-logo" onClick={closeMenu} aria-label="RecallDose home">
          <span className="logo-mark"><svg className="logo-loop" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18.6 7.2A8 8 0 1 0 18.6 16.8" />
            <path d="M18.6 16.8 15.4 14.4" />
            <path d="M18.6 16.8 21.6 13.8" />
          </svg></span>
          <span className="logo-text">RECALLDOSE</span>
        </a>

        <nav
          className={menuOpen ? "nav-links rd-nav-links is-open" : "nav-links rd-nav-links"}
          id="rd-primary-navigation"
          aria-label="Main navigation"
        >
          <a href="#how-it-works" onClick={closeMenu}>{t("How it works")}</a>
          <a href="#question-bank" onClick={closeMenu}>{t("Study areas")}</a>
          <a href="#clinical-practice" onClick={closeMenu}>{t("Oral practice")}</a>
          <a href="#features" onClick={closeMenu}>{t("Platform")}</a>
          <a href="#plans" onClick={closeMenu}>{t("Plans")}</a>
          <a href="#faq" onClick={closeMenu}>{t("FAQ")}</a>
          <div className="rd-nav-menu-extras"><LanguageToggle /></div>
        </nav>

        <div className="nav-actions rd-nav-actions">
          <LanguageToggle />
          <ThemeToggleButton className="rd-theme-nav-toggle" compact />
          <a href="/login" className="login-link" onClick={closeMenu}>{t("Log in")}</a>
          <a href="/register" className="nav-button" onClick={closeMenu}>
            {t("Start your journey")} <ArrowUpRight size={15} />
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
