import { collectionKey } from '../core/collection/collectionIdentity';
import { useLibrarySuiteStore } from '../core/suite/useLibrarySuiteStore';
import type { LibrarySuiteId } from '../core/suite/suite.contract';
import { getActiveGridViewCollection, useCollectionNavigationStore } from '../../stores/useCollectionNavigationStore';
import { listLibrarySuites, resolveActiveLibrarySuiteId } from '../registry';
import { switchLibrarySuite } from './switchLibrarySuite';
import { isSuiteGatedOff, resolveUserVisibleSuiteId } from './librarySuiteGate';
import { isLabBlossomLibraryEnabled, LAB_BLOSSOM_GATE_CHANGED_EVENT } from '../../shinoinject/lab/labBlossomGate';
import { useShinoLabStore } from '../../shinoinject/lab/useShinoLabStore';

// src/library/app/librarySuiteChoice.ts
// 正式设置项（界面设置的「资料库界面」与命令面板的 picker）用的 suite 选择入口：从集合导航快照算出当前会话 key，
// 再走与 DEV 浮层同一条 switchLibrarySuite。展示「当前 suite」一律用实际生效的那套（store 的值可能不可用）。

/** 首页上切 suite 时交给 switchLibrarySuite 的会话 key（首页没有集合浏览会话，冲刷什么都不做）。 */
export const LIBRARY_HOME_SESSION_KEY = 'home';

/**
 * 当前的浏览会话 key：导航栈顶那一层的 collectionKey（集合页与歌手页都是），在首页时是 LIBRARY_HOME_SESSION_KEY。
 * 与集合宿主交给 DEV 浮层的 key 同一个算法（栈顶 → collectionKey）。
 */
export const resolveCurrentLibrarySessionKey = (): string => {
    const active = getActiveGridViewCollection(useCollectionNavigationStore.getState().snapshot);
    return active ? collectionKey(active) : LIBRARY_HOME_SESSION_KEY;
};

/** 用户在设置或命令面板里选了一套 suite。 */
export const chooseLibrarySuite = (suiteId: LibrarySuiteId): void => {
    switchLibrarySuite(resolveCurrentLibrarySessionKey(), suiteId);
};

export type LibrarySuiteOption = { id: LibrarySuiteId; labelKey: string };

// 已发布的 suite 在构建时就定了；实验性绽放样式按实验室开关动态进出这份列表。
// 测试阶段的 suite（manifest 的 preview）留在 registry 里让 DEV 浮层与构建变量照常选得到，但不进列表。
const PUBLISHED_SUITE_OPTIONS: readonly LibrarySuiteOption[] = Object.freeze(
    listLibrarySuites()
        .filter(suite => suite.preview !== true)
        .map(suite => ({ id: suite.id, labelKey: suite.labelKey })),
);

/** 设置项与命令面板列出的选项：已发布的 suite（默认 suite 在最前）。 */
export const listLibrarySuiteOptions = (): readonly LibrarySuiteOption[] => (
    isLabBlossomLibraryEnabled()
        ? PUBLISHED_SUITE_OPTIONS
        : PUBLISHED_SUITE_OPTIONS.filter(option => !isSuiteGatedOff(option.id))
);

/**
 * 设置项与命令面板有没有得选：看列出来的选项，不看 registry 的可用套数——只剩 grid 与一套测试中的 suite 时
 * 用户没得选，设置节不该出现。
 */
export const hasSelectableLibrarySuite = (): boolean => listLibrarySuiteOptions().length > 1;

/**
 * 首启引导第一页只问这两套：网格（经典）与 bravais（无限），顺序固定。TUI 这类开发用 suite 即使在这个构建里
 * 可用也不出现——引导是给第一次打开的人看的，设置页与命令面板照旧列出全部可用的 suite。
 */
export const ONBOARDING_LIBRARY_SUITE_IDS: readonly LibrarySuiteId[] = Object.freeze(['grid', 'bravais']);

/** 从可用的 suite 里挑出引导要问的那几套（按 ONBOARDING_LIBRARY_SUITE_IDS 的顺序）。 */
export const pickOnboardingLibrarySuiteIds = (available: readonly LibrarySuiteId[]): readonly LibrarySuiteId[] => (
    ONBOARDING_LIBRARY_SUITE_IDS.filter(id => available.includes(id))
);

const ONBOARDING_SUITE_IDS = Object.freeze(pickOnboardingLibrarySuiteIds(PUBLISHED_SUITE_OPTIONS.map(option => option.id)));

/** 首启引导第一页的选项。 */
export const listOnboardingLibrarySuiteIds = (): readonly LibrarySuiteId[] => ONBOARDING_SUITE_IDS;

/** 两套都可用时首启引导才有「选资料库界面」那一页；否则只剩「播放后进入的视图」一页。 */
export const hasOnboardingLibrarySuiteChoice = (): boolean => ONBOARDING_SUITE_IDS.length > 1;

/**
 * 首启提问的「资料库界面」那一页关掉时调用：把此刻实际生效的 suite 记成用户的选择（写入存储）。没点卡片直接确认也算
 * 选了——之后改初始选择（LIBRARY_SUITE_INITIAL_CHOICE）不会再把这些人带走。生效的就是它，画面不变，不走切换。
 */
export const confirmOnboardingLibrarySuite = (): void => {
    const store = useLibrarySuiteStore.getState();
    store.setSuite(resolveUserVisibleSuiteId(store.suite));
};

/**
 * 首页这套 suite 是不是一面墙（bravais）：墙与 Lattice 是同一类界面，左下角的正在播放卡片在墙上与在 Lattice 上一样常在，
 * 不看「在首页显示」开关（那个开关管网格 / TUI 的首页）。
 */
export const isWallLibrarySuite = (suiteId: LibrarySuiteId): boolean => suiteId === 'bravais';

/** 此刻实际生效的 suite（非响应式，命令面板用）。 */
export const getActiveLibrarySuiteId = (): LibrarySuiteId => (
    resolveUserVisibleSuiteId(useLibrarySuiteStore.getState().suite)
);

/** 实际生效的 suite（响应式，设置项与 DEV 浮层用）。 */
export const useActiveLibrarySuiteId = (): LibrarySuiteId => {
    const suite = useLibrarySuiteStore(state => state.suite);
    useShinoLabStore(state => state.blossomLibraryEnabled);
    return resolveUserVisibleSuiteId(suite);
};

// 关掉绽放样式实验时，如果正停在 Blossom 上，立刻回退到网格。
if (typeof window !== 'undefined') {
    window.addEventListener(LAB_BLOSSOM_GATE_CHANGED_EVENT, () => {
        if (!isLabBlossomLibraryEnabled() && useLibrarySuiteStore.getState().suite === 'blossom') {
            switchLibrarySuite(resolveCurrentLibrarySessionKey(), 'grid');
        }
    });
}
