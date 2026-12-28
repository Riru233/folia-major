import React, { useEffect, useMemo } from 'react';
import FloatingPlayerControls from '../../FloatingPlayerControls';
import DockedPlayerBar from '../../docked-player/DockedPlayerBar';
import SearchWorkspace from '../search/SearchWorkspace';
import DevDebugOverlay from '../../DevDebugOverlay';
import MemoryMonitorWindow from '../../debug/MemoryMonitorWindow';
import NowPlayingToast from './NowPlayingToast';
import HifiSignalPathPanel from '../../hifi/HifiSignalPathPanel';
import type { AppOverlaysModel } from './buildAppOverlaysModel';
import { countRender } from '../../../dev/renderCount';
import { useLatticeControlsStore } from '../../../stores/useLatticeControlsStore';
import { useBottomDockStore } from '../../../stores/useBottomDockStore';
import { useBottomLayoutTracking } from '../../../hooks/useBottomLayoutTracking';
import { useNowPlayingCardLayoutStore } from './now-playing-toast/nowPlayingCardLayoutStore';
import { useTrackEndCountdownStore, withTrackEndCountdown } from './now-playing-toast/trackEndCountdownStore';
import { useTransitionBorderCue } from './now-playing-toast/useTransitionBorderCue';
import { useEffectivePlayerBarStyle } from '../../../hooks/useEffectivePlayerBarStyle';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { useDeviceSimulationStore } from '../../../stores/useDeviceSimulationStore';
import { isDesktopApp } from '../../../utils/platform';
import { COMPACT_BOTTOM_LAYOUT_ENTER_BELOW_PX } from '../../../utils/playerBottomBarLayout';
import OffsetTuningBar from './OffsetTuningBar';
import MiniModePromptHost from '../mini-mode/MiniModePromptHost';
import { useMiniModePreviewSync } from '../mini-mode/useMiniModePreview';
import { useOffsetTuningStore } from '../../../shinoinject/lab/videoBackground/useOffsetTuningStore';

// 用户说的「窗口进紧凑档」是宽度这件事；PC 档的胶囊本体仍是桌面宽屏档，只有卡片改成贴胶囊上方。
const PC_CARD_ABOVE_BAR_WIDTH_QUERY = `(max-width: ${COMPACT_BOTTOM_LAYOUT_ENTER_BELOW_PX - 0.02}px)`;

// Centralized app-level overlay renderer so App.tsx does not mount leaf overlays directly.
type AppOverlaysProps = {
    model: AppOverlaysModel;
};

