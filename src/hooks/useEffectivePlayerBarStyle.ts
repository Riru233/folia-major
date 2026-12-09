import { usePlayerChromeSettingsStore, type PlayerBarStyle } from '../stores/usePlayerChromeSettingsStore';
import { useIsMiniLayout } from '../stores/useBottomDockStore';

// src/hooks/useEffectivePlayerBarStyle.ts
// 实际生效的底部播放器外观：迷你档（窗口高度太矮）里浮动胶囊放不下，强制换成贴底通栏的停靠栏，
// 外观设置本身不改——窗口回到正常高度后，用户选的浮动样式自动恢复。

export const useEffectivePlayerBarStyle = (): PlayerBarStyle => {
    const playerBarStyle = usePlayerChromeSettingsStore(state => state.playerBarStyle);
    const isMini = useIsMiniLayout();
    return isMini ? 'docked' : playerBarStyle;
};
