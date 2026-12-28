import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useGlass } from '@/shinoinject/useGlass';
import { useReducedMotionFor } from '../../hooks/useReducedMotionFor';
import { useSupportsFinePointer } from '../../hooks/useSupportsFinePointer';
import { usePonderStore } from '../../stores/usePonderStore';
import { filterPonderIndex, type PonderIndexFilter } from '../../utils/ponder/ponderIndexFilter';
import { Group, PageHeader } from '../modal/settings/kit';
import { SettingsKitThemeContext } from '../modal/settings/kit/kitTheme';
import SettingsSearchField from '../modal/settings/navigation/SettingsSearchField';
import { tabStops } from '../shared/Sheet';
import { tabTarget } from '../shared/sheetKeys';
import { ponderSwapMotion, ponderTransition } from './ponderMotion';
import { ponderTargetsByCategory } from './ponderRegistry';
import { ponderLayerTokens, ponderWindowTokens } from './ponderTheme';
import { PONDER_QUIET_CAP, PonderKeyCombo, ponderModifierLabel } from './PonderKeyCap';
import PonderLessonRow from './PonderLessonRow';
import type { Theme } from '../../types';

// src/components/ponder/PonderNavigationPage.tsx
// 思索的全部教程：一个和设置窗口同一家的窗口。左边是搜索框和筛选（全部、未看过、各个分类，
// 各带条数），右边按分类一组一张卡，每条教程一行。
//
// 它存在的理由是总览不能无限长。原先帮助页那颗按钮直接开一段六章的教程，于是
// 「Folia 大致怎么转」和「壁纸模式怎么用」被排在同一条线上 —— 想看后者得先看完前者。
// 拆开之后，总览只剩一章（Ctrl+G 就是它），具体那一条从这里挑。
//
// 每一行都挂 data-ponder-nav-target：悬停满 600ms 出提示、长按 G 进去，和在真实组件上
// 的操作完全一样；点一下直接进。这两条路由 resolveHoveredPonderTarget 统一认。
//
// 挂 data-folia-keyboard-window 是为了让底下的全局热键让路；思索的悬停提示不受影响 ——
// ponderHintGate 对「目标就在这个窗口内部」的情况是放行的，而这里正是那种情况。

type PonderNavigationPageProps = {
    theme?: Theme;
    isDaylight: boolean;
};

// 与设置弹窗同一套窗口外壳：压暗与薄雾、玻璃本体、正文各自一层做透明度，
// 谁也不当谁的 backdrop root，进出场只走 transform（见 SettingsModal.tsx）。
const SHELL_TRANSITION = { duration: 0.24, ease: 'easeOut' as const };
const SHADE_TRANSITION = { duration: 0.24, ease: [0.4, 0, 0.2, 1] as const };
const PANEL_MOTION = {
    initial: { transform: 'translateY(20px) scale(0.98)' },
    animate: { transform: 'translateY(0px) scale(1)' },
    exit: { transform: 'translateY(16px) scale(0.985)' },
};

