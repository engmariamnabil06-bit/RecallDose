import { Router } from "express";
import M from "../messages.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { buildRecallTwin } from "./service.js";

function getSessionTokenFromCookie(cookieHeader?: string) {
  if (!cookieHeader) return null;

  const sessionCookie = cookieHeader
    .split(";")
    .find((cookie) => cookie.trim().startsWith("session="));

  if (!sessionCookie) return null;

  try {
    return decodeURIComponent(
      sessionCookie.trim().slice("session=".length)
    );
  } catch {
    return null;
  }
}

const router = Router();

router.get("/", async (req, res) => {
  try {
    const token = getSessionTokenFromCookie(req.headers.cookie);

    if (!token) {
      return res.status(401).json({ ...M.not_authenticated });
    }

    const user = await getSessionUser(token);

    if (!user) {
      return res.status(401).json({ ...M.invalid_or_expired_session });
    }

    const recallTwin = await buildRecallTwin({ userId: user.id });
    return res.json(recallTwin);
  } catch (error) {
    console.error("GET /api/recall-twin error:", error);
    return res.status(500).json({
      ...M.twin_could_not_load_recall_twin,
    });
  }
});

export default router;
