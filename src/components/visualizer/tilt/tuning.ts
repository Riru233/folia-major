import { DEFAULT_TILT_TUNING, type TiltTuning } from '../../../types';
import { defineVisualizerTuning, modNumber, modChoice, type StoredTuningFields } from '../tuningDefinition';

// src/components/visualizer/tilt/tuning.ts
// Tilt's tuning: its defaults, the settings store fields it lives in, where it is stored and how
// a stored value and a change are read, and the renderer prop it is put on.

declare module '../tuningDefinition' {
    interface VisualizerTuningSettings extends StoredTuningFields<'tiltTuning', 'handleSetTiltTuning', 'handleResetTiltTuning', TiltTuning> {}
}

/** 透明度是 0..1 的比例：越界与非数字都退回 `base`。 */
const clampOpacity = (value: number | undefined, base: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : base
);

/** 文字背景模糊度是 0..40 的像素值（与全局 blur 量程一致）：越界与非数字都退回 `base`。 */
const clampBlur = (value: number | undefined, base: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(40, Math.max(0, value)) : base
);

/** The tuning `values` ask for, with `base` where they say nothing: both probabilities between 0 and 1. */
const resolve = (values: Partial<TiltTuning>, base: TiltTuning): TiltTuning => ({
    splitProbability: Math.min(1, Math.max(0, values.splitProbability ?? base.splitProbability)),
    tiltStyleProbability: Math.min(1, Math.max(0, values.tiltStyleProbability ?? base.tiltStyleProbability)),
    colorScheme: values.colorScheme ?? base.colorScheme,
    // 琉璃的透明度与倾诉共用这一份 tuning：倾诉改参数时不能把它们抹掉。
    glassBaseOpacity: clampOpacity(values.glassBaseOpacity, base.glassBaseOpacity ?? 0.75),
    glassHitOpacity: clampOpacity(values.glassHitOpacity, base.glassHitOpacity ?? 0.25),
    glassBlur: clampBlur(values.glassBlur, base.glassBlur ?? 3),
});

export default defineVisualizerTuning<TiltTuning>({
    mode: 'tilt',
    defaults: DEFAULT_TILT_TUNING,
    // What mods may read and write (folium.visualizer.setTuning): the panel's own controls, without what the picture costs.
    modKeys: {
        splitProbability: modNumber(0, 1),
        tiltStyleProbability: modNumber(0, 1),
        colorScheme: modChoice(['default', 'swap', 'accentAll', 'primaryAll']),
    },
    settingsKey: 'tiltTuning',
    settingsSetterKey: 'handleSetTiltTuning',
    settingsResetterKey: 'handleResetTiltTuning',
    storage: {
        key: 'tilt_tuning',
        read: (stored: Partial<TiltTuning>) => resolve(stored, DEFAULT_TILT_TUNING),
        merge: (held, patch) => resolve(patch, held),
        resetNotice: 'notifications.tiltReset',
    },
    apply: (props, tuning) => ({ ...props, tiltTuning: tuning }),
});
