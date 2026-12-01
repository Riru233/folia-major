import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import fs from 'fs';

const mode = process.argv[2] ?? 'liuli';
const start = process.argv[3] ?? '7';
const idx = Number(process.argv[4] ?? '0');

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=${mode}&start=${start}&freeze=1`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

const info = await page.evaluate((i) => {
  const els = [...document.querySelectorAll('[data-text-glass]')];
  const el = els[i];
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const url = (cs.maskImage || cs.webkitMaskImage || '').replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
  return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height), url, text: el.textContent.slice(0, 40) };
}, idx);
if (!info.url) { console.log('no mask', info); process.exit(0); }

// 用掩码图本身取 alpha（缩到元素 CSS 尺寸）
const mask = await page.evaluate(async ({ url, w, h }) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Array(w * h);
  for (let i = 0; i < w * h; i += 1) out[i] = d[i * 4 + 3] > 100 ? 1 : 0;
  return out;
}, { url: info.url, w: info.w, h: info.h });

// 只留文字：关掉玻璃，把字刷成纯黑
await page.addStyleTag({ content: `
[data-text-glass], [data-text-glass] * {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  mask-image: none !important;
  -webkit-mask-image: none !important;
  color: #000 !important;
  -webkit-text-stroke: 0 !important;
  filter: none !important;
}
` });
await page.waitForTimeout(120);
const shotPath = `test/ui/_tmpAlign-${mode}.png`;
const rect2 = await page.evaluate((i) => {
  const el = [...document.querySelectorAll('[data-text-glass]')][i];
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: Math.round(r.width), h: Math.round(r.height) };
}, idx);
await page.screenshot({ path: shotPath, clip: { x: rect2.x, y: rect2.y, width: rect2.w, height: rect2.h } });
const png = PNG.sync.read(fs.readFileSync(shotPath));

const ink = [];
for (let y = 0; y < info.h; y += 1) {
  for (let x = 0; x < info.w; x += 1) {
    const p = (y * info.w + x) * 4;
    const lum = (png.data[p] + png.data[p + 1] + png.data[p + 2]) / 3;
    ink.push(lum < 110 ? 1 : 0);
  }
}

const centroid = (arr) => {
  let sx = 0; let sy = 0; let n = 0;
  for (let y = 0; y < info.h; y += 1) for (let x = 0; x < info.w; x += 1) {
    if (!arr[y * info.w + x]) continue;
    sx += x; sy += y; n += 1;
  }
  return n ? { x: Math.round(sx / n), y: Math.round(sy / n), n } : null;
};

let best = { shift: 0, score: -1 };
const scores = [];
for (let dx = -40; dx <= 40; dx += 1) {
  for (let dy = -40; dy <= 40; dy += 1) {
    let hit = 0; let n = 0;
    for (let y = 40; y < info.h - 40; y += 3) {
      for (let x = 40; x < info.w - 40; x += 3) {
        const m = mask[y * info.w + x];
        if (!m) continue;
        n += 1;
        if (ink[(y + dy) * info.w + (x + dx)]) hit += 1;
      }
    }
    const score = n ? hit / n : 0;
    scores.push({ dx, dy, score: Math.round(score * 1000) / 1000 });
    if (score > best.score) best = { shift: { dx, dy }, score };
  }
}
const bbox = (arr) => {
  let x0 = 1e9; let y0 = 1e9; let x1 = -1; let y1 = -1;
  for (let y = 0; y < info.h; y += 1) for (let x = 0; x < info.w; x += 1) {
    if (!arr[y * info.w + x]) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1, y1];
};
console.log(JSON.stringify({ maskBox: bbox(mask), inkBox: bbox(ink), maskCenter: centroid(mask), inkCenter: centroid(ink), text: info.text, size: [info.w, info.h], maskPixels: mask.reduce((a, b) => a + b, 0), inkPixels: ink.reduce((a, b) => a + b, 0), best, top: scores.sort((a, b) => b.score - a.score).slice(0, 4) }));
await browser.close();
