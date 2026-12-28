import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/gridPage.geometry.ts
// gridPage.surface.tsx 画的那几张合成界面的尺寸。坐标系一律是「所属容器的 0..1」。
// 界面用 relativeRectStyle 把一条记录翻成定位，教程的 relative 锚点原样引用同一条记录：
// 两边各写一遍百分比必然走散，高亮框就会落在画出来的元素旁边。

/**
 * Grid3D 轨道上的五张卡，坐标系是 page。中间那张同时是 `focusedCard` 锚点。
 * 中央大、两侧依次缩小并下沉，照真实首页的 3D 透视排布；焦点卡不加 transform，
 * 否则高亮框会落在卡片旁边。
 */
export const GRID_CARDS: readonly PonderRelativeRect[] = [
    { left: 0.050, top: 0.435, width: 0.085, height: 0.210 },
    { left: 0.225, top: 0.370, width: 0.140, height: 0.330 },
    { left: 0.395, top: 0.280, width: 0.210, height: 0.480 },
    { left: 0.635, top: 0.370, width: 0.140, height: 0.330 },
    { left: 0.865, top: 0.435, width: 0.085, height: 0.210 },
];

export const GRID_FOCUSED_CARD = 2;

// 左上角二级分类胶囊：歌单 / 推荐 / 探索 / 专辑。
const gridTabs = { left: 0.047, top: 0.041, width: 0.151, height: 0.043 };

export const GRID_GEOMETRY = {
    /** 左侧竖排导航顶端的齿轮，打开帮助页。 */
    help: { left: 0.012, top: 0.040, width: 0.028, height: 0.040 },
    tabs: gridTabs,
    /** 切换后亮起来的那一格，跟着 tabs 走，不另写一组坐标。 */
    activeTab: {
        left: gridTabs.left + gridTabs.width * 0.26,
        top: gridTabs.top + gridTabs.height * 0.12,
        width: gridTabs.width * 0.21,
        height: gridTabs.height * 0.76,
    },
    search: { left: 0.855, top: 0.042, width: 0.135, height: 0.042 },
    /** 标题下方那颗「全部」，打开所有集合的 GridMap。 */
    map: { left: 0.055, top: 0.245, width: 0.040, height: 0.030 },
    sourceActions: { left: 0.79, top: 0.175, width: 0.17, height: 0.045 },
    shelf: { left: 0, right: 0, top: 0.26, height: 0.52 },
    focusedCard: GRID_CARDS[GRID_FOCUSED_CARD],
    /** 左上角描述当前中央海报的标题和副标题。 */
    focusedCopy: { left: 0.055, top: 0.145, width: 0.36, height: 0.090 },
    /** 有歌时控制条在底部，命令窗口从那里原地往上长，输入行在底。 */
    command: { left: 0.18, right: 0.18, bottom: 0.06, height: 0.58 },
} satisfies Record<string, PonderRelativeRect>;

/** 换源之后轨道上摆的那批卡。 */
export const TAB_SWITCH_CARDS: readonly PonderRelativeRect[] = [
    { left: 0.225, top: 0.370, width: 0.140, height: 0.330 },
    { left: 0.395, top: 0.280, width: 0.210, height: 0.480 },
    { left: 0.635, top: 0.370, width: 0.140, height: 0.330 },
    { left: 0.865, top: 0.435, width: 0.085, height: 0.210 },
];
