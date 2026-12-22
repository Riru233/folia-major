import React, { useEffect, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, motionValue, type MotionValue } from 'framer-motion';
import type { Line, Theme, TiltColorScheme } from '../../../types';
import { DEFAULT_TILT_TUNING } from '../../../types';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import { resolveThemeFontWeight } from '../../../utils/fontStacks';
import { type VisualizerSharedProps } from '../definition';
import { useVisualizerRuntime } from '../runtime';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import {
    buildCharTimings,
    findSegmentWordRange,
    type CharTiming,
    type TiltLayout,
    type TiltSegment,
} from '../tilt/VisualizerTilt';
import { buildLiuliLayout } from './liuliLayout';
import { useGlass } from '../../../shinoinject/useGlass';

// src/components/visualizer/liuli/VisualizerLiuli.tsx
// 琉璃：倾诉的排布 + 液态玻璃字。
// 与倾诉的差别全部围绕「玻璃」：
//   1. 任何地方都不写 opacity —— opacity 会让元素成为 backdrop root，玻璃就采不到背后的画面；
//      文字的进出场也只用 transform / filter，深浅一律用颜色 alpha 表达
//      （color-mix(in srgb, 颜色 20%, transparent 80%)）。
//   2. 滤镜挂在整行文字上，并配一份同样尺寸的字形 mask（见 liquidglasstext.ts），
//      折射与提饱和只落在笔画里，绝不会出现整块矩形。
//   3. 字体加粗到 800、不倾斜 —— 笔画太细时玻璃带没有足够的面积表现折射。
//   4. 动画节奏照抄倾诉：整行从下往上浮起、逐字错开出现。
//      三处必须换写法：
//      - 「淡入」不用 opacity（会成 backdrop root，玻璃采不到背景），改成逐字 blur→清晰的「凝聚」；
//      - 逐字的位移仍然不碰（mask 是静态字形图，字一挪就错位）；
//      - 唱歌的强调不用 scale（放大同样会把字撑出 mask），改成颜色浓度：
//        以正在唱的那一字为中心，中心最浓、左右按时间距离依次淡开，播放推进就是一道波浪。

const REM_PX = 16;
const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
// 玻璃参数：折射面距离走全局「字号 ÷ textBendDivisor」，设置面板可调；这里只定强度与饱和度。
// 强度 1.1（再乘全局 strength）在「看得出是玻璃」和「不把字糊掉」之间比较稳。
// 文字背景模糊度单独走设置面板的「文字背景模糊度」（tiltTuning.glassBlur），默认 3px。
const GLASS_STRENGTH = '1.1';
const GLASS_SAT = '240';

// 逐字入场：与倾诉同样的节奏（每字晚 0.04s、0.5s 到位）。
// 淡化统一走 filter 的 opacity()/blur()：既不是 opacity 属性（不会变成 backdrop root），
// 又会连同玻璃一起淡下去。
const CHAR_STAGGER = 0.04;
const CHAR_FADE_DURATION = 0.5;
const CHAR_BLUR = 7;
const CHAR_FADE_FROM = `blur(${CHAR_BLUR}px) opacity(0)`;
const CHAR_FADE_TO = 'blur(0px) opacity(1)';
// 整行的淡化同理：稍微虚一点、透一点，落定后是清晰的玻璃字。
const LINE_BLUR = 10;
const LINE_FADE_FROM = `blur(${LINE_BLUR}px) opacity(0)`;
const LINE_FADE_TO = 'blur(0px) opacity(1)';
const LINE_EASE = [0.25, 0.46, 0.45, 0.94] as const;

