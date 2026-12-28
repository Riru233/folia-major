import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/utils/glowBlurQuantizePlatform.test.ts
// Only Linux (every distribution) and Android read, default and apply the glow blur quantize switch.

const UBUNTU_UA = 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const FEDORA_UA = 'Mozilla/5.0 (X11; Fedora; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36';
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

const stubRuntime = (runtime: { electronPlatform?: string; userAgent?: string; stored?: string | null; }) => {
    vi.stubGlobal('window', runtime.electronPlatform ? { electron: { platform: runtime.electronPlatform } } : {});
    vi.stubGlobal('navigator', { userAgent: runtime.userAgent ?? '' });
    const stored = runtime.stored ?? null;
    vi.stubGlobal('localStorage', {
        getItem: () => stored,
        setItem: vi.fn(),
    });
};

const loadGlowBlurQuantize = async () => {
    vi.resetModules();
    return import('@/utils/glowBlurQuantize');
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('glow blur quantize platform gate', () => {
    const supported: Array<[string, { electronPlatform?: string; userAgent?: string; }]> = [
        ['Electron on Linux', { electronPlatform: 'linux' }],
        ['Electron on Android', { electronPlatform: 'android' }],
        ['browser on Ubuntu Linux', { userAgent: UBUNTU_UA }],
        ['browser on Fedora Linux', { userAgent: FEDORA_UA }],
        ['Android browser', { userAgent: ANDROID_UA }],
    ];

    it.each(supported)('is on by default on %s', async (_name, runtime) => {
        stubRuntime(runtime);
        const mod = await loadGlowBlurQuantize();
        expect(mod.isGlowBlurQuantizeSupported()).toBe(true);
        expect(mod.readStoredGlowBlurQuantize()).toBe(true);
        expect(mod.isGlowBlurQuantized()).toBe(true);
        expect(mod.quantizeShadowBlur(19.6)).toBe(20);
    });

    it('keeps a stored false on a supported platform', async () => {
        stubRuntime({ userAgent: ANDROID_UA, stored: 'false' });
        const mod = await loadGlowBlurQuantize();
        expect(mod.readStoredGlowBlurQuantize()).toBe(false);
        expect(mod.isGlowBlurQuantized()).toBe(false);
        mod.setGlowBlurQuantized(true);
        expect(mod.isGlowBlurQuantized()).toBe(true);
    });

    const unsupported: Array<[string, { electronPlatform?: string; userAgent?: string; }]> = [
        ['Electron on Windows', { electronPlatform: 'win32', userAgent: UBUNTU_UA }],
        ['Electron on macOS', { electronPlatform: 'darwin' }],
        ['Windows browser', { userAgent: WINDOWS_UA }],
        ['macOS browser', { userAgent: MAC_UA }],
        ['iOS browser', { userAgent: IOS_UA }],
    ];

    it.each(unsupported)('stays off and ignores stored true on %s', async (_name, runtime) => {
        stubRuntime({ ...runtime, stored: 'true' });
        const mod = await loadGlowBlurQuantize();
        expect(mod.isGlowBlurQuantizeSupported()).toBe(false);
        expect(mod.readStoredGlowBlurQuantize()).toBe(false);
        expect(mod.isGlowBlurQuantized()).toBe(false);
        mod.setGlowBlurQuantized(true);
        expect(mod.isGlowBlurQuantized()).toBe(false);
        expect(mod.quantizeShadowBlur(19.6)).toBe(19.6);
    });
});
