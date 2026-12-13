import { layoutWithLines, prepareWithSegments } from '@chenglou/pretext';
import type { Theme } from '../../../types';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import type { TiltLayout, TiltSegment } from '../tilt/VisualizerTilt';

// src/components/visualizer/liuli/liuliLayout.ts
// 琉璃的断行规则：能一行写完就一行，只有真的超出屏幕宽度才折行。
//
// 倾诉（tilt）是按字数概率把一句拆成 1~4 行，那是排版风格；琉璃要的是「一句一行」的
// 整块玻璃，所以这里不复用它的 splitProbability，只在宽度不够时按字形逐字折下去。
// 折出来的每一行仍是 TiltSegment（charOffset 指向 fullText 里的字符下标），
// 逐字时序与逐字浓度波浪都还按原来那套算。

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const REM_PX = 16;
/** 单行实在放不下时最多缩到多少，再小就只剩折行了。 */
const SCALE_FLOOR = 0.55;
/** 量宽留一点余量：字体的 hinting / 亚像素定位会让实测比排版引擎略宽。 */
const WIDTH_SAFETY = 0.98;
/** 与 VisualizerLiuli 里的 letterSpacing / padding 保持一致（em）。 */
const LETTER_SPACING_EM = 0.06;
const PADDING_EM = 0.06;

const viewportWidth = (): number => (
    typeof window === 'undefined' ? 1200 : Math.max(320, window.innerWidth)
);

/** 容器是 w-full + p-8（左右各 32px），再留一点安全边给行内的折射与描边。 */
const availableWidth = (): number => {
    const viewport = viewportWidth();
    return Math.max(280, Math.min(viewport - 96, viewport * 0.9));
};

/** 与 VisualizerLiuli 的 fontSize clamp 同一个算式（scaleMultiplier = 1 时）。 */
const resolveFontPx = (fontScale: number): number => {
    const base = fontScale * REM_PX;
    return Math.max(3.125 * base, Math.min(6.875 * viewportWidth() / 100 * fontScale, 5.625 * base));
};

const widthCache = new Map<string, number>();

const measure = (text: string, px: number, fontSpec: string): number => {
    if (!text) return 0;
    const key = `${fontSpec}\u0000${text}`;
    const cached = widthCache.get(key);
    if (cached !== undefined) return cached;
    let width: number;
    try {
        const prepared = prepareWithSegments(text, fontSpec);
        const layout = layoutWithLines(prepared, 99999, px * 1.4);
        width = layout.lines[0]?.width ?? text.length * px * 0.6;
    } catch {
        width = text.length * px * 0.6;
    }
    if (widthCache.size > 4096) widthCache.clear();
    widthCache.set(key, width);
    return width;
};

interface Unit {
    text: string;
    /** 在 fullText 里的字符下标。 */
    index: number;
    width: number;
}

export const buildLiuliLayout = (fullText: string, theme: Theme, fontScale: number): TiltLayout => {
    const trimmed = fullText.trim();
    if (!trimmed) {
        return {
            segments: [{ text: fullText, isTilt: false, isShortLastLine: false, charOffset: 0 }],
            scaleMultiplier: 1,
        };
    }

    const fontStack = resolveThemeFontStack(theme);
    const weight = Math.max(800, resolveThemeFontWeight(theme, 800));
    const px = resolveFontPx(fontScale);
    const fontSpec = `${weight} ${px}px ${fontStack}`;
    const limit = availableWidth() * WIDTH_SAFETY;
    const spacing = px * LETTER_SPACING_EM;

    const units: Unit[] = [];
    for (const segment of GRAPHEME_SEGMENTER.segment(fullText)) {
        units.push({
            text: segment.segment,
            index: segment.index,
            width: measure(segment.segment, px, fontSpec) + spacing,
        });
    }

    // 贪心折行：只在真的超出可用宽度时才断开，所以刚好放得下的一句永远是单独一行。
    const lines: Array<{ start: number; end: number }> = [];
    let lineStart = 0;
    let lineWidth = 0;
    for (let i = 0; i < units.length; i += 1) {
        const unit = units[i];
        const isSpace = /^\s+$/.test(unit.text);
        if (lineWidth > 0 && !isSpace && lineWidth + unit.width > limit) {
            lines.push({ start: lineStart, end: i });
            lineStart = i;
            lineWidth = 0;
        }
        // 行首空格不占宽，也不会出现在行首。
        if (!(isSpace && lineWidth === 0)) lineWidth += unit.width;
    }
    lines.push({ start: lineStart, end: units.length });

    const segments: TiltSegment[] = [];
    for (const { start, end } of lines) {
        let from = start;
        let to = end;
        while (from < to && /^\s+$/.test(units[from].text)) from += 1;
        while (to > from && /^\s+$/.test(units[to - 1].text)) to -= 1;
        if (to <= from) continue;
        segments.push({
            text: units.slice(from, to).map(unit => unit.text).join(''),
            isTilt: false,
            isShortLastLine: false,
            charOffset: units[from].index,
        });
    }
    if (segments.length === 0) {
        segments.push({ text: trimmed, isTilt: false, isShortLastLine: false, charOffset: 0 });
    }

    // 折完还有一行超宽（一个特别长的词，或字号本来就很大）：按最宽那行缩一点，
    // 缩放的是 fontSize（见 VisualizerLiuli），不是 transform —— 玻璃的字形掩码按盒子画，
    // transform 缩放会把字撑出掩码。
    const widest = segments.reduce((max, segment) => {
        const width = measure(segment.text, px, fontSpec) + spacing * segment.text.length + px * PADDING_EM * 2;
        return Math.max(max, width);
    }, 0);
    const available = availableWidth();
    const scaleMultiplier = widest > available
        ? Math.max(SCALE_FLOOR, available / widest)
        : 1;

    return { segments, scaleMultiplier };
};
