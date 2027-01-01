import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import {
    ArrowUpDown,
    Clock3,
    Compass,
    Disc3,
    FileUp,
    FolderOpen,
    FolderPlus,
    Hash,
    ListMusic,
    ListPlus,
    Loader2,
    Mic2,
    NotebookPen,
    Radio,
    RefreshCw,
    Sparkles,
    User,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { LibraryHomeSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryHomeCard, LibraryHomeGroupKey, LibraryHomeListState, LibraryHomeOnlineTab, LibraryHomeTabKey } from '../../core/home/homeModel.contract';
import { useLibraryHomeSources } from '../../core/home/useLibraryHomeSources';
import { useLibraryHomeOnline } from '../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeLocal } from '../../core/home/useLibraryHomeLocal';
import { useLibraryHomeFolia } from '../../core/home/useLibraryHomeFolia';
import { useLibraryHomeActions } from '../../core/home/useLibraryHomeActions';
import { useLibraryHomeDirectory } from '../../core/home/useLibraryHomeDirectory';
import { useLibraryHomeListRegistration, useLibraryHomeTabsRegistration } from '../../core/home/useLibraryHomeSurfaceRegistration';
import { useLibraryHomeNavidrome } from '../../core/home/navidrome/useLibraryHomeNavidrome';
import { isNavidromeHomeSection, resolveNavidromeCollectionType, type NavidromeHomeSection } from '../../core/home/navidrome/navidromeHomeModel';
import { isOnlineHomeTab, resolveOnlineTabUnavailableReason, translateHomeMessage } from '../../core/home/homeSources';
import { FOLIA_HOME_SECTIONS, isFoliaHomeSection, useFoliaHomeSectionStore } from '../../core/home/foliaHomeSection';
import { resolveFoliaHomeActions, type FoliaHomeActionId } from '../../core/home/foliaHomeModel';
import { resolveLocalHomeActions, type LocalHomeActionId } from '../../core/home/localHomeModel';
import { useLibraryAccountProviders } from '../../core/account/useLibraryAccount';
import { providerDisplayName } from '../../../i18n/providerName';
import { openLoginWindow, useLoginWindowStore } from '../../../components/login/loginWindowStore';
import { AccountPicture, PlatformMark } from '../../../components/login/PlatformMark';
import { pillProvider, rowStatus } from '../../../components/login/platformRows';
import { settingsTokens } from '../../../components/modal/settings/kit/kitTheme';
import { openSettings } from '../../../stores/useSettingsModalStore';
import { openFoliaPlaylistDialog } from '../../../components/folia-playlists/foliaPlaylistDialogStore';
import { useScratchpadStore } from '../../../stores/useScratchpadStore';
import { createOnlineGridViewCollection } from '../../../components/app/home/gridViewCollectionAdapters';
import { useOwnExploreSections } from '../../../components/app/home/explore/ownSections';
import { hasExploreWallEntries } from '../../../components/app/lattice/exploreWall';
import { openSongNoteTag } from '../../../components/song-notes/songNoteNavigation';
import { songNoteTagOfCard, useSongNoteTagCards } from '../../../components/song-notes/useSongNoteTagCards';
import { useExploreFeedStore } from '../../../stores/useExploreFeedStore';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { getActiveGridViewCollection, useCollectionNavigationStore } from '../../../stores/useCollectionNavigationStore';
import { resolveSearchSource, useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { useIsBottomLayoutCompact } from '../../../stores/useBottomDockStore';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';
import { useGlass } from '@/shinoinject/useGlass';
import BlossomHeader from './BlossomHeader';
import BlossomShelf, { type BlossomCategoryTile } from './BlossomShelf';
import BlossomDetailView, { type BlossomDetailAction, type BlossomDetailWallState } from './BlossomDetailView';
import {
    clearBlossomLeftHome,
    forgetBlossomWallMemory,
    getBlossomDetailOpen,
    hasBlossomBooted,
    markBlossomBooted,
    markBlossomLeftHome,
    setBlossomDetailOpen,
    wasBlossomLeftHome,
} from './blossomSessionMemory';
import './blossom.css';

// src/library/suites/blossom/BlossomHome.tsx
// Blossom 样式首页（Windows Media Center 极简构图 + grid 液态玻璃质感）：
// 纵向排布一级分类（Folia、当前在线音源名、本地，启用时含 Navidrome），选中项正下方横向展开二级入口：
// - Folia：歌单、标签
// - 在线音源：歌单、推荐、探索、专辑、用户（已登录显示头像 + 右下角音源图标，未登录显示音源图标）
// - 本地：文件夹、专辑、艺术家
// 聚焦项呈现为带封面拼贴或主视觉的液态玻璃卡片，其余项保持通透的大图标与文字。

const WHEEL_STEP_LOCK_MS = 220;
const KEY_REPEAT_LOCK_MS = 120;
const PANEL_GAP = 4;
const PANEL_BOTTOM_INSET = 8;
const DEFAULT_ROW_HEIGHT = 80;
const ICON_SIZE = 44;
const ICON_STROKE = 1.35;

const ONLINE_TILE_DEFS: readonly { key: LibraryHomeOnlineTab; labelKey: string; icon: React.ReactNode }[] = [
    { key: 'playlist', labelKey: 'home.playlists', icon: <ListMusic size={ICON_SIZE} strokeWidth={ICON_STROKE} /> },
    { key: 'radio', labelKey: 'home.radioTab', icon: <Radio size={ICON_SIZE} strokeWidth={ICON_STROKE} /> },
    { key: 'explore', labelKey: 'home.explore', icon: <Compass size={ICON_SIZE} strokeWidth={ICON_STROKE} /> },
    { key: 'albums', labelKey: 'home.albums', icon: <Disc3 size={ICON_SIZE} strokeWidth={ICON_STROKE} /> },
];

const FOLIA_TILE_ICONS: Record<string, React.ReactNode> = {
    playlists: <ListMusic size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    tags: <Hash size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
};

const LOCAL_TILE_ICONS: Record<string, React.ReactNode> = {
    folders: <FolderOpen size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    albums: <Disc3 size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    artists: <Mic2 size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
};

const NAVIDROME_TILE_ICONS: Record<NavidromeHomeSection, React.ReactNode> = {
    albums: <Disc3 size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    'recently-added': <Sparkles size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    'recently-played': <Clock3 size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    playlists: <ListMusic size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
    artists: <User size={ICON_SIZE} strokeWidth={ICON_STROKE} />,
};

const FOLIA_ACTION_ICONS: Record<FoliaHomeActionId, React.ReactNode> = {
    'folia-new-playlist': <ListPlus size={14} />,
    'folia-reorder-playlists': <ArrowUpDown size={14} />,
    'folia-import-playlist': <FileUp size={14} />,
    'folia-open-scratchpad': <NotebookPen size={14} />,
};

const LOCAL_ACTION_ICONS: Record<LocalHomeActionId, React.ReactNode> = {
    'import-folder': <FolderPlus size={14} />,
    'refresh-folders': <RefreshCw size={14} />,
};

type BlossomBranch = {
    key: LibraryHomeGroupKey;
    label: string;
    target: LibraryHomeTabKey | null;
    disabledReason?: string;
};

type BranchWrapMotion = {
    direction: 1 | -1;
    travel: number;
};

const BRANCH_WRAP_VARIANTS = {
    enter: ({ direction, travel }: BranchWrapMotion) => ({
        y: direction * travel,
        opacity: 0,
    }),
    center: {
        y: 0,
        opacity: 1,
    },
    exit: ({ direction, travel }: BranchWrapMotion) => ({
        y: -direction * travel,
        opacity: 0,
    }),
};

const BRANCH_WRAP_TRANSITION = {
    y: { type: 'spring' as const, stiffness: 260, damping: 30, mass: 0.95 },
    opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
};

interface BlossomBranchItemsProps {
    branches: readonly BlossomBranch[];
    activeBranchIndex: number;
    activeBranchKey: LibraryHomeGroupKey;
    panelTop: number;
    panelBottom: number;
    rowHeight: number;
    calm: boolean;
    animateBranches: boolean;
    onFirstBranchNode: (node: HTMLButtonElement | null) => void;
    onSelectBranch: (branch: BlossomBranch) => void;
}

// 渲染单轮一级分类标题：首尾越界循环退出时冻结本轮快照并禁用交互，让旧轮整体流走而不跳回新位置。
const BlossomBranchItems: React.FC<BlossomBranchItemsProps> = ({
    branches,
    activeBranchIndex,
    activeBranchKey,
    panelTop,
    panelBottom,
    rowHeight,
    calm,
    animateBranches,
    onFirstBranchNode,
    onSelectBranch,
}) => {
    const isPresent = useIsPresent();
    const [frozen, setFrozen] = useState({ branches, activeBranchIndex, activeBranchKey });
    if (
        isPresent
        && (
            frozen.branches !== branches
            || frozen.activeBranchIndex !== activeBranchIndex
            || frozen.activeBranchKey !== activeBranchKey
        )
    ) {
        setFrozen({ branches, activeBranchIndex, activeBranchKey });
    }
    const view = isPresent ? { branches, activeBranchIndex, activeBranchKey } : frozen;

    return (
        <>
            {view.branches.map((branch, index) => {
                const active = branch.key === view.activeBranchKey;
                const targetY = index <= view.activeBranchIndex
                    ? panelTop - PANEL_GAP - (view.activeBranchIndex - index + 1) * rowHeight
                    : panelBottom - PANEL_BOTTOM_INSET + (index - view.activeBranchIndex - 1) * rowHeight;
                return (
                    <motion.li
                        key={branch.key}
                        className="blossom-branch"
                        data-branch={branch.key}
                        data-open={active || undefined}
                        style={isPresent ? undefined : { pointerEvents: 'none' }}
                        initial={false}
                        animate={{ y: targetY }}
                        transition={calm || !animateBranches || !isPresent ? { duration: 0 } : {
                            type: 'spring',
                            stiffness: 300,
                            damping: 32,
                            mass: 0.9,
                        }}
                    >
                        <motion.button
                            type="button"
                            ref={isPresent && index === 0 ? onFirstBranchNode : undefined}
                            data-blossom-branch={isPresent ? branch.key : undefined}
                            data-active={active || undefined}
                            aria-expanded={active}
                            aria-hidden={!isPresent || undefined}
                            tabIndex={isPresent ? undefined : -1}
                            disabled={Boolean(branch.disabledReason) || !isPresent}
                            title={branch.disabledReason || branch.label}
                            className="blossom-branch-label"
                            initial={false}
                            animate={{
                                x: active ? -18 : 10,
                                opacity: active ? 1 : 0.36,
                                scale: active ? 1 : 0.9,
                            }}
                            transition={calm || !animateBranches || !isPresent ? { duration: 0 } : {
                                x: { type: 'spring', stiffness: 320, damping: 32, mass: 0.85 },
                                scale: { type: 'spring', stiffness: 320, damping: 32, mass: 0.85 },
                                opacity: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                            }}
                            onClick={() => {
                                if (isPresent) onSelectBranch(branch);
                            }}
                        >
                            {branch.label}
                        </motion.button>
                    </motion.li>
                );
            })}
        </>
    );
};

const collectCovers = (items: readonly { coverUrl?: string }[]): string[] => {
    const urls: string[] = [];
    for (const item of items) {
        if (item.coverUrl && !urls.includes(item.coverUrl)) {
            urls.push(item.coverUrl);
            if (urls.length >= 6) break;
        }
    }
    return urls;
};

// 仅在选中 Navidrome 分类时挂载，避免未访问时提前发起概览请求。
const BlossomNavidromeStrip: React.FC<{
    homeResources: LibraryHomeSurfaceProps['homeResources'];
    directoryKey: string;
    isDaylight: boolean;
    onOpenSettings?: () => void;
    onOpenDetail: () => void;
    stepRef: React.RefObject<((delta: 1 | -1) => void) | null>;
    branchDirection: 1 | -1;
    plateHidden?: boolean;
    plateRevealDelay?: number;
}> = ({ homeResources, directoryKey, isDaylight, onOpenSettings, onOpenDetail, stepRef, branchDirection, plateHidden, plateRevealDelay }) => {
    const { t } = useTranslation();
    const navidrome = useLibraryHomeNavidrome(homeResources.navidromeOverview);
    const { config, setSection, isLoading } = navidrome;

    useEffect(() => {
        stepRef.current = delta => {
            const count = navidrome.sections.length;
            if (count === 0) return;
            const current = Math.max(navidrome.sections.findIndex(entry => entry.active), 0);
            const next = navidrome.sections.at((((current + delta) % count) + count) % count);
            if (next) setSection(next.key);
        };
        return () => {
            stepRef.current = null;
        };
    }, [navidrome.sections, setSection, stepRef]);

    useLibraryHomeListRegistration({
        enabled: Boolean(config),
        getState: (): LibraryHomeListState => ({
            tab: 'navidrome',
            directoryKey,
            hiddenScope: 'navidrome',
            sections: navidrome.sections.map(entry => ({ id: entry.key, label: entry.label, active: entry.active })),
            items: navidrome.items,
            isLoading,
            actions: navidrome.actions.map(action => ({
                id: action.id,
                label: t(action.labelKey) || action.fallbackLabel || '',
                disabled: action.disabled,
            })),
            batchSelectionType: null,
        }),
        setSection: id => {
            if (!isNavidromeHomeSection(id)) return false;
            setSection(id);
            return true;
        },
        runAction: id => {
            const action = navidrome.actions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            void navidrome.refresh();
            return true;
        },
    });

    const tiles: BlossomCategoryTile[] = navidrome.sections.map(entry => ({
        id: entry.key,
        label: entry.label,
        icon: NAVIDROME_TILE_ICONS[entry.key],
        active: entry.active,
        title: !config ? (t('navidrome.notConfigured') || entry.label) : entry.label,
        coverUrls: collectCovers(navidrome.cardsBySection[entry.key]),
        onSelect: () => {
            if (!config && onOpenSettings) {
                onOpenSettings();
                return;
            }
            setSection(entry.key);
        },
        onClick: () => {
            if (!config && onOpenSettings) {
                onOpenSettings();
                return;
            }
            if (entry.active) onOpenDetail();
            else setSection(entry.key);
        },
        onActivate: () => {
            if (!config && onOpenSettings) {
                onOpenSettings();
                return;
            }
            onOpenDetail();
        },
    }));

    return (
        <BlossomShelf
            tiles={tiles}
            isDaylight={isDaylight}
            ariaLabel={t('navidrome.title')}
            branchKey="navidrome"
            branchDirection={branchDirection}
            plateHidden={plateHidden}
            plateRevealDelay={plateRevealDelay}
        />
    );
};

// 仅在打开 Navidrome 二级详情墙面时挂载，复用共享的 navidromeOverview 资源。
const BlossomNavidromeDetail: React.FC<{
    homeResources: LibraryHomeSurfaceProps['homeResources'];
    account: LibraryHomeSurfaceProps['account'];
    theme: LibraryHomeSurfaceProps['theme'];
    isDaylight: boolean;
    isInteractive: boolean;
    receded?: boolean;
    onBack: () => void;
    onOpenGridView?: LibraryHomeSurfaceProps['onOpenGridView'];
}> = ({ homeResources, account, theme, isDaylight, isInteractive, receded = false, onBack, onOpenGridView }) => {
    const { t } = useTranslation();
    const navidrome = useLibraryHomeNavidrome(homeResources.navidromeOverview);
    const activeSection = navidrome.sections.find(entry => entry.active) ?? navidrome.sections[0];
    const items = navidrome.cardsBySection[activeSection.key];
    const state: BlossomDetailWallState = navidrome.isLoading && items.length === 0
        ? 'loading'
        : items.length === 0
            ? 'empty'
            : 'wall';

    const actions: BlossomDetailAction[] = navidrome.actions.map(action => ({
        id: action.id,
        label: t(action.labelKey) || action.fallbackLabel || '',
        icon: action.pending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />,
        disabled: action.disabled,
        title: t(action.titleKey ?? action.labelKey) || action.fallbackLabel,
        onClick: () => {
            void navidrome.refresh();
        },
    }));

    return (
        <BlossomDetailView
            title={activeSection.label}
            subtitle={t('navidrome.title')}
            state={state}
            emptyMessage={t('navidrome.notConfigured')}
            items={items}
            actions={actions}
            onSelectItem={card => {
                homeResources.actions.openNavidromeCard(
                    card,
                    resolveNavidromeCollectionType(activeSection.key, card.id),
                    collection => onOpenGridView?.(collection),
                );
            }}
            onBack={onBack}
            theme={theme}
            isDaylight={isDaylight}
            isInteractive={isInteractive}
            receded={receded}
            sessionKey={`level1:navidrome:${activeSection.key}`}
            account={account}
        />
    );
};

const BlossomHome: React.FC<LibraryHomeSurfaceProps> = (props) => {
    const {
        account,
        homeResources,
        localSongs,
        localPlaylists,
        localLibraryCatalog,
        localMusicState,
        setLocalMusicState,
        navidromeEnabled = false,
        onOpenSettings,
        onOpenLattice,
        onOpenGridView,
        onPlaySong,
        onSearchCommitted,
        currentTrack,
        theme,
        isInteractive,
        user,
        playlists,
        cloudPlaylist = null,
    } = props;
    const { t, i18n } = useTranslation();
    const appView = useAppViewStore(state => state.view);
    const [isInitialBoot] = useState(() => !hasBlossomBooted());
    const [returnedFromOtherView] = useState(() => wasBlossomLeftHome());
    const isDaylight = useThemeSettingsStore(useShallow(state => state.isDaylight));

    useEffect(() => {
        markBlossomBooted();
        clearBlossomLeftHome();
        return () => {
            if (useAppViewStore.getState().view !== 'home') {
                markBlossomLeftHome();
            }
        };
    }, []);
    const isCompact = useIsBottomLayoutCompact();
    const calm = useReducedMotionFor('uiMicroMotion');
    const {
        searchQuery,
        setSearchQuery,
        isSearching,
        submitSearch,
    } = useSearchNavigationStore(useShallow(state => ({
        searchQuery: state.searchQuery,
        setSearchQuery: state.setSearchQuery,
        isSearching: state.isSearching,
        submitSearch: state.submitSearch,
    })));
    const searchInputRef = useRef<HTMLInputElement>(null);
    const playlistFileInputRef = useRef<HTMLInputElement>(null);
    const navidromeStepRef = useRef<((delta: 1 | -1) => void) | null>(null);

    const homeSources = useLibraryHomeSources({
        account,
        user,
        playlists,
        cloudPlaylist,
        navidromeEnabled,
        folia: true,
    });
    const { tab, setTab, tabs, groups, group, online, noOnlineSources } = homeSources;
    const activeProviderId = online.providerId;
    const activeUser = online.user;
    const activeAccountView = online.accountView;
    const { providers: accountProviders, activeProviderId: accountProviderId } = useLibraryAccountProviders(account);
    const userProvider = useMemo(
        () => pillProvider(accountProviders, accountProviderId),
        [accountProviders, accountProviderId],
    );
    const userProviderStatus = userProvider ? rowStatus(userProvider) : 'signed-out';
    const userProviderLabel = userProvider ? providerDisplayName(t, userProvider) : '';
    const userPillLanding = useLoginWindowStore(
        state => state.landing !== null && state.landing === userProvider?.providerId,
    );
    const [onlineUserFocused, setOnlineUserFocused] = useState(false);
    const [detailOpen, setDetailOpenState] = useState(() => getBlossomDetailOpen());
    const [detailOpenSeq, setDetailOpenSeq] = useState(0);
    const openDetail = useCallback(() => {
        setBlossomDetailOpen(true);
        setDetailOpenSeq(seq => seq + 1);
        setDetailOpenState(true);
    }, []);
    const closeDetail = useCallback((sessionKey?: string) => {
        if (sessionKey) forgetBlossomWallMemory(sessionKey);
        setBlossomDetailOpen(false);
        setDetailOpenState(false);
    }, []);
    const hasOpenCollection = useCollectionNavigationStore(state => Boolean(getActiveGridViewCollection(state.snapshot)));
    const accountMarkStyle = useMemo(() => ({
        ...settingsTokens(isDaylight, theme),
        '--login-edge': isDaylight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(24, 24, 28, 0.9)',
    } as React.CSSProperties), [isDaylight, theme]);

    const branches = useMemo<BlossomBranch[]>(() => (
        groups
            .filter(candidate => candidate.key !== 'video' && candidate.key !== 'welfare')
            .map(candidate => ({
                key: candidate.key,
                label: candidate.label,
                target: candidate.target,
                disabledReason: candidate.disabledReason,
            }))
    ), [groups]);

    const activeBranchIndex = Math.max(branches.findIndex(candidate => candidate.key === group), 0);
    const activeBranch = branches.at(activeBranchIndex) ?? branches.at(0);
    const activeBranchKey = activeBranch ? activeBranch.key : 'folia';

    const onlineGroup = useMemo(() => groups.find(candidate => candidate.key === 'online'), [groups]);
    const onlineList = useLibraryHomeOnline(homeResources, { ...homeSources, tab });
    const homeActions = homeResources.actions;
    const { snapshot: homeActionState, scanPercent: scanProgressPercent } = useLibraryHomeActions(homeActions);
    const { directoryKey, hiddenScope } = useLibraryHomeDirectory({
        tab,
        providerId: activeProviderId,
        localRow: localMusicState.activeRow,
    });

    // ---------- 数据预览（供聚焦卡片拼贴封面与核心列表注册） ----------
    const foliaSection = useFoliaHomeSectionStore(state => state.section);
    const setFoliaSection = useFoliaHomeSectionStore(state => state.setSection);
    const isFoliaTags = activeBranchKey === 'folia' && foliaSection === 'tags';
    const folia = useLibraryHomeFolia({ playlists: localPlaylists, localSongs });
    const tagCards = useSongNoteTagCards(activeBranchKey === 'folia');

    const local = useLibraryHomeLocal({
        localSongs,
        catalog: localLibraryCatalog,
        activeRow: localMusicState.activeRow,
    });

    const exploreAccountId = String(activeUser?.id ?? '');
    const exploreKey = `${activeProviderId}:${exploreAccountId}:${i18n.language}`;
    const exploreFeed = useExploreFeedStore(state => (state.key === exploreKey ? state.feed : null));
    const ownExploreSections = useOwnExploreSections(activeProviderId, exploreAccountId);
    const opensExploreWall = tab === 'explore' && online.canUseExplore;
    const hasExploreWall = useExploreFeedStore(state => opensExploreWall && state.key === exploreKey && hasExploreWallEntries(state.feed));

    const exploreCoverUrls = useMemo(() => {
        const urls: string[] = [];
        const sections = [...ownExploreSections, ...(exploreFeed?.sections ?? [])];
        for (const section of sections) {
            for (const item of section.items) {
                const url = item.kind === 'song'
                    ? (item.wideCoverUrl ?? item.song.album.coverUrl)
                    : (item.wideCoverUrl ?? item.collection.coverUrl);
                if (url && !urls.includes(url)) {
                    urls.push(url);
                    if (urls.length >= 6) return urls;
                }
            }
        }
        return urls;
    }, [exploreFeed, ownExploreSections]);

    // ---------- 纵向分类布局：水平栏固定正中，每个一级标题独立按目标 y 平滑上下滑动 ----------
    const stageRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const firstBranchElRef = useRef<HTMLButtonElement | null>(null);
    const wheelStepAt = useRef(0);
    const horizontalWheelStepAt = useRef(0);
    const keyRepeatAt = useRef(0);
    const prevBranchKeyRef = useRef(activeBranchKey);
    const [stageHeight, setStageHeight] = useState(0);
    const [panelHeight, setPanelHeight] = useState(0);
    const [rowHeight, setRowHeight] = useState(DEFAULT_ROW_HEIGHT);
    const [branchDirection, setBranchDirection] = useState<1 | -1>(1);
    const [branchCycle, setBranchCycle] = useState(0);
    const [animateBranches, setAnimateBranches] = useState(false);

    const handleFirstBranchNode = useCallback((node: HTMLButtonElement | null) => {
        firstBranchElRef.current = node;
    }, []);

    useLayoutEffect(() => {
        const panel = panelRef.current;
        const stage = stageRef.current;
        if (!panel || !stage) return;
        const sync = () => {
            const nextPanel = panel.offsetHeight;
            const nextStage = stage.clientHeight;
            const firstBranch = firstBranchElRef.current;
            const nextRow = firstBranch && firstBranch.offsetHeight > 0 ? firstBranch.offsetHeight : DEFAULT_ROW_HEIGHT;
            setPanelHeight(prev => (prev === nextPanel ? prev : nextPanel));
            setStageHeight(prev => (prev === nextStage ? prev : nextStage));
            setRowHeight(prev => (prev === nextRow ? prev : nextRow));
        };
        sync();
        const observer = new ResizeObserver(sync);
        observer.observe(panel);
        observer.observe(stage);
        return () => observer.disconnect();
    }, []);

    useLayoutEffect(() => {
        if (prevBranchKeyRef.current !== activeBranchKey) {
            prevBranchKeyRef.current = activeBranchKey;
            setAnimateBranches(true);
        }
    }, [activeBranchKey]);

    const layoutReady = stageHeight > 0 && panelHeight > 0;
    const panelTop = stageHeight / 2 - panelHeight / 2;
    const panelBottom = stageHeight / 2 + panelHeight / 2;
    const wrapTravel = Math.max(panelHeight + rowHeight * 1.5, panelTop + rowHeight * 0.4);
    const wrapMotion = useMemo<BranchWrapMotion>(
        () => ({ direction: branchDirection, travel: wrapTravel }),
        [branchDirection, wrapTravel],
    );

    const selectBranch = useCallback((branch: BlossomBranch, explicitDirection?: 1 | -1) => {
        if (!branch.target || branch.disabledReason) return;
        const targetIndex = branches.findIndex(candidate => candidate.key === branch.key);
        if (explicitDirection) {
            setBranchDirection(explicitDirection);
        } else if (targetIndex >= 0 && targetIndex !== activeBranchIndex) {
            setBranchDirection(targetIndex > activeBranchIndex ? 1 : -1);
        }
        props.onNativeTabSelected?.();
        setTab(branch.target);
    }, [activeBranchIndex, branches, props, setTab]);

    const stepBranch = useCallback((delta: 1 | -1) => {
        const count = branches.length;
        if (count <= 1) return;
        for (let offset = 1; offset < count; offset += 1) {
            const nextIndex = (((activeBranchIndex + delta * offset) % count) + count) % count;
            const candidate = branches.at(nextIndex);
            if (candidate && candidate.target && !candidate.disabledReason) {
                const wrapped = delta === 1
                    ? nextIndex <= activeBranchIndex
                    : nextIndex >= activeBranchIndex;
                if (wrapped) {
                    setBranchCycle(cycle => cycle + delta);
                }
                selectBranch(candidate, delta);
                return;
            }
        }
    }, [activeBranchIndex, branches, selectBranch]);

    const openOnlineUserWindow = useCallback((anchor?: Element | null) => {
        if (userProvider) {
            const pillEl = anchor?.querySelector('[data-login-pill]')
                ?? document.querySelector(`[data-blossom-home] [data-login-pill="${userProvider.providerId}"]`)
                ?? anchor;
            openLoginWindow(userProvider.providerId, pillEl);
            return;
        }
        if (window.electron) {
            openSettings('options', 'sources', null, 'sourceList');
            return;
        }
        openLoginWindow(null, anchor);
    }, [userProvider]);

    const renderOnlineUserVisual = useCallback((size: number) => {
        if (!userProvider) {
            return <User size={size >= 60 ? 52 : ICON_SIZE} strokeWidth={ICON_STROKE} />;
        }
        const signedIn = userProviderStatus === 'signed-in' && Boolean(userProvider.user);
        return (
            <span
                data-login-pill={userProvider.providerId}
                className="inline-flex items-center justify-center"
                style={{
                    ...accountMarkStyle,
                    ...(userPillLanding && signedIn ? { opacity: 0 } : undefined),
                }}
            >
                {signedIn && userProvider.user ? (
                    <AccountPicture
                        user={userProvider.user}
                        size={size}
                        providerId={userProvider.providerId}
                    />
                ) : (
                    <PlatformMark
                        providerId={userProvider.providerId}
                        label={userProviderLabel}
                        size={size}
                        ranOut={userProviderStatus === 'ran-out'}
                    />
                )}
            </span>
        );
    }, [accountMarkStyle, userPillLanding, userProvider, userProviderLabel, userProviderStatus]);

    // ---------- 构造当前一级分类下的横向二级入口 ----------
    const activeTiles = useMemo<BlossomCategoryTile[]>(() => {
        if (activeBranchKey === 'folia') {
            return FOLIA_HOME_SECTIONS.map(section => {
                const isActive = section.key === foliaSection;
                return {
                    id: section.key,
                    label: t(section.labelKey),
                    icon: FOLIA_TILE_ICONS[section.key],
                    active: isActive,
                    coverUrls: collectCovers(section.key === 'tags' ? tagCards : folia.cards),
                    onSelect: () => setFoliaSection(section.key),
                    onClick: () => {
                        if (isActive) openDetail();
                        else setFoliaSection(section.key);
                    },
                    onActivate: openDetail,
                };
            });
        }
        if (activeBranchKey === 'local') {
            return local.sections.map(section => {
                const isActive = section.key === local.activeSection.key;
                return {
                    id: section.key,
                    label: section.label,
                    icon: LOCAL_TILE_ICONS[section.key],
                    active: isActive,
                    coverUrls: collectCovers(section.cards),
                    onSelect: () => setLocalMusicState(previous => ({ ...previous, activeRow: section.row })),
                    onClick: () => {
                        if (isActive) openDetail();
                        else setLocalMusicState(previous => ({ ...previous, activeRow: section.row }));
                    },
                    onActivate: openDetail,
                };
            });
        }
        if (activeBranchKey === 'online') {
            const onlineTabMap = new Map((onlineGroup?.tabs ?? []).map(entry => [entry.key, entry]));
            const collectionCovers = collectCovers(online.collections);
            const tabTiles: BlossomCategoryTile[] = ONLINE_TILE_DEFS.map(def => {
                const resolved = onlineTabMap.get(def.key);
                const capabilityUnavailable = resolveOnlineTabUnavailableReason(online, def.key);
                const disabledReason = noOnlineSources
                    ? t('home.noSourcesTitle')
                    : resolved?.disabledReason
                        ?? (capabilityUnavailable ? translateHomeMessage(t, capabilityUnavailable) : undefined);
                const covers = def.key === 'playlist'
                    ? (tab === 'playlist' && onlineList.items.length > 0 ? collectCovers(onlineList.items) : collectionCovers)
                    : def.key === 'explore'
                        ? exploreCoverUrls
                        : (tab === def.key ? collectCovers(onlineList.items) : []);
                const isActive = !onlineUserFocused && tab === def.key;
                return {
                    id: def.key,
                    label: resolved ? resolved.label : t(def.labelKey),
                    icon: def.icon,
                    active: isActive,
                    disabled: Boolean(disabledReason),
                    title: disabledReason,
                    coverUrls: covers,
                    onSelect: () => {
                        if (!disabledReason) {
                            setOnlineUserFocused(false);
                            setTab(def.key);
                        }
                    },
                    onClick: () => {
                        if (disabledReason) return;
                        if (isActive) {
                            openDetail();
                        } else {
                            setOnlineUserFocused(false);
                            setTab(def.key);
                        }
                    },
                    onActivate: () => {
                        if (!disabledReason) openDetail();
                    },
                };
            });
            const isSignedIn = userProviderStatus === 'signed-in' && Boolean(userProvider?.user);
            const signedInNickname = isSignedIn ? userProvider?.user?.nickname.trim() : '';
            const userTileLabel = isSignedIn
                ? (signedInNickname || t('libraryBlossom.user'))
                : t('login.rowSignedOut');
            const userTile: BlossomCategoryTile = {
                id: 'user',
                label: userTileLabel,
                icon: renderOnlineUserVisual(ICON_SIZE),
                heroContent: renderOnlineUserVisual(72),
                glyphClassName: userProvider ? 'blossom-tile-glyph-media' : undefined,
                active: onlineUserFocused,
                title: isSignedIn && userProvider?.user
                    ? `${userProvider.user.nickname} · ${userProviderLabel}`
                    : (userProviderLabel
                        ? `${t('login.rowSignedOut')} · ${userProviderLabel}`
                        : t('home.switchOnlineProvider')),
                onSelect: () => setOnlineUserFocused(true),
                onClick: event => {
                    setOnlineUserFocused(true);
                    openOnlineUserWindow(event.currentTarget);
                },
                onActivate: () => openOnlineUserWindow(),
            };
            return [...tabTiles, userTile];
        }
        return [];
    }, [
        activeBranchKey,
        exploreCoverUrls,
        folia.cards,
        foliaSection,
        local.activeSection.key,
        local.sections,
        noOnlineSources,
        online,
        onlineGroup?.tabs,
        onlineList.items,
        onlineUserFocused,
        openDetail,
        openOnlineUserWindow,
        renderOnlineUserVisual,
        setFoliaSection,
        setLocalMusicState,
        setTab,
        t,
        tab,
        tagCards,
        userProvider,
        userProviderLabel,
        userProviderStatus,
    ]);

    const stepHorizontalTile = useCallback((delta: 1 | -1) => {
        if (activeBranchKey === 'navidrome') {
            navidromeStepRef.current?.(delta);
            return;
        }
        if (activeTiles.length === 0) return;
        const currentIndex = Math.max(activeTiles.findIndex(tile => tile.active), 0);
        for (let offset = 1; offset <= activeTiles.length; offset += 1) {
            const candidate = activeTiles.at((((currentIndex + delta * offset) % activeTiles.length) + activeTiles.length) % activeTiles.length);
            if (candidate && !candidate.disabled) {
                candidate.onSelect();
                return;
            }
        }
    }, [activeBranchKey, activeTiles]);

    // 滚轮同时支持纵向切一级分类、横向/Shift+滚轮切二级入口（打开二级详情墙面时交还给墙面滚动）。
    useEffect(() => {
        const stage = stageRef.current;
        if (!stage || !isInteractive || detailOpen) return;
        const onWheel = (event: WheelEvent) => {
            const horizontalIntent = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
            if (horizontalIntent) {
                const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
                if (Math.abs(delta) < 4) return;
                event.preventDefault();
                const now = Date.now();
                if (now - horizontalWheelStepAt.current < WHEEL_STEP_LOCK_MS) return;
                horizontalWheelStepAt.current = now;
                stepHorizontalTile(delta > 0 ? 1 : -1);
                return;
            }
            if (Math.abs(event.deltaY) < 4) return;
            event.preventDefault();
            const now = Date.now();
            if (now - wheelStepAt.current < WHEEL_STEP_LOCK_MS) return;
            wheelStepAt.current = now;
            stepBranch(event.deltaY > 0 ? 1 : -1);
        };
        stage.addEventListener('wheel', onWheel, { passive: false });
        return () => stage.removeEventListener('wheel', onWheel);
    }, [detailOpen, isInteractive, stepBranch, stepHorizontalTile]);

    // 全局上下左右按键导航：进入首页即可直接用方向键在纵向一级分类与横向二级入口间灵活移动。
    useEffect(() => {
        if (!isInteractive || detailOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (hasBlockingWindow()) return;
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
            ) {
                return;
            }
            if (event.key === 'Enter') {
                if (target instanceof HTMLElement && target.closest('button, a')) return;
                const focusedTile = activeTiles.find(tile => tile.active);
                if (focusedTile?.onActivate) {
                    event.preventDefault();
                    focusedTile.onActivate();
                }
                return;
            }
            if (
                event.key !== 'ArrowUp'
                && event.key !== 'ArrowDown'
                && event.key !== 'ArrowLeft'
                && event.key !== 'ArrowRight'
            ) {
                return;
            }
            event.preventDefault();
            if (event.repeat) {
                const now = performance.now();
                if (now - keyRepeatAt.current < KEY_REPEAT_LOCK_MS) return;
                keyRepeatAt.current = now;
            }
            if (event.key === 'ArrowDown') stepBranch(1);
            else if (event.key === 'ArrowUp') stepBranch(-1);
            else if (event.key === 'ArrowRight') stepHorizontalTile(1);
            else stepHorizontalTile(-1);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activeTiles, detailOpen, isInteractive, stepBranch, stepHorizontalTile]);

    // ---------- 注册首页 surface 句柄 ----------
    useLibraryHomeTabsRegistration({
        getState: () => ({ active: tab, tabs, groups }),
        setTab: key => {
            const target = tabs.find(candidate => candidate.key === key);
            if (!target || (target.disabledReason && !groups.some(candidate => candidate.target === key))) return false;
            props.onNativeTabSelected?.();
            setOnlineUserFocused(false);
            setTab(key);
            return true;
        },
        cycleTab: delta => {
            stepBranch(delta);
            return true;
        },
    });

    const onlineBlocked = noOnlineSources
        || activeAccountView === 'accountless'
        || activeAccountView === 'resolving'
        || activeAccountView === 'guest';

    useLibraryHomeListRegistration({
        enabled: activeBranchKey === 'folia',
        getState: (): LibraryHomeListState => ({
            tab: 'folia',
            directoryKey: isFoliaTags ? `${directoryKey}:tags` : directoryKey,
            hiddenScope: 'local',
            sections: FOLIA_HOME_SECTIONS.map(entry => ({
                id: entry.key,
                label: t(entry.labelKey),
                active: entry.key === foliaSection,
            })),
            items: isFoliaTags ? tagCards : folia.cards,
            isLoading: false,
            actions: [],
            batchSelectionType: null,
        }),
        setSection: id => {
            if (!isFoliaHomeSection(id)) return false;
            setFoliaSection(id);
            return true;
        },
        runAction: () => false,
    });

    useLibraryHomeListRegistration({
        enabled: isOnlineHomeTab(tab) && tab !== 'explore' && !onlineBlocked,
        getState: (): LibraryHomeListState => ({
            tab,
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

    useLibraryHomeListRegistration({
        enabled: activeBranchKey === 'local',
        getState: (): LibraryHomeListState => ({
            tab: 'local',
            directoryKey,
            hiddenScope: 'local',
            sections: local.sections.map(section => ({
                id: section.key,
                label: section.label,
                active: section.key === local.activeSection.key,
            })),
            items: local.activeSection.cards,
            isLoading: false,
            actions: [],
            batchSelectionType: local.batchSelectionType,
        }),
        setSection: id => {
            const target = local.sections.find(candidate => candidate.key === id);
            if (!target) return false;
            setLocalMusicState(previous => ({ ...previous, activeRow: target.row }));
            return true;
        },
        runAction: () => false,
    });

    const handleSearch = async (event?: React.SyntheticEvent, pickedQuery?: string) => {
        event?.preventDefault();
        const query = (pickedQuery ?? searchQuery).trim();
        if (!query) return;
        const source = isOnlineHomeTab(tab) ? activeProviderId : resolveSearchSource(tab);
        const didSearch = await submitSearch({
            query,
            sourceTab: source,
            deps: {
                localSongs,
                localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
        });
        if (didSearch) onSearchCommitted(query, source);
    };

    const activeTile = activeTiles.find(tile => tile.active);

    const detailContent = useMemo<{
        title: string;
        subtitle?: string;
        state: BlossomDetailWallState;
        emptyMessage?: string;
        items: readonly LibraryHomeCard[];
    }>(() => {
        const branchLabel = activeBranch?.label ?? '';
        const tileLabel = activeTile?.label ?? branchLabel;
        if (activeBranchKey === 'folia') {
            const items = isFoliaTags ? tagCards : folia.cards;
            return {
                title: tileLabel,
                subtitle: branchLabel,
                state: items.length > 0 ? 'wall' : 'empty',
                emptyMessage: t(isFoliaTags ? 'home.foliaTagsEmpty' : 'home.foliaEmpty'),
                items,
            };
        }
        if (activeBranchKey === 'local') {
            const items = local.activeSection.cards;
            return {
                title: tileLabel,
                subtitle: branchLabel,
                state: items.length > 0 ? 'wall' : 'empty',
                emptyMessage: t('home.loadingLibrary'),
                items,
            };
        }
        if (activeBranchKey === 'online') {
            if (noOnlineSources) {
                return {
                    title: tileLabel,
                    subtitle: branchLabel,
                    state: 'empty',
                    emptyMessage: t('home.noSourcesBody'),
                    items: [],
                };
            }
            if (activeAccountView === 'resolving') {
                return { title: tileLabel, subtitle: branchLabel, state: 'loading', items: [] };
            }
            if (activeAccountView === 'guest') {
                return { title: tileLabel, subtitle: branchLabel, state: 'guest', items: [] };
            }
            if (activeAccountView === 'accountless') {
                return {
                    title: tileLabel,
                    subtitle: branchLabel,
                    state: 'empty',
                    emptyMessage: t('home.accountless', { provider: online.providerLabel }),
                    items: [],
                };
            }
            if (tab === 'explore' && online.canUseExplore) {
                return { title: tileLabel, subtitle: branchLabel, state: 'explore', items: [] };
            }
            const items = onlineList.items;
            return {
                title: tileLabel,
                subtitle: branchLabel,
                state: onlineList.isLoading && items.length === 0 ? 'loading' : items.length > 0 ? 'wall' : 'empty',
                emptyMessage: onlineList.emptyMessage,
                items,
            };
        }
        return { title: tileLabel, subtitle: branchLabel, state: 'empty', items: [] };
    }, [
        activeAccountView,
        activeBranch?.label,
        activeBranchKey,
        activeTile?.label,
        folia.cards,
        isFoliaTags,
        local.activeSection.cards,
        noOnlineSources,
        online.canUseExplore,
        online.providerLabel,
        onlineList.emptyMessage,
        onlineList.isLoading,
        onlineList.items,
        t,
        tab,
        tagCards,
    ]);

    const detailActions = useMemo<BlossomDetailAction[]>(() => {
        if (activeBranchKey === 'folia') {
            return resolveFoliaHomeActions({
                reorderableCount: folia.reorderableCount,
                importingPlaylist: homeActionState.importingPlaylist,
            })
                .filter(action => !isFoliaTags || action.id === 'folia-open-scratchpad')
                .map(action => ({
                    id: action.id,
                    label: t(action.labelKey),
                    icon: action.pending ? <Loader2 size={14} className="animate-spin" /> : FOLIA_ACTION_ICONS[action.id],
                    disabled: action.disabled,
                    title: t(action.titleKey ?? action.labelKey),
                    onClick: () => {
                        if (action.id === 'folia-new-playlist') openFoliaPlaylistDialog('create');
                        else if (action.id === 'folia-reorder-playlists') openFoliaPlaylistDialog('reorder');
                        else if (action.id === 'folia-import-playlist') playlistFileInputRef.current?.click();
                        else useScratchpadStore.getState().setOpen(true);
                    },
                }));
        }
        if (activeBranchKey === 'local') {
            return resolveLocalHomeActions(homeActionState).map(action => ({
                id: action.id,
                label: t(action.labelKey),
                icon: action.pending ? <Loader2 size={14} className="animate-spin" /> : LOCAL_ACTION_ICONS[action.id],
                disabled: action.disabled,
                title: t(action.titleKey ?? action.labelKey),
                onClick: () => {
                    if (action.id === 'import-folder') void homeActions.importFolder();
                    else void homeActions.refreshFolders();
                },
            }));
        }
        return [];
    }, [activeBranchKey, folia.reorderableCount, homeActionState, homeActions, isFoliaTags, t]);

    const handleSelectDetailItem = useCallback((item: LibraryHomeCard, index: number) => {
        if (hasOpenCollection) return;
        if (activeBranchKey === 'folia') {
            if (isFoliaTags) {
                const tagKey = songNoteTagOfCard(tagCards[index] ?? {});
                if (tagKey) openSongNoteTag(tagKey);
                return;
            }
            const groupItem = folia.groups.at(index);
            if (groupItem) homeActions.openLocalGroup(groupItem, collection => onOpenGridView(collection));
            return;
        }
        if (activeBranchKey === 'local') {
            const groupItem = local.activeSection.groups.at(index);
            if (groupItem) homeActions.openLocalGroup(groupItem, collection => onOpenGridView(collection));
            return;
        }
        if (activeBranchKey === 'online') {
            void homeActions.openOnlineCard(item, activeProviderId, collection => onOpenGridView(collection));
        }
    }, [activeBranchKey, activeProviderId, folia.groups, hasOpenCollection, homeActions, isFoliaTags, local.activeSection.groups, onOpenGridView, tagCards]);

    useGlass();

    const mainBg = isDaylight ? 'bg-white/40' : 'bg-black/20';
    const bottomPadding = currentTrack ? (isCompact ? 'pb-28' : 'pb-32') : '';
    const hideHomeLayer = detailOpen || hasOpenCollection || appView !== 'home';
    const animateInitialBoot = !calm && isInitialBoot && !returnedFromOtherView && !hideHomeLayer;
    const animateHomeEnter = animateInitialBoot || (!calm && returnedFromOtherView && !hideHomeLayer);
    const homeEnterEase = animateInitialBoot ? [0.16, 1, 0.3, 1] as const : [0.22, 1, 0.36, 1] as const;
    const plateRevealDelay = !calm ? 0.43 : undefined;
    const searchPlaceholder = activeBranchKey === 'local'
        ? t('home.searchLocal')
        : activeBranchKey === 'navidrome'
            ? t('home.searchNavidrome')
            : t('home.searchDatabase');

    return (
        <div
            className={`relative flex h-full w-full flex-col overflow-hidden font-sans ${mainBg} ${bottomPadding}`}
            data-blossom-home
            data-daylight={isDaylight || undefined}
            data-detail-open={hideHomeLayer || undefined}
            data-ponder-page-scope="none"
        >
            <motion.div
                className="relative"
                initial={animateHomeEnter ? { scale: 1.05, opacity: 0 } : false}
                animate={hideHomeLayer ? { scale: 1.05, opacity: 0 } : { scale: 1, opacity: 1 }}
                transition={calm ? { duration: 0 } : {
                    duration: 0.26,
                    ease: homeEnterEase,
                }}
                style={{
                    zIndex: hideHomeLayer ? 10 : 40,
                    transformOrigin: '50% 50vh',
                    pointerEvents: hideHomeLayer ? 'none' : undefined,
                    visibility: hasOpenCollection ? 'hidden' : 'visible',
                }}
            >
                <BlossomHeader
                    isDaylight={isDaylight}
                    theme={theme}
                    showLattice={Boolean(onOpenLattice && (currentTrack || hasExploreWall))}
                    onOpenSettings={() => onOpenSettings?.('help')}
                    onOpenLattice={onOpenLattice ? () => onOpenLattice(opensExploreWall ? 'explore' : 'queue') : undefined}
                    scanProgress={homeActionState.scan}
                    scanProgressPercent={scanProgressPercent}
                    searchInputRef={searchInputRef}
                    searchQuery={searchQuery}
                    onSearchQueryChange={setSearchQuery}
                    searchPlaceholder={searchPlaceholder}
                    isSearching={isSearching}
                    onSubmitSearch={event => {
                        void handleSearch(event);
                    }}
                    onPickSearchHistory={query => {
                        setSearchQuery(query);
                        void handleSearch(undefined, query);
                    }}
                />
            </motion.div>

            <div
                ref={stageRef}
                className="blossom-tree-stage"
                data-blossom-tree
                style={{
                    zIndex: hideHomeLayer ? 10 : 35,
                    pointerEvents: hideHomeLayer ? 'none' : undefined,
                    visibility: hasOpenCollection ? 'hidden' : 'visible',
                }}
            >
                <motion.div
                    className="blossom-tree-mask"
                    style={{ transformOrigin: 'center center' }}
                    initial={animateHomeEnter ? { scale: 1.12, x: 48, y: -36, opacity: 0, filter: 'blur(10px)' } : false}
                    animate={hideHomeLayer ? { scale: 1.12, x: 48, y: -36, opacity: 0, filter: 'blur(10px)' } : { scale: 1, x: 0, y: 0, opacity: 1, filter: 'blur(0px)' }}
                    transition={calm ? { duration: 0 } : {
                        duration: 0.5,
                        delay: hideHomeLayer ? 0.04 : 0,
                        ease: homeEnterEase,
                    }}
                >
                    <AnimatePresence initial={false} custom={wrapMotion}>
                        <motion.ul
                            key={branchCycle}
                            className="blossom-tree"
                            aria-label={t('libraryBlossom.navLabel')}
                            custom={wrapMotion}
                            variants={BRANCH_WRAP_VARIANTS}
                            initial={calm ? false : 'enter'}
                            animate="center"
                            exit={calm ? { opacity: 0, filter: 'blur(0px)' } : 'exit'}
                            transition={calm ? { duration: 0 } : BRANCH_WRAP_TRANSITION}
                            style={{ visibility: layoutReady ? 'visible' : 'hidden' }}
                        >
                            <BlossomBranchItems
                                branches={branches}
                                activeBranchIndex={activeBranchIndex}
                                activeBranchKey={activeBranchKey}
                                panelTop={panelTop}
                                panelBottom={panelBottom}
                                rowHeight={rowHeight}
                                calm={calm}
                                animateBranches={animateBranches}
                                onFirstBranchNode={handleFirstBranchNode}
                                onSelectBranch={selectBranch}
                            />
                        </motion.ul>
                    </AnimatePresence>
                </motion.div>

                <div ref={panelRef} className="blossom-tree-panel" data-blossom-panel>
                    <motion.div
                        className="blossom-panel-body"
                        style={{ transformOrigin: 'center center' }}
                        initial={animateHomeEnter ? { scale: 1.18, x: 56, y: 40, opacity: 0 } : false}
                        animate={hideHomeLayer ? { scale: 1.18, x: 56, y: 40, opacity: 0 } : { scale: 1, x: 0, y: 0, opacity: 1 }}
                        transition={calm ? { duration: 0 } : {
                            duration: 0.28,
                            delay: hideHomeLayer ? 0 : 0.15,
                            ease: homeEnterEase,
                        }}
                    >
                        {activeBranchKey === 'navidrome' ? (
                            <BlossomNavidromeStrip
                                homeResources={homeResources}
                                directoryKey={directoryKey}
                                isDaylight={isDaylight}
                                onOpenSettings={() => onOpenSettings?.('help')}
                                onOpenDetail={openDetail}
                                stepRef={navidromeStepRef}
                                branchDirection={branchDirection}
                                plateHidden={hideHomeLayer}
                                plateRevealDelay={plateRevealDelay}
                            />
                        ) : (
                            <BlossomShelf
                                tiles={activeTiles}
                                isDaylight={isDaylight}
                                ariaLabel={activeBranch?.label}
                                branchKey={activeBranchKey}
                                branchDirection={branchDirection}
                                plateHidden={hideHomeLayer}
                                plateRevealDelay={plateRevealDelay}
                            />
                        )}
                    </motion.div>
                </div>
            </div>

            <AnimatePresence>
                {detailOpen && (
                    activeBranchKey === 'navidrome' ? (
                        <BlossomNavidromeDetail
                            key={`detail-${detailOpenSeq}-navidrome`}
                            homeResources={homeResources}
                            account={account}
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={isInteractive}
                            receded={hasOpenCollection}
                            onBack={closeDetail}
                            onOpenGridView={onOpenGridView}
                        />
                    ) : (
                        <BlossomDetailView
                            key={`detail-${detailOpenSeq}-${activeBranchKey}-${activeTile?.id ?? tab}`}
                            title={detailContent.title}
                            subtitle={detailContent.subtitle}
                            state={detailContent.state}
                            emptyMessage={detailContent.emptyMessage}
                            items={detailContent.items}
                            actions={detailActions}
                            onSelectItem={handleSelectDetailItem}
                            onBack={() => closeDetail(`level1:${activeBranchKey}:${activeTile?.id ?? tab}`)}
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={isInteractive}
                            receded={hasOpenCollection}
                            sessionKey={`level1:${activeBranchKey}:${activeTile?.id ?? tab}`}
                            account={account}
                            explore={{
                                providerId: activeProviderId,
                                accountId: exploreAccountId,
                                scope: `${exploreAccountId}:${i18n.language}`,
                                onPlaySong: (song, queue) => onPlaySong(song, queue, false),
                                onOpenCollection: collection => onOpenGridView(createOnlineGridViewCollection(collection, activeProviderId)),
                            }}
                        />
                    )
                )}
            </AnimatePresence>

            <input
                ref={playlistFileInputRef}
                type="file"
                accept=".m3u,.m3u8,.pls,.json"
                className="hidden"
                onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void homeActions.importPlaylistFile(file);
                }}
            />
        </div>
    );
};

export default BlossomHome;