// 「80% 透明、20% 颜色」：颜色只留 25%（20/80 归一化后的 alpha），其余透出玻璃。
// 逐字强调不用 scale（会把字撑出静态字形 mask，玻璃边缘漏出缝隙），改成把这一档颜色加深：
// 命中时 alpha 从 25% 冲到 75%，再淡回 25%。强度由 --liuli-hit（0..1）驱动，
// 每帧只写一个数字，不用反复拼 color-mix 字符串。
//
// 这两档现在是设置里的「默认透明度 / 高亮透明度」（tiltTuning 的 glassBaseOpacity /
// glassHitOpacity，0 = 颜色最浓、1 = 完全透明），下面只是兜底默认值。
const DEFAULT_GLASS_BASE_OPACITY = 0.75;
const DEFAULT_GLASS_HIT_OPACITY = 0.25;
const clampOpacity = (value: number | undefined, fallback: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback
);
/** 文字背景模糊度（px）：越界与非数字都退回兜底值，量程与全局 blur 一致（0..40）。 */
const clampBlur = (value: number | undefined, fallback: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(40, Math.max(0, value)) : fallback
);
// 透明度 → 颜色 alpha（%）。保留一位小数，color-mix 里不需要更细。
const alphaPercent = (opacity: number) => Math.round((1 - opacity) * 1000) / 10;
// 逐字强调是一团「以正在唱的字为中心」的浓度：
// 中心那个字最浓（--liuli-hit = 1），左右两侧按「与中心的时间距离」依次淡开，
// 播放推进时中心跟着走，看上去就是一道波浪滚过整行。
// CHAR_HIT_SPREAD 就是过渡时间（秒）——越大，两侧淡得越慢、亮带越宽；
// 调小到接近 0 就退化成「只有当前字亮」。
// 距离算的是「字的时间区间」到 now 的距离：正在唱的那一个字整段都保持中心浓度，
// 不会出现长音中间浓、两头淡的抖动。
const CHAR_HIT_SPREAD = 0.45;
const CHAR_HIT_POW = 1.6;
const charHitIntensity = (now: number, timing: CharTiming) => {
    const dist = now < timing.startTime
        ? timing.startTime - now
        : now > timing.endTime
            ? now - timing.endTime
            : 0;
    const t = 1 - dist / CHAR_HIT_SPREAD;
    if (t <= 0) return 0;
    return Math.pow(t, CHAR_HIT_POW);
};

