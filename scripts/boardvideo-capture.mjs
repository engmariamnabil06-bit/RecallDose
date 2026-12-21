import puppeteer from '/home/sandbox/rd/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { readFileSync } from 'node:fs';
const scene = JSON.parse(readFileSync('/downloads/board-gen3/src/scene.json', 'utf8'));
const P1 = scene.phases[0].durationMs, TOTAL = P1 + scene.phases[1].durationMs;
const FPS = 20, HOLD = 3500;
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: 'new',
  args: ['--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=2', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 693, deviceScaleFactor: 2 });
await page.goto('file:///downloads/board-gen3/render.html', { waitUntil: 'load', timeout: 30000 });
await new Promise(r => setTimeout(r, 600));
const plan = [];
for (let t = 1; t < P1; t += 1000 / FPS) plan.push([Math.round(t), null]);
for (let i = 0; i < Math.round(HOLD / (1000 / FPS)); i++) plan.push([P1, null]);
for (let t = P1 + 1; t <= TOTAL; t += 1000 / FPS) plan.push([Math.round(t), 'b']);
let i = 0;
for (const [t, ans] of plan) {
  await page.evaluate((t, ans) => window.__render(t, ans), t, ans);
  await page.screenshot({ path: `/tmp/frames/f${String(i++).padStart(5, '0')}.png` });
}
console.log('frames', i, 'P1', P1, 'TOTAL', TOTAL);
await browser.close();
