import React from 'react';
import { RotateCw } from 'lucide-react';
import type { ClassicTuning } from '../../../types';
import { QuickControlToggle } from '../../shared/QuickControlChip';
import { defineVisualizer, type VisualizerQuickControlsProps } from '../definition';
import { ClassicSettingsPanel } from '../settingsPanels';

const Visualizer = React.lazy(() => import('../classic/Visualizer'));

// src/components/visualizer/classicLiuli/entry.tsx
// 流光（琉璃）：流光（classic）的排版与镜头，正文换成液态玻璃。
// 与流光的差别只有渲染层（见 classic/Visualizer 的 glass 分支）：
//   文字不再有发光副本 / blur 凝聚，出现与切换只用 transform 与 filter: opacity()；
//   玻璃的掩码按每个词自己的布局盒画，词的旋转 / 缩放 / 位移带着 mask 与折射一起走。
export default defineVisualizer({
    mode: 'classicLiuli',
    order: 31,
    labelKey: 'ui.visualizerClassicLiuli',
    labelFallback: '流光（琉璃）',
    previewSeed: 'classic',
    previewStartOffset: 0,
    // 流光（琉璃）：一块被词距与旋转错开的玻璃
    glyph: (
        <>
            <path d="M3 12h18" opacity="0.3" />
            <rect x="7.5" y="9.5" width="9" height="5" rx="1.8" />
            <path d="M9 12h6" opacity="0.55" />
        </>
    ),
    command: {
        title: 'Visualizer: Luminous (Liuli)',
        description: 'Switch to Luminous with liquid glass lyrics',
        keywords: ['visualizer classic', 'classic', 'liuli', 'glass', '流光', '琉璃'],
    },
    usesWordSegmentation: true,
    render: props => <Visualizer {...props} glass />,
    // 与流光共用面板（同一份 classicTuning），额外打开「默认 / 高亮透明度」这一组——
    // 那是玻璃字才有的两档浓度（见 classicLiuli/glassWordVariants）。
    renderSettingsPanel: props => <ClassicSettingsPanel {...props} glassOpacity />,
    renderQuickControls: ({ tuning, onTuningChange, t }: VisualizerQuickControlsProps<ClassicTuning>) => (
        <QuickControlToggle
            active={tuning.enableWordRotation}
            label={t('options.classicWordRotation')}
            onToggle={() => onTuningChange({ enableWordRotation: !tuning.enableWordRotation })}
        >
            <RotateCw size={14} />
        </QuickControlToggle>
    ),
});
