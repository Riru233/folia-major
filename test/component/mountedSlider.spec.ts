import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/mountedSlider.spec.ts
// 覆盖 Grid3DSlider 改成 10 张滑动窗口后的实际浏览器行为：滚动方式不变、挂载数受控、
// 边缘增量加载、新卡只显示一个加载圈、离开 3 秒后真卸载。

const ACTIVE = '[data-grid3d-index]:not([data-grid3d-retained="true"])';
const RETAINED = '[data-grid3d-index][data-grid3d-retained="true"]';

async function indicesOf(page: Page, selector: string): Promise<number[]> {
    return page.locator(selector).evaluateAll(els => els.map(el => Number(el.getAttribute('data-grid3d-index'))));
}

/** 读第一张卡的宽度算出 cardPitch（coverSize + 默认 48px 间距），避免写死断点的尺寸。 */
async function cardPitch(page: Page): Promise<number> {
    return page.locator(ACTIVE).first().evaluate(el => (el as HTMLElement).offsetWidth + 48);
}

test('初始只挂 10 张卡，索引从 0 开始', async ({ mount, page }) => {
    await mount('mountedSlider');
    const indices = await indicesOf(page, ACTIVE);
    expect(indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('滚动到窗口边缘才往后增量加载，活动卡始终是 10 张', async ({ mount, page }) => {
    await mount('mountedSlider');
    const pitch = await cardPitch(page);
    const slider = page.locator('[data-grid3d-slider]');

    // 视口左端还在 2 以内时窗口不动；推到 20 后窗口挪到 18..27。
    await slider.evaluate((el, p) => { el.scrollLeft = 2 * p; }, pitch);
    await page.waitForTimeout(120);
    expect((await indicesOf(page, ACTIVE))[0]).toBe(0);

    await slider.evaluate((el, p) => { el.scrollLeft = 20 * p; }, pitch);
    await page.waitForTimeout(200);
    const indices = await indicesOf(page, ACTIVE);
    expect(indices).toHaveLength(10);
    // 起点 = 视口左端 - 2 张预加载；视口左端还受 edgePadding 影响，所以是个范围。
    expect(indices[0]).toBeGreaterThanOrEqual(15);
    expect(indices[0]).toBeLessThanOrEqual(20);
    // 滚动位置没被窗口挪动带跑：仍是刚才设的地方。
    const scrollLeft = await slider.evaluate(el => el.scrollLeft);
    expect(scrollLeft).toBeGreaterThan(19 * pitch);

    // 滚回来的方向也加载前面的卡。
    await slider.evaluate((el, p) => { el.scrollLeft = 4 * p; }, pitch);
    await page.waitForTimeout(200);
    const rolledBack = (await indicesOf(page, ACTIVE))[0];
    expect(rolledBack).toBeLessThan(indices[0]);
    expect(rolledBack).toBeLessThanOrEqual(2);
});

test('批量加载只显示一个加载圈，180ms 后换成内容', async ({ mount, page }) => {
    await mount('mountedSlider');
    const pitch = await cardPitch(page);
    const slider = page.locator('[data-grid3d-slider]');

    // 转圈只有 180ms，在页面内用 rAF 高频采样，避免 Playwright poll 的间隔错过它。
    await slider.evaluate((el, p) => {
        const container = el as HTMLElement;
        const seen: number[] = [];
        const sample = () => {
            const noBox = Array.from(container.querySelectorAll('[data-grid3d-index]'))
                .filter(card => !card.querySelector('[data-grid3d-scaled-box]')).length;
            seen.push(noBox);
            requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        (window as unknown as { __sliderLoadingSeen: number[] }).__sliderLoadingSeen = seen;
        container.scrollLeft = 20 * p;
    }, pitch);
    // 一次跳进多张新卡，任一帧都只准有一个转圈，且确实出现过。
    await page.waitForFunction(() => (window as unknown as { __sliderLoadingSeen: number[] }).__sliderLoadingSeen.length > 12);
    const seen = await page.evaluate(() => (window as unknown as { __sliderLoadingSeen: number[] }).__sliderLoadingSeen);
    expect(Math.max(...seen)).toBe(1);
    expect(seen.some(count => count > 0)).toBe(true);
    // 加载完成后所有卡都有内容层。
    await expect.poll(async () => page.locator(ACTIVE).evaluateAll(
        els => els.filter(el => !el.querySelector('[data-grid3d-scaled-box]')).length,
    )).toBe(0);
});

test('滚出窗口的卡只隐藏 3 秒，到期后真正卸载', async ({ mount, page }) => {
    await mount('mountedSlider');
    const pitch = await cardPitch(page);
    const slider = page.locator('[data-grid3d-slider]');

    await slider.evaluate((el, p) => { el.scrollLeft = 20 * p; }, pitch);
    await page.waitForTimeout(250);
    await expect(page.locator(RETAINED).first()).toBeAttached();

    // 保留卡不渲染玻璃：只隐藏不画。
    const hidden = await page.locator(RETAINED).first().evaluate(el => getComputedStyle(el).contentVisibility);
    expect(hidden).toBe('hidden');

    await expect(page.locator(RETAINED)).toHaveCount(0, { timeout: 6_000 });
    expect(await indicesOf(page, ACTIVE)).toHaveLength(10);
});

test('首页网格卡片的“卡片最小尺寸”会改变外围卡片的尺寸', async ({ mount, page }) => {
    await mount('mountedSlider');
    const widths = () => page.locator(ACTIVE).evaluateAll(cards => cards.map((card) => {
        const box = card.querySelector<HTMLElement>('[data-grid3d-scaled-box]');
        return box ? Math.round(box.getBoundingClientRect().width) : 0;
    }));

    const before = await widths();
    await page.evaluate(async () => {
        const mod = await import('/src/stores/useGridViewSettingsStore.ts');
        mod.useGridViewSettingsStore.getState().handleSetGridViewMinCardScale(0.2);
    });

    await expect.poll(async () => JSON.stringify(await widths())).not.toBe(JSON.stringify(before));
});

test('打开全画幅封面后首页卡片以封面为背景、挂 data-glass 且无滤镜，底部渐变到系统背景色', async ({ mount, page }) => {
    await mount('mountedSlider');
    const box = page.locator(ACTIVE).first().locator('[data-grid3d-scaled-box]').first();
    const before = await box.evaluate(el => ({
        width: Math.round(el.getBoundingClientRect().width),
        height: Math.round(el.getBoundingClientRect().height),
    }));
    await page.evaluate(async () => {
        const mod = await import('/src/stores/useGridViewSettingsStore.ts');
        mod.useGridViewSettingsStore.getState().handleToggleGridViewFullBleedCover(true);
    });

    await expect(box).toHaveAttribute('data-glass');
    await expect(box).toHaveAttribute('data-glass-no-filter');
    const info = await box.evaluate(el => ({
        backdropFilter: getComputedStyle(el).backdropFilter,
        scrim: Array.from(el.querySelectorAll<HTMLElement>('div')).map(node => node.style.backgroundImage).find(value => value.includes('linear-gradient')) ?? '',
        width: el.getBoundingClientRect().width,
        height: el.getBoundingClientRect().height,
        titleBottomGap: (() => {
            const title = el.querySelector('h3');
            return title ? Math.round(el.getBoundingClientRect().bottom - title.getBoundingClientRect().bottom) : null;
        })(),
    }));
    expect(info.backdropFilter).toBe('none');
    // 探针里 isDaylight=false，底部渐变到 #000；浅色时为 #fff。
    expect(info.scrim).toContain('rgb(0, 0, 0) 100%');
    expect(Math.round(info.width)).toBe(before.width);
    expect(Math.round(info.height)).toBe(before.height);
    // 标题（连同下面的歌手名）贴在卡片最下方。
    expect(info.titleBottomGap).not.toBeNull();
    expect(info.titleBottomGap!).toBeLessThan(90);
});
