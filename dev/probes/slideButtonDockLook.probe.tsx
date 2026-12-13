import React from 'react';
import { motionValue } from 'framer-motion';
import DockedPlayerBar from '../../src/components/docked-player/DockedPlayerBar';
import { GridListSearchButton } from '../../src/components/shared/GridListSearchButton';
import { GridLocateButton } from '../../src/components/app/playing-song-locator/GridLocateButton';
import { WallToolsSurface } from '../../src/components/wall/WallToolsButton';
import { PlayerState } from '../../src/types';
import { usePlaybackStore } from '../../src/stores/usePlaybackStore';
import { usePlayerChromeSettingsStore } from '../../src/stores/usePlayerChromeSettingsStore';
import type { ProbeDefinition } from './definition';

// dev/probes/slideButtonDockLook.probe.tsx
// 「停靠」播放器样式下，贴着底边那几颗按钮站在哪里：真实 DockedPlayerBar + 网格的 GridListSearchButton +
// 墙面的 WallToolsSurface（没有 dock，就地渲染）。两颗按钮都该整颗落在栏的上沿之上（栏高 94 + 12 的缝）；
// 网格那颗的底距从基线 32 抬到 106，墙面那颗（连同上方的面板）直接站到 106。
// 下面是彩色的海报墙充当内容，方便看有没有被栏压住。

const currentTime = motionValue(83);

const seedSong = () => {
    usePlayerChromeSettingsStore.getState().handleSetPlayerBarStyle('docked');
    usePlaybackStore.getState().setCurrentSong({
        id: 'probe-dock-look-song',
        name: 'Dock look probe',
        ar: [{ id: 'probe-artist', name: 'Probe Artist' }],
        al: { id: 'probe-album', name: 'Probe Album', picUrl: 'https://p1.music.126.net/probe.jpg' },
        dt: 214000,
    } as never);
};

const SlideButtonDockLookProbe: React.FC = () => {
    React.useMemo(seedSong, []);

    return (
        <div className="relative h-screen overflow-hidden bg-zinc-900" data-probe-host>
            <div className="grid h-full grid-cols-6 gap-2 p-3 opacity-90">
                {Array.from({ length: 48 }, (_, index) => (
                    <div
                        key={index}
                        className="rounded-lg"
                        style={{ background: `hsl(${(index * 37) % 360} 62% ${46 + (index % 3) * 8}%)` }}
                    />
                ))}
            </div>

            {/* 墙面那颗（就地渲染，没有 dock）：按钮、面板与浮岛一起抬。往左让开网格那颗，两颗都看得见。 */}
            <div className="absolute bottom-0 right-[104px]">
                <WallToolsSurface
                    idPrefix="probe-wall"
                    label="墙面工具"
                    isDaylight={false}
                    entries={[]}
                    help={<li>探针</li>}
                />
            </div>

            <GridListSearchButton
                isDaylight={false}
                accentColor="var(--text-accent)"
                listTitle="打开列表"
                searchTitle="搜索"
                onOpenList={() => { }}
                above={<GridLocateButton isDaylight={false} accentColor="#7dd3fc" isHere isSeeking={false} title="定位正在播放的歌曲" onLocate={() => { }} />}
            />

            <DockedPlayerBar
                playerState={PlayerState.PLAYING}
                currentTime={currentTime}
                duration={214}
                canTogglePlay
                loopMode="all"
                onSeek={() => { }}
                onTogglePlay={() => { }}
                onToggleLoop={() => { }}
                isDaylight={false}
                showReturnToPlayer={false}
                onReturnToPlayer={() => { }}
                isPlayerView
                trackNavigation={{
                    currentTrackKey: 'probe-dock-look-song',
                    onPrev: () => { },
                    onNext: () => { },
                    canPrev: true,
                    canNext: true,
                    prevTitle: 'Previous Song',
                    nextTitle: 'Next Song',
                    prevLabel: 'Previous track',
                    nextLabel: 'Next track',
                }}
                slotPrimary="loop"
                slotSecondary="lyrics-timeline"
                slotContext={{
                    onShuffle: () => { },
                    canShuffle: true,
                    onLike: () => { },
                    isLiked: false,
                    likeDisabled: false,
                    invokeCommandById: () => { },
                    canInvokeCommandById: () => true,
                }}
            />
        </div>
    );
};

export default {
    id: 'slideButtonDockLook',
    title: 'SlideActionButton on the docked bar',
    description: '停靠播放器样式下贴着底边的两颗按钮（网格的列表/搜索、墙面的工具）是否整颗站在栏的上沿之上。',
    Component: SlideButtonDockLookProbe,
} satisfies ProbeDefinition;
