import React, { useMemo, useState } from 'react';
import { motion, type MotionValue, type Variants, useMotionValueEvent } from 'framer-motion';
import type { Theme, Word as WordType } from '../../../types';
import { resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getGlowWordActiveEndTime, getGlowWordDisplayDuration, type GlowWordRenderProfile } from '../glowWordTiming';
import { GLOW_WORD_LINE_HEIGHT } from '../glowWordOverlap';

// src/components/visualizer/classicLiuli/GlassWord.tsx
// 流光（琉璃）的单词语义与 GlowWord 一致（waiting / active / passed 三态），
// 但正文那一层换成液态玻璃：
//
//   - 只有一层字（没有发光副本、没有合唱涟漪、没有 drop-shadow）——那些都是模糊；
//   - 字的进场 / 退场只动 transform 与正文层的 filter: opacity()，容器上不写 opacity，
//     否则祖先会变成 backdrop root，玻璃就采不到背景；
//   - data-text-glass 挂在真正带字的那一层（不是外层盒子），掩码按它的布局盒画，
//     所以词的旋转 / 缩放 / 位移都会被 mask 和 backdrop-filter 一起带着走，不会错位。
//
// 玻璃参数：blur 明确写 0（这一档要求「不出现模糊效果」）；
// bend 用 em 跟着字号走，粗体笔画才有足够的面积表现折射。

export interface GlassWordProps<TConfig extends { id: string }> {
    word: WordType;
    config: TConfig;
    currentTime: MotionValue<number>;
    theme: Theme;
    layoutVariants: Variants;
    bodyVariants: Variants;
    baseColor: string;
    activeColor: string;
    renderProfile: GlowWordRenderProfile;
    isChorus?: boolean;
    fontSize: string;
    /** Mode-specific spacing merged into the word's own style (e.g. marginRight, alignSelf). */
    layoutStyle: React.CSSProperties;
}

const GLASS_BEND = '0.08em';
const GLASS_STRENGTH = '1.1';
const GLASS_SAT = '240';
// 与琉璃同一条深色描边：亮背景上把笔画轮廓压住，掩码会按同一线宽一起描。
const GLASS_STROKE = '2px rgba(35, 35, 35, 0.3)';

export const GlassWord = <TConfig extends { id: string }>({
    word,
    config,
    currentTime,
    theme,
    layoutVariants,
    bodyVariants,
    baseColor,
    activeColor,
    renderProfile,
    fontSize,
    layoutStyle,
}: GlassWordProps<TConfig>) => {
    const [status, setStatus] = useState<'waiting' | 'active' | 'passed'>('waiting');
    const duration = getGlowWordDisplayDuration(word, renderProfile);
    const activeEndTime = getGlowWordActiveEndTime(word, renderProfile);

    useMotionValueEvent(currentTime, 'change', (latest: number) => {
        let newStatus: 'waiting' | 'active' | 'passed' = 'waiting';
        if (latest >= word.startTime - renderProfile.wordLookahead && latest <= activeEndTime) {
            newStatus = 'active';
        } else if (latest > activeEndTime) {
            newStatus = 'passed';
        }
        if (newStatus !== status) setStatus(newStatus);
    });

    const custom = useMemo(() => ({
        config,
        activeColor,
        baseColor,
        duration,
        wordRevealMode: renderProfile.wordRevealMode,
    }), [config, activeColor, baseColor, duration, renderProfile.wordRevealMode]);

    return (
        <motion.div
            key={`${config.id}`}
            custom={custom}
            variants={layoutVariants}
            initial="waiting"
            animate={status}
            className="inline-block origin-center relative will-change-transform whitespace-nowrap"
            style={{
                fontSize,
                fontWeight: resolveThemeFontWeight(theme, 700),
                lineHeight: GLOW_WORD_LINE_HEIGHT,
                ...layoutStyle,
            }}
        >
            <motion.span
                variants={bodyVariants}
                custom={custom}
                className="relative z-10 block"
                data-text-glass=""
                data-glass-bend={GLASS_BEND}
                data-glass-strength={GLASS_STRENGTH}
                data-glass-blur="0"
                data-glass-sat={GLASS_SAT}
                style={{
                    WebkitTextStroke: GLASS_STROKE,
                }}
            >
                {word.text}
            </motion.span>
        </motion.div>
    );
};
