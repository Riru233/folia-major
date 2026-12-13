import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
await page.goto('http://127.0.0.1:5198/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.setItem('visualizer_mode', 'classicLiuli'));
await page.reload({ waitUntil: 'networkidle' });
// 关掉首启引导/弹层
await page.waitForTimeout(2500);
await page.evaluate(() => {
    document.querySelectorAll('div.fixed.inset-0.z-\\[200\\]').forEach(el => el.remove());
});

const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-text-glass]')];
    const first = els[0];
    if (!first) return { count: 0, mode: localStorage.getItem('visualizer_mode') };
    const cs = getComputedStyle(first);
    const r = first.getBoundingClientRect();
    return {
        count: els.length,
        mode: localStorage.getItem('visualizer_mode'),
        backdrop: cs.backdropFilter,
        mask: cs.maskImage?.slice(0, 40) || cs.webkitMaskImage?.slice(0, 40),
        edge: first.getAttribute('data-glass-edge-ready'),
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        samples: els.slice(0, 6).map(el => {
            const b = el.getBoundingClientRect();
            return { t: el.textContent, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), rot: getComputedStyle(el.parentElement).transform };
        }),
    };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: 'test/ui/_tmpLiuliClassic.png' });
await browser.close();
