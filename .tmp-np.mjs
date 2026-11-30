import { chromium } from 'playwright';
import fs from 'node:fs';
import { PNG } from 'pngjs';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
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
  const layer = document.querySelectorAll('[data-text-glass]');
  void layer;
  const canvases = document.querySelectorAll('canvas').length;
  return { canvases, html: document.body.innerHTML.slice(0, 300) };
});
console.log('canvases', info.canvases, 'errors', JSON.stringify(errors.slice(0,3)));
await p.screenshot({ path: '.tmp-np/plain.png' });
const A = PNG.sync.read(fs.readFileSync('.tmp-np/plain.png'));
// 左右两半差异（两栏应完全一致）
let sum = 0, n = 0;
const half = Math.floor(A.width / 2);
for (let y = 0; y < A.height; y += 1) {
  for (let x = 0; x < half; x += 1) {
    const i = (y * A.width + x) * 4;
    const j = (y * A.width + x + half) * 4;
    sum += Math.abs(A.data[i] - A.data[j]) + Math.abs(A.data[i+1] - A.data[j+1]) + Math.abs(A.data[i+2] - A.data[j+2]);
    n += 3;
  }
}
console.log('meanDiff(left,right)', (sum / n).toFixed(3));
await b.close();
