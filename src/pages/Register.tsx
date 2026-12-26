import { Building2, Eye, EyeOff, GraduationCap, Landmark, LockKeyhole, Mail, ShieldCheck, Stethoscope, UserRound } from "lucide-react";
import LoopLoader from "../components/LoopLoader";
import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiUrl } from "../lib/api";
import { useLanguage, LanguageToggle } from "../lib/i18n";
import { egyptianMedicalFaculties, egyptianUniversities } from "../data/egyptianInstitutions";

const universities = egyptianUniversities;
const faculties = egyptianMedicalFaculties;

const years = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "5th Year",
  "6th Year",
  "Intern",
  "Graduate",
];

const specializations: Record<string, string[]> = {
  Medicine: [
    "General Medicine",
    "Internal Medicine",
    "Surgery",
    "Pediatrics",
    "Obstetrics & Gynecology",
    "Cardiology",
    "Neurology",
    "Dermatology",
    "Ophthalmology",
    "ENT",
    "Orthopedics",
    "Emergency Medicine",
    "Anesthesiology",
    "Radiology",
    "Forensic Medicine",
    "Community Medicine",
  ],

  Pharmacy: [
    "General Pharmacy",
    "Pharmaceutics",
    "Pharmacology",
    "Pharmaceutical Chemistry",
    "Pharmacognosy",
    "Pharmaceutical Microbiology",
    "Pharmacotherapy",
    "Clinical Pharmacy",
    "Toxicology",
  ],

  Dentistry: [
    "General Dentistry",
    "Oral Surgery",
    "Orthodontics",
    "Prosthodontics",
    "Periodontics",
    "Pediatric Dentistry",
    "Oral Medicine",
    "Dental Materials",
    "Oral Radiology",
  ],

  Nursing: [
    "General Nursing",
    "Critical Care Nursing",
    "Pediatric Nursing",
    "Medical-Surgical Nursing",
    "Community Health Nursing",
    "Maternal and Newborn Nursing",
    "Psychiatric Nursing",
    "Emergency Nursing",
  ],

  Physiotherapy: [
    "General Physiotherapy",
    "Orthopedic Physiotherapy",
    "Neurological Physiotherapy",
    "Pediatric Physiotherapy",
    "Sports Physiotherapy",
    "Cardiopulmonary Physiotherapy",
    "Geriatric Rehabilitation",
    "Women’s Health Physiotherapy",
  ],

  "Veterinary Medicine": [
    "General Veterinary Medicine",
    "Surgery",
    "Internal Medicine",
    "Pathology",
    "Pharmacology",
    "Veterinary Microbiology",
    "Veterinary Parasitology",
    "Animal Nutrition",
    "Poultry Diseases",
  ],

  "Applied Health Sciences Technology": [
    "Medical Laboratory Technology",
    "Radiology and Medical Imaging Technology",
    "Anesthesia and Intensive Care Technology",
    "Critical Care and Emergency Technology",
    "Respiratory Care Technology",
    "Dental Prosthetics Technology",
    "Medical Equipment Technology",
  ],
};