const AppOverlays: React.FC<AppOverlaysProps> = ({ model }) => {
    countRender('AppOverlays');
    const isCurrentSongPosterVisible = useLatticeControlsStore(state => state.isCurrentSongPosterVisible);
    // 底部播放条的两套外观互斥：浮动胶囊（可拖动）或贴底的停靠栏，由外观设置决定。
    // 迷你档（窗口高度太矮）例外：这一档强制走停靠栏，浮动外观放不下。
    const playerBarStyle = useEffectivePlayerBarStyle();
    // 主窗口按宽度在紧凑档和桌面档之间切换（progress-bar v3）。紧凑档里卡片收进胶囊左端，这里不再单独画它；
    // 拖卡片位置的时候例外（那是给宽屏用的位置，得让人看见卡片才能拖）。
    useBottomLayoutTracking();
    useMiniModePreviewSync();
    const isCompact = useBottomDockStore(state => state.layout === 'compact');
    const isPositioningCard = useNowPlayingCardLayoutStore(state => state.isPositioning);
    // PC 端即使窗口缩到宽度紧凑范围也保持 layout=desktop（胶囊是原封不动的桌面宽屏档）；
    // 这里只看窗口宽度，决定卡片要不要从原来的左下角挪到胶囊正上方。
    const isPcWidthCompact = useMediaQuery(PC_CARD_ABOVE_BAR_WIDTH_QUERY);
    const device = useDeviceSimulationStore(state => state.device);
    const isPcSurface = isDesktopApp() || device === 'pc';
    const {
        searchOverlay,
        debugOverlay,
        memoryMonitor,
        floatingControls: rawFloatingControls,
        nowPlayingToast: rawNowPlayingToast,
    } = model;

    // 模型里的 isNextUp 只算混音。普通曲末的倒计时每首歌翻两次，放在 App 里每翻一次整棵重渲染一遍，
    // 所以在这里读，合进卡片和胶囊拿到的 props；没在倒计时就原样传下去。
    const isTrackEndCountdownActive = useTrackEndCountdownStore(state => state.active);
    const nowPlayingToast = useMemo(
        () => withTrackEndCountdown(rawNowPlayingToast, isTrackEndCountdownActive),
        [rawNowPlayingToast, isTrackEndCountdownActive],
    );
    const floatingControls = useMemo(() => {
        const controls = rawFloatingControls;
        const card = withTrackEndCountdown(controls?.card, isTrackEndCountdownActive);
        return controls && card !== controls.card ? { ...controls, card } : controls;
    }, [rawFloatingControls, isTrackEndCountdownActive]);

    // 「在画面中调整」音画偏移：设置里的按钮打开它，并把人送到歌词画报上，悬浮窗常驻在播放条上方。
    const isOffsetTuningOpen = useOffsetTuningStore(state => state.isOpen);
    const navigateToPlayer = floatingControls?.onNavigateToPlayer;
    const currentView = floatingControls?.currentView;
    useEffect(() => {
        if (!isOffsetTuningOpen || !navigateToPlayer) return;
        if (currentView !== 'player') navigateToPlayer();
    }, [isOffsetTuningOpen, navigateToPlayer, currentView]);

    const showPlayerBar = Boolean(floatingControls)
        && (floatingControls!.currentView !== 'lattice' || !isCurrentSongPosterVisible);

    const showsCapsule = Boolean(floatingControls)
        && (floatingControls?.currentView !== 'lattice' || !isCurrentSongPosterVisible);
    // 紧凑档里卡片在胶囊左端；胶囊不在（播放页关掉了进度条、Lattice 上当前歌海报盖着）时卡片退回宽屏的样子，
    // 不能两边都不画。胶囊在但隐身了（播放页控件自动隐藏、纯歌词页）时，卡片必须在场的几种情况（常驻、
    // 预告下一首、混音描边）也退回宽屏的样子；限时显示的那次报幕不退，否则每次控件一隐藏卡片就重新弹一次。
    const transitionCue = useTransitionBorderCue();
    const cardMustStay = nowPlayingToast !== null && nowPlayingToast !== undefined
        && (nowPlayingToast.mode === 'always' || nowPlayingToast.isNextUp === true || transitionCue !== null);
    const capsuleCarriesCard = isCompact && showsCapsule && !floatingControls?.hideControlBar
        && !(floatingControls?.isHidden && cardMustStay);
    // 卡片贴胶囊正上只发生在「PC 桌面档胶囊 + 窗口宽度进紧凑范围 + 胶囊确实在场」。
    // 移动端旧紧凑档仍由胶囊左端承载卡片，不走这一支；定位卡片时要让人看见原来的落点。
    const pcCardAboveBar = !isCompact && isPcSurface && isPcWidthCompact
        && playerBarStyle === 'floating' && showPlayerBar && showsCapsule
        && !floatingControls?.hideControlBar && !floatingControls?.isHidden
        && !isPositioningCard;

    return (
        <>
            {searchOverlay && <SearchWorkspace {...searchOverlay} />}

            {debugOverlay && <DevDebugOverlay {...debugOverlay} />}

            {memoryMonitor && <MemoryMonitorWindow {...memoryMonitor} />}

            {/* 迷你播放器的提示页：主进程把窗口缩成 600×250 时才画，盖住整窗（那时它就是整个画面）。 */}
            <MiniModePromptHost />
            
            {/* 停靠栏只取它自己要的那几项：歌名 / 歌手 / 封面它自己从播放 store 读，
                其余回调与状态来自这份模型（与浮动胶囊同一份来源，两套外观看到的是同一首歌）。 */}
            {showPlayerBar && floatingControls && playerBarStyle === 'docked' && (
                <DockedPlayerBar
                    playerState={floatingControls.playerState}
                    currentTime={floatingControls.currentTime}
                    duration={floatingControls.duration}
                    canTogglePlay={floatingControls.canTogglePlay}
                    loopMode={floatingControls.loopMode}
                    onSeek={floatingControls.onSeek}
                    onTogglePlay={floatingControls.onTogglePlay}
                    onToggleLoop={floatingControls.onToggleLoop}
                    noTrackText={floatingControls.noTrackText}
                    // primaryColor={floatingControls.primaryColor}
                    // secondaryColor={floatingControls.secondaryColor}
                    isDaylight={floatingControls.isDaylight}
                    hideControlBar={floatingControls.hideControlBar}
                    controlsDisabled={floatingControls.controlsDisabled}
                    trackNavigation={floatingControls.trackNavigation}
                    slotPrimary={floatingControls.slotPrimary}
                    slotSecondary={floatingControls.slotSecondary}
                    slotContext={floatingControls.slotContext}
                    showReturnToPlayer={floatingControls.currentView !== 'player'}
                    onReturnToPlayer={floatingControls.onNavigateToPlayer}
                    isPlayerView={floatingControls.currentView === 'player'}
                    onOpenLattice={model.dockedBar.onOpenLattice}
                    onOpenArtist={model.dockedBar.onOpenArtist}
                />
            )}

            {showPlayerBar && floatingControls && playerBarStyle === 'floating' && (
                <FloatingPlayerControls {...floatingControls} />
            )}

            {/* 「正在播放」那块浮起来的卡片是浮动胶囊的伴生物：停靠栏自己就在屏幕底部把这首歌摆在明面上，
                再弹一块是重复的，所以停靠样式下不画它。 */}
            {nowPlayingToast && playerBarStyle === 'floating' && (!capsuleCarriesCard || isPositioningCard) && (
                <NowPlayingToast {...nowPlayingToast} aboveBar={pcCardAboveBar} />
            )}

            {isOffsetTuningOpen && floatingControls && <OffsetTuningBar isDaylight={floatingControls.isDaylight} />}

            {/* The one HiFi signal-path sheet: the badge, the controls tab tile and the palette command open it through hifiPanelStore. */}
            <HifiSignalPathPanel />
        </>
    );
};

export default React.memo(AppOverlays);
