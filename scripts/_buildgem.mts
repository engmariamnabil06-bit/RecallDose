import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "vite";
import puppeteer from "puppeteer-core";

const [boardFile, cutsFile, outPath] = process.argv.slice(2);
const board = JSON.parse(fs.readFileSync(boardFile, "utf8"));
const cuts = JSON.parse(fs.readFileSync(cutsFile, "utf8")) as { path: string; durationMs: number }[];
const vite = await createServer({ server: { port: 5173, strictPort: true }, logLevel: "error" });
await vite.listen();
const browser = await puppeteer.launch({ executablePath: "/opt/google/chrome/chrome", headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.evaluateOnNewDocument((payload: unknown) => { (window as any).__BOARD__ = payload; }, board);
const dir = "/tmp/gembuild";
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const segs: string[] = [];
for (let i = 0; i < cuts.length; i++) {
  const dur = cuts[i].durationMs / 1000;
  await page.goto(`http://localhost:5173/preview-board?at=${i}&reveal=all&bare=1`, { waitUntil: "networkidle2", timeout: 60000 });
  await page.waitForSelector(".ex-board", { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 900));
  const png = `${dir}/f${i}.png`;
  await page.screenshot({ path: png });
  const seg = `${dir}/s${i}.mp4`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-framerate", "25", "-i", png, "-i", cuts[i].path, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "25", "-c:a", "aac", "-b:a", "160k", "-af", "apad", "-t", String(dur), "-shortest", seg]);
  segs.push(seg);
  console.log("line", i, dur.toFixed(2));
}
fs.writeFileSync(`${dir}/list.txt`, segs.map((s) => `file '${s}'`).join("\n"));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${dir}/list.txt`, "-c", "copy", `${dir}/joined.mp4`]);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${dir}/joined.mp4`, "-stream_loop", "-1", "-i", "/home/sandbox/rd/public/audio/explainer-bed.mp3", "-filter_complex", "[1:a]volume=0.22,afade=t=in:st=0:d=2[bed];[0:a][bed]amix=inputs=2:duration=first:dropout_transition=0[a]", "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", outPath]);
console.log("built", outPath, execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,size", "-of", "csv=p=0", outPath]).toString().trim());
await browser.close(); await vite.close(); process.exit(0);
