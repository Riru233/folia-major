import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/dockedVolume.spec.ts
// 只有「特紧凑」（紧凑档 + 窗口 ≤690px）才折叠音量条改用玻璃浮层；
// 桌面档与中宽度紧凑档（691–943px）原样保留内联音量杆。

const COMPACT_BUTTON = '[data-testid="docked-volume-button"]';
const POPOVER = '[data-testid="docked-volume-popover"]';
const INLINE_SLIDER = '[data-player-bar-style="docked"] input[type="range"][aria-label="Volume"]';

async function setCompact(page: Page, width: number): Promise<void> {
    await page.setViewportSize({ width, height: 800 });
    await page.getByTestId('set-compact').click();
    await expect(page.getByTestId('probe-layout')).toHaveText('compact');
}

async function tapAsTouch(page: Page, times: number): Promise<void> {
    for (let i = 0; i < times; i += 1) {
        await page.evaluate(selector => {
            const button = document.querySelector(selector) as HTMLElement;
            const rect = button.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            button.dispatchEvent(new PointerEvent('pointerdown', {
                pointerType: 'touch', bubbles: true, clientX: x, clientY: y,
            }));
            button.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
        }, COMPACT_BUTTON);
    }
}

test('桌面档完全保留：内联音量杆可用，hover 不弹窗，点图标静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    await expect(page.getByTestId('probe-layout')).toHaveText('desktop');
    const inlineSlider = page.locator(INLINE_SLIDER);
    await expect(inlineSlider).toBeVisible();
    await expect(page.locator(POPOVER)).toHaveCount(0);

    const iconButton = inlineSlider.locator('..').locator('button');
    const before = await iconButton.getAttribute('aria-pressed');
    await iconButton.hover();
    await expect(page.locator(POPOVER)).toHaveCount(0);
    await iconButton.click();
    await expect(iconButton).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
});

test('中宽度紧凑档（800px）仍有内联音量杆、分隔符可见，hover 不弹窗', async ({ mount, page }) => {
    await mount('dockedVolume');
    await setCompact(page, 800);
    const inlineSlider = page.locator(INLINE_SLIDER);
    await expect(inlineSlider).toBeVisible();
    await expect(page.locator(COMPACT_BUTTON)).toHaveCount(0);
    await expect(page.locator('[data-ponder-slots] > div[aria-hidden="true"]')).toBeVisible();
    await inlineSlider.locator('..').locator('button').hover();
    await expect(page.locator(POPOVER)).toHaveCount(0);
});

test('690px 边界：691 仍显示音量条，690 折叠', async ({ mount, page }) => {
    await mount('dockedVolume');
    await setCompact(page, 691);
    await expect(page.locator(INLINE_SLIDER)).toBeVisible();
    await page.setViewportSize({ width: 690, height: 800 });
    await expect(page.locator(INLINE_SLIDER)).toHaveCount(0);
    await expect(page.locator(COMPACT_BUTTON)).toBeVisible();
});

test('特紧凑档（600px）：没有内联音量杆，分隔符可见；hover 出玻璃浮层、单击静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    await setCompact(page, 600);
    await expect(page.locator(INLINE_SLIDER)).toHaveCount(0);
    await expect(page.locator('[data-ponder-slots] > div[aria-hidden="true"]')).toBeVisible();

    const button = page.locator(COMPACT_BUTTON);
    await button.hover();
    const popover = page.locator(POPOVER);
    await expect(popover).toBeVisible();
    await expect(popover).toHaveAttribute('data-glass', 'true');
    // 玻璃滤镜真的挂上了，不是只有 data-glass 标签。
    const filter = await popover.evaluate(el => getComputedStyle(el).backdropFilter);
    expect(filter).toContain('url(');
    await expect(popover.locator('input[type="range"]')).toBeVisible();
    // 浮层里原封不动只有那条音量杆：没有标题、图标、静音钮或读数。
    expect(await popover.locator('button').count()).toBe(0);
    expect(await popover.locator('svg').count()).toBe(0);
    expect((await popover.innerText()).trim()).toBe('');

    const before = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await expect(popover).toBeVisible();
});

test('特紧凑档触控：短点弹窗、双击切静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    await setCompact(page, 600);
    const button = page.locator(COMPACT_BUTTON);
    await page.mouse.move(0, 0);
    const before = await button.getAttribute('aria-pressed');

    await tapAsTouch(page, 1);
    await expect(page.locator(POPOVER)).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', before ?? 'false');

    await tapAsTouch(page, 2);
    await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await expect(page.locator(POPOVER)).toHaveCount(0);
});

test('玻璃浮层拖动音量时实时改变音量', async ({ mount, page }) => {
    await mount('dockedVolume');
    await setCompact(page, 600);
    await page.locator(COMPACT_BUTTON).hover();
    const slider = page.locator(POPOVER).locator('input[type="range"]');
    await expect(slider).toBeVisible();
    await slider.focus();
    const before = Number(await page.getByTestId('probe-volume').innerText());
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const after = Number(await page.getByTestId('probe-volume').innerText());
    expect(after).toBeLessThan(before);
});
