/**
 * Past papers: the student uploads a paper from their own faculty, reads it as
 * questions, and sits it in exam mode.
 *
 * A paper belongs to one student. Nothing here returns another student's paper,
 * and a paper is never published, listed or shared: it is the most private
 * thing in the product after the lecture it came from.
 */
import { Router, type Request } from "express";
import multer from "multer";
import { Temporal } from "@js-temporal/polyfill";
import { db } from "../db.js";
import { getSessionUser } from "../auth/sessionUser.js";
import { extractText } from "../study-tools/routes.js";
import { parseQuestions, type PaperQuestion } from "./service.js";

const router = Router();

const MAX_BYTES = 12 * 1024 * 1024;
const allowedExtensions = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".md"]);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES } });

function sessionToken(req: Request): string | null {
  const value = req.headers.cookie?.split(";").find((part) => part.trim().startsWith("session="));
  if (!value) return null;
  try { return decodeURIComponent(value.trim().slice("session=".length)); } catch { return null; }
}

async function currentUser(req: Request) {
  const token = sessionToken(req);
  return token ? await getSessionUser(token) : null;
}

type Row = { id: string; title: string; fileName: string | null; questionCount: number; questions: string; createdAt: unknown };

function summarise(row: Row) {
  return {
    id: row.id,
    title: row.title,
    fileName: row.fileName,
    questionCount: row.questionCount,
    uploadedAt: new Date(String(row.createdAt)).toISOString(),
  };
}

router.get("/", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ message: "Please sign in to see your past papers." });
  const rows = await db.orm.public.PastPaper.where({ userId: user.id }).all();
  return res.json({ papers: rows.map(summarise).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)) });
});

router.get("/:id", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ message: "Please sign in to open your past paper." });
  const row = await db.orm.public.PastPaper.where({ id: req.params.id }).first();
  if (!row || row.userId !== user.id) return res.status(404).json({ message: "That paper is not in your account." });
  let questions: PaperQuestion[] = [];
  try { questions = JSON.parse(row.questions) as PaperQuestion[]; } catch { questions = []; }
  return res.json({ paper: { ...summarise(row), questions } });
});

router.post("/", upload.single("file"), async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ message: "Please sign in to upload a past paper." });

  const file = req.file;
  if (!file) return res.status(400).json({ message: "Choose the paper you want to sit." });

  const name = String(file.originalname ?? "paper");
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  if (!allowedExtensions.has(ext)) {
    return res.status(400).json({ message: "Upload the paper as a PDF, a photo, or a text file." });
  }

  try {
    const read = await extractText(file.buffer, ext, "eng+ara");
    const text = String(read.text ?? "").trim();
    if (!text) return res.status(422).json({ code: "NO_TEXT", message: "We could not read that paper. Try a clearer photo." });

    const questions = parseQuestions(text);
    if (questions.length < 2) {
      return res.status(422).json({ code: "NO_QUESTIONS", message: "No questions found on that paper." });
    }

    const now = Temporal.Now.instant();
    const title = name.replace(/\.[^.]+$/, "").slice(0, 120) || "Past paper";
    const row = await db.orm.public.PastPaper.create({
      userId: user.id,
      title,
      fileName: name.slice(0, 160),
      questionCount: questions.length,
      questions: JSON.stringify(questions),
      updatedAt: now,
    });

    return res.json({ paper: summarise(row as unknown as Row) });
  } catch (error) {
    console.error("past paper upload", error);
    return res.status(500).json({ message: "That upload did not go through. Try again." });
  }
});

router.delete("/:id", async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ message: "Please sign in to remove a past paper." });
  const row = await db.orm.public.PastPaper.where({ id: req.params.id }).first();
  if (!row || row.userId !== user.id) return res.status(404).json({ message: "That paper is not in your account." });
  await db.orm.public.PastPaper.where({ id: row.id }).delete();
  return res.json({ deleted: true });
});

/** multer refuses an oversized file before the handler runs; say so plainly. */
router.use((error: unknown, _req: Request, res: any, next: (value?: unknown) => void) => {
  const code = (error as { code?: string } | null)?.code;
  if (code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ message: "That file is larger than the limit. Choose a smaller file, or export it as a photo." });
  }
  return next(error);
});

export default router;
