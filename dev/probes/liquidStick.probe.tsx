import React, { useEffect, useRef } from 'react';
import { useGlass } from '../../src/shinoinject/useGlass';
import { setLiquidGlassStickEnabled, setLiquidStickParams } from '../../src/shinoinject/liquidStick';
import type { ProbeDefinition } from './definition';

// dev/probes/liquidStick.probe.tsx
// 液态粘连的台架：一颗固定的玻璃 + 一颗可拖的玻璃 + 一条每一帧都在动的背景。
// 拖动那颗靠近固定那颗时两者该连成一片（颈、折射带、合并后的描边），拉开时断开且两颗各自恢复原样。
// 两颗的描边故意分开写：拖的那颗用内联 outline，固定那颗用 CSS 类，回来时两条都要回到原位。
// 触发范围可以调：`?attach=24&detach=36` 覆盖开始粘连 / 松开的间距（px）。

const search = new URLSearchParams(window.location.search);
const numberParam = (key: string) => (search.has(key) ? Number(search.get(key)) : Number.NaN);
const ATTACH_PARAM = numberParam('attach');
const DETACH_PARAM = numberParam('detach');

/** 玻璃的底色与阴影按应用里的取值来，方便把探针截图和真实界面直接比。 */
const GLASS_STYLE: React.CSSProperties = {
    backgroundColor: 'rgba(215,215,215,0.42)',
    boxShadow: '0px 8px 16px rgba(40,40,40,0.2)',
    border: 'none',
    padding: 0,
    cursor: 'grab',
    touchAction: 'none',
    userSelect: 'none',
};

const TARGET_TOP = 120;
const SOURCE_TOP = 330;
const COLUMN_LEFT = 300;

const LiquidStickProbe: React.FC = () => {
    useGlass();
    const stageRef = useRef<HTMLDivElement | null>(null);
    const sourceRef = useRef<HTMLButtonElement | null>(null);
    const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);

    // 探针默认把粘连打开：应用里它跟着流体玻璃一起开关，这里没有那层设置。
    useEffect(() => {
        setLiquidGlassStickEnabled(true);
        if (Number.isFinite(ATTACH_PARAM) || Number.isFinite(DETACH_PARAM)) {
            setLiquidStickParams({
                ...(Number.isFinite(ATTACH_PARAM) ? { attach: ATTACH_PARAM } : {}),
                ...(Number.isFinite(DETACH_PARAM) ? { detach: DETACH_PARAM } : {}),
            });
        }
    }, []);

    // 拖动直接写 style.left/top：不进 React 更新路径，拖起来才跟手（真实界面里的浮层也是这么写的）。
    const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
        const element = event.currentTarget;
        const rect = element.getBoundingClientRect();
        dragRef.current = {
            pointerId: event.pointerId,
            offsetX: event.clientX - rect.left,
            offsetY: event.clientY - rect.top,
        };
        element.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const element = event.currentTarget;
        const stage = stageRef.current;
        if (!stage) return;
        const frame = stage.getBoundingClientRect();
        element.style.left = `${event.clientX - frame.left - drag.offsetX}px`;
        element.style.top = `${event.clientY - frame.top - drag.offsetY}px`;
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
    };

    return (
        <div
            ref={stageRef}
            data-testid="stick-stage"
            className="relative h-screen w-screen overflow-hidden"
            style={{
                // 背景要有颜色和细节，玻璃的模糊与折射才看得出来；纯色底上两者是一样的。
                backgroundImage:
                    'radial-gradient(circle at 20% 10%, rgba(255,150,170,0.55), transparent 45%),'
                    + 'radial-gradient(circle at 80% 30%, rgba(120,180,255,0.55), transparent 45%),'
                    + 'linear-gradient(160deg, #1f2430 0%, #39415a 55%, #59617e 100%)',
            }}
        >
            <style>{'.probe-css-outline { outline: 2px dashed rgb(0, 128, 0); }'}</style>

            {/* 固定的一颗：描边来自 CSS 类，断开后要回到 dashed 2px 绿。 */}
            <button
                type="button"
                data-testid="stick-target"
                data-glass
                data-glass-jelly
                aria-label="target glass"
                className="probe-css-outline absolute h-10 w-10 rounded-full"
                style={{ ...GLASS_STYLE, left: COLUMN_LEFT, top: TARGET_TOP, cursor: 'default' }}
            />

            {/* 拖的一颗：描边写在内联 style 里，断开后要逐字写回同一串。 */}
            <button
                type="button"
                ref={sourceRef}
                data-testid="stick-source"
                data-glass
                data-glass-jelly
                aria-label="draggable glass"
                className="absolute h-10 w-10 rounded-full"
                style={{ ...GLASS_STYLE, left: COLUMN_LEFT, top: SOURCE_TOP, outline: '2px solid rgb(200, 30, 30)' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
            />
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'liquidStick',
    title: '液态粘连',
    description: '拖动红色的玻璃靠近绿色的那颗：连接处长出液桥、折射带沿合并轮廓走；拉开后两颗恢复原样（含 outline）。',
    Component: LiquidStickProbe,
};

export default probe;
