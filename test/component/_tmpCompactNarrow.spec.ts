import { expect, test } from './fixtures';

test('inspect desktop capsule expanded at 639', async ({ page, mount }) => {
    await page.setViewportSize({ width: 639, height: 800 });
    await mount('playerBottomBar');
    await page.evaluate(async () => {
        const { useBottomDockStore } = await import('/src/stores/useBottomDockStore.ts');
        useBottomDockStore.getState().setLayout('desktop');
        const { usePlayerChromeSettingsStore } = await import('/src/stores/usePlayerChromeSettingsStore.ts');
        const state = usePlayerChromeSettingsStore.getState();
        if (!state.playerBarPinned) state.handleTogglePlayerBarPinned(true);
    });
    await page.waitForTimeout(900);
    const data = await page.evaluate(() => {
        const grid = document.querySelector('.grid.w-full');
        const capsule = document.querySelector('.rounded-full.cursor-pointer, .rounded-full.cursor-grab');
        const rect = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        };
        return {
            capsule: rect(capsule),
            grid: rect(grid),
            children: grid ? Array.from(grid.children).map(el => ({
                cls: el.className.toString().slice(0, 80),
                ...rect(el)!,
            })) : [],
            bodyOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
    });
    console.log('TMP_639_DATA=' + JSON.stringify(data));
    await page.screenshot({ path: 'dev/tmp-639.png' });
    expect(data.capsule).not.toBeNull();
});
