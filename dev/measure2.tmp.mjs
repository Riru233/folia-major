import { chromium } from 'playwright';
const browser = await chromium.launch();
for (const w of [1440, 800, 767, 690, 600]) {
  const page = await browser.newPage({ viewport: { width: w, height: 800 } });
  await page.goto('http://localhost:5199/dev-probe.html?probe=slideButtonDockLook', { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  console.log(w, JSON.stringify(await page.evaluate(() => {
    const lt = document.querySelector('.lattice-tools');
    const cs = getComputedStyle(lt);
    return {
      cls: lt.className,
      right: cs.right, translate: cs.translate, scale: cs.scale, position: cs.position,
      parentRight: getComputedStyle(lt.parentElement).right,
      parentCls: lt.parentElement.className,
      htmlLayout: document.documentElement.getAttribute('data-bottom-layout'),
      htmlCapsule: document.documentElement.getAttribute('data-capsule'),
    };
  })));
  await page.close();
}
await browser.close();
