// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/hooks/bottomLayoutTracking.test.ts
// Electron 桌面端（Dev 的 dev:electron 与打包后的 Windows / macOS / Linux）不管窗口多窄都停在桌面档：
// 浮动播放器是原封不动的桌面宽屏档，窄窗口只让「正在播放」卡片改成单行贴在胶囊上方
// （AppOverlays 的 pcCardAboveBar）。浏览器构建仍按窗口宽度进紧凑档，移动模拟则强制紧凑档。

const setPlatform = (platform?: string) => {
    const host = window as unknown as { electron?: { platform: string } };
    if (platform) host.electron = { platform };
    else delete host.electron;
};

const setViewportWidth = (width: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
};

const mountTracking = async (platform?: string, width = 700) => {
    setPlatform(platform);
    setViewportWidth(width);
    vi.resetModules();
    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { useBottomLayoutTracking } = await import('@/hooks/useBottomLayoutTracking');
    const { useBottomDockStore } = await import('@/stores/useBottomDockStore');
    const { useDeviceSimulationStore } = await import('@/stores/useDeviceSimulationStore');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const Harness = () => {
        useBottomLayoutTracking();
        return null;
    };
    const root = createRoot(host);
    await React.act(async () => {
        root.render(React.createElement(Harness));
    });
    return {
        act: React.act,
        layout: () => useBottomDockStore.getState().layout,
        device: () => useDeviceSimulationStore.getState().device,
        toggleDevice: (device: 'pc' | 'mobile') => useDeviceSimulationStore.getState().toggleDevice(device),
        unmount: async () => {
            await React.act(async () => root.unmount());
            host.remove();
        },
    };
};

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('bottom layout tracking on a desktop build', () => {
    let mounted: Awaited<ReturnType<typeof mountTracking>> | null = null;

    afterEach(async () => {
        await mounted?.unmount();
        mounted = null;
        setPlatform();
        vi.resetModules();
    });

    it.each(['win32', 'darwin', 'linux'])('stays on the desktop layout at 700px in a %s build', async platform => {
        mounted = await mountTracking(platform);
        expect(mounted.device()).toBe('pc');
        expect(mounted.layout()).toBe('desktop');
    });

    it('stays on the desktop layout at 1440px too', async () => {
        mounted = await mountTracking('win32', 1440);
        expect(mounted.layout()).toBe('desktop');
    });

    it('still previews the mobile compact layout when the simulation is switched', async () => {
        mounted = await mountTracking('win32');
        await mounted.act(async () => mounted!.toggleDevice('mobile'));
        expect(mounted.layout()).toBe('compact');
    });
});

describe('bottom layout tracking in a browser build', () => {
    let mounted: Awaited<ReturnType<typeof mountTracking>> | null = null;

    afterEach(async () => {
        await mounted?.unmount();
        mounted = null;
        setPlatform();
        vi.resetModules();
    });

    it('follows the window width below the compact threshold', async () => {
        mounted = await mountTracking(undefined, 700);
        expect(mounted.device()).toBe('off');
        expect(mounted.layout()).toBe('compact');
    });

    it('follows the window width above the compact threshold', async () => {
        mounted = await mountTracking(undefined, 1440);
        expect(mounted.layout()).toBe('desktop');
    });
});
