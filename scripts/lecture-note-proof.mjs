/**
 * One command that proves a lecture becomes a note.
 *
 * It signs in as a student, uploads a recording through the same routes the page
 * uses, waits for the job, and prints the note it got back. Nothing here reaches
 * into the server's modules: it is the deployed HTTP surface, so a pass is the
 * feature working where the student will use it, not a unit test of it.
 *
 * Usage:
 *   node scripts/lecture-note-proof.mjs \
 *     --base https://<preview-host> \
 *     --file /path/to/lecture.mp3 \
 *     --title "Cardiology - the valves" \
 *     --email student@example.com --password '...' \
 *     --out /tmp/lecture-note-proof
 *
 * The email and password can come from RECALLDOSE_EMAIL / RECALLDOSE_PASSWORD
 * instead of the command line, which keeps them out of the shell history.
 *
 * Exit codes: 0 the note was produced, 1 the run failed, 2 the server refused
 * (a sentence in Arabic is printed as it came back, because that sentence is
 * what the student would see too).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const arg = (name, fallback = "") => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1] ?? fallback;
};

const base = arg("base", process.env.RECALLDOSE_BASE ?? "").replace(/\/+$/, "");
const file = arg("file");
const link = arg("link");
const title = arg("title", "");
const out = arg("out", "/tmp/lecture-note-proof");
const email = arg("email", process.env.RECALLDOSE_EMAIL ?? "");
const password = arg("password", process.env.RECALLDOSE_PASSWORD ?? "");
const everySeconds = Number(arg("every", "8"));
const maxChecks = Number(arg("checks", "60"));

if (!base) throw new Error("--base is required (the preview or production host)");
if (!file && !link) throw new Error("--file or --link is required");

/** A cookie the sign-in returned, so every later call is the same student. */
let cookie = "";

const say = (line) => process.stdout.write(`${line}\n`);

async function signIn() {
  if (!email || !password) throw new Error("--email and --password (or RECALLDOSE_EMAIL / RECALLDOSE_PASSWORD) are required");
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    say(`sign-in refused (${response.status}): ${body.error ?? body.message ?? "no message"}`);
    process.exit(2);
  }
  const jar = response.headers.getSetCookie?.() ?? [];
  cookie = jar.map((value) => value.split(";")[0]).join("; ");
  if (!cookie) throw new Error("sign-in succeeded but returned no session cookie");
  say(`signed in as ${body.user?.email ?? email}`);
}

/** The upload the page makes: one file, one title, the student's session. */
async function upload() {
  const form = new FormData();
  const bytes = await readFile(file);
  form.set("file", new Blob([bytes], { type: guessType(file) }), path.basename(file));
  if (title) form.set("title", title);
  const response = await fetch(`${base}/api/lecture-notes/upload`, { method: "POST", headers: { cookie }, body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    say(`upload refused (${response.status}): ${body.error ?? "no message"}`);
    process.exit(2);
  }
  say(`uploaded ${path.basename(file)} (${Math.round(bytes.length / 1024)} KB) as note ${body.id}`);
  return body.id;
}

/** The link the page accepts: a pasted recording URL instead of a file. */
async function addLink() {
  const response = await fetch(`${base}/api/lecture-notes/link`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ url: link, title }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    say(`link refused (${response.status}): ${body.error ?? "no message"}`);
    process.exit(2);
  }
  say(`accepted the link as note ${body.id}`);
  return body.id;
}

/**
 * A lecture takes minutes, so the work is a job the page polls. Each call to
 * /run picks the job up where the last one left it, which is why this loop can
 * hand a long recording to a host that stops the request after a while.
 */
async function waitForNote(id) {
  for (let check = 1; check <= maxChecks; check += 1) {
    await fetch(`${base}/api/lecture-notes/${id}/run`, { method: "POST", headers: { cookie } }).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, everySeconds * 1000));
    const response = await fetch(`${base}/api/lecture-notes/${id}`, { headers: { cookie } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      say(`reading the note failed (${response.status}): ${body.error ?? "no message"}`);
      process.exit(1);
    }
    if (body.status === "ready") return body;
    if (body.status === "failed") {
      say(`the job failed: ${body.error || "no message from the server"}`);
      process.exit(1);
    }
    say(`  ${check}/${maxChecks} ${body.status}`);
  }
  say(`still not ready after ${maxChecks} checks; the job is queued on the server and can be picked up later`);
  process.exit(1);
}

