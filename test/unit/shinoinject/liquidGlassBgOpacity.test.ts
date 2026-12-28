// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    LIQUID_GLASS_DEFAULTS,
    LIQUID_GLASS_PARAM_BOUNDS,
    LIQUID_GLASS_STORAGE_KEYS,
    clampLiquidGlassParam,
    readStoredLiquidGlassParams,
} from '../../../src/shinoinject/liquidglass';

// test/unit/shinoinject/liquidGlassBgOpacity.test.ts
// 背景颜色浓度：只存透明度（RGB 由日夜模式决定），量程 0.2~0.8，越界与非数值钳回默认。
// 是否采用全局背景由元素上的 data-glass-bg-global 决定（缺省采用，显式 false 才不覆盖），不在这组数值参数里。
describe('liquid glass background tint opacity', () => {
    it('defaults to 0.5 and stores under its own key', () => {
        expect(LIQUID_GLASS_DEFAULTS.bgOpacity).toBe(0.5);
        expect(LIQUID_GLASS_PARAM_BOUNDS.bgOpacity).toEqual({ min: 0.2, max: 0.8 });
        expect(LIQUID_GLASS_STORAGE_KEYS.bgOpacity).toBe('liquidglass_bg_opacity');
    });

    it('clamps to the range, or falls back to the default for a non-number', () => {
        expect(clampLiquidGlassParam('bgOpacity', 0)).toBe(0.2);
        expect(clampLiquidGlassParam('bgOpacity', 1)).toBe(0.8);
        expect(clampLiquidGlassParam('bgOpacity', Number.NaN)).toBe(0.5);
    });

    it('reads a stored value through the same clamp', () => {
        localStorage.setItem(LIQUID_GLASS_STORAGE_KEYS.bgOpacity, '0.35');
        expect(readStoredLiquidGlassParams().bgOpacity).toBe(0.35);
        localStorage.removeItem(LIQUID_GLASS_STORAGE_KEYS.bgOpacity);
    });
});
