import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { builtModsMismatch, bundledSourcesConfig } from '../../../build/bundledSources.mjs';
import { webSourceIds, webSourcesModuleCode } from '../../../dev/sources/webSourcePlugin.mjs';
import { hostRequiredPackages, packageExclusionPattern, sourceDeclaredPackages, upstreamPackageExclusions } from '../../../dev/sources/packaging.mjs';

// test/unit/sources/sourcePackaging.test.ts
// The built-in sources in the installer (Folium 2.0 plan §6.2, packaging): each source carries its upstream libraries,
// so app.asar leaves them out (build/bundledSources.mjs, the parent electron-builder config, from
// dev/sources/packaging.mjs), while the root package.json keeps them as dependencies, pinned to the same version as the
// source declares (sources:build takes them from the root node_modules; the QQ entries of Vercel and Cloudflare use one).

const ROOT = path.resolve(__dirname, '../../..');
const rootPackage = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
    build: { extends?: string; files: string[] };
};

describe('the built-in sources in app.asar', () => {
    it('reads the packages the host\'s main-process code requires', () => {
        const required = hostRequiredPackages(ROOT);
        expect(required).toEqual(expect.arrayContaining(['electron-store', 'ws']));
        expect(required).not.toContain('electron');
        expect(required).not.toContain('fs');
    });

    it('leaves every upstream library a source carries out of app.asar, with what only they use', () => {
        const excluded = upstreamPackageExclusions({ root: ROOT });
        const carried = [...sourceDeclaredPackages(ROOT).entries()]
            .filter(([, owners]) => owners.every((owner: { mode: string }) => owner.mode !== 'native'))
            .map(([name]) => name)
            .filter(name => name !== 'ws');
        // QQ Music and KuGou are the two built-in sources; each carries its own upstream library.
        expect(carried.length).toBeGreaterThan(1);
        expect(excluded).toEqual(expect.arrayContaining(carried));
        // The host uses these: the host's stage API requires ws, and the rest are the app's own.
        for (const kept of ['ws', 'axios', 'electron-store', 'koffi', 'music-metadata']) expect(excluded).not.toContain(kept);
    });

    it('leaves out the native part of a source, which no built-in source ships any more', () => {
        // Apple Music and Spotify are external rows now: no built-in source declares a native part, so nothing of the
        // app's is kept for one. The package stays in the app as a host dependency (it is not excluded either).
        const native = '@lox-audioserver/node-librespot';
        expect(sourceDeclaredPackages(ROOT).has(native)).toBe(false);
        expect(upstreamPackageExclusions({ root: ROOT })).not.toContain(native);
        expect(upstreamPackageExclusions({ root: ROOT, keepNative: () => false })).not.toContain(native);
    });

    it('writes the exclusions as files patterns of the parent config package.json extends', () => {
        expect(rootPackage.build.extends).toBe('file:build/bundledSources.mjs');
        const { files } = bundledSourcesConfig({ root: ROOT, bundled: undefined });
        expect(files).toContain(packageExclusionPattern('kugoumusicapi'));
        expect(files.every(pattern => pattern.startsWith('!**/node_modules/'))).toBe(true);
        expect(packageExclusionPattern('@scope/name')).toBe('!**/node_modules/@scope/name{,/**/*}');
    });

    it('keeps each upstream library in the root dependencies, pinned as its source pins it', () => {
        // A package the host itself uses (ws) is the host's dependency, under the host's own range.
        const hostOwn = new Set(hostRequiredPackages(ROOT));
        for (const [name, owners] of sourceDeclaredPackages(ROOT)) {
            if (hostOwn.has(name)) continue;
            for (const { sourceId } of owners) {
                const pinned = (JSON.parse(fs.readFileSync(path.join(ROOT, 'sources', sourceId, 'package.json'), 'utf8')) as {
                    dependencies: Record<string, string>;
                }).dependencies[name];
                const atRoot = rootPackage.dependencies[name]
                    ?? (JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { optionalDependencies: Record<string, string> }).optionalDependencies[name];
                expect(atRoot, `${name} (sources/${sourceId})`).toBe(pinned);
            }
        }
    });
});

// FOLIA_BUNDLED_SOURCES (plan §6.2, §8, §11 the compliance plan): what an installer and the web build carry.
describe('FOLIA_BUNDLED_SOURCES', () => {
    // Only QQ Music and KuGou are built in (2026-12); every other row of the trusted table is external or retired.
    const all = ['kugou', 'qq'];

    it('carries every source without it: every dist-mods folder and the declaration', () => {
        const config = bundledSourcesConfig({ root: ROOT, bundled: undefined });
        expect([...config.extraMetadata.foliaBundledSources].sort()).toEqual([...all].sort());
        expect(config.extraResources.map((entry: { to: string }) => entry.to).sort()).toEqual(all.map(id => `builtin-mods/${id}`).sort());
        expect(config.extraResources[0]?.filter).toEqual(['**/*', '!**/*.tmp']);
        expect(config.win.extraResources).toEqual([]);
        expect(config.mac.extraResources).toEqual([]);
    });

    it('carries none for an empty one: no folder, an empty declaration, no native part', () => {
        const config = bundledSourcesConfig({ root: ROOT, bundled: '' });
        expect(config.extraMetadata.foliaBundledSources).toEqual([]);
        expect(config.extraResources).toEqual([]);
        // The upstream libraries of the sources the installation does not carry stay out of app.asar.
        expect(config.files).toContain(packageExclusionPattern('kugoumusicapi'));
        expect(config.win.extraResources).toEqual([]);
        expect(config.mac.extraResources).toEqual([]);
    });

    it('carries a subset: its folders and its short ids (the trusted table rows)', () => {
        const config = bundledSourcesConfig({ root: ROOT, bundled: 'qq' });
        expect(config.extraMetadata.foliaBundledSources).toEqual(['qq']);
        expect(config.extraResources.map((entry: { from: string }) => entry.from)).toEqual(['dist-mods/qq']);
        // The upstream libraries stay out whatever the selection: each source carries its own.
        expect(config.files).toContain(packageExclusionPattern('kugoumusicapi'));
        expect(() => bundledSourcesConfig({ root: ROOT, bundled: 'nosuchsource' })).toThrow(/nosuchsource/);
    });

    it('refuses to package a dist-mods/ that does not match the selection', () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-bundled-'));
        try {
            fs.mkdirSync(path.join(out, 'netease'));
            fs.writeFileSync(path.join(out, 'netease', 'build.json'), '{}');
            fs.mkdirSync(path.join(out, 'not-built'));
            expect(builtModsMismatch(['netease'], out)).toBeNull();
            expect(builtModsMismatch(['netease', 'qq'], out)).toMatch(/没有构建好的 qq/);
            expect(builtModsMismatch([], out)).toMatch(/多出 netease/);
        } finally {
            fs.rmSync(out, { recursive: true, force: true });
        }
    });

    it('takes into the web build only the chosen platforms that have a web file', () => {
        expect(webSourceIds({ bundled: undefined })).toEqual(['kugou', 'qq']);
        expect(webSourceIds({ bundled: 'qq' })).toEqual(['qq']);
        expect(webSourceIds({ bundled: '' })).toEqual([]);
        const code = webSourcesModuleCode(['netease', 'qq'], '/web');
        expect(code).toContain('import { registerWebSource as register0 } from "/web/netease.ts";');
        expect(code).toContain('{ id: "qq", register: () => { register1(); } },');
        expect(code).not.toContain('kugou');
        expect(webSourcesModuleCode([], '/web')).toBe('export default [\n];\n');
    });
});
