import { useCallback, useEffect, useRef, useState } from 'react';
import { clearBlossomPushedOver, markBlossomPushedOver } from './blossomSessionMemory';

// src/library/suites/blossom/useBlossomPushOver.ts
// 拼贴页压入更深一层（歌曲拼贴 → 歌手页 / 专辑页，歌手页 → 专辑页）之前的让位动画：
// 先让本层磁贴由中心向外围放大淡出（BlossomDetailView 的 receded 态，与一级拼贴让位给二级拼贴同一套），
// 过一小段再真正调用宿主的压栈，新一层的入场接力在它之后。压栈异步失败（目录引用解析不出）时，
// 本层没被卸载，超时后自动复位，不会停在透明态。

const PUSH_OVER_DELAY_MS = 200;
const PUSH_OVER_RESET_MS = 1600;

export const useBlossomPushOver = (sessionKey: string | undefined, calm: boolean) => {
    const [pushing, setPushing] = useState(false);
    const pushingRef = useRef(false);
    const delayTimerRef = useRef<number | null>(null);
    const resetTimerRef = useRef<number | null>(null);

    const clearTimers = useCallback(() => {
        if (delayTimerRef.current !== null) window.clearTimeout(delayTimerRef.current);
        if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
        delayTimerRef.current = null;
        resetTimerRef.current = null;
    }, []);

    const reset = useCallback(() => {
        clearTimers();
        pushingRef.current = false;
        setPushing(false);
        if (sessionKey) clearBlossomPushedOver(sessionKey);
    }, [clearTimers, sessionKey]);

    useEffect(() => clearTimers, [clearTimers]);

    // 换了一层（实例被同 key 复用或会话键变化）时复位，避免残留的让位态。
    useEffect(() => {
        if (pushingRef.current) reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在会话键变化时复位，reset 随 sessionKey 变化无需重复触发
    }, [sessionKey]);

    const pushOver = useCallback((open: () => void) => {
        if (pushingRef.current) return;
        if (calm) {
            if (sessionKey) markBlossomPushedOver(sessionKey);
            open();
            return;
        }
        pushingRef.current = true;
        setPushing(true);
        if (sessionKey) markBlossomPushedOver(sessionKey);
        delayTimerRef.current = window.setTimeout(() => {
            delayTimerRef.current = null;
            open();
        }, PUSH_OVER_DELAY_MS);
        resetTimerRef.current = window.setTimeout(() => {
            resetTimerRef.current = null;
            reset();
        }, PUSH_OVER_RESET_MS);
    }, [calm, reset, sessionKey]);

    return { pushing, pushOver };
};
