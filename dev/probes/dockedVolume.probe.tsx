import React from 'react';
import { motionValue } from 'framer-motion';
import DockedPlayerBar from '../../src/components/docked-player/DockedPlayerBar';
import type { SlotContextFromApp } from '../../src/components/FloatingPlayerControls';
import { PlayerState } from '../../src/types';
import { useBottomDockStore } from '../../src/stores/useBottomDockStore';
import { useAudioSettingsStore } from '../../src/stores/useAudioSettingsStore';
import type { ProbeDefinition } from './definition';
// dev/probes/dockedVolume.probe.tsx
// 停靠栏音量按钮：非触控 hover 弹玻璃浮层 + 单击静音；触控非紧凑档点一下弹窗，紧凑档双击静音。

const currentTime = motionValue(42);
const noop = () => undefined;

const slotContext: SlotContextFromApp = {
    onShuffle: noop,
    canShuffle: false,
    onLike: noop,
    isLiked: false,
    likeDisabled: false,
    invokeCommandById: noop,
    canInvokeCommandById: () => false,
};

const DockedVolumeProbe: React.FC = () => {
    const volume = useAudioSettingsStore(state => state.volume);
    return (
    <div className="relative h-screen w-screen">
        <span data-testid="probe-volume">{volume}</span>
        <button
            type="button"
            data-testid="set-compact"
            onClick={() => useBottomDockStore.getState().setLayout('compact')}
        >
            compact
        </button>
        <button
            type="button"
            data-testid="set-desktop"
            onClick={() => useBottomDockStore.getState().setLayout('desktop')}
        >
            desktop
        </button>
        <DockedPlayerBar
            playerState={PlayerState.PLAYING}
            currentTime={currentTime}
            duration={180}
            canTogglePlay
            loopMode="off"
            onSeek={noop}
            onTogglePlay={noop}
            onToggleLoop={noop}
            isDaylight={false}
            slotPrimary="loop"
            slotSecondary="like"
            slotContext={slotContext}
        />
    </div>
);

const definition: ProbeDefinition = {
    id: 'dockedVolume',
    title: '停靠栏 · 音量弹窗',
    description: '液态玻璃音量浮层；hover 弹出、单击静音、触控双击切档。',
    Component: DockedVolumeProbe,
};

export default definition;
