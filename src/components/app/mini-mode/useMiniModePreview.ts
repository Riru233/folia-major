import { useEffect } from 'react';
import { useBottomDockStore } from '../../../stores/useBottomDockStore';

// src/components/app/mini-mode/useMiniModePreview.ts
// 主进程是迷你播放器预览档的真相：这里读初值、跟变化，并把点击切换交回去。

const miniModeApi = () => (typeof window === 'undefined' ? undefined : window.electron);

export const useMiniModePreviewSync = (): void => {
    useEffect(() => {
        const api = miniModeApi();
        if (!api?.getMiniModePreview) return;
        let cancelled = false;
        const setPreview = useBottomDockStore.getState().setMiniPreview;
        const unsubscribe = api.onMiniModePreviewChanged?.((next) => {
            if (!cancelled) setPreview(next === true);
        });
        void api.getMiniModePreview().then((next) => {
            if (!cancelled) setPreview(next === true);
        });
        return () => {
            cancelled = true;
            unsubscribe?.();
        };
    }, []);
};

export const setMiniModePreview = (active: boolean): void => {
    const api = miniModeApi();
    if (!api?.setMiniModePreview) return;
    const store = useBottomDockStore.getState();
    store.setMiniPreview(active);
    void api.setMiniModePreview(active).then((accepted) => {
        if (!accepted) useBottomDockStore.getState().setMiniPreview(!active);
    });
};
