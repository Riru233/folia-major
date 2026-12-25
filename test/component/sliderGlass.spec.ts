import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/sliderGlass.spec.ts
// 设置共用滑块的液态玻璃拖杆：液态玻璃生效时，按住放大（16 → 28px）并挂上玻璃滤镜，松手缩回；
// 毛玻璃、节能预设、节能 GPU、安全模式下一律没有这个效果，原生拇指照旧。

const slider = (page: Page) => page.locator('input[type="range"]');

const pressCenter = async (page: Page) => {
    const input = slider(page);
    const box = (await input.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    return box;
};

test('按下放大并变成玻璃，松手恢复', async ({ mount, page }) => {
    await mount('sliderGlass');

    const input = slider(page);
    await expect(input).toBeVisible();
    // 液态玻璃已生效（异步读设置 store 之后）才会走玻璃拖杆。
    await expect(input).toHaveAttribute('data-glass-mode', 'on');
    // 第一次按下之前没有拖杆像，也不挂任何滤镜。
    await expect(page.locator('[data-slider-thumb]')).toHaveCount(0);

    const box = await pressCenter(page);

    const thumb = page.locator('[data-slider-thumb]');
    await expect(thumb).toHaveCount(1);
    // 原生拇指让位（藏起来），拖杆像按中心撑开到 16 + 12 = 28px。
    await expect(input).toHaveAttribute('data-glass-pressed', '');
    await expect.poll(async () => Math.round((await thumb.boundingBox())?.width ?? 0), { timeout: 3000 }).toBe(28);
    await expect.poll(async () => Math.round((await thumb.boundingBox())?.height ?? 0), { timeout: 3000 }).toBe(28);
    // 中心仍压在原生拇指的落点上（滑轨正中，值 50%）。
    const center = await thumb.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    expect(Math.abs(center.x - (box.x + box.width / 2))).toBeLessThan(2);
    expect(Math.abs(center.y - (box.y + box.height / 2))).toBeLessThan(2);
    // 玻璃层挂上了滤镜（有液态玻璃时 backdrop-filter 不是 none）。
    const lens = thumb.locator('[data-glass]');
    await expect(lens).toHaveCount(1);
    await expect.poll(
        () => lens.evaluate(node => getComputedStyle(node).backdropFilter),
        { timeout: 3000 },
    ).not.toBe('none');

    await page.mouse.up();
    await expect(input).not.toHaveAttribute('data-glass-pressed');
    await expect.poll(async () => Math.round((await thumb.boundingBox())?.width ?? 0), { timeout: 3000 }).toBe(16);
});

const NO_GLASS_CASES = [
    { name: '毛玻璃（strength / bend 为 0）', seed: { liquidglass_strength: '0', liquidglass_blur: '12', liquidglass_bend: '0', liquidglass_thickness: '5' } },
    { name: '节能预设', seed: { liquidglass_strength: '0', liquidglass_blur: '0', liquidglass_bend: '0' } },
    { name: '节能 GPU 偏好', seed: { gpu_preference: 'low-power' } },
    { name: '安全模式', seed: { liquidglass_disabled: '1' } },
] as const;

for (const { name, seed } of NO_GLASS_CASES) {
    test(`${name}：按下不放大、不挂玻璃，原生拇指照旧`, async ({ mount, page }) => {
        // 排在 fixtures 的种子脚本之后，先清再种。
        await page.addInitScript((entries: Record<string, string>) => {
            for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
        }, seed);
        await mount('sliderGlass');

        const input = slider(page);
        await expect(input).toBeVisible();
        await expect(input).toHaveAttribute('data-glass-mode', 'off');

        await pressCenter(page);
        await page.waitForTimeout(300);
        await expect(page.locator('[data-slider-thumb]')).toHaveCount(0);
        await expect(input).not.toHaveAttribute('data-glass-pressed');
        await page.mouse.up();
    });
}