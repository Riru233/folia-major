import React, { useEffect, useState } from 'react';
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

const DETAIL_TRANSITION = {
    scale: { type: 'spring' as const, stiffness: 280, damping: 30, mass: 0.9 },
    opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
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

    useGlass();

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

    return (
        <motion.section
            className="vertical-detail"
            data-vertical-detail
            aria-label={title}
            initial={calm ? false : { scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={calm ? { opacity: 0 } : { scale: 0.9, opacity: 0 }}
            transition={calm ? { duration: 0 } : DETAIL_TRANSITION}
        >
            {/* 顶部渐隐遮罩（对齐 GridMap.tsx）：卡片滚到页头下方时标题与返回按钮依然清晰可读。 */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[130px]"
                style={{
                    background: `linear-gradient(to bottom, ${scrimColor}, transparent)`,
                }}
            />

            {/* 顶部栏（对齐 GridMap.tsx）：液态玻璃返回圆钮 + 标题与副标题。 */}
            <header className="absolute left-6 top-9 z-30 flex items-center gap-3">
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
                    className={`relative ${lowerBackButton ? 'top-7' : ''} flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95`}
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

            {state === 'explore' && explore ? (
                <div className="relative h-full w-full">
                    <ExploreSurface
                        key={`${explore.providerId}:${explore.accountId}`}
                        providerId={explore.providerId}
                        accountId={explore.accountId}
                        scope={explore.scope}
                        onPlaySong={explore.onPlaySong}
                        onOpenCollection={explore.onOpenCollection}
                    />
                </div>
            ) : state === 'loading' ? (
                <div className="flex h-full w-full items-center justify-center" aria-busy="true">
                    <Loader2 className="animate-spin opacity-35" size={28} />
                </div>
            ) : state === 'guest' ? (
                <div className="flex h-full w-full items-center justify-center pt-16">
                    <HomeLoginPanel account={account} />
                </div>
            ) : state === 'empty' || items.length === 0 ? (
                <div className="flex h-full w-full items-center justify-center px-6 text-center text-sm opacity-45">
                    {emptyMessage || t('home.loadingLibrary')}
                </div>
            ) : (
                <div className="vertical-wall" data-vertical-wall>
                    <div className="vertical-wall-grid">
                        {items.map((item, index) => (
                            <button
                                key={item.id}
                                type="button"
                                className="vertical-wall-tile"
                                data-vertical-wall-tile={item.id}
                                title={item.name}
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
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </motion.section>
    );
};

export default VerticalDetailView;
