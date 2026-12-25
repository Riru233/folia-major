import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { SEGMENT_DRAG_GROW_PX } from '../../src/components/modal/settings/kit/segmentedThumb';

// test/component/lyricStaffSection.spec.ts
// 覆盖歌词过滤面板里「开头制作人员信息」区块的接线：策略按钮和滑块是不是真的驱动了
// 同一份判定，预览标记是不是跟着走。判定算法本身有单测，这里只证明受控输入接对了地方，
// 走 dev 组件探针，见 dev/probes/lyricStaffSection.probe.tsx。

const sample = (page: Page, id: 'long-intro' | 'short-intro') => page.locator(`[data-probe-sample="${id}"]`);

const clickPolicy = async (page: Page, label: string) => {
    await sample(page, 'long-intro').getByRole('button', { name: label }).click();
};

test.describe('lyric staff section', () => {
    test('reports a different verdict for a long and a short intro', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await expect(sample(page, 'long-intro')).toContainText('Shown, spread across the intro');
        await expect(sample(page, 'short-intro')).toContainText('Hidden');
    });

    test('hides the verdict readout when credits are always shown', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await clickPolicy(page, 'Always show');

        await expect(sample(page, 'long-intro')).not.toContainText('Result for this song');
        // keep 策略下不再删任何行，两段歌词的署名都留在预览里。
        await expect(sample(page, 'short-intro').locator('.line-through')).toHaveCount(0);
    });

    test('drops the credit block everywhere when credits are always hidden', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await clickPolicy(page, 'Always hide');

        await expect(sample(page, 'long-intro')).toContainText('Hidden');
        await expect(sample(page, 'long-intro').locator('.line-through')).toHaveCount(4);
        // 4 条署名 + 中间和块尾的 4 条分隔行一起走。
        await expect(sample(page, 'short-intro').locator('.line-through')).toHaveCount(8);
    });

    test('raises the intro budget when the minimum dwell time grows', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        const slider = sample(page, 'long-intro').locator('input[type="range"]');
        await slider.fill('4');

        // 4 秒/行 × 5 条署名放不进短前奏，长前奏依然摊得开。
        await expect(sample(page, 'long-intro')).toContainText('Shown, spread across the intro');
        await expect(sample(page, 'short-intro')).toContainText('Hidden');
    });
});

test.describe('lyric filter modal', () => {
    test('re-enables saving once the invalid staff pattern is off screen', async ({ mount, page }) => {
        await mount('lyricFilterModal');

        const save = page.getByRole('button', { name: 'Save' });
        await expect(save).toBeEnabled();

        await page.getByPlaceholder('Leave empty to use the built-in dictionary').fill('[');
        await expect(save).toBeDisabled();

        // 切到「始终显示」后自定义规则输入框收起，保存不该再被一个看不见的错误卡住。
        await page.getByRole('button', { name: 'Always show' }).click();
        await expect(save).toBeEnabled();
    });

    // 「删掉这些行」改成一条条规则以后不再有「启用行过滤」的总开关与单条表达式（规则列表的增删由单测覆盖）；
    // 还留着的那一半：署名的自定义表达式在署名改成「始终显示」、输入框收起以后仍然存下来。
    test('keeps the custom staff expression when credits are always shown', async ({ mount, page }) => {
        await mount('lyricFilterModal');

        await page.getByPlaceholder('Leave empty to use the built-in dictionary').fill('^作词');
        await page.getByRole('button', { name: 'Always show' }).click();
        await page.getByRole('button', { name: 'Save' }).click();

        const saved = page.locator('[data-probe-saved-draft]');
        await expect(saved).toHaveAttribute('data-probe-saved-draft', /"staffPolicy":"keep"/);
        await expect(saved).toHaveAttribute('data-probe-saved-draft', /"staffPattern":"\^作词"/);
    });
});

