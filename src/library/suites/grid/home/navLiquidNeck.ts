// src/library/suites/grid/home/navLiquidNeck.ts
// 「液态粘连」的几何：两颗圆头按钮（圆角 = 宽的一半，竖栏也是 40 宽、圆角 20，都是胶囊头）
// 之间画一条内凹的液桥。做法是求一个半径 ρ 的圆弧，同时与上下两端的圆相切——
// 相切保证细颈从按钮轮廓上「长」出来，不会在接缝处露出一条硬边。
//
// 坐标一律是相对整根浮动列的局部坐标（与 useNavLiquidBridge 量出来的一致）。
// 每颗按钮都带头尾两个半圆：上端圆心在上边往下 r 处，下端圆心在下边往上 r 处。

export interface LiquidNeckShape {
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
}

export interface LiquidNeck {
    /** 液桥元素自己的盒子（绝对定位，相对浮动列）。 */
    left: number;
    top: number;
    width: number;
    height: number;
    /** clip-path: path() 用的路径串，坐标相对液桥元素左上角。 */
    path: string;
}

/** 超过这个间距就不连：隔着这么远还连着像一根棍子，不像液滴。 */
const NECK_MAX_GAP = 16;
/** 两端已经叠在一起（按下放大时会这样）就不用画桥了，轮廓本来就连着。 */
const NECK_MIN_GAP = -4;
/** 液桥的圆弧半径相对间距的比例：越大脖子越粗（半径小到某个值时两条弧会在中轴上退化成尖点）。 */
const NECK_ARC_RATIO = 1.15;
const NECK_ARC_BASE = 0.8;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * 相邻两颗按钮之间的液桥。seed 用来让左右两侧的脖子粗细略有差别（纯对称的弧看着像制图，
 * 不像液体），取相邻项的下标即可，同一对按钮每次都推出同一条脖子，不会抖。
 */
export const buildLiquidNeck = (upper: LiquidNeckShape, lower: LiquidNeckShape, seed: number): LiquidNeck | null => {
    // 圆头半径 = 宽的一半：这四颗（圆钮 40、头像 38、竖栏 40 宽圆角 20）都满足。
    const radius = Math.min(upper.w, lower.w) / 2;
    const upperCenterX = upper.x + upper.w / 2;
    const lowerCenterX = lower.x + lower.w / 2;
    const upperCenterY = upper.y + upper.h - radius;
    const lowerCenterY = lower.y + radius;
    const gap = lowerCenterY - radius - (upperCenterY + radius);
    if (gap > NECK_MAX_GAP || gap < NECK_MIN_GAP) return null;

    const centerX = (upperCenterX + lowerCenterX) / 2;
    const centerY = (upperCenterY + lowerCenterY) / 2;
    // 上下圆心到中点的距离：求相切圆弧时要用。
    const halfSpan = (lowerCenterY - upperCenterY) / 2;
    if (halfSpan <= 0) return null;

    // 左右两侧用略不同的半径：右边比左边细一点，脖子就不是一条对称的沙漏。
    const jitter = ((seed * 37) % 7) / 100; // 0 ~ 0.06
    const arcLeft = gap * NECK_ARC_RATIO + NECK_ARC_BASE;
    const arcRight = arcLeft * (1 - jitter);

    const side = (arc: number, direction: -1 | 1) => {
        const reach = radius + arc;
        if (reach * reach <= halfSpan * halfSpan) return null;
        // 与上下两个圆都相切的圆弧：圆心到中点的高度差由勾股定理给出。
        const offsetX = Math.sqrt(reach * reach - halfSpan * halfSpan);
        const arcCenterX = centerX + direction * offsetX;
        // 切点 = 圆心朝圆弧圆心走一个半径。
        const tangent = (fromX: number, fromY: number) => {
            const dx = arcCenterX - fromX;
            const dy = centerY - fromY;
            const length = Math.hypot(dx, dy);
            if (length < 0.001) return null;
            return { x: fromX + (dx / length) * radius, y: fromY + (dy / length) * radius };
        };
        const top = tangent(upperCenterX, upperCenterY);
        const bottom = tangent(lowerCenterX, lowerCenterY);
        if (!top || !bottom) return null;
        return { top, bottom, arc };
    };

    const left = side(arcLeft, -1);
    const right = side(arcRight, 1);
    if (!left || !right) return null;

    // 液桥的盒子：横向留出按钮的宽度，纵向从上面那颗的下半圆到下面那颗的上半圆（各多探 2px，
    // 探进去的那点被按钮自己的玻璃盖住，接缝不会露线）。
    const halfWidth = Math.max(upper.w, lower.w) / 2 + 2;
    const leftEdge = centerX - halfWidth;
    const topEdge = upper.y + upper.h - radius - 2;
    const bottomEdge = lower.y + radius + 2;
    const width = halfWidth * 2;
    const height = bottomEdge - topEdge;
    if (width <= 0 || height <= 0) return null;

    const local = (point: { x: number; y: number }) => `${round(point.x - leftEdge)} ${round(point.y - topEdge)}`;
    // 两条弧都取 sweep 1（顺时针），走的都是朝向中轴的那半圈：腰最细的地方就落在中点。
    const path = [
        `M ${local(left.top)}`,
        `A ${round(left.arc)} ${round(left.arc)} 0 0 1 ${local(left.bottom)}`,
        `L ${local(right.bottom)}`,
        `A ${round(right.arc)} ${round(right.arc)} 0 0 1 ${local(right.top)}`,
        'Z',
    ].join(' ');

    return { left: round(leftEdge), top: round(topEdge), width: round(width), height: round(height), path };
};

/** 竖着一列里每相邻两颗之间能连的都连上。 */
export const buildLiquidNecks = (shapes: LiquidNeckShape[]): LiquidNeck[] => {
    if (shapes.length < 2) return [];
    const sorted = [...shapes].sort((a, b) => a.y - b.y);
    const necks: LiquidNeck[] = [];
    for (let index = 0; index < sorted.length - 1; index += 1) {
        const neck = buildLiquidNeck(sorted[index], sorted[index + 1], index + 1);
        if (neck) necks.push(neck);
    }
    return necks;
};
