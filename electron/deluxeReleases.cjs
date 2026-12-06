'use strict';

// electron/deluxeReleases.cjs
// Deluxe 分支的更新检测源：Riru233/folia-major 的 Releases。发布用 dx-A.B.C 标签，预发布也在列表里，
// 因此不能走 GitHub 的 latest 路径（它会跳过预发布），而是列出发文后按版本段的顺序取最高的一个。

const DELUXE_REPOSITORY = { owner: 'Riru233', repo: 'folia-major' };
const DELUXE_TAG_PREFIX = 'dx-';
const DELUXE_RELEASES_API_URL = 'https://api.github.com/repos/Riru233/folia-major/releases?per_page=30';

const DELUXE_TAG_PATTERN = /^dx-(\d+)\.(\d+)\.(\d+)$/i;

// 只认严格的三段数字标签，例如 dx-27.0.1；dx-0.8.0s 之类的历史标签不参与比较。
function parseDeluxeReleaseTag(tag) {
  const match = typeof tag === 'string' ? DELUXE_TAG_PATTERN.exec(tag.trim()) : null;
  if (!match) return null;
  const [major, minor, patch] = match.slice(1).map(Number);
  return {
    major,
    minor,
    patch,
    version: `${major}.${minor}.${patch}`,
    tag: `${DELUXE_TAG_PREFIX}${major}.${minor}.${patch}`,
  };
}

// 按 A、B、C 依次比较：前一段相等才看后一段。忽略 v 前缀与 -beta 之类的后缀。
function compareCoreVersions(leftValue, rightValue) {
  const parts = (value) => String(value ?? '').trim().replace(/^v/i, '').split('-', 1)[0].split('.');
  const left = parts(leftValue);
  const right = parts(rightValue);
  for (let index = 0; index < 3; index += 1) {
    const difference = (Number.parseInt(left[index], 10) || 0) - (Number.parseInt(right[index], 10) || 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

// 从 Releases 列表里挑出版本最高的 dx-A.B.C 发文。
function pickNewestDeluxeRelease(releases) {
  if (!Array.isArray(releases)) return null;
  let newest = null;
  for (const release of releases) {
    const parsed = parseDeluxeReleaseTag(release?.tag_name);
    if (!parsed) continue;
    if (!newest || compareCoreVersions(parsed.version, newest.version) > 0) {
      newest = {
        version: parsed.version,
        tag: parsed.tag,
        htmlUrl: typeof release.html_url === 'string' ? release.html_url : '',
      };
    }
  }
  return newest;
}

// fetchJson(url, signal) 由调用方注入（Electron session 或测试替身）。
async function fetchNewestDeluxeRelease({ fetchJson, url = DELUXE_RELEASES_API_URL, timeoutMs = 15000 }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const releases = await fetchJson(url, controller.signal);
    return pickNewestDeluxeRelease(releases);
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

module.exports = {
  DELUXE_REPOSITORY,
  DELUXE_RELEASES_API_URL,
  DELUXE_TAG_PREFIX,
  compareCoreVersions,
  fetchNewestDeluxeRelease,
  parseDeluxeReleaseTag,
  pickNewestDeluxeRelease,
};
