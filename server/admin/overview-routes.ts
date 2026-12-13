import { Router, type Request } from "express";
import { getSessionUser } from "../auth/sessionUser.js";
import { adminOverview } from "./overview.js";

const router = Router();

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function ownerFor(req: Request) {
  const token = sessionToken(req);
  const user = token ? await getSessionUser(token) : null;
  return user && user.role === "ADMIN" ? user : null;
}

router.get("/overview", async (req, res) => {
  const owner = await ownerFor(req);
  if (!owner) return res.status(403).json({ message: "This page is for the RecallDose owner." });
  try {
    return res.json(await adminOverview());
  } catch (error) {
    console.error("admin overview", error);
    return res.status(500).json({ message: "Could not build the overview right now." });
  }
});

export default router;
