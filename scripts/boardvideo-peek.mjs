import puppeteer from '/home/sandbox/rd/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: 'new', args: ['--no-sandbox','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 693, deviceScaleFactor: 2 });
await page.goto('file:///downloads/board-gen3/render.html', { waitUntil: 'load' });
await new Promise(r=>setTimeout(r,500));
const shots = [[6000,null,'/tmp/pk1.png'],[11200,null,'/tmp/pk2.png'],[22000,'b','/tmp/pk3.png'],[16000,'b','/tmp/pk4.png']];
for (const [t,a,f] of shots) { await page.evaluate((t,a)=>window.__render(t,a), t, a); await new Promise(r=>setTimeout(r,120)); await page.screenshot({path:f}); }
await browser.close(); console.log('ok');
