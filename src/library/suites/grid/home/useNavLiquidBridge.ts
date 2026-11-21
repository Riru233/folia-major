import { useEffect, useState } from 'react';

// src/library/suites/grid/home/useNavLiquidBridge.ts
// 浮动竖栏的「液态粘连」几何：把栏内每颗带 data-glass-jelly 的按钮量成盒子（相对容器坐标），
// 交给 mask 里的 goo 滤镜去融合成一条液态玻璃的桥。
// 量尺只在容器尺寸变化、指针进出（平台切换胶囊会伸缩）、按下 / 松开（果冻放大）之后的一小段
// 时间里跑（SETTLE_MS）：设置按钮的弹性滑动就发生在那段时间，静止时一帧都不跑。
// 只在几何真的变了才 setState（0.2px 以内视作没动），避免每帧重渲染这一块。

export interface LiquidBridgeShape {
    x: number;
    y: number;
    w: number;
    h: number;
    /** 圆角（已按短边的一半夹过）：border-radius: 9999px 的 40px 圆钮在这里是 20。 */
    r: number;
}

export interface LiquidBridgeGeometry {
    width: number;
    height: number;
    shapes: LiquidBridgeShape[];
}

const SETTLE_MS = 900;
const MOVE_EPSILON = 0.2;

const round = (value: number) => Math.round(value * 10) / 10;

const sameShapes = (a: LiquidBridgeShape[], b: LiquidBridgeShape[]) => {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
        const left = a[index];
        const right = b[index];
        if (
            Math.abs(left.x - right.x) > MOVE_EPSILON ||
            Math.abs(left.y - right.y) > MOVE_EPSILON ||
            Math.abs(left.w - right.w) > MOVE_EPSILON ||
            Math.abs(left.h - right.h) > MOVE_EPSILON ||
            Math.abs(left.r - right.r) > MOVE_EPSILON
        ) {
            return false;
        }
    }
    return true;
};

export const useNavLiquidBridge = (containerRef: React.RefObject<HTMLDivElement | null>): LiquidBridgeGeometry => {
    const [geometry, setGeometry] = useState<LiquidBridgeGeometry>({ width: 0, height: 0, shapes: [] });

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        let frame = 0;
        // 跟量窗口的截止时刻：过了就不再逐帧量，等下一次性事件再踢起来。
        let deadline = 0;

        const measure = () => {
            const box = container.getBoundingClientRect();
            const shapes: LiquidBridgeShape[] = [];
            container.querySelectorAll<HTMLElement>('[data-glass-jelly]').forEach(element => {
                const rect = element.getBoundingClientRect();
                // 还没排版 / 被收起（宽高为 0）的项不参与融合。
                if (rect.width < 4 || rect.height < 4) return;
                const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
                shapes.push({
                    x: round(rect.left - box.left),
                    y: round(rect.top - box.top),
                    w: round(rect.width),
                    h: round(rect.height),
                    r: round(Math.min(radius, rect.width / 2, rect.height / 2)),
                });
            });
            const width = round(box.width);
            const height = round(box.height);
            setGeometry(previous => (
                previous.width === width && previous.height === height && sameShapes(previous.shapes, shapes)
                    ? previous
                    : { width, height, shapes }
            ));
        };

        const tick = () => {
            frame = 0;
            measure();
            if (performance.now() < deadline) frame = requestAnimationFrame(tick);
        };
        const kick = () => {
            deadline = performance.now() + SETTLE_MS;
            if (!frame) frame = requestAnimationFrame(tick);
        };

        kick();
        const observer = new ResizeObserver(kick);
        observer.observe(container);
        window.addEventListener('resize', kick);
        // 平台切换胶囊悬停会伸缩、按下去果冻会放大：盒子变了，桥也要跟着重画。
        container.addEventListener('pointerenter', kick);
        container.addEventListener('pointerdown', kick);
        container.addEventListener('pointerup', kick);
        // 首屏字体 / 矮栏补位落定后可能还会挪一次。
        const late = window.setTimeout(kick, 400);

        return () => {
            if (frame) cancelAnimationFrame(frame);
            window.clearTimeout(late);
            observer.disconnect();
            window.removeEventListener('resize', kick);
            container.removeEventListener('pointerenter', kick);
            container.removeEventListener('pointerdown', kick);
            container.removeEventListener('pointerup', kick);
        };
    }, [containerRef]);

    return geometry;
};
