import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/miniModePromptBorder.spec.ts
// 迷你播放器提示页（os27 边框材质）：
//   1. 提示页自己 useGlass()，按钮要真的挂上液态玻璃滤镜（backdrop-filter）；
//   2. data-glass 按钮的左右描边伪元素要贴在按钮自己身上，而不是退到 fixed 的整窗根上铺满 602×182。

const buttonMetrics = (page: Page) => page.locator('button[data-glass]').evaluateAll(
    (elements) => elements.map((button) => {
        const pseudo = getComputedStyle(button, '::before');
        const style = getComputedStyle(button);
        const box = button.getBoundingClientRect();
        return {
            pseudoContent: pseudo.content,
            pseudoPosition: pseudo.position,
            pseudoWidth: parseFloat(pseudo.width),
            pseudoHeight: parseFloat(pseudo.height),
            width: box.width,
            height: box.height,
            backdropFilter: style.backdropFilter,
        };
    }),
);

test('os27 下提示页按钮挂上液态玻璃滤镜，描边伪元素贴在按钮上', async ({ mount, page }) => {
    await page.setViewportSize({ width: 600, height: 180 });
    await mount('miniModePrompt');

    await expect(page.locator('button[data-glass]')).toHaveCount(2);
    const metrics = await buttonMetrics(page);

    for (const metric of metrics) {
        // 液态玻璃生效：按钮上有滤镜链，不是只有 CSS 的底色与阴影。
        expect(metric.backdropFilter).not.toBe('none');
        expect(metric.backdropFilter).not.toBe('');
        // os27 的描边伪元素确实在生效，这条用例测的是它的落点。
        expect(metric.pseudoContent).not.toBe('none');
        expect(metric.pseudoPosition).toBe('absolute');
        // inset: -1px → 伪元素盒比按钮各边大 1px。未定位时会撑满整窗（约 602×182）。
        expect(metric.pseudoWidth).toBeCloseTo(metric.width + 2, 0);
        expect(metric.pseudoHeight).toBeCloseTo(metric.height + 2, 0);
        expect(metric.pseudoWidth).toBeLessThan(600);
    }
});

test('软禁用（安全模式）没有滤镜时，描边伪元素仍贴在按钮上', async ({ mount, page }) => {
    // 排在 fixtures 的种子脚本之后：安全模式打开，玻璃滤镜被软禁用，按钮没有 backdrop-filter。
    await page.addInitScript(() => localStorage.setItem('liquidglass_disabled', '1'));
    await page.setViewportSize({ width: 600, height: 180 });
    await mount('miniModePrompt');

    await expect(page.locator('button[data-glass]')).toHaveCount(2);
    const metrics = await buttonMetrics(page);

    for (const metric of metrics) {
        // 安全模式：滤镜被全局样式压掉，这里断的是「没有滤镜时描边也不能跑出按钮」。
        expect(metric.backdropFilter).toBe('none');
        expect(metric.pseudoContent).not.toBe('none');
        expect(metric.pseudoWidth).toBeCloseTo(metric.width + 2, 0);
        expect(metric.pseudoHeight).toBeCloseTo(metric.height + 2, 0);
        expect(metric.pseudoWidth).toBeLessThan(600);
    }
});
