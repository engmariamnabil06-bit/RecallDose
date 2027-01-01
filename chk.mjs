import pg from "pg";
import { readFileSync } from "node:fs";
const url = readFileSync("/home/sandbox/.vault/recalldose-neon-database-url-4365bd/password","utf8").trim();
const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15000 });
try {
  const a = await pool.query(`SELECT "fingerprint", "durationSeconds", length("transcript") AS len, "createdAt" FROM "LectureAudio" ORDER BY "createdAt" DESC LIMIT 3`);
  console.log("LectureAudio rows:", a.rows.map(r=>({dur:r.durationSeconds, len:r.len, at:r.createdAt})));
  if (a.rows[0]) {
    const t = JSON.parse((await pool.query(`SELECT "transcript" FROM "LectureAudio" WHERE "fingerprint"=$1`, [a.rows[0].fingerprint])).rows[0].transcript);
    const segs = t.segments || [];
    console.log("segments:", segs.length, "transcriber:", t.transcriber);
    console.log("first 3:", JSON.stringify(segs.slice(0,3)).slice(0,500));
    console.log("total chars:", segs.reduce((n,s)=>n+String(s.text||"").length,0));
  }
  const n = await pool.query(`SELECT "status", left("errorMessage",200) AS err, length("note") AS notelen, "countedSeconds" FROM "LectureNote" ORDER BY "createdAt" DESC LIMIT 3`);
  console.log("notes:", n.rows);
} catch(e) { console.log("ERR", String(e.message).slice(0,200)); }
await pool.end();
