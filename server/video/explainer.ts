/**
 * The explainer video, rebuilt so it can run where the app runs.
 *
 * The original pipeline (server/video/explainer.mjs) was a command-line tool: it
 * drew each slide with ImageMagick and Pango, wrote into one temporary directory
 * and rendered the whole video in a single process. On the serverless host there
 * is no ImageMagick and no Pango, and one process cannot hold a minute of video
 * inside the function's sixty seconds, so the feature never existed in the app.
 *
 * This module keeps the parts that were right (a grounded Arabic script in
 * beats, Gemini's voice per beat, one slide per beat, ffmpeg mux) and replaces
 * the two that could not travel:
 *
 *   1. slides are rendered by ffmpeg itself, from a styled ASS overlay, because
 *      the bundled ffmpeg shapes Arabic through libass, harfbuzz and fribidi;
 *   2. every step is a plain function of a job, so the route can run one beat per
 *      request and stay inside the function limit.
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, rm, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { ffmpegPaths } from "../lecture-notes/ffmpeg.js";
import { callGemini } from "../ai/study-ai.js";
import { synthesise } from "../study-tools/voice.js";
import { SLIDE_FONT_BASE64 } from "./font-data.js";

const DISCLAIMER_AR = "مادة مساعدة للمذاكرة فقط، مش نصيحة طبية.";
const DISCLAIMER_EN = "Study support only, not medical advice.";
const SLIDE_FONT = process.env.EXPLAINER_FONT?.trim() || "Noto Sans Arabic";
const ARABIC = /[\u0600-\u06FF]/;

export type Beat = { title: string; bullets: string[]; narration: string; figure?: number | null };
export type Script = { title: string; beats: Beat[] };

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} exited ${code}: ${err.slice(0, 300)}`))));
  });
}

export function explainerConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/** One Gemini call, returning the parsed JSON body. */
/**
 * The script: four to six beats, Arabic or English, grounded in the material.
 *
 * The language follows the material, not the interface: a student who uploaded
 * an Arabic lecture gets an Arabic video even when the app is in English, and a
 * video whose narration does not match its slides is worse than no video.
 */
export async function writeScript(notes: string, topic: string, language: "ar" | "en", figures: { page: number; width?: number; height?: number }[] = []): Promise<Script> {
  const arabic = language === "ar";
  // The pictures come from the lecture itself. The writer picks one per scene by
  // its number, and a scene that gets no picture is drawn as a diagram instead.
  const figureLine = figures.length
    ? (arabic
      ? `\n\nالصور المتاحة من المحاضرة (رقم الصورة = صفحتها):\n${figures.map((figure, index) => `${index}: صفحة ${figure.page}${figure.width && figure.height ? ` (${figure.width}x${figure.height})` : ""}`).join("\n")}\nحط رقم الصورة في "figure"، ولو مفيش صورة مناسبة حط null.`
      : `\n\nPictures available from the lecture (picture number = its page):\n${figures.map((figure, index) => `${index}: page ${figure.page}${figure.width && figure.height ? ` (${figure.width}x${figure.height})` : ""}`).join("\n")}\nPut the picture number in "figure", or null when none fits.`)
    : "";
  const prompt = arabic
    ? `أنت بتجهز شرح صوتي قصير لطالب طب من مذكراته هو.
المطلوب شرح عن: "${topic}"، مدته من 40 لـ 90 ثانية، عربي مصري بسيط، من المادة اللي تحت وبس.
ممنوع أي رقم أو جرعة أو توصية مش موجودة في المادة. لو حاجة ناقصة متقولها.
قسّم الشرح لـ 4 إلى 6 مشاهد. كل مشهد: عنوان قصير (٤ كلمات كتحديد)، ونقطتين أو تلاتة قصار للشاشة، ونص التعليق الصوتي اللي هيتقرأ (جملتين كتحديد)، ورقم الصورة الأنسب من قايمة الصور اللي تحت (أو null لو مفيش صورة مناسبة).
آخر مشهد يكون سطر واحد: "${DISCLAIMER_AR}".
رجّع JSON بس بالشكل ده:
{"title":"","beats":[{"title":"","bullets":["",""],"narration":"","figure":null}]}

استخدم مادة الطالب اللي تحت بس.` + figureLine
    : `You are preparing a short spoken explainer for a medical student from their own notes.
The topic is "${topic}". It must last between 40 and 90 seconds, in plain English, using only the material below.
No number, dose or recommendation that is not in the material. If something is missing, say so.
Split it into 4 to 6 scenes. Each scene: a short title (four words at most), two or three short bullets for the screen, the narration that will be read aloud (two sentences at most), and the number of the most relevant picture from the list below (or null when none fits).
The last scene is one line: "${DISCLAIMER_EN}".
Return JSON only, in this shape:
{"title":"","beats":[{"title":"","bullets":["",""],"narration":"","figure":null}]}

Use only the student material below.` + figureLine;
  // The script goes through the app's own model chain rather than one model:
  // the same call that already retries and steps down when a model is busy, so a
  // 503 from one model does not reach the student as "the video failed".
  const result = await callGemini({
    surface: "lecture-summary",
    json: true,
    instruction: prompt,
    material: notes.slice(0, 12000),
    maxOutputTokens: 1800,
  });
  const text = result.text;
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("script was not JSON");
    parsed = JSON.parse(text.slice(start, end + 1));
  }
  const beats: Beat[] = Array.isArray(parsed?.beats)
    ? parsed.beats
        .map((beat: any) => ({
          title: String(beat?.title ?? "").trim(),
          bullets: Array.isArray(beat?.bullets) ? beat.bullets.map((b: any) => String(b ?? "").trim()).filter(Boolean).slice(0, 3) : [],
          narration: String(beat?.narration ?? "").trim(),
          figure: Number.isInteger(beat?.figure) && Number(beat.figure) >= 0 && Number(beat.figure) < figures.length ? Number(beat.figure) : null,
        }))
        .filter((beat: Beat) => beat.title && beat.narration)
    : [];
  if (!beats.length) throw new Error("script had no beats");
  return { title: String(parsed?.title ?? topic).trim(), beats: beats.slice(0, 6) };
}