function guessType(name) {
  const extension = path.extname(name).toLowerCase();
  return (
    {
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".wav": "audio/wav",
      ".ogg": "audio/ogg",
      ".mp4": "video/mp4",
      ".mov": "video/quicktime",
      ".webm": "video/webm",
      ".pdf": "application/pdf",
    }[extension] ?? "application/octet-stream"
  );
}

const mmss = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

/** The note as text, in the order it will be read, with each point's second. */
function printNote(body) {
  const note = body.note;
  const map = body.map;
  say("");
  say(`plan ${body.plan}, full note ${body.fullNotes ? "included" : "locked on this plan"}`);
  if (map) {
    say(`map: ${map.nodes?.length ?? 0} ideas, ${map.edges?.length ?? 0} links — ${map.title ?? ""}`);
  }
  if (!note) {
    say("no note on this job");
    return;
  }
  if (note.locked) {
    say("this plan shows the map only, so the sections are locked; the map above is the free layer");
    return;
  }
  say(`title: ${note.title}`);
  say(`transcriber: ${note.transcriber}; ${note.sections.length} sections, ${note.sections.reduce((total, section) => total + section.points.length, 0)} points`);
  for (const [index, section] of note.sections.entries()) {
    say("");
    say(`${String(index + 1).padStart(2, "0")} ${section.arabicHeading || section.heading} — ${section.heading}  [${mmss(section.at)}]`);
    for (const point of section.points) say(`   ${mmss(point.at)}  ${point.text}`);
    for (const term of section.terms) say(`   * ${term.term} — ${term.arabic}: ${term.meaning}`);
    for (const figure of section.figures) say(`   [صورة ${mmss(figure.at)}] ${figure.caption} (${figure.storageKey})`);
  }
  if (note.gaps?.length) {
    say("");
    say("unclear in the recording:");
    for (const gap of note.gaps) say(`   ${mmss(gap.from)}–${mmss(gap.to)}  ${gap.reason}`);
  }
  if (note.questions?.length) {
    say("");
    say("اختبر نفسك:");
    for (const question of note.questions) say(`   [${mmss(question.at)}] ${question.stem}\n      ${question.answer}`);
  }
  if (note.practical?.length) {
    say("");
    say("امتحان العملي:");
    for (const item of note.practical) say(`   [${mmss(item.at)}] ${item.prompt}\n      ${item.answer}`);
  }
}

/** The pictures are private, so each one is fetched with the same session. */
async function downloadFigures(note) {
  const framesDir = path.join(out, "frames");
  await mkdir(framesDir, { recursive: true });
  let saved = 0;
  for (const section of note?.sections ?? []) {
    for (const figure of section.figures) {
      const response = await fetch(`${base}/api/lecture-notes/figures/${encodeURIComponent(figure.storageKey)}`, { headers: { cookie } });
      if (!response.ok) continue;
      await writeFile(path.join(framesDir, path.basename(figure.storageKey)), Buffer.from(await response.arrayBuffer()));
      saved += 1;
    }
  }
  return saved;
}

async function main() {
  await mkdir(out, { recursive: true });
  say(`target ${base}`);
  await signIn();
  const id = file ? await upload() : await addLink();
  const body = await waitForNote(id);

  // The note and the map are written as the two documents the page renders, so
  // the files here are the same JSON a student's browser received.
  if (body.note) await writeFile(path.join(out, "note.json"), JSON.stringify(body.note, null, 2), "utf8");
  if (body.map) await writeFile(path.join(out, "map.json"), JSON.stringify(body.map, null, 2), "utf8");
  await writeFile(path.join(out, "response.json"), JSON.stringify(body, null, 2), "utf8");
  const figures = await downloadFigures(body.note);
  say(`saved ${figures} picture(s), note.json and map.json in ${out}`);
  printNote(body);

  // The page a student reads, rendered from the same JSON the server returned.
  if (body.note && !body.note.locked) {
    const { spawnSync } = await import("node:child_process");
    const here = path.dirname(new URL(import.meta.url).pathname);
    const html = path.join(out, "note.html");
    const rendered = spawnSync(process.execPath, [path.join(here, "lecture-note-render.mjs"), "--note", path.join(out, "note.json"), "--out", html, "--frames", path.join(out, "frames")], {
      stdio: "inherit",
    });
    if (rendered.status === 0) say(`page: ${html}`);
    if (body.map) {
      spawnSync(process.execPath, [path.join(here, "lecture-map-render.mjs"), "--map", path.join(out, "map.json"), "--out", path.join(out, "map.html")], { stdio: "inherit" });
      say(`map page: ${path.join(out, "map.html")}`);
    }
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    say(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
