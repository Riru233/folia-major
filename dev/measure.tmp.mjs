import { chromium } from 'playwright';
const browser = await chromium.launch();
for (const [w, h] of [[1440, 760], [900, 760], [767, 800], [690, 800], [600, 800]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto('http://localhost:5199/dev-probe.html?probe=slideButtonDockLook', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1100);
  console.log(w, JSON.stringify(await page.evaluate(() => {
    const gap = el => el ? Math.round(innerWidth - el.getBoundingClientRect().right) : null;
    const g = document.querySelector('[data-testid="grid-list-search-button"] button');
    const locate = document.querySelector('[data-grid-locate]');
    const wall = document.querySelector('.lattice-tools button[data-glass]');
    return { grid: gap(g), locate: gap(locate), wall: gap(wall), diff: (g && locate) ? Math.round(g.getBoundingClientRect().right - locate.getBoundingClientRect().right) : null };
  })));
  await page.close();
}
await browser.close();
