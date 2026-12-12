import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "../server/app.js";

/**
 * The Express API, mounted as one Vercel function. Requests keep their full
 * path (/api/...), so the routes inside the app match unchanged.
 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req as never, res as never);
}
