import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion';
import { Play, Pause, Pin, ChevronRight } from 'lucide-react';
import { MotionValue } from 'framer-motion';
import ProgressBar from './ProgressBar';
import { PlayerState, LyricData, Theme } from '../types';
import LyricsTimelineModal from './modal/LyricsTimelineModal';
import TrackTitleNavigator from './floating-player/TrackTitleNavigator';
import PlayerControlSlotButton from './floating-player/PlayerControlSlotButton';
import PlayerBarGlow from './floating-player/PlayerBarGlow';
import PlayerBottomBarPositioner from './floating-player/PlayerBottomBarPositioner';
import PlayerControlSlotPicker from './floating-player/PlayerControlSlotPicker';
import PlayerControlSlotSuggestion from './floating-player/PlayerControlSlotSuggestion';
import CapsuleQuickActions, { useCapsuleQuickActionsDwell } from './floating-player/CapsuleQuickActions';
import { usePlayerControlSlotCustomization } from './floating-player/usePlayerControlSlotCustomization';
import { usePlayerBottomBarBottomPx } from '../hooks/usePlayerBottomBarBottomPx';
import { floatingCapsuleTopPx, playerBottomBarLiveOffset } from '../stores/motionSignals';
import { usePlayerBottomBarLayoutStore } from '../stores/usePlayerBottomBarLayoutStore';
import { usePlayerChromeSettingsStore } from '../stores/usePlayerChromeSettingsStore';
import { openSettings } from '../stores/useSettingsModalStore';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX, clampPlayerBottomBarOffset, resolvePlayerBottomBarMaxOffset } from '../utils/playerBottomBarLayout';
import type { PlayerControlSlotActionId, PlayerControlSlotContext } from './floating-player/playerControlSlotActions';
import { usePlayerOverlayObstacle } from '../hooks/usePlayerOverlayLayout';
import { useGlass } from '../shinoinject/useGlass.tsx';
import { releaseGlassJelly, isGlassJellyDragging } from '../shinoinject/liquidglass.ts';
import { useSupportsFinePointer } from '../hooks/useSupportsFinePointer';
import { resolvePlayerCapsuleNavigationTarget } from '../hooks/useAppNavigation';
import { useCapsulePaletteStore } from '../stores/useCapsulePaletteStore';
import { openCommandPalette } from '../stores/useAppViewStore';
import { usePlaybackEntryViewStore } from '../stores/usePlaybackEntryViewStore';
import { resolveLyricSeekMediaTime } from '../utils/lyrics/lyricSeekTime';
import { HifiProgressRow } from './hifi/HifiBadge';
import { useIsHifiRoute } from './hifi/useHifiSignalPath';
import { selectWallLocate, useBottomDockStore, type DockCapsuleState } from '../stores/useBottomDockStore';
import { COMPACT_CAPSULE_BASE_BOTTOM_PX } from '../utils/playerBottomBarLayout';
import { CAPSULE_ISLAND_MAX } from '../types/playerControlSlots';
import {
    COMPACT_CAPSULE_RADIUS_PX,
    CompactCapsuleBorder,
    type CompactCapsuleCard,
    type CompactCapsuleInfo,
} from './floating-player/compact/CompactCapsuleViews';
import CompactCapsuleContent from './floating-player/compact/CompactCapsuleContent';
import { useNowPlayingCardVisibility } from './app/overlays/now-playing-toast/useNowPlayingCardVisibility';
import { useTransitionBorderCue } from './app/overlays/now-playing-toast/useTransitionBorderCue';
import './floating-player/bottomDock.css';

export interface TrackNavigation {
    /** 当前曲目的稳定身份，用于识别「确实换歌了」；相邻两首同名时标题字符串不变，不能拿标题判断 */
    currentTrackKey: string;
    onPrev: () => void;
    onNext: () => void;
    canPrev: boolean;
    canNext: boolean;
    prevTitle: string | null;
    nextTitle: string | null;
    prevLabel: string;
    nextLabel: string;
}

const CONTROL_LAYOUT_SPRING = {
    type: 'spring' as const,
    stiffness: 280,
    damping: 24,
};

/**
 * 页面切换时胶囊的宽高 / 圆角整套变化，走 framer 的 layout 动画，动画期间逐帧改写 inline transform。
 * 果冻会话同样在写 transform（收编 base 后叠加形变），两者同时进行会互相覆盖：
 * 切换那一瞬间按下的拖拽会被 layout 修正吃掉，观感上就是「果冻失效」。
 * 所以切换时先摘掉 data-glass-jelly 并收掉进行中的会话，等动画放完再挂回去。
 *
 * 判定只看 DOM：每帧比一次胶囊的 inline transform，连续静默若干帧即视为落定。不依赖 framer 的
 * 动画回调 —— 尺寸没变时它根本不触发，而单纯用固定超时又会在这段时间里真的没有果冻。
 * 超时只是最后一道保险，防动画被中断后一直挂着。
 */
const JELLY_REARM_QUIET_FRAMES = 6;
const JELLY_REARM_MIN_WAIT_MS = 180;
const JELLY_REARM_MAX_WAIT_MS = 1200;
/** 紧凑档：布局照常跟踪，但不做补间，换形态的样子交给 bottomDock.css 的 clip-path。 */
const INSTANT_LAYOUT = { duration: 0 };

/** 紧凑档收起的那一下：展开的内容再画这么久，clip-path 往下收完再换成收起的样子（bottomDock.css 同一个时长）。 */
const COMPACT_CLOSE_MS = 280;
const HOVER_EXPAND_DELAY_MS = 20;
const HOVER_COLLAPSE_DELAY_MS = 100;
/**
 * 紧凑档的悬停稍慢一点：胶囊在窄窗口里占满底边，指针路过就展开、一离开就收，一闪一闪很毛糙。
 * 进来多等一下，离开多留一会儿（也给指针挪到挂在右端的按钮上留出余地）。
 */
const COMPACT_HOVER_EXPAND_DELAY_MS = 70;
const COMPACT_HOVER_COLLAPSE_DELAY_MS = 180;
const HOVER_HITBOX_BOTTOM_BUFFER_PX = 32;
/** 手指浮出的那排命令（连同它撑开的胶囊）这么久没碰就收起。 */
const TOUCH_REVEAL_MS = 4000;
/** 手指按下到抬起挪得比这少才算点了一下胶囊，多了是在拖进度条。 */
const TOUCH_TAP_SLOP_PX = 10;
/** 手指点出那排之后，这么久内补发的那一下 click 不算数（见 swallowStrayClick）。 */
const TOUCH_STRAY_CLICK_MS = 400;
/** 鼠标或手指按下到 click 挪得比这多，是拖（多半在拖进度条、拖偏了几像素），不算点胶囊。 */
const CLICK_DRAG_SLOP_PX = 10;
/** 进度条的轨道（ProgressBar 的 progress.track，拖动用的 range 就在里面）。 */
const isOnSeekTrack = (target: EventTarget | null): boolean => (
    target instanceof Element && target.closest('[data-folium-part="progress.track"]') !== null
);
/*
 * 模组可以通过公开变量 --folium-player-bar-extra 加宽胶囊，补回进度条两侧按钮占掉的长度。
 * 外层 max-width 已经加了一份 extra；桌面档收起的胶囊是外层的 60%，所以只再补 0.4 份，
 * 外层顶到 max-width 时收起胶囊正好宽出 extra。这里不分断点：Dev 模拟 PC 时窄窗口也必须是桌面宽屏档。
 */
const COLLAPSED_WIDTH_CLASS = 'w-[min(100%,calc(60%_+_var(--folium-player-bar-extra,0px)_*_0.4))]';

/**
 * 槽位上下文里由 App 提供的部分。循环模式、歌词时间轴和上一首/下一首的可用性
 * 胶囊自己已经有了，不让调用方重复传一遍。
 */
export type SlotContextFromApp = Omit<
    PlayerControlSlotContext,
    'loopMode' | 'onToggleLoop' | 'onToggleTimeline' | 'hasLyrics' | 'canPrev' | 'canNext' | 'onPrev' | 'onNext'
>;

interface FloatingPlayerControlsProps {
    currentSong: { name: string; } | null;
    playerState: PlayerState;
    currentTime: MotionValue<number>;
    lyricCurrentTime?: MotionValue<number>;
    duration: number;
    loopMode: 'off' | 'all' | 'one';
    currentView: 'home' | 'player' | 'lattice';
    audioSrc: string | null;
    canTogglePlay?: boolean;
    lyrics: LyricData | null;
    onSeek: (time: number) => void;
    onTogglePlay: () => void;
    onToggleLoop: () => void;
    onNavigateToPlayer: () => void;
    onFocusLatticeCurrentSong?: () => void;
    noTrackText?: string;
    primaryColor?: string;
    secondaryColor?: string;
    theme?: Theme;
    isDaylight: boolean;
    isHidden?: boolean;
    hideControlBar?: boolean;
    controlsDisabled?: boolean;
    trackNavigation?: TrackNavigation | null;
    /** 右侧两个可自定义槽位的动作 id。 */
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    /** 槽位共用的播放上下文里，胶囊自己能提供的那几项在内部补齐。 */
    slotContext: SlotContextFromApp;
    /** 提交定位结果；由 App 写回持久化设置。 */
    onCommitBottomBarOffset: (offsetPx: number) => void;
    /**
     * 这一页的歌曲卡片（卡片能在这一页出现时才有）。紧凑档（窗口窄于 960，progress-bar v3）里卡片收进胶囊左端，
     * 胶囊按它画封面和歌名；宽屏不用，卡片还是 NowPlayingToast 自己画。
     */
    card?: CompactCapsuleCard | null;
}

