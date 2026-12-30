import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { ChevronLeft, Disc3, Loader2, MoreHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SongResult, Theme } from '../../../types';
import type { OmniCollection, OmniProviderId } from '../../../types/onlineMusic';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import ExploreSurface from '../../../components/app/home/explore/ExploreSurface';
import HomeLoginPanel from '../../../components/login/HomeLoginPanel';
import { GridListSearchButton } from '../../../components/shared/GridListSearchButton';
import { CollectionListItem, SidePanelList } from '../../../components/shared/SidePanelList';
import { getLatticeGeometry, layoutLattice, locateStepCandidates, type Bounds, type QueueInstance, type WallMetrics } from '../../../components/wall/layout';
import { useWallCameraPan, type LatticeCamera } from '../../../components/wall/useWallCameraPan';
import { useWallPointerPan } from '../../../components/wall/useWallPointerPan';
import { findNearestInstance, pickAdjacentInstance, type WallDirection } from '../../../components/wall/wallNavigation';
import { formatWorldTransform } from '../../../components/wall/wallView';
import { useWindowButtonsAtTopLeft } from '../../../hooks/useWindowButtonsAtTopLeft';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';
import { useGlass } from '@/shinoinject/useGlass';
import { clearBlossomPushedOver, getBlossomWallMemory, saveBlossomWallMemory, wasBlossomPushedOver } from './blossomSessionMemory';

// src/library/suites/blossom/BlossomDetailView.tsx
// Blossom 样式的二级分类详情层：
// - 顶部栏参照 GridMap.tsx（顶部渐变遮罩纯淡入 + 返回圆钮与标题以页面中心为锚点放大淡入/缩小淡出）；
// - 探索页直接渲染 ExploreSurface，其余分类复用 Lattice 队列拼贴引擎（无滚动条、X/Y 双向拖动与惯性平移、视口裁切），
//   首次进入时卡片由视觉中心向外围边缘径向错位放大淡入。

export type BlossomDetailWallState = 'wall' | 'explore' | 'loading' | 'guest' | 'empty';

export type BlossomDetailAction = {
    id: string;
    label: string;
    icon?: React.ReactNode;
    disabled?: boolean;
    title?: string;
    /** 固定在右上角直接展示，不收进“更多”弹出菜单。 */
    pinned?: boolean;
    onClick: () => void;
};

interface BlossomDetailViewProps {
    title: string;
    subtitle?: string;
    state: BlossomDetailWallState;
    emptyMessage?: string;
    items: readonly LibraryHomeCard[];
    /** 一级详情页右上角操作（以 grid 为准，不含“全部”）：<= 2 个直接展示，> 2 个收进弹出列表。 */
    actions?: readonly BlossomDetailAction[];
    onSelectItem: (item: LibraryHomeCard, index: number) => void;
    onBack: () => void;
    theme: Theme;
    isDaylight: boolean;
    isInteractive: boolean;
    account?: LibraryAccountController;
    /** 上层已打开二级歌单详情页时为 true：本层拼贴从中心向外围放大淡出，关闭后从中心向外围复原淡入。 */
    receded?: boolean;
    /** 二级歌单详情页触发返回时主动播放退场收缩动画。 */
    exiting?: boolean;
    /** 退场收缩顺序：返回首页用 edge-to-center，二级返回一级用 center-to-edge。 */
    exitOrder?: 'edge-to-center' | 'center-to-edge';
    /** 进场延迟偏移（秒），用于二级页面接力一级页面放大淡出。 */
    enterDelayOffset?: number;
    /** 墙面会话记忆键：跨播放页往返保留相机位置与当前选中磁贴。 */
    sessionKey?: string;
    /** 自定义渲染磁贴副标题（如可点击的歌手名）。 */
    renderTileSub?: (item: LibraryHomeCard, index: number) => React.ReactNode;
    /** 自定义渲染磁贴次级描述（如可点击的专辑名）。 */
    renderTileDesc?: (item: LibraryHomeCard, index: number) => React.ReactNode;
    explore?: {
        providerId: OmniProviderId;
        accountId: string;
        scope: string;
        onPlaySong: (song: SongResult, queue: SongResult[]) => void;
        onOpenCollection: (collection: OmniCollection) => void;
    };
}

