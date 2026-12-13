import React, { useEffect, useRef } from 'react';
import { makeTextGlass } from '../../src/shinoinject/liquidglasstext';
import type { ProbeDefinition } from './definition';

// dev/probes/glassWordAlign.probe.tsx
// 文字玻璃的对齐台架：只挂文字玻璃，没有 visualizer 的外壳背景，
// 方便放大看「彩色字 / 描边 / 边缘高光 / 折射」是不是重合，以及降部有没有被裁。

const params = new URLSearchParams(window.location.search);
const FONT = params.get('font') ?? 'Inter, "Noto Sans SC", system-ui, sans-serif';
const SIZE = Number(params.get('size') ?? '96');
const WEIGHT = Number(params.get('weight') ?? '800');

// 高对比的背景：横竖硬边最容易看出玻璃与字形的错位。
const BACKGROUND = [
    'linear-gradient(115deg, #101820 0%, #101820 34%, #d94f2b 34%, #d94f2b 48%, #f2c14e 48%, #f2c14e 62%, #101820 62%, #101820 100%)',
    'repeating-linear-gradient(90deg, rgba(255,255,255,0.85) 0 3px, transparent 3px 17px)',
].join(', ');

const TEXTS = ['You got', 'young jumpy pig', 'hello world'];

const Probe: React.FC = () => {
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        root.querySelectorAll<HTMLElement>('[data-text-glass]').forEach(makeTextGlass);
    }, []);

    return (
        <div
            ref={rootRef}
            style={{ position: 'fixed', inset: 0, background: BACKGROUND, display: 'flex', flexDirection: 'column', gap: 6, padding: 16 }}
        >
            {TEXTS.map(text => (
                <div
                    key={text}
                    style={{
                        display: 'inline-block',
                        position: 'relative',
                        alignSelf: 'flex-start',
                        fontSize: `${SIZE}px`,
                        fontWeight: WEIGHT,
                        lineHeight: 1.22,
                        fontFamily: FONT,
                        color: 'rgba(255, 236, 210, 0.6)',
                        WebkitTextStroke: '2px rgba(35, 35, 35, 0.3)',
                    }}
                >
                    <span
                        data-text-glass=""
                        data-glass-fit="1"
                        data-glass-bend="0.08em"
                        data-glass-strength="1.1"
                        data-glass-blur="0"
                        data-glass-sat="240"
                        style={{ display: 'block', position: 'relative' }}
                    >
                        {text}
                    </span>
                </div>
            ))}
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'glassWordAlign',
    title: '文字玻璃 · 对齐台架',
    description: 'font=<字体栈> size=<px> weight=<数值>',
    Component: Probe,
};

export default definition;
