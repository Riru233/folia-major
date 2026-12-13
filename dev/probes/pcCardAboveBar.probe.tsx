import React from 'react';
import { motionValue } from 'framer-motion';
import FloatingPlayerControls from '../../src/components/FloatingPlayerControls';
import NowPlayingToast from '../../src/components/app/overlays/NowPlayingToast';
import { PlayerState } from '../../src/types';
import { usePlayerChromeSettingsStore } from '../../src/stores/usePlayerChromeSettingsStore';
import { useDeviceSimulationStore } from '../../src/stores/useDeviceSimulationStore';
import type { ProbeDefinition } from './definition';
// dev/probes/pcCardAboveBar.probe.tsx
// PC 端窗口缩窄时卡片贴在桌面宽屏胶囊正上方；这里直接挂真组件，量间距和弹性腾位。

const currentTime = motionValue(42);

const PcCardAboveBarProbe: React.FC = () => {
    const pinned = usePlayerChromeSettingsStore(state => state.playerBarPinned);
    const togglePinned = usePlayerChromeSettingsStore(state => state.handleTogglePlayerBarPinned);

    React.useEffect(() => {
        const device = useDeviceSimulationStore.getState().device;
        if (device === 'off') useDeviceSimulationStore.getState().toggleDevice('pc');
    }, []);

    return (
        <div className="relative h-screen bg-zinc-900">
            <button
                type="button"
                data-probe-action="toggle-pinned"
                className="absolute left-4 top-4 z-[80]"
                onClick={() => togglePinned(!pinned)}
            >
                toggle pinned
            </button>
            <FloatingPlayerControls
                currentSong={{ name: 'Probe Song' }}
                playerState={PlayerState.PLAYING}
                currentTime={currentTime}
                duration={200}
                loopMode="all"
                currentView="player"
                audioSrc="probe://audio"
                canTogglePlay
                lyrics={null}
                onSeek={() => { }}
                onTogglePlay={() => { }}
                onToggleLoop={() => { }}
                onNavigateToPlayer={() => { }}
                onCommitBottomBarOffset={() => { }}
                isDaylight={false}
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
            <NowPlayingToast
                song={{ title: 'Probe Song', artist: 'Probe Artist', coverUrl: null }}
                trackKey="probe-track"
                isDaylight={false}
                mode="always"
                position={null}
                aboveBar
            />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'pcCardAboveBar',
    title: 'PC 窄窗口 · 卡片贴胶囊上方',
    description: '窗口缩到紧凑宽度时，单行卡片贴在桌面宽屏胶囊正上方，胶囊展开时弹性上移。',
    Component: PcCardAboveBarProbe,
};

export default definition;
