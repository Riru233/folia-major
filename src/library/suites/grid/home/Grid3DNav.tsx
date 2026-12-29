import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import {
    Clapperboard,
    Compass,
    Disc3,
    FolderOpen,
    Gift,
    Layers,
    LayoutDashboard,
    ListMusic,
    Radio,
    Server,
    Settings,
    Theater,
} from 'lucide-react';
import { useGlass } from '@/shinoinject/useGlass';
import { LIQUID_GLASS_DISABLED, isGlassSoftDisabled } from '@/shinoinject/liquidglass';
import { isChromiumRenderer } from '../../../../utils/platform';
import type { LibraryHomeTabKey } from '../../../core/home/homeModel.contract';
import type { LibraryHomeExtraTab } from '../../../core/suite/suite.contract';
import { useNavTabThumb } from './useNavTabThumb';
import { useEffectivePlayerBarStyle } from '../../../../hooks/useEffectivePlayerBarStyle';
import { DOCKED_PLAYER_BAR_HEIGHT_PX } from '../../../../components/docked-player/DockedPlayerBar';

// src/library/suites/grid/home/Grid3DNav.tsx
// 浮层导航竖栏。整块结构照搬页头那排页签胶囊（Grid3D.tsx 里的 pill + 摇杆）：
// 玻璃底色单独做一层绝对定位的兄弟、摇杆是 z-10 的透镜、页签文字 z-20 压在摇杆之上，
// 摇杆里四层渐进模糊 + 一层色散，按住时宽高各放大 10px、按速度形变——都是同一套 DOM 和同一组属性，
// 只把「横着排」换成「竖着排」，把色散与渐进模糊的 mask 从「四周一圈」换成「上下两端」。
// 位置不写死：量页头设置按钮的盒子，挂在它下面 10px，窗口尺寸变化时重新量。

interface Grid3DNavProps {
    tabs: readonly { key: LibraryHomeTabKey; label: string; disabledReason?: string }[];
    activeTab: LibraryHomeTabKey;
    onSelectTab: (tab: LibraryHomeTabKey) => void;
    /** 「在线音乐」入口点进去的页（宿主记住的在线页）；不传时取第一个可用的在线页。 */
    onlineTarget?: LibraryHomeTabKey;
    /** 当前在线音源的名称（用于浮层导航里该入口的悬停与长按标签）；未传时退回「在线音乐」。 */
    onlineLabel?: string;
    /** 「在线视频」入口点进去的页；不传时取第一个可用的视频页。 */
    videoTarget?: LibraryHomeTabKey;
    extraTabs?: readonly LibraryHomeExtraTab[];
    stageEnabled?: boolean;
    stageIsActive?: boolean;
    onOpenStagePlayer?: () => void;
    /** 队列拼贴：有可铺的墙时宿主传这个，按钮挂在竖栏下面。 */
    onOpenLattice?: () => void;
    showLattice?: boolean;
    /** 设置入口：占据竖栏最上面一行（原来的平台切换位）。 */
    onOpenSettings?: () => void;
    /** 有新版本时在设置钮右上角点一个强调色圆点（页头原先是一段文字，竖栏只有 40px 放不下）。 */
    updateAvailable?: boolean;
    /** 页头那条横向导航栏正被按住拖动：左侧这一列从上到下阶梯式轻微左移让位。 */
    headerNavDragging?: boolean;
    isDaylight?: boolean;
    className?: string;
}

/** 摇杆边缘的色散滤镜 id：与页头那条分开，各用各的定义。 */
const NAV_DISPERSION_FILTER_ID = 'grid3d-nav-dispersion';

/** 浮动容器的定位：横向与页头左边距（px-4 16 + 8）对齐，纵向钉在距窗口顶部 45px。
    两个值都写死，不再去量页头里的元素——那块占位已经换成高亮标题了。 */
const COLUMN_LEFT_PX = 15;
const COLUMN_TOP_PX = 40;
/** 容器底边距：设置按钮钉在距窗口底部这个位置，与上方竖栏之间的间隔由窗口高度自动伸缩。 */
const COLUMN_BOTTOM_PX = 24;

/** 触屏长按展开时的尺寸（平时 → 展开）。只改宽高、圆角不动，所以形状不变、只是长开了。
    容器左边缘是用固定定位钉住的，宽高都从左上角往右下长：看上去是从左侧放大，不是从中心撑开。 */
