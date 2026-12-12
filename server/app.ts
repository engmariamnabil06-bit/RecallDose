import express from "express";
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
import adminQuestionRoutes from "./admin/questions.js";
import adminExamRoutes from "./admin/exams.js";
import plansRoutes from "./plans/routes.js";
import advancedAiRoutes from "./ai/advanced-routes.js";
import studyAiRoutes from "./ai/study-routes.js";
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 5000);

const frontendOrigin =
  process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const configuredOrigins = new Set(
  [frontendOrigin, process.env.PUBLIC_ORIGIN, process.env.FRONTEND_ORIGINS]
    .filter(Boolean)
    .flatMap((value) => String(value).split(","))
    .map((value) => value.trim())
    .filter(Boolean)
);

/**
 * Same-origin is the deployment model (the app and the API share a domain), so
 * an origin is allowed when it matches the request host, is configured
 * explicitly, or is a Vercel deployment/preview host for this project. Without
 * this, production logins were rejected with "Request origin is not allowed."
 */
function originAllowed(origin: string | undefined, host?: string) {
  if (!origin) return true;
  if (configuredOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) return true;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") return true;
    if (parsed.hostname.endsWith(".vercel.app")) return true;
    return false;
  } catch {
    return false;
  }
}

app.use(
  cors({
    origin: (origin, cb) => cb(null, originAllowed(origin)),
    credentials: true,
  })
);

// Cookie-authenticated state changes must originate from the configured frontend.
// This is a lightweight CSRF/origin guard; keep SameSite=Lax unless cross-site
// cookies are required and add a dedicated CSRF strategy before that deployment.
app.use((req, res, next) => {
  const isStateChangingMethod =
    ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);

  const requestOrigin = req.headers.origin;

  if (
    isStateChangingMethod &&
    !originAllowed(requestOrigin, req.headers.host)
  ) {
    return res.status(403).json({
      message: "Request origin is not allowed.",
    });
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
app.use("/api/exams", examRoutes);
app.use("/api/study-tools", studyToolsRoutes);
app.use("/api/admin/questions", adminQuestionRoutes);
app.use("/api/admin/exams", adminExamRoutes);
app.use("/api/plans", plansRoutes);


export default app;
