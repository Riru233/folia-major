import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
page.on('console', m => console.log('[' + m.type() + ']', m.text().slice(0, 400)));
page.on('pageerror', e => console.log('[pageerror]', String(e.stack || e).slice(0, 900)));
await page.goto('http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=classicLiuli', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
console.log('root html length', await page.evaluate(() => document.getElementById('root')?.innerHTML.length));
await browser.close();
