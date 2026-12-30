import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsPresent } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { LibraryCollectionSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import { useCollectionResourceState } from '../../core/collection/resource/useCollectionResourceState';
import { collectionKey } from '../../core/collection/collectionIdentity';
import { useCollectionView } from '../../core/collection/useCollectionView';
import { useCollectionMutationSnapshot } from '../../core/collection/mutations/useCollectionMutations';
import { useLocalTrackSortStore } from '../../core/directory/useLocalTrackSortStore';
import { getSongAlbumLabel, getSongArtistLabel, getSongCoverUrl } from '../../../services/onlineMusic/songMetadata';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { resolveTrackAlbumLink, resolveTrackArtistLinks } from '../../core/shared/trackLinks';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import BlossomDetailView, { type BlossomDetailWallState } from './BlossomDetailView';
import { forgetBlossomWallMemory } from './blossomSessionMemory';
import { useBlossomPushOver } from './useBlossomPushOver';
import './blossom.css';

const COLLECTION_EXIT_MS = 200;

// src/library/suites/blossom/BlossomCollection.tsx
// Blossom 样式的歌单/集合详情页（collection surface）：
// 复用 BlossomDetailView 的 Lattice 二维拼贴墙面（无滚动条、X/Y 自由拖动、方向键平滑形变选择框、
// GridMap 风格顶栏、右下角列表视图按钮与右侧列表窗），点击歌曲磁贴直接播放。

const BlossomCollection: React.FC<LibraryCollectionSurfaceProps> = ({
    collection,
    resource,
    playback,
    mutations,
    localSongs,
    theme,
    isDaylight,
    isInteractive,
    onBack,
    onOpenAlbum,
    onOpenArtist,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const isPresent = useIsPresent();
    const [leaving, setLeaving] = useState(false);
    const leavingRef = useRef(false);
    const leaveTimerRef = useRef<number | null>(null);
    const sessionKey = collectionKey(collection);
    const { snapshot } = useCollectionResourceState(resource);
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

    // 切换集合或切到播放页等非交互态时，取消尚未执行的延迟返回并复位 leaving，避免快速反复横跳时页面停在透明退场态。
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

    // 快速在同歌单进出时，AnimatePresence 可能在退场完成前按相同 key 复用本实例；
    // 此时 isPresent 重新回到 true 且延迟返回定时器已触发完毕，必须立刻复位 leaving，否则会卡死在全透明态。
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
        }, COLLECTION_EXIT_MS);
    }, [calm, onBack, sessionKey]);
    const tracks = useMemo(() => snapshot?.tracks ?? [], [snapshot?.tracks]);
    const supportsLocalTrackSorting = collection.source === 'local' && collection.type === 'folder';
    const sortField = useLocalTrackSortStore(state => state.field);
    const sortDirection = useLocalTrackSortStore(state => state.direction);
    const localSongsById = useMemo(() => new Map(localSongs.map(song => [song.id, song])), [localSongs]);
    const localSort = useMemo(() => (
        supportsLocalTrackSorting ? { songsById: localSongsById, field: sortField, direction: sortDirection } : null
    ), [localSongsById, sortDirection, sortField, supportsLocalTrackSorting]);

    const view = useCollectionView({ tracks, committedQuery: '', localSort });
    const mutationSnapshot = useCollectionMutationSnapshot(mutations);

    const displayTitle = mutationSnapshot.renamedTo ?? collection.name;
    const isLoading = Boolean(snapshot?.loading) && view.displayTracks.length === 0;

    const cards = useMemo<LibraryHomeCard[]>(() => (
        view.displayTracks.map((song, index) => ({
            id: `${song.id}-${index}`,
            name: song.name,
            type: 'song',
            coverUrl: getSongCoverUrl(song) || collection.coverUrl,
            description: getSongArtistLabel(song),
            summary: getSongAlbumLabel(song),
        }))
    ), [collection.coverUrl, view.displayTracks]);

    const handleSelectTrack = useCallback((_card: LibraryHomeCard, index: number) => {
        if (leavingRef.current) return;
        const song = view.displayTracks.at(index);
        if (!song) return;
        playback.playTrack(song, view.trackClickQueue);
    }, [playback, view.displayTracks, view.trackClickQueue]);

    const renderTileSub = useCallback((_card: LibraryHomeCard, index: number): React.ReactNode => {
        const song = view.displayTracks.at(index);
        if (!song) return undefined;
        const artistLinks = resolveTrackArtistLinks(song, canResolveSongCatalogRef);
        if (!artistLinks.some(link => link.targetId !== undefined)) return undefined;
        return artistLinks.map((link, linkIndex) => (
            <React.Fragment key={`${link.artist.id}-${linkIndex}`}>
                {linkIndex > 0 ? ', ' : ''}
                {link.targetId !== undefined ? (
                    <button
                        type="button"
                        className="blossom-wall-tile-link"
                        data-blossom-link="artist"
                        onClick={event => {
                            event.stopPropagation();
                            if (leavingRef.current || link.targetId === undefined) return;
                            const targetId = link.targetId;
                            pushOver(() => onOpenArtist(targetId, { ...link.artist }, song));
                        }}
                        onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.stopPropagation();
                            }
                        }}
                    >
                        {link.artist.name}
                    </button>
                ) : (
                    link.artist.name
                )}
            </React.Fragment>
        ));
    }, [onOpenArtist, pushOver, view.displayTracks]);

    const renderTileDesc = useCallback((_card: LibraryHomeCard, index: number): React.ReactNode => {
        const song = view.displayTracks.at(index);
        if (!song) return undefined;
        const albumLabel = getSongAlbumLabel(song);
        if (!albumLabel || albumLabel === getSongArtistLabel(song)) return undefined;
        const albumLink = resolveTrackAlbumLink(song, canResolveSongCatalogRef);
        if (!albumLink) return undefined;
        return (
            <button
                type="button"
                className="blossom-wall-tile-link"
                data-blossom-link="album"
                onClick={event => {
                    event.stopPropagation();
                    if (leavingRef.current) return;
                    pushOver(() => onOpenAlbum(albumLink.targetId, { ...albumLink.album }, song));
                }}
                onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.stopPropagation();
                    }
                }}
            >
                {albumLabel}
            </button>
        );
    }, [onOpenAlbum, pushOver, view.displayTracks]);

    const state: BlossomDetailWallState = isLoading
        ? 'loading'
        : cards.length > 0
            ? 'wall'
            : 'empty';

    const subtitle = view.displayTracks.length > 0
        ? `${view.displayTracks.length} ${t('playlist.tracks')}`
        : undefined;

    return (
        <div
            className="fixed inset-0 z-50 flex h-full w-full flex-col overflow-hidden font-sans"
            data-blossom-home
            data-blossom-collection
            data-daylight={isDaylight || undefined}
            data-detail-open
            data-ponder-page-scope="none"
        >
            <BlossomDetailView
                title={displayTitle}
                subtitle={subtitle}
                state={state}
                emptyMessage={snapshot?.error || t('home.loadingLibrary')}
                items={cards}
                onSelectItem={handleSelectTrack}
                onBack={handleBack}
                theme={theme}
                isDaylight={isDaylight}
                isInteractive={isInteractive && !leaving && !pushing}
                exiting={leaving}
                receded={pushing}
                exitOrder="center-to-edge"
                enterDelayOffset={0.08}
                sessionKey={sessionKey}
                renderTileSub={renderTileSub}
                renderTileDesc={renderTileDesc}
            />
        </div>
    );
};

export default BlossomCollection;
