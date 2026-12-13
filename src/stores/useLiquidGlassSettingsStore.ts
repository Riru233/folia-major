import { create } from 'zustand';
import {
    LIQUID_GLASS_DEFAULTS,
    LIQUID_GLASS_EFFECT_KEYS,
    LIQUID_GLASS_STORAGE_KEYS,
    applyLiquidGlassParams,
    clampLiquidGlassParam,
    clampLiquidGlassUnit,
    readStoredLiquidGlassEffects,
    readStoredLiquidGlassParams,
    setLiquidGlassJellyEnabled,
    setLiquidGlassLightEnabled,
    type LiquidGlassEffects,
    type LiquidGlassLengthUnit,
    type LiquidGlassParams,
} from '../shinoinject/liquidglass';
import { setLiquidStickParams } from '../shinoinject/liquidStick';

// src/stores/useLiquidGlassSettingsStore.ts
// 流体玻璃的八个全局数值参数（折射强度 strength、模糊 blur、饱和度 sat、折射面距离 bend（带单位）、
// 玻璃厚度 thickness（折射面距离的倍数）、衰减指数 gamma、粘连开始 / 松开距离，见 src/shinoinject/liquidglass.ts）
// 与两个效果开关（光效 light、果冻 jelly）。默认值与读回都定义在 liquidglass.ts（它的 global 是运行时实际生效的那份），
// 这里只负责持久化、钳制后的 state 和 setter；setter 同步调 liquidglass 的入口让在场的玻璃 / 效果立刻重画或收摊。

const persistParam = (key: string, value: number) => {
    if (typeof window !== 'undefined') {
        localStorage.setItem(key, String(value));
    }
};

const persistText = (key: string, value: string) => {
    if (typeof window !== 'undefined') {
        localStorage.setItem(key, value);
    }
};

const persistFlag = (key: string, value: boolean) => {
    if (typeof window !== 'undefined') {
        localStorage.setItem(key, value ? '1' : '0');
    }
};

export type LiquidGlassSettingsState = LiquidGlassParams & LiquidGlassEffects & {
    handleSetLiquidGlassStrength: (value: number) => void;
    handleSetLiquidGlassBlur: (value: number) => void;
    handleSetLiquidGlassSat: (value: number) => void;
    handleSetLiquidGlassBend: (value: number) => void;
    /** 折射面距离的单位（px / %）：切换时按新单位重新钳制同一个数字。 */
    handleSetLiquidGlassBendUnit: (unit: LiquidGlassLengthUnit) => void;
    /** 玻璃厚度：折射面距离的倍数。 */
    handleSetLiquidGlassThickness: (value: number) => void;
    handleSetLiquidGlassGamma: (value: number) => void;
    handleSetLiquidStickAttach: (value: number) => void;
    handleSetLiquidStickDetach: (value: number) => void;
    handleSetLiquidGlassLight: (enabled: boolean) => void;
    handleSetLiquidGlassJelly: (enabled: boolean) => void;
    /** 整组写入：导入外观配置或套用预设时一次应用，落库与刷新各走一次（未给的字段保持现值）。 */
    handleSetLiquidGlassParams: (patch: Partial<LiquidGlassParams & LiquidGlassEffects>) => void;
    resetLiquidGlassParams: () => void;
};

