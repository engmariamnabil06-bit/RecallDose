import { Router } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { createRecallSession } from "./service.js";
import { submitRecallAnswer } from "./answer.js";
import { db } from "../db.js";

function getSessionTokenFromCookie(
  cookieHeader?: string
) {
  if (!cookieHeader) {
    return null;
  }

  const cookies = cookieHeader.split(";");

  const sessionCookie = cookies.find((cookie) =>
    cookie.trim().startsWith("session=")
  );

  if (!sessionCookie) {
    return null;
  }

  return decodeURIComponent(
    sessionCookie.trim().slice("session=".length)
  );
}

const router = Router();

router.get("/blocks", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    if (!token) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    const user = await getSessionUser(token);
    if (!user) {
      return res.status(401).json({ message: "Invalid or expired session" });
    }

    const profile: any = await db.orm.public.Profile.where({ userId: user.id }).first();
    let facultyId = profile?.facultyId ?? null;
    if (!facultyId && profile?.faculty) {
      const faculty: any = await db.orm.public.Faculty.where({ name: profile.faculty }).first();
      facultyId = faculty?.id ?? null;
    }
    if (!facultyId) {
      return res.json({ blocks: [] });
    }

    const subjects: any[] = await db.orm.public.Subject.where({ facultyId, isActive: true }).all();
    const subjectNames = subjects.map((subject) => subject.name);
    const questions: any[] = await db.orm.public.Question.where({ isActive: true }).all();

    const counts = new Map<string, number>();
    for (const question of questions) {
      if (!question.subject || !question.block) continue;
      if (!subjectNames.includes(question.subject)) continue;
      counts.set(question.block, (counts.get(question.block) ?? 0) + 1);
    }

    const blocks = [...counts.entries()]
      .map(([block, count]) => ({ block, count }))
      .sort((a, b) => a.block.localeCompare(b.block));

    return res.json({ blocks });
  } catch (error) {
    console.error("GET /api/recall/blocks error:", error);
    return res.status(500).json({ message: "Could not load blocks." });
  }
});

router.post("/session", async (req, res) => {
  try {
    const token =
      getSessionTokenFromCookie(
        req.headers.cookie
      );

    if (!token) {
      return res.status(401).json({
        message: "Not authenticated",
      });
    }

    const user =
      await getSessionUser(token);

    if (!user) {
      return res.status(401).json({
        message:
          "Invalid or expired session",
      });
    }

    const requestedCount =
      Number(req.body?.count);

    const dailyDoseId =
      typeof req.body?.dailyDoseId ===
      "string" &&
      req.body.dailyDoseId.trim().length > 0
        ? req.body.dailyDoseId.trim()
        : null;

    const block =
      typeof req.body?.block === "string" &&
      req.body.block.trim().length > 0
        ? req.body.block.trim()
        : null;

    const session =
      await createRecallSession(
        user.id,
        Number.isFinite(requestedCount)
          ? requestedCount
          : 5,
        {
          dailyDoseId,
          block,
        }
      );

    return res.status(201).json(session);
  } catch (error) {
    console.error(
      "POST /api/recall/session error:",
      error
    );

    const message =
      error instanceof Error
        ? error.message
        : "Could not create recall session";

    const status =
      message ===
        "Not authenticated" ||
      message ===
        "Invalid or expired session"
        ? 401
        : message ===
              "Daily Dose not found"
          ? 404
          : message.includes(
                "not allowed"
              )
            ? 403
            : 400;

    return res.status(status).json({
      message,
    });
  }
});

router.post(
  "/session/:sessionId/answer",
  async (req, res) => {
    try {
      const token =
        getSessionTokenFromCookie(
          req.headers.cookie
        );

      if (!token) {
        return res.status(401).json({
          message: "Not authenticated",
        });
      }

      const user =
        await getSessionUser(token);

      if (!user) {
        return res.status(401).json({
          message:
            "Invalid or expired session",
        });
      }

      const {
        questionId,
        selectedOptionId,
      } = req.body;

      if (
        typeof questionId !==
          "string" ||
        typeof selectedOptionId !==
          "string" ||
        !questionId.trim() ||
        !selectedOptionId.trim()
      ) {
        return res.status(400).json({
          message:
            "questionId and selectedOptionId are required",
        });
      }

      const result =
        await submitRecallAnswer({
          userId: user.id,
          sessionId:
            req.params.sessionId,
          questionId:
            questionId.trim(),
          selectedOptionId:
            selectedOptionId.trim(),
        });

      return res.status(200).json(
        result
      );
    } catch (error) {
      console.error(
        "POST /api/recall/session/:sessionId/answer error:",
        error
      );

      const message =
        error instanceof Error
          ? error.message
          : "Could not submit answer";

      return res.status(400).json({
        message,
      });
    }
  }
);

export default router;
