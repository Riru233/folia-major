import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 620 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
const url = 'http://localhost:3000/dev-probe.html?probe=liuliClassic&mode=liuli&freeze=1&intensity=calm&dur=8';
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
const info = await page.evaluate(() => {
  const nodes = Array.from(document.querySelectorAll('[data-text-glass]'));
  return {
    textGlassCount: nodes.length,
    sample: nodes.slice(0, 3).map(n => ({
      text: (n.textContent || '').slice(0, 24),
      mask: (n.style.getPropertyValue('mask-image') || '').slice(0, 30),
      backdrop: (n.style.backdropFilter || '').slice(0, 80),
      fontSize: getComputedStyle(n).fontSize,
    })),
    defsFilters: document.querySelectorAll('#filter-defs filter').length,
  };
});
console.log(JSON.stringify(info, null, 2));
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await page.screenshot({ path: 'dev/probes/_liuli_refract.png', fullPage: false });
await browser.close();