const Register = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [typedGreeting, setTypedGreeting] = useState("");

  useEffect(() => {
    const phrase = t("Hey, future doctor.");
    let position = 0;
    let timeout = 0;
    const typeNext = () => {
      position = Math.min(position + 1, phrase.length);
      setTypedGreeting(phrase.slice(0, position));
      if (position < phrase.length) timeout = window.setTimeout(typeNext, 92);
    };
    timeout = window.setTimeout(typeNext, 250);
    return () => window.clearTimeout(timeout);
  }, []);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [faculty, setFaculty] = useState("");
  const [university, setUniversity] = useState("");
  const [year, setYear] = useState("");
  const [specialization, setSpecialization] = useState("");


  const [termsAccepted, setTermsAccepted] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  const getPasswordStrength = () => {
    if (!password) {
      return {
        label: "",
        score: 0,
        className: "",
      };
    }

    let score = 0;

    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    if (score <= 1) {
      return {
        label: t("Weak"),
        score: 1,
        className: "weak",
      };
    }

    if (score === 2) {
      return {
        label: t("Fair"),
        score: 2,
        className: "fair",
      };
    }

    if (score === 3) {
      return {
        label: t("Good"),
        score: 3,
        className: "good",
      };
    }

    return {
      label: t("Strong"),
      score: 4,
      className: "strong",
    };
  };

  const passwordStrength = getPasswordStrength();

  const currentSpecializations = specializations[faculty] || [];

  const handleFacultyChange = (
    event: React.ChangeEvent<HTMLSelectElement>
  ) => {
    const value = event.target.value;

    setFaculty(value);

    // Reset specialization whenever faculty changes
    setSpecialization("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setErrors({});

    const formData = new FormData(event.currentTarget);

    const firstName = String(
      formData.get("firstName") || ""
    ).trim();

    const lastName = String(
      formData.get("lastName") || ""
    ).trim();

    const email = String(
      formData.get("email") || ""
    ).trim();

    const newErrors: Record<string, string> = {};

    if (!firstName) {
      newErrors.firstName =
        "First name is required.";
    }

    if (!lastName) {
      newErrors.lastName =
        "Last name is required.";
    }

    if (!email) {
      newErrors.email =
        "Email address is required.";
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      newErrors.email =
        "Please enter a valid email address.";
    }

    if (!password) {
      newErrors.password =
        "Password is required.";
    } else if (password.length < 8) {
      newErrors.password =
        "Password must be at least 8 characters.";
    } else if (passwordStrength.score < 3) {
      newErrors.password =
        "Please choose a stronger password.";
    }

    if (!confirmPassword) {
      newErrors.confirmPassword =
        "Please confirm your password.";
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword =
        "Passwords do not match.";
    }

    if (!faculty) {
      newErrors.faculty =
        "Please select your faculty.";
    }

    if (!university) {
      newErrors.university =
        "Please type or choose your university.";
    }

    if (!year) {
      newErrors.year =
        "Please select your study year.";
    }

    if (!termsAccepted) {
      newErrors.terms =
        "You must agree to the Terms and Privacy Policy.";
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsLoading(true);

    const finalFaculty = faculty;
    const finalUniversity = university;
    const finalSpecialization = specialization;

    try {
      const response = await fetch(apiUrl("/api/auth/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          password,
          faculty: finalFaculty,
          university: finalUniversity,
          year,
          specialization: finalSpecialization,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || "Could not create your account. Please try again.");
      }

      navigate("/dashboard", { replace: true });
    } catch (error) {
      setErrors({
        general: error instanceof Error
          ? error.message
          : "Could not create your account. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-stars" aria-hidden="true">
        <span className="auth-stars-layer auth-stars-near" />
        <span className="auth-stars-layer auth-stars-far" />
      </div>

      {/* Stars */}

      {/* Glow */}
      <div className="auth-glow auth-glow-purple"></div>
      <div className="auth-glow auth-glow-blue"></div>

      {/* The switch belongs on every screen, not only inside the app: a student
          who cannot read English has to be able to change it before signing in. */}
      <div className="auth-lang"><LanguageToggle /></div>

      <div className="auth-container">

        {/* Logo */}
        <a
          href="/"
          className="auth-logo"
        >
          <span className="auth-logo-mark" aria-hidden="true"><svg viewBox="4 6 16 12" width="22" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 C4 6 10 6 12 12 C14 18 20 18 20 12 C20 6 14 6 12 12 C10 18 4 18 4 12 Z" /></svg></span>

          <span>RECALLDOSE</span>
        </a>

        <div className="auth-card register-card">

          {/* Welcome */}
          <div className="auth-welcome">
            <span className="auth-eyebrow">
              {t("WELCOME TO RECALLDOSE")}
            </span>

            <h1 aria-label={t("Hey, future doctor.")} aria-live="off">
              <span className="auth-typed-title">{typedGreeting}</span>
              <span className="auth-greeting-icon"><Stethoscope size={23} strokeWidth={1.7} aria-hidden="true" /></span>
            </h1>

            <p>
              {t("Your medical recall journey starts here.")}
            </p>
          </div>

          {/* Header */}
          <div className="auth-header">
            <h2>
              {t("Create your")}{" "}
              <span>{t("recall account.")}</span>
            </h2>

            <p>
              {t("Build stronger memory, track your progress, and become harder to forget.")}
            </p>
          </div>

          <form
            className="auth-form"
            onSubmit={handleSubmit}
            noValidate
          >

            {/* Name */}
            <div className="form-row">

              <div className="form-group">
                <label htmlFor="firstName">
                  {t("First name")}
                </label>

                <div className="input-wrapper">
                  <span className="input-icon">
                    <UserRound size={17} aria-hidden="true" />
                  </span>

                  <input
                    id="firstName"
                    name="firstName"
                    type="text"
                    placeholder={t("Your first name")}
                  />
                </div>

                {errors.firstName && (
                  <small className="form-error">
                    {errors.firstName}
                  </small>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="lastName">
                  {t("Last name")}
                </label>

                <div className="input-wrapper">
                  <span className="input-icon">
                    <UserRound size={17} aria-hidden="true" />
                  </span>

                  <input
                    id="lastName"
                    name="lastName"
                    type="text"
                    placeholder={t("Your last name")}
                  />
                </div>

                {errors.lastName && (
                  <small className="form-error">
                    {errors.lastName}
                  </small>
                )}
              </div>

            </div>

            {/* Email */}
            <div className="form-group">
              <label htmlFor="email">
                {t("Email address")}
              </label>

              <div className="input-wrapper">
                <span className="input-icon">
                  <Mail size={17} aria-hidden="true" />
                </span>

                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder={t("you@example.com")}
                />
              </div>

              {errors.email && (
                <small className="form-error">
                  {errors.email}
                </small>
              )}
            </div>

            {/* Password */}
            <div className="form-group">
              <label htmlFor="password">
                {t("Password")}
              </label>

              <div className="input-wrapper">
                <span className="input-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                </span>

                <input
                  id="password"
                  name="password"
                  type={
                    showPassword
                      ? "text"
                      : "password"
                  }
                  placeholder={t("Create a strong password")}
                  value={password}
                  onChange={(event) =>
                    setPassword(
                      event.target.value
                    )
                  }
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword(
                      (current) => !current
                    )
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>

              {password && (
                <div className="password-strength">

                  <div className="strength-header">
                    <span>
                      {t("Password strength")}
                    </span>

                    <strong
                      className={`strength-text ${passwordStrength.className}`}
                    >
                      {passwordStrength.label}
                    </strong>
                  </div>

                  <div className="strength-bars">
                    {[1, 2, 3, 4].map(
                      (bar) => (
                        <span
                          key={bar}
                          className={
                            bar <=
                            passwordStrength.score
                              ? `active ${passwordStrength.className}`
                              : ""
                          }
                        ></span>
                      )
                    )}
                  </div>

                  <p>
                    {t("Use 8+ characters with numbers, uppercase letters, and symbols.")}
                  </p>

                </div>
              )}

              {errors.password && (
                <small className="form-error">
                  {errors.password}
                </small>
              )}
            </div>

            {/* Confirm Password */}
            <div className="form-group">
              <label htmlFor="confirmPassword">
                {t("Confirm password")}
              </label>

              <div className="input-wrapper">
                <span className="input-icon">
                  <ShieldCheck size={17} aria-hidden="true" />
                </span>

                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={
                    showConfirmPassword
                      ? "text"
                      : "password"
                  }
                  placeholder={t("Repeat your password")}
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(
                      event.target.value
                    )
                  }
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowConfirmPassword(
                      (current) => !current
                    )
                  }
                  aria-label={
                    showConfirmPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>

              {errors.confirmPassword && (
                <small className="form-error">
                  {errors.confirmPassword}
                </small>
              )}
            </div>

            {/* Faculty */}
            <div className="form-group">
              <label htmlFor="faculty">
                {t("Medical faculty in Egypt")}
              </label>

              <div className="input-wrapper select-wrapper">
                <span className="input-icon">
                  <Building2 size={17} aria-hidden="true" />
                </span>

                <select
                  id="faculty"
                  name="faculty"
                  value={faculty}
                  onChange={handleFacultyChange}
                >
                  <option value="" disabled>
                    {t("Select your faculty")}
                  </option>

                  {faculties.map((item) => (
                    <option key={item.value} value={item.value}>{t(item.label)}</option>
                  ))}
                </select>
              </div>

              {errors.faculty && (
                <small className="form-error">
                  {errors.faculty}
                </small>
              )}


            </div>

            {/* University */}
            <div className="form-group">
              <label htmlFor="university">
                {t("Egyptian university")}
              </label>

              <div className="input-wrapper select-wrapper">
                <span className="input-icon">
                  <Landmark size={17} aria-hidden="true" />
                </span>

                <input
                  id="university"
                  name="university"
                  type="text"
                  list="egyptian-universities"
                  autoComplete="off"
                  placeholder={t("Start typing, for example Sohag")}
                  value={university}
                  onChange={(event) =>
                    setUniversity(
                      event.target.value
                    )
                  }
                />

                <datalist id="egyptian-universities">
                  {universities.map(
                    (item) => (
                      <option
                        key={item}
                        value={item}
                      />
                    )
                  )}
                </datalist>
              </div>

              {errors.university && (
                <small className="form-error">
                  {errors.university}
                </small>
              )}
            </div>

            {/* Study Year */}
            <div className="form-group">
              <label htmlFor="year">
                {t("Study year")}
              </label>

              <div className="input-wrapper select-wrapper">
                <span className="input-icon">
                  <GraduationCap size={17} aria-hidden="true" />
                </span>

                <select
                  id="year"
                  name="year"
                  value={year}
                  onChange={(event) =>
                    setYear(
                      event.target.value
                    )
                  }
                >
                  <option value="" disabled>
                    {t("Select your year")}
                  </option>

                  {years.map(
                    (item) => (
                      <option
                        key={item}
                        value={item}
                      >
                        {t(item)}
                      </option>
                    )
                  )}
                </select>
              </div>

              {errors.year && (
                <small className="form-error">
                  {errors.year}
                </small>
              )}
            </div>

            {/* Specialization */}
            <div className="form-group">
              <label htmlFor="specialization">
                {t("Specialty / department")}{" "}
                <span className="field-optional">{t("(optional)")}</span>
              </label>

              <div className="input-wrapper select-wrapper">
                <span className="input-icon">
                  <Stethoscope size={17} aria-hidden="true" />
                </span>

                <select
                  id="specialization"
                  name="specialization"
                  value={specialization}
                  onChange={(event) =>
                    setSpecialization(
                      event.target.value
                    )
                  }
                  disabled={!faculty}
                >
                  <option value="" disabled>
                    {faculty
                      ? t("Select specialization")
                      : t("Select faculty first")}
                  </option>

                  {currentSpecializations.map(
                    (item) => (
                      <option
                        key={item}
                        value={item}
                      >
                        {item}
                      </option>
                    )
                  )}
                </select>
              </div>

              {errors.specialization && (
                <small className="form-error">
                  {errors.specialization}
                </small>
              )}


            </div>

            {/* Terms */}
            <label className="terms-check">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(event) =>
                  setTermsAccepted(
                    event.target.checked
                  )
                }
              />

              <span>
                {t("I agree to the")}{" "}
                <a href="/terms">
                  {t("Terms of Service")}
                </a>{" "}
                {t("and")}{" "}
                <a href="/privacy">
                  {t("Privacy Policy")}
                </a>
              </span>
            </label>

            {errors.terms && (
              <small className="form-error terms-error">
                {errors.terms}
              </small>
            )}

            {errors.general && (
              <div className="form-error" role="alert">
                {errors.general}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              className="auth-primary-button"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  {t("Creating account...")}
                  <LoopLoader size={18} label="" className="rd-loop-inline" />
                </>
              ) : (
                <>
                  {t("Create Account")}
                  <span>→</span>
                </>
              )}
            </button>

          </form>

          {/* Login */}
          <div className="auth-switch">
            {t("Already have an account?")}{" "}
            <a href="/login">
              {t("Log in")}
            </a>
          </div>

        </div>

        {/* Creator */}
        <div className="auth-creator">
          <span>
            {t("Created with curiosity by")}
          </span>

          <a
            href="https://mariamnabilawad.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Mariam Nabil Awad
          </a>
        </div>

        <p className="auth-footer">
          {t("Learn. Recall. Practice. Master.")}
        </p>

      </div>
    </div>
  );
};

export default Register;