import { DEFAULT_CLASSIC_TUNING, type ClassicTextMaterial, type ClassicTuning } from '../../../types';
import { defineVisualizerTuning, modNumber, MOD_SWITCH, type StoredTuningFields } from '../tuningDefinition';

// src/components/visualizer/classic/tuning.ts
// Classic's tuning: its defaults, the settings store fields it lives in, where it is stored and
// how a stored value and a change are read, and the renderer prop it is put on.

declare module '../tuningDefinition' {
    interface VisualizerTuningSettings extends StoredTuningFields<'classicTuning', 'handleSetClassicTuning', 'handleResetClassicTuning', ClassicTuning> {}
}

/** The float multiplier and the word spacing both run from 0 to 2. */
const zeroToTwo = (value: number, fallback: number) => (Number.isFinite(value) ? Math.min(2, Math.max(0, value)) : fallback);

/**
 * 流光（琉璃）的两项透明度是 0..1 的比例：0 = 颜色最浓，1 = 完全透明（只剩玻璃）。
 * 与琉璃共用这套含义（见 liuli/tuning.ts 的同名字段），所以夹取方式也一样。
 */
const zeroToOne = (value: number | undefined, fallback: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback
);

const DEFAULT_WORD_SPACING = DEFAULT_CLASSIC_TUNING.wordSpacing ?? 0.7;
const DEFAULT_TEXT_MATERIAL = DEFAULT_CLASSIC_TUNING.textMaterial ?? 'glow';
const DEFAULT_GLASS_BASE_OPACITY = DEFAULT_CLASSIC_TUNING.glassBaseOpacity ?? 0.75;
const DEFAULT_GLASS_HIT_OPACITY = DEFAULT_CLASSIC_TUNING.glassHitOpacity ?? 0.25;
const DEFAULT_GLASS_GLOW_STRENGTH = DEFAULT_CLASSIC_TUNING.glassGlowStrength ?? 0.6;

const TEXT_MATERIALS: readonly ClassicTextMaterial[] = ['glow', 'glass'];
/** 文字材质只有两档：存坏的、旧版本没有的都落回发光。 */
const readTextMaterial = (value: unknown, fallback: ClassicTextMaterial): ClassicTextMaterial => (
    TEXT_MATERIALS.includes(value as ClassicTextMaterial) ? value as ClassicTextMaterial : fallback
);

export default defineVisualizerTuning<ClassicTuning>({
    mode: 'classic',
    defaults: DEFAULT_CLASSIC_TUNING,
    // What mods may read and write (folium.visualizer.setTuning): the panel's own controls, without what the picture costs.
    modKeys: {
        enableWordRotation: MOD_SWITCH,
        useLegacyLayout: MOD_SWITCH,
        breathingFloatMultiplier: modNumber(0, 2),
        wordSpacing: modNumber(0, 2),
        avoidOverlap: MOD_SWITCH,
    },
    settingsKey: 'classicTuning',
    settingsSetterKey: 'handleSetClassicTuning',
    settingsResetterKey: 'handleResetClassicTuning',
    storage: {
        key: 'classic_tuning',
        read: (stored: Partial<ClassicTuning>) => ({
            enableWordRotation: stored.enableWordRotation ?? DEFAULT_CLASSIC_TUNING.enableWordRotation,
            breathingFloatMultiplier: zeroToTwo(
                stored.breathingFloatMultiplier ?? DEFAULT_CLASSIC_TUNING.breathingFloatMultiplier,
                DEFAULT_CLASSIC_TUNING.breathingFloatMultiplier,
            ),
            useLegacyLayout: stored.useLegacyLayout ?? DEFAULT_CLASSIC_TUNING.useLegacyLayout,
            wordSpacing: zeroToTwo(stored.wordSpacing ?? DEFAULT_WORD_SPACING, DEFAULT_WORD_SPACING),
            avoidOverlap: stored.avoidOverlap ?? DEFAULT_CLASSIC_TUNING.avoidOverlap,
            textMaterial: readTextMaterial(stored.textMaterial, DEFAULT_TEXT_MATERIAL),
            glassBaseOpacity: zeroToOne(stored.glassBaseOpacity, DEFAULT_GLASS_BASE_OPACITY),
            glassHitOpacity: zeroToOne(stored.glassHitOpacity, DEFAULT_GLASS_HIT_OPACITY),
            glassGlowStrength: zeroToOne(stored.glassGlowStrength, DEFAULT_GLASS_GLOW_STRENGTH),
            // 手写笔画：旧存档没有这一项就是关；只认布尔
            handwriting: stored.handwriting === true,
        }),
        merge: (held, patch) => ({
            enableWordRotation: patch.enableWordRotation ?? held.enableWordRotation,
            breathingFloatMultiplier: zeroToTwo(
                patch.breathingFloatMultiplier ?? held.breathingFloatMultiplier,
                held.breathingFloatMultiplier,
            ),
            useLegacyLayout: patch.useLegacyLayout ?? held.useLegacyLayout,
            wordSpacing: zeroToTwo(
                patch.wordSpacing ?? held.wordSpacing ?? DEFAULT_WORD_SPACING,
                held.wordSpacing ?? DEFAULT_WORD_SPACING,
            ),
            avoidOverlap: patch.avoidOverlap ?? held.avoidOverlap,
            textMaterial: readTextMaterial(
                patch.textMaterial ?? held.textMaterial,
                held.textMaterial ?? DEFAULT_TEXT_MATERIAL,
            ),
            glassBaseOpacity: zeroToOne(
                patch.glassBaseOpacity ?? held.glassBaseOpacity,
                held.glassBaseOpacity ?? DEFAULT_GLASS_BASE_OPACITY,
            ),
            glassHitOpacity: zeroToOne(
                patch.glassHitOpacity ?? held.glassHitOpacity,
                held.glassHitOpacity ?? DEFAULT_GLASS_HIT_OPACITY,
            ),
            glassGlowStrength: zeroToOne(
                patch.glassGlowStrength ?? held.glassGlowStrength,
                held.glassGlowStrength ?? DEFAULT_GLASS_GLOW_STRENGTH,
            ),
            handwriting: typeof patch.handwriting === 'boolean' ? patch.handwriting : held.handwriting === true,
        }),
        resetNotice: 'notifications.classicReset',
    },
    apply: (props, tuning) => ({ ...props, classicTuning: tuning }),
});
