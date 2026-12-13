import { nativeTrafficLightsReservedWidth, resolveWindowControlsExtent } from './clickThroughUnlockHotspot';

// src/utils/titlebarTitleInset.ts
// 标题栏左上角「Folia Deluxe」的起始位置。mac 的系统红绿灯和自绘窗口按钮都长在左侧，
// 标题必须从它们右边起排，否则会被那几个圆点或按钮盖住。
// 几何和锁 / 鼠标热区共用 clickThroughUnlockHotspot 里那套常量，几处不会各写一套。

/** 标题再让出的间距：和没有按钮时的 pl-3 一致。 */
export const TITLEBAR_TITLE_GAP = 12;

/**
 * 标题的 padding-left（CSS px）。返回 0 表示左侧没有东西，按常规的 pl-3 排。
 *
 * 自绘按钮靠左时标题要越过整组按钮；靠右时它们不挡标题，只剩系统的红绿灯要绕开
 * （红绿灯是原生绘制，不跟界面缩放走，占的位置要按缩放换回 CSS 像素）。
 */
export const resolveTitlebarTitleInset = ({ hasFullscreenButton, nativeTrafficLights, side, zoom = 1 }: {
    hasFullscreenButton: boolean;
    nativeTrafficLights: boolean;
    side: 'left' | 'right';
    /** 界面缩放倍数：红绿灯是原生绘制，不跟页面缩放走。 */
    zoom?: number;
}): number => {
    if (side === 'left') {
        return resolveWindowControlsExtent({ hasFullscreenButton, nativeTrafficLights, side, zoom }) + TITLEBAR_TITLE_GAP;
    }
    return nativeTrafficLights ? nativeTrafficLightsReservedWidth(zoom) : 0;
};
