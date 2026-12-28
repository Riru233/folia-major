// src/components/modal/settings/kit/segmentedThumb.ts
// The segmented control's joystick geometry and feel, after thumbStretch.ts (Grid3D's nav thumb).
// The numbers and the pure shape rules sit apart from the hook that drives them so they can be
// checked on their own. The thumb is a separate lens over the track, sized in real width/height:
// never a CSS scale, so the glass keeps true corner radii and a true displacement map.

/** The option button's height in px; Segmented.tsx draws the same h-7 box. */
export const SEGMENT_OPTION_HEIGHT = 28;
/** Corner radius of the resting mark in px: half the option height, a full pill. */
export const SEGMENT_MARK_RADIUS = SEGMENT_OPTION_HEIGHT / 2;
/** Pressed / grown mark radius: large enough that the browser clamps it to a full pill at any box height. */
export const SEGMENT_MARK_FULL_RADIUS = 9999;

// ★ 配置位置：按住放大增量（px）。宽高各加这么多，按中心对称撑开；0 就是不放大。
export const SEGMENT_DRAG_GROW_PX = 14;

/** Below this speed (px/s) the thumb does not change shape; at the second it is fully stretched. */
export const SEGMENT_STRETCH_MIN_SPEED = 200;
export const SEGMENT_SPEED_FOR_FULL_STRETCH = 800;
/** The shape rises by a power curve between the two speeds, not in a straight line. */
export const SEGMENT_STRETCH_CURVE_POWER = 0.4;
/** Along-track stretch and cross-track squash at full speed. */
export const SEGMENT_STRETCH_ALONG = 0.18;
export const SEGMENT_STRETCH_CROSS = 0.14;

/** The spring that lets the shape trail the speed for a moment and overshoot a little. */
export const SEGMENT_STRETCH_SPRING = { stiffness: 480, damping: 21, mass: 0.9 } as const;
/** Weight of the last speed sample, and the shortest sample window worth reading. */
export const SEGMENT_SPEED_SMOOTHING = 0.12;
export const SEGMENT_SPEED_SAMPLE_MIN_MS = 8;
/** How long after the last movement the shape starts to return. */
export const SEGMENT_STRETCH_IDLE_MS = 90;
/** The shape returns over this long, on this curve. */
export const SEGMENT_STRETCH_RETURN_SECONDS = 0.3;
export const SEGMENT_STRETCH_RETURN_EASE = [0.16, 1, 0.3, 1] as const;

/** Smoothed horizontal speed (px/s, right positive) → stretch amount (-1 → 1), signed by travel direction. */
export const segmentStretchFromSpeed = (speed: number): number => {
    if (Number.isNaN(speed)) return 0;
    const magnitude = Math.abs(speed);
    if (magnitude <= SEGMENT_STRETCH_MIN_SPEED) return 0;
    const span = SEGMENT_SPEED_FOR_FULL_STRETCH - SEGMENT_STRETCH_MIN_SPEED;
    if (span <= 0) return speed < 0 ? -1 : 1;
    const normalized = (magnitude - SEGMENT_STRETCH_MIN_SPEED) / span;
    const amount = Math.min(1, normalized ** SEGMENT_STRETCH_CURVE_POWER);
    return speed < 0 ? -amount : amount;
};

/** Whether the thumb is pressed against an end of the track; `left` is already clamped, `max` is the travel. */
export const isSegmentThumbAtEdge = (left: number, max: number): boolean => (
    max <= 0.5 ? true : left <= 0.5 || left >= max - 0.5
);

/** The centred box of a thumb at `pos` with base size `base`, grown by `grow` and stretched by `amount`. */
export const segmentThumbBox = (pos: number, base: number, grow: number, amount: number): { left: number; size: number } => {
    const size = (base + grow) * (1 + amount * SEGMENT_STRETCH_ALONG);
    return { size, left: pos - (size - base) / 2 };
};
