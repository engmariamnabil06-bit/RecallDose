import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { buildNote } from "./server/lecture-notes/note.js";
import { extractFrames } from "./server/lecture-notes/frames.js";

const url = readFileSync("/home/sandbox/.vault/recalldose-neon-database-url-4365bd/password", "utf8").trim();
const pool = new pg.Pool({ connectionString: url, max: 1 });
const row = (await pool.query(`SELECT "transcript" FROM "LectureAudio" ORDER BY "createdAt" DESC LIMIT 1`)).rows[0];
await pool.end();
const parsed = JSON.parse(row.transcript);
const segments = parsed.segments;

const frames: any[] = [];
console.log("frames:", frames.length, frames.map((f: any) => f.at).join(","));

const key = readFileSync("/home/sandbox/.vault/google-ai-studio-gemini-api-key-0008b7/password", "utf8").trim();
const write = async (prompt: string) => {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${key}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.15, responseMimeType: "application/json", maxOutputTokens: 8192 } }),
    signal: AbortSignal.timeout(240000),
  });
  if (!r.ok) { const body = await r.text(); throw new Error(`AI_${r.status}: ${body.slice(0,200)}`); }
  const p: any = await r.json();
  return (p?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text).join("");
};

let note: any;
try { note = await buildNote({
  title: "Radiology - Abdomen CT (lecture 01)",
  segments,
  frames,
  storeFigure: async (frame: any) => {
    const name = `figure-${frame.at}s.jpg`;
    mkdirSync("/tmp/out/frames", { recursive: true });
    writeFileSync(`/tmp/out/frames/${name}`, frame.image);
    return { storageKey: name };
  },
  write,
  transcriber: parsed.transcriber || "gemini:gemini-transcribe-1",
  durationSeconds: 180,
  unit: "second",
}); } catch (e:any) { console.log("BUILD ERROR:", String(e.message).slice(0,300)); process.exit(0); }
mkdirSync("/tmp/out", { recursive: true });
writeFileSync("/tmp/out/note.json", JSON.stringify(note, null, 2));
console.log("sections:", note.sections.length, "points:", note.sections.reduce((n: number, s: any) => n + s.points.length, 0), "terms:", note.sections.reduce((n: number, s: any) => n + (s.terms?.length || 0), 0), "figures:", note.sections.reduce((n: number, s: any) => n + (s.figures?.length || 0), 0), "questions:", note.questions?.length, "gaps:", note.gaps?.length);