export const useLiquidGlassSettingsStore = create<LiquidGlassSettingsState>((set, get) => {
    // 一次写入：钳制 → 落 localStorage → 更新 state → 重刷已挂玻璃 / 应用效果开关。
    const commit = (patch: Partial<LiquidGlassParams & LiquidGlassEffects>) => {
        // 单位先定下来：bend 的量程跟单位走（px 到 300，% 到 100），同一批写入里换单位也要按新单位钳。
        const bendUnit = patch.bendUnit !== undefined
            ? clampLiquidGlassUnit(patch.bendUnit, get().bendUnit)
            : get().bendUnit;
        const next: LiquidGlassParams = {
            strength: patch.strength !== undefined
                ? clampLiquidGlassParam('strength', patch.strength)
                : get().strength,
            blur: patch.blur !== undefined
                ? clampLiquidGlassParam('blur', patch.blur)
                : get().blur,
            sat: patch.sat !== undefined
                ? clampLiquidGlassParam('sat', patch.sat)
                : get().sat,
            bend: patch.bend !== undefined
                ? clampLiquidGlassParam('bend', patch.bend, bendUnit)
                : clampLiquidGlassParam('bend', get().bend, bendUnit),
            bendUnit,
            thickness: patch.thickness !== undefined
                ? clampLiquidGlassParam('thickness', patch.thickness)
                : get().thickness,
            gamma: patch.gamma !== undefined
                ? clampLiquidGlassParam('gamma', patch.gamma)
                : get().gamma,
            stickAttach: patch.stickAttach !== undefined
                ? clampLiquidGlassParam('stickAttach', patch.stickAttach)
                : get().stickAttach,
            stickDetach: patch.stickDetach !== undefined
                ? clampLiquidGlassParam('stickDetach', patch.stickDetach)
                : get().stickDetach,
        };
        // 迟滞至少 2px：拖开始距离时把松开距离顶上去，拖松开距离时把开始距离压下来。
        // 只动其中一项时以用户正在拖的那项为准，整组导入（两项都给了）以开始距离为准。
        if (next.stickDetach < next.stickAttach + 2) {
            if (patch.stickDetach !== undefined && patch.stickAttach === undefined) {
                next.stickAttach = clampLiquidGlassParam('stickAttach', next.stickDetach - 2);
            } else {
                next.stickDetach = clampLiquidGlassParam('stickDetach', next.stickAttach + 2);
            }
        }
        const light = patch.light !== undefined ? patch.light : get().light;
        const jelly = patch.jelly !== undefined ? patch.jelly : get().jelly;
        set({ ...next, light, jelly });
        persistParam(LIQUID_GLASS_STORAGE_KEYS.strength, next.strength);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.blur, next.blur);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.sat, next.sat);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.bend, next.bend);
        persistText(LIQUID_GLASS_STORAGE_KEYS.bendUnit, next.bendUnit);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.thickness, next.thickness);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.gamma, next.gamma);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.stickAttach, next.stickAttach);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.stickDetach, next.stickDetach);
        persistFlag(LIQUID_GLASS_EFFECT_KEYS.light, light);
        persistFlag(LIQUID_GLASS_EFFECT_KEYS.jelly, jelly);
        applyLiquidGlassParams(next);
        // 粘连有自己那套运行时参数：设置面板改完立刻生效，不必等下一次拖动。
        setLiquidStickParams({ attach: next.stickAttach, detach: next.stickDetach });
        setLiquidGlassLightEnabled(light);
        setLiquidGlassJellyEnabled(jelly);
    };

    return {
        ...readStoredLiquidGlassParams(),
        ...readStoredLiquidGlassEffects(),
        handleSetLiquidGlassStrength: (value) => commit({ strength: value }),
        handleSetLiquidGlassBlur: (value) => commit({ blur: value }),
        handleSetLiquidGlassSat: (value) => commit({ sat: value }),
        handleSetLiquidGlassBend: (value) => commit({ bend: value }),
        handleSetLiquidGlassBendUnit: (unit) => commit({ bendUnit: unit }),
        handleSetLiquidGlassThickness: (value) => commit({ thickness: value }),
        handleSetLiquidGlassGamma: (value) => commit({ gamma: value }),
        handleSetLiquidStickAttach: (value) => commit({ stickAttach: value }),
        handleSetLiquidStickDetach: (value) => commit({ stickDetach: value }),
        handleSetLiquidGlassLight: (enabled) => commit({ light: enabled }),
        handleSetLiquidGlassJelly: (enabled) => commit({ jelly: enabled }),
        handleSetLiquidGlassParams: (patch) => commit(patch),
        resetLiquidGlassParams: () => commit({ ...LIQUID_GLASS_DEFAULTS, light: true, jelly: true }),
    };
});
