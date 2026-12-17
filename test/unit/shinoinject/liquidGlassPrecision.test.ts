// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    LIQUID_GLASS_DEFAULTS,
    LIQUID_GLASS_DISTORTION_SUPPORTED,
    LIQUID_GLASS_PARAM_BOUNDS,
    LIQUID_GLASS_STORAGE_KEYS,
    clampLiquidGlassParam,
    readStoredLiquidGlassParams,
} from '../../../src/shinoinject/liquidglass';

// test/unit/shinoinject/liquidGlassPrecision.test.ts
// feImage 精度档位：1 = 1/4，4 = 1/1。默认不砍，越小越省、越糊；越界与非数值钳回默认。
// 画不了位移图的平台把它钉回默认（和 strength / gamma 一样），避免设置面板与实际渲染不一致。
describe('liquid glass feImage precision', () => {
    it('defaults to full resolution and stores under its own key', () => {
        expect(LIQUID_GLASS_DEFAULTS.precision).toBe(4);
        expect(LIQUID_GLASS_STORAGE_KEYS.precision).toBe('liquidglass_precision');
        expect(LIQUID_GLASS_PARAM_BOUNDS.precision).toEqual({ min: 1, max: 4 });
    });

    it('clamps to the four steps, or pins to default without distortion support', () => {
        const expected = LIQUID_GLASS_DISTORTION_SUPPORTED
            ? [1, 4, LIQUID_GLASS_DEFAULTS.precision]
            : [LIQUID_GLASS_DEFAULTS.precision, LIQUID_GLASS_DEFAULTS.precision, LIQUID_GLASS_DEFAULTS.precision];
        expect(clampLiquidGlassParam('precision', 0)).toBe(expected[0]);
        expect(clampLiquidGlassParam('precision', 9)).toBe(expected[1]);
        expect(clampLiquidGlassParam('precision', Number.NaN)).toBe(expected[2]);
    });

    it('reads a stored precision through the same clamp', () => {
        localStorage.setItem(LIQUID_GLASS_STORAGE_KEYS.precision, '2');
        expect(readStoredLiquidGlassParams().precision).toBe(
            LIQUID_GLASS_DISTORTION_SUPPORTED ? 2 : LIQUID_GLASS_DEFAULTS.precision,
        );
        localStorage.removeItem(LIQUID_GLASS_STORAGE_KEYS.precision);
    });
});
