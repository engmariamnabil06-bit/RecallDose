import type { VercelRequest, VercelResponse } from "@vercel/node";
import app from "./_server/server/app.js";

/**
 * The Express API as one Vercel function. `npm run build:api` compiles server/
 * into api/_server/, inside the function directory, so the compiled code is
 * bundled with the function instead of being looked for at runtime.
 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req as never, res as never);
}
