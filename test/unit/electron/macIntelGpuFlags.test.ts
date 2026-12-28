import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// test/unit/electron/macIntelGpuFlags.test.ts
// Intel Macs use OpenGL on Sonoma/Sequoia to dodge the ANGLE/Metal slowdown, but force Metal from
// macOS 26 on: Chromium dropped the Mac OpenGL backend, so --use-angle=gl lands on the software
// Apple Software Renderer and WebGL context creation fails.

const require = createRequire(import.meta.url);
const { macIntelGpuFlags } = require('../../../electron/macIntelGpuFlags.cjs') as {
    macIntelGpuFlags: (input: { platform: string; arch: string; systemVersion: string | null }) => [string, string?][];
};

const flags = (platform: string, arch: string, systemVersion: string | null) =>
    macIntelGpuFlags({ platform, arch, systemVersion });

const withAngle = (angle: string): [string, string?][] => [
    ['ignore-gpu-blocklist'],
    ['use-angle', angle],
    ['enable-gpu-rasterization'],
];

describe('macIntelGpuFlags', () => {
    it('forces OpenGL on Intel Macs on Sonoma and Sequoia', () => {
        expect(flags('darwin', 'x64', '14.0.0')).toEqual(withAngle('gl'));
        expect(flags('darwin', 'x64', '15.3.1')).toEqual(withAngle('gl'));
    });

    it('forces Metal on macOS 26 and later', () => {
        expect(flags('darwin', 'x64', '26.0.0')).toEqual(withAngle('metal'));
        expect(flags('darwin', 'x64', '26.1')).toEqual(withAngle('metal'));
        expect(flags('darwin', 'x64', '27.0.0')).toEqual(withAngle('metal'));
    });

    it('leaves older macOS and an unknown version on the default backend', () => {
        expect(flags('darwin', 'x64', '13.6.0')).toEqual([]);
        expect(flags('darwin', 'x64', null)).toEqual([]);
    });

    it('does nothing off macOS or on Apple Silicon', () => {
        expect(flags('win32', 'x64', '15.0.0')).toEqual([]);
        expect(flags('linux', 'x64', '15.0.0')).toEqual([]);
        expect(flags('darwin', 'arm64', '15.0.0')).toEqual([]);
        expect(flags('darwin', 'arm64', '26.0.0')).toEqual([]);
    });
});
