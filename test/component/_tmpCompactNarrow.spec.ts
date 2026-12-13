import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

async function mountHome(page: import('@playwright/test').Page, mount: (id: string) => Promise<unknown>) {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({
        contentType: 'text/javascript',
        body: buildServiceStubModule(),
    }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 90_000 }).toBe(true);
}

test('inspect desktop capsule expanded at 639', async ({ page, mount }) => {
    await page.setViewportSize({ width: 639, height: 800 });
    await mount('playerBottomBar');
    await page.evaluate(async () => {
        const dockPath = '/src/stores/useBottomDockStore.ts';
        const { useBottomDockStore } = await import(dockPath);
        useBottomDockStore.getState().setLayout('desktop');
        const chromePath = '/src/stores/usePlayerChromeSettingsStore.ts';
        const { usePlayerChromeSettingsStore } = await import(chromePath);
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

test('PC narrow card sits above desktop capsule and yields elastically', async ({ page, mount }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 700, height: 800 });
    await mount('pcCardAboveBar');
    await page.waitForTimeout(1200);
    const read = () => page.evaluate(() => {
        const capsule = document.querySelector('.rounded-full.cursor-pointer, .rounded-full.cursor-grab');
        const card = document.querySelector('[data-now-playing-card]');
        const rect = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
        };
        return { capsule: rect(capsule), card: rect(card), viewport: window.innerWidth };
    });
    const collapsed = await read();
    console.log('TMP_PC_CARD_COLLAPSED=' + JSON.stringify(collapsed));
    expect(collapsed.card).not.toBeNull();
    expect(collapsed.capsule).not.toBeNull();
    expect(collapsed.card!.h).toBeLessThan(56);
    expect(Math.abs((collapsed.card!.x + collapsed.card!.w / 2) - collapsed.viewport / 2)).toBeLessThan(3);
    expect(Math.abs((collapsed.capsule!.y - collapsed.card!.bottom) - 12)).toBeLessThan(3);

    await page.locator('[data-probe-action="toggle-pinned"]').click();
    await page.waitForTimeout(1200);
    const expanded = await read();
    console.log('TMP_PC_CARD_EXPANDED=' + JSON.stringify(expanded));
    expect(expanded.capsule!.h).toBeGreaterThan(collapsed.capsule!.h + 15);
    expect(expanded.card!.bottom).toBeLessThan(collapsed.card!.bottom - 15);
    expect(Math.abs((expanded.capsule!.y - expanded.card!.bottom) - 12)).toBeLessThan(3);
    await page.screenshot({ path: 'dev/tmp-pc-card-above.png' });
});

test('PC simulated narrow header collapses search into a button', async ({ page, mount }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 700, height: 800 });
    await mountHome(page, mount);
    await page.evaluate(async () => {
        const devicePath = '/src/stores/useDeviceSimulationStore.ts';
        const { useDeviceSimulationStore } = await import(devicePath);
        useDeviceSimulationStore.getState().toggleDevice('pc');
    });
    await expect(page.locator('[data-testid="home-search-toggle"]')).toHaveCount(1);
    // 收起态只有滑出页头右侧的覆盖层表单，不能是页头里那条常驻输入框。
    const forms = await page.locator('form[data-home-search-layer]').evaluateAll(els => els.map(el => el.className));
    expect(forms.every(cls => cls.includes('h-10'))).toBe(true);
    await page.screenshot({ path: 'dev/tmp-search-700.png' });
    await page.locator('[data-testid="home-search-toggle"]').click();
    await expect(page.locator('form[data-home-search-layer] input')).toBeFocused();

    await page.setViewportSize({ width: 900, height: 800 });
    await expect(page.locator('[data-testid="home-search-toggle"]')).toHaveCount(0);
    await expect(page.locator('form[data-home-search-layer] input').first()).toBeVisible();
});
