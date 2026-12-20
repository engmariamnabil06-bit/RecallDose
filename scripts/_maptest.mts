import "dotenv/config";
import fs from "node:fs";
import { writeMindMap, mapIsGrounded, MapError } from "../server/mindmaps/map.js";
const lecture = fs.readFileSync("/tmp/lec.txt", "utf8").slice(0, 12000);
try {
  const { spec, model, branchShare } = await writeMindMap({ material: lecture, lectureName: "22- CVS-L22 Pharmacology" });
  console.log("MODEL", model);
  console.log("SHARES", branchShare.map((n) => n.toFixed(2)).join(" "));
  console.log(JSON.stringify(spec, null, 1));
} catch (error) {
  console.log("FAILED", error instanceof MapError ? `${error.code}: ${error.message}` : String(error));
}
// A lecture with no teachable content must be refused, not summarised.
const junk = "1 2 3 4 5 6 7 8 9 10 ".repeat(40);
try {
  const out = await writeMindMap({ material: junk, lectureName: "scan" });
  console.log("JUNK ACCEPTED (bad)", out.spec.branches.length);
} catch (error) {
  console.log("JUNK REFUSED", error instanceof MapError ? `${error.code}: ${error.message}` : String(error));
}
