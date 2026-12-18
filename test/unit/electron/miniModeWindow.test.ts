import { createRequire } from 'module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/electron/miniModeWindow.test.ts
// 迷你播放器的窗口接线（electron/miniModeWindow.cjs 的 attachMiniModeWindow / animateWindowBounds）：
// 我们改窗口尺寸时是一帧一帧 setBounds 走过去的（主进程这一层的动画，不是渲染层的 CSS），
// 动画自己的帧和收尾那一小段里的 resize 都不该被当成「用户松手」，否则动画每帧都会重新触发判断。

const require = createRequire(import.meta.url);
const {
    attachMiniModeWindow,
    animateWindowBounds,
    MINI_MODE_ANIMATION_GRACE_MS,
    MINI_MODE_RESIZE_SETTLE_MS,
    MINI_MODE_LEAVE_CONFIRM_MS,
    MINI_MODE_PROMPT_HEIGHT,
} = require('../../../electron/miniModeWindow.cjs') as {
    attachMiniModeWindow: (options: {
        win: FakeWindow;
        animationMs?: number;
        onPrompt?: (prompt: string | null) => void;
        isEligible?: () => boolean;
    }) => {
        controller: {
            phase: () => string;
            seed: (bounds: Bounds) => void;
            restoreBounds: () => Bounds | null;
        };
        answer: (accept: boolean) => boolean;
        dispose: () => void;
    };
    animateWindowBounds: (options: {
        win: FakeWindow;
        from: Bounds;
        to: Bounds;
        durationMs?: number;
        onDone?: () => void;
    }) => () => void;
    MINI_MODE_ANIMATION_GRACE_MS: number;
    MINI_MODE_RESIZE_SETTLE_MS: number;
    MINI_MODE_LEAVE_CONFIRM_MS: number;
    MINI_MODE_PROMPT_HEIGHT: number;
};

interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** 一个只记下 setBounds 和 resize 监听的窗口替身。 */
class FakeWindow {
    bounds: Bounds;
    /** 每一帧 setBounds 收到的尺寸，按先后。 */
    frames: Bounds[] = [];
    private listeners = new Set<() => void>();

    constructor(bounds: Bounds) {
        this.bounds = { ...bounds };
    }

    isDestroyed(): boolean {
        return false;
    }

    getBounds(): Bounds {
        return { ...this.bounds };
    }

    setBounds(next: Bounds): void {
        this.bounds = { ...next };
        this.frames.push({ ...next });
    }

    on(event: string, listener: () => void): void {
        if (event === 'resize') this.listeners.add(listener);
    }

    removeListener(event: string, listener: () => void): void {
        if (event === 'resize') this.listeners.delete(listener);
    }

    /** 模拟窗口报一次 resize 事件。 */
    emitResize(): void {
        for (const listener of this.listeners) listener();
    }

    get resizeListeners(): number {
        return this.listeners.size;
    }
}

const at = (width: number, height: number): Bounds => ({ x: 0, y: 0, width, height });

describe('animateWindowBounds', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('walks the window to the target frame by frame and reports the end once', () => {
        const win = new FakeWindow(at(1200, 800));
        const done = vi.fn();
        animateWindowBounds({ win, from: at(1200, 800), to: at(600, 200), durationMs: 100, onDone: done });

        vi.advanceTimersByTime(30);
        expect(win.frames.length).toBeGreaterThan(0);
        // 中间帧在起止之间，而不是一步跳过去
        expect(win.frames[0].width).toBeLessThan(1200);
        expect(win.frames[0].width).toBeGreaterThan(600);
        expect(done).not.toHaveBeenCalled();

        vi.advanceTimersByTime(200);
        expect(win.bounds).toEqual(at(600, 200));
        expect(done).toHaveBeenCalledTimes(1);
    });

    it('stops where it is when cancelled, and never reports the end', () => {
        const win = new FakeWindow(at(1200, 800));
        const done = vi.fn();
        const cancel = animateWindowBounds({ win, from: at(1200, 800), to: at(600, 200), durationMs: 100, onDone: done });
        vi.advanceTimersByTime(20);
        const framesSoFar = win.frames.length;
        cancel();
        vi.advanceTimersByTime(500);
        expect(win.frames.length).toBe(framesSoFar);
        expect(done).not.toHaveBeenCalled();
        expect(win.bounds).not.toEqual(at(600, 200));
    });
});

