import { create } from 'zustand';
import {
    LIQUID_GLASS_BORDER_STYLE_KEY,
    LIQUID_GLASS_DISABLED_KEY,
    LIQUID_GLASS_DEFAULTS,
    LIQUID_GLASS_EFFECT_KEYS,
    LIQUID_GLASS_STORAGE_KEYS,
    applyLiquidGlassParams,
    applyLiquidGlassBorderStyle,
    clampLiquidGlassParam,
    clampLiquidGlassUnit,
    readLiquidGlassBorderStyle,
    readLiquidGlassDisabled,
    readStoredLiquidGlassEffects,
    readStoredLiquidGlassParams,
    setLiquidGlassJellyEnabled,
    setLiquidGlassLightEnabled,
    type LiquidGlassEffects,
    type LiquidGlassLengthUnit,
    type LiquidGlassParams,
    type LiquidGlassBorderStyle,
} from '../shinoinject/liquidglass';

// src/stores/useLiquidGlassSettingsStore.ts
// 流体玻璃的九个全局数值参数（折射强度 strength、模糊 blur、饱和度 sat、折射面距离 bend（带单位）、
// 玻璃厚度 thickness（折射面距离的倍数）、衰减指数 gamma、文字折射面距离分母 textBendDivisor
// （文字折射面距离 = 字号 ÷ 它）、位移图精度 precision、背景颜色浓度 bgOpacity，
// 见 src/shinoinject/liquidglass.ts）
// 与两个效果开关（光效 light、果冻 jelly）和一个总开关（glassDisabled，排查性能用，重启生效）。
// 默认值与读回都定义在 liquidglass.ts（它的 global 是运行时实际生效的那份），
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

type LiquidGlassSettingsPatch = Partial<LiquidGlassParams & LiquidGlassEffects & {
    glassDisabled: boolean;
    borderStyle: LiquidGlassBorderStyle;
}>;

export type LiquidGlassSettingsState = LiquidGlassParams & LiquidGlassEffects & {
    glassDisabled: boolean;
    borderStyle: LiquidGlassBorderStyle;
} & {
    handleSetLiquidGlassStrength: (value: number) => void;
    handleSetLiquidGlassBlur: (value: number) => void;
    handleSetLiquidGlassSat: (value: number) => void;
    handleSetLiquidGlassBend: (value: number) => void;
    /** 折射面距离的单位（px / %）：切换时按新单位重新钳制同一个数字。 */
    handleSetLiquidGlassBendUnit: (unit: LiquidGlassLengthUnit) => void;
    /** 玻璃厚度：折射面距离的倍数。 */
    handleSetLiquidGlassThickness: (value: number) => void;
    handleSetLiquidGlassGamma: (value: number) => void;
    /** feImage 精度档位：1 = 1/4，4 = 1/1；宽或高不足 100px 的元素不受影响。 */
    handleSetLiquidGlassPrecision: (value: number) => void;
    /** 文字折射面距离的分母：文字玻璃的折射面距离 = 字号 ÷ 它（文字粗度的 1/N）。 */
    handleSetLiquidGlassTextBendDivisor: (value: number) => void;
    /** 背景颜色浓度：0.2~0.8，RGB 由日夜模式决定，这里只存透明度。 */
    handleSetLiquidGlassBgOpacity: (value: number) => void;
    /** 完全关闭玻璃效果（排查性能问题）：重启应用后生效。 */
    handleSetGlassDisabled: (disabled: boolean) => void;
    /** 玻璃边框材质：win7 / os26 / os27，即时生效。 */
    handleSetLiquidGlassBorderStyle: (style: LiquidGlassBorderStyle) => void;
    handleSetLiquidGlassLight: (enabled: boolean) => void;
    handleSetLiquidGlassJelly: (enabled: boolean) => void;
    /** 整组写入：导入外观配置或套用预设时一次应用，落库与刷新各走一次（未给的字段保持现值）。 */
    handleSetLiquidGlassParams: (patch: LiquidGlassSettingsPatch) => void;
    resetLiquidGlassParams: () => void;
};

