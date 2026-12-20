import fs from "node:fs";
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const FPS = 25;
const dur = [6859, 6627, 7965];           // a-2, a-3, a-4
const framesDir = "/tmp/hi/frames";
const ONLY = process.env.ONLY ? Number(process.env.ONLY) : null;
if (ONLY === null) { fs.rmSync(framesDir, { recursive: true, force: true }); }
fs.mkdirSync(framesDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto("file:///home/sandbox/rd/scripts/_hiexcerpt.html", { waitUntil: "load", timeout: 60000 });
await page.evaluate(async () => { const i = document.getElementById("plate") as HTMLImageElement; if (!i.complete) await new Promise((r) => (i.onload = r)); await (i as any).decode?.(); });
let n = ONLY === null ? 0 : dur.slice(0, ONLY).reduce((a, d) => a + Math.round((d / 1000) * FPS), 0);
for (let b = ONLY === null ? 0 : ONLY; b < (ONLY === null ? dur.length : ONLY + 1); b++) {
  await page.evaluate((i: number) => (window as any).setBeat(i), b);
  const count = Math.round((dur[b] / 1000) * FPS);
  for (let f = 0; f < count; f++) {
    await page.evaluate((t: number) => (window as any).setT(t), f / FPS);
    await page.screenshot({ path: `${framesDir}/f${String(n).padStart(5, "0")}.png` });
    n++;
  }
  console.log("beat", b, count, "frames");
}
await browser.close();
if (ONLY !== null) { console.log("rendered only", ONLY); process.exit(0); }

// narration: the three stored takes, joined, then the same bed as the delivered clips
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", "/tmp/pa/a-2.wav", "-i", "/tmp/pa/a-3.wav", "-i", "/tmp/pa/a-4.wav",
  "-filter_complex", "[0:a][1:a][2:a]concat=n=3:v=0:a=1[a]", "-map", "[a]", "/tmp/hi/vo.wav"]);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", `${framesDir}/f%05d.png`, "-i", "/tmp/hi/vo.wav",
  "-stream_loop", "-1", "-i", "/home/sandbox/rd/public/audio/explainer-bed.mp3",
  "-filter_complex", "[2:a]volume=0.22,afade=t=in:st=0:d=1.5[bed];[1:a][bed]amix=inputs=2:duration=first:dropout_transition=0[a]",
  "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", String(FPS), "-c:a", "aac", "-b:a", "160k", "-shortest",
  "/downloads/board-heart-highlight.mp4"]);
console.log("built", execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-of", "csv=p=0", "/downloads/board-heart-highlight.mp4"]).toString().trim());
process.exit(0);
