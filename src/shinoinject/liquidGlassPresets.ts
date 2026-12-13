// src/shinoinject/liquidGlassPresets.ts
// 液态玻璃的预设表与出厂预设：预设数值只有这一份，出厂观感也只按预设 id 选
// （矩形玻璃 liquidglass.ts、文字玻璃 liquidglasstext.ts 都从这里取，别在各自的 global 里再写一份）。

/** 预设 id：设置面板按它高亮，效果图见 public/glass-presets/<id>.png。 */
export type LiquidGlassPresetId = 'frosted' | 'clear' | 'hazy' | 'eco';

export type LiquidGlassPreset = {
    id: LiquidGlassPresetId;
    strength: number;
    blur: number;
    /** 折射面距离：预设一律按像素定义，套用时单位也切回 px。 */
    bend: number;
    /** 玻璃厚度：取样深度 = 折射面距离 × 这个倍数。 */
    thickness: number;
    /** 需要扭曲滤镜才有意义，画不了位移图的平台不列出。 */
    needsDistortion: boolean;
};

// ★ 配置预设：改这里的数值即可；出厂的观感也从这里取（见下面的 LIQUID_GLASS_DEFAULT_PRESET_ID）。
export const LIQUID_GLASS_PRESETS: readonly LiquidGlassPreset[] = [
    // 毛玻璃与节能没有折射带，厚度用不到，跟通透一样写 5，套用完与出厂值一致。
    { id: 'frosted', strength: 0, blur: 12, bend: 0, thickness: 5, needsDistortion: false },
    { id: 'clear', strength: 2.5, blur: 1, bend: 10, thickness: 5, needsDistortion: true },
    // 朦胧流体：同样的折射面距离，往里多取一截内容，压扁得更厉害。
    { id: 'hazy', strength: 2.5, blur: 6, bend: 10, thickness: 8, needsDistortion: true },
    { id: 'eco', strength: 0, blur: 0, bend: 0, thickness: 5, needsDistortion: false },
];

// 出厂看设备：画得了位移图的（Windows 与 Apple 上的 Chromium）用通透液态玻璃；画不了的（Safari、
// iOS 上的浏览器）没有折射带，只有模糊，用毛玻璃。改出厂观感就是改这两个 id 指向的预设数值。
export const LIQUID_GLASS_DEFAULT_PRESET_ID = {
    distortion: 'clear',
    noDistortion: 'frosted',
} as const satisfies Record<'distortion' | 'noDistortion', LiquidGlassPresetId>;

/** 预设表里的那一项：表是本模块的常量，找不到只可能是 id 写错了。 */
export const liquidGlassPreset = (id: LiquidGlassPresetId): LiquidGlassPreset => {
    const preset = LIQUID_GLASS_PRESETS.find((candidate) => candidate.id === id);
    if (!preset) throw new Error(`[liquidGlassPresets] 预设表里没有 ${id}`);
    return preset;
};

/** 设备上的出厂预设：`distortionSupported` 传各模块的 LIQUID_GLASS_DISTORTION_SUPPORTED。 */
export const resolveDefaultLiquidGlassPreset = (distortionSupported: boolean): LiquidGlassPreset =>
    liquidGlassPreset(
        distortionSupported
            ? LIQUID_GLASS_DEFAULT_PRESET_ID.distortion
            : LIQUID_GLASS_DEFAULT_PRESET_ID.noDistortion,
    );
