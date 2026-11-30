import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.addInitScript(() => {
  const e = (window.electron = window.electron || {});
  if (typeof e.hasNativeTrafficLights !== 'function') e.hasNativeTrafficLights = async () => false;
});
await p.goto('http://localhost:5199/dev-probe.html?probe=nomandPlain', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(1800);
const info = await p.evaluate(() => {
  const half = document.getElementById('plain-half');
  return {
    canvasesInPlain: half.querySelectorAll('canvas').length,
    bgImage: half.querySelector('[style*="background-image"]') ? 'yes' : 'no',
    overlayDivs: [...half.querySelectorAll('div.absolute.inset-0')].length,
    ditherCanvases: document.getElementById('dither-half').querySelectorAll('canvas').length,
  };
});
console.log(JSON.stringify(info), 'errors', JSON.stringify(errors.slice(0, 3)));
await p.screenshot({ path: '.tmp-np/plain2.png' });
await b.close();
