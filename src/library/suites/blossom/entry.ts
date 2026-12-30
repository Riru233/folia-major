import React from 'react';
import type { LibraryActionId, LibraryArtistActionId, LibraryHomeActionId, LibrarySuiteManifest } from '../../core/suite/suite.contract';

// src/library/suites/blossom/entry.ts
// Blossom suite：一级页签竖排成 Media Center 那样的一列大标题，选中的那一项右侧就地展开该页签原本的网格内容。
// 首页、集合页与歌手页；账户没声明，registry 照常回退默认 suite（grid）；内容层复用 grid 的
// DesktopGrid3DSurface / LocalGrid3DView / NavidromeGrid3DView 与应用的探索页，Blossom 自己的只有导航这一层。
// 本文件只能静态 import react（test/unit/library/suiteEntries.test.ts）：组件一律 React.lazy。

const BlossomHome = React.lazy(() => import('./BlossomHome'));
const BlossomCollection = React.lazy(() => import('./BlossomCollection'));
const BlossomArtist = React.lazy(() => import('./BlossomArtist'));

const COLLECTION_ACTIONS: readonly LibraryActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    'enqueue-scope',
    'open-album',
    'open-artist',
];

// 首页动作与 grid 同一份：右侧内容就是 grid 的几个列表与目录树，目录面（GridMap）与本地列表上的导入 / 刷新都还在。
const HOME_ACTIONS: readonly LibraryHomeActionId[] = [
    'directory-filter',
    'directory-select',
    'directory-play-selection',
    'directory-enqueue-selection',
    'directory-create-playlist',
    'directory-remove-selection',
    'directory-rescan-root',
    'directory-remove-root',
    'directory-clear-ignore',
    'directory-manage-hidden',
    'directory-toggle-hidden',
    'home-import-folder',
    'home-refresh-folders',
    'home-import-playlist',
    'home-refresh-navidrome',
];

// 歌手页：热门歌曲与专辑共用一面拼贴墙，歌曲点击播放、专辑点击进入专辑；
// 顶部菜单与命令面板共用这份声明（能力由 core 的歌手页规则再取交集）。
const ARTIST_ACTIONS: readonly LibraryArtistActionId[] = [
    'play',
    'enqueue',
    'play-scope',
    'shuffle-scope',
    'enqueue-scope',
    'filter',
    'reload',
    'resume-sync',
    'edit-entity',
    'open-album',
    'open-all-songs',
];

const blossom: LibrarySuiteManifest = {
    id: 'blossom',
    labelKey: 'libraryBlossom.suiteName',
    surfaces: {
        home: { component: BlossomHome, actions: HOME_ACTIONS },
        collection: { component: BlossomCollection, actions: COLLECTION_ACTIONS },
        artist: { component: BlossomArtist, actions: ARTIST_ACTIONS },
    },
};

export default blossom;
