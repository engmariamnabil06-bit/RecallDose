import { Router } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { createRecallSession, recallAvailability, recallBlocks } from "./service.js";
import { submitRecallAnswer } from "./answer.js";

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

/** Curriculum blocks that hold usable questions for this student's faculty. */
router.get("/blocks", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    if (!token) return res.status(401).json({ message: "Not authenticated" });
    const user = await getSessionUser(token);
    if (!user) return res.status(401).json({ message: "Invalid or expired session" });

    const facultyName =
      typeof req.query?.faculty === "string" && req.query.faculty.trim().length > 0
        ? req.query.faculty.trim()
        : null;

    res.json(await recallBlocks(facultyName, user.id));
  } catch (error) {
    console.error("GET /api/recall/blocks error:", error);
    res.status(503).json({ message: "Could not read the blocks right now." });
  }
});

/** Which faculties hold usable recall questions, computed from the bank. */
router.get("/availability", async (_req, res) => {
  try {
    res.json({ faculties: await recallAvailability() });
  } catch (error) {
    console.error("GET /api/recall/availability error:", error);
    res.status(503).json({ message: "Could not check question availability." });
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

    const session =
      await createRecallSession(
        user.id,
        Number.isFinite(requestedCount)
          ? requestedCount
          : 5,
        {
          dailyDoseId,
          facultyName:
            typeof req.body?.faculty === "string" &&
            req.body.faculty.trim().length > 0
              ? req.body.faculty.trim()
              : null,
          rememberFaculty: req.body?.rememberFaculty === true,
          block:
            typeof req.body?.block === "string" &&
            req.body.block.trim().length > 0
              ? req.body.block.trim()
              : null,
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
