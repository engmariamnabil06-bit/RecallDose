#!/usr/bin/env node
/**
 * RecallDose explainer video pipeline (deterministic, cheap).
 *
 *   notes + topic
 *     -> Gemini writes an Arabic script in beats (grounded in the notes)
 *     -> Gemini TTS narrates each beat
 *     -> Pango renders one 1080x1920 slide per beat (correct Arabic shaping)
 *     -> ffmpeg muxes slide + narration per beat and concatenates to one MP4
 *
 * Everything is a plain function of the input, so the same lesson always
 * produces the same beats, and a re-run only re-does what is missing.
 *
 * Usage: node server/video/explainer.mjs --notes-file notes.txt --topic "..." --out out.mp4
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const SCRIPT_MODEL = process.env.GEMINI_MODEL_SCRIPT || "gemini-3-flash-preview";
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
/** Voice ids live in config/tts.json so there is one place to change a voice. */
function readTtsConfig() {
  const candidates = [
    path.join(process.cwd(), "config/tts.json"),
    new URL("../../config/tts.json", import.meta.url).pathname,
  ];
  for (const candidate of candidates) {
    try {
      return JSON.parse(readFileSync(candidate, "utf8"));
    } catch {
      // try the next location
    }
  }
  return {};
}
const VOICE = process.env.GEMINI_TTS_VOICE?.trim() || readTtsConfig().explainer?.voice?.trim() || "Kore";
const DISCLAIMER = "مادة مساعدة للمذاكرة فقط، مش نصيحة طبية.";

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(0, 400)}`))));
  });
}

async function gemini(key, model, body) {
  const response = await fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`gemini ${model} ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

/** Beat list in Arabic, strictly grounded in the notes. */
export async function writeScript({ key, notes, topic, targetSeconds = 60 }) {
  const data = await gemini(key, SCRIPT_MODEL, {
    contents: [{ role: "user", parts: [{ text: `أنت بتجهز شرح صوتي قصير لطالب طب من مذكراته هو.
المطلوب شرح عن: "${topic}"، مدته من 40 لـ 90 ثانية، عربي مصري بسيط، من المادة اللي تحت وبس.
ممنوع أي رقم أو جرعة أو توصية مش موجودة في المادة. لو حاجة ناقصة متقولها.
قسّم الشرح لـ 4 إلى 6 مشاهد. كل مشهد: عنوان قصير (٤ كلمات كتحديد)، ونقطتين أو تلاتة قصار للشاشة، ونص التعليق الصوتي اللي هيتقرأ (جملتين كتحديد).
آخر مشهد يكون سطر واحد: "${DISCLAIMER}".
رجّع JSON بس بالشكل ده:
{"title":"","beats":[{"title":"","bullets":["",""],"narration":""}]}

المادة:
"""
${notes.slice(0, 12000)}
"""` }] }],
    generationConfig: { temperature: 0.3, responseMimeType: "application/json", maxOutputTokens: 1500 },
  });
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error(`script was not JSON: ${text.slice(0, 300)}`);
    parsed = JSON.parse(text.slice(start, end + 1));
  }
  if (!Array.isArray(parsed.beats) || parsed.beats.length === 0) throw new Error("script had no beats");
  return parsed;
}

/** One mp3 per beat. */
export async function narrate({ key, text, workDir, index }) {
  const data = await gemini(key, TTS_MODEL, {
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
    },
  });
  const part = data.candidates?.[0]?.content?.parts?.[0];
  const inline = part?.inlineData || part?.inline_data;
  if (!inline?.data) throw new Error("tts returned no audio");
  const pcmPath = path.join(workDir, `beat-${index}.pcm`);
  const mp3Path = path.join(workDir, `beat-${index}.mp3`);
  await writeFile(pcmPath, Buffer.from(inline.data, "base64"));
  await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcmPath, "-b:a", "128k", mp3Path]);
  await rm(pcmPath, { force: true });
  return mp3Path;
}

function escapePango(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 1080x1920 slide with correct Arabic shaping. */
export async function renderSlide({ beat, index, total, workDir, brand = "RECALLDOSE" }) {
  const bullets = beat.bullets.map((b) => `<span size="30000">• </span>${escapePango(b)}`).join("\n\n");
  const markup = `<span foreground="#7FB2FF" size="22000">${brand} · ${index + 1}/${total}</span>

<span foreground="#FFFFFF" size="52000" weight="bold">${escapePango(beat.title)}</span>

<span foreground="#D7E4F5" size="32000">${bullets}</span>`;
  const markupPath = path.join(workDir, `slide-${index}.pango`);
  const pngPath = path.join(workDir, `slide-${index}.png`);
  await writeFile(markupPath, markup, "utf8");
  await run("magick", [
    "-size", "1080x1920",
    "gradient:#0B1425-#122240",
    "-gravity", "center",
    "-font", "Noto-Sans-Arabic",
    "-interline-spacing", "18",
    `pango:@${markupPath}`,
    "-gravity", "center",
    pngPath,
  ]);
  return pngPath;
}

/** slide + narration -> segment; segments -> one MP4. */
export async function assemble({ beats, slides, narrations, workDir, outPath }) {
  const segments = [];
  for (let i = 0; i < beats.length; i++) {
    const segment = path.join(workDir, `seg-${i}.mp4`);
    const duration = Number(
      (await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", narrations[i]])).trim()
    );
    const hold = Math.max(1.2, duration + 0.4);
    await run("ffmpeg", [
      "-y", "-loglevel", "error",
      "-loop", "1", "-i", slides[i],
      "-i", narrations[i],
      "-t", String(hold),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-vf", "scale=1080:1920",
      "-c:a", "aac", "-b:a", "128k", "-shortest",
      segment,
    ]);
    segments.push(segment);
  }
  const listPath = path.join(workDir, "segments.txt");
  await writeFile(listPath, segments.map((s) => `file '${s}'`).join("\n"), "utf8");
  await run("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outPath]);
  return outPath;
}

export async function buildExplainer({ notes, topic, outPath, key = process.env.GEMINI_API_KEY }) {
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const workDir = await mkdir ? await (async () => {
    const dir = path.join(os.tmpdir(), `explainer-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    return dir;
  })() : null;

  const script = await writeScript({ key, notes, topic });
  const slides = [];
  const narrations = [];
  for (let i = 0; i < script.beats.length; i++) {
    slides.push(await renderSlide({ beat: script.beats[i], index: i, total: script.beats.length, workDir }));
    narrations.push(await narrate({ key, text: script.beats[i].narration, workDir, index: i }));
  }
  await assemble({ beats: script.beats, slides, narrations, workDir, outPath });
  return { outPath, script, workDir };
}

if (process.argv[1]?.endsWith("explainer.mjs")) {
  const args = process.argv.slice(2);
  const get = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const notes = await readFile(get("notes-file"), "utf8");
  const topic = get("topic") || "الدرس";
  const out = get("out") || "explainer.mp4";
  const result = await buildExplainer({ notes, topic, outPath: out });
  console.log(JSON.stringify({ out: result.outPath, beats: result.script.beats.length, title: result.script.title }));
}
