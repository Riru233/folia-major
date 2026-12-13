import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/stores/deviceSimulationDefault.test.ts
// Dev 的 dev:electron 与打包后的 Windows / macOS / Linux 统一从 PC 档起（浮动播放器永远是桌面宽屏档，
// 窗口缩窄不掉成移动端窄胶囊）；浏览器构建没有 window.electron，仍从 off 起、按窗口宽度决定档位。
// 面板上的「PC」按钮因此在这两种环境里默认就是选中态，点一下才回到跟随窗口。

describe('device simulation default', () => {
    const loadDevice = async (platform?: string) => {
        vi.stubGlobal('window', platform ? { electron: { platform } } : {});
        const { useDeviceSimulationStore } = await import('@/stores/useDeviceSimulationStore');
        return useDeviceSimulationStore.getState().device;
    };

    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.resetModules();
    });

    it.each(['win32', 'darwin', 'linux'])('starts on the PC layout in a %s Electron build', async platform => {
        expect(await loadDevice(platform)).toBe('pc');
    });

    it('follows the window width in a browser build', async () => {
        expect(await loadDevice()).toBe('off');
    });

    it('does not read an unknown platform as a desktop app', async () => {
        expect(await loadDevice('freebsd')).toBe('off');
    });

    it('keeps the mobile simulation available on the desktop', async () => {
        vi.stubGlobal('window', { electron: { platform: 'win32' } });
        const { useDeviceSimulationStore } = await import('@/stores/useDeviceSimulationStore');
        useDeviceSimulationStore.getState().toggleDevice('mobile');
        expect(useDeviceSimulationStore.getState().device).toBe('mobile');
        useDeviceSimulationStore.getState().toggleDevice('mobile');
        expect(useDeviceSimulationStore.getState().device).toBe('off');
    });
});
