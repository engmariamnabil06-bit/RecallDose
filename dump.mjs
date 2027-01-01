import pg from "pg";
import { readFileSync, writeFileSync } from "node:fs";
const url = readFileSync("/home/sandbox/.vault/recalldose-neon-database-url-4365bd/password","utf8").trim();
const pool = new pg.Pool({ connectionString: url, max: 1 });
const r = await pool.query(`SELECT "note" FROM "LectureNote" WHERE "id"='058cb01a-0208-4148-aee5-f1ecb6f81466'`);
await pool.end();
const note = JSON.parse(r.rows[0].note);
writeFileSync("/downloads/lecture-note-radiology-abdomen.json", JSON.stringify(note, null, 2));
console.log("sections", note.sections.length, "points", note.sections.reduce((n,s)=>n+s.points.length,0), "figures", note.sections.reduce((n,s)=>n+(s.figures||[]).length,0), "terms", note.sections.reduce((n,s)=>n+(s.terms||[]).length,0), "q", (note.questions||[]).length, "practical", (note.practical||[]).length, "gaps", (note.gaps||[]).length);
