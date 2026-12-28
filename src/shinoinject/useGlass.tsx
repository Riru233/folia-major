import { useLayoutEffect } from "react";
import { LIQUID_GLASS_DISABLED, installGlassJelly, installGlassLight, installGlassPress, installGlassRadialYield, installNoFilterStyle, isGlassSoftDisabled, makeGlass } from './liquidglass.ts';
import { makeTextGlass } from './liquidglasstext.ts';
import { useLiquidGlassSettingsStore } from '@/stores/useLiquidGlassSettingsStore';

// src/mods/useGlass.tsx
// React 侧的挂玻璃入口。渲染体里的 querySelectorAll 跑在本次 commit 之前，条件渲染的面板
// （工具面板、悬浮控制条、弹层）只能等别的组件碰巧重新渲染才被扫到，表现为「几秒后才出玻璃」。
// 挪进 useLayoutEffect：每次 commit 后、绘制前同步扫一遍，首帧就挂上；makeGlass 幂等，重复扫没有代价。
// makeTextGlass 同理：带 data-text-glass 的元素走文字玻璃（笔画内侧折射），固定扫这个标签，不吃 selector 覆盖。
// installGlassJelly 幂等：window 级拖拽果冻监听只装一次，带 data-glass-jelly 的玻璃才参与。
// installGlassLight 同理：window 级拖拽光效监听只装一次，带 data-glass-light 的元素才参与（不依赖 data-glass）。
// installGlassPress 同理：带 data-glass 的元素按下统一缩到 0.8、松手回弹，只装一次 window 级监听。
export const useGlass = (selector = "[data-glass]") => {
  useLayoutEffect(() => {
    // 节能 GPU / 安全模式先注入全局关滤镜的样式，再让下面的玻璃链路按各自开关收摊。
    installNoFilterStyle();
    // 安全模式也要扫 data-glass：makeGlass 在软禁用下只写强制的不透明底色，不挂滤镜。
    document.querySelectorAll<HTMLElement>(selector).forEach(makeGlass);
    if (LIQUID_GLASS_DISABLED) return;
    document.querySelectorAll<HTMLElement>("[data-text-glass]").forEach(makeTextGlass);
    installGlassJelly();
    installGlassLight();
    installGlassPress();
    if (!isGlassSoftDisabled()) installGlassRadialYield();
  });
  // 返回液态玻璃是否真的在起折射作用：折射强度 / 折射面距离 / 玻璃厚度任一为 0 时为 false。
  // 调用方据此把依附折射的效果一起收起（摇杆拖动时直接消失、不放大），玻璃本身退化成只有模糊 / 透明 / 饱和度。
  // 订阅 store 里那三个参数而不是读模块全局：滑杆调到 0 / 调回非 0 时调用方能立刻跟着切。
  return useLiquidGlassSettingsStore(state =>
    !LIQUID_GLASS_DISABLED && state.strength > 0 && state.bend > 0 && state.thickness > 0);
};

// 玻璃滤镜的注入容器：全应用只挂一份（App 根部），id 固定 filter-defs。
// liquidglass 的 getDefs 优先往这里塞 <filter>，别的代码也往这一处注入即可。
// 必须常驻——卸载会连同已建的 <filter> 一起摘掉，url(#lg-N) 悬空，玻璃整体消失。
export const GlassFilterDefs = () => (
  <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
    <defs id="filter-defs"></defs>
  </svg>
);