/**
 * One mp3 of the beat's narration.
 *
 * This is the app's own read-aloud voice (Microsoft Edge's speech service, the
 * same one the note reader and the card videos already use), not Gemini's TTS.
 * Gemini's speech model was the obvious first choice and it was measured on this
 * host at over sixty seconds for one paragraph, which is longer than the
 * function is allowed to run, so every scene died with nothing to show. The Edge
 * voice returns in about a second, costs nothing, and sounds like the rest of
 * the app.
 */
export async function narrate(text: string, workDir: string, index: number): Promise<string> {
  const audio = await synthesise(text);
  if (!audio || audio.length < 1000) throw new Error("tts returned no audio");
  const mp3Path = path.join(workDir, `beat-${index}.mp3`);
  await writeFile(mp3Path, audio);
  return mp3Path;
}

function assText(value: string): string {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\r?\n/g, "\\N").trim();
}


/**
 * Make the slide font findable before anything is drawn.
 *
 * The first render on the host came out as empty boxes, English included, which
 * is what libass does when it can find no font at all: the bundled file was in
 * the function but nothing had told the text stack about it. Copying it into the
 * per-user font directory is the one place fontconfig always looks, and it costs
 * a file copy inside the same request.
 */
async function installSlideFont(): Promise<string> {
  const dir = path.join(os.tmpdir(), "explainer-fonts");
  const target = path.join(dir, "NotoSansArabic-Regular.ttf");
  try {
    await mkdir(dir, { recursive: true });
    if (!existsSync(target)) await writeFile(target, Buffer.from(SLIDE_FONT_BASE64, "base64"));
    const home = path.join(os.homedir(), ".fonts");
    await mkdir(home, { recursive: true }).catch(() => undefined);
    const homeCopy = path.join(home, "NotoSansArabic-Regular.ttf");
    if (!existsSync(homeCopy)) await copyFile(target, homeCopy).catch(() => undefined);
    return dir;
  } catch {
    return process.env.EXPLAINER_FONTS_DIR?.trim() || path.join(process.cwd(), "server/video/fonts");
  }
}

