import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Disc } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatGridMapFolderTitle } from '../../../../utils/gridMapFolderPath';
import { getSizedCoverUrl } from '../../../../utils/coverUrl';
import { useHomeLayoutSettingsStore } from '../../../../stores/useHomeLayoutSettingsStore';
import { useGridViewSettingsStore } from '../../../../stores/useGridViewSettingsStore';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { hasBlockingWindow } from '../../../../utils/keyboardTargets';
import { GridViewTabs, gridChromeClassesFor } from './GridViewTabs';
import { Map as MapIcon } from 'lucide-react';
import { CARD_TITLE_ATTR, MORPH_FRAME_ATTR } from '../transitions/gridMorphContract';
import { useCollectionMorphStore } from '../transitions/collectionMorphStore';
import { LoadingRing } from '@/components/shared/LoadingRing';
import type { DesktopGrid3DAction } from './DesktopGrid3DSurface';

// src/library/suites/grid/home/Grid3DSlider.tsx
// Controlled desktop Grid3D slider shared by Netease, local music, and Navidrome overview surfaces.

export interface Grid3DSliderItem {
    id: string | number;
    name: React.ReactNode;
    coverUrl?: string;
    description?: string;
    summary?: string;
    trackCount?: number;
    trackIds?: string[];
    type?: string;
    isVirtual?: boolean;
}

interface Grid3DSliderProps {
    items: Grid3DSliderItem[];
    focusedIndex: number;
    onFocusedIndexChange: (index: number) => void;
    onSelect: (item: Grid3DSliderItem, index: number) => void;
    isInteractive?: boolean;
    isLoading?: boolean;
    emptyMessage?: string;
    isDaylight: boolean;
    hasFloatingPlayer?: boolean;
    /** 卡与卡之间的空隙（px）；缺省 GRID3D_CARD_GAP。首页 Folia 的标签页签给得更宽（用户定，和歌单区分开）。 */
    cardGap?: number;
    tabs: DesktopGrid3DAction[];
    /** 二级页签那一组的读屏名（在线组是「在线音源：xx」）。 */
    tabsLabel?: string;
    mapButtonLabel: string;
    openGridMap: ()=> void;
    ponderControls?: 'local-grid-controls'
    actions: DesktopGrid3DAction[];
    /** 本地文件夹卡片的右键菜单（删歌单 / 打开所在位置）；只有本地首页装配，虚拟「全部媒体」不触发。 */
    onFolderContextMenu?: (event: React.MouseEvent, folderPath: string) => void;
}

const compactDescription = (description?: string, maxLength = 72) => {
    if (!description) return '';
    const normalized = description.replace(/\s+/g, ' ').trim();
    return normalized.length > maxLength ? `${normalized.substring(0, maxLength)}...` : normalized;
};

/** 首页全画幅封面底部的遮罩：从系统背景色（浅色 #fff / 深色 #000）渐变向上到透明。 */
const homeFullBleedScrim = (isDaylight: boolean): string => {
    const shadeRgb = isDaylight ? '255 255 255' : '0 0 0';
    return `linear-gradient(180deg, rgb(${shadeRgb} / 0%) 26%, rgb(${shadeRgb} / 30%) 50%, rgb(${shadeRgb} / 74%) 74%, rgb(${shadeRgb} / 100%) 100%)`;
};

type Grid3DSliderTextItem = Pick<Grid3DSliderItem, 'type' | 'description' | 'summary'>
    & Partial<Pick<Grid3DSliderItem, 'name' | 'isVirtual'>>;

// 文件夹卡片的第二行 / 信息行显示文件夹路径（= 名称）。虚拟的「全部媒体」没有真实路径，但同一个位置照样
// 显示它的名称（「All Songs / 全部媒体」），不退回描述「Folder / 本地」：这是一直以来的可见文字，
// test/ui 的 local-library 截图基线锁着它。isVirtual 只用于语义判断（批量删除不按文件夹删它）。
const getLocalFolderPath = (item: Grid3DSliderTextItem): string => (
    item.type === 'folder' && typeof item.name === 'string'
        ? item.name
        : ''
);

export const getGrid3DSliderDisplayName = (
    item: Pick<Grid3DSliderItem, 'name' | 'type' | 'isVirtual'>,
): React.ReactNode => {
    const folderPath = getLocalFolderPath(item);
    return folderPath ? formatGridMapFolderTitle(folderPath) : item.name;
};

export const getGrid3DSliderSecondaryText = (
    item: Grid3DSliderTextItem,
): string => (
    getLocalFolderPath(item)
        || (item.type === 'playlist'
        ? compactDescription(item.summary) || compactDescription(item.description)
        : compactDescription(item.description) || compactDescription(item.summary))
);

export const getGrid3DSliderSummaryText = (
    item: Pick<Grid3DSliderItem, 'type' | 'description' | 'summary'>,
): string => {
    const summary = compactDescription(item.summary);
    return summary && summary !== getGrid3DSliderSecondaryText(item) ? summary : '';
};

const DISCRETE_WHEEL_PIXEL_THRESHOLD = 40;
const DISCRETE_WHEEL_DISTANCE_MULTIPLIER = 3;
const GRID3D_CARD_GAP = 48;
// 倒影露出的一段高度（px）：紧贴卡片底边，并在这一段里淡完，所以不会被滚动容器裁出硬边。
// 倒影挂在卡片外框下面（外框底边就是卡片的视觉底边），聚焦卡变高变矮都不影响这 48px。
const GRID3D_REFLECTION_BAND_PX = 48;
export const GRID3D_WINDOW_RADIUS = 18;
export const GRID3D_LEAP_CARDS = 4;

// 同时挂到 DOM 的卡片上限。原来窗口半径按视口自适应（再并上视口范围），一屏能挂十几到几十张；
// 这里改成固定的 10 张滑动窗口——窗口跟着视口走，滚到窗口边缘才往前挪，和无限滚动列表一个道理。
// 目的是把带液态玻璃的卡片数量钉死，内容再多也不会把主线程拖垮。
export const GRID3D_MAX_MOUNTED_CARDS = 10;
// 视口左端再往回留几张：窗口总是从「视口左端 - 这个数」开始，保证可见的卡一定在窗口内。
// 窗口共 10 张，视口一般盖 4–6 张，所以右边还剩 2–4 张缓冲，滚过去之前就已经挂好。
export const GRID3D_LOAD_AHEAD_CARDS = 2;

/**
 * 分页触底加载期间是否冻结窗口推进：往右滚时右侧有卡在转圈、往左滚时左侧有卡在转圈，
 * 就停在当前元素，等这批卡就绪再继续；反向滚开（远离加载区）不拦，程序化居中也不拦。
 */
export const shouldFreezeGrid3DWindow = (
    loadingIndices: readonly number[],
    centerIndex: number,
    movingRight: boolean,
    isProgrammaticScroll: boolean,
): boolean => (
    loadingIndices.length > 0
    && !isProgrammaticScroll
    && loadingIndices.some(index => (movingRight ? index >= centerIndex : index <= centerIndex))
);

// 刚滚出窗口的卡先留一会儿（只隐藏、不删 DOM），快速来回滚不会闪白；3 秒后真正卸载。
export const GRID3D_RETAIN_MS = 3_000;
// 新进入窗口且从未加载过的卡，先显示一下转圈再换成内容（180ms，跟原来的加载态时长一致）。
const GRID3D_LOAD_FEEDBACK_MS = 180;

/**
 * 由当前视口左端算出 10 张窗口的起点。纯函数，便于单测「划到底才往前挪」。
 * 结果钳在 [0, itemCount - 10]，所以窗口不会越界，也不会在列表开头之前留空。
 */
export const resolveGrid3DMountedWindowStart = ({
    viewportStart,
    itemCount,
    maxMounted = GRID3D_MAX_MOUNTED_CARDS,
    loadAhead = GRID3D_LOAD_AHEAD_CARDS,
}: {
    viewportStart: number;
    itemCount: number;
    maxMounted?: number;
    loadAhead?: number;
}): number => {
    if (itemCount <= 0) return 0;
    const count = Math.min(maxMounted, itemCount);
    return Math.max(0, Math.min(itemCount - count, viewportStart - loadAhead));
};

