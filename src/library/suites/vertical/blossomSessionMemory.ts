import type { QueueInstance } from '../../../components/wall/layout';

// src/library/suites/vertical/blossomSessionMemory.ts
// Blossom（绽放）样式的会话记忆：跨播放页往返保留一级详情页展开态，以及各级拼贴墙面的相机位置与选中磁贴。

export type BlossomWallMemory = {
    x: number;
    y: number;
    focusedInstance: QueueInstance | null;
};

let detailOpenMemory = false;
const wallMemories = new Map<string, BlossomWallMemory>();

export const getBlossomDetailOpen = (): boolean => detailOpenMemory;

export const setBlossomDetailOpen = (open: boolean): void => {
    detailOpenMemory = open;
};

export const getBlossomWallMemory = (sessionKey: string): BlossomWallMemory | undefined => (
    wallMemories.get(sessionKey)
);

export const saveBlossomWallMemory = (sessionKey: string, patch: Partial<BlossomWallMemory>): void => {
    const prev = wallMemories.get(sessionKey);
    wallMemories.set(sessionKey, {
        x: patch.x ?? prev?.x ?? 34,
        y: patch.y ?? prev?.y ?? 80,
        focusedInstance: patch.focusedInstance !== undefined ? patch.focusedInstance : (prev?.focusedInstance ?? null),
    });
};

export const forgetBlossomWallMemory = (sessionKey: string): void => {
    wallMemories.delete(sessionKey);
};
