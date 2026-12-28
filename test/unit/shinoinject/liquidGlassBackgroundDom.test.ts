// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { makeGlass } from '../../../src/shinoinject/liquidglass';

// test/unit/shinoinject/liquidGlassBackgroundDom.test.ts
// 背景颜色浓度的 DOM 行为：缺省采用全局背景，显式 false 一个字都不写。
const mountGlass = (bgGlobal: string | null) => {
    class StubResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
    }
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = StubResizeObserver;
    const el = document.createElement('div');
    el.setAttribute('data-glass', '');
    if (bgGlobal !== null) el.setAttribute('data-glass-bg-global', bgGlobal);
    Object.defineProperty(el, 'offsetWidth', { value: 40 });
    Object.defineProperty(el, 'offsetHeight', { value: 40 });
    document.body.appendChild(el);
    makeGlass(el);
    return el;
};

describe('liquid glass global background by element', () => {
    it('writes the tinted background when the attribute is absent or true', () => {
        expect(mountGlass(null).style.backgroundColor).toContain('0.5');
        expect(mountGlass('true').style.backgroundColor).toContain('0.5');
    });

    it('leaves background untouched when the attribute is false', () => {
        expect(mountGlass('false').style.backgroundColor).toBe('');
    });

    it('picks up the attribute when it is added after the glass was mounted', () => {
        const el = mountGlass('false');
        expect(el.style.backgroundColor).toBe('');
        el.setAttribute('data-glass-bg-global', 'true');
        makeGlass(el);
        expect(el.style.backgroundColor).toContain('0.5');
    });
});
