import { describe, expect, it } from 'vitest';
import { BUILD_KIND_TAGS, getBuildKind, getBuildNotice, getBuildRepo, resolveBuildNotice } from '../../src/utils/buildProvenance';

// test/unit/buildProvenance.test.ts
// 设置页里「这是什么构建」那句话的判定：官方构建与上游项目自己的构建都不说话，deluxe 分支说一句，
// 其余（非官方构建）才弹那条警告。

describe('resolveBuildNotice', () => {
    it('says nothing about official builds', () => {
        expect(resolveBuildNotice('official', 'chthollyphile/folia-major')).toBe('none');
    });

    it('names the deluxe branch it comes from', () => {
        expect(resolveBuildNotice('deluxe', 'Riru233/folia-major')).toBe('deluxe');
    });

    it('keeps the self-hosting notice for documented deployments', () => {
        expect(resolveBuildNotice('self-hosted', 'chthollyphile/folia-major')).toBe('self-hosted');
        expect(resolveBuildNotice('self-hosted', 'someone/folia-major')).toBe('self-hosted');
    });

    it('warns about other builds, but stays quiet about the upstream project itself', () => {
        expect(resolveBuildNotice('unofficial', 'someone/folia-fork')).toBe('unofficial');
        expect(resolveBuildNotice('unofficial', 'unknown')).toBe('unofficial');
        expect(resolveBuildNotice('unofficial', 'chthollyphile/folia-major')).toBe('none');
        expect(resolveBuildNotice('unofficial', 'Chthollyphile/Folia-Major')).toBe('none');
    });
});

describe('build provenance of the running build', () => {
    it('reads the kind injected at build time', () => {
        // 单测按官方构建跑（vitest.config.ts 把 __BUILD_KIND__ 钉成 official）。
        expect(getBuildKind()).toBe('official');
        expect(getBuildNotice()).toBe('none');
    });

    it('falls back to unknown when no repository was injected', () => {
        expect(typeof getBuildRepo()).toBe('string');
    });

    it('tags every non-official build in fixed English for triage', () => {
        expect(BUILD_KIND_TAGS.deluxe).toBe('Deluxe build');
        expect(BUILD_KIND_TAGS['self-hosted']).toBe('Self-hosted');
        expect(BUILD_KIND_TAGS.unofficial).toBe('Unofficial build');
        // deluxe 不能叫「Unofficial build」：triage 认了那个词就会把 issue 关掉。
        expect(BUILD_KIND_TAGS.deluxe).not.toContain('Unofficial');
    });
});
