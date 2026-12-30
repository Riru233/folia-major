import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { Info, ListMusic, ListPlus, Play, RefreshCw, RotateCcw, Shuffle, SquarePen, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { LibraryArtistAlbum } from '../../core/artist/artist.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import type { LibraryArtistSurfaceProps } from '../../core/suite/suite.contract';
import { artistAlbumCoverUrl } from '../../core/artist/artistModel';
import { useArtistResourceState } from '../../core/artist/useArtistResourceState';
import { useArtistView } from '../../core/artist/useArtistView';
import { useLibraryArtistSurfaceRegistration } from '../../core/artist/useLibraryArtistSurfaceRegistration';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { getSongAlbumLabel, getSongArtistLabel, getSongCoverUrl } from '../../../services/onlineMusic/songMetadata';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { useGlass } from '@/shinoinject/useGlass';
import BlossomDetailView, { type BlossomDetailAction } from './BlossomDetailView';
import { forgetBlossomWallMemory } from './blossomSessionMemory';
import { useBlossomPushOver } from './useBlossomPushOver';

// src/library/suites/blossom/BlossomArtist.tsx
// Blossom 歌手页：复用集合详情页的 Lattice 拼贴墙，把热门歌曲与专辑铺成同一面墙。
// 歌曲点击播放，专辑点击进入专辑页；顶部操作沿用命令面板的歌手页动作。

type BlossomArtistEntry =
    | { kind: 'song'; song: SongResult }
    | { kind: 'album'; album: LibraryArtistAlbum };

const EMPTY_SONGS: SongResult[] = [];
const EMPTY_ALBUMS: LibraryArtistAlbum[] = [];
const ARTIST_EXIT_MS = 200;

const BlossomArtist: React.FC<LibraryArtistSurfaceProps> = ({
    collection,
    resource,
    playback,
    theme,
    isDaylight,
    isInteractive,
    declaredActions,
    onEditEntity,
    onBack,
    onOpenAlbum,
    onOpenCollection,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const isPresent = useIsPresent();
    const [leaving, setLeaving] = useState(false);
    const [showBioModal, setShowBioModal] = useState(false);
    useGlass();
    const leavingRef = useRef(false);
    const leaveTimerRef = useRef<number | null>(null);
    const { snapshot } = useArtistResourceState(resource);
    const view = useArtistView({
        collection,
        resource,
        snapshot,
        playback,
        declaredActions,
        onEditEntity,
        onOpenAlbum,
        onOpenCollection,
        setStatus: setStatusMessage,
    });

    useLibraryArtistSurfaceRegistration({
        isInteractive,
        getState: view.surfaceState,
        run: view.runSurface,
    });

    const sessionKey = view.sessionKey;
    const { pushing, pushOver } = useBlossomPushOver(sessionKey, calm);
    const cancelPendingBack = useCallback(() => {
        if (leaveTimerRef.current !== null) {
            window.clearTimeout(leaveTimerRef.current);
            leaveTimerRef.current = null;
        }
        leavingRef.current = false;
        setLeaving(false);
    }, []);

    useEffect(() => () => {
        if (leaveTimerRef.current !== null) {
            window.clearTimeout(leaveTimerRef.current);
            leaveTimerRef.current = null;
        }
        leavingRef.current = false;
    }, []);

    useEffect(() => {
        if (leavingRef.current) {
            cancelPendingBack();
        }
    }, [cancelPendingBack, sessionKey]);

    useEffect(() => {
        if (!isInteractive && leavingRef.current) {
            cancelPendingBack();
        }
    }, [cancelPendingBack, isInteractive]);

    useEffect(() => {
        if (isPresent && leaving && leaveTimerRef.current === null) {
            leavingRef.current = false;
            setLeaving(false);
        }
    }, [isPresent, leaving]);

    const handleBack = useCallback(() => {
        if (leavingRef.current) return;
        forgetBlossomWallMemory(sessionKey);
        if (calm) {
            onBack();
            return;
        }
        leavingRef.current = true;
        setLeaving(true);
        leaveTimerRef.current = window.setTimeout(() => {
            leaveTimerRef.current = null;
            onBack();
        }, ARTIST_EXIT_MS);
    }, [calm, onBack, sessionKey]);

    const hasDetail = snapshot?.status === 'ready' && Boolean(snapshot.detail);
    const bioText = snapshot?.detail?.description?.trim() || '';
    const topSongs = hasDetail ? view.topSongs : EMPTY_SONGS;
    const albums = hasDetail ? view.shownAlbums : EMPTY_ALBUMS;

    useEffect(() => {
        if (!showBioModal) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            setShowBioModal(false);
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [showBioModal]);

    const items = useMemo<LibraryHomeCard[]>(() => {
        const songCards = topSongs.map((song, index): LibraryHomeCard => ({
            id: `song:${String(song.id)}:${index}`,
            name: song.name,
            type: 'song',
            coverUrl: getSongCoverUrl(song),
            description: getSongArtistLabel(song),
            summary: getSongAlbumLabel(song),
            raw: { kind: 'song', song } satisfies BlossomArtistEntry,
        }));
        const albumCards = albums.map((album): LibraryHomeCard => ({
            id: `album:${String(album.id)}`,
            name: album.name,
            type: 'album',
            coverUrl: artistAlbumCoverUrl(album),
            description: album.publishedAt ? String(new Date(album.publishedAt).getFullYear()) : '',
            raw: { kind: 'album', album } satisfies BlossomArtistEntry,
        }));
        return [...songCards, ...albumCards];
    }, [albums, topSongs]);

    const handleSelectItem = useCallback((item: LibraryHomeCard) => {
        if (leavingRef.current) return;
        const entry = item.raw as BlossomArtistEntry | undefined;
        if (!entry) return;
        if (entry.kind === 'song') view.actions.playSong(entry.song);
        else pushOver(() => view.actions.openAlbum(entry.album));
    }, [pushOver, view.actions]);

    const actions = useMemo<BlossomDetailAction[]>(() => {
        const list: BlossomDetailAction[] = [];
        if (bioText) {
            list.push({
                id: 'artist-bio',
                label: t('libraryBlossom.artistBio'),
                icon: <Info size={14} />,
                disabled: leaving,
                pinned: true,
                onClick: () => setShowBioModal(true),
            });
        }
        const add = (
            id: string,
            action: 'play-scope' | 'shuffle-scope' | 'enqueue-scope' | 'reload' | 'resume-sync' | 'edit-entity' | 'open-all-songs',
            labelKey: string,
            icon: React.ReactNode,
            onClick: () => void,
        ) => {
            if (!view.offers(action)) return;
            list.push({
                id,
                label: t(labelKey),
                icon,
                disabled: leaving || !view.capabilities[action].enabled,
                onClick,
            });
        };
        add('play-scope', 'play-scope', 'commandPalette.commands.artist-play-top-songs.title', <Play size={14} />, view.actions.playScope);
        add('shuffle-scope', 'shuffle-scope', 'commandPalette.commands.artist-shuffle-top-songs.title', <Shuffle size={14} />, view.actions.shuffleScope);
        add('enqueue-scope', 'enqueue-scope', 'commandPalette.commands.artist-enqueue-top-songs.title', <ListPlus size={14} />, view.actions.enqueueScope);
        add('reload', 'reload', 'commandPalette.commands.artist-reload.title', <RefreshCw size={14} />, view.actions.reload);
        add('resume-sync', 'resume-sync', 'commandPalette.commands.artist-retry-albums.title', <RotateCcw size={14} />, view.actions.retryAlbums);
        add('edit-entity', 'edit-entity', 'commandPalette.commands.artist-edit-entity.title', <SquarePen size={14} />, view.actions.editEntity);
        add('open-all-songs', 'open-all-songs', 'commandPalette.commands.artist-open-all-songs.title', <ListMusic size={14} />, () => pushOver(view.actions.openAllSongs));
        return list;
    }, [bioText, leaving, pushOver, t, view]);

    const title = snapshot?.detail?.name || collection.name || t('artistGrid.unknownArtist');
    const subtitle = snapshot?.detail?.aliases?.length ? snapshot.detail.aliases.join(' / ') : undefined;
    const state = snapshot?.status === 'idle' || snapshot?.status === 'loading'
        ? 'loading'
        : !hasDetail || items.length === 0
            ? 'empty'
            : 'wall';

    return (
        <div
            className="fixed inset-0 z-50 flex h-full w-full flex-col overflow-hidden font-sans"
            data-blossom-home
            data-blossom-artist
            data-daylight={isDaylight || undefined}
            data-detail-open
            data-ponder-page-scope="none"
        >
            <BlossomDetailView
                title={title}
                subtitle={subtitle}
                state={state}
                emptyMessage={t('ui.noItemsFound')}
                items={items}
                actions={actions}
                onSelectItem={handleSelectItem}
                onBack={handleBack}
                theme={theme}
                isDaylight={isDaylight}
                isInteractive={isInteractive && !leaving && !pushing && !showBioModal}
                exiting={leaving}
                receded={pushing}
                exitOrder="center-to-edge"
                enterDelayOffset={0.08}
                sessionKey={view.sessionKey}
            />
            <AnimatePresence>
                {showBioModal && bioText && (
                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={t('libraryBlossom.artistBio')}
                        data-blossom-artist-bio-modal
                        initial={calm ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={calm ? { duration: 0 } : { duration: 0.2 }}
                        className="absolute inset-0 z-[100] flex items-center justify-center p-4"
                    >
                        <div
                            aria-hidden="true"
                            onClick={() => setShowBioModal(false)}
                            className="absolute inset-0 bg-black/45"
                            style={{ backdropFilter: 'blur(5px)', WebkitBackdropFilter: 'blur(5px)' }}
                        />
                        <motion.div
                            data-glass
                            data-glass-light
                            initial={calm ? false : { scale: 0.95, y: 15 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={calm ? { opacity: 0 } : { scale: 0.95, y: 15 }}
                            transition={calm ? { duration: 0 } : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                            onClick={event => event.stopPropagation()}
                            className="relative z-10 flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl p-8 text-left shadow-2xl"
                            style={{
                                backgroundColor: isDaylight ? 'rgba(245, 245, 248, 0.56)' : 'rgba(28, 28, 34, 0.52)',
                                color: 'var(--text-primary)',
                            }}
                        >
                            <button
                                type="button"
                                onClick={() => setShowBioModal(false)}
                                aria-label={t('ui.close')}
                                className="absolute right-6 top-6 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/5 opacity-55 transition-opacity hover:opacity-100"
                                style={{ color: 'var(--text-primary)' }}
                            >
                                <X size={18} />
                            </button>

                            <div className="mb-4 pr-8">
                                <span className="text-[10px] font-bold uppercase tracking-widest opacity-45">
                                    {t('libraryBlossom.artistBio')}
                                </span>
                                <h3 className="mt-1 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                                    {title}
                                </h3>
                                {subtitle && (
                                    <p className="mt-0.5 text-xs opacity-50">{subtitle}</p>
                                )}
                            </div>

                            <div className="custom-scrollbar flex-1 overflow-y-auto whitespace-pre-wrap break-words pr-2 text-sm leading-relaxed opacity-80">
                                {bioText}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default BlossomArtist;
