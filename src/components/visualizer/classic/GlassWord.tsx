import React, { useEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useIsPresent, useMotionValue, type MotionValue, type Variants, useMotionValueEvent } from 'framer-motion';
import { getTextGlass, makeTextGlass } from '../../../shinoinject/liquidglasstext';
import type { Theme, Word as WordType } from '../../../types';
import { colorWithAlpha } from '../../../utils/colorMix';
import { resolveThemeFontWeight } from '../../../utils/fontStacks';
import { getGlowWordActiveEndTime, getGlowWordDisplayDuration, type GlowWordRenderProfile } from '../glowWordTiming';
import { GLOW_WORD_LINE_HEIGHT } from '../glowWordOverlap';
import { alphaFromOpacity, GLASS_WORD_BASE_ALPHA, GLASS_WORD_HIT_ALPHA } from './glassWordVariants';

// src/components/visualizer/classic/GlassWord.tsx
// 流光「琉璃」材质的单词（tuning.textMaterial === 'glass'）：语义与 GlowWord 一致（waiting / active / passed 三态），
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
    /** 消散延迟（秒）：dissolving 会提前打开，delay 把看得见的起步压回「下一句动画开始」那一刻。 */
    dissolveDelay?: number;
    /** 默认透明度（0..1，0 = 颜色最浓、1 = 完全透明只剩玻璃）。 */
    glassBaseOpacity?: number;
    /** 高亮透明度（0..1）：正在唱的那个词的颜色浓度。 */
    glassHitOpacity?: number;
    /** 高亮光晕强度（0..1）：正在唱的那个词身后那圈强调色的光，0 = 关掉。 */
    glassGlowStrength?: number;
}

const GLASS_BEND = '0.08em';
const GLASS_STRENGTH = '1.1';
const GLASS_SAT = '240';
// 与琉璃同一条深色描边：亮背景上把笔画轮廓压住，掩码会按同一线宽一起描。
const GLASS_STROKE = '2px rgba(35, 35, 35, 0.3)';
/** 消散收尾时的模糊半径：跟着容器一起缩小、变淡，最后化进雾里。 */
const DISSOLVE_BLUR_PX = 10;
/**
 * 高亮流光（光晕）的形状。
 *
 * 光晕画在另一层「只有影子的字」上（见下面的 glowShadow 与 JSX），两圈阴影叠成一圈柔光：
 * 内圈小而实、外圈大而散，接近流光原生的 text-shadow 双层光晕。
 *
 * 半径用 em，跟着字号走：字多大，光晕就多大，不用另配一个「按像素」的旋钮。
 */
const GLASS_GLOW_INNER_EM = 0.22;
const GLASS_GLOW_OUTER_EM = 0.52;
/** 内圈的 alpha：外圈也会叠在它上面，所以内圈要淡一点，两层合起来才是均匀的光。 */
const GLASS_GLOW_INNER_ALPHA = 0.75;
const GLASS_GLOW_OUTER_ALPHA = 0.4;
/** 没有拿到配置时的光晕强度（与设置里的默认值一致）。 */
const GLASS_GLOW_DEFAULT_STRENGTH = 0.6;
/**
 * 跳转（seek）被换下来的那一行用多快化掉。
 *
 * 自然换句有整整 GLASS_DISSOLVE_DURATION 可以先缩再散；跳转是「跳」过去的，旧句根本没有
 * 消散窗口，只剩行容器 exit 里那段缩小——于是画面会「缩一下，然后突然没了」。
 * 这种 exit 用一段很短的消散收尾，看起来是干净的一切，而不是被切断。
 */
const CUT_DISSOLVE_DURATION = 0.16;