test.describe('lyric staff segmented pickers', () => {
    // 选中态由设置的共用控件画在按钮里面的元素上（一个框或一块底），按钮自己没有底色。
    // 每个选项读的是它用到的文字颜色、看得见的底色和阴影各有哪几种，不数里面有几个元素：
    // 选中的那个只是多一个元素、却什么都没画出来时，三个选项读出来一样，这条就不过。
    const readGroupPaint = (page: Page, group: 'policy' | 'absorb') =>
        sample(page, 'long-intro')
            .locator(`[data-staff-${group}-group] button[aria-pressed]`)
            .evaluateAll(nodes => nodes.map((node) => {
                const inks = new Set<string>();
                const fills = new Set<string>();
                for (const element of [node, ...node.querySelectorAll('span')]) {
                    const style = getComputedStyle(element);
                    if (style.opacity === '0') continue;
                    inks.add(style.color);
                    if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') fills.add(style.backgroundColor);
                    if (style.boxShadow !== 'none') fills.add(style.boxShadow);
                }
                return `${[...inks].sort().join(' ')} | ${[...fills].sort().join(' ')}`;
            }));

    for (const group of ['policy', 'absorb'] as const) {
        test(`marks the selected ${group} option distinctly in both themes`, async ({ mount, page }) => {
            await mount('lyricStaffSection');

            for (const theme of ['dark', 'daylight']) {
                if (theme === 'daylight') {
                    await page.locator('[data-probe-toggle-daylight]').click();
                    await expect(page.locator('[data-probe-daylight="true"]')).toBeVisible();
                }

                const paints = await readGroupPaint(page, group);
                expect(paints, `${group} / ${theme}`).toHaveLength(3);
                expect(new Set(paints).size, `${group} / ${theme}`).toBe(2);
            }
        });
    }

    test('auto-widths the thumb to the option under the pointer while dragging', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        const group = sample(page, 'long-intro').locator('[data-staff-absorb-group]');
        const options = group.locator('button[aria-pressed]');
        await expect(options).toHaveCount(3);
        const thumb = group.locator('[role="group"] > div[aria-hidden="true"]');
        await expect(thumb).toBeVisible();

        const boxes = await options.evaluateAll(nodes => nodes.map((node) => {
            const rect = node.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        }));
        const narrow = boxes[0];
        const wide = boxes[2];
        // 选项本身要有明显不同的宽度，自动变宽才看得出来。
        expect(wide.width).toBeGreaterThan(narrow.width + 20);

        const thumbWidth = async () => (await thumb.boundingBox())!.width;
        const widthCloseTo = (expected: number) => expect.poll(
            async () => Math.abs((await thumbWidth()) - expected),
            { timeout: 4000 },
        ).toBeLessThan(1.5);
        const centerOf = (box: { x: number; y: number; width: number; height: number }) => ({
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
        });

        // 静止时摇杆就是选中项（默认 Off）的宽度。
        await widthCloseTo(narrow.width);

        // 按住窄项、拖到最宽的项：摇杆像 grid 导航栏那样自动变成指针所在项的宽度（按住放大再加 14px）。
        const start = centerOf(narrow);
        const end = centerOf(wide);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(end.x, end.y, { steps: 12 });
        await widthCloseTo(wide.width + SEGMENT_DRAG_GROW_PX);
        // 放大后的摇杆圆角仍是满胶囊：半径至少到当前高度的一半（以前固定 14px，涨到 42px 不再是全圆角）。
        const shape = await thumb.evaluate((node) => {
            const style = getComputedStyle(node);
            return { height: parseFloat(style.height), radius: parseFloat(style.borderTopLeftRadius) };
        });
        expect(shape.radius).toBeGreaterThanOrEqual(shape.height / 2 - 0.5);

        // 再拖回窄项：宽度跟着缩回去。
        await page.mouse.move(start.x, start.y, { steps: 12 });
        await widthCloseTo(narrow.width + SEGMENT_DRAG_GROW_PX);

        // 松手回到原选项：宽度收回选中项的宽，没有按住放大。
        await page.mouse.up();
        await widthCloseTo(narrow.width);
    });
});

test.describe('playback lyrics settings', () => {
    test('lists the lyric filtering entry next to the global timing offset', async ({ mount, page }) => {
        await mount('playbackLyricsSettings');

        // A row that opens a dialog is a button named by the row's label; it has no text of its own.
        const lyricsCard = page.locator('section', { hasText: 'Global Timing Offset' }).last();
        const entries = lyricsCard.getByRole('button', { name: /Global Timing Offset|Lyric Filtering/ });

        await expect(entries).toHaveCount(2);
        await expect(entries.nth(1)).toHaveAccessibleName('Lyric Filtering');
    });
});
