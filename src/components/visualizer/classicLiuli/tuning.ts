import { DEFAULT_CLASSIC_TUNING, type ClassicTuning } from '../../../types';
import { defineVisualizerTuning, type StoredTuningFields } from '../tuningDefinition';

// src/components/visualizer/classicLiuli/tuning.ts
// 流光（琉璃）与流光是同一个导演，参数也共享同一份 classicTuning：
// 两者只在「正文怎么画」上不同（字换成液态玻璃，见 classicLiuli/GlassWord）。
// 所以这里不另开存储：读写仍归 classic 的 tuning.ts（键 classic_tuning），
// 本模式只登记 settingsKey，面板与 mod 操作的都是同一组字段。
declare module '../tuningDefinition' {
    interface VisualizerTuningSettings extends StoredTuningFields<'classicTuning', 'handleSetClassicTuning', 'handleResetClassicTuning', ClassicTuning> {}
}

export default defineVisualizerTuning<ClassicTuning>({
    mode: 'classicLiuli',
    defaults: DEFAULT_CLASSIC_TUNING,
    settingsKey: 'classicTuning',
    settingsSetterKey: 'handleSetClassicTuning',
    settingsResetterKey: 'handleResetClassicTuning',
    apply: (props, tuning) => ({ ...props, classicTuning: tuning }),
});
