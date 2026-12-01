import React from 'react';
import type { TiltColorScheme, TiltTuning } from '../../../types';
import { cycleValue, QuickControlChip } from '../../shared/QuickControlChip';
import { defineVisualizer, type VisualizerQuickControlsProps } from '../definition';
import { TiltSettingsPanel } from '../settingsPanels';

const VisualizerLiuli = React.lazy(() => import('./VisualizerLiuli'));

// src/components/visualizer/liuli/entry.tsx
// 琉璃：倾诉的排布 + 液态玻璃字。参数完全沿用倾诉那一套（分行概率 / 错落行 / 配色），
// 因为排版逻辑是同一份，只有「字怎么画」不同。
const COLOR_SCHEMES: TiltColorScheme[] = ['default', 'swap', 'accentAll', 'primaryAll'];
const COLOR_SCHEME_LABEL_KEYS: Record<TiltColorScheme, string> = {
    default: 'options.tiltColorSchemeDefault',
    swap: 'options.tiltColorSchemeSwap',
    accentAll: 'options.tiltColorSchemeAccentAll',
    primaryAll: 'options.tiltColorSchemePrimaryAll',
};

export default defineVisualizer({
    mode: 'liuli',
    order: 71,
    labelKey: 'ui.visualizerLiuli',
    labelFallback: 'Liuli',
    previewSeed: 'tilt',
    previewStartOffset: 0,
    // 琉璃：一块带高光的玻璃字块
    glyph: (
        <>
            <rect x="3" y="5" width="18" height="14" rx="4" />
            <path d="M6.5 11.5h11" opacity="0.55" />
        </>
    ),
    command: {
        title: 'Visualizer: Liuli',
        description: 'Switch to liuli visualizer',
        keywords: ['liuli', 'glass text', '琉璃'],
    },
    render: props => <VisualizerLiuli {...props} />,
    // 与倾诉共用面板，但琉璃没有斜体强调（斜行概率恒为 0）、多一组「琉璃透明度」。
    renderSettingsPanel: props => <TiltSettingsPanel {...props} glassOpacity hideTiltStyleProbability />,
    renderQuickControls: ({ tuning, onTuningChange, t }: VisualizerQuickControlsProps<TiltTuning>) => {
        const scheme = tuning.colorScheme ?? 'default';
        const schemeLabel = t(COLOR_SCHEME_LABEL_KEYS[scheme]);
        return (
            <QuickControlChip
                label={schemeLabel}
                title={`${t('options.tiltColorScheme')}: ${schemeLabel}`}
                onClick={() => onTuningChange({ colorScheme: cycleValue(COLOR_SCHEMES, scheme) })}
            />
        );
    },
});
