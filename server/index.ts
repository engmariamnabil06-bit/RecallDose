import dotenv from "dotenv";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import app from "./app.js";
import { db } from "./db.js";
import { logAiDevModeAtStartup } from "./ai/dev-mode.js";

dotenv.config();

const PORT = Number(process.env.PORT || 5000);

/**
 * The built site, served from the same process as the API.
 *
 * On Vercel the static files and the API are two deployments, so this was never
 * needed. A single web service on another host has to do both, or every route
 * that is not /api answers 404. When there is no build on disk nothing changes:
 * the process is the API alone, exactly as before.
 */
function serveBuiltSite() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // The API is compiled into api/_server, so the built site is found from the
  // working directory first and then by walking up from the compiled file.
  const candidates = [
    path.resolve(process.cwd(), "dist"),
    path.resolve(here, "../../../dist"),
    path.resolve(here, "../../dist"),
  ];
  const dist = candidates.find((dir) => fs.existsSync(path.join(dir, "index.html")));
  if (!dist) {
    console.log("No built site on disk: serving the API only.");
    return;
  }
  const indexFile = path.join(dist, "index.html");
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(indexFile));
  console.log(`Serving the built site from ${dist}`);
}

async function startServer() {
  // Loud, early: dev mode is announced before the database is touched.
  logAiDevModeAtStartup();
  try {
    await db.connect();
    serveBuiltSite();

    app.listen(PORT, () => {
      console.log(`RECALLDOSE API running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("DATABASE CONNECTION ERROR:", error);
    process.exit(1);
  }
}

void startServer();