const NAV_WIDTH_PX = 40;
const NAV_WIDTH_MAGNIFIED_PX = 60;
const TAB_SIZE_PX = 32;
const TAB_WIDTH_MAGNIFIED_PX = 52;
const TAB_HEIGHT_MAGNIFIED_PX = 54;
const TAB_ICON_PX = 18;
const TAB_ICON_MAGNIFIED_PX = 24;
/** 展开 / 收起共用的一条时长与曲线：宽度、高度、图标、文字一起走，读起来是一个动作。 */
const MAGNIFY_MS = 300;
const MAGNIFY_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
/** 展开时整列再往右让 5px：栏是往右长的，让这一点位移把它和页头左边距错开，收起时回到原位。 */
const MAGNIFY_SHIFT_PX = 5;
/** 按住竖栏时整栏放大的比例（与 useNavTabThumb 的 DRAG_CONTAINER_SCALE 一致）。 */
const NAV_DRAG_SCALE = 1.1;

/** 左侧栏只留一个在线入口：这四张页在竖栏里折叠成一项，二级页签仍按页切。 */
const ONLINE_NAV_KEY = '__online__';
const ONLINE_TAB_KEYS: ReadonlySet<string> = new Set(['playlist', 'radio', 'explore', 'albums']);
/** 在线视频同理：四页折叠成一项，二级页签由页头胶囊画。 */
const VIDEO_NAV_KEY = '__video__';
const VIDEO_TAB_KEYS: ReadonlySet<string> = new Set(['videoRecommend', 'videoExplore', 'videoCategory', 'videoFavorites']);

const TAB_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
    // Folia 组是聚合歌单（各音源 + 本地歌单并在一起），用「叠层」表示聚合。
    folia: Layers,
    [ONLINE_NAV_KEY]: ListMusic,
    [VIDEO_NAV_KEY]: Clapperboard,
    playlist: ListMusic,
    radio: Radio,
    explore: Compass,
    albums: Disc3,
    local: FolderOpen,
    navidrome: Server,
    welfare: Gift,
};

const iconFor = (key: string) => TAB_ICONS[key] ?? Layers;

const TabIcon = ({ tabKey }: { tabKey: string }) => {
    const Icon = iconFor(tabKey);
    return <Icon size={18} className="relative z-20 shrink-0" />;
};

interface NavTabButtonProps {
    label: string;
    title: string;
    active: boolean;
    /** 高亮（强调色）：平时就是 active；拖动摇杆时改由「被摇杆盖住」决定。 */
    highlighted?: boolean;
    icon: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    dataStageActive?: string;
    /** 触屏长按展开态：图标变大、标签从图标下面露出来。 */
    magnified?: boolean;
    /** 系统开了「减少动态效果」时把过渡关掉，尺寸直接跳到位。 */
    reduceMotion?: boolean;
    /** 悬停 / 聚焦时把「标签 + 锚元素」报上去，由整根竖栏共用的一颗标签胶囊去显示。 */
    onHover?: (label: string, anchor: HTMLElement) => void;
    onHoverEnd?: () => void;
}

// 一项：平时只有图标；触屏长按展开后图标变大、下面露出文字（这时候没有悬停，标签只能直接摆在项里）。
// 鼠标那套悬停标签仍然由整根竖栏共用的一颗胶囊显示——每项各挂一颗要常驻七份 backdrop-filter。
// 放大只改 width / height：圆角、玻璃、阴影都不动，所以是从左上角往外长，不是整体 scale 出来的。
const NavTabButton: React.FC<NavTabButtonProps> = ({
    label,
    title,
    active,
    highlighted = active,
    icon,
    onClick,
    disabled,
    dataStageActive,
    magnified = false,
    reduceMotion = false,
    onHover,
    onHoverEnd,
}) => (
    <button
        type="button"
        data-home-tab
        data-stage-active={dataStageActive}
        data-magnified={magnified ? 'true' : undefined}
        disabled={disabled}
        title={title}
        aria-label={title}
        aria-current={active ? 'page' : undefined}
        onClick={onClick}
        onPointerEnter={onHover
            ? event => {
                // 触屏没有悬停：手指按下也会派发 pointerenter，不挡掉的话长按展开时旁边还会多弹一颗胶囊。
                if (event.pointerType === 'mouse') onHover(label, event.currentTarget);
            }
            : undefined}
        onPointerLeave={onHoverEnd}
        onFocus={onHover ? event => onHover(label, event.currentTarget) : undefined}
        onBlur={onHoverEnd}
        className="group relative flex shrink-0 flex-col items-center justify-center rounded-full before:absolute before:-inset-x-1 before:-inset-y-[3.5px] before:content-[''] disabled:cursor-not-allowed disabled:opacity-35"
        style={{
            color: highlighted ? 'var(--text-accent)' : 'var(--text-primary)',
            width: magnified ? TAB_WIDTH_MAGNIFIED_PX : TAB_SIZE_PX,
            height: magnified ? TAB_HEIGHT_MAGNIFIED_PX : TAB_SIZE_PX,
            transition: reduceMotion
                ? undefined
                : `width ${MAGNIFY_MS}ms ${MAGNIFY_EASE}, height ${MAGNIFY_MS}ms ${MAGNIFY_EASE}, color 300ms ease-out`,
        }}
    >
        {/* 图标按宽高长：外层盒子的尺寸走过渡，里面的 svg 撑满，所以放大是连续的、不是换一档尺寸。 */}
        <span
            className="relative z-20 flex shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full"
            style={{
                width: magnified ? TAB_ICON_MAGNIFIED_PX : TAB_ICON_PX,
                height: magnified ? TAB_ICON_MAGNIFIED_PX : TAB_ICON_PX,
                transition: reduceMotion ? undefined : `width ${MAGNIFY_MS}ms ${MAGNIFY_EASE}, height ${MAGNIFY_MS}ms ${MAGNIFY_EASE}`,
            }}
        >
            {icon}
        </span>
        {/* 标签：平时压成 0 高、透明；展开态从图标下面长出来。整根竖栏里的项一高，下面的项自然被挤下去。 */}
        <span
            aria-hidden="true"
            className="pointer-events-none relative z-20 max-w-full overflow-hidden whitespace-nowrap text-[10px] font-medium leading-[12px]"
            style={{
                maxHeight: magnified ? 12 : 0,
                marginTop: magnified ? 3 : 0,
                opacity: magnified ? 1 : 0,
                textOverflow: 'ellipsis',
                transition: reduceMotion
                    ? undefined
                    : `max-height ${MAGNIFY_MS}ms ${MAGNIFY_EASE}, margin-top ${MAGNIFY_MS}ms ${MAGNIFY_EASE}, opacity ${magnified ? 220 : 120}ms ease-out`,
            }}
        >
            {label}
        </span>
    </button>
);

