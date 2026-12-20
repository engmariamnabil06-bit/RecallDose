import {
  BrowserRouter,
  Routes,
  Route,
} from "react-router-dom";

import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import Problem from "./components/Problem";
import Method from "./components/Method";
import DailyDose from "./components/DailyDose";
import ExamSimulator from "./components/ExamSimulator";
import WeakSpots from "./components/WeakSpots";
import MistakeBank from "./components/MistakeBank";
import Progress from "./components/Progress";
import DrRecall from "./components/DrRecall";
import FinalCTA from "./components/FinalCTA";
import Footer from "./components/Footer";
import PlansPreview from "./components/PlansPreview";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import NotFound from "./pages/NotFound";

import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Recall from "./pages/Recall";
import RecallSession from "./pages/RecallSession";
import PharmaMemoryLab from "./pages/PharmaMemoryLab";
import AITutor from "./pages/AITutor";
import Plans from "./pages/Plans";
import AdminOverview from "./pages/AdminOverview";
import LegalPage from "./pages/LegalPage";
import CurriculumExplorer from "./pages/CurriculumExplorer";
import StudyTools from "./pages/StudyTools";
import UploadAndOCR from "./pages/UploadAndOCR";
import AdvancedTutor from "./pages/AdvancedTutor";
import OralExam from "./pages/OralExam";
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
import Explainers from "./pages/Explainers";
import ExplainerPlayer from "./pages/ExplainerPlayer";
import BoardPreview from "./pages/BoardPreview";
import MindMap from "./pages/MindMap";

import "./styles/globals.css";
import "./styles/insights.css";
import "./styles/workspace-consistency.css";

const LandingPage = () => {
  return (
    <div className="app">
      <Navbar />

      <main>
        <Hero />
        <Problem />
        <Method />
        <DailyDose />
        <ExamSimulator />
        <WeakSpots />
        <MistakeBank />
        <Progress />
        <DrRecall />
        <PlansPreview />
        <FinalCTA />
      </main>

      <Footer />
    </div>
  );
};

function App() {
  return (
    <BrowserRouter>
      <Routes>

        <Route
          path="/"
          element={<LandingPage />}
        />

        <Route path="/plans" element={<Plans />} />
        <Route path="/admin/overview" element={<AdminRoute><AdminOverview /></AdminRoute>} />
        <Route path="/terms" element={<LegalPage />} />
        <Route path="/privacy" element={<LegalPage />} />
        <Route
          path="/login"
          element={<Login />}
        />

        <Route
          path="/register"
          element={<Register />}
        />

        <Route
          path="/forgot-password"
          element={<ForgotPassword />}
        />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/curriculum" element={<ProtectedRoute><CurriculumExplorer /></ProtectedRoute>} />
        <Route path="/ai-tutor" element={<ProtectedRoute><AITutor /></ProtectedRoute>} />
        <Route path="/study-tools" element={<ProtectedRoute><StudyTools /></ProtectedRoute>} />
        <Route path="/upload-ocr" element={<ProtectedRoute><UploadAndOCR /></ProtectedRoute>} />
        <Route path="/advanced-tutor" element={<ProtectedRoute><AdvancedTutor /></ProtectedRoute>} />
        <Route path="/oral-exam" element={<ProtectedRoute><OralExam /></ProtectedRoute>} />
        <Route path="/question-resources" element={<ProtectedRoute><QuestionResources /></ProtectedRoute>} />
        <Route path="/admin/questions" element={<AdminRoute><AdminQuestionBank /></AdminRoute>} />
        <Route path="/admin/exams" element={<AdminRoute><AdminExamBuilder /></AdminRoute>} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
  path="/recall"
  element={
    <ProtectedRoute>
      <Recall />
    </ProtectedRoute>
  }
/>
<Route
          path="/pharma-memory"
          element={
            <ProtectedRoute>
              <PharmaMemoryLab />
            </ProtectedRoute>
          }
        />
        <Route
          path="/daily-dose"
          element={<ProtectedRoute><DailyDosePage /></ProtectedRoute>}
        />
        <Route
          path="/progress"
          element={<ProtectedRoute><ProgressPage /></ProtectedRoute>}
        />
        <Route
          path="/weak-spots"
          element={<ProtectedRoute><WeakSpotsPage /></ProtectedRoute>}
        />
        <Route
          path="/mistakes"
          element={<ProtectedRoute><MistakesPage /></ProtectedRoute>}
        />
        <Route
          path="/profile"
          element={<ProtectedRoute><ProfilePage /></ProtectedRoute>}
        />
        <Route
          path="/dr-recall"
          element={<ProtectedRoute><RecallTwinPage /></ProtectedRoute>}
        />
        <Route
          path="/exams"
          element={<ProtectedRoute><ExamsPage /></ProtectedRoute>}
        />
        <Route path="/review-schedule" element={<ProtectedRoute><ReviewSchedulePage /></ProtectedRoute>} />
        <Route path="/lecture-exams" element={<ProtectedRoute><LectureExams /></ProtectedRoute>} />
        <Route path="/videos" element={<ProtectedRoute><Explainers /></ProtectedRoute>} />
        <Route path="/videos/:videoId" element={<ProtectedRoute><ExplainerPlayer /></ProtectedRoute>} />
        <Route path="/preview-board" element={<BoardPreview />} />
        <Route path="/maps/:id" element={<ProtectedRoute><MindMap /></ProtectedRoute>} />
<Route
  path="/recall/session"
  element={
    <ProtectedRoute>
      <RecallSession />
    </ProtectedRoute>
  }
/>
        <Route path="*" element={<NotFound />} />

      </Routes>
    </BrowserRouter>
  );
}

export default App;