import type { VisualizerMode } from '../types';
import { BUILTIN_VISUALIZER_MODES, resolveVisualizerModeAlias } from '../types/visualizerModes';

// The built-in styles eligible for per-song random selection; no renderer or tuning state lives here.
export type RandomVisualizerMode = typeof BUILTIN_VISUALIZER_MODES[number];

export const normalizeRandomVisualizerModes = (value: unknown): RandomVisualizerMode[] => {
    // 旧的「流光（琉璃）」并进了流光：池子里只剩它的旧名字时仍要选中流光，而不是回退到全部样式。
    const items: unknown[] = Array.isArray(value) ? value as unknown[] : [];
    const selected = new Set(items.map(item => (typeof item === 'string' ? resolveVisualizerModeAlias(item) : item)));
    const modes = BUILTIN_VISUALIZER_MODES.filter(mode => selected.has(mode));
    return modes.length > 0 ? modes : [...BUILTIN_VISUALIZER_MODES];
};

/** Picks within the saved selection, excluding the current style whenever another choice exists. */
export const pickRandomVisualizerMode = (
    modes: readonly VisualizerMode[],
    current: VisualizerMode,
    random: () => number = Math.random,
): RandomVisualizerMode => {
    const selected = normalizeRandomVisualizerModes(modes);
    const alternatives = selected.filter(mode => mode !== current);
    const candidates = alternatives.length > 0 ? alternatives : selected;
    return candidates[Math.floor(random() * candidates.length)];
};