/** The slide as an ASS overlay covering the whole 1080x1920 frame. */
export function slideAss(beat: Beat, index: number, total: number, brand = "RECALLDOSE"): string {
  const rtl = ARABIC.test(`${beat.title} ${beat.bullets.join(" ")}`);
  const align = rtl ? 9 : 7;
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Brand,${SLIDE_FONT},40,&H00FFB27F,&H00FFB27F,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,90,90,150,1`,
    `Style: Title,${SLIDE_FONT},86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,${align},90,90,400,1`,
    `Style: Bullet,${SLIDE_FONT},52,&H00F5E4D7,&H00F5E4D7,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,${align},90,90,720,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const bullets = beat.bullets.map((line) => `• ${assText(line)}`).join("\\N\\N");
  const events = [
    `Dialogue: 0,0:00:00.00,0:00:10.00,Brand,,0,0,0,,${assText(`${brand} · ${index + 1}/${total}`)}`,
    `Dialogue: 0,0:00:00.00,0:00:10.00,Title,,0,0,0,,${assText(beat.title)}`,
    `Dialogue: 0,0:00:00.00,0:00:10.00,Bullet,,0,0,0,,${bullets}`,
  ];
  return `${header.join("\n")}\n${events.join("\n")}\n`;
}

/** One PNG slide, rendered by ffmpeg from the ASS overlay. */
export async function renderSlide(beat: Beat, index: number, total: number, workDir: string): Promise<string> {
  const { ffmpeg } = await ffmpegPaths();
  const assPath = path.join(workDir, `slide-${index}.ass`);
  const pngPath = path.join(workDir, `slide-${index}.png`);
  await writeFile(assPath, slideAss(beat, index, total), "utf8");
  // The bundled font is what makes Arabic shape on a host with no Arabic font
  // installed. It is checked in both places the build can leave it.
  const fonts = await installSlideFont();
  const subtitle = `${assPath.replace(/\\/g, "/").replace(/:/g, "\\:")}:fontsdir=${fonts.replace(/\\/g, "/").replace(/:/g, "\\:")}`;
  await run(ffmpeg, [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", "gradients=s=1080x1920:c0=0x0B1425:c1=0x122240:x0=0:y0=0:x1=1080:y1=1920",
    "-vf", `subtitles='${subtitle}',format=rgb24`,
    "-frames:v", "1",
    pngPath,
  ]);
  return pngPath;
}

/** Slide + narration -> one segment of the final video. */
export async function segment(slidePath: string, audioPath: string, workDir: string, index: number): Promise<string> {
  const { ffmpeg, ffprobe } = await ffmpegPaths();
  const out = path.join(workDir, `seg-${index}.mp4`);
  const duration = Number((await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", audioPath])).trim()) || 3;
  const hold = String(Math.max(1.2, duration + 0.4));
  const moving = slidePath.endsWith(".webm");
  if (moving) {
    // The scene is drawn as motion in the student's browser and arrives as a
    // short WebM. It is looped under the narration and re-encoded once, because
    // the browser's WebM and the MP4 the phone plays are different containers.
    await run(ffmpeg, [
      "-y", "-loglevel", "error",
      "-stream_loop", "-1", "-i", slidePath,
      "-i", audioPath,
      "-t", hold,
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-r", "24", "-vf", "scale=1080:1920",
      "-c:a", "aac", "-b:a", "128k", "-shortest",
      out,
    ]);
    return out;
  }
  await run(ffmpeg, [
    "-y", "-loglevel", "error",
    "-loop", "1", "-i", slidePath,
    "-i", audioPath,
    "-t", hold,
    // A still image needs no motion search: ultrafast keeps the encode to a
    // second or two, which is what makes a scene fit inside the function limit.
    "-c:v", "libx264", "-preset", "ultrafast", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", "24", "-vf", "scale=1080:1920",
    "-c:a", "aac", "-b:a", "128k", "-shortest",
    out,
  ]);
  return out;
}

/** All segments -> one MP4. */
export async function concat(segments: string[], workDir: string, outPath: string): Promise<string> {
  const { ffmpeg } = await ffmpegPaths();
  const listPath = path.join(workDir, "segments.txt");
  await writeFile(listPath, segments.map((file) => `file '${file}'`).join("\n"), "utf8");
  await run(ffmpeg, ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outPath]);
  return outPath;
}

/** A working directory for one request, cleaned up by the caller. */
export async function workDirFor(jobId: string, index: number): Promise<string> {
  const dir = path.join(os.tmpdir(), `explainer-${jobId}-${index}`);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function readBytes(file: string): Promise<Buffer> {
  return readFile(file);
}
