// usage: node scripts/boardvideo-capture.mjs <projectDir> [answerDelayMs]
import puppeteer from '/home/sandbox/rd/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { readFileSync } from 'node:fs';
const dir = process.argv[2] || '/downloads/board-gen3';
const scene = JSON.parse(readFileSync(`${dir}/src/scene.json`, 'utf8'));
const P1 = scene.phases[0].durationMs, TOTAL = P1 + scene.phases[1].durationMs;
const FPS = Number(process.env.FPS ?? 20), HOLD = Number(process.env.HOLD_MS ?? 9000); // the question stays up long enough to answer it
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: 'new',
  args: ['--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=2', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 693, deviceScaleFactor: 2 });
await page.goto(`file://${dir}/render.html`, { waitUntil: 'load', timeout: 30000 });
await new Promise(r => setTimeout(r, 600));
const plan = [];
for (let t = 0; t < P1; t += 1000 / FPS) plan.push([Math.round(t), null]);
for (let i = 0; i < Math.round(HOLD / (1000 / FPS)); i++) plan.push([P1, null]);
for (let t = P1 + 1; t <= TOTAL; t += 1000 / FPS) plan.push([Math.round(t), 'b']);
let i = 0;
for (const [t, ans] of plan) {
  await page.evaluate((t, ans) => window.__render(t, ans), t, ans);
  await page.screenshot({ path: `/tmp/frames/f${String(i++).padStart(5, '0')}.png` });
}
console.log('frames', i, 'P1', P1, 'TOTAL', TOTAL);
await browser.close();
