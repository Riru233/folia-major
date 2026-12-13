import { describe, expect, it } from 'vitest';
import {
    LIQUID_GLASS_DEFAULT_PRESET_ID,
    LIQUID_GLASS_PRESETS,
    liquidGlassPreset,
    resolveDefaultLiquidGlassPreset,
} from '../../../src/shinoinject/liquidGlassPresets';

// 出厂的强度/模糊/折射面距离/厚度只能是预设表里的一项：画得了位移图的设备用通透，画不了的用毛玻璃。
describe('液态玻璃的出厂预设', () => {
    it('画得了位移图的设备（Windows、Apple 上的 Chromium）出厂是通透液态玻璃', () => {
        expect(resolveDefaultLiquidGlassPreset(true)).toBe(liquidGlassPreset(LIQUID_GLASS_DEFAULT_PRESET_ID.distortion));
        expect(resolveDefaultLiquidGlassPreset(true).id).toBe('clear');
    });

    it('画不了位移图的设备（Safari、iOS 上的浏览器）出厂是有折射带也不生效的毛玻璃', () => {
        expect(resolveDefaultLiquidGlassPreset(false).id).toBe('frosted');
        expect(resolveDefaultLiquidGlassPreset(false).needsDistortion).toBe(false);
    });

    it('出厂预设的 needsDistortion 与设备的位移图能力一致：不会选到画不了的那一档', () => {
        for (const distortionSupported of [true, false]) {
            expect(resolveDefaultLiquidGlassPreset(distortionSupported).needsDistortion).toBe(distortionSupported);
        }
    });

    it('预设表里每一项的数值都是有限数，id 不重复', () => {
        expect(new Set(LIQUID_GLASS_PRESETS.map((preset) => preset.id)).size).toBe(LIQUID_GLASS_PRESETS.length);
        for (const preset of LIQUID_GLASS_PRESETS) {
            for (const value of [preset.strength, preset.blur, preset.bend, preset.thickness]) {
                expect(Number.isFinite(value)).toBe(true);
            }
        }
    });
});
