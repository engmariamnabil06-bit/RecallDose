/**
 * The student's teacher voice, on the client.
 *
 * The account holds one teacher, chosen at sign-up and changeable in settings.
 * Every spoken surface reads it from here, so the tutor in a card, in listen,
 * and in the viva is the same person. It is fetched once per session and cached;
 * nothing here calls a model, and the preview in settings is the phone speaking
 * locally, so trying a voice costs nothing.
 */
import { useCallback, useEffect, useState } from "react";
import { apiUrl } from "./api";

export type TeacherOption = { id: string; name: string; nameEn: string };
export type TeacherState = { current: string; teachers: TeacherOption[] };

let cached: TeacherState | null = null;
let inflight: Promise<TeacherState | null> | null = null;

/** The teacher list and the student's current one, fetched once. */
export async function loadTeacherVoice(): Promise<TeacherState | null> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await fetch(apiUrl("/api/study-tools/teacher-voice"), { credentials: "include" });
      if (!response.ok) return null;
      const data = (await response.json()) as TeacherState;
      if (!data?.current || !Array.isArray(data.teachers)) return null;
      cached = data;
      return data;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The English name of the student's teacher, once known, for matching a device voice. */
export function teacherNameEn(): string | null {
  if (!cached) return null;
  return cached.teachers.find((entry) => entry.id === cached!.current)?.nameEn ?? null;
}

/** True once the teacher has been fetched, so a caller can wait for it before speaking. */
export function teacherLoaded(): boolean {
  return cached !== null;
}

export function useTeacherVoice() {
  const [state, setState] = useState<TeacherState | null>(cached);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!cached) loadTeacherVoice().then((next) => { if (alive) setState(next); });
    return () => { alive = false; };
  }, []);

  const choose = useCallback(async (teacherId: string) => {
    setSaving(true);
    try {
      const response = await fetch(apiUrl("/api/study-tools/teacher-voice"), {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId }),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as TeacherState;
      cached = data;
      setState(data);
      return true;
    } catch {
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  return { current: state?.current ?? null, teachers: state?.teachers ?? [], saving, choose };
}
