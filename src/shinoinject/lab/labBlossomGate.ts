import { getStoredBoolean } from '../../stores/storagePrimitives';

// src/shinoinject/lab/labBlossomGate.ts
// 「资料库页面绽放样式」实验开关的非 React 读取口：suite 注册与选择都只想知道开关当前是开是关。

export const LAB_BLOSSOM_LIBRARY_KEY = 'shino_lab_blossom_library';

/** 默认关闭：实验室里的实验一律由用户自己打开。 */
export const isLabBlossomLibraryEnabled = (): boolean => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
    return getStoredBoolean(LAB_BLOSSOM_LIBRARY_KEY, false);
};

/** 开关切换时派发：设置项与命令面板的 suite 选项要跟着刷新。 */
export const LAB_BLOSSOM_GATE_CHANGED_EVENT = 'folia-lab-blossom-gate-changed';

export const notifyLabBlossomGateChanged = (): void => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(LAB_BLOSSOM_GATE_CHANGED_EVENT));
};
