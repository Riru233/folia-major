import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// test/unit/electron/macIntelGpuFlags.test.ts
// Intel Macs only need the OpenGL workaround on Sonoma/Sequoia; macOS 26 renders on the default
// Metal backend, where forcing OpenGL is the source of the lag.

const require = createRequire(import.meta.url);
const { macIntelGpuFlags } = require('../../../electron/macIntelGpuFlags.cjs') as {
    macIntelGpuFlags: (input: { platform: string; arch: string; systemVersion: string | null }) => [string, string?][];
};

const flags = (platform: string, arch: string, systemVersion: string | null) =>
    macIntelGpuFlags({ platform, arch, systemVersion });

const workaround: [string, string?][] = [
    ['ignore-gpu-blocklist'],
    ['use-angle', 'gl'],
    ['enable-gpu-rasterization'],
];

describe('macIntelGpuFlags', () => {
    it('applies the workaround on Intel Macs on Sonoma and Sequoia', () => {
        expect(flags('darwin', 'x64', '14.0.0')).toEqual(workaround);
        expect(flags('darwin', 'x64', '15.3.1')).toEqual(workaround);
    });

    it('leaves macOS 26 on the default backend', () => {
        expect(flags('darwin', 'x64', '26.0.0')).toEqual([]);
        expect(flags('darwin', 'x64', '26.1')).toEqual([]);
        expect(flags('darwin', 'x64', '27.0.0')).toEqual([]);
    });

    it('leaves older macOS and an unknown version on the default backend', () => {
        expect(flags('darwin', 'x64', '13.6.0')).toEqual([]);
        expect(flags('darwin', 'x64', null)).toEqual([]);
    });

    it('does nothing off macOS or on Apple Silicon', () => {
        expect(flags('win32', 'x64', '15.0.0')).toEqual([]);
        expect(flags('linux', 'x64', '15.0.0')).toEqual([]);
        expect(flags('darwin', 'arm64', '15.0.0')).toEqual([]);
    });
});
