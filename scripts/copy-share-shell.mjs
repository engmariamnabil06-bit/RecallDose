/**
 * The shared-question page is the app's own HTML with a different <head>, so
 * the function needs a copy of the built shell inside its own folder.
 * Run after `vite build`; api/_server/** is what the function carries.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const from = "dist/index.html";
const to = "api/_server/share-shell.html";

if (!existsSync(from)) {
  console.error(`copy-share-shell: ${from} is missing; run the build first.`);
  process.exit(1);
}
mkdirSync("api/_server", { recursive: true });
copyFileSync(from, to);
console.log(`copy-share-shell: ${from} -> ${to}`);
