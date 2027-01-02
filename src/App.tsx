import { useEffect } from "react";
import {
  BrowserRouter,
  useLocation,
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { apiUrl } from "./lib/api";

import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import ExamSimulator from "./components/ExamSimulator";
import WeakSpots from "./components/WeakSpots";
import DrRecall from "./components/DrRecall";
import FinalCTA from "./components/FinalCTA";
import Footer from "./components/Footer";
import PlansPreview from "./components/PlansPreview";
import FeatureSuite from "./components/FeatureSuite";
import LearningJourney from "./components/LearningJourney";
import StudyModeShowcase from "./components/StudyModeShowcase";
import LectureWorkflow from "./components/LectureWorkflow";
import FAQSection from "./components/FAQSection";
import QuestionBankPreview from "./components/QuestionBankPreview";
import ClinicalPracticePreview from "./components/ClinicalPracticePreview";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import NotFound from "./pages/NotFound";

import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import VerifyEmail from "./pages/VerifyEmail";
import Dashboard from "./pages/Dashboard";
import StudyPlan from "./pages/StudyPlan";
import Recall from "./pages/Recall";
import RecallSession from "./pages/RecallSession";
import PharmaMemoryLab from "./pages/PharmaMemoryLab";
import AITutor from "./pages/AITutor";
import Plans from "./pages/Plans";
import AdminOverview from "./pages/AdminOverview";
import AdminPeople from "./pages/AdminPeople";
import VisitBeacon from "./components/VisitBeacon";
import LegalPage from "./pages/LegalPage";
import ContactPage from "./pages/ContactPage";
import CurriculumExplorer from "./pages/CurriculumExplorer";
import StudyTools from "./pages/StudyTools";
import LectureNotes from "./pages/LectureNotes";
import UploadAndOCR from "./pages/UploadAndOCR";
import AdvancedTutor from "./pages/AdvancedTutor";
import OralExam from "./pages/OralExam";
import PracticalStations from "./pages/PracticalStations";
import QuestionResources from "./pages/QuestionResources";
import AdminQuestionBank from "./pages/AdminQuestionBank";
import AdminExamBuilder from "./pages/AdminExamBuilder";
import {
  DailyDosePage,
  ExamsPage,
  MistakesPage,
  ProfilePage,
  ProgressPage,
  RecallTwinPage,
  ReviewSchedulePage,
  WeakSpotsPage,
} from "./pages/Insights";
import LectureExams from "./pages/LectureExams";
import MindMap from "./pages/MindMap";
import SharedQuestion from "./pages/SharedQuestion";
import ExamBank from "./pages/ExamBank";
import Last48 from "./pages/Last48";
import Skills from "./pages/Skills";
import PrescriptionSkill from "./pages/PrescriptionSkill";
import EcgSkill from "./pages/EcgSkill";
import LabReportSkill from "./pages/LabReportSkill";
import FuturePage from "./pages/FuturePage";
import NotesAudio from "./pages/NotesAudio";

import { ThemeProvider, ThemeToggleButton } from "./components/ThemeProvider";
import { useRevealOnRoute } from "./lib/reveal";
import MedicalAtmosphere from "./components/MedicalAtmosphere";
import CapsuleCursor from "./components/CapsuleCursor";
import { loadTeacherVoice } from "./lib/teacher-voice";
import { finishBoot } from "./lib/boot";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import LandingMotion from "./components/landing/LandingMotion";
import MarqueeBand from "./components/landing/MarqueeBand";
import AnatomyBand from "./components/landing/AnatomyBand";
import PinnedRun from "./components/landing/PinnedRun";
import ProductShowcase from "./components/landing/ProductShowcase";

import "./styles/globals.css";
import "./styles/insights.css";
import "./styles/workspace-consistency.css";
import "./styles/recall-dose-experience.css";
import "./styles/brand-theme.css";
import "./styles/home-experience.css";
import "./styles/site-system.css";
import "./styles/full-product-experience.css";
import "./styles/product-pages-complete.css";
import "./styles/craft.css";
import "./styles/anatomy.css";
import "./styles/motion.css";
import "./styles/rail.css";
import "./styles/cards.css";
import "./styles/responsive-polish.css";
import "./styles/light-theme-pages.css";

const LandingPage = () => {
  // A signed-in student who lands on the public page is sent to their work, not
  // shown a welcome they have already read.
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    fetch(apiUrl("/api/auth/me"), { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (!cancelled && data?.user) navigate("/dashboard", { replace: true }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [navigate]);
  return (
    <div className="app">
      <LandingMotion />
      <Navbar />
      <main>
        <Hero />
        <MarqueeBand
          label="Subjects in the RecallDose curriculum map"
          items={[
            "Human Anatomy",
            "Histology",
            "Embryology",
            "Medical Physiology",
            "Biochemistry",
            "Genetics",
            "Immunology",
            "Medical Microbiology",
            "Parasitology",
          ]}
        />
        <AnatomyBand />
        <ProductShowcase />
        <PinnedRun />
        <LearningJourney />
        <ExamSimulator />
        <QuestionBankPreview />
        <StudyModeShowcase />
        <LectureWorkflow />
        <ClinicalPracticePreview />
        <FeatureSuite />
        <WeakSpots />
        <DrRecall />
        <PlansPreview />
        <FAQSection />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
};

/**
 * One tab title per page. Before this, every route carried the landing page's
 * title, so a student with the dashboard, the mistake bank and an exam sitting
 * open saw three identical tabs and could not tell them apart.
 */
const ROUTE_TITLES: Record<string, string> = {
  "/": "RecallDose: a smarter way to learn medicine",
  "/dashboard": "Dashboard · RecallDose",
  "/practice": "Practice · RecallDose",
  "/exams": "Exam practice · RecallDose",
  "/lecture-exams": "Lecture exams · RecallDose",
  "/recall": "Active recall · RecallDose",
  "/recall/session": "Recall session · RecallDose",
  "/mistakes": "Mistake bank · RecallDose",
  "/progress": "Progress · RecallDose",
  "/weak-spots": "Weak spots · RecallDose",
  "/daily-dose": "Daily Dose · RecallDose",
  "/review-schedule": "Review schedule · RecallDose",
  "/study-tools": "Study tools · RecallDose",
  "/ai-tutor": "Medical AI tutor · RecallDose",
  "/advanced-tutor": "Advanced tutor · RecallDose",
  "/dr-recall": "Dr Recall · RecallDose",
  "/question-resources": "Free resources · RecallDose",
  "/curriculum": "Curriculum · RecallDose",
  "/oral-exam": "Oral exam · RecallDose",
  "/practical": "Practical stations · RecallDose",
  "/pharma-memory": "Pharma memory · RecallDose",
  "/skills": "Grow your skills · RecallDose",
  "/skills/prescription": "Read a drug and a prescription · RecallDose",
  "/skills/ecg": "Read an ECG strip · RecallDose",
  "/skills/lab-report": "Read a lab report · RecallDose",
  "/upload-ocr": "Lecture upload · RecallDose",
  "/plans": "Plans · RecallDose",
  "/profile": "Profile · RecallDose",
  "/future": "Future page · RecallDose",
  "/login": "Log in · RecallDose",
  "/register": "Create account · RecallDose",
  "/forgot-password": "Reset password · RecallDose",
  "/reset-password": "Choose a new password · RecallDose",
  "/contact": "Contact · RecallDose",
  "/terms": "Terms of use · RecallDose",
  "/privacy": "Privacy policy · RecallDose",
};

function titleFor(pathname: string) {
  if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname];
  if (pathname.startsWith("/admin")) return "Admin · RecallDose";
  if (pathname.startsWith("/maps/")) return "Mind map · RecallDose";
  if (pathname.startsWith("/q/")) return "Shared question · RecallDose";
  return "RecallDose";
}

function RouteTitle() {
  const location = useLocation();
  useEffect(() => {
    const next = titleFor(location.pathname);
    if (document.title !== next) document.title = next;
  }, [location.pathname]);
  return null;
}

function RevealOnRoute() {
  const location = useLocation();
  useRevealOnRoute(location.pathname);
  return null;
}

function App() {
  // The student's teacher is fetched once, before anything speaks, so the first
  // card or answer already uses their own voice instead of the default one.
  useEffect(() => { void loadTeacherVoice(); }, []);
  // The boot screen lives in index.html so it survives before the bundle does.
  useEffect(() => { finishBoot(); }, []);
  return (
    <ThemeProvider>
      <BrowserRouter>
        <RouteTitle />
        <VisitBeacon />
        <RevealOnRoute />
        <CapsuleCursor />
        <RouteErrorBoundary>
        <MedicalAtmosphere />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/admin" element={<AdminRoute><AdminOverview /></AdminRoute>} />
          <Route path="/admin/overview" element={<AdminRoute><AdminOverview /></AdminRoute>} />
          <Route path="/admin/people" element={<AdminRoute><AdminPeople /></AdminRoute>} />
          <Route path="/admin/retention" element={<AdminRoute><Navigate to="/admin/people" replace /></AdminRoute>} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<LegalPage />} />
          <Route path="/privacy" element={<LegalPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/curriculum" element={<ProtectedRoute><CurriculumExplorer /></ProtectedRoute>} />
          <Route path="/ai-tutor" element={<ProtectedRoute><AITutor /></ProtectedRoute>} />
          <Route path="/study-tools" element={<ProtectedRoute><StudyTools /></ProtectedRoute>} />
          <Route path="/lecture-notes" element={<ProtectedRoute><LectureNotes /></ProtectedRoute>} />
          <Route path="/upload-ocr" element={<ProtectedRoute><UploadAndOCR /></ProtectedRoute>} />
          <Route path="/advanced-tutor" element={<ProtectedRoute><AdvancedTutor /></ProtectedRoute>} />
          <Route path="/oral-exam" element={<ProtectedRoute><OralExam /></ProtectedRoute>} />
          <Route path="/practical" element={<ProtectedRoute><PracticalStations /></ProtectedRoute>} />
          <Route path="/question-resources" element={<ProtectedRoute><QuestionResources /></ProtectedRoute>} />
          <Route path="/admin/questions" element={<AdminRoute><AdminQuestionBank /></AdminRoute>} />
          <Route path="/admin/exams" element={<AdminRoute><AdminExamBuilder /></AdminRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/recall" element={<ProtectedRoute><Recall /></ProtectedRoute>} />
          <Route path="/pharma-memory" element={<ProtectedRoute><PharmaMemoryLab /></ProtectedRoute>} />
          {/* «نمّي مهاراتك»: practical skills, one route per skill under /skills. */}
          <Route path="/skills" element={<ProtectedRoute><Skills /></ProtectedRoute>} />
          <Route path="/skills/prescription" element={<ProtectedRoute><PrescriptionSkill /></ProtectedRoute>} />
          <Route path="/skills/ecg" element={<ProtectedRoute><EcgSkill /></ProtectedRoute>} />
          <Route path="/skills/lab-report" element={<ProtectedRoute><LabReportSkill /></ProtectedRoute>} />
          <Route path="/daily-dose" element={<ProtectedRoute><DailyDosePage /></ProtectedRoute>} />
          <Route path="/progress" element={<ProtectedRoute><ProgressPage /></ProtectedRoute>} />
          <Route path="/weak-spots" element={<ProtectedRoute><WeakSpotsPage /></ProtectedRoute>} />
          <Route path="/mistakes" element={<ProtectedRoute><MistakesPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/future" element={<ProtectedRoute><FuturePage /></ProtectedRoute>} />
          <Route path="/dr-recall" element={<ProtectedRoute><RecallTwinPage /></ProtectedRoute>} />
          <Route path="/exams" element={<ProtectedRoute><ExamsPage /></ProtectedRoute>} />
          <Route path="/review-schedule" element={<ProtectedRoute><ReviewSchedulePage /></ProtectedRoute>} />
          <Route path="/study-plan" element={<ProtectedRoute><StudyPlan /></ProtectedRoute>} />
          <Route path="/lecture-exams" element={<ProtectedRoute><LectureExams /></ProtectedRoute>} />
          <Route path="/exam-bank" element={<ProtectedRoute><ExamBank /></ProtectedRoute>} />
          {/* /practice is the name the app has always used for the recall page in
              its own titles and links, but only /recall was routed, so a bookmarked
              /practice landed on the not-found screen. */}
          <Route path="/practice" element={<Navigate to="/recall" replace />} />
          <Route path="/last-48" element={<ProtectedRoute><Last48 /></ProtectedRoute>} />
          <Route path="/listen" element={<ProtectedRoute><NotesAudio /></ProtectedRoute>} />
          <Route path="/recall/session" element={<ProtectedRoute><RecallSession /></ProtectedRoute>} />
          <Route path="/maps/:id" element={<ProtectedRoute><MindMap /></ProtectedRoute>} />
          {/* One shared question, open to anyone holding the link. Deliberately
              outside ProtectedRoute: a sign-up wall before the visitor has
              answered defeats the point of the link. */}
          <Route path="/q/:token" element={<SharedQuestion />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </RouteErrorBoundary>

        <ThemeToggleButton className="rd-theme-floating" compact />
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
