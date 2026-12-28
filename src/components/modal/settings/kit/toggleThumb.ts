// src/components/modal/settings/kit/toggleThumb.ts
// The switch thumb's box and the squash-and-stretch it gets while dragged. The numbers and the
// rules sit apart from the hook that drives them so they can be checked on their own. The feel
// copies the Grid3D navigation thumb (src/library/suites/grid/home/thumbStretch.ts): the same
// speed curve and spring, on a smaller box.

/** The switch's box in px. Toggle.tsx draws the same box. */
export const TRACK_WIDTH = 40;
export const TRACK_HEIGHT = 24;
export const THUMB_SIZE = 18;
const INSET = 3;

/** Where the thumb's left edge rests: off at the left, on at the right. */
export const THUMB_OFF_LEFT = INSET;
export const THUMB_ON_LEFT = TRACK_WIDTH - INSET - THUMB_SIZE;

// ★ 配置位置：按下放大倍数。
// 只改这一个数；宽高按中心对称撑开，速度形变再乘在放大后的盒子上。
export const PRESS_GROW_RATIO = 2;
/** How much wider and taller the thumb gets while pressed: the original size × (ratio − 1), about its centre. */
export const PRESS_GROW_PX = THUMB_SIZE * (PRESS_GROW_RATIO - 1);

/** The thumb's left edge under a pointer at `localX` (the track's own coordinates), kept inside its travel. */
export const thumbLeftForPointer = (localX: number): number => {
    const left = localX - THUMB_SIZE / 2;
    return Math.max(THUMB_OFF_LEFT, Math.min(THUMB_ON_LEFT, left));
};

/** The side a release lands on: past the middle of the travel is the other side. */
export const isOnSide = (left: number): boolean => left > (THUMB_OFF_LEFT + THUMB_ON_LEFT) / 2;

/** Whether the thumb is pressed against either end of its travel. */
export const isThumbAtEdge = (left: number): boolean => (
    left <= THUMB_OFF_LEFT + 0.5 || left >= THUMB_ON_LEFT - 0.5
);

/** How far the stretch can go: the width grows and the height shrinks by this share at full speed. */
export const STRETCH_X = 0.3;
export const STRETCH_Y = 0.3;

/** Below this speed (px/s) the thumb does not change shape; at the second it is fully stretched. */
export const STRETCH_MIN_SPEED = 200;
export const SPEED_FOR_FULL_STRETCH = 800;
/** The shape rises by a power curve between the two speeds, not in a straight line. */
export const STRETCH_CURVE_POWER = 0.4;

/** The spring that lets the shape trail the speed for a moment and overshoot a little. */
export const STRETCH_SPRING = { stiffness: 480, damping: 21, mass: 0.9 } as const;

/** Weight of the last speed sample, and the shortest sample window worth reading. */
export const SPEED_SMOOTHING = 0.12;
export const SPEED_SAMPLE_MIN_MS = 8;
/** How long after the last movement the shape starts to return. */
export const STRETCH_IDLE_MS = 90;
/** The shape returns over this long, on this curve. */
export const STRETCH_RETURN_SECONDS = 0.3;
export const STRETCH_RETURN_EASE = [0.16, 1, 0.3, 1] as const;

/** Smoothed horizontal speed (px/s, right positive) → stretch amount (-1 → 1), signed by the direction of travel. */
export const stretchAmountFromSpeed = (speed: number) => {
    if (Number.isNaN(speed)) return 0;
    const magnitude = Math.abs(speed);
    if (magnitude <= STRETCH_MIN_SPEED) return 0;
    const span = SPEED_FOR_FULL_STRETCH - STRETCH_MIN_SPEED;
    if (span <= 0) return speed < 0 ? -1 : 1;
    const normalized = (magnitude - STRETCH_MIN_SPEED) / span;
    const amount = Math.min(1, normalized ** STRETCH_CURVE_POWER);
    return speed < 0 ? -amount : amount;
};

/** Stretch while a pointer drags the thumb: the magnitude comes from speed, the sign from whether it is at an end. */
export const stretchAmountForDrag = (speed: number, atEdge: boolean) => {
    const amount = Math.abs(stretchAmountFromSpeed(speed));
    if (amount === 0) return 0;
    return atEdge ? -amount : amount;
};
