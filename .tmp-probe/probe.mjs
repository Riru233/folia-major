import { chromium } from 'playwright';

const mode = process.argv[2] ?? 'classicLiuli';
const waitMs = Number(process.argv[3] ?? '1200');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 300)); });
page.on('pageerror', err => errors.push(String(err).slice(0, 300)));
await page.goto(`http://127.0.0.1:5198/dev-probe.html?probe=liuliClassic&mode=${mode}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(waitMs);

const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-text-glass]')];
    const first = els[0];
    const base = { count: els.length, probe: document.querySelector('[data-probe-mode]')?.getAttribute('data-probe-mode') };
    if (!first) return base;
    const cs = getComputedStyle(first);
    return {
        ...base,
        backdrop: cs.backdropFilter,
        mask: (cs.maskImage || cs.webkitMaskImage || '').slice(0, 24),
        stroke: cs.webkitTextStrokeWidth,
        color: cs.color,
        words: els.slice(0, 8).map((el) => {
            const b = el.getBoundingClientRect();
            const p = el.parentElement;
            return {
                t: el.textContent,
                w: Math.round(b.width),
                h: Math.round(b.height),
                x: Math.round(b.x),
                y: Math.round(b.y),
                tf: p ? getComputedStyle(p).transform : '',
            };
        }),
    };
});
console.log(JSON.stringify(info, null, 1));
if (errors.length) console.log('ERRORS', errors.slice(0, 5));
await page.screenshot({ path: `test/ui/_tmpProbe-${mode}.png` });
await browser.close();
