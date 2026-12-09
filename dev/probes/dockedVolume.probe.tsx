import React from 'react';
import { motionValue } from 'framer-motion';
import DockedPlayerBar from '../../src/components/docked-player/DockedPlayerBar';
import type { SlotContextFromApp } from '../../src/components/FloatingPlayerControls';
import { PlayerState } from '../../src/types';
import { useBottomDockStore } from '../../src/stores/useBottomDockStore';
import { useAudioSettingsStore } from '../../src/stores/useAudioSettingsStore';
import type { ProbeDefinition } from './definition';
// dev/probes/dockedVolume.probe.tsx
// 停靠栏音量按钮：非紧凑档原样保留；紧凑档鼠标/笔 hover 出玻璃浮层 + 单击静音，
// 触控短点出浮层、双击切静音。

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
    const layout = useBottomDockStore(state => state.layout);
    return (
        <div className="relative h-screen w-screen">
            <span data-testid="probe-volume">{volume}</span>
            <span data-testid="probe-layout">{layout}</span>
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
};

const definition: ProbeDefinition = {
    id: 'dockedVolume',
    title: '停靠栏 · 音量弹窗',
    description: '非紧凑档原样；紧凑档 hover 出液态玻璃浮层、单击静音、触控双击切档。',
    Component: DockedVolumeProbe,
};

export default definition;
