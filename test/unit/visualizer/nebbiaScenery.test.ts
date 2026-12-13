import { describe, expect, it } from 'vitest';
import { normalizeNebbiaTuning } from '@/components/visualizer/nebbia/tuning';
import { nebbiaFrameUniforms } from '@/components/visualizer/nebbia/nebbiaFrameUniforms';
import { DEFAULT_NEBBIA_TUNING, NEBBIA_SCENERY } from '@/components/visualizer/nebbia/types';
import type { NebbiaSpot } from '@/components/visualizer/nebbia/nebbiaSpot';
import { nebbiaBeatEffectOnScreen, nebbiaSeesThrough, nebbiaWindowScene } from '@/components/visualizer/nebbia/nebbiaBehind';
import { collectVisualizerTunings, normalizeVisualizerTunings, type VisualizerTuningBundle } from '@/components/visualizer/tuningRegistry';
import { BEAT_EFFECT_IDS } from '@/services/beatFx/beatEffects';

// test/unit/visualizer/nebbiaScenery.test.ts
// 雾笺窗外的开关和雨：存着的值怎么读回来（可以全关，旧的没有这项就全开、雨斜着），和交给着色器的位、聚光灯强度；
// 窗外是街景还是共用背景，播放页透明时总是透出后面。

const spot = { x: 100, y: 100, r: 50, i: 1 } as unknown as NebbiaSpot;
const uniforms = (scenery: typeof DEFAULT_NEBBIA_TUNING.scenery) => (
    nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, scenery }, [0, 0], spot, 800, 600, 0)
);

