import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 3 });
await page.goto('http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=classicLiuli&start=2.5', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const box = await page.evaluate(() => {
  const els = [...document.querySelectorAll('[data-text-glass]')];
  const target = els[2];
  const r = target.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, t: target.textContent };
});
console.log(JSON.stringify(box));
await page.screenshot({ path: 'test/ui/_tmpZoom-word.png', clip: { x: box.x - 20, y: box.y - 20, width: box.width + 40, height: box.height + 40 } });
await browser.close();
