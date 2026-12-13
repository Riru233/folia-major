import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/liquidStick.spec.ts
// 液态粘连只在「两颗玻璃挨得越来越近」时发生：
// 1. 挨着不动（并排的按钮、静态布局）不粘；按下但不移动也不粘。
// 2. 靠近到 attach 以内才长液桥：覆盖层的折射层有合并轮廓的 clip-path，描边层有像素。
// 3. 没拉开就松手仍然粘着；拉开超过 detach 才断开。
// 4. 断开后两颗的 outline 回到按下前的样子（内联逐字写回，CSS 里定的回到原属性）。
//
// 拖动按「目标间距」走，不按像素位移：按下时玻璃会缩放，位移和间距不是一回事，
// 写死位移的用例会在阈值边上飘。

const SOURCE = '[data-testid="stick-source"]';
const TARGET = '[data-testid="stick-target"]';
const OVERLAY = '[data-liquid-stick]';

interface OutlineSnapshot {
    source: Record<string, string>;
    target: Record<string, string>;
}

/** 按两颗的实时盒子算缝：正数是缝、负数是叠在一起。 */
const gapOf = (page: Page): Promise<number> => page.evaluate(() => {
    const source = document.querySelector<HTMLElement>('[data-testid="stick-source"]');
    const target = document.querySelector<HTMLElement>('[data-testid="stick-target"]');
    if (!source || !target) throw new Error('[liquidStick] missing glass');
    const a = source.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
    const dy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
    return Math.hypot(dx, dy);
});

/** 内联与计算后的 outline 一起记：前者验「style 写回」，后者验「CSS 里定的那条回来了」。 */
const outlineState = (page: Page): Promise<OutlineSnapshot> => page.evaluate(() => {
    const read = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`[liquidStick] missing ${selector}`);
        const computed = getComputedStyle(element);
        return {
            inline: element.style.getPropertyValue('outline'),
            inlineStyle: element.style.getPropertyValue('outline-style'),
            inlineWidth: element.style.getPropertyValue('outline-width'),
            inlineColor: element.style.getPropertyValue('outline-color'),
            computedStyle: computed.outlineStyle,
            computedWidth: computed.outlineWidth,
            computedColor: computed.outlineColor,
        };
    };
    return {
        source: read('[data-testid="stick-source"]'),
        target: read('[data-testid="stick-target"]'),
    };
});

/**
 * 按住源玻璃，一格格挪到缝约为 targetGap 的位置，不松手。
 * 每次只挪 4px（大于「正在靠近」的判定阈值），挪完再量——缩放漂移不会把用例带到阈值另一侧。
 */
const dragToGap = async (page: Page, targetGap: number) => {
    const box = await page.locator(SOURCE).boundingBox();
    if (!box) throw new Error('[liquidStick] source has no box');
    const x = box.x + box.width / 2;
    let y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 0; step < 80; step += 1) {
        const gap = await gapOf(page);
        if (Math.abs(gap - targetGap) <= 2) break;
        y += gap > targetGap ? -4 : 4;
        await page.mouse.move(x, y);
    }
    return { x, y };
};

test('并排挨着不动、按下不移动，都不会粘起来', async ({ mount, page }) => {
    await mount('liquidStick');
    // 邻近但是静止：等几轮静止采样，仍然不该出现覆盖层。
    await page.waitForTimeout(600);
    await expect(page.locator(OVERLAY)).toHaveCount(0);

    // 按下去不移动就松手（普通点击）：不是靠近，不能粘。
    await page.locator(SOURCE).click();
    await page.waitForTimeout(500);
    await expect(page.locator(OVERLAY)).toHaveCount(0);
});

test('缝还大于 attach 时不粘，压到 attach 以内才开始粘', async ({ mount, page }) => {
    await mount('liquidStick');
    const { x, y } = await dragToGap(page, 30);
    await page.waitForTimeout(300);
    expect(await gapOf(page)).toBeGreaterThan(20);
    await expect(page.locator(OVERLAY)).toHaveCount(0);

    // 同一轮按下里继续靠近，跨过阈值：这一下才该粘。
    let cursor = y;
    for (let step = 0; step < 20; step += 1) {
        if (await gapOf(page) < 12) break;
        cursor -= 4;
        await page.mouse.move(x, cursor);
    }
    await expect(page.locator(OVERLAY)).toHaveCount(1);
    await page.mouse.up();
});

test('粘起来时折射沿合并轮廓走、描边层真的画了线；没拉开就松手，还是粘着', async ({ mount, page }) => {
    await mount('liquidStick');

    await dragToGap(page, 10);
    const overlay = page.locator(OVERLAY);
    await expect(overlay).toHaveCount(1);

    // 折射层被裁成合并后的不规则轮廓：平滑路径（Q）说明液桥的腰也在里面，不是两条矩形。
    const clip = await page.locator('[data-liquid-stick-refract]').evaluate(el => getComputedStyle(el).clipPath);
    expect(clip.startsWith('path(')).toBe(true);
    expect(clip).toContain('Q');

    // 颈的底色层：两颗之间确实有缝，这一层要被画出来。
    const tintDisplay = await page.locator('[data-liquid-stick-tint]').evaluate(el => getComputedStyle(el).display);
    expect(tintDisplay).not.toBe('none');

    // 融合期间两颗自己的矩形描边退场，改由整团的轮廓描边接管。
    const during = await outlineState(page);
    expect(during.source.computedStyle).toBe('none');
    expect(during.target.computedStyle).toBe('none');

    const painted = await page.locator('[data-liquid-stick-edge]').evaluate(element => {
        const canvas = element as HTMLCanvasElement;
        const ctx = canvas.getContext('2d');
        if (!ctx) return 0;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let count = 0;
        for (let index = 3; index < data.length; index += 4) {
            if (data[index] > 0) count++;
        }
        return count;
    });
    expect(painted).toBeGreaterThan(200);

    // 松手只结束这一轮拖动：缝还小于 detach，两颗仍然是一整团，描边也就仍然只有一条。
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(page.locator(OVERLAY)).toHaveCount(1);
    const afterRelease = await outlineState(page);
    expect(afterRelease.source.computedStyle).toBe('none');
});

test('拉开超过 detach 立刻断开，outline 逐字写回（内联与 CSS 两种来源都要复原）', async ({ mount, page }) => {
    await mount('liquidStick');
    const before = await outlineState(page);
    const { x, y } = await dragToGap(page, 10);
    await expect(page.locator(OVERLAY)).toHaveCount(1);

    // 往下拖回去再继续拉开：缝超过 detach（26px）就该断。
    let cursor = y;
    for (let step = 0; step < 40; step += 1) {
        if (await gapOf(page) > 34) break;
        cursor += 4;
        await page.mouse.move(x, cursor);
    }
    await expect(page.locator(OVERLAY)).toHaveCount(0);

    // 内联 outline 逐字写回；CSS 类定的那条回到 dashed / 2px / 绿，内联里不留空属性。
    const after = await outlineState(page);
    expect(after).toEqual(before);
    expect(after.target.computedStyle).toBe('dashed');
    expect(after.target.inlineStyle).toBe('');

    // 松开指针：已经拉开，不会再粘回去。
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(page.locator(OVERLAY)).toHaveCount(0);
});