const LiuliLine: React.FC<{
    segment: TiltSegment;
    theme: Theme;
    fontScale: number;
    scaleMultiplier: number;
    visible: boolean;
    /** 上一句的残影：已落定、只负责淡出。 */
    fading?: boolean;
    colorScheme?: TiltColorScheme;
    currentTime?: MotionValue<number>;
    segmentStartTime?: number;
    segmentEndTime?: number;
    activeLine?: Line | null;
    /** 默认透明度（0 = 颜色最浓，1 = 全透明），来自设置里的「琉璃透明度」。 */
    glassBaseOpacity?: number;
    /** 高亮透明度（0..1），正在唱的那个字用这一档。 */
    glassHitOpacity?: number;
    /** 文字背景模糊度（px），写到 data-glass-blur，来自设置面板的「文字背景模糊度」。 */
    glassBlur?: number;
    /** 行在这一句里的序号：入场按它错开（越靠后的行起步更低、稍晚到位）。 */
    lineIndex?: number;
    /** 这一句被折成了多行：入场从下方浮起；单行则从右侧滑入（见下方 initial）。 */
    wrapped?: boolean;
}> = ({
    segment,
    theme,
    fontScale,
    scaleMultiplier,
    visible,
    fading = false,
    colorScheme = 'default',
    currentTime,
    segmentStartTime = 0,
    segmentEndTime = 0,
    activeLine = null,
    glassBaseOpacity,
    glassHitOpacity,
    glassBlur = 3,
    lineIndex = 0,
    wrapped = false,
}) => {
    const baseFontScale = fontScale * scaleMultiplier;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const baseFontPx = Math.min(viewportWidth * 0.06875 * baseFontScale, 5.625 * REM_PX * baseFontScale);
    const yOffset = baseFontPx / 7;
    // 字号统一：斜行、普通行、短末行全部同一个 clamp。
    // 之前普通行在「短末行」时会额外 ×1.18，一屏里出现两种字号；玻璃的掩码是按每个元素
    // 自己的盒子重采样的，字号不同的那几行倍率也不同，小的那几行显得糊、大的那几行出锯齿。
    // 统一之后整片字号一致，掩码倍率也一致。
    const fontSize = `clamp(${(3.125 * baseFontScale).toFixed(3)}rem, ${(6.875 * baseFontScale).toFixed(3)}vw, ${(5.625 * baseFontScale).toFixed(3)}rem)`;

    const colors = useMemo(() => {
        switch (colorScheme) {
            case 'swap':
                return { normal: theme.accentColor || theme.primaryColor, tilt: theme.primaryColor };
            case 'accentAll':
                return { normal: theme.accentColor || theme.primaryColor, tilt: theme.accentColor || theme.primaryColor };
            case 'primaryAll':
                return { normal: theme.primaryColor, tilt: theme.primaryColor };
            case 'default':
                return { normal: theme.primaryColor, tilt: theme.accentColor || theme.primaryColor };
        }
    }, [colorScheme, theme.primaryColor, theme.accentColor]);

    const graphemes = useMemo(() => [...GRAPHEME_SEGMENTER.segment(segment.text)], [segment.text]);
    const isTilt = segment.isTilt;

    // 加粗、不倾斜：粗笔画才有足够的面积承载折射带。
    const weight = Math.max(800, resolveThemeFontWeight(theme, 800));
    // 两档透明度 → 颜色 alpha：默认那档铺在整行（空格等兜底），高亮那档给逐字元素，
    // 中间由 --liuli-hit 在两者之间插值——中心字最浓，左右按时间距离淡回默认透明度。
    const baseOpacity = clampOpacity(glassBaseOpacity, DEFAULT_GLASS_BASE_OPACITY);
    const resolvedHitOpacity = clampOpacity(glassHitOpacity, DEFAULT_GLASS_HIT_OPACITY);
    const baseAlpha = alphaPercent(baseOpacity);
    const hitDelta = Math.round((alphaPercent(resolvedHitOpacity) - baseAlpha) * 10) / 10;
    const color = `color-mix(in srgb, ${isTilt ? colors.tilt : colors.normal} ${baseAlpha}%, transparent)`;
    const hitColor = `color-mix(in srgb, var(--liuli-ink) calc(${baseAlpha}% + var(--liuli-hit, 0) * ${hitDelta}%), transparent)`;

    // 逐字的非空白序号：错落位移与逐字延迟都按它算，空格不参与。
    const charIndexMap = useMemo(() => {
        let idx = 0;
        return graphemes.map((seg) => {
            if (!/^\s+$/.test(seg.segment)) idx += 1;
            return idx - 1;
        });
    }, [graphemes]);

    const charTimings = useMemo(() => {
        if (!activeLine) return [];
        return buildCharTimings(segment.charOffset, segment.text, segmentStartTime, segmentEndTime, activeLine);
    }, [activeLine, segment.charOffset, segment.text, segmentStartTime, segmentEndTime]);

    // 逐字强调：颜色强度（0..1），由音频时钟驱动。不动 scale —— 缩放会让字撑出
    // 按布局盒画好的静态字形 mask，边缘露出一条没被折射覆盖的缝。
    const charHits = useRef<MotionValue<number>[]>([]);
    if (charHits.current.length !== graphemes.length) {
        charHits.current = graphemes.map(() => motionValue(0));
    }

    useInsertionEffect(() => {
        if (!currentTime) return;
        const handler = (latest: number) => {
            const mvs = charHits.current;
            if (mvs.length !== graphemes.length) return;
            for (let ti = 0; ti < graphemes.length; ti += 1) {
                if (/^\s+$/.test(graphemes[ti].segment)) {
                    if (mvs[ti].get() !== 0) mvs[ti].set(0);
                    continue;
                }
                const timing = visible ? charTimings[charIndexMap[ti]] : undefined;
                const hit = timing ? charHitIntensity(latest, timing) : 0;
                if (Math.abs(mvs[ti].get() - hit) > 0.002) mvs[ti].set(hit);
            }
        };
        const unsubscribe = currentTime.on('change', handler);
        handler(currentTime.get());
        return unsubscribe;
    }, [currentTime, graphemes, charIndexMap, charTimings, visible]);

    // 单行从右侧滑入：位移取视口宽度的一小段（小屏不夸张、大屏看得见）。
    const enterX = wrapped ? 0 : Math.min(180, Math.max(64, Math.round(viewportWidth * 0.12)));
    // 折行时从下方浮起，行序越靠后起步越低、稍晚到位（delay 在 transition 里）。
    const enterY = wrapped ? 20 + lineIndex * 8 : 0;

    let visualIndex = 0;

    return (
        <motion.div
            data-text-glass=""
            data-glass-strength={GLASS_STRENGTH}
            data-glass-blur={glassBlur}
            data-glass-sat={GLASS_SAT}
            // 入场方向看这一句有没有折行：
            //   - 单行（放得下）：从右侧滑入，横向推过来，像一条整块玻璃被送到中间；
            //   - 折行：从下方浮起，逐行往上垒（与倾诉一致），折出来的行按行序再错开一点。
            // 两者都不做 scale：玻璃的掩码是按布局盒画好的静态字形图，缩放会把字撑出掩码，
            // 边缘出现毛边和缝隙，质感马上就掉了。要变大小就改 fontSize（见上方统一字号）。
            // 「淡化」不能用 opacity 属性（会让元素变成 backdrop root，玻璃立刻采不到背景），
            // 改成 filter 的 opacity()/blur() —— 滤镜是在 backdrop-filter 合成之后再作用的，
            // 玻璃跟着一起变淡、一起虚化，这才像「整块玻璃在溶解」，而不是「字先淡、玻璃壳还亮着」。
            // fading 的那份是上一句的残影：它从落定状态直接淡出，不再做一次入场。
            //
            // 同一句折成多行时行是逐条出现的（visibleSegmentIndex 推进）：新行插进居中的列里，
            // 上面几行会被顶上去，这个重排原本是一帧跳位。layout="position" 把它交给 FLIP 补间
            // ——只做整行平移，不缩放、不改字号，玻璃字形跟着行一起走，补位是平滑的错位移动。
            layout={fading ? false : 'position'}
            initial={fading
                ? { x: 0, y: 0, filter: LINE_FADE_TO }
                : { x: enterX, y: enterY, filter: LINE_FADE_FROM }}
            animate={{ x: 0, y: 0, filter: fading ? LINE_FADE_FROM : LINE_FADE_TO }}
            transition={{
                duration: fading ? 0.42 : 0.55,
                ease: LINE_EASE,
                delay: fading ? 0 : lineIndex * 0.09,
                // 补位不能跟着入场的延迟走：已经在场的行要立刻开始让位。
                layout: { duration: 0.38, ease: LINE_EASE, delay: 0 },
            }}
            style={{
                // 逐字颜色强调的底色来源：span 用 color-mix(var(--liuli-ink) …) 算深浅，
                // 不再给每个字拼一条完整的颜色字符串。
                ...({ '--liuli-ink': isTilt ? colors.tilt : colors.normal } as React.CSSProperties),
                fontSize,
                color,
                fontFamily: 'inherit',
                fontStyle: 'normal',
                fontWeight: weight,
                // 2px 深色描边：在亮背景上把笔画轮廓压住，玻璃的高饱和折射才不会糊成一片。
                // 字形掩码也会按同样的线宽一起描（见 liquidglasstext 的 renderTextMask），
                // 所以这 2px 是完整的，不会被 mask 裁掉外侧一半。
                WebkitTextStroke: '2px rgba(35, 35, 35, 0.3)',
                lineHeight: isTilt ? 1.3 : 1.35,
                letterSpacing: isTilt ? '0.12em' : '0.06em',
                whiteSpace: 'nowrap',
                // 上下留白给交错位移和玻璃折射带用；掩码按盒子局部坐标画，padding 不会让它错位。
                padding: '0.16em 0.06em',
                willChange: 'transform',
            }}
        >
            {graphemes.map((seg, ti) => {
                const isSpace = /^\s+$/.test(seg.segment);
                const isEven = visualIndex % 2 === 0;
                const yStagger = isTilt && !isSpace ? (isEven ? -1 : 1) * yOffset : 0;
                const ci = visualIndex;
                if (!isSpace) visualIndex += 1;
                // 逐字错开登场：blur→清晰 + 从透明里浮出来（同样用 filter，不用 opacity 属性）。
                // 位置只来自静态错落，不参与动画 —— 字一挪，静态字形 mask 就跟不上了。
                const fadeFrom = CHAR_FADE_FROM;
                const fadeTo = CHAR_FADE_TO;
                return (
                    <motion.span
                        key={ti}
                        // 边缘高光下沉到字符级的锚点：高光成为这个 span 的伪元素，
                        // 跟着 span 上的 blur/opacity 一起淡入淡出（行级高光不跟逐字滤镜）。
                        data-tg-char=""
                        initial={{ filter: isSpace ? 'none' : (fading ? fadeTo : fadeFrom) }}
                        animate={{ filter: isSpace ? 'none' : fadeTo }}
                        transition={{
                            duration: CHAR_FADE_DURATION,
                            delay: !fading && visible && !isSpace ? ci * CHAR_STAGGER : 0,
                            ease: LINE_EASE,
                        }}
                        style={{
                            display: 'inline-block',
                            y: yStagger || undefined,
                            color: isSpace ? undefined : hitColor,
                            ...(isSpace ? { minWidth: isTilt ? '0.35em' : '0.25em' } : {}),
                            ...(isSpace ? null : ({ '--liuli-hit': charHits.current[ti] } as React.CSSProperties)),
                        }}
                    >
                        {isSpace ? '\u00A0' : seg.segment}
                    </motion.span>
                );
            })}
        </motion.div>
    );
};

