// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/visualizer/nomandTransparentEffect.test.ts
// 独立的「透明」背景已并入漫游：旧的背景选择迁到「漫游 + 透明效果」，背景列表里不再有它。

describe('nomand transparent effect', () => {
    afterEach(() => {
        localStorage.clear();
        vi.resetModules();
    });

    it('migrates the removed transparent background to nomand with the transparent effect', async () => {
        localStorage.setItem('visualizer_background_mode', 'transparent');
        localStorage.setItem('nomand_background_tuning', JSON.stringify({ effect: 'dithering', size: 5 }));
        vi.resetModules();

        const { readStoredVisualizerBackgroundMode } = await import('@/stores/visualizerSettingsPersistence');

        // 迁移在模块加载时完成，所以读到的已经是新值。
        expect(readStoredVisualizerBackgroundMode()).toBe('nomand');
        expect(localStorage.getItem('visualizer_background_mode')).toBe('nomand');
        // 漫游原来的其余设置留着，只换效果。
        expect(JSON.parse(localStorage.getItem('nomand_background_tuning') ?? '{}'))
            .toMatchObject({ effect: 'transparent', size: 5 });
    });

    it('fills a missing nomand tuning when migrating', async () => {
        localStorage.setItem('visualizer_background_mode', 'transparent');
        vi.resetModules();

        await import('@/stores/visualizerSettingsPersistence');

        expect(JSON.parse(localStorage.getItem('nomand_background_tuning') ?? '{}'))
            .toEqual({ effect: 'transparent' });
    });

});
