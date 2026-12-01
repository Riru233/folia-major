import { chromium } from 'playwright';
const mode = process.argv[2] ?? 'liuli';
const start = process.argv[3] ?? '7';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 3 });
await page.goto(`http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=${mode}&start=${start}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
const box = await page.evaluate(() => {
  const els = [...document.querySelectorAll('[data-text-glass]')];
  const target = els[0];
  const r = target.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, t: target.textContent.slice(0, 40) };
});
console.log(JSON.stringify(box));
const clip = { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 10), width: Math.min(600, box.width + 20), height: box.height + 20 };
await page.screenshot({ path: `test/ui/_tmpZoom-${mode}-en.png`, clip });
await browser.close();
