import "dotenv/config";
import fs from "node:fs";
import { writeMindMap, MapError } from "../server/mindmaps/map.js";
const lecture = fs.readFileSync("/tmp/lec.txt", "utf8").slice(0, 12000);
try {
  const { spec, model, pages } = await writeMindMap({ material: lecture, lectureName: "22- CVS-L22 Pharmacology" });
  console.log("OK model", model, "branches", spec.branches.length, "pages", pages.join(","));
  for (const b of spec.branches) console.log("-", b.heading, "| p", b.page, "|", b.excerpt.slice(0, 60));
} catch (error) {
  console.log("FAILED", error instanceof MapError ? `${error.code}: ${error.message}` : String(error));
}
