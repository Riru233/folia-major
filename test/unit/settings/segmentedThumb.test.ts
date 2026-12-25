// test/unit/settings/segmentedThumb.test.ts
// The segmented thumb's press geometry and stretch curve, after toggleThumb.test.ts: the centred
// grow, the speed curve and the end-of-track test all pin the feel of the joystick.

import { describe, expect, it } from 'vitest';
import {
    SEGMENT_DRAG_GROW_PX,
    SEGMENT_MARK_FULL_RADIUS,
    SEGMENT_MARK_RADIUS,
    SEGMENT_OPTION_HEIGHT,
    SEGMENT_SPEED_FOR_FULL_STRETCH,
    SEGMENT_STRETCH_ALONG,
    SEGMENT_STRETCH_CURVE_POWER,
    SEGMENT_STRETCH_MIN_SPEED,
    isSegmentThumbAtEdge,
    segmentStretchFromSpeed,
    segmentThumbBox,
} from '../../../src/components/modal/settings/kit/segmentedThumb';

describe('the segmented thumb under a press', () => {
    it('has a full pill radius and a positive press grow', () => {
        expect(SEGMENT_MARK_RADIUS).toBe(SEGMENT_OPTION_HEIGHT / 2);
        expect(SEGMENT_DRAG_GROW_PX).toBeGreaterThan(0);
        // 按下放大后的盒子也得是满胶囊：半径至少到放大后高的一半，浏览器才会钳成半圆。
        expect(SEGMENT_MARK_FULL_RADIUS).toBeGreaterThanOrEqual((SEGMENT_OPTION_HEIGHT + SEGMENT_DRAG_GROW_PX) / 2);
    });

    it('grows about the centre of the rest box', () => {
        expect(segmentThumbBox(20, 60, 0, 0)).toEqual({ left: 20, size: 60 });
        expect(segmentThumbBox(20, 60, SEGMENT_DRAG_GROW_PX, 0)).toEqual({
            left: 20 - SEGMENT_DRAG_GROW_PX / 2,
            size: 60 + SEGMENT_DRAG_GROW_PX,
        });
    });

    it('stretches along the track and shifts the left edge to keep the centre', () => {
        const box = segmentThumbBox(20, 60, SEGMENT_DRAG_GROW_PX, 1);
        expect(box.size).toBeCloseTo((60 + SEGMENT_DRAG_GROW_PX) * (1 + SEGMENT_STRETCH_ALONG), 6);
        expect(box.left).toBeCloseTo(20 - (box.size - 60) / 2, 6);
    });

    it('knows when the thumb is at either end of its travel', () => {
        expect(isSegmentThumbAtEdge(0, 100)).toBe(true);
        expect(isSegmentThumbAtEdge(0.4, 100)).toBe(true);
        expect(isSegmentThumbAtEdge(100, 100)).toBe(true);
        expect(isSegmentThumbAtEdge(50, 100)).toBe(false);
        expect(isSegmentThumbAtEdge(0, 0)).toBe(true);
    });
});

describe('the stretch of the segmented thumb', () => {
    it('does not change shape at or below the minimum speed', () => {
        expect(segmentStretchFromSpeed(0)).toBe(0);
        expect(segmentStretchFromSpeed(SEGMENT_STRETCH_MIN_SPEED)).toBe(0);
        expect(segmentStretchFromSpeed(Number.NaN)).toBe(0);
    });

    it('is fully stretched at the top speed and capped after it', () => {
        expect(segmentStretchFromSpeed(SEGMENT_SPEED_FOR_FULL_STRETCH)).toBeCloseTo(1, 6);
        expect(segmentStretchFromSpeed(SEGMENT_SPEED_FOR_FULL_STRETCH * 4)).toBe(1);
    });

    it('rises on the power curve and carries the direction of travel', () => {
        const mid = (SEGMENT_STRETCH_MIN_SPEED + SEGMENT_SPEED_FOR_FULL_STRETCH) / 2;
        expect(segmentStretchFromSpeed(mid)).toBeCloseTo(0.5 ** SEGMENT_STRETCH_CURVE_POWER, 6);
        expect(segmentStretchFromSpeed(-mid)).toBeCloseTo(-(0.5 ** SEGMENT_STRETCH_CURVE_POWER), 6);
    });
});
