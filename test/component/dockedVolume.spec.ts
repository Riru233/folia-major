import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/dockedVolume.spec.ts
// 停靠栏音量按钮两套交互：鼠标/笔 hover 出液态玻璃弹窗、单击静音；触控非紧凑档点一下弹窗，
// 紧凑档没有音量条、双击才切静音。

const BUTTON = '[data-testid="docked-volume-button"]';
const POPOVER = '[data-testid="docked-volume-popover"]';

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
        }, BUTTON);
    }
}

test('hover 弹出液态玻璃音量弹窗，单击按钮切静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    const button = page.locator(BUTTON);
    await expect(button).toBeVisible();

    await button.hover();
    const popover = page.locator(POPOVER);
    await expect(popover).toBeVisible();
    await expect(popover).toHaveAttribute('data-glass', '');

    // 玻璃滤镜真的挂上了（不是只有 data-glass 标签）。
    const filter = await popover.evaluate(el => getComputedStyle(el).backdropFilter);
    expect(filter).toContain('url(');
    await expect(popover.locator('input[type="range"]')).toBeVisible();
    // 浮层里原封不动只有那条音量杆：没有标题、图标、静音钮或百分比读数。
    expect(await popover.locator('button').count()).toBe(0);
    expect(await popover.locator('svg').count()).toBe(0);
    expect((await popover.innerText()).trim()).toBe('');

    const before = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    // 单击静音后弹窗仍在（它归 hover 管）。
    await expect(popover).toBeVisible();
});

test('触控非紧凑档：点一下出弹窗，不切静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    await page.getByTestId('set-desktop').click();
    const button = page.locator(BUTTON);
    await page.mouse.move(0, 0);
    const before = await button.getAttribute('aria-pressed');

    await tapAsTouch(page, 1);
    await expect(page.locator(POPOVER)).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', before ?? 'false');
});

test('触控紧凑档：单击不切静音也不弹窗，双击才切静音', async ({ mount, page }) => {
    await mount('dockedVolume');
    await page.getByTestId('set-compact').click();
    const button = page.locator(BUTTON);
    await page.mouse.move(0, 0);
    const before = await button.getAttribute('aria-pressed');
    const toggled = before === 'true' ? 'false' : 'true';

    await tapAsTouch(page, 1);
    await expect(button).toHaveAttribute('aria-pressed', before ?? 'false');
    await expect(page.locator(POPOVER)).toHaveCount(0);

    // 两次点按落在 320ms 的双击窗口内。
    await tapAsTouch(page, 2);
    await expect(button).toHaveAttribute('aria-pressed', toggled);
    await expect(page.locator(POPOVER)).toHaveCount(0);
});
