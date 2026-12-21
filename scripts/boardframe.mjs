// one frame at a given time from an already-rendered project: node boardframe.mjs <dir> <ms> <out.png>
import puppeteer from '/home/sandbox/rd/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
const [dir, ms, out] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: 'new', args: ['--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=2', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 693, deviceScaleFactor: 2 });
await page.goto(`file://${dir}/render.html`, { waitUntil: 'load', timeout: 30000 });
await new Promise((r) => setTimeout(r, 500));
await page.evaluate((t, a) => window.__render(t, a), Number(ms), Number(ms) > 0 ? 'b' : null);
await page.screenshot({ path: out });
await browser.close();
console.log('frame', out);
