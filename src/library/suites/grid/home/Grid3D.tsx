import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Loader2, Cable, X, Clapperboard, Compass, Disc3, FolderOpen, Hash, Heart, LayoutGrid, ListMusic, Mic2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { resolveSearchSource, useSearchNavigationStore } from '../../../../stores/useSearchNavigationStore';
import { useShallow } from 'zustand/react/shallow';
import { type SongResult, type LocalSong, type LocalLibraryGroup, type Theme, type StatusMessage } from '../../../../types';
import type { FoliaPlaylistSummary } from '../../../../types/foliaPlaylist';
import LocalGrid3DView from './LocalGrid3DView';
import { HOME_SURFACE_HIDDEN_SCALE, HOME_SURFACE_TRANSITION, homeSurfaceLayerMotion } from './homeSurfaceMotion';
import NavidromeGrid3DView from './NavidromeGrid3DView';
import { useGrid3DTabKeys } from './useGrid3DTabKeys';
import DesktopGrid3DSurface from './DesktopGrid3DSurface';
import type { DesktopGrid3DAction } from './DesktopGrid3DSurface';
import OnlineProviderAccountlessPanel from '../account/OnlineProviderAccountlessPanel';
import HomeLoginPanel from '../../../../components/login/HomeLoginPanel';
import SwitcherPill from '../../../../components/login/SwitcherPill';
import ExploreSurface from '../../../../components/app/home/explore/ExploreSurface';
import { createOnlineGridViewCollection } from '../../../../components/app/home/gridViewCollectionAdapters';
import { welfareCollectionOfCard, welfareGroupCards } from '../../../app/welfareHome';
import { isWelfareCatalogAvailable } from '../../../../services/welfareSongs';
import { hasExploreWallEntries } from '../../../../components/app/lattice/exploreWall';
import type { ProviderCollection, ProviderUser } from '../../../../types/onlineMusic';
import { useThemeSettingsStore } from '../../../../stores/useThemeSettingsStore';
import type { LatticeSource } from '../../../../stores/useAppViewStore';
import { useExploreFeedStore } from '../../../../stores/useExploreFeedStore';
import { countRender } from '../../../../dev/renderCount';
import type { LibraryAccountController } from '../../../core/account/account.contract';
import type { LibraryDirectoryBatchController } from '../../../core/directory/directory.contract';
import type { LibraryLocalCatalogSnapshot } from '../../../core/home/home.contract';
import type { LibraryHomeResources } from '../../../core/home/homeModel.contract';
import type { LibraryHomeExtraTab, LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import type { LibraryHomeCard, LibraryHomeListState, LibraryHomeTabKey } from '../../../core/home/homeModel.contract';
import { useLibraryHomeSources } from '../../../core/home/useLibraryHomeSources';
import { useLibraryHomeOnline } from '../../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeActions } from '../../../core/home/useLibraryHomeActions';
import { useLibraryHomeDirectory } from '../../../core/home/useLibraryHomeDirectory';
import { useLibraryHomeListRegistration, useLibraryHomeTabsRegistration } from '../../../core/home/useLibraryHomeSurfaceRegistration';
import { useGridMapVisibilityStore } from './gridMapVisibilityStore';
import HomeNoticePanel from './HomeNoticePanel';
import FoliaGrid3DView from './FoliaGrid3DView';
import { buildOnlineGridTabs } from './OnlineGridTabs';
import { openSettings } from '../../../../stores/useSettingsModalStore';
import { useIsBottomLayoutCompact } from '../../../../stores/useBottomDockStore';
import { cycleIndex, homeGroupOfTab, isOnlineHomeTab, isVideoHomeTab } from '../../../core/home/homeSources';
import { LOCAL_HOME_SECTIONS, localHomeSectionOfRow } from '../../../core/home/localHomeModel';
import { FOLIA_HOME_SECTIONS, useFoliaHomeSectionStore } from '../../../core/home/foliaHomeSection';
import HomeSearchHistory, { HomeSearchHistoryPopover } from './HomeSearchHistory';
import { useUpdateIndicator } from '../../../../hooks/useUpdateIndicator';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { useMediaQuery } from '../../../../hooks/useMediaQuery';
import { useGlass } from '@/shinoinject/useGlass';
import { LIQUID_GLASS_DISABLED } from '@/shinoinject/liquidglass';
import { isChromiumRenderer } from '../../../../utils/platform';
import { useHomeTabThumb } from './useHomeTabThumb';
import { Grid3DNav } from './Grid3DNav';
import OnlineVideoView from './OnlineVideoView';
import VideoProviderDialog from './VideoProviderDialog';
import { useOnlineVideoStore } from '../../../../stores/useOnlineVideoStore';

// src/library/suites/grid/home/Grid3D.tsx
// Glassmorphic interactive desktop home view replacing the legacy 3D carousel.
// Supports cover sliding with auto-fading header controls and delegates GridView opening upward.

// 在线视频的页头胶囊：四页固定，顺序与首页分组一致；标签文案与页签解析共用同一批 key。
const VIDEO_HEADER_TABS = [
    { key: 'videoRecommend', labelKey: 'home.videoRecommend' },
    { key: 'videoExplore', labelKey: 'home.videoExplore' },
    { key: 'videoCategory', labelKey: 'home.videoCategory' },
    { key: 'videoFavorites', labelKey: 'home.videoFavorites' },
] as const;

// 页头胶囊的图标：只有高亮的那一项才显示（宽度 0 → 14 展开），所以未选中的页签看起来仍是一行字。
// 在线组的小胶囊本来就把图标挂在 action 上（OnlineGridTabs 的 ONLINE_TAB_ICONS），这里只补另外三组。
// 尺寸统一 13，与在线组一致；图标本身由外层 motion.span 裁切，展开时不会挤着文字跳。
const HEADER_PILL_ICONS: Record<string, React.ReactNode> = {
    // 在线视频四页
    videoRecommend: <Sparkles size={13} />,
    videoExplore: <Compass size={13} />,
    videoCategory: <LayoutGrid size={13} />,
    videoFavorites: <Heart size={13} />,
    // 本地三个 section（与 LOCAL_HOME_SECTIONS 的 key 对齐）
    folders: <FolderOpen size={13} />,
    albums: <Disc3 size={13} />,
    artists: <Mic2 size={13} />,
    // Folia 两项（与 FOLIA_HOME_SECTIONS 的 key 对齐）
    playlists: <ListMusic size={13} />,
    tags: <Hash size={13} />,
};

// 摇杆边缘的色散滤镜 id：滤镜定义在本组件的 <svg> 里，用 backdrop-filter: url(#…) 引用。
const DISPERSION_FILTER_ID = 'grid3d-dispersion';

// 浮层导航开关：true 时额外渲染 Grid3DNav（紧凑档底部横条、宽松档左侧竖栏）。
// 页头那排页签胶囊照旧显示，作为对照；false 就只剩页头那排。
const USE_GRID3D_NAV = { on: true }.on;

// 页头那排胶囊（含它自己的摇杆与色散定义）现在复用为「当前一级组的二级页签」：
// 在线音乐画歌单 / 推荐 / 探索 / 专辑，本地画文件夹 / 专辑 / 艺术家，Folia 画歌单 / 标签；一级组切换仍走左侧竖栏。
const USE_HEADER_PILL = { on: true }.on;

interface Grid3DProps {
    /** 在线账户 controller（宿主创建，见 LibraryHomeSurfaceProps）：登录按钮与右下角的切换器读它，换平台、登录、退出都在登录窗口里。 */
    account: LibraryAccountController;
    onPlaySong: (song: SongResult, playlistCtx?: SongResult[], isFmCall?: boolean) => void;
    onBackToPlayer: () => void;
    onRefreshUser: () => void;
    user: ProviderUser | null;
    playlists: ProviderCollection[];
    cloudPlaylist?: ProviderCollection | null;
    currentTrack?: SongResult | null;
    localSongs: LocalSong[];
    localLibraryCatalog: LibraryLocalCatalogSnapshot;
    localPlaylists: FoliaPlaylistSummary[];
    onRefreshLocalSongs: () => Promise<void> | void;
    localMusicState: {
        activeRow: 0 | 1 | 2;
        selectedGroup: LocalLibraryGroup | null;
        detailStack: LocalLibraryGroup[];
        detailOriginView: 'home' | 'player' | null;
        focusedFolderIndex: number;
        focusedAlbumIndex: number;
        focusedArtistIndex: number;
        focusedPlaylistIndex: number;
    };
    setLocalMusicState: React.Dispatch<React.SetStateAction<{
        activeRow: 0 | 1 | 2;
        selectedGroup: LocalLibraryGroup | null;
        detailStack: LocalLibraryGroup[];
        detailOriginView: 'home' | 'player' | null;
        focusedFolderIndex: number;
        focusedAlbumIndex: number;
        focusedArtistIndex: number;
        focusedPlaylistIndex: number;
    }>>;
    navidromeFocusedAlbumIndex?: number;
    setNavidromeFocusedAlbumIndex?: (index: number) => void;
    onSearchCommitted: (query: string, sourceTab: any, replace?: boolean) => void;
    theme: Theme;
    onOpenSettings?: (initialTab?: 'help' | 'options') => void;
    /** `source`: what the wall shows; the play queue when left out. */
    onOpenLattice?: (source?: LatticeSource) => void;
    navidromeEnabled?: boolean;
    onPlayAll?: (songs: SongResult[]) => void;
    onAddAllToQueue?: (songs: SongResult[]) => void;
    onStatusMessage?: (message: StatusMessage) => void;
    onOpenGridView?: (collection: any) => void;
    stageEnabled?: boolean;
    stageIsActive?: boolean;
    onOpenStagePlayer?: () => void;
    isInteractive?: boolean;
    /** 本地目录的批量动作控制器（宿主创建，见 LibraryHomeSurfaceProps）。 */
    directoryActions?: LibraryDirectoryBatchController;
    /** 首页资源（在线收藏专辑、电台 feed；宿主创建，见 library/app/useLibraryHomeResources）。 */
    homeResources: LibraryHomeResources;
    extraTabs?: readonly LibraryHomeExtraTab[];
    onNativeTabSelected?: () => void;
    /** 网格 suite 在 entry 里声明的首页动作（宿主经 registry 传入）：GridMap 的目录 surface 只发布声明 ∩ core 判定。 */
    declaredActions?: LibraryDeclaredActions;
}

// 页签层内容包装：非活动层跳过重渲染（视图已常驻，父级的输入框、焦点等 state 变化不该再牵动它），
// 活动层每次都重渲染以拿到最新 props。切换时 isActive 变化，比较器放行，自然重渲染。
const HomeTabLayerContent = React.memo(
    function HomeTabLayerContent({ surface }: { surface: React.ReactNode; isActive: boolean }) {
        return <>{surface}</>;
    },
    (prev, next) => !prev.isActive && !next.isActive,
);

// 不常驻的页签：切走就卸载（退场动画放完即卸），再进来重新挂载、重新走一遍进入时的加载，不管上一次读没读完。
// 探索页重新渲染本身就重（页签自己那条 1 秒加载环就是为它加的），留着常驻不如每次干净重挂。
const TRANSIENT_TABS = new Set<LibraryHomeTabKey>(['explore']);

export const Grid3D: React.FC<Grid3DProps> = (props) => {
    countRender('Grid3D');
    const {
        onPlaySong,
        onBackToPlayer,
        user,
        playlists,
        cloudPlaylist = null,
        currentTrack,
        localSongs,
        localLibraryCatalog,
        localPlaylists,
        localMusicState,
        setLocalMusicState,
        navidromeFocusedAlbumIndex = 0,
        setNavidromeFocusedAlbumIndex,
        onSearchCommitted,
        theme,
        onOpenSettings,
        onOpenLattice,
        navidromeEnabled = false,
        onOpenGridView,
        stageEnabled = false,
        stageIsActive = false,
        onOpenStagePlayer,
        account,
        isInteractive = true,
        directoryActions,
        homeResources,
        declaredActions,
    } = props;

    const { t, i18n } = useTranslation();
    const {
        isDaylight,
    } = useThemeSettingsStore(useShallow(state => ({
        isDaylight: state.isDaylight,
    })));
    const {
        searchQuery,
        setSearchQuery,
        isSearching,
        submitSearch,
        searchHistory,
        forgetSearchHistoryQuery,
        clearSearchHistory,
    } = useSearchNavigationStore(useShallow(state => ({
        searchQuery: state.searchQuery,
        setSearchQuery: state.setSearchQuery,
        isSearching: state.isSearching,
        submitSearch: state.submitSearch,
        searchHistory: state.searchHistory,
        forgetSearchHistoryQuery: state.forgetSearchHistoryQuery,
        clearSearchHistory: state.clearSearchHistory,
    })));

    // 来源、页签与在线列表都来自 Library Core 的首页模型（core/home/homeSources、homeCards 与首页资源）；
    // 这里只剩展示：布局、登录入口、更新徽标、扫描进度胶囊。
    const homeSources = useLibraryHomeSources({
        account,
        user,
        playlists,
        cloudPlaylist,
        navidromeEnabled,
        folia: true,
        // 福利页签只在福利目录读得到时出现（assets/music 是闭源素材，这份构建里可能整个不在，见 services/welfareSongs）。
        includeWelfare: isWelfareCatalogAvailable(),
    });
    const { tab: homeViewTab, setTab: setHomeViewTab, isOnlineTab, online, tabs: homeTabs, groups: homeGroups, noOnlineSources } = homeSources;
    const onlineGroup = homeGroups.find(group => group.key === 'online');
    const videoGroup = homeGroups.find(group => group.key === 'video');
    // Folia 组的二级页签（歌单 / 标签）挪到页头胶囊后，选择状态由这里读：Folia 页自己也订阅同一份，
    // 点页头那颗和以前点页内小胶囊等价。
    const foliaHomeSection = useFoliaHomeSectionStore(state => state.section);
    const setFoliaHomeSection = useFoliaHomeSectionStore(state => state.setSection);
    const activeProviderId = online.providerId;
    const activeProviderLabel = online.providerLabel;
    const activeUser = online.user;
    const activeAccountView = online.accountView;
    const activeProviderNeedsRelogin = online.needsRelogin;

    // 直接跟随 homeViewTab（不再 useDeferredValue 推迟）：首页视图按页签常驻缓存（见下方 shownTabs 页签层），
    // 切页签只切换可见层、不重挂重算，所以不需要把渲染排到低优先级——那种做法会让新视图晚一拍才出现。
    const shownTab = homeViewTab;
    const shownIsOnlineTab = isOnlineHomeTab(shownTab);
    const shownShowOnlineList = shownIsOnlineTab
        && !noOnlineSources
        && shownTab !== 'explore'
        && activeAccountView !== 'accountless'
        && activeAccountView !== 'resolving'
        && activeAccountView !== 'guest';

    // 页头左侧那行标题：跟着浮层导航的高亮项走（舞台播放、扩展页签都会接管）。
    const activeNavLabel = (() => {
        if (stageIsActive) return t('home.stage');
        const extraTab = props.extraTabs?.find(tab => tab.active);
        if (extraTab) return extraTab.label;
        return homeTabs.find(tab => tab.key === homeViewTab)?.label ?? '';
    })();

    const reduceMotion = useReducedMotionFor('uiMicroMotion');
    // 紧凑档（窗口窄于 960，progress-bar v3，见 useBottomLayoutTracking）：页头的搜索框收成一颗搜索钮、
    // 页签胶囊挪到整行中间。没挂档位追踪的页面（OBS 之类）一直是桌面档，页头照旧。
    const isCompact = useIsBottomLayoutCompact();
    // Dev 模拟 PC 时 layout 是桌面档，视口却可以窄到 md 以下；搜索栏按视口自己收成圆钮，
    // 不跟着 layout 一直摊开。768 以下与 Tailwind md 的反面一致（md 是 min-width: 768px）。
    const isNarrowHeader = useMediaQuery('(max-width: 767.98px)');
    const collapseSearch = isCompact || isNarrowHeader;

    const onlineList = useLibraryHomeOnline(homeResources, { ...homeSources, tab: shownTab });
    const homeActions = homeResources.actions;
    const { snapshot: homeActionState, scanPercent: scanProgressPercent } = useLibraryHomeActions(homeActions);
    const scanProgress = homeActionState.scan;
    // 当前列表的目录会话 key 与隐藏作用域只在首页模型里算一次（core/home/homeSources），交给三个列表视图。
    const { directoryKey, hiddenScope } = useLibraryHomeDirectory({
        tab: shownTab,
        providerId: activeProviderId,
        localRow: localMusicState.activeRow,
    });
    // On the explore tab the wall (队列拼贴) shows the page's entries, not the play queue: it is
    // offered there once the page has an entry to show, with or without a song on the player.
    const opensExploreWall = homeViewTab === 'explore' && online.canUseExplore;
    const hasExploreWall = useExploreFeedStore(state => opensExploreWall && hasExploreWallEntries(state.feed));

    const [focusedIndex, setFocusedIndex] = useState(0);
    const gridRootRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    // 历史浮层要按锚点定位（它挂在 body 上，见 HomeSearchHistoryPopover）：桌面档与紧凑档各有一颗表单。
    const searchFormRef = useRef<HTMLFormElement>(null);
    const compactSearchFormRef = useRef<HTMLFormElement>(null);
    const [scanDetailsExpanded, setScanDetailsExpanded] = useState(false);
    // 点开搜索框时贴在它下面的历史：数据是 useSearchNavigationStore 的 searchHistory，由 submitSearch 记。
    const [isSearchHistoryOpen, setIsSearchHistoryOpen] = useState(false);
    /** 搜索栏收成圆钮后是不是已经展开；桌面宽屏一直是展开的，不看这个。 */
    const [isCompactSearchOpen, setIsCompactSearchOpen] = useState(false);
    /** 视频平台弹窗：只有在线视频页搜索栏左边那颗圆钮能打开。 */
    const [isVideoProviderDialogOpen, setIsVideoProviderDialogOpen] = useState(false);

    const showUpdateIndicator = useUpdateIndicator();

    // 回到展开得下搜索栏的宽度就收起：下次再收成圆钮，页头从收起态开始，不会留着一个空展开的输入框。
    useEffect(() => {
        if (!collapseSearch) setIsCompactSearchOpen(false);
    }, [collapseSearch]);

    // 展开后把焦点直接交给输入框：点那一下就是来打字的，不用再点一次。
    // 等一帧再聚焦：那一帧起搜索层才开始从右边滑进来。preventScroll 是必须的——搜索层此刻还在
    // 页头右侧之外（translateX(100%)），浏览器默认会为了露出它把整个页面横向滚一段。
    useEffect(() => {
        if (!collapseSearch || !isCompactSearchOpen) return;
        const frame = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [collapseSearch, isCompactSearchOpen]);

    // Reset focused index when switching tabs.
    useEffect(() => {
        setFocusedIndex(0);
    }, [homeViewTab]);

    // 离开在线视频就收掉视频自己的搜索结果，下次回来从干净的列表开始。
    useEffect(() => {
        if (isVideoHomeTab(homeViewTab)) return;
        const video = useOnlineVideoStore.getState();
        if (video.searchQuery) video.clearSearch();
    }, [homeViewTab]);

    // 点搜索框与历史面板以外的地方就把搜索层收回去（和点那颗 × 一样）。用 pointerdown 而不是 click：
    // 指针落在别处（例如海报、页签）时先收起，那一下不会同时被当成「先点搜索框、再点别处」。
    // 历史面板挂在 body 上（HomeSearchHistoryPopover），所以白名单按 data-home-search-layer 认：
    // 搜索钮、两档的搜索表单、历史面板自己都带这个标记；带漏了，点输入框就会被当成「点外面」而立刻收起。
    useEffect(() => {
        if (!collapseSearch || !isCompactSearchOpen) return undefined;
        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (target instanceof Element && target.closest('[data-home-search-layer]')) return;
            setIsCompactSearchOpen(false);
            setIsSearchHistoryOpen(false);
        };
        document.addEventListener('pointerdown', handlePointerDown, true);
        return () => document.removeEventListener('pointerdown', handlePointerDown, true);
    }, [collapseSearch, isCompactSearchOpen]);

    useEffect(() => {
        setFocusedIndex(0);
    }, [activeProviderId, activeUser?.id]);

    // Delegate GridView opening to the app-level host so Grid3D remains only the home surface.
    // If Personal FM is clicked, it plays Personal FM directly instead of opening GridView.
    const handleSelectCollectionCard = (card: LibraryHomeCard) => {
        void homeActions.openOnlineCard(card, activeProviderId, collection => onOpenGridView?.(collection));
    };

    // 福利页签只有两张分组入口卡（永久 / 限时），点一张就是打开那一组的集合页——歌在 GridView 里看，
    // 不在墙上铺（集合描述带着整串曲目，见 app/welfareHome）。卡片与在线页签同一套结构，直接走 DesktopGrid3DSurface。
    const welfareGroupItems = useMemo<LibraryHomeCard[]>(() => welfareGroupCards(), []);
    const handleSelectWelfareCard = (card: LibraryHomeCard) => {
        const collection = welfareCollectionOfCard(card.id);
        if (collection) onOpenGridView?.(collection);
    };

    // 首页模型交给 core 的首页 surface 句柄：页签条，以及在线页签的列表（本地与 Navidrome 由各自的视图注册）。
    useLibraryHomeTabsRegistration({
        getState: () => ({ active: homeViewTab, tabs: homeTabs, groups: homeGroups }),
        setTab: tab => {
            const target = homeTabs.find(candidate => candidate.key === tab);
            // 不可用的页不让选，除非它是某个组的落点（在线组一页都不可用时仍要进得去，见 resolveHomeGroups）。
            if (!target || (target.disabledReason && !homeGroups.some(group => group.target === tab))) return false;
            props.onNativeTabSelected?.();
            setHomeViewTab(tab);
            return true;
        },
    });
    useLibraryHomeListRegistration({
        enabled: shownShowOnlineList,
        getState: (): LibraryHomeListState => ({
            tab: shownTab,
            directoryKey,
            hiddenScope,
            sections: [],
            items: onlineList.items,
            isLoading: onlineList.isLoading,
            actions: [],
            batchSelectionType: null,
        }),
        setSection: () => false,
        runAction: () => false,
    });

    /** 紧凑档：把展开的搜索框收回圆钮，顺手把焦点还给页面，别停在一个已经看不见的输入框上。 */
    const collapseCompactSearch = () => {
        setIsCompactSearchOpen(false);
        searchInputRef.current?.blur();
    };

    // Search committed callback
    // 提交一个词：搜索（submitSearch 顺带记进历史）、把首页让给结果页。
    // 从历史标签点进来时直接带着那一条走，不必等 setSearchQuery 落进 state。
    const runSearch = async (rawQuery: string) => {
        const query = rawQuery.trim();
        setIsSearchHistoryOpen(false);
        if (!query) return;

        // 在线视频的搜索走视频源（bilibili），结果就在四页上方那块信息流里显示，
        // 不进全局搜索页——全局搜索是按「歌曲」组织的，装不下视频条目。
        if (isVideoHomeTab(homeViewTab)) {
            await useOnlineVideoStore.getState().search(query);
            collapseCompactSearch();
            return;
        }

        const searchSource = isOnlineTab ? activeProviderId : resolveSearchSource(homeViewTab);
        const didSearch = await submitSearch({
            query,
            sourceTab: searchSource,
            deps: {
                localSongs,
                localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
        });

        if (didSearch) {
            onSearchCommitted(query, searchSource);
        }
    };

    const handleSearch = (e?: React.FormEvent) => {
        e?.preventDefault();
        void runSearch(searchQuery);
    };

    const isSearchingActive = isSearching;

    // Background style mappings
    const mainBg = isDaylight ? 'bg-white/40' : 'bg-black/20';
    const inputBg = isDaylight ? 'bg-black/5 focus:bg-black/10' : 'bg-white/5 focus:bg-white/10';
    const navPillInactiveText = isDaylight ? 'text-black/60 hover:text-black' : 'text-white/60 hover:text-white';
    const activeTabBg = 'text-#fff';

    // 底部留白跟实际布局档走，不跟视口断点走：Dev 模拟 PC 时窄窗口也要用桌面档的 pb-32。
    const bottomPadding = currentTrack ? (isCompact ? 'pb-28' : 'pb-32') : '';

    const focusActiveSlider = () => {
        requestAnimationFrame(() => {
            gridRootRef.current
                ?.querySelector<HTMLElement>('[data-grid3d-slider]')
                ?.focus({ preventScroll: true });
        });
    };

    // 切页签的唯一入口：不可用的页不让选，除非它是某个组的落点（在线组一页都不可用时仍要进得去，
    // 那一页说的正是为什么不可用、去哪里启用，见 resolveHomeGroups）。
    const selectHomeTab = (tab: LibraryHomeTabKey) => {
        const target = homeTabs.find(candidate => candidate.key === tab);
        if (!target || (target.disabledReason && !homeGroups.some(group => group.target === tab))) return false;
        setHomeViewTab(tab);
        focusActiveSlider();
        return true;
    };
    // 「设置 → 音源」只在桌面版有。
    const openSourceSettings = window.electron ? () => openSettings('options', 'sources', null, 'sourceList') : undefined;
    // 一个音源都没启用时没有二级页签可言（页都是空的），只留「去启用音源」那块提示。
    const onlineTabs = noOnlineSources ? [] : buildOnlineGridTabs(onlineGroup, homeViewTab, selectHomeTab);

    // 页头胶囊复用为「当前一级组的二级页签」：在线音乐画四页，本地画三个 section，Folia 画歌单 / 标签；
    // 其它组没有二级页签，胶囊不出现。本地的标签与行号和 LocalGrid3DView 共用 core 定义，切的是同一份 activeRow；
    // Folia 的两个页签与 FoliaGrid3DView 共用 core/home/foliaHomeSection 的 store。
    const headerPillGroup = homeGroupOfTab(homeViewTab);
    const headerPillTabs: DesktopGrid3DAction[] = headerPillGroup === 'online'
        ? onlineTabs
        : headerPillGroup === 'video'
            ? VIDEO_HEADER_TABS.map(tab => ({
                id: tab.key,
                label: t(tab.labelKey),
                icon: HEADER_PILL_ICONS[tab.key],
                active: homeViewTab === tab.key,
                onClick: () => selectHomeTab(tab.key),
            }))
            : headerPillGroup === 'local'
                ? LOCAL_HOME_SECTIONS.map(section => ({
                    id: section.key,
                    label: t(section.labelKey) || (section.fallbackLabelKey ? t(section.fallbackLabelKey) : ''),
                    icon: HEADER_PILL_ICONS[section.key],
                    active: localHomeSectionOfRow(localMusicState.activeRow).key === section.key,
                    onClick: () => setLocalMusicState(prev => ({ ...prev, activeRow: section.row })),
                }))
                : headerPillGroup === 'folia'
                    ? FOLIA_HOME_SECTIONS.map(section => ({
                        id: section.key,
                        label: t(section.labelKey),
                        icon: HEADER_PILL_ICONS[section.key],
                        active: foliaHomeSection === section.key,
                        onClick: () => setFoliaHomeSection(section.key),
                    }))
                    : [];
    const headerPillActiveKey = headerPillTabs.find(tab => tab.active)?.id
        ?? (headerPillTabs.length > 0 ? headerPillTabs[0].id : '');

    // 折射强度 / 折射面距离 / 玻璃厚度任一为 0 时玻璃退化成只有模糊 / 透明 / 饱和度，
    // 拖动时摇杆直接消失（只留页签高亮跟手），但导航栏整体照样放大 1.1x；只有安全模式不放大。
    const glassEffective = useGlass();

    // 白色摇杆：脱离 button 的独立元素，可拖动、拖动时宽高各放大 10px、按所在页签激活；点击页签时自动吸附。
    const pillTrackRef = useRef<HTMLDivElement>(null);
    const {
        thumbDragging,
        thumbBoxLeft,
        thumbBoxTop,
        thumbBoxWidth,
        thumbBoxHeight,
        thumbHandlers,
        trackWidth,
        containerScale,
    } =
        useHomeTabThumb({
            trackRef: pillTrackRef,
            items: headerPillTabs.map(tab => ({
                key: tab.id,
                disabled: Boolean(tab.disabled),
            })),
            activeKey: headerPillActiveKey,
            onActivate: key => headerPillTabs.find(tab => tab.id === key)?.onClick(),
            onTapActive: focusActiveSlider,
            // 只有安全模式（彻底关玻璃）不放大；折射参数调成 0 时导航栏照样放大 1.1x。
            scaleEnabled: !LIQUID_GLASS_DISABLED,
        });

    // 摇杆里的霜面层（渐进模糊 + 色散）在按住拖动时淡出、松手淡回：
    // 拖动中摇杆会放大（宽高各 +10px）并跟手，那圈贴着圆角的磨砂边留着一圈就显脏，按下时让它退掉更干净。
    // 必须逐个元素写 opacity，不能套一层动 opacity 的父级——Chromium 在祖先做 opacity 动画时会把后代
    // 整段 backdrop-filter 丢掉（见本文件开头那条注释）；元素自己的 opacity 不影响它自己的 backdrop-filter。
    // 摇杆自身的流体玻璃（第一个 data-glass 子层）不在其中：那是拖动时唯一还在的质感。
    const frostFadeStyle = {
        opacity: thumbDragging ? 1 : 0,
        transition: 'opacity 260ms ease-out',
    } as const;

    // Tab / Shift+Tab 在可用页签之间循环，切完把焦点交回海报轨道，和点胶囊一样。
    // Tab / Shift+Tab includes contributed pages; opening one hands keyboard focus to its own navigation.
    // Its host disables this native surface while the page is open, so subsequent Tab stays inside the page.
    const navigationTabs = [
        ...homeTabs.map(tab => ({ id: tab.key, enabled: !tab.disabledReason, select: () => {
            selectHomeTab(tab.key);
        } })),
        ...(props.extraTabs ?? []).map(tab => ({ ...tab, enabled: true })),
    ];
    useGrid3DTabKeys({
        isActive: isInteractive,
        onCycleTab: delta => {
            const next = cycleIndex(navigationTabs, navigationTabs.findIndex(tab => tab.id === homeViewTab), delta, tab => tab.enabled);
            if (next < 0 || navigationTabs[next].id === homeViewTab) return;
            navigationTabs[next].select();
        },
    });

    // ---- 首页页签层（keep-alive）----
    // 访问过的页签各自常驻一层，切页签只切换可见性与横向位移，不重挂视图：不丢玻璃位移图、不重解码封面、
    // 不重跑各自一堆 effect。这是切换不再卡顿的关键，也正因为如此才敢去掉 useDeferredValue 的推迟渲染。
    const [visitedTabs, setVisitedTabs] = useState<LibraryHomeTabKey[]>(() => (TRANSIENT_TABS.has(shownTab) ? [] : [shownTab]));
    // 正在退场的层（做淡出动画，动画结束后转回 hidden）。切走时把上一层记进来，切回时把它剔出去。
    const [exitingTabs, setExitingTabs] = useState<LibraryHomeTabKey[]>([]);
    const prevShownTabRef = useRef(shownTab);
    // 每层的在线列表 / 目录会话快照：切走时留着，隐藏层用快照渲染，避免它拿到当前活动页签的数据。
    const tabSnapshotRef = useRef(new Map<string, {
        onlineList: typeof onlineList;
        directoryKey: string;
        hiddenScope: typeof hiddenScope;
    }>());

    useEffect(() => {
        setVisitedTabs(prev => (prev.includes(shownTab) ? prev : [...prev, shownTab]));
    }, [shownTab]);

    // 用 useLayoutEffect：切页签后本就该在这一帧画之前把「上一层」标成退场可见，否则它会先闪一下消失。
    useLayoutEffect(() => {
        const from = prevShownTabRef.current;
        prevShownTabRef.current = shownTab;
        setExitingTabs(prev => {
            const next = new Set(prev);
            next.delete(shownTab);
            if (from !== shownTab) next.add(from);
            return Array.from(next);
        });
    }, [shownTab]);

    useEffect(() => {
        tabSnapshotRef.current.set(shownTab, { onlineList, directoryKey, hiddenScope });
    }, [shownTab, onlineList, directoryKey, hiddenScope]);

    // 渲染的层：访问过 + 正在退场的 + 当前（已移除的页签不再渲染）。活动层排最后，同 z-index 时画在上层。
    const tabKeySet = new Set(homeTabs.map(tab => tab.key));
    tabKeySet.add(shownTab);
    const orderedLayerKeys = Array.from(new Set([...visitedTabs, ...exitingTabs, shownTab]))
        .filter(key => tabKeySet.has(key))
        .sort((a, b) => Number(a === shownTab) - Number(b === shownTab));
    // 某层的动画状态与一级/本地两级页签共用同一套接力缩放参数。
    const layerMotion = homeSurfaceLayerMotion;

    // 单个页签层的内容：活动层用实时数据，非活动层用切走时的快照。活动层才可交互。
    const renderTabSurface = (key: LibraryHomeTabKey, isActive: boolean): React.ReactNode => {
        const snap = isActive
            ? { onlineList, directoryKey, hiddenScope }
            : tabSnapshotRef.current.get(key) ?? { onlineList, directoryKey, hiddenScope };
        const { onlineList: list, directoryKey: dirKey, hiddenScope: scope } = snap;
        const interactive = isInteractive && isActive;
        // 二级页签已挪到页头胶囊；没有卡片列表的页这里只留内容本身，不再另画一只小胶囊。
        const withOnlineTabsRow = (content: React.ReactNode) => content;
        if (key === 'folia') {
            // Folia 组：聚合歌单的卡片（不设二级页签）；新建、排序、导入、打开速记簿在右上角。
            return (
                <div className="w-full h-full flex-1" data-testid="home-folia">
                    <FoliaGrid3DView
                        playlists={localPlaylists}
                        localSongs={localSongs}
                        focusedIndex={localMusicState.focusedPlaylistIndex}
                        setFocusedIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedPlaylistIndex: index }))}
                        homeActions={homeActions}
                        directoryKey={dirKey}
                        theme={theme}
                        isDaylight={isDaylight}
                        isInteractive={interactive}
                        hasFloatingPlayer={Boolean(currentTrack)}
                        onOpenGridView={onOpenGridView}
                        declaredHomeActions={declaredActions}
                    />
                </div>
            );
        }
        if (isVideoHomeTab(key)) {
            // 在线视频：四页共用一块视图，二级页签由页头胶囊画。数据由 OnlineVideoView 从视频源读；
            // 点开视频后走本地视频那条播放链，交给 folia 播放层（不弹窗）。
            return (
                <div className="w-full h-full flex-1" data-testid="home-online-video">
                    <OnlineVideoView
                        tab={key}
                        isDaylight={isDaylight}
                        isCompact={isCompact}
                        theme={theme}
                        onPlaySong={(song, queue) => onPlaySong(song, queue, false)}
                    />
                </div>
            );
        }
        if (isOnlineHomeTab(key) && noOnlineSources) {
            // 一个音源都没启用：页都是空的，只说清为什么、去哪里启用（二级页签只剩「去启用音源」那块提示）。
            return withOnlineTabsRow(
                <HomeNoticePanel
                    testId="home-no-sources"
                    icon={Cable}
                    title={t('home.noSourcesTitle')}
                    body={t('home.noSourcesBody')}
                    isDaylight={isDaylight}
                    action={openSourceSettings ? { label: t('home.noSourcesAction'), icon: Cable, run: openSourceSettings } : undefined}
                />,
            );
        }
        if (isOnlineHomeTab(key) && activeAccountView === 'accountless') {
            return withOnlineTabsRow(
                <OnlineProviderAccountlessPanel
                    providerLabel={activeProviderLabel}
                    isDaylight={isDaylight}
                    onSearch={() => searchInputRef.current?.focus()}
                />,
            );
        }
        if (isOnlineHomeTab(key) && activeAccountView === 'resolving') {
            return withOnlineTabsRow(
                <div className="flex flex-1 w-full items-center justify-center" aria-busy="true">
                    <Loader2 className="animate-spin opacity-30" size={28} />
                </div>,
            );
        }
        if (isOnlineHomeTab(key) && activeAccountView === 'guest') {
            // One button: it opens the sign-in window, where the platform is chosen.
            return withOnlineTabsRow(<HomeLoginPanel account={account} />);
        }
        if (key === 'explore') {
            if (!online.canUseExplore) return null;
            return withOnlineTabsRow(
                <ExploreSurface
                    // Another platform or account starts from its own: how far a section was opened is not carried over.
                    key={`${activeProviderId}:${activeUser?.id ?? ''}`}
                    providerId={activeProviderId}
                    accountId={String(activeUser?.id ?? '')}
                    scope={`${activeUser?.id ?? ''}:${i18n.language}`}
                    onPlaySong={(song, queue) => onPlaySong(song, queue, false)}
                    onOpenCollection={collection => onOpenGridView?.(createOnlineGridViewCollection(collection, activeProviderId))}
                />,
            );
        }
        if (isOnlineHomeTab(key)) {
            return (
                <DesktopGrid3DSurface
                    focusMemoryScope={JSON.stringify(['online', activeProviderId, activeUser?.id ?? null, key])}
                    title={list.title}
                    mapButtonLabel={t('home.allAlbums')}
                    items={list.items}
                    focusedIndex={focusedIndex}
                    onFocusedIndexChange={setFocusedIndex}
                    onSelect={item => handleSelectCollectionCard(item as LibraryHomeCard)}
                    isLoading={list.isLoading}
                    emptyMessage={list.emptyMessage}
                    theme={theme}
                    isDaylight={isDaylight}
                    isInteractive={interactive}
                    hasFloatingPlayer={Boolean(currentTrack)}
                    playlistVisibilityScope={scope}
                    directoryKey={dirKey}
                    declaredHomeActions={declaredActions}
                />
            );
        }
        if (key === 'local') {
            return (
                <div className="w-full h-full flex-1">
                    <LocalGrid3DView
                        localSongs={localSongs}
                        localLibraryCatalog={localLibraryCatalog}
                        activeRow={localMusicState.activeRow}
                        setActiveRow={(row) => setLocalMusicState(prev => ({ ...prev, activeRow: row }))}
                        focusedFolderIndex={localMusicState.focusedFolderIndex}
                        setFocusedFolderIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedFolderIndex: index }))}
                        focusedAlbumIndex={localMusicState.focusedAlbumIndex}
                        setFocusedAlbumIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedAlbumIndex: index }))}
                        focusedArtistIndex={localMusicState.focusedArtistIndex}
                        setFocusedArtistIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedArtistIndex: index }))}
                        homeActions={homeActions}
                        directoryTreesResource={homeResources.localDirectoryTrees}
                        directoryKey={dirKey}
                        theme={theme}
                        isDaylight={isDaylight}
                        isInteractive={interactive}
                        isActive={isActive}
                        hasFloatingPlayer={Boolean(currentTrack)}
                        onOpenGridView={onOpenGridView}
                        directoryActions={directoryActions}
                        declaredHomeActions={declaredActions}
                    />
                </div>
            );
        }
        if (key === 'welfare') {
            // 只有分组入口卡，所以没有加载态、没有空态：入口卡就是这一页的全部内容。
            // 冠军横幅（整幅 100% 宽）已经随 0.7.29 的素材一起下掉，这一页现在只剩墙面自己。
            return (
                <div className="w-full h-full flex-1 flex flex-col min-h-0">
                    <div className="flex-1 min-h-0">
                        <DesktopGrid3DSurface
                            focusMemoryScope="welfare"
                            title={t('home.welfare')}
                            mapButtonLabel={t('home.allAlbums')}
                            items={welfareGroupItems}
                            focusedIndex={focusedIndex}
                            onFocusedIndexChange={setFocusedIndex}
                            onSelect={item => handleSelectWelfareCard(item as LibraryHomeCard)}
                            isLoading={false}
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={interactive}
                            hasFloatingPlayer={Boolean(currentTrack)}
                            playlistVisibilityScope={scope}
                            directoryKey={dirKey}
                            declaredHomeActions={declaredActions}
                        />
                    </div>
                </div>
            );
        }
        return (
            <div className="w-full h-full flex-1">
                <NavidromeGrid3DView
                    theme={theme}
                    isDaylight={isDaylight}
                    isInteractive={interactive}
                    isActive={isActive}
                    focusedAlbumIndex={navidromeFocusedAlbumIndex}
                    setFocusedAlbumIndex={setNavidromeFocusedAlbumIndex ?? (() => { })}
                    hasFloatingPlayer={Boolean(currentTrack)}
                    homeActions={homeActions}
                    overview={homeResources.navidromeOverview}
                    directoryKey={dirKey}
                    declaredHomeActions={declaredActions}
                    onOpenSettings={() => onOpenSettings?.('help')}
                    onOpenGridView={onOpenGridView}
                />
            </div>
        );
    };

    // 当前页签的 GridMap 显示着（含退场动画）时页头淡出；关闭时这个标记立刻翻转，页头与地图退场交叉淡入。
    // 三个首页列表的 GridMap 都经网格自己的可见性 store 记下显示的是哪个目录，不用逐个 surface 往上传。
    // 比对 directoryKey 而不是只看「有地图」：地图还开着时按 Tab 换页签，旧页的地图随层藏起来，
    // 新页的页头不该跟着一起淡掉。
    const isGridMapOpen = useGridMapVisibilityStore(
        state => state.visibleDirectoryKey !== null && state.visibleDirectoryKey === directoryKey,
    );
    // 页头淡出按「带玻璃的元素各自淡」来做：不能给页头容器加 opacity——祖先 opacity < 1 会把
    // backdrop-filter 的取样根截断在容器内，整段动画期间玻璃都不显示（与 CommandPalette 面板同一条）。
    // 元素自己的 opacity 不参与取样根判定，所以玻璃在淡出过程中一直有滤镜。
    const headerFadeStyle: React.CSSProperties = {
        opacity: isGridMapOpen ? 0 : 1,
        // opacity 排前面：它按 300ms 淡，其余属性沿用这些元素原本 150ms 的过渡（例如搜索框展开宽度）。
        transition: 'opacity 300ms ease-in-out, all 150ms',
    };
    /** 页头这几颗玻璃共用的一套底色、描边与文字色：搜索钮、桌面档的搜索框、紧凑档占满页头的搜索框。 */
    const headerGlassStyle: React.CSSProperties = {
        backgroundColor: isDaylight
            ? 'rgba(215,215,215,0.42)'
            : 'rgba(40, 40, 40, 0.42)',
        color: isDaylight ? '#000' : '#fff',
    };
    return (
        <div
            ref={gridRootRef}
            data-ponder-page-scope="grid-page"
            className={`relative w-full h-full flex flex-col font-sans overflow-hidden ${mainBg} pointer-events-auto ${bottomPadding} [@media(max-height:600px)]:hidden`}
        >

            {/* Main Header Container (fades out piece by piece while GridMap is open; see headerFadeStyle) */}
            <div
                aria-hidden={isGridMapOpen}
                inert={isGridMapOpen}
                className={`z-[20] select-none ${isGridMapOpen ? 'pointer-events-none' : ''}`}
                // 胶囊被按住放大时整条页头抬到最上层：子元素自己的 z-index 跳不出这个层叠上下文，
                // 不抬父级的话胶囊仍会被同页头里的其它控件压住。松手交还给默认的 z-[20]。
                style={{ zIndex: thumbDragging ? 2147483000 : undefined }}
            >
                {/* 页头是道推拉门：紧凑档点开搜索时，整排按钮向左滑出，搜索框从右边滑进来占满整条页头；
                收起时两边各自滑回。进出都只做 transform——不给祖先加 opacity 或 filter，那会把
                backdrop-filter 的取样根截断在容器里，玻璃在动画期间就会消失；元素自己的 opacity 不参与
                那个判定，所以页头因地图淡出仍按原来的逐个淡。这一层不裁切：扫库进度气泡是往下弹的，
                要留它出去；滑出去的两层由页面自己的 overflow-hidden 收掉。 */}
                <div className="relative">
                    <div
                        className="transition-transform duration-300 ease-out"
                        style={{ transform: collapseSearch && isCompactSearchOpen ? 'translateX(-100%)' : 'translateX(0)' }}
                    >
                        <div className="relative grid grid-cols-2 items-center w-full py-10 pl-[80px] pr-4 gap-y-0 [@media(max-height:780px)]:pb-0">
                            {/* Left title and settings */}
                            {/* relative：紧凑档的页签胶囊是 absolute 定位（见下），垂直居中要相对「这一行内容」算，
                                不能相对外面那层带 py-10 的容器——矮屏把 pb 收成 0 时容器中心会往上跑 20px，
                                胶囊会跟着上移。锚到这一行后，行高由内容决定，与底部内边距无关。 */}
                            <div className="relative flex items-center justify-start order-1 md:order-none gap-[10px]">

                                {/* 队列拼贴那颗钮已挪到浮层导航（Grid3DNav）竖栏下面，页头这边不再重复一颗。 */}
                                {scanProgress?.active && (
                                    <div
                                        className="relative ml-3"
                                        style={headerFadeStyle}
                                        onMouseEnter={() => setScanDetailsExpanded(true)}
                                        onMouseLeave={() => setScanDetailsExpanded(false)}
                                    >
                                        <button
                                            onClick={() => setScanDetailsExpanded(prev => !prev)}
                                            className="relative rounded-full p-px transition-all"
                                            style={{
                                                background: `conic-gradient(from -90deg, ${isDaylight ? (theme?.accentColor || 'rgba(17,24,39,0.92)') : 'rgba(255,255,255,0.98)'} 0deg ${scanProgressPercent * 3.6}deg, ${isDaylight ? 'rgba(24,24,27,0.16)' : 'rgba(255,255,255,0.14)'} ${scanProgressPercent * 3.6}deg 360deg)`,
                                                borderRadius: '999px'
                                            }}
                                            title={t('options.scanProgress')}
                                        >
                                            <div
                                                className={`relative flex items-center justify-center min-w-[56px] h-7 px-2.5 rounded-full backdrop-blur-md ${isDaylight ? 'bg-white/95 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]' : 'bg-zinc-950/92 text-zinc-100'
                                                }`}
                                            >
                                                <span className="relative z-10 text-[10px] font-semibold tabular-nums leading-none">
                                                    {scanProgressPercent}%
                                                </span>
                                            </div>
                                        </button>
                                        <AnimatePresence>
                                            {scanDetailsExpanded && (
                                                <motion.div
                                                    data-glass data-glass-light
                                                    initial={{ opacity: 0, y: -6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0, y: -6 }}
                                                    className={`absolute left-0 top-full mt-2 w-72 p-4 rounded-2xl border-none shadow-xl
                                                    }`}
                                                    style={{
                                                        backgroundColor: isDaylight
                                                            ? 'rgba(215,215,215,0.42)'
                                                            : 'rgba(40, 40, 40, 0.42)',
                                                        color: isDaylight ? '#000' : '#fff',
                                                    }}
                                                >
                                                    <div className="text-sm font-semibold truncate">
                                                        {t('options.scanningFolder', { folderName: scanProgress.folderName })}
                                                    </div>
                                                    <div className={`text-xs mt-1 ${isDaylight ? 'text-zinc-600' : 'text-zinc-300/70'}`}>
                                                        {t('options.scanProgressDesc')}
                                                    </div>
                                                    <div className="mt-3 flex items-center justify-between text-xs font-mono">
                                                        <span>{t('ui.progress')}</span>
                                                        <span>{Math.min(scanProgress.completedSongs, scanProgress.totalSongs)} / {scanProgress.totalSongs}</span>
                                                    </div>
                                                    <div className={`mt-2 w-full h-2 rounded-full overflow-hidden ${isDaylight ? 'bg-black/10' : 'bg-white/10'}`}>
                                                        <div
                                                            className="h-full rounded-full transition-[width] duration-300 ease-out"
                                                            style={{
                                                                width: `${scanProgress.totalSongs > 0 ? (scanProgress.completedSongs / scanProgress.totalSongs) * 100 : 0}%`,
                                                                backgroundColor: theme?.accentColor || 'var(--text-primary)'
                                                            }}
                                                        />
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                )}
                        
                                {/* 页头胶囊复用为当前一级组的二级页签（在线四页 / 本地三个 section）；
                            一级组仍由左侧竖栏切换，两边不重复。没有二级页签的组整块不画。 */}
                                {USE_HEADER_PILL && headerPillTabs.length > 0 && (
                                    <motion.div
                                        // 紧凑档里页签胶囊靠左、贴在竖栏那颗设置按钮的右边（设置钮 right=15+40=55px，
                                        // 这里对齐页头 pl-[80px] 的内容起点），不再居中。仍是 absolute 脱离文档流，
                                        // 免得被页头两列的宽度挤到右边的搜索钮上。尺寸与桌面档一致，不按视口断点缩小：
                                        // Dev 模拟 PC 时窗口能窄到 md 以下，那时也必须是桌面档的原始尺寸。
                                        // left-0：定位父级是本行内容盒（外层容器已 pl-[80px]），起点就是内容起点；
                                        // top-1/2 也按行高算，矮屏收起 pb 时不会上移。
                                        // 按下整条胶囊时连同摇杆一起以中心为锚点放大 1.1x，松手弹回。
                                        // 同时抬到最上层，放大后压在页头其它控件之上。
                                        // 中心放大时轨道左端会移动，hook 在缩放动画的每一帧同步重读轨道矩形，
                                        // 摇杆跟手才不会和指针错开。
                                        className={`origin-center rounded-full ${isCompact
                                            ? 'absolute left-0 top-1/2 -translate-y-1/2'
                                            : 'relative mt-[5px] ml-[10px] -inset-1'}`}
                                        // 容器宽度不跟着按钮集合瞬间跳变：改成读 useHomeTabThumb 测出的内容宽度
                                        // 弹簧，大类切换（在线四页 / 本地三页 / Folia 两页）时平滑伸缩。轨道按钮
                                        // 仍按自然宽度排布，玻璃背景（-inset-1）跟着容器一起变。
                                        style={{
                                            overflow: 'visible',
                                            width: trackWidth,
                                            scale: containerScale,
                                            zIndex: thumbDragging ? 2147483000 : undefined,
                                        }}
                                    >
                                        {/* 玻璃底色单独做绝对定位层，与摇杆、页签同为兄弟层级：摇杆不再嵌在玻璃元素里，
                                否则它自己的流体玻璃 backdrop 只能采到父级已经模糊过的背景，被削弱。 */}
                                        <div
                                            data-glass
                                            data-glass-light
                                            aria-hidden="true"
                                            className="absolute -inset-1 rounded-full"
                                            style={{
                                                backgroundColor: isDaylight ? 'rgba(215,215,215,0.42)' : 'rgba(40, 40, 40, 0.42)',
                                                ...headerFadeStyle,
                                            }}
                                        />
                                        {/* 色散滤镜定义（不占位、不显示）：给下面的 #distort 层当 backdrop-filter 用。
                                做法是把背景拆成 R / G / B 三个通道，红往左上、蓝往右下各错开一点、绿不动，再合回去：
                                平的地方三个通道重合、颜色不变，只有边缘因为错位才泛出彩色毛边——就是棱镜边上那种色散。
                                dx / dy 就是错开的像素量，想更明显就调大（超过 2px 文字边缘会开始发脏、像故障风）；
                                想只在一个方向散就把另一项改成 0。 */}
                                        <svg
                                            aria-hidden="true"
                                            width="0"
                                            height="0"
                                            style={{ position: 'absolute', left: 0, top: 0 }}
                                        >
                                            <filter
                                                id={DISPERSION_FILTER_ID}
                                                // 区域放宽一圈，错位后的通道才不会被边界提前切掉、在边上留下缺色的硬边。
                                                x="-20%"
                                                y="-20%"
                                                width="140%"
                                                height="140%"
                                                colorInterpolationFilters="sRGB"
                                            >
                                                <feColorMatrix
                                                    in="SourceGraphic"
                                                    type="matrix"
                                                    values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                                    result="dispR"
                                                />
                                                <feColorMatrix
                                                    in="SourceGraphic"
                                                    type="matrix"
                                                    values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                                    result="dispG"
                                                />
                                                <feColorMatrix
                                                    in="SourceGraphic"
                                                    type="matrix"
                                                    values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                                                    result="dispB"
                                                />
                                                <feOffset in="dispR" dx="-2.6" dy="-2.6" result="dispRShift" />
                                                <feOffset in="dispB" dx="2.6" dy="2.6" result="dispBShift" />
                                                {/* 三通道必须用 screen 相加，不能用 feMerge：feMerge 是「盖上去」，
                                        每个通道都是不透明的，后画的会把先画的整个盖掉，最后只剩蓝色一层。
                                        screen 在两个不透明图层上就是逐通道相加（交叠项为 0），
                                        于是三个通道重合的地方还原成原色，只有错开的那 1px 露出彩边。 */}
                                                <feBlend in="dispRShift" in2="dispG" mode="screen" result="dispRG" />
                                                <feBlend in="dispRG" in2="dispBShift" mode="screen" />
                                            </filter>
                                        </svg>
                                        {/* 摇杆：按住切换器任意处即吸附到鼠标并跟手，松手按最近页签吸附。层级与玻璃层平级，
                                pointer-events-none 让按下穿透到下面的页签轨道，不挡拖动与点击。 */}
                                        <motion.div
                                            aria-hidden="true"
                                            className={`absolute z-10 rounded-full shadow-sm pointer-events-none transition-[background-color,box-shadow] duration-200 ease-out ${thumbDragging ? 'bg-transparent z-888' : 'bg-[var(--text-accent)]/40'}`}
                                            style={{
                                                // 摇杆的放大与速度形变全部用 width / height 表达、锚点是中心（useHomeTabThumb
                                                // 里补偿好的 left / top），不再用 transform: scale：这样圆角、边框、玻璃
                                                // 位移图都按真实尺寸来，不会被非等比缩放拉歪。
                                                left: thumbBoxLeft,
                                                top: thumbBoxTop,
                                                width: thumbBoxWidth,
                                                height: thumbBoxHeight,
                                                pointerEvents: 'none',
                                                // 按住摇杆（拖动中）时去掉底色，只留摇杆自身的流体玻璃；底色与阴影的进出
                                                // 由上面的 transition 补间，松手复原时不再瞬间跳变。
                                                boxShadow: thumbDragging ? '0 0 20px #0006' : '',
                                            }}
                                            // 摇杆的 opacity 交给 framer-motion，不写 CSS transition，
                                            // 免得覆盖上面底色与阴影的补间；元素自己的 opacity 不影响 backdrop-filter。
                                            // 没有液态玻璃时拖动直接把摇杆隐藏，只留页签高亮跟手。
                                            animate={{ opacity: isGridMapOpen || (thumbDragging && !glassEffective) ? 0 : 1 }}
                                            transition={{ opacity: {
                                                duration: thumbDragging && !glassEffective ? 0 : 0.3,
                                                ease: 'easeInOut',
                                            } }}
                                        >
                                
                                            <div 
                                                data-glass
                                                data-glass-bg-global="false"
                                                data-glass-len="0.95"
                                                data-glass-strength="10"
                                                data-glass-blur="0"
                                                data-glass-bend="8"
                                                data-glass-gamma="10"
                                                data-glass-sat="1.5"
                                                className="rounded-full relative top-0 left-0"
                                                style={{
                                                    width: '100%',
                                                    height: '100%',
                                                }}
                                            ></div>
                                            {/* 色散：最外那一圈玻璃边缘的彩色分离。滤镜见上面的 #grid3d-dispersion，
                                    用 backdrop-filter 引进来——它只改「身后的画面」，所以这层自己不画任何东西。
                                    WebKit 不支持 backdrop-filter 引 SVG 滤镜（见 utils/platform），那里直接不挂，
                                    这一层就成了空 div，什么也不影响。 */}
                                            <div 
                                                id={'distort'}
                                                className="rounded-full relative top-[-100%] left-0"
                                                style={{
                                                    // 只留边缘那一圈：色散放在边缘才像玻璃棱边，铺满整块会把页签文字也染出彩边。
                                                    // 透明度渐变照前面的渐进模糊那样由内向外收紧，外面那条实线就是这层的边界。
                                                    ...frostFadeStyle,
                                                    backdropFilter: isChromiumRenderer() ? `url(#${DISPERSION_FILTER_ID})` : undefined,
                                                    maskImage: 'radial-gradient(ellipse at center, #0000 60%, #000 80%)',
                                                    width: '100%',
                                                    height: '100%',
                                                }}
                                            ></div>
                                            {/* 渐进模糊滤镜 */}
                                            <div 
                                                className="rounded-full relative top-[-200%] left-0"
                                                style={{
                                                    ...frostFadeStyle,
                                                    backdropFilter: 'blur(1px)',
                                                    maskImage: 'radial-gradient(ellipse at center, #0000 calc(100% - 50px), #000 calc(100% - 25px))',
                                                    width: '100%',
                                                    height: '100%',
                                                }}
                                            ></div>
                                            <div 
                                                className="rounded-full relative top-[-300%] left-0"
                                                style={{
                                                    ...frostFadeStyle,
                                                    backdropFilter: 'blur(2px)',
                                                    maskImage: 'radial-gradient(ellipse at center, #0000 calc(100% - 30px), #000 calc(100% - 15px))',
                                                    width: '100%',
                                                    height: '100%',
                                                }}
                                            ></div>
                                            <div 
                                                className="rounded-full relative top-[-400%] left-0"
                                                style={{
                                                    ...frostFadeStyle,
                                                    backdropFilter: 'blur(5px)',
                                                    maskImage: 'radial-gradient(ellipse at center, #0000 calc(100% - 20px), #000 calc(100% - 10px))',
                                                    width: '100%',
                                                    height: '100%',
                                                }}
                                            ></div>
                                        </motion.div>
                                        <div
                                            ref={pillTrackRef}
                                            {...thumbHandlers}
                                            style={headerFadeStyle}
                                            // w-max 让轨道恒按内容自然宽度排布：容器宽度是弹簧值，动画期间若比内容窄，
                                            // 没有 w-max 按钮会被 flex-shrink 压缩、measure 读到缩小值又驱动弹簧，形成坍缩循环。
                                            className="relative flex w-max items-center gap-0 cursor-grab active:cursor-grabbing touch-none pointer-none"
                                        >
                                            {headerPillTabs.map(tab => {
                                                const label = typeof tab.label === 'string' ? tab.label : '';
                                                return (
                                                    <span key={tab.id} title={tab.title || label} className="inline-flex">
                                                        <button
                                                            type="button"
                                                            data-home-tab
                                                            data-grid-view-tab={tab.id}
                                                            aria-current={tab.active ? 'page' : undefined}
                                                            aria-label={label || tab.title}
                                                            disabled={tab.disabled}
                                                            onClick={() => {
                                                                tab.onClick();
                                                                focusActiveSlider();
                                                            }}
                                                            className={`relative inline-flex items-center justify-center px-4 py-1.5 rounded-full font-medium transition-colors duration-300 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 text-sm ${tab.active ? activeTabBg : navPillInactiveText}`}
                                                        >
                                                            {/* 高亮项才显示图标：未选中时宽度收成 0（裁掉），选中时展开并把文字往右推一点。
                                                                宽度变化会让按钮变宽，useHomeTabThumb 的 ResizeObserver 随即重测，白摇杆跟着一起滑过去，
                                                                所以图标是「从选中的那一格长出来」，而不是先出现再让摇杆追。 */}
                                                            {tab.icon && (
                                                                <motion.span
                                                                    aria-hidden="true"
                                                                    className="relative z-20 inline-flex shrink-0 items-center justify-center overflow-hidden"
                                                                    initial={false}
                                                                    animate={tab.active
                                                                        ? { width: 14, marginRight: 5, opacity: 1 }
                                                                        : { width: 0, marginRight: 0, opacity: 0 }}
                                                                    transition={reduceMotion
                                                                        ? { duration: 0 }
                                                                        : {
                                                                            width: { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 },
                                                                            marginRight: { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 },
                                                                            opacity: { duration: 0.18, ease: 'easeOut' },
                                                                        }}
                                                                >
                                                                    {tab.icon}
                                                                </motion.span>
                                                            )}
                                                            <span className="relative z-20">{tab.label}</span>
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                            {/* 模组扩展页签与舞台入口只留在左侧竖栏；这一排只放当前组的二级页签。 */}
                                        </div>
                                    </motion.div>
                                )}
                            </div>

                            {/* Center Tab Switcher */}
                            {/* <div
                        // data-glass-jelly
                        className="flex justify-left order-3 md:order-none col-span-2 md:col-span-1"
                    >
                    </div> */}

                            {/* Right Search Bar（左边紧挨着切换在线媒体库那颗圆钮） */}
                            <div className="flex items-center justify-end gap-3 order-2 md:order-none">
                                {/* 切换在线媒体库：只在「在线音乐」页签时露出来，紧挨搜索栏左边。
                                    其它页签（Folia / 本地 / Navidrome）没有在线平台可切，就不占这一格。 */}
                                {isOnlineHomeTab(homeViewTab) && (
                                    <SwitcherPill variant="header" account={account} surfaceStyle={headerFadeStyle} />
                                )}
                                {/* 在线视频：同一位置放视频平台入口，打开的是视频平台弹窗（当前只有 bilibili 占位）。 */}
                                {isVideoHomeTab(homeViewTab) && (
                                    <button
                                        type="button"
                                        data-glass
                                        data-glass-jelly
                                        data-glass-light
                                        data-glass-bend="5"
                                        data-testid="home-video-provider-switch"
                                        onClick={() => setIsVideoProviderDialogOpen(true)}
                                        title={t('home.videoSwitchPlatform')}
                                        aria-label={t('home.videoSwitchPlatform')}
                                        className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full"
                                        style={{ ...headerGlassStyle, ...headerFadeStyle }}
                                    >
                                        <Clapperboard className="h-4 w-4 opacity-60" />
                                    </button>
                                )}
                                {collapseSearch ? (
                                // 收成圆钮的时候这里只有一颗搜索钮：点开之后整条页头交给搜索层（见下面），
                                // 页头这一排按钮一起向左滑出去。
                                    <button
                                        type="button"
                                        onClick={() => setIsCompactSearchOpen(true)}
                                        title={t('home.searchButton')}
                                        aria-label={t('home.searchButton')}
                                        aria-expanded={isCompactSearchOpen}
                                        data-testid="home-search-toggle"
                                        /* 「点外面收起」的白名单：这颗钮自己也带这个标记，点它等于先收起再打开。 */
                                        data-home-search-layer
                                        data-glass
                                        data-glass-jelly
                                        data-glass-light
                                        data-glass-bend="5"
                                        className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full"
                                        style={{ ...headerGlassStyle, ...headerFadeStyle }}
                                    >
                                        {isSearchingActive
                                            ? <Loader2 className="h-4 w-4 animate-spin opacity-40" />
                                            : <Search className="h-4 w-4 opacity-40 transition-opacity hover:opacity-100" />}
                                    </button>
                                ) : (
                                    <form
                                        ref={searchFormRef}
                                        onSubmit={handleSearch}
                                        className="relative w-full rounded-full transition-all md:w-56 focus-within:md:w-72"
                                        /* 历史面板虽然挂在 body 上，但输入框、下拉箭头都在这张表单里：
                                    「点外面收起」按这个标记判断里面／外面。 */
                                        data-home-search-layer
                                        data-glass
                                        data-glass-jelly
                                        data-glass-light
                                        style={{ ...headerGlassStyle, ...headerFadeStyle }}
                                        onBlur={event => {
                                            // 焦点离开整块（连历史面板一起）才收起，点到面板里的标签不算离开。
                                            if (!event.currentTarget.contains(event.relatedTarget)) {
                                                setIsSearchHistoryOpen(false);
                                            }
                                        }}
                                    >
                                        {isSearchingActive ? (
                                            <Loader2 className="absolute left-3 top-1/2 w-4 h-4 animate-spin opacity-40 -mt-2" />
                                        ) : (
                                            <Search
                                                className="absolute left-3 top-1/2 -translate-y-1/2 opacity-40 w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity"
                                                onClick={() => handleSearch()}
                                            />
                                        )}
                                        <input
                                            ref={searchInputRef}
                                            type="text"
                                            placeholder={isVideoHomeTab(homeViewTab) ? t('home.searchVideo') : homeViewTab === 'local' ? t('home.searchLocal') : homeViewTab === 'navidrome' ? t('home.searchNavidrome') : t('home.searchDatabase')}
                                            value={searchQuery}
                                            onChange={e => setSearchQuery(e.target.value)}
                                            onFocus={() => setIsSearchHistoryOpen(true)}
                                            onKeyDown={event => {
                                                if (event.key === 'Escape' && isSearchHistoryOpen) {
                                                    event.stopPropagation();
                                                    setIsSearchHistoryOpen(false);
                                                }
                                            }}
                                            aria-expanded={isSearchHistoryOpen && searchHistory.length > 0}
                                            aria-controls="home-search-history"
                                            className="w-full border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-white/20 transition-all placeholder:text-current placeholder:opacity-40 select-text placeholder:italic"
                                            style={{ color: 'var(--text-primary)' }}
                                        />
                                        {/* 历史面板挂在 body 上（HomeSearchHistoryPopover）：搜索框自己带
                                    backdrop-filter，面板做它的后代时玻璃取样根被截断，滤镜会整个失效。 */}
                                        <HomeSearchHistoryPopover
                                            open={isSearchHistoryOpen && searchHistory.length > 0}
                                            anchorRef={searchFormRef}
                                            align="end"
                                        >
                                            <HomeSearchHistory
                                                items={searchHistory}
                                                onPick={item => {
                                                    setSearchQuery(item);
                                                    void runSearch(item);
                                                }}
                                                onRemove={forgetSearchHistoryQuery}
                                                onClear={clearSearchHistory}
                                                isDaylight={isDaylight}
                                            />
                                        </HomeSearchHistoryPopover>
                                    </form>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 收成圆钮后展开的搜索：从右边滑进来占满整条页头（左右 padding 与页头一致，所以贴齐两侧）。
                    收起时滑回右边、同时断掉指针与焦点；输入框里的字留着，下次展开接着改。 */}
                    {collapseSearch && (
                        <div
                            className="absolute inset-0 flex items-center px-4 transition-transform duration-300 ease-out"
                            style={{
                                transform: isCompactSearchOpen ? 'translateX(0)' : 'translateX(100%)',
                                pointerEvents: isCompactSearchOpen ? 'auto' : 'none',
                            }}
                            aria-hidden={!isCompactSearchOpen}
                            inert={!isCompactSearchOpen}
                        >
                            <form
                                ref={compactSearchFormRef}
                                onSubmit={handleSearch}
                                className="relative h-10 w-full rounded-full"
                                /* 「点外面收起」的白名单：这条搜索层整体算里面（输入框、× 都在其中），
                                历史面板自己也带这个标记（它挂在 body 上，不在表单里）。 */
                                data-home-search-layer
                                data-glass
                                data-glass-jelly
                                data-glass-light
                                style={{ ...headerGlassStyle, ...headerFadeStyle }}
                            >
                                {isSearchingActive ? (
                                    <Loader2 className="absolute left-3 top-1/2 w-4 h-4 animate-spin opacity-40 -mt-2" />
                                ) : (
                                    <Search
                                        className="absolute left-3 top-1/2 -translate-y-1/2 opacity-40 w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity"
                                        onClick={() => handleSearch()}
                                    />
                                )}
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    placeholder={isVideoHomeTab(homeViewTab) ? t('home.searchVideo') : homeViewTab === 'local' ? t('home.searchLocal') : homeViewTab === 'navidrome' ? t('home.searchNavidrome') : t('home.searchDatabase')}
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    onKeyDown={e => {
                                    // Esc 先收搜索历史；历史没开时才收起整条搜索层。输入框里的字留着（下次展开接着改）。
                                        if (e.key !== 'Escape') return;
                                        e.preventDefault();
                                        if (isSearchHistoryOpen) {
                                            setIsSearchHistoryOpen(false);
                                            return;
                                        }
                                        collapseCompactSearch();
                                    }}
                                    onFocus={() => setIsSearchHistoryOpen(true)}
                                    onBlur={e => {
                                    // 没打字就离开这一块，自动收回圆钮；指针挪到同一块里的那几颗图标上不算离开。
                                        if (searchQuery.trim()) return;
                                        const next = e.relatedTarget;
                                        if (next instanceof Node && e.currentTarget.parentElement?.contains(next)) return;
                                        setIsCompactSearchOpen(false);
                                    }}
                                    className="h-10 w-full rounded-full border border-white/10 py-2 pl-10 pr-10 text-sm placeholder:italic placeholder:text-current placeholder:opacity-40 focus:border-white/20 focus:outline-none select-text"
                                    style={{ color: 'var(--text-primary)' }}
                                />
                                {/* 收起：打完字（或改到一半）不想搜了就按这个，输入框跟着滑回右边。 */}
                                <button
                                    type="button"
                                    onClick={collapseCompactSearch}
                                    title={t('home.searchClose')}
                                    aria-label={t('home.searchClose')}
                                    className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full transition-colors hover:bg-white/15"
                                >
                                    <X className="h-3.5 w-3.5 opacity-50" />
                                </button>
                                <HomeSearchHistoryPopover
                                    open={isSearchHistoryOpen && searchHistory.length > 0}
                                    anchorRef={compactSearchFormRef}
                                    align="stretch"
                                >
                                    <HomeSearchHistory
                                        items={searchHistory}
                                        onPick={item => {
                                            setSearchQuery(item);
                                            void runSearch(item);
                                        }}
                                        onRemove={forgetSearchHistoryQuery}
                                        onClear={clearSearchHistory}
                                        isDaylight={isDaylight}
                                        stretch
                                    />
                                </HomeSearchHistoryPopover>
                            </form>
                        </div>
                    )}
                </div>
            </div>

            {/* Desktop Canvas Surface。每个访问过的页签常驻一层（keep-alive）：切页签只改缩放与透明度，
                不重挂视图，所以不丢玻璃位移图、不重解码封面、不重跑各自一堆 effect。未选中层用 visibility:hidden
                藏起来（保留布局尺寸，玻璃的 ResizeObserver 不会因此重建）。
                切换是「接力放大」：旧层同时放大到 1.1 并淡出，新层从 0.9 放大回 1，两段并行、同一个弹簧，
                中途再换页签就从当前尺寸接着走，天然可打断。 */}
            <div className="relative h-full overflow-hidden">
                {orderedLayerKeys.map(key => {
                    const isActive = key === shownTab;
                    const isExiting = !isActive && exitingTabs.includes(key);
                    // 探索页是「贴满整个窗口」的：这一层自己就 fixed inset-0 铺满视口，里面的滚动区用
                    // absolute inset-0 撑满这一层，不再有 fixed 后代——所以它也能和别的页一样做缩放动画
                    // （transform 只会把 fixed 后代压回这一层的盒子，而这一层的盒子本来就是整窗）。
                    const isFixedSurface = key === 'explore';
                    return (
                        <motion.div
                            key={key}
                            // 首次挂载（第一次访问该页签）从缩小位长出来，之后靠 animate 目标变化接力。
                            initial={isActive
                                ? { scale: HOME_SURFACE_HIDDEN_SCALE, opacity: 0 }
                                : layerMotion(false, true)}
                            animate={layerMotion(isActive, isExiting)}
                            transition={reduceMotion ? { duration: 0 } : HOME_SURFACE_TRANSITION}
                            onAnimationComplete={() => {
                                if (isExiting) setExitingTabs(prev => prev.filter(k => k !== key));
                            }}
                            className={isFixedSurface
                                ? 'fixed inset-0 z-[1] flex flex-col'
                                : 'absolute inset-0 flex flex-col items-center justify-center'}
                            style={{
                                transformOrigin: 'center center',
                                willChange: isExiting ? 'transform, opacity' : undefined,
                                visibility: isActive || isExiting ? 'visible' : 'hidden',
                                pointerEvents: isActive ? 'auto' : 'none',
                                zIndex: isActive ? 3 : isExiting ? 2 : 1,
                            }}
                        >
                            <HomeTabLayerContent isActive={isActive} surface={renderTabSurface(key, isActive)} />
                        </motion.div>
                    );
                })}
            </div>

            {/* 平台切换统一挂在页头搜索栏左边（只在线音乐页签显示），这里不再放第二颗。
                返回歌词画报的箭头在播放条上，这里从来没有它。 */}

            {/* 浮层导航：两档都用左侧竖栏，顶部第一颗是设置（位置由组件自己量）。
                页头那排胶囊保留不动（对照用），两处页签指向同一份状态，点哪边都一样。
                层级压在 GridMap（z-[110]）与底部播放胶囊（z-60）之下；地图铺开、紧凑档搜索层拉出来时
                整块藏起来（invisible）。 */}
            {USE_GRID3D_NAV && (
                <Grid3DNav
                    tabs={homeTabs}
                    activeTab={homeViewTab}
                    onlineTarget={onlineGroup?.target ?? undefined}
                    videoTarget={videoGroup?.target ?? undefined}
                    onSelectTab={tab => {
                        selectHomeTab(tab);
                    }}
                    extraTabs={props.extraTabs}
                    stageEnabled={stageEnabled}
                    stageIsActive={stageIsActive}
                    onOpenStagePlayer={onOpenStagePlayer}
                    onOpenLattice={onOpenLattice
                        ? () => onOpenLattice(opensExploreWall ? 'explore' : 'queue')
                        : undefined}
                    showLattice={Boolean(onOpenLattice && currentTrack)}
                    onOpenSettings={() => onOpenSettings?.('help')}
                    updateAvailable={showUpdateIndicator !== null}
                    headerNavDragging={thumbDragging}
                    isDaylight={isDaylight}
                    className={isGridMapOpen || isCompactSearchOpen ? 'invisible' : ''}
                />
            )}

            <VideoProviderDialog
                open={isVideoProviderDialogOpen && isVideoHomeTab(homeViewTab)}
                onClose={() => setIsVideoProviderDialogOpen(false)}
                isDaylight={isDaylight}
            />

        </div>
    );
};

export default Grid3D;
