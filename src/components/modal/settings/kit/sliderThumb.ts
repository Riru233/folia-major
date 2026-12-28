// src/components/modal/settings/kit/sliderThumb.ts
// The slider thumb's box and the press grow it gets under liquid glass. The numbers sit apart from
// Slider.tsx so they can be checked on their own (like toggleThumb.ts / segmentedThumb.ts).

/** The thumb's side in px; Slider.tsx draws the native range thumb at the same size. */
export const SLIDER_THUMB_SIZE = 16;

// ★ 配置位置：按下放大增量（px）。宽高各加这么多，按中心对称撑开；0 就是不放大。
export const SLIDER_THUMB_PRESS_GROW_PX = 12;