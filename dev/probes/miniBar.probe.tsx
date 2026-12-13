import React, { useEffect, useState } from 'react';
import { useBottomLayoutTracking } from '../../src/hooks/useBottomLayoutTracking';
import { useEffectivePlayerBarStyle } from '../../src/hooks/useEffectivePlayerBarStyle';
import { useIsMiniLayout } from '../../src/stores/useBottomDockStore';
import { usePlayerChromeSettingsStore } from '../../src/stores/usePlayerChromeSettingsStore';
import type { ProbeDefinition } from './definition';
// dev/probes/miniBar.probe.tsx
// 迷你档（窗口高度 < 600）把底部播放器强制成停靠栏；把「设置里存的样式」和「实际生效的样式」并排打出来，
// 方便在真实浏览器里验证矮窗口下浮动外观不生效、回到正常高度又自动恢复。

const MiniBarProbe: React.FC = () => {
    // 真实入口在主窗口的覆盖层上；探针也要挂，否则 store 里的档位没人更新。
    useBottomLayoutTracking();
    const effectiveStyle = useEffectivePlayerBarStyle();
    const storedStyle = usePlayerChromeSettingsStore(state => state.playerBarStyle);
    const isMini = useIsMiniLayout();
    const [height, setHeight] = useState(() => window.innerHeight);

    useEffect(() => {
        const onResize = () => setHeight(window.innerHeight);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    return (
        <div className="relative flex h-screen w-screen flex-col items-start gap-2 p-4 text-sm">
            <span data-testid="probe-effective">{effectiveStyle}</span>
            <span data-testid="probe-stored">{storedStyle}</span>
            <span data-testid="probe-mini">{isMini ? 'mini' : 'regular'}</span>
            <span data-testid="probe-height">{height}</span>
            <div className="flex gap-2">
                <button
                    type="button"
                    data-testid="set-floating"
                    onClick={() => usePlayerChromeSettingsStore.getState().handleSetPlayerBarStyle('floating')}
                >
                    floating
                </button>
                <button
                    type="button"
                    data-testid="set-docked"
                    onClick={() => usePlayerChromeSettingsStore.getState().handleSetPlayerBarStyle('docked')}
                >
                    docked
                </button>
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'miniBar',
    title: '迷你档 · 强制停靠栏',
    description: '窗口高度 < 600 时实际外观强制为 docked，外观设置本身不变；回到 630 以上恢复。',
    Component: MiniBarProbe,
};

export default definition;
