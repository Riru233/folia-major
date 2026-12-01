import { chromium } from 'playwright';
const b = await chromium.launch({ channel: process.argv[2] || undefined, headless: true });
const p = await b.newPage({ viewport: { width: 900, height: 600 } });
console.log(await p.evaluate(() => ({
  has: typeof Element.prototype.getBoxQuads,
  chrome: navigator.userAgent,
})));
await b.close();