describe('nebbia scenery toggles', () => {
    it('opens every part for a tuning saved before the toggles existed', () => {
        expect(normalizeNebbiaTuning({ mist: 0.5 }).scenery).toEqual([...NEBBIA_SCENERY]);
    });

    it('keeps everything off, drops unknown parts and puts the rest in order', () => {
        expect(normalizeNebbiaTuning({ scenery: [] }).scenery).toEqual([]);
        expect(normalizeNebbiaTuning({ scenery: ['road', 'ufo', 'spot'] }).scenery).toEqual(['spot', 'road']);
    });

    it('maps the parts to the shader bits (rain slanted by default) and turns the spotlight off through its intensity', () => {
        const all = uniforms([...NEBBIA_SCENERY]);
        expect(all.scenery).toBe(1 | 2 | 4 | 8 | 16 | 32);
        expect(all.spotI).toBeGreaterThan(0);
        const some = uniforms(['buildings', 'cars']);
        expect(some.scenery).toBe(1 | 4 | 16 | 32);
        expect(some.spotI).toBe(0);
        expect(uniforms([]).scenery).toBe(16 | 32);
    });

    it('reads the rain setting and puts it in the shader bits', () => {
        expect(normalizeNebbiaTuning({}).rain).toBe('slant');
        expect(normalizeNebbiaTuning({ rain: 'straight' }).rain).toBe('straight');
        expect(normalizeNebbiaTuning({ rain: 'hail' }).rain).toBe('slant');
        const bits = (rain: typeof DEFAULT_NEBBIA_TUNING.rain) => (
            nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, scenery: [], rain }, [0, 0], spot, 800, 600, 0).scenery
        );
        expect([bits('slant'), bits('straight'), bits('off')]).toEqual([16 | 32, 16, 0]);
    });

    it('reads what is outside the window and sees through for the background or a transparent page', () => {
        expect(normalizeNebbiaTuning({}).behind).toBe('night');
        expect(normalizeNebbiaTuning({ behind: 'backdrop' }).behind).toBe('backdrop');
        expect(normalizeNebbiaTuning({ behind: 'moon' }).behind).toBe('night');
        const night = DEFAULT_NEBBIA_TUNING, backdrop = { ...DEFAULT_NEBBIA_TUNING, behind: 'backdrop' as const };
        expect(nebbiaSeesThrough(night, undefined)).toBe(false);
        expect(nebbiaSeesThrough(night, { transparent: true })).toBe(true);
        expect(nebbiaSeesThrough(backdrop, undefined)).toBe(true);
        // 样式小图把背景标成透明表示不画背景，不算播放页透明
        expect(nebbiaSeesThrough(night, { transparent: true }, true)).toBe(false);
        expect(nebbiaSeesThrough(backdrop, { transparent: true }, true)).toBe(true);
    });

    it('reads the snowy street, pairs it with snow glass and runs snow instead of rain', () => {
        expect(normalizeNebbiaTuning({ behind: 'snowNight' }).behind).toBe('snowNight');
        // 风雪街道配融雪（玻璃跟窗外绑定，存着的别的玻璃也重算）
        expect(normalizeNebbiaTuning({ behind: 'snowNight' }).glass).toBe('snow');
        expect(normalizeNebbiaTuning({ behind: 'snowNight', glass: 'rain' }).glass).toBe('snow');
        const snowNight = { ...DEFAULT_NEBBIA_TUNING, behind: 'snowNight' as const };
        expect(nebbiaWindowScene(snowNight.behind)).toBe('snowNight');
        expect(nebbiaWindowScene('night')).toBe('night');
        expect(nebbiaWindowScene('aquarium')).toBe('aquarium');
        expect(nebbiaWindowScene('backdrop')).toBe('night');
        expect(nebbiaSeesThrough(snowNight, undefined)).toBe(false);
        // 雪夜不下雨，不管玻璃和雨的选项怎么设
        expect(nebbiaFrameUniforms({ ...snowNight, glass: 'rain', rain: 'slant' }, [0, 0], spot, 800, 600, 0).scenery).toBe(1 | 2 | 4 | 8);
        // 着色器靠 uSnowNight 把湿路面换成雪地、画雪人；水族箱不置位
        expect(nebbiaFrameUniforms(snowNight, [0, 0], spot, 800, 600, 0).snowNight).toBe(1);
        expect(nebbiaFrameUniforms(DEFAULT_NEBBIA_TUNING, [0, 0], spot, 800, 600, 0).snowNight).toBe(0);
        expect(nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, behind: 'aquarium' }, [0, 0], spot, 800, 600, 0).snowNight).toBe(0);
        // 雪地亮度：滑杆 0..1 按主题映射到深色 0..0.33 / 浅色 0.67..1；浅色还置 uDay 画白天
        const light = (v: number, daylight: boolean) => nebbiaFrameUniforms({ ...snowNight, snowGroundLight: v }, [0, 0], spot, 800, 600, 0, null, daylight);
        expect(light(0, false).snowLight).toBeCloseTo(0);
        expect(light(1, false).snowLight).toBeCloseTo(0.33);
        expect(light(0, true).snowLight).toBeCloseTo(0.67);
        expect(light(1, true).snowLight).toBeCloseTo(1);
        expect(light(0.5, false).snowLight).toBeCloseTo(0.165);
        expect(light(0.5, true).snowLight).toBeCloseTo(0.835);
        expect(light(0.5, false).day).toBe(0);
        expect(light(0.5, true).day).toBe(1);
        expect(nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, behind: 'aquarium' }, [0, 0], spot, 800, 600, 0, null, true).day).toBe(0);
    });

    it('draws the rainy street as a daytime city in the light theme and a rainy night in the dark one', () => {
        const day = (behind: typeof DEFAULT_NEBBIA_TUNING.behind, daylight: boolean) => (
            nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, behind }, [0, 0], spot, 800, 600, 0, null, daylight).day
        );
        expect(day('night', true)).toBe(1);
        expect(day('night', false)).toBe(0);
        expect(day('backdrop', true)).toBe(0);
    });

    it('gives each view outside its own beat effect: drizzle ride, snow ride, aqua beat, and drizzle ride for the background', () => {
        const onScreen = (behind: typeof DEFAULT_NEBBIA_TUNING.behind) => (id: string) => nebbiaBeatEffectOnScreen(id,
            collectVisualizerTunings({ nebbiaTuning: { ...DEFAULT_NEBBIA_TUNING, behind } }));
        expect(onScreen('snowNight')(BEAT_EFFECT_IDS.nebbiaSnowRide)).toBe(true);
        expect(onScreen('snowNight')(BEAT_EFFECT_IDS.nebbiaDrizzleRide)).toBe(false);
        expect(onScreen('snowNight')(BEAT_EFFECT_IDS.nebbiaAquaBeat)).toBe(false);
        expect(onScreen('night')(BEAT_EFFECT_IDS.nebbiaSnowRide)).toBe(false);
        expect(onScreen('night')(BEAT_EFFECT_IDS.nebbiaDrizzleRide)).toBe(true);
        expect(onScreen('night')(BEAT_EFFECT_IDS.nebbiaAquaBeat)).toBe(false);
        expect(onScreen('aquarium')(BEAT_EFFECT_IDS.nebbiaAquaBeat)).toBe(true);
        expect(onScreen('aquarium')(BEAT_EFFECT_IDS.nebbiaDrizzleRide)).toBe(false);
        // 共用背景不画窗外，动感按细雨都市的来
        expect(onScreen('backdrop')(BEAT_EFFECT_IDS.nebbiaDrizzleRide)).toBe(true);
        expect(onScreen('backdrop')(BEAT_EFFECT_IDS.nebbiaSnowRide)).toBe(false);
        expect(onScreen('backdrop')(BEAT_EFFECT_IDS.nebbiaAquaBeat)).toBe(false);
    });

    it('keeps the aquarium as a scene of its own, lit from above the water', () => {
        expect(normalizeNebbiaTuning({ behind: 'aquarium' }).behind).toBe('aquarium');
        const aquarium = { ...DEFAULT_NEBBIA_TUNING, behind: 'aquarium' as const };
        expect(nebbiaSeesThrough(aquarium, undefined)).toBe(false);
        expect(nebbiaSeesThrough(aquarium, { transparent: true })).toBe(true);
        const aqua = { jelly: new Float32Array(96), jellyColor: new Float32Array(96), count: 0, bubbles: 0.6, sway: new Float32Array(4), weedIdle: 1, bursts: new Float32Array(48), burstCount: 0, beatRows: 0, spotScale: 1 };
        const street = nebbiaFrameUniforms(DEFAULT_NEBBIA_TUNING, [0, 0], spot, 800, 600, 0);
        const tank = nebbiaFrameUniforms(aquarium, [0, 0], spot, 800, 600, 0, aqua);
        expect(street.aqua).toBeNull();
        expect(tank.aqua).toBe(aqua);
        expect(tank.spotSrc[1]).toBeLessThan(0);
        expect(street.spotSrc[1]).toBeGreaterThan(0.5);
    });

    it('reads the aquarium sliders within their limits', () => {
        expect(normalizeNebbiaTuning({}).jellies).toBe(DEFAULT_NEBBIA_TUNING.jellies);
        expect(normalizeNebbiaTuning({ jellies: 99, jellySize: 0.1, bubbles: 2 })).toMatchObject({ jellies: 24, jellySize: 0.5, bubbles: 1 });
        expect(normalizeNebbiaTuning({ dew: 9, dewSize: 0, dewGlint: -1 })).toMatchObject({ dew: 1.5, dewSize: 0.5, dewGlint: 0 });
    });

    it('binds the glass to the view outside, so a stored or imported mismatch comes back as the pair', () => {
        expect(normalizeNebbiaTuning({}).glass).toBe('rain');
        expect(normalizeNebbiaTuning({ behind: 'aquarium' }).glass).toBe('dew');
        expect(normalizeNebbiaTuning({ behind: 'snowNight' }).glass).toBe('snow');
        expect(normalizeNebbiaTuning({ behind: 'backdrop' }).glass).toBe('rain');
        // 存过的混搭（旧配置、别处导进来的）也按窗外重算，不单独选
        expect(normalizeNebbiaTuning({ behind: 'aquarium', glass: 'rain' }).glass).toBe('dew');
        expect(normalizeNebbiaTuning({ behind: 'night', glass: 'dew' }).glass).toBe('rain');
        expect(normalizeNebbiaTuning({ behind: 'snowNight', glass: 'rain' }).glass).toBe('snow');
        expect(normalizeNebbiaTuning({ glass: 'mist' }).glass).toBe('rain');
        expect(nebbiaFrameUniforms({ ...DEFAULT_NEBBIA_TUNING, dewGlint: 1.4 }, [0, 0], spot, 800, 600, 0).dewGlint).toBe(1.4);
    });

    it('reads a bundle from a link back through each style, so a code written before the binding lands on the pair too', () => {
        // OBS 链接里的配置码没经设置 store：水族箱配雨窗这种旧搭配也要按窗外纠正，不然画出来和面板、效果都对不上
        const fromCode = { nebbia: { ...DEFAULT_NEBBIA_TUNING, behind: 'aquarium', glass: 'rain' } } as unknown as VisualizerTuningBundle;
        expect(normalizeVisualizerTunings(fromCode) as unknown as { nebbia: unknown })
            .toMatchObject({ nebbia: { behind: 'aquarium', glass: 'dew' } });
        // 不归任何样式管的键照旧交出去
        const unknown = { unknownStyle: { a: 1 } } as unknown as VisualizerTuningBundle;
        expect(normalizeVisualizerTunings(unknown)).toEqual({ unknownStyle: { a: 1 } });
    });
});