/** colorWithAlpha 只认 hex 与 rgb()；别的写法（color-mix 之类）原样保留，不至于变成一片白。 */
const withAlpha = (color: string, alpha: number) => (
    /^\s*(#|rgba?\()/.test(color) ? colorWithAlpha(color, alpha) : color
);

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
    dissolveDelay = 0,
    glassBaseOpacity,
    glassHitOpacity,
    glassGlowStrength,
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

    // 正文颜色逐帧驱动，而不是写进 variants。
    //
    // framer 只在动画启动的那一刻求值 variant 函数：`custom` 变了不会重算。颜色写在 variant 里
    // 的后果是，设置面板里把「默认 / 高亮透明度」拖到底，**当前正在显示的这句颜色一点不动**，
    // 要等词换状态才看到新值——观感就是「调了没生效」。改成 MotionValue 后，status 变化和
    // 两档透明度变化都会让它重新起步，拖动滑块的同时颜色就在动。
    //
    // 时长沿用原来那套：入场淡入 0.4s；唱到的词用「词自己的显示时长」（词显示得久、颜色爬得久）；
    // 唱过的回到默认档，按 wordRevealMode 的节奏（0.12 / 0.24 / 0.8）收。
    const wordColor = useMotionValue(colorWithAlpha(baseColor, 0));
    const revealMode = renderProfile.wordRevealMode;
    useEffect(() => {
        const targetColor = status === 'active'
            ? colorWithAlpha(activeColor, alphaFromOpacity(glassHitOpacity, GLASS_WORD_HIT_ALPHA))
            : status === 'passed'
                ? colorWithAlpha(baseColor, alphaFromOpacity(glassBaseOpacity, GLASS_WORD_BASE_ALPHA))
                : colorWithAlpha(baseColor, 0);
        const seconds = status === 'active'
            ? (duration || 0.2)
            : status === 'passed'
                ? (revealMode === 'instant' ? 0.12 : revealMode === 'fast' ? 0.24 : 0.8)
                : 0.4;
        const controls = animate(wordColor, targetColor, {
            duration: seconds,
            ease: status === 'passed' ? 'easeInOut' : 'linear',
        });
        return () => controls.stop();
    }, [wordColor, status, activeColor, baseColor, glassBaseOpacity, glassHitOpacity, duration, revealMode]);

    // 这一行是不是正在被 AnimatePresence 摘掉。
    //
    // 自然换句的次序是「先打开 dissolving，再由 exit 托管」：行被摘掉时 dissolving 已经是 true，
    // 词上的消散动画在 exit 期间自己跑完。跳转不一样——行是被直接跳过去的，dissolving 没机会
    // 打开，exit 里只剩容器的缩小，词永远停在「清晰、满不透明」：观感就是缩一下然后凭空消失。
    // 这里把这种 exit 认出来（exit 已开始但没在消散），补一段短消散，让跳转也是「化掉」。
    const isPresent = useIsPresent();
    const cutDissolve = !isPresent && !dissolving;
    const dissolvingNow = dissolving || cutDissolve;
    const dissolveSeconds = dissolving ? dissolveDuration : CUT_DISSOLVE_DURATION;
    const dissolveWait = dissolving ? dissolveDelay : 0;
    const dissolveEase = dissolving ? 'easeIn' as const : 'easeOut' as const;

    // 高亮流光（光晕）。
    //
    // 为什么单起一层、而不是给正文加 text-shadow：正文那一层挂着玻璃的字形 mask，阴影会被同一张
    // mask 裁成笔画形状——光晕本来就在笔画外面，裁完等于没有。所以这里另铺一层「透明字 + 影子」：
    // 正文（z-10）盖在它上面，光从玻璃背后透出来；消散时它跟着一起收，不会留一圈孤零零的光。
    //
    // 阴影字符串是常量（半径跟着字号用 em），动画只推 opacity：Chromium 按「设备空间里的阴影
    // sigma」缓存字形，半径每帧变就等于不停地新建缓存（Linux 上会把 fd 耗光，见 visualizer/wordGlow.ts）。
    const glowStrength = Math.min(1, Math.max(0, glassGlowStrength ?? GLASS_GLOW_DEFAULT_STRENGTH));
    const glowShadow = useMemo(() => (
        `0 0 ${GLASS_GLOW_INNER_EM}em ${withAlpha(activeColor, GLASS_GLOW_INNER_ALPHA)}, `
        + `0 0 ${GLASS_GLOW_OUTER_EM}em ${withAlpha(activeColor, GLASS_GLOW_OUTER_ALPHA)}`
    ), [activeColor]);
    const glowOpacity = useMotionValue(0);
    useEffect(() => {
        // 只有「正在唱」那一档有光；唱过去了就收干净（消散期间也收到 0，不留光）。
        const target = status === 'active' && !dissolvingNow ? glowStrength : 0;
        const controls = animate(glowOpacity, target, {
            duration: target > 0 ? 0.3 : 0.25,
            ease: 'easeOut',
        });
        return () => controls.stop();
    }, [glowOpacity, status, dissolvingNow, glowStrength]);

    // 消散时玻璃的参数跟着一起褪：
    //   - backdrop-filter 里的 saturate 从 240% 收到 100%（玻璃里透出的颜色回到背景本色），
    //     blur 那一段直接撤掉——消散期间不要「背景发雾」，视觉上的模糊全部交给元素自身的
    //     filter（糊的是这块玻璃的合成结果，不是它背后采到的画面）；
    //   - url(#id) 的折射全程保留，玻璃不会中途变成一块平玻璃。
    // backdrop-filter 归 liquidglasstext 管，这里只喂进度（setBlurOff / setFx），
    // 自己不去写 style——写会把 url(#id) 那段折射覆盖掉。
    //
    // 元素自身的 filter 也必须挂在 MotionValue 上：framer 每帧都会把它认得的样式值重新写回
    // 元素，直接写 el.style.filter 只能活到下一帧。做成 MotionValue 喂进 style 之后，
    // 变体动画（入场淡入）和消散动画写的是同一颗值，谁在跑谁说了算。
    const dissolveFilter = useMotionValue<string>('blur(0px) opacity(1)');
    const bodyRef = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!dissolvingNow) return;
        const el = bodyRef.current;
        if (!el) return;
        const glass = getTextGlass(el) ?? makeTextGlass(el);
        const restFilter = dissolveFilter.get();
        let started = false;
        const driveGlass = (v: number) => {
            // blurOff 跟着动画真正起步的那一帧打开（延迟期间玻璃还是原样）。
            if (!started) {
                started = true;
                glass?.setBlurOff(true);
            }
            glass?.setFx(v);
        };

        // 跳转那条路（exit 直接开始、dissolving 没来得及打开）：这一层没有 exit，framer 在
        // exit 期间不再执行 animate 属性，淡出只能自己推。推的是 MotionValue，动画从它当前的
        // 值起步（词还在入场半途也不会跳）；由 framer 的 animate 接管这颗值，挂在它上面的
        // 变体动画会被顶掉，不会两边抢着写同一个样式。
        let filterControls: { stop: () => void } | null = null;
        if (cutDissolve) {
            filterControls = animate(dissolveFilter, `blur(${DISSOLVE_BLUR_PX}px) opacity(0)`, {
                duration: dissolveSeconds,
                ease: dissolveEase,
            });
        }
        const controls = animate(0, 1, {
            duration: dissolveSeconds,
            delay: dissolveWait,
            ease: dissolveEase,
            onUpdate: driveGlass,
        });
        return () => {
            controls.stop();
            filterControls?.stop();
            glass?.setFx(0);
            glass?.setBlurOff(false);
            if (cutDissolve) dissolveFilter.set(restFilter);
        };
    }, [dissolveFilter, dissolvingNow, cutDissolve, dissolveSeconds, dissolveWait, dissolveEase]);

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
            {/* 高亮流光：一层「只有影子的字」，压在正文（玻璃）下面。字本身透明，
                所以只看得见两圈强调色的柔光；玻璃会把它折射一次，光从笔画里面透出来。 */}
            <span
                aria-hidden="true"
                className="absolute inset-0 z-0 block select-none pointer-events-none"
            >
                <motion.span
                    className="block"
                    data-glass-glow=""
                    style={{
                        color: 'transparent',
                        textShadow: glowShadow,
                        opacity: glowOpacity,
                    }}
                >
                    {word.text}
                </motion.span>
            </span>
            <motion.span
                ref={bodyRef}
                variants={bodyVariants}
                custom={custom}
                className="relative z-10 block"
                data-text-glass=""
                // 让玻璃字自己补一圈字形留白：描边的外半圈、y/p/g/j 的降部都在行盒外面，
                // 不补的话掩码会在盒子边界把字切掉（词首缺一角、降部整段没有）。
                data-glass-fit="1"
                data-glass-bend={GLASS_BEND}
                data-glass-strength={GLASS_STRENGTH}
                data-glass-blur="0"
                data-glass-sat={GLASS_SAT}
                // 消散：下一句的入场动画一开始，这里才开始变虚、变淡（dissolveDelay 把起步
                // 压回那一刻）。曲线用 easeIn（前面几乎不变、越走越快）：整段消散里这一句
                // 前半程还很清楚，后半程才迅速化掉。
                // filter 挂在玻璃元素自己身上，字本体、描边、边缘高光都在这一层里一起虚；
                // 玻璃（backdrop-filter）由 setFx 同步收到 0，不留一块还在折射的透明片。
                {...(dissolvingNow
                    ? {
                        animate: { filter: `blur(${DISSOLVE_BLUR_PX}px) opacity(0)` },
                        transition: {
                            duration: dissolveSeconds,
                            delay: dissolveWait,
                            ease: dissolveEase,
                        },
                    }
                    : {})}
                style={{
                    WebkitTextStroke: GLASS_STROKE,
                    color: wordColor,
                    filter: dissolveFilter,
                }}
            >
                {word.text}
            </motion.span>
        </motion.div>
    );
};
