import type { Variants } from 'framer-motion';
import { colorWithAlpha } from '../../../utils/colorMix';
import { GLOW_WORD_ACTIVE_SCALE } from '../glowWordVariants';

// src/components/visualizer/classicLiuli/glassWordVariants.ts
// 流光（琉璃）的逐词动画：把流光那套「甩进来 → 弹到放大 → 缓慢转身」原样保留，
// 但把两处会毁掉玻璃的写法换掉：
//
//   1. 容器不再动 opacity。祖先的 opacity < 1 会让子级变成独立的 backdrop root，
//      玻璃就采不到背后的画面（表现为玻璃整块消失、只剩半透明的字色）。
//      词的出现 / 退场改由正文层上的 filter: opacity() 表达——挂在自己身上不影响
//      自己的 backdrop-filter，这一点在琉璃的行级淡化里已经验证过。
//   2. 正文层进场不用 blur（模糊会把字边糊成一条渐变，玻璃的折射带就没有清晰的笔画可依）；
//      只有换句前的「消散」才把 blur 从 0 拉起来，配合 opacity 一起把整块玻璃化掉。
//
// 颜色仍然逐词来（theme.wordColors），只是把不透明度压到「玻璃里透出一点颜色」的程度：
// 正在唱的那个词最浓，唱过的回到默认那档。

/** 默认那档的颜色浓度（%），与琉璃的「默认透明度 75%」一致。 */
export const GLASS_WORD_BASE_ALPHA = 25;
/** 正在唱的那个词的颜色浓度（%），与琉璃的「高亮透明度 25%」一致。 */
export const GLASS_WORD_HIT_ALPHA = 75;
const alpha = (percent: number) => Math.min(1, Math.max(0, percent / 100));

export const buildGlassWordLayoutVariants = (
    enableWordRotation = true,
): Variants => ({
    waiting: ({ config }: any) => ({
        scale: 0.5,
        x: config.x + (Math.sin(config.y) * 100),
        y: config.y + (Math.cos(config.x) * 50),
        rotate: enableWordRotation ? config.rotate + 20 : 0,
        transition: { duration: 0.4 },
    }),
    active: ({ config }: any) => ({
        scale: Number.isNaN(config.scale) ? 1.5 : config.scale * GLOW_WORD_ACTIVE_SCALE,
        x: config.x,
        y: config.y,
        rotate: config.rotate,
        transition: {
            type: 'spring' as const,
            stiffness: 200,
            damping: 20,
        },
    }),
    passed: ({ config }: any) => ({
        scale: config.scale || 1,
        x: config.x,
        y: config.y,
        rotate: config.rotate + config.passedRotate,
        transition: {
            duration: 0.5,
            rotate: { duration: 5, ease: 'linear' },
        },
    }),
});

// 正文层的 filter 统一写成「blur() opacity()」两条通道，哪怕平时 blur 恒为 0：
// 消散要把 blur 从 0 拉到 10px，两边函数列表一致，framer 才有可插值的数值，
// 否则会退化成「直接跳到终值」——那又变成突然消失了。
export const glassWordBodyVariants: Variants = {
    waiting: ({ baseColor }: any) => ({
        color: colorWithAlpha(baseColor, 0),
        filter: 'blur(0px) opacity(0)',
        transition: { duration: 0.4 },
    }),
    active: ({ activeColor, duration, wordRevealMode }: any) => ({
        color: colorWithAlpha(activeColor, alpha(GLASS_WORD_HIT_ALPHA)),
        filter: 'blur(0px) opacity(1)',
        transition: {
            color: { duration: duration || 0.2, ease: 'linear' },
            filter: { type: 'tween', duration: wordRevealMode === 'instant' ? 0.08 : wordRevealMode === 'fast' ? 0.12 : 0.2 },
        },
    }),
    passed: ({ baseColor, wordRevealMode }: any) => ({
        color: colorWithAlpha(baseColor, alpha(GLASS_WORD_BASE_ALPHA)),
        filter: 'blur(0px) opacity(1)',
        transition: {
            color: { duration: wordRevealMode === 'instant' ? 0.12 : wordRevealMode === 'fast' ? 0.24 : 0.8, ease: 'easeInOut' },
        },
    }),
};
