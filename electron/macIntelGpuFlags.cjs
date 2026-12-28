// electron/macIntelGpuFlags.cjs
// Which Chromium GPU switches an Intel Mac needs. On macOS Sonoma (14) and Sequoia (15), ANGLE on
// Metal had a Chromium rendering-performance bug, so --use-angle=gl (OpenGL) was the workaround.
// From macOS 26 Tahoe Apple removed AGL and Chromium dropped the Mac OpenGL backend entirely:
// --use-angle=gl then falls back to the software "Apple Software Renderer", where WebGL context
// creation fails ("BindToCurrentSequence failed"). Those versions must force --use-angle=metal,
// with --ignore-gpu-blocklist so a blocklisted Intel/AMD GPU still gets hardware Metal.

/** macOS major versions where the ANGLE/Metal slowdown exists and OpenGL is still the fix. */
const OPEN_GL_MAJORS = ['14', '15'];

/**
 * The Chromium switches to add for this machine, as [name, value?] pairs. Only Intel Macs get an
 * explicit ANGLE backend: Sonoma/Sequoia use OpenGL, macOS 26 and later use Metal, every other
 * machine renders on Chromium's default backend.
 */
function macIntelGpuFlags({ platform, arch, systemVersion }) {
    if (platform !== 'darwin' || arch !== 'x64') return [];
    const major = String(systemVersion).split('.')[0];
    if (!/^\d+$/.test(major)) return [];
    let angle;
    if (OPEN_GL_MAJORS.includes(major)) angle = 'gl';
    else if (Number(major) >= 26) angle = 'metal';
    else return [];
    return [
        ['ignore-gpu-blocklist'],
        ['use-angle', angle],
        ['enable-gpu-rasterization'],
    ];
}

module.exports = { macIntelGpuFlags };
