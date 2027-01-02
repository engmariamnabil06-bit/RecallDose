import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { db } from "./db.js";
import authRoutes from "./auth/routes.js";
import recallRoutes from "./recall/routes.js";
import dashboardRoutes from "./dashboard/routes.js";
import dailyDoseRoutes from "./daily-dose/routes.js";
import recallTwinRoutes from "./recall-twin/routes.js";
import reviewScheduleRoutes from "./review-schedule/routes.js";
import aiRoutes from "./ai/routes.js";
import examRoutes from "./exams/routes.js";
import studyToolsRoutes from "./study-tools/routes.js";
import lectureNoteRoutes from "./lecture-notes/routes.js";
import adminQuestionRoutes from "./admin/questions.js";
import adminExamRoutes from "./admin/exams.js";
import plansRoutes from "./plans/routes.js";
import advancedAiRoutes from "./ai/advanced-routes.js";
import studyAiRoutes from "./ai/study-routes.js";
import oralExamRoutes from "./ai/oral-exam.js";
import practicalRoutes from "./osce/routes.js";
import insightsRoutes from "./insights/mistakes.js";
import weaknessRoutes from "./weakness/routes.js";
import plannerRoutes from "./planner/routes.js";
import lectureExamRoutes from "./lecture-exam/routes.js";
import overviewRoutes from "./admin/overview-routes.js";
import visitRoutes from "./visits/routes.js";
import mindMapRoutes from "./mindmaps/routes.js";
import pastPaperRoutes from "./past-papers/routes.js";
import { shareRouter, publicShareRouter, sharePage } from "./share/routes.js";
import examBankRoutes from "./exam-bank/routes.js";
import last48Routes from "./last-48/routes.js";
import skillRoutes from "./skills/routes.js";
dotenv.config();

const app = express();
// The framework's name is not information a stranger needs.
app.disable("x-powered-by");

/**
 * Headers the platform does not add for us.
 *
 * The API answers with a student's own material, so nothing on the way here may
 * keep a copy: /api is no-store. No page may be framed or opened as a window
 * handle, and no response may be pulled in as a subresource from another site.
 */
app.use((req, res, next) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  if (req.path === "/api" || req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});
const configuredOrigins = new Set([
  process.env.NODE_ENV !== "production" ? "http://localhost:5173" : undefined,
  process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
  process.env.VERCEL_BRANCH_URL && `https://${process.env.VERCEL_BRANCH_URL}`,
  process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
  "https://recall-dose.vercel.app",
  // A host that is not Vercel sets the app's own public URL here: without it
  // every POST from that host is refused as an unknown origin.
  process.env.PUBLIC_APP_URL,
  process.env.FRONTEND_ORIGIN, process.env.PUBLIC_ORIGIN, process.env.FRONTEND_ORIGINS,
].flatMap(value => value?.split(",").map(origin => origin.trim()).filter(Boolean) ?? []));

app.use(cors({ origin: (origin, cb) => cb(null, !origin || configuredOrigins.has(origin)), credentials: true }));
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && origin && !configuredOrigins.has(origin)) {
    res.status(403).json({ message: "Request origin is not allowed." });
    return;
  }
  next();
});

app.use(express.json({ limit: "2mb" }));

if (process.env.NODE_ENV !== "production") {
  app.get("/api/db-test", async (_req, res) => {
    try {
      const users = await db.orm.public.User.all();

      res.json({
        success: true,
        database: "connected",
        usersCount: users.length,
      });
    } catch (error) {
      console.error("DATABASE TEST ERROR:", error);

      res.status(500).json({
        success: false,
        database: "error",
        message:
          error instanceof Error
            ? error.message
            : String(error),
      });
    }
  });
}

app.use("/api/auth", authRoutes);
app.use("/api/recall", recallRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/daily-dose", dailyDoseRoutes);
app.use("/api/recall-twin", recallTwinRoutes);
app.use("/api/review-schedule", reviewScheduleRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/ai", advancedAiRoutes);
app.use("/api/ai", studyAiRoutes);
app.use("/api/ai", oralExamRoutes);
app.use("/api/practical", practicalRoutes);
app.use("/api/insights", insightsRoutes);
app.use("/api/weakness", weaknessRoutes);
app.use("/api/planner", plannerRoutes);
app.use("/api/lecture-exams", lectureExamRoutes);
app.use("/api/admin", overviewRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/study-tools", studyToolsRoutes);
app.use("/api/lecture-notes", lectureNoteRoutes);
app.use("/api/admin/questions", adminQuestionRoutes);
app.use("/api/admin/exams", adminExamRoutes);
app.use("/api/plans", plansRoutes);
app.use("/api/mindmaps", mindMapRoutes);
app.use("/api/past-papers", pastPaperRoutes);
app.use("/api/exam-bank", examBankRoutes);
app.use("/api/last-48", last48Routes);
app.use("/api/skills", skillRoutes);
app.use("/api", visitRoutes);
app.use("/api/share", shareRouter);
// No session on anything under /api/public: a stranger holding a link is the
// whole point of it.
app.use("/api/public", publicShareRouter);
// The shared question as a page, so the link carries a card into the group
// chat. vercel.json rewrites /q/<token> here; the path is handled too, for a
// host that reaches the app directly.
app.get("/api", sharePage);
app.get("/q/:token", sharePage);

// Anything under /api that no route matched answers in JSON, so a probe gets a
// sentence instead of the framework's own HTML page.
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "Not found." });
});

// The last stop. A body that is not valid JSON, and anything thrown out of a
// route, answer in JSON with no stack trace and no framework fingerprint.
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof (error as { status?: unknown })?.status === "number"
    ? Number((error as { status?: number }).status)
    : 500;
  const bodyProblem = status === 400 || status === 413 || error instanceof SyntaxError;
  if (!bodyProblem && status >= 500) {
    console.error("Unhandled API error:", error);
  }
  res.status(bodyProblem ? 400 : status).json({
    message: bodyProblem
      ? "The request body could not be read."
      : "Something went wrong. Please try again.",
  });
});

export default app;