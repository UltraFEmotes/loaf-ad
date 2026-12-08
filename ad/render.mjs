// usage: node render.mjs --out DIR [--frames 1,2,3 | --range a-b] [--step k] [--workers n] [--png]
import puppeteer from 'puppeteer-core';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const out = arg('out'); const workers = +arg('workers', 4); const png = process.argv.includes('--png');
fs.mkdirSync(out, { recursive: true });
let frames = [];
if (arg('frames')) frames = String(arg('frames')).split(',').map(Number);
else { const [a, b] = String(arg('range', '0-2799')).split('-').map(Number); const st = +arg('step', 1); for (let f = a; f <= b; f += st) frames.push(f); }
const skipExisting = process.argv.includes('--resume');
if (skipExisting) frames = frames.filter(f => !fs.existsSync(path.join(out, `f${String(f).padStart(5, '0')}.${png ? 'png' : 'jpg'}`)));
const browser = await puppeteer.launch({
  executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', headless: 'new',
  args: ['--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files', '--disable-background-timer-throttling', '--font-render-hinting=none'],
});
const t0 = Date.now(); let done = 0;
async function worker(id) {
  const page = await browser.newPage(); await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGE ERROR', e.message)); page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE', m.text()); });
  await page.goto('file://' + path.join(here, 'index.html')); await page.evaluate(() => window.readyP);
  for (let i = id; i < frames.length; i += workers) {
    const f = frames[i];
    await page.evaluate(f => window.render(f), f);
    await page.screenshot({ path: path.join(out, `f${String(f).padStart(5, '0')}.${png ? 'png' : 'jpg'}`), type: png ? 'png' : 'jpeg', quality: 94, optimizeForSpeed: true });
    if (++done % 100 === 0) console.log(`${done}/${frames.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}
await Promise.all(Array.from({ length: Math.min(workers, frames.length) }, (_, i) => worker(i)));
await browser.close(); console.log('done', frames.length, 'frames in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