/**
 * 紧凑档的快捷行最多放几条（不算命令面板那一格）：按胶囊此刻能有的宽度（窗口宽减两侧 12、最宽 520，再减内边距）
 * 和按钮大小（手指 44、鼠标 32，各带 2px 间隔）算。只在这一行出现时按窗口宽度算一次，不量元素。
 */
const resolveCompactQuickActionLimit = (touch: boolean): number => {
    if (typeof window === 'undefined') return CAPSULE_ISLAND_MAX;
    const inner = Math.min(window.innerWidth - 24, 520) - 16;
    const button = (touch ? 44 : 32) + 2;
    return Math.max(2, Math.min(CAPSULE_ISLAND_MAX, Math.floor((inner - button - 8) / button)));
};


const FloatingPlayerControls: React.FC<FloatingPlayerControlsProps> = ({
    currentSong,
    playerState,
    currentTime,
    lyricCurrentTime,
    duration,
    loopMode,
    currentView,
    audioSrc,
    canTogglePlay = false,
    lyrics,
    onSeek,
    onTogglePlay,
    onToggleLoop,
    onNavigateToPlayer,
    onFocusLatticeCurrentSong,
    noTrackText = 'No Track',
    primaryColor = 'var(--text-primary)',
    secondaryColor = 'var(--text-secondary)',
    theme,
    isDaylight,
    isHidden: isChromeHidden = false,
    hideControlBar = false,
    controlsDisabled = false,
    trackNavigation = null,
    slotPrimary,
    slotSecondary,
    slotContext,
    onCommitBottomBarOffset,
    card = null,
}) => {
    const { t } = useTranslation();
    // 紧凑档（progress-bar v3）：卡片收进胶囊左端，面板按钮或墙工具按钮挂到右端（它们各自登记成“挂件”）。
    const isCompact = useBottomDockStore(state => state.layout === 'compact');
    const companionCount = useBottomDockStore(state => Object.keys(state.companions).length);
    const companionHovered = useBottomDockStore(state => state.companionHovered);
    const isCompanionOpen = useBottomDockStore(state => Object.keys(state.openCompanions).length > 0);
    const wallLocate = useBottomDockStore(selectWallLocate);
    const hasCompanion = isCompact && companionCount > 0;
    // 首页上没有挂件（网格集合页右下角是它自己的按钮）时胶囊照旧让出两边，底距也照旧。
    const isCompactWide = isCompact && (currentView !== 'home' || hasCompanion);
    const capsuleBaseBottomPx = isCompactWide ? COMPACT_CAPSULE_BASE_BOTTOM_PX : PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;
    // 挂件的面板开着：胶囊不再悬停展开，两块玻璃不叠在一起。
    const isHoverSuppressed = isCompact && isCompanionOpen;
    const slotCustomization = usePlayerControlSlotCustomization(slotPrimary, slotSecondary);
    const { slotPicker, closeSlotPicker, slotSuggestion } = slotCustomization;
    // 果冻拖拽会话是否进行中。触屏按住那排命令拖动时，浏览器可能判定为手势接管并发 pointercancel，
    // 控制条的自动隐藏会在 3 秒后把整条标记为隐藏；但手指还没松开，这时淡出/收起就是
    // 「拖到容器外自动收回」。拖拽期间整条控制条保持可见。
    const [jellyDragging, setJellyDragging] = useState(false);
    // 自动隐藏播放页控件只看鼠标移动：盯着更换浮层看选项时不动鼠标，浮层不能跟着整条控制条一起淡出。
    const isHidden = isChromeHidden && slotPicker === null && !jellyDragging;
    const { ref: layoutRef, invalidate: invalidateLayout } = usePlayerOverlayObstacle('player-controls', 'playback', !isHidden);
    // 命令面板从胶囊原地长出来时要量它，所以胶囊节点除了交给遮挡登记，也留一份自己的。
    const capsuleElementRef = useRef<HTMLDivElement | null>(null);
    const capsuleRef = useCallback((element: HTMLDivElement | null) => {
        layoutRef(element);
        capsuleElementRef.current = element;
        capsuleElRef.current = element;
    }, [layoutRef]);
    // 面板正以胶囊为外壳开着：胶囊自己淡出，免得两个叠在一起。
    const isMorphedIntoPalette = useCapsulePaletteStore(state => state.isMorphed);
    // 刚从命令面板交还回来的那一次渲染：淡入要快，才能接上面板最后那点淡出。
    // 动画只在开始时读一次 transition，所以只要翻转的那一次渲染判断对就够了。
    const wasMorphedRef = useRef(false);
    const morphJustEnded = wasMorphedRef.current && !isMorphedIntoPalette;
    useEffect(() => {
        wasMorphedRef.current = isMorphedIntoPalette;
    }, [isMorphedIntoPalette]);
    // 页面切换会让胶囊的宽度 / 圆角 / 展开形态整套变化，走的是 framer 的 layout 动画。
    // 那段时间 transform 归动画，果冻先摘掉，等动画放完再挂回；卸载时停掉等待帧。
    // 只在 currentView 变化时做：悬停展开也会触发 layout 动画，但那时指针正要按下，
    // 摘掉果冻只会让「一悬停就拖不动」。首次挂载也不摘，那时没有需要让位的动画。
    const previousViewRef = useRef(currentView);
    useEffect(() => {
        if (previousViewRef.current === currentView) {
            return;
        }
        previousViewRef.current = currentView;
        disarmJelly();
    }, [currentView]);
    useEffect(() => () => {
        if (jellyRearmRafRef.current !== null) {
            cancelAnimationFrame(jellyRearmRafRef.current);
            jellyRearmRafRef.current = null;
        }
    }, []);
    // const isDaylight = theme?.name === 'Daylight Default'; // Deprecated, passed as prop
    // 胶囊自己的描边和投影；换按钮的浮层、上方的浮动命令照这个底色做成 capsuleGlass，边沿另用面板那条线。
    const glassBgExpanded = isDaylight ? 'bg-white/60 border border-white/20 shadow-xl' : 'bg-black/40 border border-white/5';
    const glassBgCollapsed = isDaylight ? 'bg-white/40 border border-white/20 shadow-lg hover:bg-white/50' : 'bg-black/20 border border-white/5 hover:bg-black/30';
    const trackColor = isDaylight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.1)';
    // Button bg logic
    const buttonBg = isDaylight ? { backgroundColor: primaryColor, color: 'var(--bg-color)' } : { backgroundColor: primaryColor, color: 'var(--bg-color)' }; // Keep primary for play button, looks good

    // Other buttons hover
    const iconBtnExpandedClass = isDaylight ? 'hover:bg-black/5' : 'bg-white/20'; // Wait, loop button has logic
    const iconBtnClass = isDaylight ? 'hover:bg-black/5 text-black/60' : 'hover:bg-white/10 opacity-40 hover:opacity-100';

    const [isHovered, setIsHovered] = useState(false);
    // 最近一次进入悬停区的是不是手指。只在进入和按下时写、值不变就不更新，不跟指针移动。
    const [isTouchHover, setIsTouchHover] = useState(false);
    // 手指没有悬停：播放页上点开胶囊、或者一暂停，上方那排命令就直接浮出，连同撑开的胶囊
    // TOUCH_REVEAL_MS 没碰就一起收起；点胶囊以外的地方立刻收。
    const [isTouchRevealed, setIsTouchRevealed] = useState(false);
    const touchRevealTimerRef = useRef<number | null>(null);
    // 果冻注入开关：页面切换时先摘掉，等胶囊的 layout 动画放完再挂回去。
    const [jellyArmed, setJellyArmed] = useState(true);
    const jellyRearmRafRef = useRef<number | null>(null);
    const capsuleElRef = useRef<HTMLElement | null>(null);
    const disarmJelly = useCallback(() => {
        // 先让进行中的会话收摊：它写的是同一个 inline transform，留着会和 layout 动画互相覆盖。
        releaseGlassJelly();
        setJellyArmed(false);
        if (jellyRearmRafRef.current !== null) {
            cancelAnimationFrame(jellyRearmRafRef.current);
            jellyRearmRafRef.current = null;
        }
        // 等 transform 连续若干帧不再变化（layout spring 放完）再挂回果冻。
        // 读的是 inline transform（framer 的 layout 动画逐帧写这里），不触发样式重算；
        // 只靠 DOM 状态判断，不依赖动画库的回调。超时是动画被打断时的保险。
        const startedAt = performance.now();
        let lastTransform: string | null = null;
        let quietFrames = 0;
        const waitForSettle = () => {
            jellyRearmRafRef.current = null;
            const el = capsuleElRef.current;
            if (!el || !el.isConnected) {
                setJellyArmed(true);
                return;
            }
            const transform = el.style.transform;
            quietFrames = transform === lastTransform ? quietFrames + 1 : 0;
            lastTransform = transform;
            const elapsed = performance.now() - startedAt;
            // 至少等一小段：切换那一帧 transform 还没开始变，只比一次会立刻判成「已静止」。
            const settled = elapsed >= JELLY_REARM_MIN_WAIT_MS
                && (quietFrames >= JELLY_REARM_QUIET_FRAMES || elapsed >= JELLY_REARM_MAX_WAIT_MS);
            if (settled) {
                setJellyArmed(true);
                return;
            }
            jellyRearmRafRef.current = requestAnimationFrame(waitForSettle);
        };
        jellyRearmRafRef.current = requestAnimationFrame(waitForSettle);
    }, []);
    // 悬停区：胶囊和浮在它上方的那两样。在这里面按下算「还在用」，在外面按下就收。
    const hoverAreaRef = useRef<HTMLDivElement | null>(null);
    const stopTouchRevealTimer = useCallback(() => {
        if (touchRevealTimerRef.current !== null) {
            window.clearTimeout(touchRevealTimerRef.current);
            touchRevealTimerRef.current = null;
        }
    }, []);
    const startTouchRevealTimer = useCallback(() => {
        stopTouchRevealTimer();
        touchRevealTimerRef.current = window.setTimeout(() => {
            touchRevealTimerRef.current = null;
            setIsTouchRevealed(false);
        }, TOUCH_REVEAL_MS);
    }, [stopTouchRevealTimer]);
    const revealOnTouch = useCallback(() => {
        setIsTouchRevealed(true);
        startTouchRevealTimer();
    }, [startTouchRevealTimer]);
    const endTouchReveal = useCallback(() => {
        stopTouchRevealTimer();
        setIsTouchRevealed(false);
    }, [stopTouchRevealTimer]);
    // 触屏上点胶囊本身：那排命令已经浮着就开命令面板，没浮着这一下只把它（和胶囊）点出来。
    // 那排此刻出不来（提议条占着、整排失效）时照旧：展开着就开面板，收起着就只展开。
    const showExpandedRef = useRef(false);
    const touchRowShownRef = useRef(false);
    const touchRowAllowedRef = useRef(false);
    const pressOpensPaletteRef = useRef(true);
    const clickOpensPaletteRef = useRef(false);
    // 这一下手指按下时要不要把那排点出来，以及按在哪：抬起时没怎么挪才算点，拖进度条不算。
    const touchRevealPressRef = useRef<{ x: number; y: number; } | null>(null);
    const swallowClickUntilRef = useRef(0);
    // 这一下按在哪、是不是按在进度条上：按在进度条上或按下后拖开了的，是拖进度，不是点胶囊（#1056）。
    const pressRef = useRef<{ x: number; y: number; onSeek: boolean; } | null>(null);
    const noteHoverPointer = useCallback((event: React.PointerEvent) => {
        setIsTouchHover(event.pointerType === 'touch');
        if (event.type === 'pointerdown') {
            // 又按下了一次：上一下点出那排补发的 click 早该过去了，这一下的 click 是真的。
            swallowClickUntilRef.current = 0;
            pressRef.current = { x: event.clientX, y: event.clientY, onSeek: isOnSeekTrack(event.target) };
            pressOpensPaletteRef.current = event.pointerType !== 'touch'
                || touchRowShownRef.current
                || (showExpandedRef.current && !touchRowAllowedRef.current);
            touchRevealPressRef.current = event.pointerType === 'touch' && clickOpensPaletteRef.current && !pressOpensPaletteRef.current
                ? { x: event.clientX, y: event.clientY }
                : null;
        }
    }, []);
    const [isTimelineOpen, setIsTimelineOpen] = useState(false);
    const expandTimeoutRef = useRef<number | null>(null);
    const collapseTimeoutRef = useRef<number | null>(null);

    const bottomBarBottomPx = usePlayerBottomBarBottomPx(capsuleBaseBottomPx);
    // 胶囊顶边只写 MotionValue：PC 端窗口缩窄时卡片贴它上方，展开 / 收起靠弹簧跟着腾位。
    // 逐帧量高度不能进 React state（frontend-runtime-guardrails）；borderBoxSize 不受 layout 动画的
    // transform 影响，量到的是胶囊自己的布局高度。
    useLayoutEffect(() => {
        const element = capsuleElementRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        let height = element.offsetHeight;
        const publish = () => {
            const top = bottomBarBottomPx.get() + height;
            if (Math.abs(floatingCapsuleTopPx.get() - top) >= 0.5) floatingCapsuleTopPx.set(top);
        };
        const observer = new ResizeObserver(([entry]) => {
            const next = entry.borderBoxSize.length > 0
                ? entry.borderBoxSize[0].blockSize
                : (entry.target as HTMLElement).offsetHeight;
            if (Math.abs(next - height) < 0.5) return;
            height = next;
            publish();
        });
        observer.observe(element);
        publish();
        const unsubscribe = bottomBarBottomPx.on('change', publish);
        return () => {
            observer.disconnect();
            unsubscribe();
        };
    }, [bottomBarBottomPx]);
    const isPositioning = usePlayerBottomBarLayoutStore(state => state.isPositioning);
    const commitPositioning = usePlayerBottomBarLayoutStore(state => state.commitPositioning);
    const cancelPositioning = usePlayerBottomBarLayoutStore(state => state.cancelPositioning);
    // 拖动起点：按下时的指针 Y 和当时的偏移量。位移是相对的，靠这两个值换算成绝对偏移量。
    const dragOriginRef = useRef<{ pointerY: number; offset: number; } | null>(null);
    const [maxOffsetPx, setMaxOffsetPx] = useState(() => (
        typeof window === 'undefined'
            ? PLAYER_BOTTOM_BAR_BASE_OFFSET_PX
            : resolvePlayerBottomBarMaxOffset(window.innerHeight)
    ));

    const canAutoExpand = canTogglePlay && duration > 0;
    // 固定：胶囊不再随指针离开而收缩，一直保持展开。
    const playerBarPinned = usePlayerChromeSettingsStore(state => state.playerBarPinned);
    const togglePlayerBarPinned = usePlayerChromeSettingsStore(state => state.handleTogglePlayerBarPinned);
    const showSlotSuggestion = slotSuggestion !== null && !isHidden && !isPositioning && slotPicker === null;
    // 浮动命令和提议占同一块地方，提议优先；换按钮的浮层开着时也让开。
    // 停留浮出只给能悬停的指针：触屏点一下也会补发 mouseenter，不拦的话点胶囊去播放页后这排会一直挂着。
    // 主指针是触屏的设备不走停留；带触屏的笔记本主指针是鼠标，再按这一次进来的是不是手指拦。
    // 手指另走下面的 showTouchQuickActions：点开胶囊或暂停时直接浮出。
    const supportsFinePointer = useSupportsFinePointer();
    // 果冻拖拽期间按「还在悬停」算：指针被拖到容器外时 mouseleave 会清掉悬停态，
    // 那排命令会当场卸载——拖到容器外就自动收回。拖拽优先级高于悬停/隐藏，松手后再按实际状态走。
    // 紧凑档里指针从胶囊挪到挂在右端的按钮上时，胶囊当作还在悬停（按钮不是胶囊的子节点）。
    const isHoverActive = (isHovered || (isCompact && companionHovered)) && !isHoverSuppressed;
    const hasDwelled = useCapsuleQuickActionsDwell((isHoverActive && !isTouchHover) || jellyDragging);
    // 手指浮出的只在播放页：首页点胶囊是去播放页，歌曲墙上是定位到当前歌曲，都不是要这排。
    const touchRowAllowed = currentView === 'player' && !showSlotSuggestion && slotPicker === null
        && !isHidden && !isPositioning && !controlsDisabled && !isHoverSuppressed;
    const showTouchQuickActions = isTouchRevealed && touchRowAllowed;
    touchRowShownRef.current = showTouchQuickActions;
    touchRowAllowedRef.current = touchRowAllowed;
    // 拖拽优先级最高：只要还在拖，那排就保持浮出，不看悬停、不看自动隐藏。
    const showQuickActions = jellyDragging || showTouchQuickActions || (supportsFinePointer && hasDwelled && !showSlotSuggestion && slotPicker === null
        && !isHidden && !isPositioning && !controlsDisabled);
    // 播放页上点胶囊本来就在要去的地方，这一下改成把胶囊变成命令面板；播放入口设成歌曲墙时
    // 这一下仍然去墙，不抢原有的跳转。
    const playbackEntryView = usePlaybackEntryViewStore(state => state.playbackEntryView);
    const clickOpensPalette = currentView === 'player'
        && resolvePlayerCapsuleNavigationTarget('player', playbackEntryView) === 'player';

    // 手指点胶囊就点出那排的地方（clickOpensPalette），补发的 mouseenter 不再撑开胶囊，撑开交给浮出计时，
    // 不然 4 秒后那排收了胶囊还开着。播放入口设成歌曲墙时手指点不出那排，胶囊照旧靠补发的 mouseenter 撑开，
    // 不然正在放时收起的胶囊里只有进度条，拿不到暂停和切歌。
    const hoverExpands = isHoverActive && !(isTouchHover && clickOpensPalette);
    // 定位模式强制展开：用户要看到的是最终形态的胶囊，而不是一条细进度条。
    // 更换浮层和提议开着时也展开：两者说的都是槽位按钮，按钮得看得见；提议条贴在胶囊上沿，
    // 要是悬停才展开，指针移上提议条那一下胶囊长高、提议条被顶走，会在展开和收起之间来回抖。
    // 刚换完按钮也再展开一会儿，让人看见换上去的结果。
    // 变成命令面板期间胶囊照常收起或展开，只是看不见：它在面板接手的那一刻就立刻隐去，
    // 收起时透过遮罩看不到它往下缩；面板收回时量的正是它此刻的样子，收回去的宽度就对得上。
    // 果冻拖拽期间保持展开：那排命令贴着胶囊上沿，胶囊缩下去会把正在拖的东西一起带走。
    const showExpanded = jellyDragging || isPositioning || playerBarPinned || hoverExpands || (isTouchRevealed && currentView === 'player') || slotPicker !== null || showSlotSuggestion || slotCustomization.isShowingChange || (canAutoExpand && playerState !== PlayerState.PLAYING && currentView !== 'home' && !isHoverSuppressed);
    showExpandedRef.current = showExpanded;

    // 胶囊的离散状态写进 store（再写到 <html data-capsule>）：挂件、卡片让位、字幕按它摆，不量胶囊。
    // 胶囊淡出了（播放页控件自动隐藏、或者它正当着命令面板）就算收着：暂停时它虽然“展开”，
    // 但看不见，字幕和卡片不该为它让位；挂件仍算挂着，免得控件一隐一现时右下角的按钮来回跳。
    const isCapsuleVisible = !isHidden && !isMorphedIntoPalette;
    const dockCapsuleState: DockCapsuleState = hideControlBar
        ? 'none'
        : !isCapsuleVisible ? 'rest'
            : showQuickActions && showExpanded ? 'quick' : showExpanded ? 'expanded' : 'rest';
    useEffect(() => {
        useBottomDockStore.getState().setCapsule(dockCapsuleState);
    }, [dockCapsuleState]);
    useEffect(() => () => useBottomDockStore.getState().setCapsule('none'), []);

    // 紧凑档的形态切换不走 framer 的 layout 动画（那是缩放，按钮会被拉扁、内容会从顶边往上挪）：胶囊直接定到
    // 最终尺寸，用 clip-path 从底边往上展开（open）、快捷行多出的那一截往上长（grow）、收起时往下收（close，
    // 这 200ms 里还画着展开的内容，收完再换）。最下一行离底边的距离两种形态一样，所以它全程不动。
    const [compactPhase, setCompactPhase] = useState<'none' | 'open' | 'grow' | 'close'>('none');
    // 从带快捷行的样子收起时，收的那 200ms 里快捷行也留着，胶囊顶边不先跳下一截。
    const [closingQuick, setClosingQuick] = useState<{ touch: boolean; limit: number; } | null>(null);
    const compactQuick = showQuickActions && showExpanded
        ? { touch: showTouchQuickActions, limit: resolveCompactQuickActionLimit(showTouchQuickActions) }
        : null;
    const prevDockCapsuleRef = useRef(dockCapsuleState);
    // 上一次提交时的快捷行（下面第二个 layout effect 每次提交后更新）：收起那一刻要知道刚才有没有它。
    const prevCompactQuickRef = useRef(compactQuick);
    useLayoutEffect(() => {
        const prev = prevDockCapsuleRef.current;
        const prevQuick = prevCompactQuickRef.current;
        prevDockCapsuleRef.current = dockCapsuleState;
        if (prev === dockCapsuleState) return;
        if (!isCompact || dockCapsuleState === 'none') {
            setCompactPhase('none');
        } else if (dockCapsuleState === 'rest') {
            const closing = prev === 'expanded' || prev === 'quick';
            setClosingQuick(closing && prev === 'quick' ? prevQuick : null);
            setCompactPhase(closing ? 'close' : 'none');
        } else if (prev === 'rest' || prev === 'none') {
            setCompactPhase('open');
        } else if (dockCapsuleState === 'quick') {
            setCompactPhase('grow');
        }
    }, [dockCapsuleState, isCompact]);
    useLayoutEffect(() => {
        prevCompactQuickRef.current = compactQuick;
    });
    useEffect(() => {
        if (compactPhase !== 'close') return undefined;
        const timer = window.setTimeout(() => {
            setCompactPhase('none');
            setClosingQuick(null);
        }, COMPACT_CLOSE_MS);
        return () => window.clearTimeout(timer);
    }, [compactPhase]);
    const renderCompactExpanded = showExpanded || compactPhase === 'close';

    // 紧凑档胶囊左端的那一份歌曲卡片：显示与否和宽屏卡片同一套计时（限时、常驻、不显示，预告和混音时按住）。
    const transitionCue = useTransitionBorderCue();
    const isCardVisible = useNowPlayingCardVisibility({
        mode: card?.mode ?? 'never',
        timeoutSec: card?.timeoutSec ?? 10,
        trackKey: card?.trackKey ?? '',
        isNextUp: card?.isNextUp ?? false,
        isMixing: transitionCue !== null,
    });
    const cardSong = card ? (card.isNextUp && card.nextUp ? card.nextUp : card.song) : null;
    const compactInfo: CompactCapsuleInfo | null = isCompact && card && cardSong && isCardVisible
        ? {
            title: cardSong.title,
            artist: cardSong.artist,
            coverUrl: cardSong.coverUrl,
            label: card.isNextUp && card.nextUp ? t('ui.stageTrackPillNext') : null,
        }
        : null;
    // 墙上（首页的资料库墙、Lattice）封面就是定位按钮，原来叠在墙工具按钮上方的那颗紧凑档里不画。
    const compactLocate = isCompact && currentView !== 'player' ? wallLocate : null;

    // 一暂停就浮出：只在播放页、主指针是触屏（或者上一次碰胶囊的是手指）时。只认从播放到暂停那一下，
    // 打开应用、切到播放页时本来就停着的不算。
    const previousPlayerStateRef = useRef(playerState);
    useEffect(() => {
        const wasPlaying = previousPlayerStateRef.current === PlayerState.PLAYING;
        previousPlayerStateRef.current = playerState;
        // 控件隐着、胶囊正当着命令面板时不浮：那时收起的 effect 不会再跑，浮出去就没人收。
        const mustStayDown = isHidden || isPositioning || isMorphedIntoPalette;
        if (wasPlaying && playerState === PlayerState.PAUSED && currentView === 'player' && !mustStayDown
            && (!supportsFinePointer || isTouchHover)) {
            revealOnTouch();
        }
    }, [currentView, isHidden, isMorphedIntoPalette, isPositioning, isTouchHover, playerState, revealOnTouch, supportsFinePointer]);

    // 离开播放页、控件自动隐藏、进定位模式、胶囊变成命令面板：浮出的那排都不该留着，面板交还时胶囊照常收着。
    const touchRevealMustEnd = currentView !== 'player' || isHidden || isPositioning || isMorphedIntoPalette || isHoverSuppressed;
    useEffect(() => {
        if (touchRevealMustEnd) {
            endTouchReveal();
        }
    }, [endTouchReveal, touchRevealMustEnd]);

    // 浮着的时候：在悬停区里按下先停住计时（拖进度条、长按槽位时不能半路收起），抬起再重新数 4 秒；
    // 在外面按下（包括命令面板、换按钮的浮层）立刻收。只在浮着时挂监听，都是按下抬起级别的事件。
    // 另外盯住果冻会话：手指按住那排拖到容器外时，控制条的自动隐藏会在 3 秒后把 isHidden 置真，
    // 但手指还没松开——记下拖拽状态，让上面那条判断在拖拽期间不因 isHidden 收排。
    useEffect(() => {
        const syncJellyDragging = () => setJellyDragging(isGlassJellyDragging());
        // 果冻的会话由 liquidglass 的 window 级监听驱动，这里只需要在按下/抬起后读一次状态；
        // pointermove 是高频路径，用 rAF 合并到每帧最多读一次。
        let raf = 0;
        const scheduleSync = () => {
            if (raf) return;
            raf = requestAnimationFrame(() => {
                raf = 0;
                syncJellyDragging();
            });
        };
        // 触屏的会话由 touch 事件收场（pointercancel 对触屏不收摊），松手后要同步回落。
        const syncNow = () => {
            if (raf) {
                cancelAnimationFrame(raf);
                raf = 0;
            }
            syncJellyDragging();
        };
        window.addEventListener('pointerdown', syncNow, true);
        window.addEventListener('pointermove', scheduleSync, { passive: true, capture: true });
        window.addEventListener('pointerup', syncNow, true);
        window.addEventListener('pointercancel', syncNow, true);
        window.addEventListener('touchend', syncNow);
        window.addEventListener('touchcancel', syncNow);
        return () => {
            if (raf) cancelAnimationFrame(raf);
            window.removeEventListener('pointerdown', syncNow, true);
            window.removeEventListener('pointermove', scheduleSync, true);
            window.removeEventListener('pointerup', syncNow, true);
            window.removeEventListener('pointercancel', syncNow, true);
            window.removeEventListener('touchend', syncNow);
            window.removeEventListener('touchcancel', syncNow);
        };
    }, []);

    useEffect(() => {
        if (!isTouchRevealed) {
            return;
        }
        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && hoverAreaRef.current?.contains(event.target)) {
                stopTouchRevealTimer();
                return;
            }
            endTouchReveal();
        };
        const onPointerUp = () => {
            if (touchRevealTimerRef.current === null) {
                startTouchRevealTimer();
            }
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerUp, true);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', onPointerUp, true);
        };
    }, [endTouchReveal, isTouchRevealed, startTouchRevealTimer, stopTouchRevealTimer]);

    // 上限依赖视口高度，窗口变矮时要跟着收，否则虚线框会画到屏幕外。
    useEffect(() => {
        if (!isPositioning) {
            return;
        }

        const syncMax = () => setMaxOffsetPx(resolvePlayerBottomBarMaxOffset(window.innerHeight));
        syncMax();
        window.addEventListener('resize', syncMax);
        return () => window.removeEventListener('resize', syncMax);
    }, [isPositioning]);

    const handlePositionDragStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!isPositioning) {
            return;
        }
        dragOriginRef.current = { pointerY: e.clientY, offset: playerBottomBarLiveOffset.get() };
        e.currentTarget.setPointerCapture(e.pointerId);
    }, [isPositioning]);

    const handlePositionDragMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const origin = dragOriginRef.current;
        if (!origin) {
            return;
        }
        // 只写 MotionValue，不进 React 更新路径：这是 pointer move 级别的高频回调。
        // 指针往上走 clientY 变小，偏移量要变大，所以是 origin.pointerY - e.clientY。
        playerBottomBarLiveOffset.set(clampPlayerBottomBarOffset(
            origin.offset + (origin.pointerY - e.clientY),
            window.innerHeight,
        ));
    }, []);

    const handlePositionDragEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragOriginRef.current) {
            return;
        }
        dragOriginRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
    }, []);

    // 定位模式只在播放页的控制条上成立。离开播放页或把控制条整条隐藏后，
    // 拖手和退出按钮都不在场了，状态留着会把胶囊永久钉在展开且不可交互的样子上。
    useEffect(() => {
        if (isPositioning && (currentView !== 'player' || hideControlBar)) {
            cancelPositioning();
        }
    }, [cancelPositioning, currentView, hideControlBar, isPositioning]);

    // 卸载时兜底：当前歌曲被清空会让整条控制条不再渲染，上面那个 effect 也就没机会跑，
    // 定位状态会残留成一个谁也退不出的模式。用 getState 读，避免把 cleanup 绑到回调身份上。
    const isPositioningRef = useRef(isPositioning);
    isPositioningRef.current = isPositioning;
    useEffect(() => () => {
        if (isPositioningRef.current) {
            usePlayerBottomBarLayoutStore.getState().cancelPositioning();
        }
    }, []);

    // 胶囊看得见、能点时才让命令面板从它长出来；隐藏、定位模式或整条不画时面板回到顶上的遮罩。
    const canAnchorPalette = !isHidden && !isPositioning && !hideControlBar;
    useEffect(() => {
        const element = capsuleElementRef.current;
        if (!canAnchorPalette || !element) {
            return;
        }
        const store = useCapsulePaletteStore.getState();
        store.setAnchor(element);
        return () => {
            if (useCapsulePaletteStore.getState().anchor === element) {
                useCapsulePaletteStore.getState().setAnchor(null);
            }
        };
    }, [canAnchorPalette]);

    // 进入定位模式或整排失效时，浮层指着的那个按钮已经不能用了。
    useEffect(() => {
        if (slotPicker && (isPositioning || controlsDisabled)) {
            closeSlotPicker();
        }
    }, [closeSlotPicker, controlsDisabled, isPositioning, slotPicker]);

    const handleCommitPositioning = useCallback(() => {
        onCommitBottomBarOffset(commitPositioning());
    }, [commitPositioning, onCommitBottomBarOffset]);

    // Esc 取消回滚，Enter 确认。定位模式是个全屏态，键盘出口是必须的。
    useEffect(() => {
        if (!isPositioning) {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                cancelPositioning();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                handleCommitPositioning();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cancelPositioning, handleCommitPositioning, isPositioning]);

    // 命中区补丁按离底距离收敛。抬高后胶囊下面不再是屏幕边缘，多出来的 padding
    // 只会变成一块吃掉指针事件的死区。
    //
    // 读的是已保存值而不是拖动中的 MotionValue：这个数要参与 padding/margin 的布局计算，
    // 跟着每帧变就得每帧 setState。拖动过程中 hover 展开本来也不起作用，落定后自然就对了。
    const savedBottomBarOffset = usePlayerChromeSettingsStore(state => state.playerBottomBarOffset);
    // 补丁的高度就是胶囊离底边的距离：桌面 32，紧凑档 16。
    const hoverHitboxBufferPx = Math.max(
        0,
        Math.round(Math.min(HOVER_HITBOX_BOTTOM_BUFFER_PX, capsuleBaseBottomPx) - (savedBottomBarOffset - PLAYER_BOTTOM_BAR_BASE_OFFSET_PX)),
    );

    // 槽位上下文：调用方给的那份，加上胶囊自己掌握的循环模式、歌词时间轴和相邻曲目可用性。
    const resolvedSlotContext = useMemo<PlayerControlSlotContext>(() => ({
        ...slotContext,
        loopMode,
        onToggleLoop,
        onToggleTimeline: () => setIsTimelineOpen(true),
        hasLyrics: !!lyrics,
        canPrev: !!trackNavigation?.canPrev,
        canNext: !!trackNavigation?.canNext,
        onPrev: trackNavigation?.onPrev ?? (() => { }),
        onNext: trackNavigation?.onNext ?? (() => { }),
    }), [lyrics, loopMode, onToggleLoop, slotContext, trackNavigation]);

    useEffect(() => {
        return () => {
            if (expandTimeoutRef.current !== null) {
                window.clearTimeout(expandTimeoutRef.current);
            }
            if (collapseTimeoutRef.current !== null) {
                window.clearTimeout(collapseTimeoutRef.current);
            }
            if (touchRevealTimerRef.current !== null) {
                window.clearTimeout(touchRevealTimerRef.current);
            }
        };
    }, []);

    const handleMouseEnter = () => {
        if (collapseTimeoutRef.current !== null) {
            window.clearTimeout(collapseTimeoutRef.current);
            collapseTimeoutRef.current = null;
        }

        if (expandTimeoutRef.current !== null) {
            return;
        }

        expandTimeoutRef.current = window.setTimeout(() => {
            setIsHovered(true);
            expandTimeoutRef.current = null;
        }, isCompact ? COMPACT_HOVER_EXPAND_DELAY_MS : HOVER_EXPAND_DELAY_MS);
    };

    const handleMouseLeave = () => {
        if (expandTimeoutRef.current !== null) {
            window.clearTimeout(expandTimeoutRef.current);
            expandTimeoutRef.current = null;
        }

        // 果冻拖拽期间指针被带着离开悬停区（拖到容器外），这不是真的「离开」：
        // 收起悬停态会让那排命令当场卸载。松手后再走正常收起。
        if (jellyDragging) {
            return;
        }

        if (!isHovered || collapseTimeoutRef.current !== null) {
            return;
        }

        collapseTimeoutRef.current = window.setTimeout(() => {
            setIsHovered(false);
            collapseTimeoutRef.current = null;
        }, isCompact ? COMPACT_HOVER_COLLAPSE_DELAY_MS : HOVER_COLLAPSE_DELAY_MS);
    };

    clickOpensPaletteRef.current = clickOpensPalette && !isPositioning;

    // 手指抬起时点出来：收起的胶囊大半是进度条（range input），点它浏览器不发 click，只能看抬起。
    // 只认点在胶囊本身上、又不是里面的按钮：暂停着胶囊本来就开着，点播放键是要继续放，不是要这排。
    const handleTouchRevealRelease = (event: React.PointerEvent) => {
        const press = touchRevealPressRef.current;
        touchRevealPressRef.current = null;
        const target = event.target instanceof Element ? event.target : null;
        if (!press || !target || !capsuleElementRef.current?.contains(target) || target.closest('button')) {
            return;
        }
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < TOUCH_TAP_SLOP_PX) {
            revealOnTouch();
            // 胶囊这就撑开了；点在别处时浏览器随后补发的 click 按手指位置落到展开后的内容上，
            // 多半是播放键，点一下歌就停了。这一下 click 在捕获阶段吞掉。
            swallowClickUntilRef.current = performance.now() + TOUCH_STRAY_CLICK_MS;
        }
    };
    const swallowStrayClick = (event: React.MouseEvent) => {
        if (performance.now() < swallowClickUntilRef.current) {
            swallowClickUntilRef.current = 0;
            event.preventDefault();
            event.stopPropagation();
        }
    };

    // 拖进度条松开时浏览器补发的 click 落到胶囊上，就成了点胶囊开命令面板（#1056）。进度条只有
    // 6px 高，按偏几像素就按在了胶囊空白处，按下和松开都在胶囊里，click 照常补发；按准了的，
    // 进度条在拖动中展开时被换掉、按住的元素没了，click 也会落到两处的共同祖先上。所以到了胶囊
    // 这里的 click，按下后挪开过、或者按在进度条上的，都不算点胶囊。按钮、模组的按钮和图层、
    // 进度条自己的 click 各自拦着，到不了这里，不受影响；键盘和读屏发的 click 没有按下（detail 为 0），照常算。
    const isDragRelease = (event: React.MouseEvent): boolean => {
        const press = pressRef.current;
        pressRef.current = null;
        if (!press || event.detail === 0) return false;
        return press.onSeek || Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_DRAG_SLOP_PX;
    };

    const handleClick = (event: React.MouseEvent) => {
        if (isDragRelease(event) || isPositioning) {
            return;
        }
        if (clickOpensPalette) {
            // 手指这一下没开面板的，抬起时已经把那排点出来了（handleTouchRevealRelease）。
            if (pressOpensPaletteRef.current) {
                openCommandPalette();
            }
            return;
        }
        if (currentView !== 'lattice') {
            onNavigateToPlayer();
        } else {
            onFocusLatticeCurrentSong?.();
        }
    };

    useGlass();

    if (hideControlBar) {
        return null;
    }

    return (
        <>
            {/*
                定位层和动画层必须分开。这一层用 Tailwind 的 `-translate-x-1/2` 做水平居中，
                而下面那层的 animate 会写 y/scale —— framer-motion 生成的 transform 会整个
                盖掉同一节点上的 Tailwind transform，合并两层会让胶囊丢失居中、向右偏出去。
                bottom 走共享 MotionValue（默认 32，即原来的 bottom-8），不是 transform 属性，
                所以挂在这一层不会干扰居中。
            */}
            <motion.div
                className={`absolute left-1/2 -translate-x-1/2 z-60 w-full flex justify-center pointer-events-none
                    ${isCompactWide
                        // 紧凑档：两侧各留 12，最宽 520（再加模组的加宽量）；bottomDock.css 里挂件的位置按同一组数算。
                        ? 'max-w-[min(calc(544px_+_var(--folium-player-bar-extra,0px)),100vw)] px-3'
                        : currentView === 'home'
                            ? 'max-w-[min(calc(32rem_+_var(--folium-player-bar-extra,0px)),calc(100vw-120px))]'
                            : 'max-w-[min(calc(32rem_+_var(--folium-player-bar-extra,0px)),100vw)] px-4'}`}
                style={{ bottom: bottomBarBottomPx }}
                onUpdate={invalidateLayout}
            >
            {/* 这一层的透明度、位移和缩放全由下面的 animate 驱动，不再叠一层 CSS transition：
                那样 framer 每帧写的值又被 CSS 拖慢 300ms，变成命令面板那一刻胶囊没法立刻让出来。 */}
            <motion.div
                className="w-full flex justify-center pointer-events-none"
                onUpdate={invalidateLayout}
                initial={false}
                animate={{
                    opacity: isHidden || isMorphedIntoPalette ? 0 : 1,
                    y: isHidden ? 24 : 0,
                    scale: isHidden ? 0.97 : 1,
                }}
                // 面板接手的那一刻胶囊立刻让出来；交还时在面板最后的淡出里很快接上，两边只交叉一下。
                transition={{ duration: isMorphedIntoPalette ? 0 : morphJustEnded ? 0.1 : 0.26, ease: 'easeOut' }}
                style={{ pointerEvents: isHidden || isMorphedIntoPalette ? 'none' : 'auto' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    ref={hoverAreaRef}
                    className="pointer-events-auto relative w-full flex justify-center"
                    onMouseEnter={handleMouseEnter}
                    onMouseLeave={handleMouseLeave}
                    onPointerEnter={noteHoverPointer}
                    onPointerDown={noteHoverPointer}
                    onPointerUp={handleTouchRevealRelease}
                    onClickCapture={swallowStrayClick}
                    style={{
                        // 这块向下的命中区补丁只在胶囊贴底时才有意义；抬高之后按当前偏移量收敛，
                        // 否则胶囊下方会留一条既不可点也挡不住东西的死区。
                        paddingBottom: `${hoverHitboxBufferPx}px`,
                        marginBottom: `${-hoverHitboxBufferPx}px`,
                    }}
                >
                    {/* 定位层和动画层分开，理由同上：提示条的 y 动画不能盖掉居中用的布局。 */}
                    <div className="pointer-events-none absolute bottom-full left-0 right-0 mb-3 flex justify-center">
                        <AnimatePresence>
                            {showSlotSuggestion && slotSuggestion && (
                                <PlayerControlSlotSuggestion
                                    key={slotSuggestion}
                                    actionId={slotSuggestion}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    onReplace={slotCustomization.acceptSuggestion}
                                    onDismiss={slotCustomization.dismissSuggestion}
                                    isDaylight={isDaylight}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                    <div className="pointer-events-none absolute bottom-full left-0 right-0 flex justify-center">
                        <AnimatePresence>
                            {/* 紧凑档里快捷操作是展开胶囊里的一行（CompactCapsuleContent），不浮在外面。 */}
                            {showQuickActions && !isCompact && (
                                <CapsuleQuickActions
                                    key="quick-actions"
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    context={resolvedSlotContext}
                                    isDaylight={isDaylight}
                                    touch={showTouchQuickActions}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                    {/* 包一层是为了紧凑档的 automix 描边：它贴着胶囊外沿画，得是胶囊的兄弟、和胶囊同一个参照框。 */}
                    <div className="relative flex w-full justify-center">
                    {isCompact && compactInfo && transitionCue && (
                        <CompactCapsuleBorder
                            targetRef={capsuleElementRef}
                            cue={transitionCue}
                            shape={dockCapsuleState}
                            isDaylight={isDaylight}
                            theme={theme}
                        />
                    )}
                    <motion.div
                        ref={capsuleRef}
                        title={clickOpensPalette && !isPositioning ? t('player.capsuleOpensPalette') : undefined}
                        onUpdate={invalidateLayout}
                        onLayoutAnimationComplete={invalidateLayout}
                        // layout 一直开着（framer 只在挂载时决定要不要跟踪布局，中途打开不生效：窗口从窄拉宽后
                        // 宽屏胶囊的伸缩动画会没了）。紧凑档里把它的时长设成 0：那里的形态切换交给 clip-path，
                        // 不能有缩放把按钮拉扁。
                        layout
                        data-glass
                        // 果冻注入开关：页面切换的 layout 动画期间摘掉，动画放完由 disarmJelly 的帧循环挂回。
                        data-glass-jelly={jellyArmed ? '' : undefined}
                        data-glass-light
                        transition={{ layout: isCompact ? INSTANT_LAYOUT : CONTROL_LAYOUT_SPRING }}
                        data-compact-phase={isCompact ? compactPhase : undefined}
                        onClick={handleClick}
                        // 用原生 pointer 事件而不是 framer-motion 的 drag：位移已经由 playerBottomBarLiveOffset
                        // 经外层 lift 表达，再让 drag 往这个节点写一份 y 会叠加成两倍位移；
                        // 而且 dragConstraints 依赖的起始值放在 ref 里不会触发重渲染，读到的会是上一帧的。
                        data-ponder="player-bar"
                        onPointerDown={handlePositionDragStart}
                        onPointerMove={handlePositionDragMove}
                        onPointerUp={handlePositionDragEnd}
                        onPointerCancel={handlePositionDragEnd}
                        className={`shadow-2xl overflow-hidden relative isolate transition-colors duration-300 select-none
                            ${isPositioning ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
                            ${isCompact
                                // 紧凑档收起和展开同一个宽度、同一个圆角（展开是圆角卡片，不是更高的胶囊），内边距交给里面的排布。
                                ? `rounded-[30px] compact-capsule w-full ${glassBgExpanded} `
                                : `rounded-full ${showExpanded ? `p-3 ${glassBgExpanded} w-full` : `px-4 py-2 ${glassBgCollapsed} ${COLLAPSED_WIDTH_CLASS}`}`}`}
                        style={{
                            touchAction: isPositioning ? "none" : undefined,
                            backgroundColor: isDaylight
                            ? "rgba(255,255,255,0.4)"
                            : "rgba(0,0,0,0.4)",
                            outline: "1px solid rgba(35,35,35,0.3)",
                            boxShadow: "0px 8px 16px rgba(40,40,40,0.2)",
                        }}
                    >
                        {/* 播放时从胶囊底边发出的水光：在胶囊内部，z-index: -1 压在内容下面、
                            浮在胶囊自己的底色上面，照亮底边而不盖住控件。
                            expanded 传进去：胶囊展开/收起时画布要重新量一次尺寸。 */}
                        <PlayerBarGlow active={playerState === PlayerState.PLAYING} expanded={showExpanded} />
                        <motion.div
                            layout
                            transition={{ layout: isCompact ? INSTANT_LAYOUT : CONTROL_LAYOUT_SPRING }}
                            // 定位模式下 seek 和所有按钮一起失效：这时胶囊是个被拖的物体，不是控件。
                            className={`w-full ${isPositioning ? 'pointer-events-none select-none' : ''}`}
                        >
                            {isCompact ? (
                                <CompactCapsuleContent
                                    expanded={renderCompactExpanded}
                                    info={compactInfo}
                                    card={card}
                                    cardSong={cardSong}
                                    locate={compactLocate}
                                    hasCompanion={hasCompanion}
                                    currentSong={currentSong}
                                    playerState={playerState}
                                    currentTime={currentTime}
                                    duration={duration}
                                    canTogglePlay={canTogglePlay}
                                    onSeek={onSeek}
                                    onTogglePlay={onTogglePlay}
                                    noTrackText={noTrackText}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    isDaylight={isDaylight}
                                    controlsDisabled={controlsDisabled || isPositioning}
                                    trackNavigation={trackNavigation}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    slotContext={resolvedSlotContext}
                                    onCustomizePrimary={slotCustomization.openPrimaryPicker}
                                    onCustomizeSecondary={slotCustomization.openSecondaryPicker}
                                    quick={compactQuick ?? (compactPhase === 'close' ? closingQuick : null)}
                                />
                            ) : showExpanded ? (
                                <ExpandedView
                                    currentSong={currentSong}
                                    playerState={playerState}
                                    currentTime={currentTime}
                                    lyricCurrentTime={lyricCurrentTime}
                                    duration={duration}
                                    canTogglePlay={canTogglePlay}
                                    onSeek={onSeek}
                                    onTogglePlay={onTogglePlay}
                                    noTrackText={noTrackText}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    isDaylight={isDaylight}
                                    controlsDisabled={controlsDisabled || isPositioning}
                                    trackNavigation={trackNavigation}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    isPinned={playerBarPinned}
                                    onTogglePinned={() => togglePlayerBarPinned(!playerBarPinned)}
                                    showReturnToPlayer={currentView !== 'player'}
                                    onReturnToPlayer={onNavigateToPlayer}
                                    slotContext={resolvedSlotContext}
                                    onCustomizePrimary={slotCustomization.openPrimaryPicker}
                                    onCustomizeSecondary={slotCustomization.openSecondaryPicker}
                                />
                            ) : (
                                <CollapsedView
                                    currentTime={currentTime}
                                    duration={duration}
                                    onSeek={onSeek}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    controlsDisabled={controlsDisabled}
                                />
                            )}
                        </motion.div>
                    </motion.div>
                    </div>
                </div>
            </motion.div>
            </motion.div>

            {slotPicker && (
                <PlayerControlSlotPicker
                    anchorRect={slotPicker.anchorRect}
                    side={slotPicker.side}
                    current={slotPicker.side === 'primary' ? slotPrimary : slotSecondary}
                    other={slotPicker.side === 'primary' ? slotSecondary : slotPrimary}
                    onSelect={(actionId) => {
                        slotCustomization.assignSlot(slotPicker.side, actionId);
                        closeSlotPicker();
                    }}
                    onOpenSettings={() => {
                        closeSlotPicker();
                        openSettings('options', 'player', null, 'bottomUiSettings', 'playerControlSlots');
                    }}
                    onClose={closeSlotPicker}
                    isDaylight={isDaylight}
                />
            )}

            <AnimatePresence>
                {isPositioning && (
                    <PlayerBottomBarPositioner
                        maxOffsetPx={maxOffsetPx}
                        accentColor={primaryColor}
                        isDaylight={isDaylight}
                        onReset={() => playerBottomBarLiveOffset.set(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX)}
                        onCommit={handleCommitPositioning}
                        onCancel={cancelPositioning}
                    />
                )}
            </AnimatePresence>

            <LyricsTimelineModal
                isOpen={isTimelineOpen}
                onClose={() => setIsTimelineOpen(false)}
                lyrics={lyrics}
                duration={duration}
                currentTime={lyricCurrentTime ?? currentTime}
                onSeek={(time) => {
                    const target = resolveLyricSeekMediaTime(time, {
                        mediaTimeSec: currentTime.get(),
                        lyricTimeSec: lyricCurrentTime?.get() ?? currentTime.get(),
                        durationSec: duration,
                    });
                    if (target !== null) onSeek(target);
                }}
                primaryColor={primaryColor}
                secondaryColor={secondaryColor}
                accentColor="var(--text-accent)"
                theme={theme}
                isDaylight={isDaylight}
                disabled={controlsDisabled}
            />
        </>
    );
};

/** 展开视图里进度那一行在网格中的位置；HiFi 路线和 Web 路线共用。 */
const PROGRESS_ROW_CLASS = 'col-start-2 col-span-1 row-start-2 w-full px-2';

/** 播放键的「陀螺」：鼠标在圆钮里走到边缘时图标歪到的角度 / 挪开的距离。 */
const PLAY_ICON_TILT_DEG = 15;
const PLAY_ICON_SHIFT_PX = 1.4;
/** 隐藏鼠标、图标跟随鼠标的范围：按钮的 1.2 倍，直角矩形（见按钮上的 before 层）。 */
const PLAY_ICON_HIT_SCALE = 1.2;
/** 弹簧松弛一点：指针滑动时图标是「荡」过去，不是硬跟。 */
const PLAY_ICON_GYRO_SPRING = { stiffness: 260, damping: 22, mass: 0.5 };

// 展开视图组件
interface ExpandedViewProps {
    currentSong: { name: string; } | null;
    playerState: PlayerState;
    currentTime: MotionValue<number>;
    lyricCurrentTime?: MotionValue<number>;
    duration: number;
    canTogglePlay: boolean;
    onSeek: (time: number) => void;
    onTogglePlay: () => void;
    noTrackText: string;
    primaryColor: string;
    secondaryColor: string;
    trackColor?: string;
    isDaylight?: boolean;
    controlsDisabled?: boolean;
    trackNavigation?: TrackNavigation | null;
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    slotContext: PlayerControlSlotContext;
    onCustomizePrimary: (anchorRect: DOMRect) => void;
    onCustomizeSecondary: (anchorRect: DOMRect) => void;
    /** 播放条被固定：固定后它不再收缩，按钮呈高亮态。 */
    isPinned: boolean;
    onTogglePinned: () => void;
    /** 不在播放页时才给「返回歌词画报」的箭头（在播放页上它没有去处）。 */
    showReturnToPlayer?: boolean;
    onReturnToPlayer?: () => void;
}

const ExpandedView: React.FC<ExpandedViewProps> = ({
    currentSong,
    playerState,
    currentTime,
    lyricCurrentTime,
    duration,
    canTogglePlay,
    onSeek,
    onTogglePlay,
    noTrackText,
    primaryColor,
    secondaryColor,
    trackColor,
    isDaylight,
    controlsDisabled = false,
    trackNavigation = null,
    slotPrimary,
    slotSecondary,
    slotContext,
    onCustomizePrimary,
    onCustomizeSecondary,
    isPinned,
    onTogglePinned,
    showReturnToPlayer = false,
    onReturnToPlayer,
}) => {
    const { t } = useTranslation();
    const pinLabel = t(isPinned ? 'options.playerBarUnpin' : 'options.playerBarPin');
    const returnToPlayerLabel = t('home.backToPlayer');
    const isHifiRoute = useIsHifiRoute();

    // 播放键的陀螺：图标朝指针在圆钮里的方位轻倾一点，指针移出就荡回正中。
    // 只用鼠标跑——触屏没有 hover，歪着反而像图标没对齐。
    const playIconTiltX = useSpring(useMotionValue(0), PLAY_ICON_GYRO_SPRING);
    const playIconTiltY = useSpring(useMotionValue(0), PLAY_ICON_GYRO_SPRING);
    const playIconShiftX = useSpring(useMotionValue(0), PLAY_ICON_GYRO_SPRING);
    const playIconShiftY = useSpring(useMotionValue(0), PLAY_ICON_GYRO_SPRING);
    const playIconGyroStyle = useMemo(
        () => ({
            rotateX: playIconTiltX,
            rotateY: playIconTiltY,
            x: playIconShiftX,
            y: playIconShiftY,
            transformPerspective: 200,
        }),
        [playIconShiftX, playIconShiftY, playIconTiltX, playIconTiltY],
    );
    const pointPlayIconGyro = useCallback(
        (event: React.PointerEvent<HTMLButtonElement>) => {
            if (event.pointerType !== 'mouse') return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return;
            // 归一化按「按钮外扩 10% 的直角矩形」算，和隐藏光标 / 跟随的那块区域对齐：
            // -1 是左/上边，+1 是右/下边；指针越靠边，图标歪得越多，出了这块区域就夹到边上。
            const halfWidth = (rect.width * PLAY_ICON_HIT_SCALE) / 2;
            const halfHeight = (rect.height * PLAY_ICON_HIT_SCALE) / 2;
            const rawX = (event.clientX - (rect.left + rect.width / 2)) / halfWidth;
            const rawY = (event.clientY - (rect.top + rect.height / 2)) / halfHeight;
            const nx = Math.min(1, Math.max(-1, rawX));
            const ny = Math.min(1, Math.max(-1, rawY));
            playIconTiltY.set(nx * PLAY_ICON_TILT_DEG);
            playIconTiltX.set(-ny * PLAY_ICON_TILT_DEG);
            playIconShiftX.set(nx * PLAY_ICON_SHIFT_PX);
            playIconShiftY.set(ny * PLAY_ICON_SHIFT_PX);
        },
        [playIconShiftX, playIconShiftY, playIconTiltX, playIconTiltY],
    );
    const restPlayIconGyro = useCallback(() => {
        playIconTiltX.set(0);
        playIconTiltY.set(0);
        playIconShiftX.set(0);
        playIconShiftY.set(0);
    }, [playIconShiftX, playIconShiftY, playIconTiltX, playIconTiltY]);

    const progressBar = (
        <ProgressBar
            currentTime={currentTime}
            duration={duration}
            onSeek={onSeek}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            trackColor={trackColor}
            disabled={controlsDisabled}
            // 桌面宽屏档的展开胶囊在窄窗口里也保持圆角，不跟视口断点退回 rounded-sm。
            roundedFull
        />
    );

    return (
        // 桌面档的内部分排不跟视口宽度走：Dev 模拟 PC 时窗口可以窄到 639 以下，那时要原封不动保持宽屏的
        // 排布（播放键在左、标题居中、槽位在右），不能掉进 sm 以下那套窄屏网格。
        <div className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2">
            {/* Row 1: Centered Title */}
            <div className="col-start-2 col-span-1 min-w-0 pl-2 pr-2">
                {trackNavigation ? (
                    <TrackTitleNavigator
                        title={currentSong?.name || noTrackText}
                        trackKey={trackNavigation.currentTrackKey}
                        prevTitle={trackNavigation.prevTitle}
                        nextTitle={trackNavigation.nextTitle}
                        canPrev={trackNavigation.canPrev}
                        canNext={trackNavigation.canNext}
                        onPrev={trackNavigation.onPrev}
                        onNext={trackNavigation.onNext}
                        prevLabel={trackNavigation.prevLabel}
                        nextLabel={trackNavigation.nextLabel}
                        color={primaryColor}
                        isDaylight={isDaylight}
                        disabled={controlsDisabled}
                    />
                ) : (
                    <div className="truncate text-center text-sm font-bold select-none" style={{ color: primaryColor }}>
                        {currentSong?.name || noTrackText}
                    </div>
                )}
            </div>

            {/* Row 3: Loop Button, Play Button, Lyrics Button */}
            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlay();
                }}
                onPointerMove={pointPlayIconGyro}
                onPointerLeave={restPlayIconGyro}
                onPointerCancel={restPlayIconGyro}
                onBlur={restPlayIconGyro}
                disabled={!canTogglePlay || controlsDisabled}
                className={`col-start-1 row-start-1 row-span-2 relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-none bg-(--text-primary) text-black shadow-lg transition-transform before:absolute before:-inset-[10%] before:content-[''] ${controlsDisabled ? 'cursor-not-allowed opacity-45' : 'cursor-none hover:scale-105'}`}
                style={{ backgroundColor: primaryColor, color: 'var(--bg-color)' }}
            >
                <motion.span className="flex items-center justify-center" style={playIconGyroStyle}>
                    {playerState === PlayerState.PLAYING ? (
                        <Pause size={20} fill="currentColor" />
                    ) : (
                        <Play size={20} fill="currentColor" className="ml-1" />
                    )}
                </motion.span>
            </button>

            {/* 两个可自定义槽位。默认仍是循环模式 + 歌词时间轴，和改动前一致。 */}
            <div
                data-ponder-slots
                className="col-start-3 row-start-1 row-span-2 flex items-center gap-1"
            >
                <PlayerControlSlotButton
                    actionId={slotPrimary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    className="justify-self-auto"
                    onCustomize={onCustomizePrimary}
                />

                <PlayerControlSlotButton
                    actionId={slotSecondary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    className="justify-self-auto"
                    onCustomize={onCustomizeSecondary}
                />
                {/* 分隔符：两个可自定义槽位与右侧那组「固定 / 返回播放页」之间的竖线。 */}
                <div
                    aria-hidden="true"
                    className={`mx-1 block h-5 w-px shrink-0 ${isDaylight ? 'bg-black/10' : 'bg-white/20'}`}
                />

                {/* 固定按钮：固定后播放条不再收缩，跟在两个槽位按钮后面。 */}
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinned();
                    }}
                    disabled={controlsDisabled}
                    aria-pressed={isPinned}
                    className={`rounded-full p-2 transition-colors ${
                        isPinned
                            ? isDaylight
                                ? "bg-black/10 text-black"
                                : "bg-white/20"
                            : `opacity-40 hover:opacity-100 ${
                                isDaylight ? "hover:bg-black/5" : "hover:bg-white/10"
                            }`
                    } ${controlsDisabled ? "cursor-not-allowed" : ""}`}
                    style={{ color: primaryColor }}
                    title={pinLabel}
                    aria-label={pinLabel}
                >
                    <Pin
                        size={20}
                        className="h-[18px] w-[18px]"
                        fill={isPinned ? "currentColor" : "none"}
                    />
                </button>
                {/* 返回歌词画报：从别的页面回播放页。 */}
                {showReturnToPlayer && onReturnToPlayer && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onReturnToPlayer();
                        }}
                        disabled={controlsDisabled}
                        className={`flex rounded-full p-2 transition-colors ${
                            isDaylight ? "hover:bg-black/5" : "hover:bg-white/10"
                        } ${controlsDisabled ? "cursor-not-allowed opacity-40" : "opacity-60 hover:opacity-100"}`}
                        style={{ color: primaryColor }}
                        title={returnToPlayerLabel}
                        aria-label={returnToPlayerLabel}
                    >
                        <ChevronRight size={20} className="h-[18px] w-[18px]" />
                    </button>
                )}
            </div>

            {/* Row 2: Current Time, Progress Bar, Duration */}
            {/* HiFi 路线上时长后面多一块 HiFi 徽标，按这一行的宽度换长短，进度条留够最小宽度；Web 路线和原来一模一样。 */}
            {isHifiRoute ? (
                <HifiProgressRow className={PROGRESS_ROW_CLASS} isDaylight={isDaylight} disabled={controlsDisabled}>
                    {progressBar}
                </HifiProgressRow>
            ) : (
                <div className={PROGRESS_ROW_CLASS}>{progressBar}</div>
            )}
        </div>
    );
};

// 折叠视图组件
interface CollapsedViewProps {
    currentTime: MotionValue<number>;
    duration: number;
    onSeek: (time: number) => void;
    primaryColor: string;
    secondaryColor: string;
    trackColor?: string;
    controlsDisabled?: boolean;
}

const CollapsedView: React.FC<CollapsedViewProps> = ({
    currentTime,
    duration,
    onSeek,
    primaryColor,
    secondaryColor,
    trackColor,
    controlsDisabled = false,
}) => {
    return (
        <div className="flex items-center w-full justify-center h-8 px-4">
            <ProgressBar
                currentTime={currentTime}
                duration={duration}
                onSeek={onSeek}
                primaryColor={primaryColor}
                secondaryColor={secondaryColor}
                trackColor={trackColor}
                disabled={controlsDisabled}
                collapsed
                roundedFull
            />
        </div>
    );
};

export default FloatingPlayerControls;
