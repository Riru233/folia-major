import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import { getVisualizerRegistryEntry } from '../../src/components/visualizer/registry';
import type { Line } from '../../src/types';
import type { ProbeDefinition } from './definition';

// dev/probes/liuliClassic.probe.tsx
// 临时台架：流光 / 流光（琉璃）/ 琉璃 三种画法在同一段歌词上对比，
// 用来核对玻璃掩码是否跟得上每个词的旋转、缩放与位移（?mode=classicLiuli|classic|liuli）。

const params = new URLSearchParams(window.location.search);
const MODE = params.get('mode') ?? 'classicLiuli';
const SECONDS_PER_LINE = Number(params.get('dur') ?? '6');
// freeze=1：时钟停在 start 那一刻不动（截图 / 量对齐用），同时关掉整行呼吸浮动。
const FROZEN = params.has('freeze');
// split=word：按空格切词（英文按真实词渲染），缺省逐字。
const SPLIT_WORD = params.get('split') === 'word';
// intensity=calm：不旋转、不偏移，方便量掩码与字形的对齐。
const INTENSITY = (params.get('intensity') ?? 'normal') as 'calm' | 'normal' | 'chaotic';
// glow=0.6：调高亮光晕的强度（不传就用设置里的默认值），用来对比光晕强弱。
const GLOW_STRENGTH = params.has('glow') ? Number(params.get('glow')) : undefined;
const MODE_TUNING = {
    classicLiuli: {
        breathingFloatMultiplier: 0, enableWordRotation: true, useLegacyLayout: false, wordSpacing: 0.7, avoidOverlap: false,
        ...(GLOW_STRENGTH === undefined ? {} : { glassGlowStrength: GLOW_STRENGTH }),
    },
    classic: { breathingFloatMultiplier: 0, enableWordRotation: true, useLegacyLayout: false, wordSpacing: 0.7, avoidOverlap: false },
};

// 探针跑在纯浏览器里：VisualizerShell 会问「这个窗口有没有原生红绿灯」，补一个最简桥。
const bridge = window.electron as unknown as Record<string, unknown> | undefined;
if (bridge && typeof bridge.hasNativeTrafficLights !== 'function') {
    bridge.hasNativeTrafficLights = () => Promise.resolve(false);
}

const TEXTS = [
    '夜色漫过窗台 我把灯留在原地',
    'we were young under the neon rain',
    '一圈一圈的光 落在你的名字上',
];

const buildLines = (): Line[] => TEXTS.map((text, index) => {
    const start = index * SECONDS_PER_LINE;
    const units = SPLIT_WORD ? text.split(/(\s+)/).filter(Boolean) : Array.from(text);
    const step = (SECONDS_PER_LINE - 0.4) / units.length;
    const words = units.map((unit, offset) => ({
        text: unit,
        startTime: start + offset * step,
        endTime: start + (offset + 1) * step,
    }));
    return {
        id: `line-${index}`,
        words,
        startTime: start,
        endTime: start + SECONDS_PER_LINE - 0.2,
        fullText: text,
        isChorus: false,
    };
});

const LINES = buildLines();
const TOTAL = LINES.length * SECONDS_PER_LINE;

// 运行时 seek 的口子：和真实播放桥一样，同一帧里先写时钟、再换行号。
// 用来复现「跳到指定进度时旧句只缩不散」这类只在跳转时出现的问题。
const seekRef: { current: ((seconds: number) => void) | null } = { current: null };

const Probe: React.FC = () => {
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0.4);
    const bass = useMotionValue(0.4);
    const lowMid = useMotionValue(0.4);
    const mid = useMotionValue(0.4);
    const vocal = useMotionValue(0.4);
    const treble = useMotionValue(0.4);
    const [currentLineIndex, setCurrentLineIndex] = useState(0);
    const lineIndexRef = useRef(0);

    const audioBands = useMemo(() => ({ bass, lowMid, mid, vocal, treble }), [bass, lowMid, mid, vocal, treble]);

    useEffect(() => {
        let raf = 0;
        let lastFrameAt = performance.now();
        let elapsed = Number(params.get('start') ?? '0');
        const applySeek = (seconds: number) => {
            elapsed = Math.max(0, Math.min(TOTAL - 0.001, seconds));
            currentTime.set(elapsed);
            const index = Math.min(LINES.length - 1, Math.floor(elapsed / SECONDS_PER_LINE));
            if (index !== lineIndexRef.current) {
                lineIndexRef.current = index;
                setCurrentLineIndex(index);
            }
        };
        seekRef.current = applySeek;
        if (FROZEN) {
            applySeek(elapsed);
            return undefined;
        }
        const tick = (now: number) => {
            const dt = (now - lastFrameAt) / 1000;
            lastFrameAt = now;
            elapsed = (elapsed + dt) % TOTAL;
            currentTime.set(elapsed);
            const index = Math.min(LINES.length - 1, Math.floor(elapsed / SECONDS_PER_LINE));
            if (index !== lineIndexRef.current) {
                lineIndexRef.current = index;
                setCurrentLineIndex(index);
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [currentTime]);

    useEffect(() => {
        (window as unknown as Record<string, unknown>).__probeSeek = (seconds: number) => seekRef.current?.(seconds);
        return () => {
            delete (window as unknown as Record<string, unknown>).__probeSeek;
        };
    }, []);

    const entry = getVisualizerRegistryEntry(MODE);
    // 探针直接调 entry.render，不经过 VisualizerRenderer 的 applyVisualizerTuning，
    // 所以 tuning 得自己按 renderer 的 prop 名递过去。
    const probeTuning = MODE === 'classicLiuli' ? MODE_TUNING.classicLiuli : MODE_TUNING.classic;

    return (
        <div className="fixed inset-0" data-probe-mode={MODE}>
            {entry.render({
                currentTime,
                currentLineIndex,
                lines: LINES,
                theme: {
                    ...DEFAULT_THEME,
                    animationIntensity: INTENSITY,
                    // accent=#ff7a45：换个强调色，方便看高亮光晕的颜色；不传就用默认主题。
                    ...(params.has('accent') ? { accentColor: params.get('accent') as string } : {}),
                    ...(params.has('bg') ? { backgroundColor: params.get('bg') as string } : {}),
                },
                audioPower,
                audioBands,
                showText: true,
                paused: false,
                seed: 'probe',
                coverUrl: null,
                classicTuning: probeTuning,
                visualizerTunings: MODE_TUNING,
            })}
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'liuliClassic',
    title: '流光（琉璃）· 台架',
    description: 'mode=classicLiuli|classic|liuli dur=<每句秒数> start=<秒>',
    Component: Probe,
};

export default definition;
