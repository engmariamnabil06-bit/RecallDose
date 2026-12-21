import "dotenv/config";
import fs from "node:fs";
import { writeMindMap, MapError } from "../server/mindmaps/map.js";
const lecture = fs.readFileSync("/tmp/lec-cvs.txt", "utf8");
try {
  const { spec, model } = await writeMindMap({ material: lecture, lectureName: "22- CVS-L22 Pharmacology" });
  fs.writeFileSync("/downloads/mindmap-radial/src/map.json", JSON.stringify({ ...spec, model, lectureName: "CVS-L22 Pharmacology" }, null, 2));
  console.log("OK", model, spec.branches.length);
} catch (error) {
  console.log("FAILED", error instanceof MapError ? `${error.code}: ${error.message}` : String(error));
}
