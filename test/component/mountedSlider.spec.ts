import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/mountedSlider.spec.ts
// 覆盖 Grid3DSlider 改成 10 张滑动窗口后的实际浏览器行为：滚动方式不变、挂载数受控、
// 边缘增量加载、新卡加载态、离开 10 秒后真卸载。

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

test('新进入窗口的卡先显示加载态，180ms 后换成内容', async ({ mount, page }) => {
    await mount('mountedSlider');
    const pitch = await cardPitch(page);
    const slider = page.locator('[data-grid3d-slider]');

    await slider.evaluate((el, p) => { el.scrollLeft = 20 * p; }, pitch);
    // 不等动画：转圈卡没有缩放内容层，用它判断加载态。
    await expect.poll(async () => page.locator(ACTIVE).evaluateAll(
        els => els.filter(el => !el.querySelector('[data-grid3d-scaled-box]')).length,
    )).toBeGreaterThan(0);

    await expect.poll(async () => page.locator(ACTIVE).evaluateAll(
        els => els.filter(el => !el.querySelector('[data-grid3d-scaled-box]')).length,
    ), { timeout: 2000 }).toBe(0);
});

test('滚出窗口的卡只隐藏 10 秒，到期后真正卸载', async ({ mount, page }) => {
    await mount('mountedSlider');
    const pitch = await cardPitch(page);
    const slider = page.locator('[data-grid3d-slider]');

    await slider.evaluate((el, p) => { el.scrollLeft = 20 * p; }, pitch);
    await page.waitForTimeout(250);
    await expect(page.locator(RETAINED).first()).toBeAttached();

    // 保留卡不渲染玻璃：只隐藏不画。
    const hidden = await page.locator(RETAINED).first().evaluate(el => getComputedStyle(el).contentVisibility);
    expect(hidden).toBe('hidden');

    await expect(page.locator(RETAINED)).toHaveCount(0, { timeout: 13_000 });
    expect(await indicesOf(page, ACTIVE)).toHaveLength(10);
});
