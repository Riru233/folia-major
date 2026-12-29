import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, Disc3, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { OmniCollection, OmniProviderId } from '../../../types/onlineMusic';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import ExploreSurface from '../../../components/app/home/explore/ExploreSurface';
import HomeLoginPanel from '../../../components/login/HomeLoginPanel';
import { useWindowButtonsAtTopLeft } from '../../../hooks/useWindowButtonsAtTopLeft';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';
import { useGlass } from '@/shinoinject/useGlass';

// src/library/suites/vertical/VerticalDetailView.tsx
// 垂直样式的二级分类详情层：
// - 顶部栏参照 GridMap.tsx（顶部渐变遮罩 + 液态玻璃返回圆钮 + 标题/副标题）；
// - 探索页直接渲染 ExploreSurface，其余分类渲染参考 Lattice 的全屏无书脊封面墙；
// - 进场由小放大淡入，返回时缩小淡出，与首页的错位放大淡出衔接。

export type VerticalDetailWallState = 'wall' | 'explore' | 'loading' | 'guest' | 'empty';

interface VerticalDetailViewProps {
    title: string;
    subtitle?: string;
    state: VerticalDetailWallState;
    emptyMessage?: string;
    items: readonly LibraryHomeCard[];
    onSelectItem: (item: LibraryHomeCard, index: number) => void;
    onBack: () => void;
    isDaylight: boolean;
    isInteractive: boolean;
    account: LibraryAccountController;
    explore?: {
        providerId: OmniProviderId;
        accountId: string;
        scope: string;
        onPlaySong: (song: SongResult, queue: SongResult[]) => void;
        onOpenCollection: (collection: OmniCollection) => void;
    };
}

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

const TILE_VARIANTS = {
    hidden: { scale: 0.82, opacity: 0 },
    visible: (delay: number) => ({
        scale: 1,
        opacity: 1,
        transition: {
            scale: { ...TILE_ENTER_SPRING, delay },
            opacity: { duration: 0.24, delay, ease: [0.22, 1, 0.36, 1] as const },
        },
    }),
    exit: (delay: number) => ({
        scale: 0.86,
        opacity: 0,
        transition: {
            ...TILE_EXIT_TRANSITION,
            delay: Math.min(delay * 0.5, 0.14),
        },
    }),
};

const WallTileCover: React.FC<{ coverUrl?: string; alt: string }> = ({ coverUrl, alt }) => {
    const [failed, setFailed] = useState(false);
    if (!coverUrl || failed) {
        return (
            <span className="vertical-wall-tile-fallback" aria-hidden="true">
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
            className="vertical-wall-tile-img"
        />
    );
};

export const VerticalDetailView: React.FC<VerticalDetailViewProps> = ({
    title,
    subtitle,
    state,
    emptyMessage,
    items,
    onSelectItem,
    onBack,
    isDaylight,
    isInteractive,
    account,
    explore,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const lowerBackButton = useWindowButtonsAtTopLeft();
    const wallRef = useRef<HTMLDivElement>(null);
    const gridRef = useRef<HTMLDivElement>(null);
    const [gridMetrics, setGridMetrics] = useState({ cols: 6, visibleRows: 4 });

    useGlass();

    useLayoutEffect(() => {
        const wall = wallRef.current;
        const grid = gridRef.current;
        if (!wall || !grid) return;
        const measure = () => {
            const template = window.getComputedStyle(grid).gridTemplateColumns;
            const cols = Math.max(1, template ? template.trim().split(/\s+/).length : 1);
            const tileSize = Math.max(1, grid.clientWidth / cols);
            const visibleRows = Math.max(1, Math.ceil(wall.clientHeight / tileSize));
            setGridMetrics(prev => (
                prev.cols === cols && prev.visibleRows === visibleRows
                    ? prev
                    : { cols, visibleRows }
            ));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(wall);
        observer.observe(grid);
        return () => observer.disconnect();
    }, [items.length, state]);

    useEffect(() => {
        if (!isInteractive) return;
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
            onBack();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isInteractive, onBack]);

    const scrimColor = isDaylight ? 'rgba(244, 244, 246, 0.82)' : 'rgba(12, 12, 16, 0.78)';
    const totalRows = Math.max(1, Math.ceil(items.length / gridMetrics.cols));
    const centerCol = (gridMetrics.cols - 1) / 2;
    const centerRow = (Math.min(totalRows, gridMetrics.visibleRows) - 1) / 2;

    return (
        <motion.section
            className="vertical-detail"
            data-vertical-detail
            aria-label={title}
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 1 }}
            transition={calm ? { duration: 0 } : { duration: 0.28 }}
        >
            {/* 顶部渐隐遮罩（对齐 GridMap.tsx）：仅做纯淡入淡出，不参与缩放。 */}
            <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[130px]"
                initial={calm ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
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
                initial={calm ? false : { scale: 0.88, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={calm ? { opacity: 0 } : { scale: 0.88, opacity: 0 }}
                transition={calm ? { duration: 0 } : HEADER_SCALE_TRANSITION}
            >
                <header className="absolute left-6 top-9 flex items-center gap-3">
                    <button
                        type="button"
                        data-glass
                        data-glass-light
                        data-glass-jelly
                        data-glass-bend="5"
                        data-vertical-detail-back
                        onClick={onBack}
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
            ) : state === 'guest' ? (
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
                <div ref={wallRef} className="vertical-wall" data-vertical-wall>
                    <div ref={gridRef} className="vertical-wall-grid">
                        {items.map((item, index) => {
                            const col = index % gridMetrics.cols;
                            const row = Math.floor(index / gridMetrics.cols);
                            const radialDist = Math.hypot(col - centerCol, row - centerRow);
                            const staggerDelay = calm ? 0 : Math.min(radialDist * 0.042, 0.36);
                            return (
                                <motion.button
                                    key={item.id}
                                    type="button"
                                    className="vertical-wall-tile"
                                    data-vertical-wall-tile={item.id}
                                    title={item.name}
                                    custom={staggerDelay}
                                    variants={TILE_VARIANTS}
                                    initial={calm ? false : 'hidden'}
                                    animate="visible"
                                    exit={calm ? { opacity: 0 } : 'exit'}
                                    onClick={() => onSelectItem(item, index)}
                                >
                                    <WallTileCover coverUrl={item.coverUrl} alt={item.name} />
                                    <span className="vertical-wall-tile-scrim" aria-hidden="true" />
                                    <span className="vertical-wall-tile-meta">
                                        <span className="vertical-wall-tile-title">{item.name}</span>
                                        {item.subtitle && (
                                            <span className="vertical-wall-tile-sub">{item.subtitle}</span>
                                        )}
                                    </span>
                                </motion.button>
                            );
                        })}
                    </div>
                </div>
            )}
        </motion.section>
    );
};

export default VerticalDetailView;
