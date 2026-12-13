// dev/build/buildIdentity.mjs
// 构建期解析「这份构建来自哪个仓库、哪个 commit」，写进请求 AMLL TTML DB 官方 API 的 UA，
// 方便上游区分官方构建和 fork（#515）。
//
// 仓库名不写死：写死的话 fork 会原样继承，流量就和官方混在一起了。
// fork 在自己的 Actions / Vercel 上构建时，环境变量自然是 fork 的仓库名。

// 只有本仓库自己的 GitHub Actions 构建出来的才算官方版本。这里必须写死：
// fork 的 Actions 里 GITHUB_REPOSITORY 是 fork 自己，本地构建根本没有 GITHUB_ACTIONS。
export const OFFICIAL_BUILD_REPO = 'chthollyphile/folia-major';

// Deluxe 分支自己的构建来源：Riru233/folia-major 的 deluxe 分支。
// 仓库和分支要同时命中；任一项不符都按非官方处理。
export const DELUXE_BUILD_REPO = 'Riru233/folia-major';
export const DELUXE_BUILD_BRANCH = 'deluxe';
export const DELUXE_BUILD_REF = `refs/heads/${DELUXE_BUILD_BRANCH}`;

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

// 解析 GitHub 远端地址，支持 git@github.com:owner/repo.git 与 https://github.com/owner/repo(.git)
export function parseGitHubRepo(remoteUrl) {
  // 主机名前必须是开头、@ 或 /，避免 evilgithub.com 之类的域名被当成 GitHub
  const match = String(remoteUrl ?? '').trim().match(/(?:^|[@/])github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i);
  return match && REPO_PATTERN.test(match[1]) ? match[1] : null;
}

// 按优先级取第一个合法的仓库名；都拿不到返回 'unknown'。
// readOriginUrl 只在前面的环境变量都没有时才调用（本地构建），失败视为拿不到。
export function resolveBuildRepo(env, readOriginUrl) {
  const candidates = [
    () => env.FOLIA_BUILD_REPO,
    () => env.GITHUB_REPOSITORY,
    () => (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG
      ? `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`
      : undefined),
    () => parseGitHubRepo(readOriginUrl()),
  ];

  for (const candidate of candidates) {
    let value;
    try {
      value = candidate()?.trim();
    } catch {
      value = undefined;
    }
    if (value && REPO_PATTERN.test(value)) {
      return value;
    }
  }
  return 'unknown';
}

// UA 里的 commit 只接受十六进制短哈希；拿不到时 vite.config 的兜底值含空格逗号，不能直接放进 UA
export function normalizeBuildCommit(commitHash) {
  const value = String(commitHash ?? '').trim();
  return COMMIT_PATTERN.test(value) ? value.toLowerCase() : 'dev';
}

// 构建类别：
// - self-hosted：文档里给出的自部署方式——Docker 镜像（gateway.Dockerfile 设了 APP_RELEASE_CHANNEL=docker，
//   官方 CI 推的镜像也算，因为服务是用户自己托管的）、Vercel、Cloudflare（Pages / Workers Builds）；
// - official：上游仓库的 GitHub Actions；
// - deluxe：Riru233/folia-major 的 deluxe 分支构建（CI 或本地构建）。它既不是上游的构建，也不是文档里的
//   自部署方式，要单独标出来，不能混进「非官方」里——否则 deluxe 用户的问题会被当成他人打包而关掉；
// - unofficial：其余一切——其他分支/仓库的 CI、本地构建、他人打包。
// host 是自部署平台（docker / vercel / cloudflare），其他类别为 null。
// 环境变量能被手动伪造，这个标记防的是「别人打包后把问题反馈到本仓库」，不是防恶意冒充。
//
// context 传入构建现场已知的仓库与分支（vite.config.ts 解析 git origin 与当前分支后传进来）：
// 本地构建没有 GITHUB_* 环境变量，只能靠这两个信号认出 deluxe 分支。
export function resolveBuildKind(env, context = {}) {
  if (env.APP_RELEASE_CHANNEL?.trim().toLowerCase() === 'docker') return { kind: 'self-hosted', host: 'docker' };
  if (env.VERCEL === '1') return { kind: 'self-hosted', host: 'vercel' };
  if (env.CF_PAGES === '1' || env.WORKERS_CI === '1') return { kind: 'self-hosted', host: 'cloudflare' };
  if (env.GITHUB_ACTIONS === 'true' && String(env.GITHUB_REPOSITORY ?? '').trim() === OFFICIAL_BUILD_REPO) {
    return { kind: 'official', host: null };
  }
  if (isDeluxeBuild(env, context)) {
    return { kind: 'deluxe', host: null };
  }
  return { kind: 'unofficial', host: null };
}

// deluxe 分支的构建：仓库是 Riru233/folia-major，分支是 deluxe，两项都要对上。
// 两条来源分开走，各用各的信号，不混着看：
// - CI：仓库与分支都取环境变量（GITHUB_REPOSITORY + GITHUB_REF / GITHUB_REF_NAME）；
// - 本地构建：没有 CI 环境变量，靠构建现场解析出的 git origin 与当前分支（context.repo / context.branch）。
// 本地构建才是 dx 版本的真实来源——发版流程在本机构建 exe，再推到 GitHub Releases，那儿没有 CI 环境变量。
function isDeluxeBuild(env, context = {}) {
  if (env.GITHUB_ACTIONS === 'true') {
    const repo = String(env.GITHUB_REPOSITORY ?? '').trim().toLowerCase();
    if (repo !== DELUXE_BUILD_REPO.toLowerCase()) return false;
    const ref = String(env.GITHUB_REF_NAME ?? env.GITHUB_REF ?? '').trim().toLowerCase();
    // 分支构建看分支名；tag 构建看 dx- 前缀（这个前缀只有 deluxe 仓库在用，上游用 v 前缀）。
    return normalizeBranchName(ref) === DELUXE_BUILD_BRANCH || ref.replace(/^refs\/tags\//, '').startsWith('dx-');
  }
  const repo = String(context.repo ?? '').trim().toLowerCase();
  if (repo !== DELUXE_BUILD_REPO.toLowerCase()) return false;
  return normalizeBranchName(context.branch) === DELUXE_BUILD_BRANCH;
}

// 分支名归一：refs/heads/deluxe、refs/remotes/origin/deluxe、origin/deluxe 都算 deluxe。
function normalizeBranchName(branch) {
  return String(branch ?? '')
    .trim()
    .toLowerCase()
    .replace(/^refs\/heads\//, '')
    .replace(/^refs\/remotes\/origin\//, '')
    .replace(/^origin\//, '');
}

// 开发服务器专用的构建类别覆盖：FOLIA_DEV_BUILD_KIND=official|deluxe|self-hosted|unofficial，只在 vite serve 下生效。
// 给 Playwright 这类要钉住某条反馈分支的场景用（vitest.config 同样把 __BUILD_KIND__ 钉成 official）；
// vite build 一律忽略它，产物的类别仍只由 resolveBuildKind 决定，别人打包时拿它冒充不了官方。
// 不需要覆盖时返回 null。
export function resolveDevBuildKindOverride(command, env) {
  if (command !== 'serve') return null;
  const kind = env.FOLIA_DEV_BUILD_KIND?.trim().toLowerCase();
  return kind === 'official' || kind === 'deluxe' || kind === 'self-hosted' || kind === 'unofficial' ? { kind, host: null } : null;
}