const PROGRAMMATIC_SCROLL_SETTLE_PX = 3;
const PROGRAMMATIC_SCROLL_TIMEOUT_MS = 600;
const PROGRAMMATIC_SCROLL_IDLE_TIMEOUT_MS = 250;
const WHEEL_SMOOTHING_SETTLE_DISTANCE = 0.5;
const WHEEL_SMOOTHING_MIN_PROGRESS = 0.01;
const WHEEL_SMOOTHING_MAX_DURATION_MS = 800;

export interface Grid3DWheelInput {
    delta: number;
    isDiscreteMouseWheel: boolean;
}

// Normalizes browser wheel units while keeping high-frequency trackpad input on the direct-scroll path.
export const resolveGrid3DWheelInput = (
    deltaX: number,
    deltaY: number,
    deltaMode: number,
    pageSize: number,
): Grid3DWheelInput => {
    const rawDelta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY;
    const unitScale = deltaMode === 1
        ? 32
        : deltaMode === 2
            ? Math.max(pageSize, 1)
            : 1;

    return {
        delta: rawDelta * unitScale,
        isDiscreteMouseWheel: deltaMode !== 0 || Math.abs(rawDelta) >= DISCRETE_WHEEL_PIXEL_THRESHOLD,
    };
};

/**
 * Serializes item IDs safely to prevent collision when IDs contain commas (e.g. folder paths).
 */
export const getGrid3DItemsSignature = (items: { id: string | number }[]): string =>
    JSON.stringify(items.map(item => String(item.id)));

/**
 * Calculates clamped target scrollLeft to center the card at the given index.
 */
export const getGrid3DTargetScrollLeft = (
    index: number,
    containerWidth: number,
    scrollWidth: number,
    cardPitch: number,
    coverSize: number,
    edgePadding: number,
): number => {
    const maxScrollLeft = Math.max(0, scrollWidth - containerWidth);
    const rawTarget = edgePadding + index * cardPitch + coverSize / 2 - containerWidth / 2;
    return Math.max(0, Math.min(maxScrollLeft, rawTarget));
};

/**
 * Identifies the layout the cached card centers were measured in. The card count alone is not
 * enough: `coverSize` and `edgePadding` move every card whenever a container breakpoint flips or
 * the floating player appears, and neither changes the count.
 */
export const getGrid3DCardGeometryKey = (
    cardCount: number,
    viewportWidth: number,
    firstCardWidth: number,
    firstCardOffsetLeft: number,
): string => `${cardCount}:${viewportWidth}:${firstCardWidth}:${firstCardOffsetLeft}`;

// 逐帧写进 style 的尺寸：留两位小数就够了，也避免浮点噪声让每帧都判定为「变了」。
const roundToHundredth = (value: number) => Math.round(value * 100) / 100;

/**
 * 卡片阴影按缩放比例跟着走（原来是整张卡一起 scale，阴影也被一起放大）。
 * 基准值写在 data-grid3d-scaled-shadow 上，格式「y blur spread color」，例如 "8 16 0 rgba(40,40,40,0.2)"。
 */
export const getGrid3DScaledShadow = (base: string, scale: number): string => {
    const [y = '0', blur = '0', spread = '0', ...color] = base.trim().split(/\s+/);
    const dim = (value: string) => `${roundToHundredth(Number(value) * scale)}px`;
    return `0 ${dim(y)} ${dim(blur)} ${dim(spread)} ${color.join(' ')}`.trim();
};

const clampFocusedIndex = (index: number, itemCount: number) => {
    if (itemCount <= 0 || !Number.isFinite(index)) {
        return 0;
    }

    return Math.min(Math.max(0, Math.trunc(index)), itemCount - 1);
};

export const getGrid3DWindowRange = (
    focusedIndex: number,
    itemCount: number,
    radius = GRID3D_WINDOW_RADIUS,
): { start: number; end: number } => {
    const safeIndex = clampFocusedIndex(focusedIndex, itemCount);
    return {
        start: Math.max(0, safeIndex - radius),
        end: Math.min(itemCount, safeIndex + radius + 1),
    };
};

export type Grid3DTransitionMode = 'none' | 'direct' | 'leap';

/**
 * Resolves the transition mode for external focus changes:
 * - 'none': Immediate jump (list change, same index, or reduced motion).
 * - 'direct': Continuous smooth scroll within the rendered window radius.
 * - 'leap': Distant jump that stages cards near the destination before smoothly gliding in.
 */
export const resolveGrid3DTransitionMode = ({
    isListChanged,
    prevIndex,
    nextIndex,
    reduceMicroMotion = false,
}: {
    isListChanged: boolean;
    prevIndex: number;
    nextIndex: number;
    reduceMicroMotion?: boolean;
}): Grid3DTransitionMode => {
    if (reduceMicroMotion || isListChanged || prevIndex === nextIndex) {
        return 'none';
    }
    if (Math.abs(nextIndex - prevIndex) <= GRID3D_WINDOW_RADIUS) {
        return 'direct';
    }
    return 'leap';
};

/**
 * Resolves staging index and scroll direction for leap transitions.
 */
export const resolveGrid3DLeapPlan = ({
    prevIndex,
    nextIndex,
    itemCount,
    leapCards = GRID3D_LEAP_CARDS,
}: {
    prevIndex: number;
    nextIndex: number;
    itemCount: number;
    leapCards?: number;
}): { direction: number; stagingIndex: number } => {
    const direction = Math.sign(nextIndex - prevIndex);
    const stagingIndex = clampFocusedIndex(nextIndex - direction * leapCards, itemCount);
    return { direction, stagingIndex };
};