describe('attachMiniModeWindow', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const attach = (win: FakeWindow, prompts: Array<string | null>) => attachMiniModeWindow({
        win,
        animationMs: 60,
        onPrompt: prompt => prompts.push(prompt),
    });

    /** 走一遍拖矮 + 答「是」，停在迷你档。 */
    const enterMini = (win: FakeWindow, attached: ReturnType<typeof attach>) => {
        win.bounds = at(900, 599);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS + 400);
        attached.answer(true);
        vi.advanceTimersByTime(400);
        expect(attached.controller.phase()).toBe('mini');
    };

    /** 同一次拖动：先拉过 600 并停顿一下让 settle 触发，再缩到 400 才松手。 */
    const dragOutAndBack = (win: FakeWindow) => {
        win.bounds = at(600, 650);
        win.emitResize();
        vi.advanceTimersByTime(50);
        win.bounds = at(600, 700);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        win.bounds = at(600, 400);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
    };

    it('animates the prompt page in instead of jumping, and draws it before the window has finished growing', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());

        // 用户拖到 599 松手
        win.bounds = at(900, 599);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);

        // 提示页先出来，窗口还在长
        expect(prompts).toEqual(['enter']);
        vi.advanceTimersByTime(20);
        expect(win.bounds.height).not.toBe(MINI_MODE_PROMPT_HEIGHT);
        expect(win.bounds.height).toBeLessThan(599);

        vi.advanceTimersByTime(200);
        expect(win.bounds).toEqual(at(600, MINI_MODE_PROMPT_HEIGHT));
    });

    it('does not treat the frames of its own animation as the user letting go', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());

        win.bounds = at(900, 599);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        // 动画进行中，窗口自己报了 resize（真实窗口就是这样）
        for (let step = 0; step < 3; step += 1) {
            vi.advanceTimersByTime(16);
            win.emitResize();
        }
        // 提示页只出来过一次，没有因为自己的帧再问一遍
        expect(prompts).toEqual(['enter']);
        expect(attached.controller.phase()).toBe('askingEnter');
    });

    it('stays quiet through the grace period after the animation, then listens again', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());

        win.bounds = at(900, 599);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        vi.advanceTimersByTime(200);
        expect(win.bounds).toEqual(at(600, MINI_MODE_PROMPT_HEIGHT));

        // 收尾里晚到的 resize 不算一次松手
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_ANIMATION_GRACE_MS - 10);
        expect(prompts).toEqual(['enter']);

        // 收尾过去了，用户真的动窗口就又听得到
        vi.advanceTimersByTime(50);
        win.bounds = at(600, 640);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        expect(attached.controller.phase()).toBe('askingEnter');
    });

    it('animates the answer to the mini player and back out', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());

        win.bounds = at(900, 599);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        vi.advanceTimersByTime(200);

        expect(attached.answer(true)).toBe(true);
        expect(prompts).toEqual(['enter', null]);
        // 动画起点是提示页的 600×提示页高度，所以宽度不再变，高度往 100 收
        expect(win.bounds.height).toBeLessThanOrEqual(MINI_MODE_PROMPT_HEIGHT);
        vi.advanceTimersByTime(200);
        expect(win.bounds).toEqual(at(600, 100));
    });

    it('treats a drag above 600 and back as one gesture, asking to exit instead of enter', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());
        enterMini(win, attached);

        dragOutAndBack(win);
        // 拉过 600 的停顿没有提交退出，记住的正常尺寸也没被 600×700 覆盖。
        expect(attached.controller.phase()).toBe('askingExit');
        expect(prompts).toContain('exit');
        expect(attached.controller.restoreBounds()).toEqual(at(1200, 800));

        // 取消：回到 600×100，而不是拖出来的 600×700。
        attached.answer(false);
        vi.advanceTimersByTime(400);
        expect(attached.controller.phase()).toBe('mini');
        expect(win.bounds).toEqual(at(600, 100));
    });

    it('restores the remembered normal size when that same drag is confirmed', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());
        enterMini(win, attached);

        dragOutAndBack(win);
        attached.answer(true);
        vi.advanceTimersByTime(400);
        expect(attached.controller.phase()).toBe('normal');
        expect(win.bounds).toEqual(at(1200, 800));
    });

    it('commits the exit after a pull above 600 really settles', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        attached.controller.seed(win.getBounds());
        enterMini(win, attached);

        win.bounds = at(600, 700);
        win.emitResize();
        vi.advanceTimersByTime(MINI_MODE_RESIZE_SETTLE_MS);
        expect(attached.controller.phase()).toBe('leavingMini');
        expect(attached.controller.restoreBounds()).toEqual(at(1200, 800));

        // 真的松手了：安静够久就落定退出，并记住用户拉到的尺寸。
        vi.advanceTimersByTime(MINI_MODE_LEAVE_CONFIRM_MS);
        expect(attached.controller.phase()).toBe('normal');
        expect(attached.controller.restoreBounds()).toEqual(at(600, 700));
    });

    it('stops listening when disposed', () => {
        const win = new FakeWindow(at(1200, 800));
        const prompts: Array<string | null> = [];
        const attached = attach(win, prompts);
        expect(win.resizeListeners).toBe(1);
        attached.dispose();
        expect(win.resizeListeners).toBe(0);
    });
});
