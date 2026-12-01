import type { Variants } from 'framer-motion';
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
//
// 这两档现在由设置里的「默认透明度 / 高亮透明度」给出（与琉璃同一套含义：0 = 颜色最浓、
// 1 = 完全透明只剩玻璃），下面两个常量只是没拿到配置时的兜底，和默认值一致。

/** 默认那档的颜色浓度（%），对应琉璃的「默认透明度 75%」。 */
export const GLASS_WORD_BASE_ALPHA = 25;
/** 正在唱的那个词的颜色浓度（%），对应琉璃的「高亮透明度 25%」。 */
export const GLASS_WORD_HIT_ALPHA = 75;
const alpha = (percent: number) => Math.min(1, Math.max(0, percent / 100));
/** 透明度（0..1，0 = 最浓）→ 颜色 alpha。与琉璃的 alphaPercent 一致，只是这里用比例。 */
export const alphaFromOpacity = (opacity: number | undefined, fallbackPercent: number) => (
    typeof opacity === 'number' && Number.isFinite(opacity)
        ? Math.min(1, Math.max(0, 1 - opacity))
        : alpha(fallbackPercent)
);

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

// 正文层只留 filter 这一条通道：颜色不写在这里。
//
// 原因：framer 只在动画启动的那一刻求值 variant 函数，`custom` 变了不会重算。把颜色写进
// variant，设置面板里调完「默认 / 高亮透明度」，当前正在显示的这句颜色不会变——要等下一个词
// 换状态才看到，观感就是「调了没生效」。颜色交给 GlassWord 里的 MotionValue 逐帧驱动
// （见 classicLiuli/GlassWord），status 变、设置变都会重新起步，改动立刻看得见。
//
// filter 仍写「blur() opacity()」两条通道，哪怕平时 blur 恒为 0：消散要把 blur 从 0 拉到 10px，
// 两边函数列表一致，framer 才有可插值的数值，否则会退化成「直接跳到终值」。
export const glassWordBodyVariants: Variants = {
    waiting: () => ({
        filter: 'blur(0px) opacity(0)',
        transition: { duration: 0.4 },
    }),
    active: ({ wordRevealMode }: any) => ({
        filter: 'blur(0px) opacity(1)',
        transition: {
            filter: { type: 'tween', duration: wordRevealMode === 'instant' ? 0.08 : wordRevealMode === 'fast' ? 0.12 : 0.2 },
        },
    }),
    passed: ({ wordRevealMode }: any) => ({
        filter: 'blur(0px) opacity(1)',
        transition: {
            filter: { type: 'tween', duration: wordRevealMode === 'instant' ? 0.12 : wordRevealMode === 'fast' ? 0.24 : 0.8 },
        },
    }),
};
