/**
 * Every student gets one teacher voice, and it stays theirs.
 *
 * The point is familiarity: a student who hears the same voice every session
 * hears their tutor, and a student whose voice changes session to session hears
 * a machine. So the voice is picked once, from a fixed list, and kept on the
 * account. Nothing here calls a model: the list is a config file, the pick is a
 * stable hash of the account id, and the preview a student hears in settings is
 * their own device speaking locally. The voice models themselves are the free
 * Edge read-aloud voices, so choosing a voice never spends an AI request.
 *
 * The id is what is stored. The voice names can change in config/tts.json
 * without touching a single account.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../db.js";
import { PROFILE_COLUMNS } from "../db-columns.js";

export type Teacher = {
  /** Stored on the account. Never shown to a student. */
  id: string;
  /** What the student sees. */
  name: string;
  nameEn: string;
  /** The Edge voice that reads Arabic text. */
  ar: string;
  /** The Edge voice that reads English text. */
  en: string;
  /** The Gemini voice for the explainer narration, so the video matches. */
  gemini: string;
};

/**
 * The ready-made set. Two Egyptian voices first, because the tutor speaks to
 * Egyptian students, then two Levantine ones for variety. Every id here was
 * confirmed against the engine's own voice list before it was written down.
 */
const FALLBACK: Teacher[] = [
  { id: "salma", name: "سلمى", nameEn: "Salma", ar: "ar-EG-SalmaNeural", en: "en-GB-HollieNeural", gemini: "Kore" },
  { id: "shakir", name: "شاكر", nameEn: "Shakir", ar: "ar-EG-ShakirNeural", en: "en-GB-OliverNeural", gemini: "Puck" },
  { id: "amany", name: "أماني", nameEn: "Amany", ar: "ar-SY-AmanyNeural", en: "en-US-AvaNeural", gemini: "Leda" },
  { id: "laith", name: "ليث", nameEn: "Laith", ar: "ar-SY-LaithNeural", en: "en-US-AndrewNeural", gemini: "Charon" },
];

function readConfig(): Teacher[] {
  const candidates = [
    path.join(process.cwd(), "config/tts.json"),
    fileURLToPath(new URL("../../../config/tts.json", import.meta.url)),
    fileURLToPath(new URL("../../config/tts.json", import.meta.url)),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8")) as { teachers?: Teacher[] };
      const list = (parsed.teachers ?? []).filter((entry) => entry?.id && entry.ar && entry.en);
      if (list.length) return list;
    } catch {
      // try the next location
    }
  }
  return FALLBACK;
}

const TEACHERS = readConfig();

export function teachers(): Teacher[] {
  return TEACHERS;
}

export function teacherById(id?: string | null): Teacher | null {
  if (!id) return null;
  return TEACHERS.find((entry) => entry.id === id) ?? null;
}

/**
 * The teacher a new account starts with. A plain character sum is enough: the
 * only requirement is that the same account id always lands on the same voice,
 * so the answer is stable even before the account has stored one.
 */
export function defaultTeacherId(userId: string): string {
  let sum = 0;
  for (let index = 0; index < userId.length; index += 1) sum = (sum + userId.charCodeAt(index)) % 9973;
  return TEACHERS[sum % TEACHERS.length].id;
}

/** The student's teacher: what they chose, or the one their account started with. */
export async function teacherForUser(userId: string): Promise<Teacher> {
  let stored: string | null = null;
  try {
    const profile = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId }).first();
    stored = (profile as { teacherVoice?: string | null } | null)?.teacherVoice ?? null;
  } catch (error) {
    // A voice must never be the reason a page fails.
    console.warn("teacher voice lookup failed", error instanceof Error ? error.message : "unknown error");
  }
  return teacherById(stored) ?? teacherById(defaultTeacherId(userId)) ?? TEACHERS[0];
}

/** Stores a change. Returns null when the id is not one of ours. */
export async function setTeacherForUser(userId: string, teacherId: string): Promise<Teacher | null> {
  const teacher = teacherById(teacherId);
  if (!teacher) return null;
  try {
    const existing = await db.orm.public.Profile.select(...PROFILE_COLUMNS).where({ userId }).first();
    if (existing) {
      // teacherVoice is not in the contract until the database has it; the cast
      // keeps this path compiling so the day it lands only the column is needed.
      await db.orm.public.Profile.where({ id: existing.id }).update({ teacherVoice: teacher.id } as never);
    } else {
      await db.orm.public.Profile.create({ userId, teacherVoice: teacher.id } as never);
    }
    return teacher;
  } catch (error) {
    // The column needs a migration that has not run yet. The student keeps the
    // voice their account maps to, and the settings screen says the change did
    // not save rather than pretending it did.
    console.warn("teacher voice could not be saved", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}
