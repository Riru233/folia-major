// 临时脚本：换个橙色强调色 + 深色背景，看高亮光晕的颜色与玻璃是否还成立。
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
    const url = 'http://localhost:5179/dev-probe.html?probe=liuliClassic&mode=classicLiuli&split=word&intensity=calm&freeze=1&start=1.0&glow=0&accent=%23ff7a45&bg=%2309090b';
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'C:/Users/11251/AppData/Local/Temp/glow-orange-0.png' });
    await browser.close();
})();
