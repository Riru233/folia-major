// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// 设置面板里的粘连阈值要一路走到运行时：store → localStorage → liquidStick。这里把存储放在内存里，
// 并在模块加载前给动画帧打桩，免得 store 的 commit 触发采样循环。
const storage = vi.hoisted(() => {
    const items = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => items.get(key) ?? null,
            setItem: (key: string, value: string) => { items.set(key, String(value)); },
            removeItem: (key: string) => { items.delete(key); },
            clear: () => { items.clear(); },
            key: (index: number) => Array.from(items.keys())[index] ?? null,
            get length() { return items.size; },
        },
    });
    Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: () => 1 });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, value: () => {} });
    return items;
});

import { useLiquidGlassSettingsStore } from '../../../src/stores/useLiquidGlassSettingsStore';
import { liquidStickParams } from '../../../src/shinoinject/liquidStick';
import { LIQUID_GLASS_STORAGE_KEYS } from '../../../src/shinoinject/liquidglass';

const initial = useLiquidGlassSettingsStore.getState();

beforeEach(() => {
    useLiquidGlassSettingsStore.setState(initial, true);
    storage.clear();
});

describe('液态玻璃的粘连阈值设置', () => {
    it('调开始距离时把松开距离顶到它之上，运行时与持久化一起更新', () => {
        useLiquidGlassSettingsStore.getState().handleSetLiquidStickAttach(40);

        expect(useLiquidGlassSettingsStore.getState()).toMatchObject({ stickAttach: 40, stickDetach: 42 });
        expect(liquidStickParams()).toMatchObject({ attach: 40, detach: 42 });
        expect(storage.get(LIQUID_GLASS_STORAGE_KEYS.stickAttach)).toBe('40');
        expect(storage.get(LIQUID_GLASS_STORAGE_KEYS.stickDetach)).toBe('42');
    });

    it('调松开距离时把开始距离压到它之下，不会形成反过来的迟滞', () => {
        useLiquidGlassSettingsStore.getState().handleSetLiquidStickDetach(20);

        expect(useLiquidGlassSettingsStore.getState()).toMatchObject({ stickAttach: 18, stickDetach: 20 });
        expect(liquidStickParams()).toMatchObject({ attach: 18, detach: 20 });
    });

    it('整组导入两项都照收，超量程的按玻璃参数的量程钳住', () => {
        useLiquidGlassSettingsStore.getState().handleSetLiquidGlassParams({
            stickAttach: 12,
            stickDetach: 50,
        });
        expect(useLiquidGlassSettingsStore.getState()).toMatchObject({ stickAttach: 12, stickDetach: 50 });
        expect(liquidStickParams()).toMatchObject({ attach: 12, detach: 50 });

        useLiquidGlassSettingsStore.getState().handleSetLiquidGlassParams({
            stickAttach: 120,
            stickDetach: 500,
        });
        expect(useLiquidGlassSettingsStore.getState()).toMatchObject({ stickAttach: 80, stickDetach: 96 });
        expect(liquidStickParams()).toMatchObject({ attach: 80, detach: 96 });
    });

    it('恢复默认把两项一起复位', () => {
        useLiquidGlassSettingsStore.getState().handleSetLiquidStickAttach(40);
        useLiquidGlassSettingsStore.getState().resetLiquidGlassParams();

        expect(useLiquidGlassSettingsStore.getState()).toMatchObject({
            stickAttach: initial.stickAttach,
            stickDetach: initial.stickDetach,
        });
        expect(liquidStickParams()).toMatchObject({ attach: initial.stickAttach, detach: initial.stickDetach });
    });
});
