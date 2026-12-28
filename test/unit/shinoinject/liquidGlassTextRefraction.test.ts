// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    LIQUID_GLASS_DEFAULTS,
    LIQUID_GLASS_DISTORTION_SUPPORTED,
    LIQUID_GLASS_PARAM_BOUNDS,
    LIQUID_GLASS_STORAGE_KEYS,
    clampLiquidGlassParam,
    readStoredLiquidGlassParams,
    resolveTextRefraction,
    type LiquidGlassParams,
} from '../../../src/shinoinject/liquidglasstext';

// test/unit/shinoinject/liquidGlassTextRefraction.test.ts
// 文字玻璃的新折射逻辑 + 文字折射面距离参数：
//   - 位移是「取样距离 − 到边缘距离」，边缘取最深、带内边界归零、中间单调不翻转；
//   - textBendDivisor 是独立参数（文字折射面距离 = 字号 ÷ 它），默认/量程/持久化走自己的键。
// 画不了位移图的平台把新参数钉回默认，和 strength / gamma 一致。

const expectedDefault = LIQUID_GLASS_DEFAULTS.textBendDivisor;

describe('resolveTextRefraction (取样距离压扁)', () => {
    const bezel = 8;
    const depth = 24; // bezel × 3
    const gamma = 2;
    const intensity = 1;

    it('边缘取最深、带内边界位移归零', () => {
        expect(resolveTextRefraction(0, bezel, depth, gamma, intensity)).toBeCloseTo(depth);
        expect(resolveTextRefraction(bezel, bezel, depth, gamma, intensity)).toBeCloseTo(0);
    });

    it('折射带内单调递减，不会翻转成负位移', () => {
        let prev = Infinity;
        for (let t = 0; t <= bezel; t += bezel / 16) {
            const disp = resolveTextRefraction(t, bezel, depth, gamma, intensity);
            expect(disp).toBeGreaterThanOrEqual(0);
            expect(disp).toBeLessThanOrEqual(prev);
            prev = disp;
        }
    });

    it('强度线性缩放，零强度无位移', () => {
        expect(resolveTextRefraction(0, bezel, depth, gamma, 0)).toBe(0);
        const full = resolveTextRefraction(2, bezel, depth, gamma, 1);
        expect(resolveTextRefraction(2, bezel, depth, gamma, 0.5)).toBeCloseTo(full * 0.5);
    });

    it('厚度等于折射面距离时退化为线性收敛，没有额外压扁', () => {
        // s = bezel 恒定，disp = bezel − t。
        expect(resolveTextRefraction(2, bezel, bezel, gamma, 1)).toBeCloseTo(bezel - 2);
    });

    it('gamma 越大越集中在边缘', () => {
        const t = bezel / 2;
        expect(resolveTextRefraction(t, bezel, depth, 3, 1)).toBeLessThan(
            resolveTextRefraction(t, bezel, depth, 1, 1),
        );
    });
});

describe('textBendDivisor 参数', () => {
    it('默认 12.5（≈0.08em）、独立存储键、量程 4~40', () => {
        expect(expectedDefault).toBe(12.5);
        expect(LIQUID_GLASS_STORAGE_KEYS.textBendDivisor).toBe('liquidglass_text_bend_divisor');
        expect(LIQUID_GLASS_PARAM_BOUNDS.textBendDivisor).toEqual({ min: 4, max: 40 });
    });

    it('越界与非数值钳回默认；不支持位移图的平台钉死默认', () => {
        const expected: [number, number, number] = LIQUID_GLASS_DISTORTION_SUPPORTED
            ? [4, 40, expectedDefault]
            : [expectedDefault, expectedDefault, expectedDefault];
        expect(clampLiquidGlassParam('textBendDivisor', -1)).toBe(expected[0]);
        expect(clampLiquidGlassParam('textBendDivisor', 999)).toBe(expected[1]);
        expect(clampLiquidGlassParam('textBendDivisor', Number.NaN)).toBe(expected[2]);
    });

    it('从 localStorage 读回时走同一套钳制', () => {
        localStorage.setItem(LIQUID_GLASS_STORAGE_KEYS.textBendDivisor, '20');
        expect(readStoredLiquidGlassParams().textBendDivisor).toBe(
            LIQUID_GLASS_DISTORTION_SUPPORTED ? 20 : expectedDefault,
        );
        localStorage.removeItem(LIQUID_GLASS_STORAGE_KEYS.textBendDivisor);
    });

    it('作为 LiquidGlassParams 的一部分被整组携带', () => {
        const patch: Partial<LiquidGlassParams> = { textBendDivisor: 16 };
        expect(patch.textBendDivisor).toBe(16);
    });
});
