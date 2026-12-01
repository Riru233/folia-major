import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'fs';

const mode = process.argv[2] ?? 'classicLiuli';
const start = process.argv[3] ?? '1.5';
const idx = Number(process.argv[4] ?? '0');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=${mode}&start=${start}&freeze=1`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1600);

const info = await page.evaluate((i) => {
  const el = [...document.querySelectorAll('[data-text-glass]')][i];
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const url = (cs.maskImage || cs.webkitMaskImage || '').replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
  return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height), url };
}, idx);

const mask = await page.evaluate(async ({ url, w, h }) => {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
  return Array.from(ctx.getImageData(0, 0, w, h).data.filter((_, i) => i % 4 === 3));
}, { url: info.url, w: info.w, h: info.h });

await page.addStyleTag({ content: `
[data-text-glass], [data-text-glass] * {
  backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
  mask-image: none !important; -webkit-mask-image: none !important;
  color: #00ff00 !important; -webkit-text-stroke: 0 !important; filter: none !important;
}` });
await page.waitForTimeout(150);
const rect2 = await page.evaluate((i) => {
  const r = [...document.querySelectorAll('[data-text-glass]')][i].getBoundingClientRect();
  return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height) };
}, idx);
const shot = `test/ui/_tmpOverlay-ink.png`;
await page.screenshot({ path: shot, clip: { x: rect2.x, y: rect2.y, width: rect2.w, height: rect2.h } });
const png = PNG.sync.read(fs.readFileSync(shot));
for (let i = 0; i < info.w * info.h; i += 1) {
  if (mask[i] > 60) {
    png.data[i * 4] = 255; png.data[i * 4 + 1] = 0; png.data[i * 4 + 2] = 0;
  }
}
fs.writeFileSync('test/ui/_tmpOverlay.png', PNG.sync.write(png));
console.log('saved', info.w, info.h);
await browser.close();
