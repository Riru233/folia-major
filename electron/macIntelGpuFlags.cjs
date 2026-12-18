// electron/macIntelGpuFlags.cjs
// Which Chromium GPU switches an Intel Mac needs. The ANGLE-on-Metal rendering slowdown this
// works around was a Chromium bug limited to macOS Sonoma (14) and Sequoia (15). From macOS 26
// Tahoe Apple removed AGL and Chromium's Metal path no longer has the bug, so forcing the old
// --use-angle=gl (OpenGL) backend there drops the app to a slower, deprecated path.

/** macOS major versions where the ANGLE/Metal slowdown exists and OpenGL is still the fix. */
const AFFECTED_MACOS_MAJORS = ['14', '15'];

/**
 * The Chromium switches to add for this machine, as [name, value?] pairs. Only Intel Macs on
 * Sonoma/Sequoia get the workaround; every other machine renders on Chromium's default backend.
 */
function macIntelGpuFlags({ platform, arch, systemVersion }) {
    if (platform !== 'darwin' || arch !== 'x64') return [];
    const major = String(systemVersion).split('.')[0];
    if (!AFFECTED_MACOS_MAJORS.includes(major)) return [];
    return [
        ['ignore-gpu-blocklist'],
        ['use-angle', 'gl'],
        ['enable-gpu-rasterization'],
    ];
}

module.exports = { macIntelGpuFlags };
