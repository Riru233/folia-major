// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    LIQUID_GLASS_DISABLED_KEY,
    readLiquidGlassDisabled,
} from '../../../src/shinoinject/liquidglass';

// test/unit/shinoinject/liquidGlassDisabled.test.ts
// 排查性能用的总开关：默认关闭，只有存成 1 才关掉玻璃；启动时读一次，重启生效。
describe('liquid glass kill switch', () => {
    it('is off by default and reads the stored flag', () => {
        localStorage.removeItem(LIQUID_GLASS_DISABLED_KEY);
        expect(readLiquidGlassDisabled()).toBe(false);
        localStorage.setItem(LIQUID_GLASS_DISABLED_KEY, '1');
        expect(readLiquidGlassDisabled()).toBe(true);
        localStorage.setItem(LIQUID_GLASS_DISABLED_KEY, '0');
        expect(readLiquidGlassDisabled()).toBe(false);
        localStorage.removeItem(LIQUID_GLASS_DISABLED_KEY);
    });
});