const CELL_SIZE = 128;
const GAP = 8;
const OVERSCAN = 420;
const MAX_RESERVED_VIEWPORTS = 3;
const METRICS: WallMetrics = { cellSize: CELL_SIZE, gap: GAP };
const CAMERA_HOME = { x: 34, y: 80 };
const ENTRANCE_WINDOW_MS = 760;
const SIDE_PANEL_FOLD_MS = 220;

const ARROW_DIRECTIONS: Record<string, WallDirection | undefined> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
};

const getWallScale = (width: number) => (width < 640 ? 0.56 : width < 1100 ? 0.68 : 0.8);

const getWorldBounds = (camera: LatticeCamera, viewport: { width: number; height: number }): Bounds => ({
    left: -camera.x / camera.scale,
    top: -camera.y / camera.scale,
    right: (viewport.width - camera.x) / camera.scale,
    bottom: (viewport.height - camera.y) / camera.scale,
});

const FOCUS_RING_SPRING = {
    type: 'spring' as const,
    stiffness: 360,
    damping: 32,
    mass: 0.8,
};

const HEADER_SCALE_TRANSITION = {
    scale: { type: 'spring' as const, stiffness: 300, damping: 28, mass: 0.85 },
    opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
};

const CONTENT_SCALE_TRANSITION = {
    scale: { type: 'spring' as const, stiffness: 280, damping: 30, mass: 0.9 },
    opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
};

const TILE_ENTER_SPRING = {
    type: 'spring' as const,
    stiffness: 300,
    damping: 28,
    mass: 0.85,
};

const TILE_EXIT_TRANSITION = {
    duration: 0.2,
    ease: [0.22, 1, 0.36, 1] as const,
};

const TILE_RESTORE_EASE = [0.22, 1, 0.36, 1] as const;

type TileMotionCustom = {
    enterDelay: number;
    exitDelay: number;
    recedeDelay: number;
    restoreFromReceded: boolean;
};

const TILE_VARIANTS = {
    hidden: { scale: 0.82, opacity: 0 },
    recededInitial: { scale: 1.18, opacity: 0 },
    visible: ({ enterDelay, restoreFromReceded }: TileMotionCustom) => ({
        scale: 1,
        opacity: 1,
        transition: restoreFromReceded
            ? {
                scale: { duration: 0.34, delay: enterDelay, ease: TILE_RESTORE_EASE },
                opacity: { duration: 0.26, delay: enterDelay, ease: TILE_RESTORE_EASE },
            }
            : {
                scale: { ...TILE_ENTER_SPRING, delay: enterDelay },
                opacity: { duration: 0.24, delay: enterDelay, ease: TILE_RESTORE_EASE },
            },
    }),
    receded: ({ recedeDelay }: TileMotionCustom) => ({
        scale: 1.18,
        opacity: 0,
        transition: {
            scale: { duration: 0.28, delay: recedeDelay, ease: [0.22, 1, 0.36, 1] as const },
            opacity: { duration: 0.22, delay: recedeDelay, ease: [0.22, 1, 0.36, 1] as const },
        },
    }),
    exit: ({ exitDelay }: TileMotionCustom) => ({
        scale: 0.84,
        opacity: 0,
        transition: {
            ...TILE_EXIT_TRANSITION,
            delay: exitDelay,
        },
    }),
};

