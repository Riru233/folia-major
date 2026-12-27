import { useEffect, useState } from 'react';

// src/components/app/mini-mode/useMiniModeDragState.ts
// 主进程拖拽阶段机在拖动进行态里报的状态：完整→迷你是 enter，迷你→完整是 leave；其余为 null。

export type MiniModeDragState = 'enter' | 'leave' | null;

const miniModeApi = () => (typeof window === 'undefined' ? undefined : window.electron);

export const useMiniModeDragState = (): MiniModeDragState => {
    const [state, setState] = useState<MiniModeDragState>(null);
    useEffect(() => {
        const api = miniModeApi();
        if (!api?.getMiniModeDragState) return;
        let cancelled = false;
        const unsubscribe = api.onMiniModeDragStateChanged?.((next) => {
            if (!cancelled) setState(next ?? null);
        });
        void api.getMiniModeDragState().then((next) => {
            if (!cancelled) setState(next ?? null);
        });
        return () => {
            cancelled = true;
            unsubscribe?.();
        };
    }, []);
    return state;
};
