import { useCallback, useEffect, useState } from 'react';
import type { MiniModePromptState } from './miniModePromptState';

// src/components/app/mini-mode/useMiniModePrompt.ts
// 主进程在窗口矮到 600 以下松手时（或迷你档里往外拉时）把窗口缩成 600×200 并要一页提示；
// 这里读那一页要不要画，以及把用户的回答交回去。浏览器里没有这些通道，一直是 null。

const miniModeApi = () => (typeof window === 'undefined' ? undefined : window.electron);

/** 现在要画的提示页；没有主进程（浏览器、OBS 页面）时是 null。 */
export const useMiniModePrompt = (): MiniModePromptState => {
    const [prompt, setPrompt] = useState<MiniModePromptState>(null);

    useEffect(() => {
        const api = miniModeApi();
        if (!api?.getMiniModePrompt) return;
        let cancelled = false;
        // 先挂订阅再问一次现值：主进程在这两步之间改了状态也不会漏掉。
        const unsubscribe = api.onMiniModePromptChanged?.(next => {
            if (!cancelled) setPrompt(next ?? null);
        });
        void api.getMiniModePrompt().then(next => {
            if (!cancelled) setPrompt(next ?? null);
        });
        return () => {
            cancelled = true;
            unsubscribe?.();
        };
    }, []);

    return prompt;
};

/** 回答提示页：true 是「是」（进 / 退出迷你播放器）。 */
export const useMiniModeAnswer = (): ((accept: boolean) => void) => useCallback((accept: boolean) => {
    void miniModeApi()?.answerMiniModePrompt?.(accept);
}, []);