const WallTileCover: React.FC<{ coverUrl?: string; alt: string }> = ({ coverUrl, alt }) => {
    const [failed, setFailed] = useState(false);
    if (!coverUrl || failed) {
        return (
            <span className="blossom-wall-tile-fallback" aria-hidden="true">
                <Disc3 size={42} strokeWidth={1.25} />
            </span>
        );
    }
    return (
        <img
            src={getSizedCoverUrl(coverUrl, 480)}
            alt={alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            className="blossom-wall-tile-img"
        />
    );
};

const BlossomLatticeWall: React.FC<{
    items: readonly LibraryHomeCard[];
    calm: boolean;
    isInteractive: boolean;
    receded: boolean;
    exiting: boolean;
    exitOrder: 'edge-to-center' | 'center-to-edge';
    enterDelayOffset: number;
    returnedFromPushOver: boolean;
    sessionKey?: string;
    renderTileSub?: (item: LibraryHomeCard, index: number) => React.ReactNode;
    renderTileDesc?: (item: LibraryHomeCard, index: number) => React.ReactNode;
    onSelectItem: (item: LibraryHomeCard, index: number) => void;
}> = ({ items, calm, isInteractive, receded, exiting, exitOrder, enterDelayOffset, returnedFromPushOver, sessionKey, renderTileSub, renderTileDesc, onSelectItem }) => {
    const savedMemory = sessionKey ? getBlossomWallMemory(sessionKey) : undefined;
    const containerRef = useRef<HTMLDivElement>(null);
    const worldRef = useRef<HTMLDivElement>(null);
    const cameraRef = useRef<LatticeCamera>({
        x: savedMemory?.x ?? CAMERA_HOME.x,
        y: savedMemory?.y ?? CAMERA_HOME.y,
        scale: 0.8,
    });
    const viewportRef = useRef({ width: 1280, height: 720 });
    const frameRef = useRef<number | null>(null);
    const [bounds, setBounds] = useState<Bounds>(() => getWorldBounds(cameraRef.current, viewportRef.current));
    const [measured, setMeasured] = useState(false);
    const measuredRef = useRef(false);
    // 被更深一层压住后返回：恢复相机与选中，但仍播放由放大态缩小复原的错位入场动画。
    const [entranceDone, setEntranceDone] = useState(() => (
        calm || (Boolean(savedMemory) && !returnedFromPushOver)
    ));
    const [focusedInstance, setFocusedInstance] = useState<QueueInstance | null>(() => savedMemory?.focusedInstance ?? null);
    const focusedRef = useRef<QueueInstance | null>(savedMemory?.focusedInstance ?? null);
    const isPresent = useIsPresent();
    const isPresentRef = useRef(isPresent);
    isPresentRef.current = isPresent;

    const applyCamera = useCallback((next: LatticeCamera, updateBounds = false) => {
        if (!isPresentRef.current) return;
        cameraRef.current = next;
        if (sessionKey) {
            saveBlossomWallMemory(sessionKey, { x: next.x, y: next.y });
        }
        if (worldRef.current) {
            worldRef.current.style.transform = formatWorldTransform(next.x, next.y, next.scale);
        }
        if (!updateBounds || frameRef.current !== null) return;
        frameRef.current = requestAnimationFrame(() => {
            const nextBounds = getWorldBounds(cameraRef.current, viewportRef.current);
            setBounds(prev => (
                prev.left === nextBounds.left
                && prev.top === nextBounds.top
                && prev.right === nextBounds.right
                && prev.bottom === nextBounds.bottom
                    ? prev
                    : nextBounds
            ));
            frameRef.current = null;
        });
    }, [sessionKey]);

    const reserveBounds = useCallback((camera: LatticeCamera) => {
        const destination = getWorldBounds(camera, viewportRef.current);
        setBounds(current => {
            const covered = destination.left >= current.left && destination.right <= current.right
                && destination.top >= current.top && destination.bottom <= current.bottom;
            if (covered) return current;
            const merged = {
                left: Math.min(current.left, destination.left),
                right: Math.max(current.right, destination.right),
                top: Math.min(current.top, destination.top),
                bottom: Math.max(current.bottom, destination.bottom),
            };
            const mergedArea = (merged.right - merged.left) * (merged.bottom - merged.top);
            const destinationArea = (destination.right - destination.left) * (destination.bottom - destination.top);
            return mergedArea > destinationArea * MAX_RESERVED_VIEWPORTS ? destination : merged;
        });
    }, []);

    const { panTo, stopPan, animationRef } = useWallCameraPan({
        cameraRef,
        viewportRef,
        reducedMotion: calm,
        applyCamera,
        reserveBounds,
    });

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const observer = new ResizeObserver(([entry]) => {
            viewportRef.current = { width: entry.contentRect.width, height: entry.contentRect.height };
            const scale = getWallScale(entry.contentRect.width);
            if (!measuredRef.current) {
                measuredRef.current = true;
                const nextCamera = { ...cameraRef.current, scale };
                applyCamera(nextCamera, false);
                const nextBounds = getWorldBounds(nextCamera, viewportRef.current);
                setBounds(prev => (
                    prev.left === nextBounds.left
                    && prev.top === nextBounds.top
                    && prev.right === nextBounds.right
                    && prev.bottom === nextBounds.bottom
                        ? prev
                        : nextBounds
                ));
                setMeasured(true);
                return;
            }
            applyCamera({ ...cameraRef.current, scale }, true);
        });
        observer.observe(container);
        return () => {
            observer.disconnect();
            stopPan();
            if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
        };
    }, [applyCamera, stopPan]);

    useEffect(() => {
        if (!measured || entranceDone) return;
        if (calm) {
            setEntranceDone(true);
            return;
        }
        const timer = window.setTimeout(() => setEntranceDone(true), ENTRANCE_WINDOW_MS);
        return () => window.clearTimeout(timer);
    }, [calm, entranceDone, measured]);

    const { didDragRef, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture } = useWallPointerPan({
        applyCamera,
        animationRef,
        stopPan,
        containerRef,
        reducedMotion: calm,
        overscan: OVERSCAN,
        bounds,
        cameraRef,
        getWorldBounds,
        viewportRef,
    });

    const geometry = useMemo(() => getLatticeGeometry(items.length, METRICS), [items.length]);
    const posters = useMemo(
        () => (measured ? layoutLattice(geometry, items.length, bounds, OVERSCAN, METRICS) : []),
        [bounds, geometry, items.length, measured],
    );
    const postersRef = useRef(posters);
    postersRef.current = posters;

    useEffect(() => {
        if (!isInteractive || !isPresent || items.length === 0) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (!isPresentRef.current || event.altKey || event.ctrlKey || event.metaKey || hasBlockingWindow()) return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
            ) {
                return;
            }
            const direction = ARROW_DIRECTIONS[event.key];
            if (direction) {
                event.preventDefault();
                event.stopPropagation();
                const current = focusedRef.current;
                const viewBounds = getWorldBounds(cameraRef.current, viewportRef.current);
                const center = {
                    x: (viewBounds.left + viewBounds.right) / 2,
                    y: (viewBounds.top + viewBounds.bottom) / 2,
                };
                const seed = current ?? findNearestInstance(postersRef.current, center);
                if (!seed) return;
                const next = current
                    ? pickAdjacentInstance(
                        seed,
                        direction,
                        locateStepCandidates(geometry, items.length, seed, METRICS),
                        METRICS,
                    )
                    : seed;
                if (!next) return;
                focusedRef.current = next;
                setFocusedInstance(next);
                if (sessionKey) saveBlossomWallMemory(sessionKey, { focusedInstance: next });
                panTo(next);
                return;
            }
            if ((event.key === 'Enter' || event.key === ' ') && focusedRef.current) {
                if (target instanceof HTMLElement && target.closest('[data-blossom-detail] button, [data-blossom-detail] a')) return;
                const selected = items.at(focusedRef.current.queueIndex);
                if (!selected) return;
                event.preventDefault();
                event.stopPropagation();
                onSelectItem(selected, focusedRef.current.queueIndex);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [geometry, isInteractive, isPresent, items, onSelectItem, panTo, sessionKey]);

    const viewCenterX = (bounds.left + bounds.right) / 2;
    const viewCenterY = (bounds.top + bounds.bottom) / 2;

    return (
        <div
            ref={containerRef}
            className="blossom-wall"
            data-blossom-wall
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClickCapture={onClickCapture}
        >
            <div
                ref={worldRef}
                className="blossom-wall-world"
                style={{ transform: formatWorldTransform(cameraRef.current.x, cameraRef.current.y, cameraRef.current.scale) }}
            >
                {posters.map(poster => {
                    const item = items.at(poster.queueIndex);
                    if (!item) return null;
                    const tileCenterX = poster.x + poster.width / 2;
                    const tileCenterY = poster.y + poster.height / 2;
                    const radialDist = Math.hypot(
                        (tileCenterX - viewCenterX) / (CELL_SIZE + GAP),
                        (tileCenterY - viewCenterY) / (CELL_SIZE + GAP),
                    );
                    const baseDelay = calm ? 0 : Math.min(radialDist * 0.036, 0.34);
                    const effectiveEnterOffset = returnedFromPushOver ? 0 : enterDelayOffset;
                    const motionCustom: TileMotionCustom = {
                        enterDelay: calm ? 0 : baseDelay + effectiveEnterOffset,
                        recedeDelay: calm ? 0 : Math.min(radialDist * 0.03, 0.24),
                        exitDelay: calm
                            ? 0
                            : exitOrder === 'center-to-edge'
                                ? Math.min(radialDist * 0.03, 0.24)
                                : Math.max(0, 0.24 - baseDelay * 0.7),
                        restoreFromReceded: returnedFromPushOver,
                    };
                    const tileAnimateState = exiting ? 'exit' : receded ? 'receded' : 'visible';
                    const descText = item.description?.trim() || '';
                    const summaryText = item.summary?.trim() || '';
                    const primaryDesc = item.type === 'playlist' ? (summaryText || descText) : (descText || summaryText);
                    const secondaryDesc = summaryText && summaryText !== primaryDesc
                        ? summaryText
                        : (descText && descText !== primaryDesc ? descText : '');
                    const customSub = renderTileSub ? renderTileSub(item, poster.queueIndex) : undefined;
                    const customDesc = renderTileDesc ? renderTileDesc(item, poster.queueIndex) : undefined;
                    const tileSub = customSub !== undefined ? customSub : primaryDesc;
                    const tileDesc = customDesc !== undefined ? customDesc : secondaryDesc;
                    const isFocused = focusedInstance?.instanceId === poster.instanceId;
                    return (
                        <motion.div
                            key={poster.instanceId}
                            role="button"
                            tabIndex={0}
                            className="blossom-wall-tile"
                            data-blossom-wall-tile={item.id}
                            data-focused={isFocused || undefined}
                            title={item.name}
                            style={{
                                left: poster.x,
                                top: poster.y,
                                width: poster.width,
                                height: poster.height,
                            }}
                            custom={motionCustom}
                            variants={TILE_VARIANTS}
                            initial={calm || entranceDone ? false : returnedFromPushOver ? 'recededInitial' : 'hidden'}
                            animate={tileAnimateState}
                            exit={calm ? { opacity: 0 } : receded ? 'receded' : 'exit'}
                            onClick={() => {
                                if (didDragRef.current) return;
                                focusedRef.current = poster;
                                setFocusedInstance(poster);
                                if (sessionKey) saveBlossomWallMemory(sessionKey, { focusedInstance: poster });
                                onSelectItem(item, poster.queueIndex);
                            }}
                            onKeyDown={event => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    focusedRef.current = poster;
                                    setFocusedInstance(poster);
                                    if (sessionKey) saveBlossomWallMemory(sessionKey, { focusedInstance: poster });
                                    onSelectItem(item, poster.queueIndex);
                                }
                            }}
                        >
                            <WallTileCover coverUrl={item.coverUrl} alt={item.name} />
                            <span className="blossom-wall-tile-scrim" aria-hidden="true" />
                            <span className="blossom-wall-tile-meta">
                                <span className="blossom-wall-tile-title">{item.name}</span>
                                {tileSub && (
                                    <span className="blossom-wall-tile-sub">{tileSub}</span>
                                )}
                                {tileDesc && (
                                    <span className="blossom-wall-tile-desc">{tileDesc}</span>
                                )}
                            </span>
                        </motion.div>
                    );
                })}
                {focusedInstance && isPresent && !exiting && !receded && (
                    <motion.div
                        aria-hidden="true"
                        className="blossom-wall-focus-ring"
                        data-blossom-wall-focus-ring
                        initial={calm ? false : {
                            x: focusedInstance.x,
                            y: focusedInstance.y,
                            width: focusedInstance.width,
                            height: focusedInstance.height,
                            opacity: 0,
                        }}
                        animate={{
                            x: focusedInstance.x,
                            y: focusedInstance.y,
                            width: focusedInstance.width,
                            height: focusedInstance.height,
                            opacity: 1,
                        }}
                        exit={{ opacity: 0, transition: { duration: 0.12 } }}
                        transition={calm ? { duration: 0 } : {
                            x: FOCUS_RING_SPRING,
                            y: FOCUS_RING_SPRING,
                            width: FOCUS_RING_SPRING,
                            height: FOCUS_RING_SPRING,
                            opacity: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                        }}
                    />
                )}
            </div>
        </div>
    );
};

