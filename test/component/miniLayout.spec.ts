import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/miniLayout.spec.ts
// 迷你档：窗口高度 < 600 时底部播放器强制停靠，外观设置本身保持不变；
// 600–629 是迟滞带，沿用上一结果；回到 630 以上恢复用户选的样式。

const effective = (page: Page) => page.getByTestId('probe-effective');

test('矮窗口把浮动外观强制成停靠栏，回升后恢复', async ({ mount, page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await mount('miniBar');

    await expect(page.getByTestId('probe-stored')).toHaveText('floating');
    await expect(effective(page)).toHaveText('floating');
    await expect(page.getByTestId('probe-mini')).toHaveText('regular');

    // < 600 进迷你档：实际外观变停靠，但设置里仍是浮动。
    await page.setViewportSize({ width: 900, height: 599 });
    await expect(page.getByTestId('probe-mini')).toHaveText('mini');
    await expect(effective(page)).toHaveText('docked');
    await expect(page.getByTestId('probe-stored')).toHaveText('floating');
    await expect(page.locator('html')).toHaveAttribute('data-mini-layout', 'true');

    // 迟滞带 600–629 沿用上一档（仍是迷你）。
    await page.setViewportSize({ width: 900, height: 620 });
    await expect(page.getByTestId('probe-height')).toHaveText('620');
    await expect(page.getByTestId('probe-mini')).toHaveText('mini');

    // 630 起退出迷你档，恢复浮动的实际外观。
    await page.setViewportSize({ width: 900, height: 630 });
    await expect(page.getByTestId('probe-mini')).toHaveText('regular');
    await expect(effective(page)).toHaveText('floating');
    await expect(page.locator('html')).toHaveAttribute('data-mini-layout', 'false');
});

test('迷你档里选停靠同样是停靠；退出迷你档后按设置走', async ({ mount, page }) => {
    await page.setViewportSize({ width: 900, height: 520 });
    await mount('miniBar');

    await expect(page.getByTestId('probe-mini')).toHaveText('mini');
    await expect(effective(page)).toHaveText('docked');

    await page.getByTestId('set-docked').click();
    await expect(page.getByTestId('probe-stored')).toHaveText('docked');
    await expect(effective(page)).toHaveText('docked');

    await page.setViewportSize({ width: 900, height: 900 });
    await expect(page.getByTestId('probe-mini')).toHaveText('regular');
    await expect(effective(page)).toHaveText('docked');

    await page.getByTestId('set-floating').click();
    await expect(effective(page)).toHaveText('floating');
});
