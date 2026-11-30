import { DEFAULT_TILT_TUNING, type TiltTuning } from '../../../types';
import { defineVisualizerTuning, type StoredTuningFields } from '../tuningDefinition';

// src/components/visualizer/liuli/tuning.ts
// 琉璃的排版与倾诉是同一份实现，参数也共享同一个设置在 tiltTuning 上：
// 两个样式改的是同一组「分行概率 / 错落行 / 配色」，没必要让用户维护两份。
// 这里不另开 modKeys —— 对外可写的仍是倾诉那一套（模式 id 是 tilt），
// 免得同一组参数在两个模式名下被 mod 分别改出两种含义。
declare module '../tuningDefinition' {
    interface VisualizerTuningSettings extends StoredTuningFields<'tiltTuning', 'handleSetTiltTuning', 'handleResetTiltTuning', TiltTuning> {}
}

const resolve = (values: Partial<TiltTuning>, base: TiltTuning): TiltTuning => ({
    splitProbability: Math.min(1, Math.max(0, values.splitProbability ?? base.splitProbability)),
    tiltStyleProbability: Math.min(1, Math.max(0, values.tiltStyleProbability ?? base.tiltStyleProbability)),
    colorScheme: values.colorScheme ?? base.colorScheme,
});

export default defineVisualizerTuning<TiltTuning>({
    mode: 'liuli',
    defaults: DEFAULT_TILT_TUNING,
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
