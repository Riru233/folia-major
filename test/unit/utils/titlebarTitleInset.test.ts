import { describe, expect, it } from 'vitest';
import {
    NATIVE_TRAFFIC_LIGHTS_RESERVED_WIDTH,
    WINDOW_CONTROL_BUTTON_WIDTH,
    nativeTrafficLightsReservedWidth,
    resolveWindowControlsExtent,
} from '../../../src/utils/clickThroughUnlockHotspot';
import { TITLEBAR_TITLE_GAP, resolveTitlebarTitleInset } from '../../../src/utils/titlebarTitleInset';

// test/unit/utils/titlebarTitleInset.test.ts
// 「Folia Deluxe」标题在标题栏左上角：mac 的系统红绿灯默认就在那里，窗口按钮选「靠左」时自绘的
// 那一组也搬过去。两种情况标题都得从它们右边起排，否则字直接压在圆点或按钮上。

describe('titlebar title inset', () => {
    it('leaves room for the traffic lights when the window buttons stay on the right', () => {
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: true, nativeTrafficLights: true, side: 'right' }))
            .toBe(NATIVE_TRAFFIC_LIGHTS_RESERVED_WIDTH);
    });

    it('converts the traffic lights room back to CSS pixels at a page zoom', () => {
        const zoom = 1.25;
        const inset = resolveTitlebarTitleInset({ hasFullscreenButton: true, nativeTrafficLights: true, side: 'right', zoom });
        // 红绿灯是原生绘制，固定占 76 个窗口像素；页面放大后它只占更少的 CSS 像素。
        expect(inset).toBeCloseTo(nativeTrafficLightsReservedWidth(zoom), 5);
        expect(inset).toBeLessThan(NATIVE_TRAFFIC_LIGHTS_RESERVED_WIDTH);
    });

    it('starts past the drawn window buttons when they are on the left', () => {
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: true, nativeTrafficLights: false, side: 'left' }))
            .toBe(5 * WINDOW_CONTROL_BUTTON_WIDTH + TITLEBAR_TITLE_GAP);
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: false, nativeTrafficLights: false, side: 'left' }))
            .toBe(4 * WINDOW_CONTROL_BUTTON_WIDTH + TITLEBAR_TITLE_GAP);
    });

    it('starts past the traffic lights and the drawn buttons that follow them', () => {
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: true, nativeTrafficLights: true, side: 'left' }))
            .toBe(NATIVE_TRAFFIC_LIGHTS_RESERVED_WIDTH + 2 * WINDOW_CONTROL_BUTTON_WIDTH + TITLEBAR_TITLE_GAP);
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: false, nativeTrafficLights: true, side: 'left' }))
            .toBe(NATIVE_TRAFFIC_LIGHTS_RESERVED_WIDTH + WINDOW_CONTROL_BUTTON_WIDTH + TITLEBAR_TITLE_GAP);
    });

    it('never starts inside the left-hand window buttons', () => {
        for (const nativeTrafficLights of [false, true]) {
            for (const hasFullscreenButton of [false, true]) {
                const input = { hasFullscreenButton, nativeTrafficLights, side: 'left' as const };
                expect(resolveTitlebarTitleInset(input))
                    .toBeGreaterThan(resolveWindowControlsExtent(input));
            }
        }
    });

    it('leaves the title at the normal edge distance when nothing sits on the left', () => {
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: true, nativeTrafficLights: false, side: 'right' })).toBe(0);
        expect(resolveTitlebarTitleInset({ hasFullscreenButton: false, nativeTrafficLights: false, side: 'right' })).toBe(0);
    });
});
