import React, { useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, type MotionValue, type Variants, useMotionValueEvent } from 'framer-motion';
import { getTextGlass, makeTextGlass } from '../../../shinoinject/liquidglasstext';
import type { Theme, Word as WordType } from '../../../types';
import { resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getGlowWordActiveEndTime, getGlowWordDisplayDuration, type GlowWordRenderProfile } from '../glowWordTiming';
import { GLOW_WORD_LINE_HEIGHT } from '../glowWordOverlap';

// src/components/visualizer/classicLiuli/GlassWord.tsx
// 流光（琉璃）的单词语义与 GlowWord 一致（waiting / active / passed 三态），
// 但正文那一层换成液态玻璃：
//
//   - 只有一层字（没有发光副本、没有合唱涟漪、没有 drop-shadow）——那些都是模糊；
//   - 字的进场 / 退场只动 transform 与正文层的 filter（opacity()，消散时再加 blur()），
//     容器上不写 opacity，否则祖先会变成 backdrop root，玻璃就采不到背景；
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
    /** 下一句开口前：这个词跟着整行一起缩小、淡出（消散）。 */
    dissolving?: boolean;
    /** 消散时长（秒）；短句会被压短，时长与行容器的缩放共用同一条时间轴。 */
    dissolveDuration?: number;
}

const GLASS_BEND = '0.08em';
const GLASS_STRENGTH = '1.1';
const GLASS_SAT = '240';
// 与琉璃同一条深色描边：亮背景上把笔画轮廓压住，掩码会按同一线宽一起描。
const GLASS_STROKE = '2px rgba(35, 35, 35, 0.3)';
/** 消散收尾时的模糊半径：跟着容器一起缩小、变淡，最后化进雾里。 */
const DISSOLVE_BLUR_PX = 10;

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
    dissolving = false,
    dissolveDuration = 0.9,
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

    // 消散时玻璃的参数跟着一起褪：
    //   - backdrop-filter 里的 saturate 从 240% 收到 100%（玻璃里透出的颜色回到背景本色），
    //     blur 那一段直接撤掉——消散期间不要「背景发雾」，视觉上的模糊全部交给元素自身的
    //     filter（糊的是这块玻璃的合成结果，不是它背后采到的画面）；
    //   - url(#id) 的折射全程保留，玻璃不会中途变成一块平玻璃。
    // backdrop-filter 归 liquidglasstext 管，这里只喂进度（setBlurOff / setFx），
    // 自己不去写 style——写会把 url(#id) 那段折射覆盖掉。
    // 时长和曲线跟正文层的 blur+opacity 完全一致，几条通道同时起步、同时收尾。
    const bodyRef = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!dissolving) return;
        const el = bodyRef.current;
        if (!el) return;
        const glass = getTextGlass(el) ?? makeTextGlass(el);
        glass?.setBlurOff(true);
        const controls = animate(0, 1, {
            duration: dissolveDuration,
            delay: 0,
            ease: 'easeIn',
            onUpdate: (v: number) => glass?.setFx(v),
        });
        return () => {
            controls.stop();
            glass?.setFx(0);
            glass?.setBlurOff(false);
        };
    }, [dissolving, dissolveDuration]);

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
                ref={bodyRef}
                variants={bodyVariants}
                custom={custom}
                className="relative z-10 block"
                data-text-glass=""
                data-glass-bend={GLASS_BEND}
                data-glass-strength={GLASS_STRENGTH}
                data-glass-blur="0"
                data-glass-sat={GLASS_SAT}
                // 消散：整行在外面缩小的同时，这里开始变虚、变淡——两件事同时起步。
                // 曲线用 easeIn（前面几乎不变、越走越快）：下一句入场的那一刻这一句还看得见，
                // 剩下的 0.2s 重叠里才被迅速化掉，收在「下一句已经进来、上一句刚好消失」上。
                // filter 挂在玻璃元素自己身上，它自己的 backdrop-filter 照常采样，
                // 只是整块玻璃的合成结果再叠一层高斯、再按 alpha 递减。
                {...(dissolving
                    ? {
                        animate: { filter: `blur(${DISSOLVE_BLUR_PX}px) opacity(0)` },
                        transition: {
                            duration: dissolveDuration,
                            delay: 0,
                            ease: 'easeIn' as const,
                        },
                    }
                    : {})}
                style={{
                    WebkitTextStroke: GLASS_STROKE,
                }}
            >
                {word.text}
            </motion.span>
        </motion.div>
    );
};
