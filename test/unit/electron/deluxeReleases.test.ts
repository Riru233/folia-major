import { describe, expect, it } from 'vitest';

// test/unit/electron/deluxeReleases.test.ts
// Deluxe 更新检测：从 Riru233/folia-major 的 Releases 里按 dx-A.B.C 标签取最高版本，并逐段比较版本。

const {
  DELUXE_RELEASES_API_URL,
  compareCoreVersions,
  fetchNewestDeluxeRelease,
  parseDeluxeReleaseTag,
  pickNewestDeluxeRelease,
} = require('../../../electron/deluxeReleases.cjs') as {
  DELUXE_RELEASES_API_URL: string;
  compareCoreVersions: (left: string, right: string) => number;
  fetchNewestDeluxeRelease: (options: {
    fetchJson: (url: string, signal: AbortSignal) => Promise<unknown>;
    url?: string;
    timeoutMs?: number;
  }) => Promise<{ version: string; tag: string; htmlUrl: string } | null>;
  parseDeluxeReleaseTag: (tag: unknown) => { version: string; tag: string } | null;
  pickNewestDeluxeRelease: (releases: unknown) => { version: string; tag: string; htmlUrl: string } | null;
};

describe('deluxe release discovery', () => {
    it('points at the Riru233 releases API', () => {
        expect(DELUXE_RELEASES_API_URL).toBe('https://api.github.com/repos/Riru233/folia-major/releases?per_page=30');
    });

    it('accepts only strict dx-A.B.C tags', () => {
        expect(parseDeluxeReleaseTag('dx-27.0.1')).toMatchObject({ version: '27.0.1', tag: 'dx-27.0.1' });
        expect(parseDeluxeReleaseTag(' DX-1.2.3 ')).toMatchObject({ version: '1.2.3', tag: 'dx-1.2.3' });
        expect(parseDeluxeReleaseTag('dx-0.8.0s')).toBeNull();
        expect(parseDeluxeReleaseTag('v27.0.1')).toBeNull();
        expect(parseDeluxeReleaseTag(undefined)).toBeNull();
    });

    it('compares A then B then C, ignoring prerelease suffixes', () => {
        expect(compareCoreVersions('27.0.2', '27.0.1')).toBe(1);
        expect(compareCoreVersions('27.1.0', '27.0.9')).toBe(1);
        expect(compareCoreVersions('28.0.0', '27.99.99')).toBe(1);
        expect(compareCoreVersions('27.0.1', 'v27.0.1-beta.3')).toBe(0);
        expect(compareCoreVersions('27.0.1', '27.0.1')).toBe(0);
        expect(compareCoreVersions('27.0.0', '27.0.1')).toBe(-1);
    });

    it('picks the highest dx release including prereleases, ignoring other tags', () => {
        const newest = pickNewestDeluxeRelease([
            { tag_name: 'v0.8.2', html_url: 'https://example/0.8.2' },
            { tag_name: 'dx-27.0.1', html_url: 'https://example/27.0.1' },
            { tag_name: 'dx-27.0.0', html_url: 'https://example/27.0.0' },
            { tag_name: 'dx-26.9.9', html_url: 'https://example/26.9.9' },
            { tag_name: 'dx-27.0.1s' },
        ]);
        expect(newest).toEqual({
            version: '27.0.1',
            tag: 'dx-27.0.1',
            htmlUrl: 'https://example/27.0.1',
        });
        expect(pickNewestDeluxeRelease(null)).toBeNull();
        expect(pickNewestDeluxeRelease([{ tag_name: 'v0.8.2' }])).toBeNull();
    });

    it('aborts the read when the caller times out', async () => {
        let aborted = false;
        await expect(fetchNewestDeluxeRelease({
            fetchJson: (_url, signal) => new Promise((_, reject) => {
                signal.addEventListener('abort', () => {
                    aborted = true;
                    reject(new Error('aborted'));
                });
            }),
            timeoutMs: 10,
        })).rejects.toThrow('aborted');
        expect(aborted).toBe(true);
    });
});
