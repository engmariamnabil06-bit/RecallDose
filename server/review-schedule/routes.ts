import { Router } from "express";
import M from "../messages.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { buildReviewSchedule, recordMistakeReview } from "./service.js";

function getSessionTokenFromCookie(cookieHeader?: string) {
  if (!cookieHeader) return null;
  const cookie = cookieHeader.split(";").find((part) => part.trim().startsWith("session="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.trim().slice("session=".length));
  } catch {
    return null;
  }
}

const router = Router();

router.post("/:mistakeId/reviewed", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    if (!token) return res.status(401).json({ ...M.not_authenticated });
    const user = await getSessionUser(token);
    if (!user) return res.status(401).json({ ...M.invalid_or_expired_session });
    return res.json(await recordMistakeReview(user.id, req.params.mistakeId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not record review.";
    return res.status(message === "Review item not found" ? 404 : 500).json({ message });
  }
});

router.get("/", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);
    if (!token) return res.status(401).json({ ...M.not_authenticated });
    const user = await getSessionUser(token);
    if (!user) return res.status(401).json({ ...M.invalid_or_expired_session });
    return res.json(await buildReviewSchedule(user.id));
  } catch (error) {
    console.error("GET /api/review-schedule error:", error);
    return res.status(500).json({ ...M.schedule_could_not_build_your_review });
  }
});

export default router;
