import React from 'react';
import { useTranslation } from 'react-i18next';
import MiniModePrompt from './MiniModePrompt';
import { useMiniModePrompt } from './useMiniModePrompt';
import { useMiniModeDragState } from './useMiniModeDragState';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { useIsMiniModePreview } from '../../../stores/useBottomDockStore';
import './miniMode.css';

// src/components/app/mini-mode/MiniModePromptHost.tsx
// 提示页要不要画由主进程说，日夜色从主题设置读，所以挂上就够，不用调用方传东西。

const MiniModePromptHost: React.FC = () => {
    const { t } = useTranslation();
    const prompt = useMiniModePrompt();
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const preview = useIsMiniModePreview();
    const dragState = useMiniModeDragState();
    const hintKey = !prompt && dragState
        ? (dragState === 'enter' ? 'miniMode.releaseToEnter' : 'miniMode.releaseToFull')
        : null;
    return (
        <>
            <div
                className="mini-mode-mask"
                data-mini-preview={preview && !prompt && !dragState ? 'true' : undefined}
                data-mini-prompt={prompt ? 'true' : undefined}
                data-mini-drag={dragState ?? undefined}
                aria-hidden={hintKey ? undefined : 'true'}
            >
                {hintKey && <span className="mini-mode-mask-hint" role="status">{t(hintKey)}</span>}
            </div>
            {prompt && <MiniModePrompt prompt={prompt} isDaylight={isDaylight} />}
        </>
    );
};

export default MiniModePromptHost;