const VisualizerLiuli: React.FC<VisualizerSharedProps & { staticMode?: boolean }> = (props) => {
    const {
        currentTime,
        currentLineIndex,
        lines,
        theme,
        subtitleTheme,
        audioPower,
        audioBands,
        showText = true,
        lyricsFontScale = 1,
        subtitleFontScale = 1,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        subtitleOverlayLayout,
        tiltTuning = DEFAULT_TILT_TUNING,
    } = props;
    const { t } = useTranslation();
    const [visibleSegmentIndex, setVisibleSegmentIndex] = useState(-1);

    // 设置里的「琉璃透明度」：默认那档与正在唱那一字的高亮那档（0 = 最浓，1 = 全透明）。
    const glassBaseOpacity = clampOpacity(tiltTuning.glassBaseOpacity, DEFAULT_GLASS_BASE_OPACITY);
    const glassHitOpacity = clampOpacity(tiltTuning.glassHitOpacity, DEFAULT_GLASS_HIT_OPACITY);
    const glassBlur = clampBlur(tiltTuning.glassBlur, 3);
    // 琉璃不要「斜体强调」：玻璃字形是按每个元素的布局盒画的静态掩码，斜行那几行
    // 错开的上下位移与倾斜的排版会让玻璃带贴着字跑的观感变差，也不符合玻璃块本身的质感。
    // 断行也不再照抄倾诉的概率拆行：一句能放得下就一行，只有超出屏幕宽度才折行，
    // 见 liuliLayout.ts。倾诉的排版与设置不受影响。
    // 每次 commit 后扫描 [data-text-glass]，新换的行会被立刻挂上玻璃。
    useGlass();

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    // runtime 的返回类型把 activeLine 标成非空，但 lines[currentLineIndex] 越界时它实际是 null；
    // 这里统一按「可能为空」处理，换行那几帧才不会崩在 activeLine.fullText 上。
    // 断言成可空：TS 会把「初始化非空值」的 const 收窄成非空，这里刻意放宽，
    // 让下面的判空不会被判成多余，同时保住运行时防御。
    const line = activeLine as Line | null;

    const layout = useMemo(() => {
        if (!line?.fullText) return null;
        return buildLiuliLayout(line.fullText, theme, lyricsFontScale);
    }, [line?.fullText, theme, lyricsFontScale]);

    const segmentTimings = useMemo(() => {
        if (!line || !layout) return null;
        return layout.segments.map((seg) => {
            const { startWordIndex, endWordIndex } = findSegmentWordRange(
                seg.charOffset, seg.text, line.fullText, line.words,
            );
            const segWords = line.words.slice(startWordIndex, endWordIndex);
            if (segWords.length > 0) {
                return { start: segWords[0].startTime, end: segWords[segWords.length - 1].endTime };
            }
            return { start: line.startTime, end: getLineRenderEndTime(line) };
        });
    }, [line, layout]);

    // 逐行出现：到点就挂上去（不做透明度过渡，透明度会毁掉玻璃）。
    useLayoutEffect(() => {
        const handler = (latest: number) => {
            if (!segmentTimings || !line) {
                setVisibleSegmentIndex(-1);
                return;
            }
            let targetIndex = -1;
            for (let i = 0; i < segmentTimings.length; i += 1) {
                if (latest >= segmentTimings[i].start - 0.25) targetIndex = i;
            }
            if (latest < line.startTime - 0.1 || latest > getLineRenderEndTime(line)) {
                targetIndex = -1;
            }
            setVisibleSegmentIndex((prev) => (prev !== targetIndex ? targetIndex : prev));
        };
        const unsubscribe = currentTime.on('change', handler);
        handler(currentTime.get());
        return unsubscribe;
    }, [currentTime, segmentTimings, line]);

    // 上一句的残影：换句时把刚唱完的那份留在原地淡出 0.45s。
    // 不用 AnimatePresence 的 exit 就有两个好处：残影绝对定位，不会把新行顶下去；
    // 淡出用的是行元素自己的 filter（不是祖先的），所以那半秒里玻璃照常采背景。
    const [outgoing, setOutgoing] = useState<{ line: Line; layout: TiltLayout; timings: Array<{ start: number; end: number }> | null } | null>(null);
    const snapshotRef = useRef<{ line: Line; layout: TiltLayout; timings: Array<{ start: number; end: number }> | null } | null>(null);
    const lineKeyRef = useRef<number | null>(null);
    const fadeTimerRef = useRef(0);

    useLayoutEffect(() => {
        const key = line?.startTime ?? null;
        const prev = snapshotRef.current;
        if (lineKeyRef.current !== null && key !== lineKeyRef.current && prev) {
            setOutgoing(prev);
            window.clearTimeout(fadeTimerRef.current);
            fadeTimerRef.current = window.setTimeout(() => setOutgoing(null), 460);
        }
        lineKeyRef.current = key;
        snapshotRef.current = line && layout ? { line, layout, timings: segmentTimings } : null;
    }, [line, layout, segmentTimings]);

    useEffect(() => () => window.clearTimeout(fadeTimerRef.current), []);

    const { translationFontSize, upcomingFontSize } = resolveSubtitleFontSizes(lyricsFontScale);

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
        >
            <div className="relative z-10 w-full h-[70vh] flex items-center justify-center p-8 pointer-events-none">
                {/* 上一句的残影：绝对叠在同一中心，只负责淡出 */}
                {showText && outgoing ? (
                    <div
                        key={`out-${outgoing.line.startTime}`}
                        className="absolute inset-0 flex flex-col items-center justify-center gap-y-3 sm:gap-y-4"
                    >
                        {outgoing.layout.segments.map((segment, si) => (
                            <LiuliLine
                                key={`out-${outgoing.line.startTime}-${si}-${segment.text}`}
                                segment={segment}
                                theme={theme}
                                fontScale={lyricsFontScale}
                                scaleMultiplier={outgoing.layout.scaleMultiplier}
                                visible={false}
                                fading
                                lineIndex={si}
                                wrapped={outgoing.layout.segments.length > 1}
                                colorScheme={tiltTuning.colorScheme}
                                segmentStartTime={outgoing.timings?.[si]?.start ?? 0}
                                segmentEndTime={outgoing.timings?.[si]?.end ?? 0}
                                activeLine={outgoing.line}
                                glassBaseOpacity={glassBaseOpacity}
                                glassHitOpacity={glassHitOpacity}
                                glassBlur={glassBlur}
                            />
                        ))}
                    </div>
                ) : null}

                <div className="flex flex-col items-center justify-center gap-y-3 sm:gap-y-4">
                    {showText && line && layout ? layout.segments.map((segment, si) => (
                        (si <= visibleSegmentIndex) ? (
                            <LiuliLine
                                key={`seg-${line.startTime}-${si}-${segment.text}`}
                                segment={segment}
                                theme={theme}
                                fontScale={lyricsFontScale}
                                scaleMultiplier={layout.scaleMultiplier}
                                visible={si <= visibleSegmentIndex}
                                lineIndex={si}
                                wrapped={layout.segments.length > 1}
                                colorScheme={tiltTuning.colorScheme}
                                currentTime={currentTime}
                                segmentStartTime={segmentTimings?.[si]?.start ?? 0}
                                segmentEndTime={segmentTimings?.[si]?.end ?? 0}
                                activeLine={line}
                                glassBaseOpacity={glassBaseOpacity}
                                glassHitOpacity={glassHitOpacity}
                                glassBlur={glassBlur}
                            />
                        ) : null
                    )) : showText && !line ? (
                        <motion.div
                            key="liuli-empty"
                            initial={{ y: 12, filter: 'blur(6px) opacity(0)' }}
                            animate={{ y: 0, filter: 'blur(0px) opacity(1)' }}
                            className="text-2xl"
                            style={{ color: theme.secondaryColor }}
                        >
                            {t('ui.waitingForMusic')}
                        </motion.div>
                    ) : null}
                </div>
            </div>

            <VisualizerSubtitleOverlay
                showText={showText}
                activeLine={activeLine}
                recentCompletedLine={recentCompletedLine}
                nextLines={nextLines}
                theme={theme}
                subtitleTheme={subtitleTheme}
                translationFontSize={translationFontSize}
                upcomingFontSize={upcomingFontSize}
                subtitleOverlayOpacity={subtitleOverlayOpacity}
                subtitleOverlayBackground={subtitleOverlayBackground}
                subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                subtitleFontScale={subtitleFontScale}
                isPlayerChromeHidden={isPlayerChromeHidden}
                hideTranslationSubtitle={hideTranslationSubtitle}
                subtitleOverlayLayout={subtitleOverlayLayout}
            />
        </VisualizerShell>
    );
};

export default VisualizerLiuli;
