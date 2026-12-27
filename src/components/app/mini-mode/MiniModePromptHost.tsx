import React from 'react';
import MiniModePrompt from './MiniModePrompt';
import { useMiniModePrompt } from './useMiniModePrompt';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { useIsMiniLayout, useIsMiniModePreview } from '../../../stores/useBottomDockStore';
import './miniMode.css';

// src/components/app/mini-mode/MiniModePromptHost.tsx
// 提示页要不要画由主进程说，日夜色从主题设置读，所以挂上就够，不用调用方传东西。

const MiniModePromptHost: React.FC = () => {
    const prompt = useMiniModePrompt();
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const isMini = useIsMiniLayout();
    const preview = useIsMiniModePreview();
    return (
        <>
            <div
                className="mini-mode-mask"
                data-mini-visible={isMini && (!preview || Boolean(prompt)) ? 'true' : undefined}
                aria-hidden="true"
            />
            {prompt && <MiniModePrompt prompt={prompt} isDaylight={isDaylight} />}
        </>
    );
};

export default MiniModePromptHost;
