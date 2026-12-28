// test/unit/settings/toggleThumb.test.ts
// The switch thumb's geometry and stretch: where a pointer may put it, which side a release lands
// on, and how the speed of the hand turns into a shape. The curve is Grid3D's; these checks pin the
// two-stop version of it.

import { describe, expect, it } from 'vitest';
import {
    SPEED_FOR_FULL_STRETCH,
    STRETCH_CURVE_POWER,
    STRETCH_MIN_SPEED,
    THUMB_OFF_LEFT,
    THUMB_ON_LEFT,
    THUMB_SIZE,
    isOnSide,
    isThumbAtEdge,
    stretchAmountForDrag,
    stretchAmountFromSpeed,
    thumbLeftForPointer,
} from '../../../src/components/modal/settings/kit/toggleThumb';

describe('the thumb under a pointer', () => {
    it('puts its centre under the pointer', () => {
        expect(thumbLeftForPointer(20)).toBe(20 - THUMB_SIZE / 2);
    });

    it('stops at both ends of its travel', () => {
        expect(thumbLeftForPointer(0)).toBe(THUMB_OFF_LEFT);
        expect(thumbLeftForPointer(-50)).toBe(THUMB_OFF_LEFT);
        expect(thumbLeftForPointer(1000)).toBe(THUMB_ON_LEFT);
    });

    it('reaches the on side only past the middle of the travel', () => {
        const middle = (THUMB_OFF_LEFT + THUMB_ON_LEFT) / 2;
        expect(isOnSide(middle)).toBe(false);
        expect(isOnSide(middle + 0.5)).toBe(true);
        expect(isOnSide(THUMB_ON_LEFT)).toBe(true);
        expect(isOnSide(THUMB_OFF_LEFT)).toBe(false);
    });

    it('counts as at an end within half a pixel of either stop', () => {
        expect(isThumbAtEdge(THUMB_OFF_LEFT)).toBe(true);
        expect(isThumbAtEdge(THUMB_OFF_LEFT + 0.4)).toBe(true);
        expect(isThumbAtEdge(THUMB_ON_LEFT)).toBe(true);
        expect(isThumbAtEdge(THUMB_ON_LEFT - 0.4)).toBe(true);
        expect(isThumbAtEdge((THUMB_OFF_LEFT + THUMB_ON_LEFT) / 2)).toBe(false);
    });
});

describe('the stretch of the thumb', () => {
    it('does not change shape at or below the minimum speed', () => {
        expect(stretchAmountFromSpeed(0)).toBe(0);
        expect(stretchAmountFromSpeed(STRETCH_MIN_SPEED)).toBe(0);
        expect(stretchAmountFromSpeed(-(STRETCH_MIN_SPEED - 1))).toBe(0);
        expect(stretchAmountFromSpeed(Number.NaN)).toBe(0);
    });

    it('is fully stretched at the top speed and capped after it', () => {
        expect(stretchAmountFromSpeed(SPEED_FOR_FULL_STRETCH)).toBeCloseTo(1, 6);
        expect(stretchAmountFromSpeed(SPEED_FOR_FULL_STRETCH * 4)).toBe(1);
    });

    it('rises on the power curve, not in a straight line', () => {
        const mid = (STRETCH_MIN_SPEED + SPEED_FOR_FULL_STRETCH) / 2;
        expect(stretchAmountFromSpeed(mid)).toBeCloseTo(0.5 ** STRETCH_CURVE_POWER, 6);
    });

    it('carries the direction of travel when gliding on its own', () => {
        const right = stretchAmountFromSpeed(SPEED_FOR_FULL_STRETCH);
        expect(right).toBeGreaterThan(0);
        expect(stretchAmountFromSpeed(-SPEED_FOR_FULL_STRETCH)).toBe(-right);
    });

    it('signs a dragged thumb by being at an end, not by the drag direction', () => {
        const mid = (STRETCH_MIN_SPEED + SPEED_FOR_FULL_STRETCH) / 2;
        expect(stretchAmountForDrag(mid, false)).toBeGreaterThan(0);
        expect(stretchAmountForDrag(-mid, false)).toBeGreaterThan(0);
        expect(stretchAmountForDrag(mid, true)).toBeLessThan(0);
        expect(stretchAmountForDrag(-mid, true)).toBeLessThan(0);
        expect(stretchAmountForDrag(0, true)).toBe(0);
    });
});
