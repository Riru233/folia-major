import type { QueueInstance } from '../../../components/wall/layout';

// src/library/suites/blossom/blossomSessionMemory.ts
// Blossom（绽放）样式的会话记忆：跨播放页往返保留一级详情页展开态，以及各级拼贴墙面的相机位置与选中磁贴。

export type BlossomWallMemory = {
    x: number;
    y: number;
    focusedInstance: QueueInstance | null;
};

let detailOpenMemory = false;
let leftHomeForOtherView = false;
let hasEnteredHomeOnce = false;
const wallMemories = new Map<string, BlossomWallMemory>();

export const hasBlossomBooted = (): boolean => hasEnteredHomeOnce;

export const markBlossomBooted = (): void => {
    hasEnteredHomeOnce = true;
};

export const getBlossomDetailOpen = (): boolean => detailOpenMemory;

export const setBlossomDetailOpen = (open: boolean): void => {
    detailOpenMemory = open;
};

export const markBlossomLeftHome = (): void => {
    leftHomeForOtherView = true;
};

export const wasBlossomLeftHome = (): boolean => leftHomeForOtherView;

export const clearBlossomLeftHome = (): void => {
    leftHomeForOtherView = false;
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

// 这一层被更深一层压住（歌曲拼贴 ↔ 歌手页 / 专辑页）：压住的层会被宿主卸载，返回时重新挂载；
// 带着标记的层恢复相机与选中磁贴，但仍播放由中心向外围的入场动画。
const pushedOverKeys = new Set<string>();

export const markBlossomPushedOver = (sessionKey: string): void => {
    pushedOverKeys.add(sessionKey);
};

export const wasBlossomPushedOver = (sessionKey: string): boolean => pushedOverKeys.has(sessionKey);

export const clearBlossomPushedOver = (sessionKey: string): void => {
    pushedOverKeys.delete(sessionKey);
};

export const forgetBlossomWallMemory = (sessionKey: string): void => {
    pushedOverKeys.delete(sessionKey);
    wallMemories.delete(sessionKey);
};
