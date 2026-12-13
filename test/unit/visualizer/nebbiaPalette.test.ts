import { describe, expect, it } from 'vitest';
import { nebbiaDayMode, resolveNebbiaPalette } from '@/components/visualizer/nebbia/nebbiaPalette';
import type { Theme } from '@/types';

// test/unit/visualizer/nebbiaPalette.test.ts
// 白天的窗外配色：细雨都市是阴天的灰天空，不能跟着主题色相走（否则天空会发紫、发绿，颜色很怪）。

const theme = (over: Partial<Theme> = {}): Theme => ({
    accentColor: '#ff2fd6', backgroundColor: '#2a0f3d', secondaryColor: '#00ff99', primaryColor: '#ffcc00', ...over,
} as unknown as Theme);
/** 天色的灰：三个通道的差（0 是纯灰）。 */
const spread = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b);
const luma = ([r, g, b]: number[]) => (r + g + b) / 3;

describe('nebbia daytime palette', () => {
    it('picks the daytime look from the window scene and the theme', () => {
        expect(nebbiaDayMode('night', true)).toBe('rain');
        expect(nebbiaDayMode('night', false)).toBe('none');
        expect(nebbiaDayMode('snowNight', true)).toBe('snow');
        expect(nebbiaDayMode('snowNight', false)).toBe('none');
        expect(nebbiaDayMode('aquarium', true)).toBe('none');
        expect(nebbiaDayMode('backdrop', true)).toBe('none');
    });

    it('gives the drizzle city an overcast grey sky that does not take the theme hue', () => {
        for (const t of [theme(), theme({ accentColor: '#00ff00', backgroundColor: '#003322' }), theme({ backgroundColor: '#3a0a0a' })]) {
            const p = resolveNebbiaPalette(t, 'rain');
            for (const sky of [p.sky0, p.sky1]) {
                // 灰：通道几乎一样；阴沉：亮度在中间偏暗，不是一版亮白的天
                expect(spread(sky)).toBeLessThan(0.09);
                expect(luma(sky)).toBeGreaterThan(0.26);
                expect(luma(sky)).toBeLessThan(0.62);
            }
            // 上暗下亮
            expect(luma(p.sky0)).toBeLessThan(luma(p.sky1));
        }
        // 换主题只换灯光色，天色不变
        const a = resolveNebbiaPalette(theme(), 'rain'), b = resolveNebbiaPalette(theme({ accentColor: '#00ff00', backgroundColor: '#003322' }), 'rain');
        expect(b.sky0).toEqual(a.sky0);
        expect(b.sky1).toEqual(a.sky1);
    });

    it('keeps the night dark and the snowy day bright', () => {
        const night = resolveNebbiaPalette(theme(), 'none');
        const snow = resolveNebbiaPalette(theme(), 'snow');
        const rain = resolveNebbiaPalette(theme(), 'rain');
        expect(luma(night.sky0)).toBeLessThan(0.2);
        expect(luma(snow.sky1)).toBeGreaterThan(luma(rain.sky1));
    });
});
