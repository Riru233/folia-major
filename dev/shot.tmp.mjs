import { chromium } from 'playwright';
const [w, h, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 2 });
page.on('pageerror', e => console.log('pageerror', String(e).slice(0, 200)));
await page.goto('http://localhost:5199/dev-probe.html?probe=slideButtonDockLook', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const box = await page.evaluate(() => {
  const g = document.querySelector('[data-testid="grid-list-search-button"] button').getBoundingClientRect();
  return { x: Math.max(0, Math.round(g.x) - 120), y: Math.round(g.y) - 30, width: 220 + 120, height: 150 };
});
await page.screenshot({ path: out, clip: box });
await page.hover('[data-testid="grid-list-search-button"] button');
await page.waitForTimeout(500);
await page.screenshot({ path: out.replace('.png', '-hover.png'), clip: box });
await browser.close();