export const Grid3DNav: React.FC<Grid3DNavProps> = ({
    tabs,
    activeTab,
    onSelectTab,
    onlineTarget,
    onlineLabel,
    videoTarget,
    extraTabs,
    stageEnabled,
    stageIsActive,
    onOpenStagePlayer,
    onOpenLattice,
    showLattice,
    onOpenSettings,
    updateAvailable = false,
    headerNavDragging = false,
    isDaylight = false,
    className = '',
}) => {
    const { t } = useTranslation();
    // 页头那份 useGlass 只扫它自己 commit 的那一帧；这里自己再扫一次，首帧就挂上玻璃。
    // 折射强度 / 折射面距离 / 玻璃厚度任一为 0 时玻璃退化成只有模糊 / 透明 / 饱和度，
    // 拖动时摇杆直接消失（只留页签高亮跟手），但导航栏整体照样放大 1.1x；只有安全模式不放大。
    const glassEffective = useGlass();

    // 停靠样式下窗口底边被那条播放栏占掉 94px：设置按钮得整条让上去，否则会被压在栏下面。
    // 迷你档强制停靠，所以取实际生效的外观，而不是设置里存的那一项。
    const playerBarStyle = useEffectivePlayerBarStyle();
    const columnBottomPx = COLUMN_BOTTOM_PX + (playerBarStyle === 'docked' ? DOCKED_PLAYER_BAR_HEIGHT_PX - 40 : 0);

    // 左侧栏一页一项太碎：歌单 / 推荐 / 探索 / 专辑折叠成一项「在线音乐」，占第一个在线页的位置。
    // 二级页签（小胶囊）不受影响，照旧按页切；竖栏这里连摇杆的落点一起少四格。
    const navTabs = React.useMemo<readonly { key: string; label: string; disabledReason?: string }[]>(() => {
        // 两组折叠规则相同：在原列表第一次出现的位置放一项，同组其余页省略。
        const collapse = (keys: ReadonlySet<string>, navKey: string, label: string) => {
            const index = tabs.findIndex(tab => keys.has(tab.key));
            if (index < 0) return null;
            const members = tabs.filter(tab => keys.has(tab.key));
            const landing = members.find(tab => !tab.disabledReason) ?? members[0];
            return {
                index,
                item: {
                    key: navKey,
                    label,
                    ...(landing.disabledReason ? { disabledReason: landing.disabledReason } : {}),
                },
            };
        };
        const merged = [
            collapse(ONLINE_TAB_KEYS, ONLINE_NAV_KEY, onlineLabel || t('home.onlineMusic')),
            collapse(VIDEO_TAB_KEYS, VIDEO_NAV_KEY, t('home.videoGroup')),
        ].filter((group): group is { index: number; item: { key: string; label: string; disabledReason?: string } } => Boolean(group));
        if (merged.length === 0) return tabs;
        const byIndex = new Map(merged.map(group => [group.index, group.item]));
        return tabs.flatMap((tab, index) => {
            if (ONLINE_TAB_KEYS.has(tab.key) || VIDEO_TAB_KEYS.has(tab.key)) {
                const item = byIndex.get(index);
                return item ? [item] : [];
            }
            return [tab];
        });
    }, [onlineLabel, tabs, t]);

    // 竖栏的落点：在线那一项交给宿主记住的在线页（group.target），其余按 key 原样切。
    const activateNavItem = (key: string) => {
        if (key === '__stage__') {
            onOpenStagePlayer?.();
            return;
        }
        if (key === ONLINE_NAV_KEY) {
            const target = onlineTarget ?? tabs.find(tab => ONLINE_TAB_KEYS.has(tab.key) && !tab.disabledReason)?.key;
            if (target) onSelectTab(target);
            return;
        }
        if (key === VIDEO_NAV_KEY) {
            const target = videoTarget ?? tabs.find(tab => VIDEO_TAB_KEYS.has(tab.key) && !tab.disabledReason)?.key;
            if (target) onSelectTab(target);
            return;
        }
        const extra = extraTabs?.find(tab => tab.id === key);
        if (extra) {
            extra.select();
            return;
        }
        onSelectTab(key as LibraryHomeTabKey);
    };

    // 摇杆需要的项与竖栏显示的项一致：不可用的页签带 disabled，拖动吸附时跳过它们。
    const thumbItems = React.useMemo(
        () => [
            ...navTabs.map(tab => ({ key: tab.key, disabled: Boolean(tab.disabledReason) })),
            ...(extraTabs ?? []).map(tab => ({ key: tab.id, disabled: false })),
            ...(stageEnabled ? [{ key: '__stage__', disabled: false }] : []),
        ],
        [navTabs, extraTabs, stageEnabled],
    );

    const trackRef = useRef<HTMLDivElement>(null);
    const reduceMotion = Boolean(useReducedMotion());
    const {
        thumbDragging,
        thumbMagnified,
        thumbCovered,
        thumbBoxLeft,
        thumbBoxTop,
        thumbBoxWidth,
        thumbBoxHeight,
        thumbReady,
        thumbHandlers,
        containerScale,
    } = useNavTabThumb({
        trackRef,
        items: thumbItems,
        activeKey: stageIsActive ? '__stage__' : (extraTabs?.find(tab => tab.active)?.id
            ?? (ONLINE_TAB_KEYS.has(activeTab) ? ONLINE_NAV_KEY : VIDEO_TAB_KEYS.has(activeTab) ? VIDEO_NAV_KEY : activeTab)),
        onActivate: activateNavItem,
        axis: 'y',
        // 只有安全模式（彻底关玻璃）不放大；折射参数调成 0 时导航栏照样放大 1.1x。
        // 只有安全模式（彻底关玻璃）不放大；折射参数调成 0 时导航栏照样放大 1.1x。
        scaleEnabled: !LIQUID_GLASS_DISABLED,
    });

    // 竖栏以中心放大时上下两端各外扩「高度 × (1.1 - 1) / 2」：设置钮向上、lattice 向下各让出这段距离。
    // 让步进度走欠阻尼弹簧（ζ≈0.38），按下先冲过目标再回弹落定，松手也先越界再回底，全程不写 React state。
    const navBarRef = useRef<HTMLDivElement>(null);
    const yieldDistance = useMotionValue(0);
    const yieldProgress = useSpring(0, { stiffness: 260, damping: 11, mass: 0.8 });
    const settingsYieldY = useTransform([yieldProgress, yieldDistance], ([progress, distance]: number[]) => -progress * distance);
    const latticeYieldY = useTransform([yieldProgress, yieldDistance], ([progress, distance]: number[]) => progress * distance);
    React.useEffect(() => {
        if (reduceMotion || isGlassSoftDisabled()) {
            yieldProgress.jump(0);
            return;
        }
        if (thumbDragging) {
            yieldDistance.set((navBarRef.current?.offsetHeight ?? 0) * (NAV_DRAG_SCALE - 1) / 2);
        }
        yieldProgress.set(thumbDragging ? 1 : 0);
    }, [thumbDragging, reduceMotion, yieldDistance, yieldProgress]);

    // 页头横向导航栏放大时，左侧这一列从上到下阶梯式轻微左移让位，幅度逐层递减：设置钮 11px、
    // 导航容器 7px、lattice 3px。同样用欠阻尼弹簧，起手先越界再回底；与竖栏自己的上下让步互不干扰。
    const headerYield = useSpring(0, { stiffness: 260, damping: 11, mass: 0.8 });
    const settingsHeaderX = useTransform(headerYield, progress => -progress * 11);
    const navBarHeaderX = useTransform(headerYield, progress => -progress * 7);
    const latticeHeaderX = useTransform(headerYield, progress => -progress * 3);
    React.useEffect(() => {
        if (reduceMotion || isGlassSoftDisabled()) {
            headerYield.jump(0);
            return;
        }
        headerYield.set(headerNavDragging ? 1 : 0);
    }, [headerNavDragging, reduceMotion, headerYield]);

    // 摇杆的显隐：按下立刻出现，松手不是「啪」地消失，而是原地缩小、淡掉，收完才卸载那一块
    // （display: none 之后四层渐进模糊与色散滤镜整块不参与合成，空闲时照旧一点 GPU 都不占）。
    // 收的动画走 motion 的 scale / opacity，位置仍由 style 的 left / top 直接给，两者不打架。
    const thumbActive = thumbDragging && thumbReady;
    const [thumbDismissed, setThumbDismissed] = useState(true);
    React.useEffect(() => {
        if (thumbActive) setThumbDismissed(false);
    }, [thumbActive]);

    // 摇杆盒子的尺寸逐帧在变（长按展开、按住放大都是弹簧驱动 width / height），但 Chromium 不会跟着
    // 逐帧重跑 backdrop-filter: url(#…) 的滤镜链——缓存的那份要等盒子停下来那一帧才刷新，表现就是
    // 展开的整个过程里色散还是旧的，动画一结束它才「跳」一下。
    // 这里在盒子变形的那几百毫秒里逐帧把 filter 字符串在两种等价写法之间换一下：字符串一换，滤镜链
    // 就得重建，色散才会跟着盒子走。blur(0px) 只是让写法不同，观感不变。平时摇杆是 display: none，
    // 这段一帧都不跑。
    const dispersionLayerRef = useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        if (reduceMotion) return;
        const layer = dispersionLayerRef.current;
        if (!layer || !isChromiumRenderer()) return;
        let frame = 0;
        let alternate = false;
        const deadline = performance.now() + 520;
        const tick = (now: number) => {
            alternate = !alternate;
            layer.style.backdropFilter = alternate
                ? `url(#${NAV_DISPERSION_FILTER_ID})`
                : `blur(0px) url(#${NAV_DISPERSION_FILTER_ID})`;
            if (now < deadline) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            layer.style.backdropFilter = `url(#${NAV_DISPERSION_FILTER_ID})`;
        };
    }, [thumbMagnified, thumbDragging, reduceMotion]);

    // 高亮跟着摇杆走：放大后的透镜盖住哪几格就亮哪几格，没被盖住的（包括原来选中的那一项）都不亮。
    // 松手后这份集合会钉在落点上，直到页签真的切过去才交还给「选中项」——所以不会先亮回原地。
    // 索引与 thumbItems 同序（页签 → 扩展页签 → 舞台）。
    const coveredSet = React.useMemo(() => new Set(thumbCovered), [thumbCovered]);
    const highlightByThumb = thumbCovered.length > 0;
    const lit = (index: number, active: boolean) => (highlightByThumb ? coveredSet.has(index) : active);
    const extraOffset = navTabs.length;
    const stageIndex = extraOffset + (extraTabs?.length ?? 0);

    // 与页头那颗玻璃同一套底色、描边与阴影。
    const glassStyle: React.CSSProperties = {
        backgroundColor: isDaylight ? 'rgba(215,215,215,0.42)' : 'rgba(40, 40, 40, 0.42)',
    };
    // 悬停标签：贴在栏右侧浮出的小胶囊。挂了 data-glass（useGlass 会扫到），
    // 所以底色留得透一点让背面透上来，边框与投影自己给，和页头那几颗玻璃观感一致。
    const tooltipStyle: React.CSSProperties = {
        backgroundColor: isDaylight ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)',
        color: isDaylight ? '#111' : '#fff',
        userSelect: 'none',
    };

    // 摇杆里的霜面层：拖动时淡出、松手淡回（与页头同一套时序与时长）。
    const frostFadeStyle = {
        opacity: thumbDragging ? 1 : 0,
        transition: 'opacity 260ms ease-out',
    } as const;

    // 悬停标签整根竖栏共用一颗：位置由被悬停那一项的盒子算出来，胶囊本身常驻（只挂一份 data-glass）。
    // 原先每项一颗，等于常驻七份 backdrop-filter —— 滚动和拖摇杆时最费的就是这部分。
    const [hovered, setHovered] = useState<{ label: string; top: number } | null>(null);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const handleHover = React.useCallback((label: string, anchorElement: HTMLElement) => {
        const wrapper = wrapperRef.current;
        if (!wrapper) return;
        const anchorRect = anchorElement.getBoundingClientRect();
        const wrapperRect = wrapper.getBoundingClientRect();
        setHovered({ label, top: anchorRect.top - wrapperRect.top + anchorRect.height / 2 });
    }, []);
    const clearHover = React.useCallback(() => setHovered(null), []);
    // 悬停标签只认鼠标：触屏按下也会派发 pointerenter，手指一碰就弹胶囊，展开态下还会跟项里的文字重样。
    const hoverProps = (label: string) => ({
        onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
            if (event.pointerType === 'mouse') handleHover(label, event.currentTarget);
        },
        onPointerLeave: clearHover,
        onFocus: (event: React.FocusEvent<HTMLElement>) => handleHover(label, event.currentTarget),
        onBlur: clearHover,
    });

    return (
        <div
            // 层级：压在页头（z-20）之上、GridMap（z-[110]）与底部播放胶囊（z-60）之下。
            // 高度撑满可视区：设置按钮用 mt-auto 钉到底部，中间那段间隔随窗口高度自己伸缩。
            className={`pointer-events-none fixed z-30 flex flex-col ${className}`}
            style={{
                // 展开时整列往右让 5px（连同下面那颗设置钮一起），收起回到页头左边距。
                left: COLUMN_LEFT_PX + (thumbMagnified ? MAGNIFY_SHIFT_PX : 0),
                top: COLUMN_TOP_PX,
                bottom: columnBottomPx,
                transition: reduceMotion ? undefined : `left ${MAGNIFY_MS}ms ${MAGNIFY_EASE}`,
                // 竖栏被按住放大时整列抬到最上层：内层 z-index 跳不出这个 fixed 的层叠上下文，
                // 不抬最外层的话仍会被 GridMap、底部播放栏之类的层压住。松手交还给默认的 z-30。
                zIndex: thumbDragging ? 2147483000 : undefined,
            }}
            data-testid="grid3d-nav"
        >
            <div ref={wrapperRef} className="relative flex flex-1 flex-col items-start gap-2">
                {/* 设置：占竖栏最上面那一行（原来的平台切换位）。尺寸与竖栏同宽（40），圆角拉满；
                    有新版本时右上角点一个强调色圆点。平台切换已挪回页头搜索栏左边（只在线音乐时显示）。 */}
                {onOpenSettings && (
                    <motion.button
                        type="button"
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        data-grid3d-settings
                        data-glass-bend="5"
                        onClick={onOpenSettings}
                        title={t('ui.options')}
                        aria-label={t('ui.options')}
                        {...hoverProps(t('ui.options'))}
                        className="pointer-events-auto relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300"
                        style={{ ...glassStyle, x: settingsHeaderX, y: settingsYieldY }}
                    >
                        <Settings size={18} style={{ color: 'var(--text-primary)' }} />
                        {updateAvailable && (
                            <span
                                aria-hidden="true"
                                className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: 'var(--text-accent)' }}
                            />
                        )}
                    </motion.button>
                )}

                {/* 按下整条竖栏时连同摇杆一起以中心（Y 轴中心）为锚点放大 1.1x，松手弹回，并抬到
                    这一列的最上层。中心放大时顶边会移动，hook 在缩放动画的每一帧同步重读轨道矩形，
                    摇杆跟手才不会和手指错开。 */}
                <motion.div
                    ref={navBarRef}
                    aria-label={t('home.navMenu')}
                    role="navigation"
                    data-magnified={thumbMagnified ? 'true' : undefined}
                    className="pointer-events-auto relative flex origin-center select-none flex-col rounded-[20px] [-webkit-touch-callout:none]"
                    style={{
                        width: thumbMagnified ? NAV_WIDTH_MAGNIFIED_PX : NAV_WIDTH_PX,
                        transition: reduceMotion ? undefined : `width ${MAGNIFY_MS}ms ${MAGNIFY_EASE}`,
                        scale: containerScale,
                        x: navBarHeaderX,
                        zIndex: thumbDragging ? 2147483000 : undefined,
                    }}
                >
                    {/* 玻璃底色：与摇杆、页签同为兄弟层级（页头那颗胶囊也是这么分的）。 */}
                    <div
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[20px]"
                        style={glassStyle}
                    />

                    {/* 色散滤镜定义：竖栏的色散只落在上下两端，所以通道往上下错开、横向不动。 */}
                    <svg
                        aria-hidden="true"
                        width="0"
                        height="0"
                        style={{ position: 'absolute', left: 0, top: 0 }}
                    >
                        <filter
                            id={NAV_DISPERSION_FILTER_ID}
                            x="-20%"
                            y="-20%"
                            width="140%"
                            height="140%"
                            colorInterpolationFilters="sRGB"
                        >
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                result="dispR"
                            />
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                result="dispG"
                            />
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                                result="dispB"
                            />
                            <feOffset in="dispR" dx="0" dy="-2.6" result="dispRShift" />
                            <feOffset in="dispB" dx="0" dy="2.6" result="dispBShift" />
                            <feBlend in="dispRShift" in2="dispG" mode="screen" result="dispRG" />
                            <feBlend in="dispRG" in2="dispBShift" mode="screen" />
                        </filter>
                    </svg>

                    {/* 摇杆：常驻单块（每项一块会让每挂一次都往 #filter-defs 塞一份 filter）。
                    层级压在日常项之上、拖起来时再抬高；文字自己 z-20，静止时不被透镜糊掉。 */}
                    <motion.div
                        aria-hidden="true"
                        data-testid="grid3d-nav-thumb"
                        className={`absolute rounded-full shadow-sm pointer-events-none transition-[background-color,box-shadow] duration-200 ease-out ${thumbDragging ? 'z-[60] bg-transparent' : 'z-10 bg-[var(--text-accent)]/40'}`}
                        style={{
                            left: thumbBoxLeft,
                            top: thumbBoxTop,
                            width: thumbBoxWidth,
                            height: thumbBoxHeight,
                            pointerEvents: 'none',
                            // 不按就不画：display: none 让这四层渐进模糊 + 色散滤镜整块不参与合成，
                            // 空闲时一点 GPU 都不占（只写 opacity: 0 的话 backdrop-filter 仍然要算）。
                            // 按下（含纯点击）立刻回到正常显示，液态玻璃就在这一刻出现。
                            // 松手后先留着这一块把收缩动画走完，收完（onAnimationComplete）才置 none。
                            // 长按展开时照旧显示：摇杆跟着整栏重排重新落位、盒子换成展开后的尺寸，
                            // 所以透镜会跟着栏一起长大，仍压在手指那一格上。
                            display: thumbActive || !thumbDismissed ? undefined : 'none',
                            boxShadow: thumbDragging ? '0 0 20px #0006' : '',
                        }}
                        animate={{
                            // 出现是长回原尺寸，消失是缩回选中那一格的中间再淡掉——像透镜收进玻璃里。
                            scale: thumbActive ? 1 : 0.88,
                            // 没有液态玻璃时拖动直接隐藏摇杆，只留页签高亮跟手。
                            opacity: thumbActive && glassEffective ? 1 : 0,
                        }}
                        transition={reduceMotion || (thumbActive && !glassEffective) ? { duration: 0 } : {
                            scale: { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 },
                            opacity: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                        }}
                        onAnimationComplete={() => {
                            // 只收「松手后缩完」这一次；按下时的展开动画结束时什么都不做。
                            if (!thumbActive) setThumbDismissed(true);
                        }}
                    >
                        {/* 摇杆自身的流体玻璃：参数与页头那颗一字不差。 */}
                        <div
                            data-glass
                            data-glass-bg-global="false"
                            data-glass-len="1"
                            data-glass-strength="10"
                            data-glass-blur="0"
                            data-glass-bend="7"
                            data-glass-sat="3"
                            className="rounded-full relative top-0 left-0"
                            style={{ width: '100%', height: '100%' }}
                        />

                        {/* 色散：只留上下两端那一圈，铺满整块会把文字染出彩边。ref 用于展开时逐帧刷新滤镜链。 */}
                        <div
                            ref={dispersionLayerRef}
                            className="rounded-full relative top-[-100%] left-0"
                            style={{
                                ...frostFadeStyle,
                                backdropFilter: isChromiumRenderer() ? `url(#${NAV_DISPERSION_FILTER_ID})` : undefined,
                                maskImage: 'linear-gradient(to bottom, #000 0, #0000 14px, #0000 calc(100% - 14px), #000 100%)',
                                WebkitMaskImage: 'linear-gradient(to bottom, #000 0, #0000 14px, #0000 calc(100% - 14px), #000 100%)',
                                width: '100%',
                                height: '100%',
                            }}
                        />

                        {/* 与页头同一组渐进模糊，只是 mask 收在上下两端。 */}
                        <div
                            className="rounded-full relative top-[-200%] left-0"
                            style={{
                                ...frostFadeStyle,
                                backdropFilter: 'blur(1px)',
                                maskImage: 'linear-gradient(to bottom, #000 0, #0000 13px, #0000 calc(100% - 13px), #000 100%)',
                                WebkitMaskImage: 'linear-gradient(to bottom, #000 0, #0000 13px, #0000 calc(100% - 13px), #000 100%)',
                                width: '100%',
                                height: '100%',
                            }}
                        />
                        <div
                            className="rounded-full relative top-[-300%] left-0"
                            style={{
                                ...frostFadeStyle,
                                backdropFilter: 'blur(2px)',
                                maskImage: 'linear-gradient(to bottom, #000 0, #0000 9px, #0000 calc(100% - 9px), #000 100%)',
                                WebkitMaskImage: 'linear-gradient(to bottom, #000 0, #0000 9px, #0000 calc(100% - 9px), #000 100%)',
                                width: '100%',
                                height: '100%',
                            }}
                        />
                        <div
                            className="rounded-full relative top-[-400%] left-0"
                            style={{
                                ...frostFadeStyle,
                                backdropFilter: 'blur(5px)',
                                maskImage: 'linear-gradient(to bottom, #000 0, #0000 6px, #0000 calc(100% - 6px), #000 100%)',
                                WebkitMaskImage: 'linear-gradient(to bottom, #000 0, #0000 6px, #0000 calc(100% - 6px), #000 100%)',
                                width: '100%',
                                height: '100%',
                            }}
                        />
                    </motion.div>

                    {/* 页签轨道：竖排。滚动挂在这里，摇杆的滚动补偿才量得到。
                    长按是这排页签自己的手势，别让系统在上面弹「复制 / 在浏览器里打开」那套菜单。 */}
                    <div
                        ref={trackRef}
                        {...thumbHandlers}
                        onContextMenu={event => event.preventDefault()}
                        className="relative flex flex-col items-stretch gap-[7px] p-1 cursor-grab active:cursor-grabbing touch-none"
                    >
                        {navTabs.map((tab, index) => {
                            const active = !stageIsActive && !extraTabs?.some(item => item.active)
                                && (tab.key === ONLINE_NAV_KEY ? ONLINE_TAB_KEYS.has(activeTab)
                                    : tab.key === VIDEO_NAV_KEY ? VIDEO_TAB_KEYS.has(activeTab)
                                        : activeTab === tab.key);
                            return (
                                <NavTabButton
                                    key={tab.key}
                                    label={tab.label}
                                    title={tab.disabledReason || tab.label}
                                    active={active}
                                    highlighted={lit(index, active)}
                                    disabled={Boolean(tab.disabledReason)}
                                    icon={<TabIcon tabKey={tab.key} />}
                                    magnified={thumbMagnified}
                                    reduceMotion={reduceMotion}
                                    onClick={() => activateNavItem(tab.key)}
                                    onHover={handleHover}
                                    onHoverEnd={clearHover}
                                />
                            );
                        })}

                        {extraTabs?.map((tab, index) => (
                            <NavTabButton
                                key={tab.id}
                                label={tab.label}
                                title={tab.label}
                                active={tab.active}
                                highlighted={lit(extraOffset + index, tab.active)}
                                icon={<Layers size={18} className="relative z-20 shrink-0" />}
                                magnified={thumbMagnified}
                                reduceMotion={reduceMotion}
                                onClick={tab.select}
                                onHover={handleHover}
                                onHoverEnd={clearHover}
                            />
                        ))}

                        {stageEnabled && (
                            <NavTabButton
                                label={t('home.stage')}
                                title={t('home.stage')}
                                active={Boolean(stageIsActive)}
                                highlighted={lit(stageIndex, Boolean(stageIsActive))}
                                icon={<Theater size={18} className="relative z-20 shrink-0" />}
                                magnified={thumbMagnified}
                                reduceMotion={reduceMotion}
                                onClick={() => onOpenStagePlayer?.()}
                                onHover={handleHover}
                                onHoverEnd={clearHover}
                                dataStageActive={stageIsActive ? 'true' : 'false'}
                            />
                        )}
                    </div>
                </motion.div>

                {/* 队列拼贴：挂在竖栏下方（与竖栏、设置同一套玻璃与悬停标签）。
                尺寸与设置按钮、竖栏同宽（40），圆角拉满。 */}
                {showLattice && onOpenLattice && (
                    <motion.button
                        type="button"
                        data-glass
                        data-glass-jelly
                        data-glass-light
                        data-testid="home-lattice-pill"
                        data-glass-bend="5"
                        onClick={onOpenLattice}
                        title={t('home.lattice')}
                        aria-label={t('home.lattice')}
                        {...hoverProps(t('home.lattice'))}
                        className="group pointer-events-auto relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-300"
                        style={{ ...glassStyle, x: latticeHeaderX, y: latticeYieldY }}
                    >
                        <LayoutDashboard size={18} style={{ color: 'var(--text-primary)' }} />
                    </motion.button>
                )}

                {/* 共用的悬停标签：常驻一份（一份 data-glass），只是没悬停时不可见。
                    贴着竖栏右侧浮出，纵向位置跟着被悬停的那一项走。 */}
                <span
                    aria-hidden="true"
                    data-glass
                    data-glass-bend="5"
                    className="pointer-events-none absolute left-12 z-30 -translate-y-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity duration-150"
                    style={{
                        ...tooltipStyle,
                        top: hovered?.top ?? 0,
                        // 展开态每项下面已经有文字了，这颗浮出的胶囊就收起来。
                        opacity: hovered && !thumbMagnified ? 1 : 0,
                        visibility: hovered && !thumbMagnified ? 'visible' : 'hidden',
                    }}
                >
                    {hovered?.label ?? ''}
                </span>
            </div>
        </div>
    );
};

export default Grid3DNav;
