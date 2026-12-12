import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "../dist-server/server/app.js";

/**
 * The Express API, mounted as one Vercel function. `npm run build:api`
 * compiles server/ to dist-server/ (JavaScript + the Prisma contract), and the
 * function calls that compiled app, so nothing TypeScript has to be resolved at
 * runtime.
 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req as never, res as never);
}
