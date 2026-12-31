import { isLabBlossomLibraryEnabled } from '../../shinoinject/lab/labBlossomGate';
import { resolveActiveLibrarySuiteId } from '../registry';
import type { LibrarySuiteId } from '../core/suite/suite.contract';

// src/library/app/librarySuiteGate.ts
// 实验性 suite 的门控：绽放样式只在实验室开关打开时可供选择；关掉时无论用户存过什么，生效的都是网格。

export const isSuiteGatedOff = (suiteId: string): boolean => (
    suiteId === 'blossom' && !isLabBlossomLibraryEnabled()
);

export const resolveUserVisibleSuiteId = (suiteId: string): LibrarySuiteId => {
    const active = resolveActiveLibrarySuiteId(suiteId);
    return isSuiteGatedOff(active) ? 'grid' : active;
};
