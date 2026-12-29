import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { LayoutDashboard, Loader2, Search, Settings, X } from 'lucide-react';
import type { Theme } from '../../../types';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryHomeScanProgress } from '../../core/home/homeModel.contract';
import SwitcherPill from '../../../components/login/SwitcherPill';
import { useUpdateIndicator } from '../../../hooks/useUpdateIndicator';
import { useGlass } from '@/shinoinject/useGlass';

// src/library/suites/vertical/VerticalHeader.tsx
// 垂直样式首页的顶部玻璃栏：复用 grid 的液态玻璃表面参数，提供设置（含更新红点）、队列拼贴、
// 本地扫描进度、在线平台切换（SwitcherPill）与搜索框。

interface VerticalHeaderProps {
    account: LibraryAccountController;
    isOnlineGroup: boolean;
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
}

export const VerticalHeader: React.FC<VerticalHeaderProps> = ({
    account,
    isOnlineGroup,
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
}) => {
    const { t } = useTranslation();
    const showUpdateIndicator = useUpdateIndicator();
    const [scanDetailsExpanded, setScanDetailsExpanded] = useState(false);

    useGlass();

    // 与 grid/home/Grid3D.tsx 同一套玻璃底色与文字色，保证日光与午夜主题下的通透感与可读性一致。
    const headerGlassStyle: React.CSSProperties = {
        backgroundColor: isDaylight
            ? 'rgba(215, 215, 215, 0.42)'
            : 'rgba(40, 40, 40, 0.42)',
        color: isDaylight ? '#000' : '#fff',
    };

    return (
        <header className="vertical-topbar">
            <div className="flex items-center gap-[10px]">
                {onOpenSettings && (
                    <button
                        type="button"
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        data-glass-bend="5"
                        className="vertical-icon-button"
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
                        className="vertical-icon-button"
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
                {isOnlineGroup && (
                    <SwitcherPill variant="header" account={account} />
                )}

                <form
                    onSubmit={onSubmitSearch}
                    role="search"
                    data-glass
                    data-glass-jelly
                    data-glass-light
                    className="vertical-search"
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
                        data-vertical-search
                        placeholder={searchPlaceholder}
                        value={searchQuery}
                        onChange={event => onSearchQueryChange(event.target.value)}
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
            </div>
        </header>
    );
};

export default VerticalHeader;