export const useLiquidGlassSettingsStore = create<LiquidGlassSettingsState>((set, get) => {
    // 一次写入：钳制 → 落 localStorage → 更新 state → 重刷已挂玻璃 / 应用效果开关。
    const commit = (patch: LiquidGlassSettingsPatch) => {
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
            textBendDivisor: patch.textBendDivisor !== undefined
                ? clampLiquidGlassParam('textBendDivisor', patch.textBendDivisor)
                : get().textBendDivisor,
            precision: patch.precision !== undefined
                ? clampLiquidGlassParam('precision', patch.precision)
                : get().precision,
            bgOpacity: patch.bgOpacity !== undefined
                ? clampLiquidGlassParam('bgOpacity', patch.bgOpacity)
                : get().bgOpacity,
        };
        const light = patch.light !== undefined ? patch.light : get().light;
        const jelly = patch.jelly !== undefined ? patch.jelly : get().jelly;
        const glassDisabled = patch.glassDisabled !== undefined ? patch.glassDisabled : get().glassDisabled;
        const borderStyle = patch.borderStyle !== undefined ? patch.borderStyle : get().borderStyle;
        set({ ...next, light, jelly, glassDisabled, borderStyle });
        persistParam(LIQUID_GLASS_STORAGE_KEYS.strength, next.strength);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.blur, next.blur);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.sat, next.sat);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.bend, next.bend);
        persistText(LIQUID_GLASS_STORAGE_KEYS.bendUnit, next.bendUnit);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.thickness, next.thickness);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.gamma, next.gamma);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.textBendDivisor, next.textBendDivisor);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.precision, next.precision);
        persistParam(LIQUID_GLASS_STORAGE_KEYS.bgOpacity, next.bgOpacity);
        persistFlag(LIQUID_GLASS_EFFECT_KEYS.light, light);
        persistFlag(LIQUID_GLASS_EFFECT_KEYS.jelly, jelly);
        persistFlag(LIQUID_GLASS_DISABLED_KEY, glassDisabled);
        persistText(LIQUID_GLASS_BORDER_STYLE_KEY, borderStyle);
        applyLiquidGlassParams(next);
        applyLiquidGlassBorderStyle(borderStyle);
        setLiquidGlassLightEnabled(light);
        setLiquidGlassJellyEnabled(jelly);
    };

    return {
        ...readStoredLiquidGlassParams(),
        ...readStoredLiquidGlassEffects(),
        glassDisabled: readLiquidGlassDisabled(),
        borderStyle: readLiquidGlassBorderStyle(),
        handleSetLiquidGlassStrength: (value) => commit({ strength: value }),
        handleSetLiquidGlassBlur: (value) => commit({ blur: value }),
        handleSetLiquidGlassSat: (value) => commit({ sat: value }),
        handleSetLiquidGlassBend: (value) => commit({ bend: value }),
        handleSetLiquidGlassBendUnit: (unit) => commit({ bendUnit: unit }),
        handleSetLiquidGlassThickness: (value) => commit({ thickness: value }),
        handleSetLiquidGlassGamma: (value) => commit({ gamma: value }),
        handleSetLiquidGlassTextBendDivisor: (value) => commit({ textBendDivisor: value }),
        handleSetLiquidGlassPrecision: (value) => commit({ precision: value }),
        handleSetLiquidGlassBgOpacity: (value) => commit({ bgOpacity: value }),
        handleSetGlassDisabled: (disabled) => commit({ glassDisabled: disabled }),
        handleSetLiquidGlassBorderStyle: (style) => commit({ borderStyle: style }),
        handleSetLiquidGlassLight: (enabled) => commit({ light: enabled }),
        handleSetLiquidGlassJelly: (enabled) => commit({ jelly: enabled }),
        handleSetLiquidGlassParams: (patch) => commit(patch),
        resetLiquidGlassParams: () => commit({ ...LIQUID_GLASS_DEFAULTS, light: true, jelly: true, glassDisabled: false, borderStyle: 'os27' }),
    };
});
