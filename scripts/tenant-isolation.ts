/**
 * Tenant isolation release guard.
 *
 * One student's private material must never reach another student, and must
 * never reach an administrator either. This runs against a real database and a
 * real server: it creates three throwaway accounts, gives two of them notes and
 * flashcards carrying a unique marker, then checks every surface that can carry
 * that material across a tenant boundary.
 *
 *   DATABASE_URL=... BASE_URL=http://localhost:5077/api npx tsx scripts/tenant-isolation.ts
 *
 * The throwaway accounts use TENANT_TEST_PASSWORD when it is set. Otherwise a
 * random password is generated for each run. It is never printed.
 *
 * Exit code 0 means isolated. Any leak prints LEAK and exits 1.
 */
import crypto from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
Object.assign(globalThis, { Temporal });
import { db } from "../server/db.js";
import { findPassages } from "../server/ai/material-citations.js";

const BASE = (process.env.BASE_URL || "http://localhost:5077/api").replace(/\/+$/, "");
const stamp = Date.now();
const TEST_PASSWORD = process.env.TENANT_TEST_PASSWORD?.trim() || `Iso-${crypto.randomBytes(18).toString("base64url")}9!`;
const MARKER_A = `ZEBRAFINCH-${stamp}-A`;
const MARKER_B = `ZEBRAFINCH-${stamp}-B`;
const MARKER_A_CARD = `CARDINAL-${stamp}-A`;

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];
function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "LEAK"}  ${name}${detail ? ` - ${detail}` : ""}`);
}

async function api(path: string, options: { method?: string; body?: unknown; cookie?: string } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method: options.method || "GET",
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.cookie ? { Cookie: options.cookie } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let payload: any = null;
  try { payload = JSON.parse(text); } catch { payload = { raw: text }; }
  return { status: response.status, payload, text, cookie: (response.headers.get("set-cookie") || "").split(";")[0] };
}

async function register(label: string) {
  const response = await api("/auth/register", {
    method: "POST",
    body: { email: `isolation-${label}-${stamp}@recalledose.test`, password: TEST_PASSWORD, firstName: "Iso", lastName: label },
  });
  if (response.status !== 201) throw new Error(`register ${label} failed: ${response.status} ${response.text.slice(0, 160)}`);
  return { id: response.payload.user.id as string, cookie: response.cookie, email: response.payload.user.email as string };
}

async function main() {
  await db.connect();
  const studentA = await register("a");
  const studentB = await register("b");
  const teacher = await register("t");
  await db.orm.public.User.where({ id: teacher.id }).update({ role: "ADMIN" });

  const noteA = await api("/study-tools/notes", { method: "POST", cookie: studentA.cookie, body: {
    title: "A private lecture", subject: "Pharmacology",
    content: `Beta-1 blockade reduces heart rate and contractility. Private detail ${MARKER_A}.`,
  }});
  const noteB = await api("/study-tools/notes", { method: "POST", cookie: studentB.cookie, body: {
    title: "B private lecture", subject: "Pharmacology",
    content: `Beta-1 blockade reduces heart rate and contractility. Private detail ${MARKER_B}.`,
  }});
  if (![200, 201].includes(noteA.status) || ![200, 201].includes(noteB.status)) throw new Error(`note create failed: ${noteA.status}/${noteB.status}`);
  const noteAId = noteA.payload.note?.id || noteA.payload.notes?.find((n: any) => n.content.includes(MARKER_A))?.id;
  await api("/study-tools/cards", { method: "POST", cookie: studentA.cookie, body: {
    front: "What does beta-1 blockade do to heart rate?", back: `It lowers it. ${MARKER_A_CARD}`, subject: "Pharmacology",
  }});

  const listB = await api("/study-tools/notes", { cookie: studentB.cookie });
  check("B's note list excludes A's note", !listB.text.includes(MARKER_A) && !listB.text.includes(noteAId), `${listB.status}`);
  const listA = await api("/study-tools/notes", { cookie: studentA.cookie });
  check("A's own note list still returns A's note", listA.text.includes(MARKER_A) && !listA.text.includes(MARKER_B), `${listA.status}`);

  const deleteByB = await api(`/study-tools/notes/${noteAId}`, { method: "DELETE", cookie: studentB.cookie });
  const stillThere = await api("/study-tools/notes", { cookie: studentA.cookie });
  // The route answers with the caller's own list, so a 200 alone proves nothing:
  // the property that matters is that A's note is still there afterwards.
  check("B's delete attempt leaves A's note in place", stillThere.text.includes(MARKER_A) && !deleteByB.text.includes(MARKER_A), `status=${deleteByB.status}`);

  const cardsB = await api("/study-tools/cards", { cookie: studentB.cookie });
  check("B's flashcard list excludes A's card", !cardsB.text.includes(MARKER_A_CARD), `${cardsB.status}`);

  const query = { stem: "What does beta-1 blockade do to heart rate and contractility?", correct: "It reduces heart rate and contractility" };
  const passagesA = await findPassages(studentA.id, query);
  const passagesB = await findPassages(studentB.id, query);
  const passagesT = await findPassages(teacher.id, query);
  const textA = passagesA.map((p) => p.text).join(" ");
  const textB = passagesB.map((p) => p.text).join(" ");
  const textT = passagesT.map((p) => p.text).join(" ");
  check("A's retrieval returns A's material only", textA.includes(MARKER_A) && !textA.includes(MARKER_B), `${passagesA.length} passages`);
  check("B's retrieval returns B's material only", textB.includes(MARKER_B) && !textB.includes(MARKER_A), `${passagesB.length} passages`);
  check("A teacher's retrieval returns neither student's material", !textT.includes(MARKER_A) && !textT.includes(MARKER_B), `${passagesT.length} passages`);

  const explainAsB = await api("/ai/study/mistake-explanation", { method: "POST", cookie: studentB.cookie, body: { questionId: "does-not-matter" } });
  check("B's tutor call cannot reach A's material", !explainAsB.text.includes(MARKER_A), `status=${explainAsB.status}`);

  for (const id of [studentA.id, studentB.id, teacher.id]) {
    await db.orm.public.StudyNote.where({ userId: id }).delete().catch(() => undefined);
    await db.orm.public.StudyCard.where({ userId: id }).delete().catch(() => undefined);
    await db.orm.public.User.where({ id }).delete().catch(() => undefined);
  }

  const failures = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failures.length}/${results.length} checks passed`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((error) => { console.error("TEST ERROR", error); process.exit(2); });