const PonderNavigationPage: React.FC<PonderNavigationPageProps> = ({ theme, isDaylight }) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const isOpen = usePonderStore(state => state.isNavigationOpen);
    const closeNavigation = usePonderStore(state => state.closeNavigation);
    const openPonder = usePonderStore(state => state.openPonder);
    const seenIds = usePonderStore(state => state.seenTargetIds);
    const supportsFinePointer = useSupportsFinePointer();
    const [filter, setFilter] = React.useState<PonderIndexFilter>('all');
    const [query, setQuery] = React.useState('');
    const scrollRef = React.useRef<HTMLDivElement>(null);
    const panelRef = React.useRef<HTMLDivElement>(null);
    const pageHeadRef = React.useRef<HTMLDivElement>(null);
    const pageColumnRef = React.useRef<HTMLDivElement>(null);
    // 这一下鼠标是不是按下和松开都在窗口外面：在里面按下拖到外面松手、在外面按下拖到里面松手，
    // 都不算点了外面。
    const pressedOutsideRef = React.useRef(false);

    const groups = React.useMemo(
        () => ponderTargetsByCategory()
            .map(group => ({
                ...group,
                // 目标自己说此刻讲不讲得通（桌面端那一组在浏览器里就不该出现）。
                targets: group.targets.filter(target => target.isAvailable?.() !== false),
            }))
            .filter(group => group.targets.length > 0),
        // 只在打开时求值一次：isAvailable 读的是运行时环境，而它在这一屏开着的时候不会变。
        [isOpen],
    );
    const lessons = groups.flatMap(group => group.targets);
    const shown = filterPonderIndex(groups, {
        filter,
        query,
        seen: seenIds,
        // 搜的是屏幕上写着的那两行：标题和那一句话。
        textOf: target => `${t(target.titleKey)} ${target.summaryKey ? t(target.summaryKey, { mod: ponderModifierLabel }) : ''}`,
    });
    const filters: { id: PonderIndexFilter; label: string; count: number; divided?: boolean }[] = [
        { id: 'all', label: t('ponder.navigation.all'), count: lessons.length },
        { id: 'unseen', label: t('ponder.navigation.unseen'), count: lessons.filter(target => !seenIds.has(target.id)).length },
        ...groups.map((group, index) => ({
            id: group.category,
            label: t(`ponder.categories.${group.category}`),
            count: group.targets.length,
            divided: index === 0,
        })),
    ];
    const filterLabel = filters.find(entry => entry.id === filter)?.label ?? '';

    // 顶栏浮在正文上（不再是弹性布局里的一行），量出它的高度写进 --st-page-head，
    // 正文按这个高度留顶部留白，渐进模糊也跟着顶栏自带的那层走。
    React.useLayoutEffect(() => {
        const head = pageHeadRef.current;
        const column = pageColumnRef.current;
        if (!isOpen || !head || !column) return undefined;
        const measure = () => column.style.setProperty('--st-page-head', `${head.offsetHeight}px`);
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(head);
        return () => observer.disconnect();
    }, [isOpen]);

    // 开着的时候键盘归这个窗口，做法照 Sheet：焦点进来，落在窗口本身（落在搜索框上的话触屏会
    // 弹出键盘）；Tab 留在里面；Esc 关掉。关掉时搜索和筛选回到开头，焦点还给打开前拿着它的那个。
    // 教程开在上面时这个窗口还开着，不算关。
    React.useEffect(() => {
        if (!isOpen) {
            return undefined;
        }
        const panel = panelRef.current;
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (panel && !panel.contains(opener)) {
            panel.focus({ preventScroll: true });
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeNavigation();
                return;
            }
            // 教程开在上面时，Tab 是教程那一层的。
            if (event.key === 'Tab' && panel && !usePonderStore.getState().session) {
                const stops = tabStops(panel);
                const target = tabTarget(stops.length, stops.indexOf(document.activeElement as HTMLElement), event.shiftKey);
                if (stops.length === 0 || target !== null) {
                    event.preventDefault();
                    (target === null ? panel : stops[target]).focus();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            setFilter('all');
            setQuery('');
            // 打开前拿着焦点的那个还在页面里才还；焦点已经被放到别处就不动。
            const active = document.activeElement;
            if (opener?.isConnected && (!active || active === document.body || panel?.contains(active))) {
                opener.focus({ preventScroll: true });
            }
        };
    }, [isOpen, closeNavigation]);

    const selectFilter = (next: PonderIndexFilter) => {
        setFilter(next);
        setQuery('');
    };

    const handleQueryChange = (next: string) => {
        setQuery(next);
        // 搜索搜的是全部教程，不是当前这一类。
        if (next.trim() !== '') setFilter('all');
    };

    const kitTheme = React.useMemo(() => ({ isDaylight, theme }), [isDaylight, theme]);
    useGlass();

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    // 页面级 Ctrl+G 在这一屏上打开的是总览，不是底下那一页。
                    data-ponder-page-scope="help-page"
                    data-folia-keyboard-window="true"
                    data-testid="ponder-navigation"
                    className="fixed inset-0 z-[195] flex items-center justify-center px-4 py-8 sm:px-5 sm:py-12 [@media(max-height:600px)]:hidden"
                    style={ponderLayerTokens(isDaylight, theme)}
                    role="dialog"
                    aria-modal="true"
                    aria-label={t('ponder.navigation.title')}
                    onMouseDown={event => { pressedOutsideRef.current = event.target === event.currentTarget; }}
                    onMouseUp={event => {
                        if (event.target !== event.currentTarget) pressedOutsideRef.current = false;
                    }}
                    onClick={event => {
                        if (pressedOutsideRef.current && event.target === event.currentTarget) closeNavigation();
                    }}
                >
                    {/* 压暗层：单独一层、只做透明度，点击仍落到外层。 */}
                    <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{ backgroundColor: isDaylight ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.5)' }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={SHADE_TRANSITION}
                    />
                    {/* 窗口之下、遮罩之上单独一层薄雾，淡出时模糊渐渐退掉。 */}
                    <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{ backdropFilter: 'blur(5px)', WebkitBackdropFilter: 'blur(1px)' }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={SHADE_TRANSITION}
                    />
                    <motion.div {...PANEL_MOTION} transition={SHELL_TRANSITION} className="relative w-full md:w-[960px]">
                        {/* 窗口的流体玻璃本体：正文层的兄弟，不包在带 opacity 动画的祖先里。 */}
                        <motion.div
                            aria-hidden="true"
                            data-glass
                            data-glass-light
                            data-glass-strength="1.1"
                            data-glass-bend="20"
                            data-glass-blur="8"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={SHELL_TRANSITION}
                            className="pointer-events-none absolute inset-0 rounded-2xl"
                            style={{ backgroundColor: isDaylight ? 'rgba(255,255,255,0.52)' : 'rgba(22,22,25,0.52)' }}
                        />
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={SHELL_TRANSITION}
                            ref={panelRef}
                            tabIndex={-1}
                            className="st-window relative isolate z-10 flex h-[90vh] w-full flex-col overflow-hidden rounded-2xl text-[color:var(--st-t1)] shadow-[0_36px_90px_rgba(0,0,0,0.5)] md:grid md:h-[86vh] md:grid-cols-[232px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]"
                            // 窗口本身拿着焦点时不画焦点框。
                            style={{ outline: '1px solid rgba(35,35,35,0.28)', ...ponderWindowTokens(isDaylight, theme, calm) }}
                            onClick={event => event.stopPropagation()}
                        >
                            <SettingsKitThemeContext.Provider value={kitTheme}>
                                <aside className="flex min-h-0 shrink-0 flex-col border-b border-[var(--st-line)] px-3 pb-2 pt-3 md:border-b-0 md:border-r md:px-0 md:pb-2.5 md:pt-0">
                                    {/* 与设置弹窗同一颗液态玻璃搜索框。 */}
                                    <SettingsSearchField
                                        query={query}
                                        onQueryChange={handleQueryChange}
                                        onSubmitQuery={() => {}}
                                        placeholder={t('ponder.navigation.search')}
                                        className="shrink-0"
                                    />
                                    {/* 窄窗口下这一列排成一条能横向滑的带子。 */}
                                    <nav className="mt-2 flex min-h-0 gap-1 overflow-x-auto [scrollbar-width:none] md:mt-3 md:flex-1 md:flex-col md:gap-0 md:overflow-y-auto md:overflow-x-hidden md:px-2.5">
                                        {filters.map(entry => {
                                            const isActive = entry.id === filter;
                                            return (
                                                <React.Fragment key={entry.id}>
                                                    {entry.divided && <hr className="mx-2.5 my-2.5 hidden h-px shrink-0 border-0 bg-[var(--st-line)] md:block" />}
                                                    <button
                                                        type="button"
                                                        aria-current={isActive ? 'true' : undefined}
                                                        onClick={() => selectFilter(entry.id)}
                                                        className={`st-focus-inside pd-t-quick relative flex h-[34px] shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-[13px] transition-colors hover:text-[color:var(--st-t1)] md:w-full ${isActive ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t2)]'}`}
                                                    >
                                                        {isActive && (
                                                            // 选中的底色只有一块，换选时从上一项滑到这一项。
                                                            <motion.span
                                                                layoutId="ponder-index-filter"
                                                                transition={ponderTransition('move', calm, 'travel')}
                                                                className="absolute inset-0 rounded-lg bg-[var(--st-fill2)]"
                                                            />
                                                        )}
                                                        <span className="relative min-w-0 truncate">{entry.label}</span>
                                                        <span className="relative flex-none text-xs tabular-nums text-[color:var(--st-t3)]">{entry.count}</span>
                                                    </button>
                                                </React.Fragment>
                                            );
                                        })}
                                    </nav>
                                    {/* 两行键位只对有键盘和指针的人有用。 */}
                                    {supportsFinePointer && (
                                        <div className="hidden shrink-0 gap-2 border-t border-[var(--st-line)] px-2.5 pt-3 m-1 text-xs text-[color:var(--st-t2)] md:grid">
                                            <div className="flex items-center gap-2">
                                                <PonderKeyCombo combo="G" {...PONDER_QUIET_CAP} />
                                                {t('ponder.title')}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <PonderKeyCombo combo="Mod G" {...PONDER_QUIET_CAP} />
                                                {t('ponder.hintCapsulePage')}
                                            </div>
                                        </div>
                                    )}
                                </aside>
                                {/* 正文铺实底，顶栏浮在最上层，自带沉浸底色与渐进模糊。 */}
                                <div
                                    ref={pageColumnRef}
                                    className="relative min-h-0 min-w-0 flex-1"
                                    style={{ backgroundColor: isDaylight ? '#fff' : '#000' }}
                                >
                                    <div ref={pageHeadRef} className="pointer-events-none absolute inset-x-0 top-0 z-10">
                                        <div className="pointer-events-auto relative">
                                            <PageHeader
                                                title={t('ponder.title')}
                                                contents={[]}
                                                activeId={null}
                                                onSelect={() => {}}
                                                summary={filterLabel}
                                                closeLabel={t('ui.close')}
                                                onClose={closeNavigation}
                                                isDaylight={isDaylight}
                                            />
                                        </div>
                                    </div>
                                    <div
                                        ref={scrollRef}
                                        className="absolute inset-0 overflow-y-auto [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-4 [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-[var(--st-fill2)] [&::-webkit-scrollbar-thumb]:bg-clip-content [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-3"
                                    >
                                        <div
                                            className="px-4 pb-12 md:px-8 md:pb-16"
                                            style={{ paddingTop: 'calc(var(--st-page-head, 0px) + 12px)' }}
                                        >
                                            {/* 换筛选时旧的一屏先退、新的再上来；搜索只是就地过滤，不带动效。 */}
                                            <AnimatePresence
                                                mode="wait"
                                                initial={false}
                                                onExitComplete={() => scrollRef.current?.scrollTo({ top: 0 })}
                                            >
                                                <motion.div key={filter} {...ponderSwapMotion(calm)}>
                                                    {shown.length === 0 && (
                                                        <p className="my-[72px] text-center text-[13px] text-[color:var(--st-t2)]">
                                                            {t('ponder.navigation.empty')}
                                                        </p>
                                                    )}
                                                    {shown.map(group => (
                                                        <Group
                                                            key={group.category}
                                                            def={{ id: `ponder-${group.category}`, titleKey: `ponder.categories.${group.category}` }}
                                                            // 只看一类时左边已经写着是哪一类，不再重复一遍标题。
                                                            bare={filter === group.category}
                                                            action={(
                                                                <span className="text-xs tabular-nums text-[color:var(--st-t3)]">{group.targets.length}</span>
                                                            )}
                                                        >
                                                            {group.targets.map(target => (
                                                                <PonderLessonRow
                                                                    key={target.id}
                                                                    target={target}
                                                                    seen={seenIds.has(target.id)}
                                                                    onOpen={() => openPonder(target.id)}
                                                                />
                                                            ))}
                                                        </Group>
                                                    ))}
                                                </motion.div>
                                            </AnimatePresence>
                                        </div>
                                    </div>
                                </div>
                            </SettingsKitThemeContext.Provider>
                        </motion.div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default PonderNavigationPage;
