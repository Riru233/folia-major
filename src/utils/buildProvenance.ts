// src/utils/buildProvenance.ts
// 构建来源：官方（本仓库 GitHub Actions 构建）/ deluxe（Riru233/folia-major 的 deluxe 分支）/ 自部署（Docker、
// Vercel、Cloudflare）/ 非官方（其余一切），以及来源仓库与 commit。
// 这些值都由 vite define 在构建期注入（dev/build/buildIdentity.mjs）；没有 define 的环境按非官方处理。

export type BuildKind = 'official' | 'deluxe' | 'self-hosted' | 'unofficial';

/** 上游仓库：它自己的构建在设置里不需要任何额外说明。 */
const UPSTREAM_BUILD_REPO = 'chthollyphile/folia-major';

/**
 * 版本信息行末尾的固定英文标记（官方构建没有）：用户会把整行复制进 issue，triage 按它识别，所以不随界面语言变化。
 * deluxe 不叫「Unofficial build」：deluxe 分支是有人维护的正式分支，不能被 triage 当作他人打包而关掉 issue。
 */
export const BUILD_KIND_TAGS: Readonly<Record<Exclude<BuildKind, 'official'>, string>> = {
    deluxe: 'Deluxe build',
    'self-hosted': 'Self-hosted',
    unofficial: 'Unofficial build',
};

export const getBuildKind = (): BuildKind => {
    const kind = typeof __BUILD_KIND__ === 'undefined' ? null : __BUILD_KIND__;
    return kind === 'official' || kind === 'deluxe' || kind === 'self-hosted' ? kind : 'unofficial';
};

/** 构建来自哪个仓库（owner/repo），拿不到时为 'unknown'。 */
export const getBuildRepo = (): string => (typeof __BUILD_REPO__ === 'undefined' ? 'unknown' : __BUILD_REPO__);

/**
 * 设置页里要显示哪一条「这是什么构建」的说明。
 * none：官方构建与上游项目自己的构建——都是官方项目，不用多说；
 * deluxe：deluxe 分支的构建，说一句它是谁；
 * self-hosted：文档里的自部署方式；
 * unofficial：其余一切（他人的打包、fork 的构建）。
 */
export type BuildNotice = 'none' | 'deluxe' | 'self-hosted' | 'unofficial';

/** 纯函数版本：类别与仓库决定要说哪一句，注入的值由 getBuildNotice 喂进来。 */
export const resolveBuildNotice = (kind: BuildKind, repo: string): BuildNotice => {
    if (kind === 'official') return 'none';
    if (kind === 'deluxe') return 'deluxe';
    if (kind === 'self-hosted') return 'self-hosted';
    // 上游仓库自己的本地构建：不是官方发布的二进制，但也不是「他人打包」，按项目算就不弹非官方说明。
    // 版本信息行上的「Unofficial build」标记照旧留着——那是给 triage 认的，与这里的人话说明是两回事。
    if (repo.trim().toLowerCase() === UPSTREAM_BUILD_REPO) return 'none';
    return 'unofficial';
};

export const getBuildNotice = (): BuildNotice => resolveBuildNotice(getBuildKind(), getBuildRepo());

/** 诊断报告里的 build 行：`official (owner/repo@commit)`、`deluxe (...)`、`self-hosted vercel (...)` 或 `unofficial (...)`。 */
export const formatBuildProvenance = (): string => {
    const repo = getBuildRepo();
    const commit = typeof __BUILD_COMMIT__ === 'undefined' ? 'dev' : __BUILD_COMMIT__;
    const host = typeof __BUILD_HOST__ === 'undefined' ? '' : __BUILD_HOST__;
    return `${getBuildKind()}${host ? ` ${host}` : ''} (${repo}@${commit})`;
};