export const Grid3DSlider: React.FC<Grid3DSliderProps> = ({
    items,
    focusedIndex,
    onFocusedIndexChange,
    onSelect,
    isInteractive = true,
    isLoading = false,
    emptyMessage,
    isDaylight,
    hasFloatingPlayer = false,
    cardGap = GRID3D_CARD_GAP,
    tabs,
    tabsLabel,
    mapButtonLabel,
    openGridMap,
    ponderControls,
    actions,
    onFolderContextMenu,
}) => {
    const { t } = useTranslation();
    const grid3dCardStyle = useHomeLayoutSettingsStore(state => state.grid3dCardStyle);
    const minCardScale = useGridViewSettingsStore(state => state.gridViewMinCardScale);
    const fullBleedCover = useGridViewSettingsStore(state => state.gridViewFullBleedCover);
    const reduceMicroMotion = useReducedMotionFor('uiMicroMotion');

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const onFocusedIndexChangeRef = useRef(onFocusedIndexChange);
    const focusedIndexRef = useRef(focusedIndex);
    const lastInternalFocusRef = useRef<number | null>(null);
    const prevItemsSignatureRef = useRef<string | null>(null);
    const prevFocusedIndexRef = useRef(focusedIndex);
    const isProgrammaticScrollRef = useRef(false);
    const programmaticTargetLeftRef = useRef<number | null>(null);
    const programmaticScrollTimeoutRef = useRef<any>(null);
    const lastKeyboardNavTimeRef = useRef(0);
    const wheelIdleTimerRef = useRef<any>(null);
    const momentumVelocityRef = useRef(0);
    const momentumRafRef = useRef<number | null>(null);
    const wheelSmoothingRafRef = useRef<number | null>(null);
    const wheelSmoothingTargetRef = useRef<number | null>(null);
    const wheelSmoothingLastTimeRef = useRef(0);
    const wheelSmoothingStartedAtRef = useRef(0);
    const isDraggingRef = useRef(false);
    const startXRef = useRef(0);
    const scrollLeftRef = useRef(0);
    const dragDistanceRef = useRef(0);
    const lastDragScrollRef = useRef(0);
    const lastDragTimeRef = useRef(0);

    const [containerSize, setContainerSize] = useState(() => {
        if (typeof window === 'undefined') {
            return { width: 0, height: 0 };
        }
        return { width: window.innerWidth, height: window.innerHeight };
    });

    focusedIndexRef.current = focusedIndex;

    useEffect(() => {
        onFocusedIndexChangeRef.current = onFocusedIndexChange;
    }, [onFocusedIndexChange]);

    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;

        const updateContainerSize = () => {
            const nextWidth = element.clientWidth;
            const nextHeight = element.clientHeight;

            setContainerSize((prev) => (
                prev.width === nextWidth && prev.height === nextHeight
                    ? prev
                    : { width: nextWidth, height: nextHeight }
            ));
        };

        updateContainerSize();

        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateContainerSize);
            return () => window.removeEventListener('resize', updateContainerSize);
        }

        const observer = new ResizeObserver(updateContainerSize);
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    const isDesktopWidth = containerSize.width >= 768;
    const isNarrowLayout = containerSize.width > 0 && containerSize.width < 768;
    const isShortLayout = containerSize.height > 0 && containerSize.height < (hasFloatingPlayer ? 420 : 380);
    const useCompactMetrics = isNarrowLayout || isShortLayout;
    const isLargeDesktop = !useCompactMetrics
        && isDesktopWidth
        && containerSize.width >= 1440
        && containerSize.height >= (hasFloatingPlayer ? 660 : 600);
    const isUltraDesktop = !useCompactMetrics
        && isDesktopWidth
        && containerSize.width >= 2000
        && containerSize.height >= (hasFloatingPlayer ? 780 : 720);

    const coverSize = useCompactMetrics
        ? (isDesktopWidth ? 208 : 192)
        : (isDesktopWidth ? (isUltraDesktop ? 360 : isLargeDesktop ? 312 : 218) : 224);
    const edgePadding = Math.max(0, (containerSize.width - coverSize) / 2);

    const safeFocusedIndex = clampFocusedIndex(focusedIndex, items.length);
    const itemsSignature = useMemo(() => getGrid3DItemsSignature(items), [items]);

    const cardPitch = coverSize + cardGap;

    // 同时只挂 10 张卡：窗口起点跟着视口左端走（往前留几张缓冲），只有滚到窗口边缘才往前/往后挪。
    // 和无限滚动列表一样——内容再多，DOM 里的玻璃卡始终是这一小撮，不会越积越多拖垮主线程。
    const [windowStart, setWindowStart] = useState(0);
    const windowStartRef = useRef(0);
    // 新进入窗口的卡先转一下圈再换成内容。只对「往右挪、第一次到达」的卡生效，往回滚不重复转。
    const [loadingIndices, setLoadingIndices] = useState<Set<number>>(() => new Set());
    // 滚动拦截要读「此刻」的加载态，不能等 state 重渲染：markLoading 和定时器里同步这份 ref。
    const loadingIndicesRef = useRef<Set<number>>(new Set());
    const loadTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
    const loadedUpToRef = useRef(0);
    // 刚滚出窗口的卡先留 3 秒（隐藏但不删 DOM），快速来回甩不会闪白；到期才真正卸载。
    const retentionRef = useRef<Map<number, number>>(new Map());
    // 只取 setter：到期时 setState 触发一次重渲染，把保留表里过期的卡从 DOM 里摘掉。
    const [, setRetentionTick] = useState(0);
    const retentionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const markLoading = useCallback((indices: number[]) => {
        if (indices.length === 0) return;
        // 触底一次跳进多张新卡时只留一个圈：取前进方向最前沿那张（索引最大），
        // 它才是「右侧正在加载」的那张；一屏冒出好几个圈既吵又像卡住。
        // 上一批还没到时的圈也一并收掉，任何时刻最多只有一个加载态。
        loadTimersRef.current.forEach(timer => clearTimeout(timer));
        loadTimersRef.current.clear();
        const only = Math.max(...indices);
        const next = new Set([only]);
        loadingIndicesRef.current = next;
        setLoadingIndices(next);
        loadTimersRef.current.set(only, setTimeout(() => {
            loadTimersRef.current.delete(only);
            const cleared = new Set<number>();
            loadingIndicesRef.current = cleared;
            setLoadingIndices(prev => (prev.has(only) ? cleared : prev));
        }, GRID3D_LOAD_FEEDBACK_MS));
    }, []);

    const scheduleRetentionEviction = useCallback(() => {
        if (retentionTimerRef.current) clearTimeout(retentionTimerRef.current);
        let earliest = Number.POSITIVE_INFINITY;
        retentionRef.current.forEach(expiry => {
            if (expiry < earliest) earliest = expiry;
        });
        if (!Number.isFinite(earliest)) {
            retentionTimerRef.current = null;
            return;
        }
        retentionTimerRef.current = setTimeout(() => {
            retentionTimerRef.current = null;
            const now = Date.now();
            retentionRef.current.forEach((expiry, index) => {
                if (expiry <= now) retentionRef.current.delete(index);
            });
            setRetentionTick(tick => tick + 1);
            if (retentionRef.current.size > 0) scheduleRetentionEviction();
        }, Math.max(0, earliest - Date.now()));
    }, []);

    // 列表换了（同页内 props 变，不是重挂）旧索引就失效了：窗口归零，清掉所有加载态与延迟卸载。
    useEffect(() => {
        windowStartRef.current = 0;
        setWindowStart(0);
        loadedUpToRef.current = 0;
        retentionRef.current.clear();
        loadTimersRef.current.forEach(timer => clearTimeout(timer));
        loadTimersRef.current.clear();
        const cleared = new Set<number>();
        loadingIndicesRef.current = cleared;
        setLoadingIndices(cleared);
    }, [itemsSignature]);

    const windowEnd = Math.min(items.length, windowStart + GRID3D_MAX_MOUNTED_CARDS);

    // 渲染的索引 = 当前 10 张窗口 ∪ 还在 3 秒保留期内的卡。保留卡只隐藏不画，回收完就从这里消失。
    // 只有 10 来个索引，重渲染时现算即可；保留表过期靠 setRetentionTick 触发重渲染。
    const renderIndices: number[] = [];
    const seenIndices = new Set<number>();
    for (let index = windowStart; index < windowEnd; index += 1) {
        if (!seenIndices.has(index)) {
            seenIndices.add(index);
            renderIndices.push(index);
        }
    }
    retentionRef.current.forEach((_, index) => {
        if (index >= 0 && index < items.length && !seenIndices.has(index)) {
            seenIndices.add(index);
            renderIndices.push(index);
        }
    });
    renderIndices.sort((a, b) => a - b);

    // 卡片未缩放时的高度（只跟封面尺寸、卡片样式、内容三行文字有关），按几何键缓存一次。
    // 拖动时每帧只读缓存、不量 DOM：内容层始终按自然尺寸排版，它的 offsetHeight 就是卡片原高。
    const cardMeasureRef = useRef<{ key: string; heights: Map<number, number> }>({
        key: '',
        heights: new Map(),
    });

    // 滚动把视口推近窗口边缘时才挪窗口：往前挪 = 增量加载后面的卡，往后挪 = 加载前面的卡。
    // 这是唯一改挂载范围的入口；滚轮、拖拽、键盘、程序化滚动都走 handleScroll → 这里。
    const advanceWindow = useCallback((viewportStart: number) => {
        if (items.length === 0) return;
        const nextStart = resolveGrid3DMountedWindowStart({ viewportStart, itemCount: items.length });
        if (nextStart === windowStartRef.current) return;

        // 分页触底加载还没完时冻结窗口：停在当前元素上，等转圈那批卡就绪再继续推进。
        // 用 ref 读即时加载态（state 要等重渲染才同步）。程序化居中不冻——那是用户点名的目标。
        // 注意加载卡是在「本次」推进里 mark 的，所以冻结要在下一次推进时生效，正是加载持续的 180ms。
        const pendingLoading = Array.from(loadingIndicesRef.current);
        if (pendingLoading.length > 0 && scrollContainerRef.current) {
            const container = scrollContainerRef.current;
            const centerIndex = clampFocusedIndex(
                Math.round((container.scrollLeft + container.clientWidth / 2 - edgePadding - coverSize / 2) / cardPitch),
                items.length,
            );
            if (shouldFreezeGrid3DWindow(pendingLoading, centerIndex, nextStart > windowStartRef.current, isProgrammaticScrollRef.current)) return;
        }

        const previousStart = windowStartRef.current;
        const previousEnd = Math.min(items.length, previousStart + GRID3D_MAX_MOUNTED_CARDS);
        const nextEnd = Math.min(items.length, nextStart + GRID3D_MAX_MOUNTED_CARDS);
        const now = Date.now();

        // 离开窗口的卡进保留表（3 秒后才真删）；回到窗口的卡立刻从保留表拿出来。
        for (let index = previousStart; index < previousEnd; index += 1) {
            if (index < nextStart || index >= nextEnd) {
                retentionRef.current.set(index, now + GRID3D_RETAIN_MS);
            }
        }
        for (let index = nextStart; index < nextEnd; index += 1) {
            retentionRef.current.delete(index);
        }

        // 连续滚动每次只挪一张，静默挂上就行；只有一次跨过多张的跳跃（跳到远处、大批增量）
        // 才显示转圈，否则每滚过一张都闪一下加载态反而更卡。
        const fresh: number[] = [];
        if (nextStart - previousStart > 1) {
            for (let index = Math.max(previousEnd, nextStart); index < nextEnd; index += 1) {
                if (index >= loadedUpToRef.current) fresh.push(index);
            }
        }
        loadedUpToRef.current = Math.max(loadedUpToRef.current, nextEnd);
        markLoading(fresh);
        scheduleRetentionEviction();

        windowStartRef.current = nextStart;
        setWindowStart(nextStart);
    }, [cardPitch, coverSize, edgePadding, items.length, markLoading, scheduleRetentionEviction]);

    const updateCardTransforms = useCallback(() => {
        const container = scrollContainerRef.current;
        if (!container) return undefined;
        const maxDist = 600;
        const isImage = grid3dCardStyle === 'image';
        const peakScale = isImage ? 1.25 : 1.2;
        const minScale = minCardScale;
        const cards = container.querySelectorAll<HTMLElement>('[data-grid3d-index]');
        const viewportWidth = container.clientWidth;
        const containerCenter = container.scrollLeft + viewportWidth / 2;
        const closestIndex = clampFocusedIndex(
            Math.round((containerCenter - edgePadding - coverSize / 2) / cardPitch),
            items.length,
        );

        // 视口左端落在哪张卡上，就按它决定 10 张窗口的起点。
        const viewportStart = Math.max(0, Math.floor((container.scrollLeft - edgePadding) / cardPitch));
        advanceWindow(viewportStart);
        // 量出来的高度只在同一套版式下有效：换封面尺寸、换卡片样式、换列表都要重新量。
        const measureKey = `${itemsSignature}|${coverSize}|${grid3dCardStyle}|${fullBleedCover}`;
        const measured = cardMeasureRef.current;
        if (measured.key !== measureKey) {
            measured.key = measureKey;
            measured.heights.clear();
        }

        for (let i = 0; i < cards.length; i++) {
            const el = cards[i];
            // 保留期的卡已经隐藏，不量不写：既省掉无用样式写入，也不会把 0 高缓存进去。
            if (el.dataset.grid3dRetained === 'true') continue;
            const itemIndex = Number(el.dataset.grid3dIndex);
            const cardCenter = edgePadding + itemIndex * cardPitch + coverSize / 2;
            const pixelDist = Math.abs(cardCenter - containerCenter);
            const tValue = Math.min(pixelDist / maxDist, 1);

            const scale = peakScale - (peakScale - minScale) * tValue;
            // 上浮量原来写在 scale() 里面，会被一起放大；现在单独位移，乘上 scale 才是同样的观感。
            const y = -6 * (1 - tValue) * scale;
            const z = Math.max(1, Math.round(10 - 9 * tValue));

            // 只留位移：放大/缩小靠下面改 width/height，1px 的边框与 outline 才不会被缩放带粗。
            el.style.transform = `translateY(${roundToHundredth(y)}px)`;
            el.style.zIndex = String(z);

            // 外框（带边框、outline 的那层）只改 width/height，绝不 scale：1px 的线才能一直是 1px。
            // 里面的内容层用 zoom 缩放（同样是排版意义上的放大缩小，不是 transform），
            // 字号、圆角、图文比例都按比例走，外框量出来的尺寸和内容正好对齐。
            const boxes = el.querySelectorAll<HTMLElement>('[data-grid3d-scaled-box]');
            const contents = el.querySelectorAll<HTMLElement>('[data-grid3d-scaled-content]');
            if (boxes.length === 0 || contents.length === 0) continue;

            let naturalHeight = measured.heights.get(itemIndex);
            if (naturalHeight === undefined) {
                const content = contents[0];
                // 有的引擎里 offsetHeight 会带上 zoom 的缩放，量原高时先把它摘掉，量完再放回去。
                const zoom = content.style.getPropertyValue('zoom');
                if (zoom) content.style.removeProperty('zoom');
                const measuredHeight = content.offsetHeight;
                if (zoom) content.style.setProperty('zoom', zoom);
                // 还没排版（或被隐藏页签藏着）时是 0：先按封面高度顶着，但不记进缓存，下一帧再量。
                if (measuredHeight > 0) measured.heights.set(itemIndex, measuredHeight);
                naturalHeight = measuredHeight > 0 ? measuredHeight : coverSize;
            }

            // 槽位本身保留卡片原始高度，行高和竖直位置才不会随焦点变大变小而晃。
            // 这里每次都写：卡片滚出窗口后会被卸载，回来时是新节点，只在首次量到时写，槽位高度就丢了，
            // 卡片会按 0 高的槽位居中、明显往上飘（滚得快时最容易撞到）。
            const nextSlotHeight = `${naturalHeight}px`;
            if (el.style.height !== nextSlotHeight) el.style.height = nextSlotHeight;

            const nextWidth = `${roundToHundredth(coverSize * scale)}px`;
            const nextHeight = `${roundToHundredth(naturalHeight * scale)}px`;
            for (let b = 0; b < boxes.length; b += 1) {
                const box = boxes[b];
                if (box.style.width !== nextWidth) box.style.width = nextWidth;
                if (box.style.height !== nextHeight) box.style.height = nextHeight;
                const baseRadius = box.dataset.grid3dScaledRadius;
                if (baseRadius) {
                    const nextRadius = `${roundToHundredth(Number(baseRadius) * scale)}px`;
                    if (box.style.borderRadius !== nextRadius) box.style.borderRadius = nextRadius;
                }
                // 阴影原来跟着 scale 一起放大，不补回来卡片就会显得「偏硬」。
                const baseShadow = box.dataset.grid3dScaledShadow;
                if (baseShadow) {
                    const nextShadow = getGrid3DScaledShadow(baseShadow, scale);
                    if (box.style.boxShadow !== nextShadow) box.style.boxShadow = nextShadow;
                }
            }

            // 倒影那条带子原来也在被缩放的层里，高度同样按比例走。
            const bands = el.querySelectorAll<HTMLElement>('[data-grid3d-scaled-band]');
            const nextBandHeight = `${roundToHundredth(GRID3D_REFLECTION_BAND_PX * scale)}px`;
            for (let d = 0; d < bands.length; d += 1) {
                if (bands[d].style.height !== nextBandHeight) bands[d].style.height = nextBandHeight;
            }

            const nextZoom = String(roundToHundredth(scale));
            for (let c = 0; c < contents.length; c += 1) {
                if (contents[c].style.getPropertyValue('zoom') !== nextZoom) {
                    contents[c].style.setProperty('zoom', nextZoom);
                }
            }
        }

        return closestIndex;
    }, [advanceWindow, cardPitch, coverSize, edgePadding, fullBleedCover, grid3dCardStyle, items.length, itemsSignature, minCardScale]);

    const reportFocusedIndex = useCallback((index: number) => {
        const nextIndex = clampFocusedIndex(index, items.length);
        if (nextIndex === focusedIndexRef.current) {
            return;
        }

        lastInternalFocusRef.current = nextIndex;
        onFocusedIndexChangeRef.current(nextIndex);
    }, [items.length]);

    const stopMomentum = useCallback(() => {
        if (momentumRafRef.current !== null) {
            cancelAnimationFrame(momentumRafRef.current);
            momentumRafRef.current = null;
        }
        momentumVelocityRef.current = 0;
    }, []);

    const stopWheelSmoothing = useCallback(() => {
        if (wheelSmoothingRafRef.current !== null) {
            cancelAnimationFrame(wheelSmoothingRafRef.current);
            wheelSmoothingRafRef.current = null;
        }
        wheelSmoothingTargetRef.current = null;
        wheelSmoothingLastTimeRef.current = 0;
        wheelSmoothingStartedAtRef.current = 0;
    }, []);

    // Coalesces low-frequency mouse-wheel notches into one compositor-friendly scroll update per frame.
    const smoothDiscreteWheelBy = useCallback((delta: number) => {
        const container = scrollContainerRef.current;
        if (!container) return;

        const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
        const currentTarget = wheelSmoothingTargetRef.current ?? container.scrollLeft;
        wheelSmoothingTargetRef.current = Math.max(
            0,
            Math.min(maxScrollLeft, currentTarget + delta * DISCRETE_WHEEL_DISTANCE_MULTIPLIER),
        );
        wheelSmoothingStartedAtRef.current = performance.now();

        if (wheelSmoothingRafRef.current !== null) return;

        const tick = (now: number) => {
            const activeContainer = scrollContainerRef.current;
            const target = wheelSmoothingTargetRef.current;
            if (!activeContainer || target === null) {
                stopWheelSmoothing();
                return;
            }

            const elapsed = wheelSmoothingLastTimeRef.current === 0
                ? 16.67
                : Math.min(now - wheelSmoothingLastTimeRef.current, 32);
            wheelSmoothingLastTimeRef.current = now;
            const progress = 1 - Math.pow(0.78, elapsed / 16.67);
            const liveMaxScrollLeft = Math.max(
                0,
                activeContainer.scrollWidth - activeContainer.clientWidth,
            );
            const boundedTarget = Math.max(0, Math.min(liveMaxScrollLeft, target));
            wheelSmoothingTargetRef.current = boundedTarget;
            const beforeScrollLeft = activeContainer.scrollLeft;
            const remaining = boundedTarget - beforeScrollLeft;
            const totalElapsed = wheelSmoothingStartedAtRef.current > 0
                ? now - wheelSmoothingStartedAtRef.current
                : 0;

            if (
                Math.abs(remaining) <= WHEEL_SMOOTHING_SETTLE_DISTANCE
                || totalElapsed >= WHEEL_SMOOTHING_MAX_DURATION_MS
            ) {
                activeContainer.scrollLeft = boundedTarget;
                stopWheelSmoothing();
                return;
            }

            activeContainer.scrollLeft += remaining * progress;
            const actualProgress = Math.abs(activeContainer.scrollLeft - beforeScrollLeft);
            if (actualProgress < WHEEL_SMOOTHING_MIN_PROGRESS) {
                activeContainer.scrollLeft = boundedTarget;
                stopWheelSmoothing();
                return;
            }

            wheelSmoothingRafRef.current = requestAnimationFrame(tick);
        };

        wheelSmoothingRafRef.current = requestAnimationFrame(tick);
    }, [stopWheelSmoothing]);

    const startMomentum = useCallback(() => {
        const container = scrollContainerRef.current;
        if (!container || Math.abs(momentumVelocityRef.current) < 0.5) return;

        let lastTime = performance.now();
        const friction = 0.80;

        const tick = (now: number) => {
            const elapsed = now - lastTime;
            lastTime = now;
            const frames = elapsed / 16.67;
            momentumVelocityRef.current *= Math.pow(friction, frames);

            if (Math.abs(momentumVelocityRef.current) < 0.5) {
                momentumVelocityRef.current = 0;
                momentumRafRef.current = null;
                return;
            }

            container.scrollLeft += momentumVelocityRef.current;
            momentumRafRef.current = requestAnimationFrame(tick);
        };

        momentumRafRef.current = requestAnimationFrame(tick);
    }, []);

    const clearProgrammaticScrollState = useCallback(() => {
        isProgrammaticScrollRef.current = false;
        programmaticTargetLeftRef.current = null;
        if (programmaticScrollTimeoutRef.current) {
            clearTimeout(programmaticScrollTimeoutRef.current);
            programmaticScrollTimeoutRef.current = null;
        }
    }, []);

    const armProgrammaticScrollTimeout = useCallback((timeoutMs: number) => {
        if (programmaticScrollTimeoutRef.current) {
            clearTimeout(programmaticScrollTimeoutRef.current);
        }
        programmaticScrollTimeoutRef.current = setTimeout(() => {
            clearProgrammaticScrollState();
        }, timeoutMs);
    }, [clearProgrammaticScrollState]);

    const stopKineticScroll = useCallback(() => {
        if (wheelIdleTimerRef.current) {
            clearTimeout(wheelIdleTimerRef.current);
            wheelIdleTimerRef.current = null;
        }
        stopWheelSmoothing();
        stopMomentum();
    }, [stopMomentum, stopWheelSmoothing]);

    const centerIndex = useCallback((index: number, behavior: ScrollBehavior = 'smooth') => {
        if (index < 0 || index >= items.length) return;
        const container = scrollContainerRef.current;
        if (!container) return;

        const targetScrollLeft = getGrid3DTargetScrollLeft(
            index,
            container.clientWidth,
            container.scrollWidth,
            cardPitch,
            coverSize,
            edgePadding,
        );

        isProgrammaticScrollRef.current = true;
        programmaticTargetLeftRef.current = targetScrollLeft;
        armProgrammaticScrollTimeout(PROGRAMMATIC_SCROLL_TIMEOUT_MS);

        container.scrollTo({
            left: targetScrollLeft,
            behavior,
        });
    }, [armProgrammaticScrollTimeout, cardPitch, coverSize, edgePadding, items.length]);

    const scrollToIndex = useCallback((index: number) => {
        if (!isInteractive) return;
        stopKineticScroll();
        reportFocusedIndex(index);
        centerIndex(index, 'smooth');
    }, [centerIndex, isInteractive, reportFocusedIndex, stopKineticScroll]);

    useEffect(() => {
        if (isLoading || items.length === 0) return;
        const nextIndex = clampFocusedIndex(focusedIndex, items.length);

        if (nextIndex !== focusedIndex) {
            onFocusedIndexChangeRef.current(nextIndex);
            return;
        }

        const isListChanged = prevItemsSignatureRef.current !== itemsSignature;
        const prevIndex = prevFocusedIndexRef.current;

        prevItemsSignatureRef.current = itemsSignature;
        prevFocusedIndexRef.current = nextIndex;

        if (lastInternalFocusRef.current === nextIndex) {
            lastInternalFocusRef.current = null;
            const frameId = requestAnimationFrame(() => updateCardTransforms());
            return () => cancelAnimationFrame(frameId);
        }

        const transitionMode = resolveGrid3DTransitionMode({
            isListChanged,
            prevIndex,
            nextIndex,
            reduceMicroMotion,
        });

        const frameId = requestAnimationFrame(() => {
            if (transitionMode === 'leap') {
                const { stagingIndex } = resolveGrid3DLeapPlan({
                    prevIndex,
                    nextIndex,
                    itemCount: items.length,
                });
                centerIndex(stagingIndex, 'auto');
                updateCardTransforms();
                centerIndex(nextIndex, 'smooth');
            } else {
                centerIndex(nextIndex, transitionMode === 'direct' ? 'smooth' : 'auto');
                updateCardTransforms();
            }
        });
        return () => cancelAnimationFrame(frameId);
    }, [centerIndex, focusedIndex, isLoading, items.length, itemsSignature, reduceMicroMotion, updateCardTransforms]);

    // 集合页正在退场（封面沿飞行动画回原位）时，morph 层把 exit 挂着，飞行结束才收掉。
    // 这段时间里不能抢着把焦点卡拉回中心：那会先把卡片放回它原来的位置，再被瞬间拽到中间。
    const morphExitActive = useCollectionMorphStore(state => state.exit !== null);

    const realignFocusedCard = useCallback((behavior: ScrollBehavior) => {
        const frameId = requestAnimationFrame(() => {
            centerIndex(clampFocusedIndex(focusedIndex, items.length), behavior);
            updateCardTransforms();
        });
        return () => cancelAnimationFrame(frameId);
    }, [centerIndex, focusedIndex, items.length, updateCardTransforms]);

    // 切回这个页签（被 keep-alive 保持但不活动，现在重新激活）时把焦点卡重新对正：不活动期间可能有一次
    // 没跑完的平滑滚动被打断、或容器尺寸变过，滚动位置会停在半路，而上面那个居中 effect 因为焦点和列表
    // 都没变不会重跑。只在 false → true 这一下动，不干扰活动中的正常滚动。
    // 从集合页退回来时先等退场飞完（exit 还在）再动，且一律用 smooth 滑过去，不再瞬间跳位。
    const wasInteractiveRef = useRef(isInteractive);
    const realignPendingRef = useRef(false);
    useEffect(() => {
        const wasInteractive = wasInteractiveRef.current;
        wasInteractiveRef.current = isInteractive;
        if (wasInteractive || !isInteractive || isLoading || items.length === 0) return;
        if (useCollectionMorphStore.getState().exit) {
            realignPendingRef.current = true;
            return;
        }
        return realignFocusedCard('smooth');
    }, [isLoading, isInteractive, items.length, realignFocusedCard]);

    // 退场飞行结束（exit 收掉）之后补上这次对正：用户先看到卡片落回原位，再看到整排顺着滑到中心，
    // 而不是落位的那一帧被拽走。
    useEffect(() => {
        if (morphExitActive || !realignPendingRef.current) return;
        realignPendingRef.current = false;
        return realignFocusedCard('smooth');
    }, [morphExitActive, realignFocusedCard]);

    const handleScroll = useCallback(() => {
        if (!isInteractive) {
            updateCardTransforms();
            return;
        }

        const container = scrollContainerRef.current;
        if (!container) return;

        const closestIndex = updateCardTransforms();

        if (isProgrammaticScrollRef.current) {
            if (programmaticTargetLeftRef.current !== null) {
                const diff = Math.abs(container.scrollLeft - programmaticTargetLeftRef.current);
                if (diff < PROGRAMMATIC_SCROLL_SETTLE_PX) {
                    clearProgrammaticScrollState();
                } else {
                    // 原生平滑滚动仍在活跃推进中：通过空闲看门狗续期抑制窗口，防止远距离平滑滚动超过初始超时而提前上报中间焦点。
                    // 只要浏览器仍在触发 scroll 事件朝目标推进就持续抑制；若滚动停止或卡死，将在空闲超时后兜底恢复。
                    armProgrammaticScrollTimeout(PROGRAMMATIC_SCROLL_IDLE_TIMEOUT_MS);
                }
            } else {
                clearProgrammaticScrollState();
            }
            return;
        }

        if (closestIndex !== undefined) {
            reportFocusedIndex(closestIndex);
        }

    }, [armProgrammaticScrollTimeout, clearProgrammaticScrollState, isInteractive, reportFocusedIndex, updateCardTransforms]);

    const handleMouseDown = (event: React.MouseEvent) => {
        if (!isInteractive || !scrollContainerRef.current || event.button !== 0) return;

        // 用户主动拖拽接管滚动，解除程序化滚动的抑制并恢复焦点实时上报，避免拖拽打断期间焦点被卡住。
        clearProgrammaticScrollState();
        stopKineticScroll();
        isDraggingRef.current = true;
        startXRef.current = event.pageX - scrollContainerRef.current.offsetLeft;
        scrollLeftRef.current = scrollContainerRef.current.scrollLeft;
        dragDistanceRef.current = 0;
        lastDragScrollRef.current = scrollContainerRef.current.scrollLeft;
        lastDragTimeRef.current = performance.now();
    };

    const handleMouseMove = (event: React.MouseEvent) => {
        if (!isInteractive || !isDraggingRef.current || !scrollContainerRef.current) return;

        event.preventDefault();
        const x = event.pageX - scrollContainerRef.current.offsetLeft;
        const walk = (x - startXRef.current) * 1.5;
        dragDistanceRef.current = Math.abs(walk);

        scrollContainerRef.current.scrollLeft = scrollLeftRef.current - walk;
        const nowScroll = scrollContainerRef.current.scrollLeft;

        const now = performance.now();
        const dt = now - lastDragTimeRef.current;
        if (dt > 0) {
            momentumVelocityRef.current = (nowScroll - lastDragScrollRef.current) / dt * 16;
        }
        lastDragScrollRef.current = nowScroll;
        lastDragTimeRef.current = now;
    };

    const handleMouseUpOrLeave = () => {
        if (!isInteractive || !isDraggingRef.current) return;
        isDraggingRef.current = false;
        startMomentum();
    };

    useEffect(() => {
        if (!isInteractive) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            // A window or a dialog over the page has the keyboard.
            if (hasBlockingWindow()) return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable || Boolean(target.closest('button, input, select, textarea, a[href]')))
            ) {
                return;
            }

            if (event.key === 'Enter') {
                if (event.repeat || items.length === 0) return;
                event.preventDefault();
                const focusedItem = items[safeFocusedIndex];
                if (focusedItem) onSelect(focusedItem, safeFocusedIndex);
                return;
            }

            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                return;
            }

            event.preventDefault();
            const now = performance.now();
            if (now - lastKeyboardNavTimeRef.current < 200) return;
            lastKeyboardNavTimeRef.current = now;
            scrollToIndex(event.key === 'ArrowLeft' ? safeFocusedIndex - 1 : safeFocusedIndex + 1);
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isInteractive, items, onSelect, safeFocusedIndex, scrollToIndex]);

    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container || !isInteractive) return;

        const handleWheelEvent = (event: WheelEvent) => {
            event.preventDefault();

            // 用户滚轮主动接管滚动，解除程序化抑制并打断惯性滚动。
            clearProgrammaticScrollState();
            stopMomentum();
            const wheelInput = resolveGrid3DWheelInput(
                event.deltaX,
                event.deltaY,
                event.deltaMode,
                container.clientWidth,
            );

            if (wheelInput.isDiscreteMouseWheel) {
                if (wheelIdleTimerRef.current) {
                    clearTimeout(wheelIdleTimerRef.current);
                    wheelIdleTimerRef.current = null;
                }
                smoothDiscreteWheelBy(wheelInput.delta);
                return;
            }

            stopWheelSmoothing();
            const scaled = wheelInput.delta * 0.6;
            container.scrollLeft += scaled;
            momentumVelocityRef.current = scaled;

            if (wheelIdleTimerRef.current) clearTimeout(wheelIdleTimerRef.current);
            wheelIdleTimerRef.current = setTimeout(() => {
                startMomentum();
            }, 80);
        };

        container.addEventListener('wheel', handleWheelEvent, { passive: false });
        return () => {
            container.removeEventListener('wheel', handleWheelEvent);
            if (wheelIdleTimerRef.current) clearTimeout(wheelIdleTimerRef.current);
        };
    }, [clearProgrammaticScrollState, isInteractive, smoothDiscreteWheelBy, startMomentum, stopMomentum, stopWheelSmoothing]);

    // Repaints the mounted card window after layout or window changes.
    // 在布局阶段（而不是下一帧）就同步刷一次：尺寸是量出来才写下去的，等到 rAF 再写，首帧会闪一下原尺寸。
    // 新卡从转圈换成内容时也要重排一次，否则它会按 0 高槽位居中、明显往上飘。
    useLayoutEffect(() => {
        updateCardTransforms();
    }, [containerSize, coverSize, edgePadding, isLoading, itemsSignature, loadingIndices, windowStart, updateCardTransforms]);

    const clearWindowTimers = useCallback(() => {
        loadTimersRef.current.forEach(timer => clearTimeout(timer));
        loadTimersRef.current.clear();
        if (retentionTimerRef.current !== null) clearTimeout(retentionTimerRef.current);
    }, []);

    useEffect(() => {
        return () => {
            clearProgrammaticScrollState();
            stopKineticScroll();
            clearWindowTimers();
        };
    }, [clearProgrammaticScrollState, stopKineticScroll, clearWindowTimers]);

    const focusedItem = items[safeFocusedIndex];
    const focusedDisplayName = focusedItem ? getGrid3DSliderDisplayName(focusedItem) : '';
    const focusedSecondaryText = focusedItem ? getGrid3DSliderSecondaryText(focusedItem) : '';
    const chrome = gridChromeClassesFor(isDaylight);

    return (
        <div ref={containerRef} className="w-full flex-1 flex flex-col relative h-full select-none">
            {!isLoading && focusedItem && (
                <div
                    className={`relative shrink-0 text-left z-10 px-4 pointer-events-none ml-[80px] [@media(max-height:667px)]:hidden overflow-none  ${
                        hasFloatingPlayer ? 'pt-6 md:pt-8 pb-0 -mb-4 md:-mb-6' : 'pt-5 md:pt-6 pb-4'
                    } ${isDaylight? '[text-shadow:0_0_5px_#fff,0_0_10px_#fff,0_0_20px_#fff]':' [text-shadow:0_0_5px_#000,0_0_10px_#fff,0_0_20px_#000]'}`}
                >
                    <div className="text-5xl mx-auto font-light" style={{ color: 'var(--text-primary)' }}>
                        {focusedDisplayName}
                    </div>
                    <p className="text-m opacity-50 mt-1" style={{ color: 'var(--text-secondary)' }}>
                        {focusedItem.trackCount !== undefined ? `${focusedItem.trackCount} ${t('playlist.tracks') || 'songs'}` : ''}
                        {focusedSecondaryText ? ` • ${focusedSecondaryText}` : ''}
                    </p>
                    <div className="mt-2 pointer-events-none absolute inset-x-0 z-10">
                        <div className="mx-auto px-4">
                            <div className="flex flex-row gap-3">
                                {(!isLoading || tabs.length > 0) && (
                                    <GridViewTabs
                                        tabs={tabs}
                                        isDaylight={isDaylight}
                                        onOpenMap={isLoading ? undefined : openGridMap}
                                        mapLabel={mapButtonLabel}
                                        mapIcon={<MapIcon size={13} />}
                                        ponderId={ponderControls}
                                        label={tabsLabel}
                                    />
                                )}
                                {actions.length > 0 && (
                                    <div data-ponder={ponderControls} className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
                                        {actions.map(action => (
                                            <button
                                                data-glass
                                                data-glass-bend="5"
                                                data-glass-bg-global={!action.disabled}
                                                key={action.id}
                                                onClick={action.onClick}
                                                disabled={action.disabled}
                                                title={action.title}
                                                className={`flex h-7 disabled:text-[var(--text-primary)]/60 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                                                action.active ? chrome.strongText : chrome.softText
                                                }`}
                                                style={{
                                                    backgroundColor: !action.disabled ? (isDaylight
                                                        ? 'auto'
                                                        : 'auto') : (isDaylight
                                                        ? '#aaa6'
                                                        : '#6666'),
                                                }}
                                            >
                                                {action.icon}
                                                <span className="whitespace-nowrap">{action.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
            <div
                ref={scrollContainerRef}
                data-grid3d-slider
                tabIndex={-1}
                onScroll={handleScroll}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUpOrLeave}
                onMouseLeave={handleMouseUpOrLeave}
                className={`w-full flex-1 flex items-center overflow-x-auto overflow-y-hidden py-24 custom-scrollbar focus:outline-none ${
                    isInteractive ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                }`}
                style={{ scrollbarWidth: 'none' }}
            >
                <div className="flex" style={{ paddingInline: edgePadding }}>
                    {isLoading ? (
                        <div
                            className="shrink-0 flex items-center justify-center pointer-events-none select-none"
                            style={{ width: coverSize, height: coverSize }}
                        >
                            <LoadingRing />
                        </div>
                    ) : items.length === 0 ? (
                        <div className="opacity-40 text-sm font-sans flex items-center justify-center w-[20vw] shrink-0 text-center">
                            {emptyMessage || t('ui.noItemsFound')}
                        </div>
                    ) : (
                        <>
                        {renderIndices.flatMap((index, renderPosition) => {
                            const item = items[index] as Grid3DSliderItem | undefined;
                            if (!item) return [];
                            const isFocused = index === safeFocusedIndex;
                            const folderPath = getLocalFolderPath(item);
                            const displayName = getGrid3DSliderDisplayName(item);
                            const secondaryText = getGrid3DSliderSecondaryText(item);
                            const summaryText = getGrid3DSliderSummaryText(item);
                            const isRetained = index < windowStart || index >= windowEnd;
                            const isLoadingCard = loadingIndices.has(index);
                            // 窗口和保留区之间如果有空洞，用 spacer 顶住：滚动条长度和每张卡的位置始终按完整列表算。
                            const previousEnd = renderPosition === 0 ? 0 : renderIndices[renderPosition - 1] + 1;
                            const spacerCount = index - previousEnd;
                            const spacer = spacerCount > 0 ? (
                                <div key={`spacer-${index}`} aria-hidden="true" className="shrink-0" style={{ width: spacerCount * cardPitch }} />
                            ) : null;

                            const card = (
                                <div
                                    key={item.id}
                                    data-grid3d-index={index}
                                    data-grid3d-retained={isRetained ? 'true' : undefined}
                                    aria-hidden={isRetained || undefined}
                                    className={`relative self-start shrink-0 cursor-pointer pointer-events-auto select-none${isRetained ? ' pointer-events-none' : ''}`}
                                    style={{
                                        width: coverSize,
                                        marginRight: index < items.length - 1 ? cardGap : 0,
                                        contentVisibility: isRetained ? 'hidden' : undefined,
                                    }}
                                    onClick={() => {
                                        if (!isInteractive || dragDistanceRef.current >= 8) return;
                                        if (isFocused) {
                                            onSelect(item, index);
                                        } else {
                                            scrollToIndex(index);
                                        }
                                    }}
                                    onContextMenu={(event) => {
                                        if (!onFolderContextMenu) return;
                                        if (item.type !== 'folder' || item.isVirtual || !folderPath) return;
                                        onFolderContextMenu(event, folderPath);
                                    }}
                                >
                                    {isLoadingCard ? (
                                        <div className="flex items-center justify-center" style={{ width: coverSize, height: coverSize }}>
                                            <LoadingRing />
                                        </div>
                                    ) : fullBleedCover ? (() => {
                                        // 全画幅封面：封面铺满整张卡片，文字叠在从系统背景色渐变上去的遮罩上。
                                        // 挂 data-glass 保留玻璃描边与阴影，data-glass-no-filter 去掉 backdrop-filter，
                                        // 免得把身后的封面自己糊掉；玻璃质感由白色渐变描边与内阴影提供。
                                        const cardSurfaceClassName = "rounded-[40px] border theme-polaroid-card";
                                        const surfaceStyle: React.CSSProperties = {
                                            width: coverSize,
                                            color: 'var(--text-primary)',
                                            transitionProperty: 'border-color, outline-color, opacity',
                                        };
                                        const contentStyle: React.CSSProperties = {
                                            width: coverSize,
                                            padding: 16,
                                        };
                                        const scrimStyle: React.CSSProperties = { backgroundImage: homeFullBleedScrim(isDaylight) };
                                        const renderFullBleedBody = () => (
                                            <>
                                                <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
                                                    {item.coverUrl ? (
                                                        <img src={getSizedCoverUrl(item.coverUrl, coverSize)} alt={typeof displayName === 'string' ? displayName : ''} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none select-none" />
                                                    ) : (
                                                        <Disc size={64} className="opacity-20" />
                                                    )}
                                                </div>
                                                <div className="absolute inset-0 pointer-events-none" style={scrimStyle} />
                                                {/* 占位与拍立得卡片的方形封面同高，让 updateCardTransforms 量出的自然高度一致，
                                                    沉浸与非沉浸切换时卡片大小不会跳变；文字仍落在最下面。 */}
                                                <div aria-hidden="true" className="w-full aspect-square mb-4" />
                                                <div className="relative z-10 w-full text-left pt-2 min-w-0">
                                                    <h3 className="text-m truncate max-w-full tracking-tight text-center">
                                                        {displayName}
                                                    </h3>
                                                    {secondaryText && (
                                                        <p
                                                            className={`text-xs opacity-50 max-w-full mt-1 text-center font-medium ${folderPath ? 'line-clamp-2 break-words' : 'truncate'}`}
                                                            title={folderPath || undefined}
                                                        >
                                                            {secondaryText}
                                                        </p>
                                                    )}
                                                    {summaryText && (
                                                        <p className="text-[10px] text-center leading-snug opacity-45 mt-2 line-clamp-2">
                                                            {summaryText}
                                                        </p>
                                                    )}
                                                </div>
                                            </>
                                        );
                                        return (
                                            <div
                                                {...{ [MORPH_FRAME_ATTR]: '' }}
                                                data-glass
                                                data-glass-no-filter
                                                data-grid3d-scaled-box
                                                data-grid3d-scaled-radius="40"
                                                data-grid3d-scaled-shadow="8 16 0 rgba(40,40,40,0.2)"
                                                className={`${cardSurfaceClassName} absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center shadow-lg hover:shadow-2xl overflow-hidden`}
                                                style={{ ...surfaceStyle, boxShadow: "0px 8px 16px rgba(40,40,40,0.2)" }}
                                            >
                                                <div
                                                    data-grid3d-scaled-content
                                                    className="relative shrink-0"
                                                    style={contentStyle}
                                                >
                                                    {renderFullBleedBody()}
                                                </div>
                                                <div
                                                    aria-hidden="true"
                                                    data-grid3d-scaled-band
                                                    className="pointer-events-none select-none absolute inset-x-0 top-full overflow-hidden"
                                                    style={{
                                                        height: GRID3D_REFLECTION_BAND_PX,
                                                        WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55) 60%, transparent 100%)',
                                                        maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55) 60%, transparent 100%)',
                                                    }}
                                                >
                                                    <div
                                                        data-grid3d-scaled-box
                                                        data-grid3d-scaled-radius="40"
                                                        className={`${cardSurfaceClassName} absolute left-0 top-0 flex items-center justify-center overflow-hidden`}
                                                        style={{
                                                            ...surfaceStyle,
                                                            boxShadow: 'none',
                                                            opacity: isDaylight ? 0.35 : 0.5,
                                                            transform: 'rotateX(180deg)',
                                                            transformOrigin: 'center',
                                                        }}
                                                    >
                                                        <div
                                                            data-grid3d-scaled-content
                                                            className="relative shrink-0"
                                                            style={contentStyle}
                                                        >
                                                            {renderFullBleedBody()}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })() : grid3dCardStyle === 'image' ? (
                                        // 尺寸由 updateCardTransforms 逐帧改：这层是「外框」，边框、ring、圆角都画在这里，
                                        // 只用 width/height 变大变小（不用 scale），1px 的线不会跟着变粗；
                                        // 里面的图片按自然尺寸铺满，靠 zoom 跟着外框缩放。
                                        <div
                                            data-grid3d-scaled-box
                                            data-grid3d-scaled-radius="16"
                                            data-grid3d-scaled-shadow="25 50 -12 rgba(0,0,0,0.25)"
                                            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 aspect-square rounded-2xl overflow-hidden shadow-2xl border border-white/10 ${
                                                isFocused ? 'ring-2 ring-white/30' : ''
                                            }`}
                                            style={{ width: coverSize, height: coverSize }}
                                        >
                                            <div
                                                data-grid3d-scaled-content
                                                className="relative w-full h-full"
                                                style={{ width: coverSize, height: coverSize }}
                                            >
                                                {item.coverUrl ? (
                                                    <img src={getSizedCoverUrl(item.coverUrl, coverSize)} alt={typeof displayName === 'string' ? displayName : ''} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none select-none" />
                                                ) : (
                                                    <div className="w-full h-full  flex items-center justify-center">
                                                        <Disc size={64} className="opacity-20" />
                                                    </div>
                                                )}
                                                <div className="absolute inset-0 bg-gradient-to-tr from-white/10 to-transparent opacity-0 hover:opacity-100 transition-opacity" />
                                            </div>
                                        </div>
                                    ) : (() => {
                                        // 卡片表面（背景、1px 边框与 outline、圆角、阴影）挂在只改尺寸的外框上：
                                        // 拖动时外框只用 width/height 变大变小，1px 的 outline 不会像 scale 那样变粗；
                                        // 内容层按自然尺寸排版、用 zoom 跟着缩放，字与图的比例和以前一致。
                                        const cardSurfaceClassName = "rounded-[40px] border theme-polaroid-card";
                                        const surfaceStyle: React.CSSProperties = {
                                            width: coverSize,
                                            backgroundColor: isDaylight
                                                ? "rgba(255,255,255,0.4)"
                                                : "rgba(0,0,0,0.4)",
                                            color: 'var(--text-primary)',
                                            // theme-polaroid-card 自带 transition: all，会把逐帧改的尺寸也一起缓动，
                                            // 卡片就会追不上滚动。只留颜色这些该有过渡的属性（阴影每帧都在写，不能进过渡）。
                                            transitionProperty: 'border-color, outline-color, opacity',
                                        };
                                        const cardContentStyle: React.CSSProperties = {
                                            width: coverSize,
                                            padding: 16,
                                        };
                                        const renderCardBody = () => (
                                            <>
                                                <div
                                                    className="w-full aspect-square rounded-[28.8px] overflow-hidden relative shadow-inner mb-4 flex items-center justify-center"
                                                >
                                                    {item.coverUrl ? (
                                                        <img src={getSizedCoverUrl(item.coverUrl, coverSize)} alt={typeof displayName === 'string' ? displayName : ''} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none select-none" />
                                                    ) : (
                                                        <Disc size={64} className="opacity-20" />
                                                    )}
                                                </div>
                                                <div className="w-full text-left pt-2 min-w-0">
                                                    <h3 className="text-m truncate max-w-full tracking-tight text-center">
                                                        {displayName}
                                                    </h3>
                                                    {secondaryText && (
                                                        <p
                                                            className={`text-xs opacity-50 max-w-full mt-1 text-center font-medium ${folderPath ? 'line-clamp-2 break-words' : 'truncate'}`}
                                                            title={folderPath || undefined}
                                                        >
                                                            {secondaryText}
                                                        </p>
                                                    )}
                                                    {summaryText && (
                                                        <p className="text-[10px] text-center leading-snug opacity-45 mt-2 line-clamp-2">
                                                            {summaryText}
                                                        </p>
                                                    )}
                                                </div>
                                            </>
                                        );
                                        // 加倒影：整张卡片镜像后贴在卡片底边下面，并向下渐隐（不改布局，随卡片一起缩放/位移）。
                                        // 倒影只留贴着卡片的一小段（GRID3D_REFLECTION_BAND_PX），并且在这一段里就淡完：
                                        // 整张镜像铺出去的话，滚动容器的 overflow-y-hidden 会在中途把它切掉，
                                        // 倒影断成一条硬边，看着割裂；带子外的内容本来就该是全透明的，被裁掉也看不出来。
                                        // 倒影那条带子挂在外框底部（top-full），外框多大它就在多大卡片的下面。
                                        return (
                                            <div
                                                {...{ [MORPH_FRAME_ATTR]: '' }}
                                                data-glass data-glass-light
                                                data-grid3d-scaled-box
                                                data-grid3d-scaled-radius="40"
                                                data-grid3d-scaled-shadow="8 16 0 rgba(40,40,40,0.2)"
                                                className={`${cardSurfaceClassName} absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center shadow-lg hover:shadow-2xl`}
                                                style={{ ...surfaceStyle, boxShadow: "0px 8px 16px rgba(40,40,40,0.2)" }}
                                            >
                                                <div
                                                    data-grid3d-scaled-content
                                                    className="shrink-0 flex flex-col items-center"
                                                    style={cardContentStyle}
                                                >
                                                    {renderCardBody()}
                                                </div>
                                                <div
                                                    aria-hidden="true"
                                                    data-grid3d-scaled-band
                                                    className="pointer-events-none select-none absolute inset-x-0 top-full overflow-hidden"
                                                    style={{
                                                        height: GRID3D_REFLECTION_BAND_PX,
                                                        WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55) 60%, transparent 100%)',
                                                        maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.55) 60%, transparent 100%)',
                                                    }}
                                                >
                                                    <div
                                                        data-grid3d-scaled-box
                                                        data-grid3d-scaled-radius="40"
                                                        className={`${cardSurfaceClassName} absolute left-0 top-0 flex items-center justify-center`}
                                                        style={{
                                                            ...surfaceStyle,
                                                            boxShadow: 'none',
                                                            opacity: isDaylight ? 0.35 : 0.5,
                                                            // 镜像用翻转，不用缩放：缩小放大全部交给 zoom / width / height。
                                                            transform: 'rotateX(180deg)',
                                                            transformOrigin: 'center',
                                                        }}
                                                    >
                                                        <div
                                                            data-grid3d-scaled-content
                                                            className="shrink-0 flex flex-col items-center"
                                                            style={cardContentStyle}
                                                        >
                                                            {renderCardBody()}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                            );
                            return spacer ? [spacer, card] : [card];
                        })}
                        {renderIndices.length > 0 && renderIndices[renderIndices.length - 1] < items.length - 1 && (
                            <div
                                aria-hidden="true"
                                className="shrink-0"
                                style={{
                                    width: (items.length - renderIndices[renderIndices.length - 1] - 1) * coverSize
                                        + Math.max(0, items.length - renderIndices[renderIndices.length - 1] - 2) * cardGap,
                                }}
                            />
                        )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
