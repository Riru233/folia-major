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
const MODE_TUNING = {
    classicLiuli: { breathingFloatMultiplier: 0, enableWordRotation: true, useLegacyLayout: false, wordSpacing: 0.7, avoidOverlap: false },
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
    const chars = Array.from(text);
    const step = (SECONDS_PER_LINE - 0.4) / chars.length;
    const words = chars.map((char, offset) => ({
        text: char,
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
        if (FROZEN) {
            currentTime.set(elapsed);
            setCurrentLineIndex(Math.min(LINES.length - 1, Math.floor(elapsed / SECONDS_PER_LINE)));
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

    const entry = getVisualizerRegistryEntry(MODE);

    return (
        <div className="fixed inset-0" data-probe-mode={MODE}>
            {entry.render({
                currentTime,
                currentLineIndex,
                lines: LINES,
                theme: { ...DEFAULT_THEME, animationIntensity: 'normal' },
                audioPower,
                audioBands,
                showText: true,
                paused: false,
                seed: 'probe',
                coverUrl: null,
                visualizerTunings: MODE_TUNING,
            } as never)}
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
