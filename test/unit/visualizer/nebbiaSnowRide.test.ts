import { describe, expect, it } from 'vitest';
import { NebbiaSnowRide } from '@/components/visualizer/nebbia/nebbiaSnowRide';
import type { VocalEnvelope } from '@/services/analysis/vocalEnvelope';

// test/unit/visualizer/nebbiaSnowRide.test.ts
// 风雪行车的落雪强度：没分析完（没人声轨）时照 tuning 的雪量走，有轨时唱得越响雪越密，拉到 0 就不加雪。

const envelope = (levels: number[]): VocalEnvelope => ({
    fps: 50,
    db: Float32Array.from(levels),
    top: Math.max(...levels),
    onsets: new Uint32Array(),
});

describe('nebbia snow ride strength', () => {
    it('keeps the effect strength when there is no vocal envelope, and honours zero', () => {
        const ride = new NebbiaSnowRide();
        ride.snow = 1.6;
        expect(ride.strengthAt(12)).toBe(1.6);
        ride.snow = 0;
        expect(ride.strengthAt(12)).toBe(0);
    });

    it('swells the snowfall with the singing at the current time', () => {
        const ride = new NebbiaSnowRide();
        ride.snow = 2;
        const base = Array.from({ length: 400 }, (_, i) => -30 + 12 * Math.abs(Math.sin(i / 30)));
        const loud = base.slice(), soft = base.slice();
        loud[100] = -4;
        soft[100] = -30;
        ride.env = envelope(loud);
        const loudStrength = ride.strengthAt(2);
        ride.env = envelope(soft);
        const softStrength = ride.strengthAt(2);
        expect(loudStrength).toBeGreaterThan(softStrength);
        expect(softStrength).toBeGreaterThanOrEqual(ride.snow * 0.7);
        expect(loudStrength).toBeLessThanOrEqual(ride.snow * 1.3);
    });

    it('does not read past the end of a mid-track envelope', () => {
        const ride = new NebbiaSnowRide();
        ride.snow = 1;
        ride.env = envelope([-20, -10, -30]);
        expect(ride.strengthAt(100)).toBe(1);
    });
});
