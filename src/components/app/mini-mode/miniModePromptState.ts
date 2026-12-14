// src/components/app/mini-mode/miniModePromptState.ts
// 迷你播放器的两种提示，由主进程（electron/miniModeWindow.cjs）决定现在问哪一种。
// 文件名带 State 是为了和组件 MiniModePrompt.tsx 分开：Windows 上两者只差大小写，TypeScript 认不出。

/** 'enter'：窗口矮到 600 以下松手了，问要不要缩成迷你播放器；'exit'：迷你档里往外拉，问要不要出来。 */
export type MiniModePrompt = 'enter' | 'exit';

/** 现在要画的提示页；null 是不用画。 */
export type MiniModePromptState = MiniModePrompt | null;