export const BlossomDetailView: React.FC<BlossomDetailViewProps> = ({
    title,
    subtitle,
    state,
    emptyMessage,
    items,
    actions,
    onSelectItem,
    onBack,
    theme,
    isDaylight,
    isInteractive,
    account,
    receded = false,
    exiting = false,
    exitOrder = 'edge-to-center',
    enterDelayOffset = 0,
    sessionKey,
    renderTileSub,
    renderTileDesc,
    explore,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const isPresent = useIsPresent();
    const lowerBackButton = useWindowButtonsAtTopLeft();
    const [returnedFromPushOver] = useState(() => Boolean(sessionKey && wasBlossomPushedOver(sessionKey)));
    const [showSidePanel, setShowSidePanel] = useState(false);

    useEffect(() => {
        if (sessionKey) clearBlossomPushedOver(sessionKey);
    }, [sessionKey]);
    const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
    const detailRef = useRef<HTMLElement>(null);
    const actionsMenuRef = useRef<HTMLDivElement>(null);
    const pendingBackTimerRef = useRef<number | null>(null);

    // 详情页获得交互权时把浏览器原生焦点收回本层，避免停留在底层被隐藏的主页按钮上导致 Enter 误触。
    useEffect(() => {
        const detailEl = detailRef.current;
        if (!detailEl) return;
        if (isInteractive && isPresent && !receded && !exiting && !showSidePanel && !actionsMenuOpen && !hasBlockingWindow()) {
            const active = document.activeElement;
            if (active instanceof HTMLElement && !detailEl.contains(active) && !active.closest('input, textarea, select')) {
                detailEl.focus({ preventScroll: true });
            }
            return;
        }
        if (!isPresent || exiting) {
            const active = document.activeElement;
            if (active instanceof HTMLElement && detailEl.contains(active)) {
                active.blur();
            }
        }
    }, [actionsMenuOpen, exiting, isInteractive, isPresent, receded, showSidePanel]);

    useEffect(() => {
        if (!actionsMenuOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && actionsMenuRef.current?.contains(event.target)) return;
            setActionsMenuOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [actionsMenuOpen]);

    useEffect(() => () => {
        if (pendingBackTimerRef.current !== null) {
            window.clearTimeout(pendingBackTimerRef.current);
            pendingBackTimerRef.current = null;
        }
    }, []);

    const handleBack = useCallback(() => {
        if (pendingBackTimerRef.current !== null) return;
        if (showSidePanel) {
            setShowSidePanel(false);
            if (calm) {
                onBack();
                return;
            }
            pendingBackTimerRef.current = window.setTimeout(() => {
                pendingBackTimerRef.current = null;
                onBack();
            }, SIDE_PANEL_FOLD_MS);
            return;
        }
        onBack();
    }, [calm, onBack, showSidePanel]);

    useGlass();

    useEffect(() => {
        if (!isInteractive || !isPresent || receded || exiting) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.repeat || hasBlockingWindow()) return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
            ) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (actionsMenuOpen) {
                setActionsMenuOpen(false);
                return;
            }
            if (showSidePanel) {
                setShowSidePanel(false);
                return;
            }
            onBack();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [actionsMenuOpen, exiting, isInteractive, isPresent, onBack, receded, showSidePanel]);

    const scrimColor = isDaylight ? 'rgba(244, 244, 246, 0.82)' : 'rgba(12, 12, 16, 0.78)';
    const pinnedActions = useMemo(() => (actions ?? []).filter(action => action.pinned), [actions]);
    const overflowActions = useMemo(() => (actions ?? []).filter(action => !action.pinned), [actions]);

    return (
        <motion.section
            ref={detailRef}
            tabIndex={-1}
            className="blossom-detail focus:outline-none"
            data-blossom-detail
            aria-label={title}
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={calm || exiting || receded ? { duration: 0 } : { duration: 0.36, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
            {/* 顶部渐隐遮罩（对齐 GridMap.tsx）：仅做纯淡入淡出，不参与缩放。 */}
            <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[130px]"
                initial={calm ? false : { opacity: 0 }}
                animate={{ opacity: receded || exiting ? 0 : 1 }}
                exit={{ opacity: 0 }}
                transition={calm ? { duration: 0 } : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                style={{
                    background: `linear-gradient(to bottom, ${scrimColor}, transparent)`,
                }}
            />

            {/* 顶部栏（对齐 GridMap.tsx）：挂在全屏 inset-0 容器内以页面正中为缩放锚点，进场放大淡入、返回缩小淡出。 */}
            <motion.div
                className="pointer-events-none absolute inset-0 z-30"
                style={{ transformOrigin: 'center center' }}
                initial={calm ? false : returnedFromPushOver ? { scale: 1.08, opacity: 0 } : { scale: 0.88, opacity: 0 }}
                animate={exiting
                    ? { scale: 0.88, opacity: 0 }
                    : receded
                        ? { scale: 1.08, opacity: 0 }
                        : { scale: 1, opacity: 1 }}
                exit={calm ? { opacity: 0 } : receded ? { scale: 1.08, opacity: 0 } : { scale: 0.88, opacity: 0 }}
                transition={calm
                    ? { duration: 0 }
                    : returnedFromPushOver
                        ? { scale: { duration: 0.3, ease: TILE_RESTORE_EASE }, opacity: { duration: 0.24, ease: TILE_RESTORE_EASE } }
                        : HEADER_SCALE_TRANSITION}
            >
                <header className="absolute left-6 top-9 flex items-center gap-3">
                    <button
                        type="button"
                        data-glass
                        data-glass-light
                        data-glass-jelly
                        data-glass-bend="5"
                        data-blossom-detail-back
                        onClick={handleBack}
                        title={t('ui.back')}
                        aria-label={t('ui.back')}
                        className={`pointer-events-auto relative ${lowerBackButton ? 'top-7' : ''} flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95`}
                        style={{ color: 'var(--text-primary)' }}
                    >
                        <ChevronLeft size={20} />
                    </button>
                    <div className="pointer-events-none flex h-12 min-w-0 flex-col justify-center">
                        <h2 className="truncate text-lg font-normal tracking-tight" style={{ color: 'var(--text-primary)' }}>
                            {title}
                        </h2>
                        {subtitle && (
                            <p className="mt-0.5 max-w-[min(40rem,calc(100vw-8rem))] truncate text-xs leading-relaxed opacity-55">
                                {subtitle}
                            </p>
                        )}
                    </div>
                </header>

                {(pinnedActions.length > 0 || overflowActions.length > 0) && (
                    <div
                        ref={actionsMenuRef}
                        className="pointer-events-auto absolute right-6 top-9 flex items-center gap-2"
                    >
                        {pinnedActions.map(action => (
                            <button
                                key={action.id}
                                type="button"
                                data-glass
                                data-glass-light
                                data-glass-jelly
                                data-glass-bend="5"
                                data-blossom-detail-action={action.id}
                                disabled={action.disabled}
                                title={action.title || action.label}
                                onClick={action.onClick}
                                className="flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                                style={{
                                    backgroundColor: isDaylight ? 'rgba(215, 215, 215, 0.42)' : 'rgba(40, 40, 40, 0.42)',
                                    color: 'var(--text-primary)',
                                }}
                            >
                                {action.icon}
                                <span className="whitespace-nowrap">{action.label}</span>
                            </button>
                        ))}
                        {overflowActions.length > 0 && (overflowActions.length <= 2 ? (
                            overflowActions.map(action => (
                                <button
                                    key={action.id}
                                    type="button"
                                    data-glass
                                    data-glass-light
                                    data-glass-jelly
                                    data-glass-bend="5"
                                    data-blossom-detail-action={action.id}
                                    disabled={action.disabled}
                                    title={action.title || action.label}
                                    onClick={action.onClick}
                                    className="flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                                    style={{
                                        backgroundColor: isDaylight ? 'rgba(215, 215, 215, 0.42)' : 'rgba(40, 40, 40, 0.42)',
                                        color: 'var(--text-primary)',
                                    }}
                                >
                                    {action.icon}
                                    <span className="whitespace-nowrap">{action.label}</span>
                                </button>
                            ))
                        ) : (
                            <div className="relative">
                                <button
                                    type="button"
                                    data-glass
                                    data-glass-light
                                    data-glass-jelly
                                    data-glass-bend="5"
                                    data-blossom-detail-actions-toggle
                                    aria-expanded={actionsMenuOpen}
                                    aria-label={t('ui.options')}
                                    title={t('ui.options')}
                                    onClick={() => setActionsMenuOpen(prev => !prev)}
                                    className="flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95"
                                    style={{
                                        backgroundColor: isDaylight ? 'rgba(215, 215, 215, 0.42)' : 'rgba(40, 40, 40, 0.42)',
                                        color: 'var(--text-primary)',
                                    }}
                                >
                                    <MoreHorizontal size={18} />
                                </button>
                                <AnimatePresence>
                                    {actionsMenuOpen && (
                                        <motion.div
                                            role="menu"
                                            data-glass
                                            data-glass-light
                                            initial={calm ? false : { opacity: 0, y: -6, scale: 0.96 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={calm ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
                                            transition={calm ? { duration: 0 } : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                                            className="absolute right-0 top-full z-40 mt-2 min-w-[168px] rounded-2xl p-1.5 shadow-2xl"
                                            style={{
                                                backgroundColor: isDaylight ? 'rgba(235, 235, 238, 0.72)' : 'rgba(28, 28, 32, 0.76)',
                                                color: 'var(--text-primary)',
                                            }}
                                        >
                                            {overflowActions.map(action => (
                                                <button
                                                    key={action.id}
                                                    type="button"
                                                    role="menuitem"
                                                    data-blossom-detail-action={action.id}
                                                    disabled={action.disabled}
                                                    title={action.title || action.label}
                                                    onClick={() => {
                                                        setActionsMenuOpen(false);
                                                        action.onClick();
                                                    }}
                                                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/10"
                                                >
                                                    <span className="shrink-0 opacity-75">{action.icon}</span>
                                                    <span className="truncate">{action.label}</span>
                                                </button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        ))}
                    </div>
                )}
            </motion.div>

            {state === 'explore' && explore ? (
                <motion.div
                    className="relative h-full w-full"
                    initial={calm ? false : { scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={calm ? { opacity: 0 } : { scale: 0.92, opacity: 0 }}
                    transition={calm ? { duration: 0 } : CONTENT_SCALE_TRANSITION}
                >
                    <ExploreSurface
                        key={`${explore.providerId}:${explore.accountId}`}
                        providerId={explore.providerId}
                        accountId={explore.accountId}
                        scope={explore.scope}
                        onPlaySong={explore.onPlaySong}
                        onOpenCollection={explore.onOpenCollection}
                    />
                </motion.div>
            ) : state === 'loading' ? (
                <motion.div
                    className="flex h-full w-full items-center justify-center"
                    aria-busy="true"
                    initial={calm ? false : { scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={calm ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
                    transition={calm ? { duration: 0 } : CONTENT_SCALE_TRANSITION}
                >
                    <Loader2 className="animate-spin opacity-35" size={28} />
                </motion.div>
            ) : state === 'guest' && account ? (
                <motion.div
                    className="flex h-full w-full items-center justify-center pt-16"
                    initial={calm ? false : { scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={calm ? { opacity: 0 } : { scale: 0.92, opacity: 0 }}
                    transition={calm ? { duration: 0 } : CONTENT_SCALE_TRANSITION}
                >
                    <HomeLoginPanel account={account} />
                </motion.div>
            ) : state === 'empty' || items.length === 0 ? (
                <motion.div
                    className="flex h-full w-full items-center justify-center px-6 text-center text-sm opacity-45"
                    initial={calm ? false : { scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={calm ? { opacity: 0 } : { scale: 0.92, opacity: 0 }}
                    transition={calm ? { duration: 0 } : CONTENT_SCALE_TRANSITION}
                >
                    {emptyMessage || t('home.loadingLibrary')}
                </motion.div>
            ) : (
                <BlossomLatticeWall
                    items={items}
                    calm={calm}
                    isInteractive={isInteractive && isPresent && !showSidePanel && !receded && !exiting}
                    receded={receded}
                    exiting={exiting}
                    exitOrder={exitOrder}
                    enterDelayOffset={enterDelayOffset}
                    returnedFromPushOver={returnedFromPushOver}
                    sessionKey={sessionKey}
                    renderTileSub={renderTileSub}
                    renderTileDesc={renderTileDesc}
                    onSelectItem={onSelectItem}
                />
            )}

            {state === 'wall' && items.length > 0 && (
                <>
                    <GridListSearchButton
                        isDaylight={isDaylight}
                        accentColor={theme.accentColor}
                        listTitle={t('playlist.viewCollections') || 'View Collections'}
                        searchTitle={t('home.gridSearchPlaceholder')}
                        onOpenList={() => setShowSidePanel(true)}
                    />
                    <SidePanelList
                        isOpen={showSidePanel}
                        onClose={() => setShowSidePanel(false)}
                        title={title}
                        items={[...items]}
                        itemHeight={60}
                        isDaylight={isDaylight}
                        renderItem={(item, index, style) => (
                            <CollectionListItem
                                key={`${item.id}-${index}`}
                                item={item}
                                index={index}
                                style={style}
                                isActive={false}
                                onClick={() => {
                                    onSelectItem(item, index);
                                    setShowSidePanel(false);
                                }}
                            />
                        )}
                    />
                </>
            )}
        </motion.section>
    );
};

export default BlossomDetailView;
