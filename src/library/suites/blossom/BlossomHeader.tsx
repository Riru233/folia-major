import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { LayoutDashboard, Loader2, Search, Settings, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { Theme } from '../../../types';
import type { LibraryHomeScanProgress } from '../../core/home/homeModel.contract';
import { useUpdateIndicator } from '../../../hooks/useUpdateIndicator';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import HomeSearchHistory, { HomeSearchHistoryPopover } from '../../app/HomeSearchHistory';
import { useGlass } from '@/shinoinject/useGlass';

// src/library/suites/blossom/BlossomHeader.tsx
// Blossom 样式首页的顶部玻璃栏：复用 grid 的液态玻璃表面参数，提供设置（含更新红点）、队列拼贴、
// 本地扫描进度与搜索框。

interface BlossomHeaderProps {
    isDaylight: boolean;
    theme: Theme;
    showLattice: boolean;
    onOpenSettings?: () => void;
    onOpenLattice?: () => void;
    scanProgress: LibraryHomeScanProgress | null;
    scanProgressPercent: number;
    searchInputRef: React.RefObject<HTMLInputElement | null>;
    searchQuery: string;
    onSearchQueryChange: (value: string) => void;
    searchPlaceholder: string;
    isSearching: boolean;
    onSubmitSearch: (event?: React.SyntheticEvent) => void;
    onPickSearchHistory?: (query: string) => void;
}

export const BlossomHeader: React.FC<BlossomHeaderProps> = ({
    isDaylight,
    theme,
    showLattice,
    onOpenSettings,
    onOpenLattice,
    scanProgress,
    scanProgressPercent,
    searchInputRef,
    searchQuery,
    onSearchQueryChange,
    searchPlaceholder,
    isSearching,
    onSubmitSearch,
    onPickSearchHistory,
}) => {
    const { t } = useTranslation();
    const showUpdateIndicator = useUpdateIndicator();
    const [scanDetailsExpanded, setScanDetailsExpanded] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const formRef = useRef<HTMLFormElement>(null);
    const { searchHistory, forgetSearchHistoryQuery, clearSearchHistory } = useSearchNavigationStore(useShallow(state => ({
        searchHistory: state.searchHistory,
        forgetSearchHistoryQuery: state.forgetSearchHistoryQuery,
        clearSearchHistory: state.clearSearchHistory,
    })));

    useGlass();

    useEffect(() => {
        if (!historyOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (target instanceof Node && (formRef.current?.contains(target) || (target instanceof Element && target.closest('[data-home-search-layer]')))) return;
            setHistoryOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setHistoryOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [historyOpen]);

    // 与 grid/home/Grid3D.tsx 同一套玻璃底色与文字色，保证日光与午夜主题下的通透感与可读性一致。
    const headerGlassStyle: React.CSSProperties = {
        backgroundColor: isDaylight
            ? 'rgba(215, 215, 215, 0.42)'
            : 'rgba(40, 40, 40, 0.42)',
        color: isDaylight ? '#000' : '#fff',
    };

    return (
        <header className="blossom-topbar">
            <div className="flex items-center gap-[10px]">
                {onOpenSettings && (
                    <button
                        type="button"
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        data-glass-bend="5"
                        className="blossom-icon-button"
                        style={headerGlassStyle}
                        onClick={onOpenSettings}
                        title={t('ui.options')}
                        aria-label={t('ui.options')}
                    >
                        <Settings size={18} style={{ color: 'var(--text-primary)' }} />
                        {showUpdateIndicator !== null && (
                            <span
                                aria-hidden="true"
                                className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: 'var(--text-accent)' }}
                            />
                        )}
                    </button>
                )}

                {showLattice && onOpenLattice && (
                    <button
                        type="button"
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        data-glass-bend="5"
                        className="blossom-icon-button"
                        style={headerGlassStyle}
                        onClick={onOpenLattice}
                        title={t('home.lattice')}
                        aria-label={t('home.lattice')}
                    >
                        <LayoutDashboard size={18} style={{ color: 'var(--text-primary)' }} />
                    </button>
                )}

                {scanProgress?.active && (
                    <div
                        className="relative"
                        onMouseEnter={() => setScanDetailsExpanded(true)}
                        onMouseLeave={() => setScanDetailsExpanded(false)}
                    >
                        <button
                            type="button"
                            onClick={() => setScanDetailsExpanded(prev => !prev)}
                            aria-label={t('options.scanProgress')}
                            aria-expanded={scanDetailsExpanded}
                            className="relative rounded-full p-px transition-all"
                            style={{
                                background: `conic-gradient(from -90deg, ${isDaylight ? (theme.accentColor || 'rgba(17,24,39,0.92)') : 'rgba(255,255,255,0.98)'} 0deg ${scanProgressPercent * 3.6}deg, ${isDaylight ? 'rgba(24,24,27,0.16)' : 'rgba(255,255,255,0.14)'} ${scanProgressPercent * 3.6}deg 360deg)`,
                                borderRadius: '999px',
                            }}
                            title={t('options.scanProgress')}
                        >
                            <div
                                className={`relative flex h-7 min-w-[56px] items-center justify-center rounded-full px-2.5 backdrop-blur-md ${
                                    isDaylight
                                        ? 'bg-white/95 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                                        : 'bg-zinc-950/92 text-zinc-100'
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
                                    data-glass
                                    data-glass-light
                                    initial={{ opacity: 0, y: -6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-32px)] rounded-2xl p-4 shadow-xl"
                                    style={headerGlassStyle}
                                >
                                    <div className="truncate text-sm font-semibold">
                                        {t('options.scanningFolder', { folderName: scanProgress.folderName })}
                                    </div>
                                    <div className={`mt-1 text-xs ${isDaylight ? 'text-zinc-700' : 'text-zinc-300/70'}`}>
                                        {t('options.scanProgressDesc')}
                                    </div>
                                    <div className="mt-3 flex items-center justify-between font-mono text-xs">
                                        <span>{t('ui.progress')}</span>
                                        <span>{Math.min(scanProgress.completedSongs, scanProgress.totalSongs)} / {scanProgress.totalSongs}</span>
                                    </div>
                                    <div className={`mt-2 h-2 w-full overflow-hidden rounded-full ${isDaylight ? 'bg-black/10' : 'bg-white/10'}`}>
                                        <div
                                            className="h-full rounded-full transition-[width] duration-300 ease-out"
                                            style={{
                                                width: `${scanProgress.totalSongs > 0 ? (scanProgress.completedSongs / scanProgress.totalSongs) * 100 : 0}%`,
                                                backgroundColor: theme.accentColor || 'var(--text-primary)',
                                            }}
                                        />
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}
            </div>

            <div className="flex items-center gap-3">
                <form
                    ref={formRef}
                    onSubmit={onSubmitSearch}
                    role="search"
                    data-glass
                    data-glass-jelly
                    data-glass-light
                    data-home-search-layer
                    className="blossom-search"
                    style={headerGlassStyle}
                >
                    {isSearching ? (
                        <Loader2 className="pointer-events-none absolute left-3 top-1/2 -mt-2 h-4 w-4 animate-spin opacity-45" />
                    ) : (
                        <Search
                            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 cursor-pointer opacity-45 transition-opacity hover:opacity-100"
                            onClick={() => onSubmitSearch()}
                        />
                    )}
                    <input
                        ref={searchInputRef}
                        type="text"
                        data-blossom-search
                        placeholder={searchPlaceholder}
                        value={searchQuery}
                        onChange={event => onSearchQueryChange(event.target.value)}
                        onFocus={() => setHistoryOpen(true)}
                        aria-expanded={historyOpen && searchHistory.length > 0}
                        style={{ color: 'var(--text-primary)' }}
                    />
                    {searchQuery.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                onSearchQueryChange('');
                                searchInputRef.current?.focus();
                            }}
                            title={t('home.searchClose')}
                            aria-label={t('home.searchClose')}
                            className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full opacity-55 transition-opacity hover:opacity-100"
                        >
                            <X size={14} />
                        </button>
                    )}
                </form>
                <HomeSearchHistoryPopover
                    open={historyOpen && searchHistory.length > 0}
                    anchorRef={formRef}
                    align="end"
                >
                    <HomeSearchHistory
                        items={searchHistory}
                        onPick={query => {
                            setHistoryOpen(false);
                            onPickSearchHistory?.(query);
                        }}
                        onRemove={forgetSearchHistoryQuery}
                        onClear={clearSearchHistory}
                        isDaylight={isDaylight}
                    />
                </HomeSearchHistoryPopover>
            </div>
        </header>
    );
};

export default BlossomHeader;
