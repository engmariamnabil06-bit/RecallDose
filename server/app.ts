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
import oralExamRoutes from "./ai/oral-exam.js";
import insightsRoutes from "./insights/mistakes.js";
import weaknessRoutes from "./weakness/routes.js";
import plannerRoutes from "./planner/routes.js";
import lectureExamRoutes from "./lecture-exam/routes.js";
import overviewRoutes from "./admin/overview-routes.js";
dotenv.config();

const app = express();
const configuredOrigins = new Set([
  process.env.NODE_ENV !== "production" ? "http://localhost:5173" : undefined,
  process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
  process.env.VERCEL_BRANCH_URL && `https://${process.env.VERCEL_BRANCH_URL}`,
  process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
  "https://recall-dose-e9im.vercel.app",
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

// TEMPORARY, read-only: lists the columns the live database actually has, so a
// migration can be written against the real schema instead of a guess. Removed
// again in the next deploy.
app.get("/api/schema-check", async (req, res) => {
  if (req.headers["x-schema-check"] !== "rd-schema-2026-12-22") {
    res.status(404).json({ message: "Not found" });
    return;
  }
  try {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const columns = await pool.query(
      "select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema = 'public' order by table_name, column_name",
    );
    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
    );
    await pool.end();
    res.json({ columns: columns.rows, tables: tables.rows.map((row: { table_name: string }) => row.table_name) });
  } catch (error) {
    res.status(500).json({ message: error instanceof Error ? error.message : "schema check failed" });
  }
});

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
app.use("/api/insights", insightsRoutes);
app.use("/api/weakness", weaknessRoutes);
app.use("/api/planner", plannerRoutes);
app.use("/api/lecture-exams", lectureExamRoutes);
app.use("/api/admin", overviewRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/study-tools", studyToolsRoutes);
app.use("/api/admin/questions", adminQuestionRoutes);
app.use("/api/admin/exams", adminExamRoutes);
app.use("/api/plans", plansRoutes);


export default app;
