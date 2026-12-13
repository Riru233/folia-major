import { create } from 'zustand';
import { isDesktopApp } from '../utils/platform';

// src/stores/useDeviceSimulationStore.ts
// Dev 浮层里的「设备模拟」：强制把底部布局当成 PC 或移动档，用来看窄窗口下才会出现的紧凑布局，
// 不用真的去缩窗口。只影响档位判定，不改视口尺寸；刷新就回到上面的初始值。
//
// 初始值看是不是 Electron 桌面端（Dev 的 dev:electron，以及打包后的 Windows / macOS / Linux）：
// 那两种环境统一按 PC 档起，浮动播放器始终是桌面宽屏档，窗口缩窄也不会掉成移动端窄胶囊——
// 窄窗口只是把「正在播放」卡片改成单行贴在胶囊上方（见 AppOverlays 的 pcCardAboveBar）。
// 想在桌面端预览移动档，点 Dev 浮层里的「移动」；浏览器里默认仍是 off，按窗口宽度走。
export type DeviceSimulation = 'off' | 'pc' | 'mobile';

const initialDevice: DeviceSimulation = isDesktopApp() ? 'pc' : 'off';

type DeviceSimulationState = {
    device: DeviceSimulation;
    /** 再点一次当前项就回到跟随窗口（off）。 */
    toggleDevice: (device: Exclude<DeviceSimulation, 'off'>) => void;
};

export const useDeviceSimulationStore = create<DeviceSimulationState>(set => ({
    device: initialDevice,
    toggleDevice: device => set(state => ({ device: state.device === device ? 'off' : device })),
}));
