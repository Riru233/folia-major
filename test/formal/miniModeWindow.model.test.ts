import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/miniModeWindow.model.test.ts
// 迷你播放器阶段机（electron/miniModeWindow.cjs 的 createMiniModeController）的有界穷举模型：
// 建窗时记一次尺寸、用户松手把窗口拖到某个高度、窗口把自己刚设的尺寸当 resize 事件回声一次、
// 拖过 600 的退出安静够久后落定、用户对提示页回答「是」或「否」，这些动作的所有交错。
//
// 要保证的是：提示页和阶段一一对应（正常/迷你/往外拉时没有提示页）；迷你档里窗口就是 600×100，问的时候就是 600×200；
// 记住的正常尺寸永远不矮于 600；拖过 600 的停顿不改写记住的尺寸，没落定时又缩回 600 以下是问「要不要出去」而不是
// 「要不要进迷你」；程序自己设完尺寸跟来的那次 resize 事件不被当成用户在拖（不然迷你档里刚缩好就又
// 问要不要出去）；不在问的时候回答不起作用；放着不管（把回声收掉、问题都答「否」）最终回到正常档，窗口回到记住的尺寸。

const require = createRequire(import.meta.url);

interface ControllerEffect {
    bounds: { x: number; y: number; width: number; height: number };
    prompt: 'enter' | 'exit' | null;
}

interface Controller {
    phase: () => 'normal' | 'askingEnter' | 'mini' | 'leavingMini' | 'askingExit';
    prompt: () => 'enter' | 'exit' | null;
    restoreBounds: () => { x: number; y: number; width: number; height: number } | null;
    seed: (bounds: Bounds) => void;
    onResize: (bounds: Bounds) => ControllerEffect | null;
    answer: (accept: boolean, bounds: Bounds) => ControllerEffect | null;
    confirmLeave: (bounds: Bounds) => void;
}

interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}

const { createMiniModeController } = require('../../electron/miniModeWindow.cjs') as {
    createMiniModeController: (options?: {
        width?: number;
        miniHeight?: number;
        promptHeight?: number;
        enterBelowHeight?: number;
        openTolerance?: number;
        fallbackBounds?: { width: number; height: number };
        clamp?: (bounds: Bounds) => Bounds;
    }) => Controller;
};

const WIDTH = 600;
const MINI_HEIGHT = 100;
const PROMPT_HEIGHT = 200;
const ENTER_BELOW = 600;
const OPEN_TOLERANCE = 20;
/** 用户拖出来的宽度：和程序设的 600 不同，所以任何一次用户拖动都不可能是回声。 */
const USER_WIDTH = 900;
/** 用户可能拖到的高度：正常档、正好在分界上、分界下一格、提示页高度、比迷你档高一点点（在容差里）、明显更高。 */
const USER_HEIGHTS = [800, 601, 599, 400, 150, 101] as const;

interface System {
    controller: Controller;
    /** 窗口现在的尺寸：程序设的、用户拖的，都在这里。 */
    bounds: Bounds;
    /** 上一次程序设过尺寸、窗口还没把这个尺寸当 resize 事件报回来。 */
    echoPending: boolean;
}

interface Observed {
    phase: string;
    prompt: string | null;
    bounds: Bounds;
    restore: Bounds | null;
    echoPending: boolean;
}

const windowAt = (height: number): Bounds => ({ x: 0, y: 0, width: USER_WIDTH, height });

/** 把一次效果设到窗口上；程序设过尺寸就要等窗口报一次 resize 回来。 */
const applyEffect = (system: System, effect: ControllerEffect | null): void => {
    if (!effect) return;
    system.bounds = { ...effect.bounds };
    system.echoPending = true;
};

const model: FormalModel<System, Observed> = {
    name: 'miniModeWindow',
    setup: (): System => ({
        controller: createMiniModeController({
            width: WIDTH,
            miniHeight: MINI_HEIGHT,
            promptHeight: PROMPT_HEIGHT,
            enterBelowHeight: ENTER_BELOW,
            openTolerance: OPEN_TOLERANCE,
            fallbackBounds: { width: 1200, height: 800 },
        }),
        bounds: windowAt(800),
        echoPending: false,
    }),
    actions: (system: System): FormalAction<System>[] => {
        const actions: FormalAction<System>[] = [
            {
                label: 'seed',
                run: (target) => {
                    target.controller.seed(target.bounds);
                },
            },
            {
                // 安静够久，拖过 600 的那次退出落定。
                label: 'confirm leave',
                run: (target) => {
                    target.controller.confirmLeave(target.bounds);
                },
            },
            {
                label: 'answer yes',
                run: (target) => applyEffect(target, target.controller.answer(true, target.bounds)),
            },
            {
                label: 'answer no',
                run: (target) => applyEffect(target, target.controller.answer(false, target.bounds)),
            },
        ];
        // 回声是「窗口把程序刚设过的尺寸报回来」：没有欠着的回声时不存在这个动作。
        if (system.echoPending) {
            actions.push({
                label: 'echo',
                run: (target) => {
                    target.echoPending = false;
                    applyEffect(target, target.controller.onResize(target.bounds));
                },
            });
        }
        for (const height of USER_HEIGHTS) {
            actions.push({
                label: `resize ${height}`,
                run: (target) => {
                    // 用户拖出来的尺寸不是回声：先把它交上去，再看要不要设窗口。
                    target.bounds = windowAt(height);
                    target.echoPending = false;
                    applyEffect(target, target.controller.onResize(target.bounds));
                },
            });
        }
        return actions;
    },
    observe: (system: System): Observed => ({
        phase: system.controller.phase(),
        prompt: system.controller.prompt(),
        bounds: system.bounds,
        restore: system.controller.restoreBounds(),
        echoPending: system.echoPending,
    }),
    invariants: {
        'prompt matches the phase': (_observed, system) => {
            const phase = system.controller.phase();
            const prompt = system.controller.prompt();
            const expected = phase === 'askingEnter' ? 'enter' : phase === 'askingExit' ? 'exit' : null;
            return prompt === expected ? null : `阶段 ${phase} 的提示页应是 ${expected}，实际 ${prompt}`;
        },
        'mini window is 600×100': (_observed, system) => (
            system.controller.phase() !== 'mini'
                ? null
                : (system.bounds.width === WIDTH && system.bounds.height === MINI_HEIGHT
                    ? null
                    : `迷你档的窗口是 ${system.bounds.width}×${system.bounds.height}`)
        ),
        'prompt window is 600×200': (_observed, system) => {
            const phase = system.controller.phase();
            if (phase !== 'askingEnter' && phase !== 'askingExit') return null;
            return system.bounds.width === WIDTH && system.bounds.height === PROMPT_HEIGHT
                ? null
                : `问 ${phase} 时窗口是 ${system.bounds.width}×${system.bounds.height}`;
        },
        'the remembered size is never below the entry line': (_observed, system) => {
            const restore = system.controller.restoreBounds();
            return restore === null || restore.height >= ENTER_BELOW ? null : `记住的尺寸高 ${restore.height}`;
        },
    },
    transitions: {
        'the echo of our own setBounds is not a user resize': (before, label, after) => {
            if (label !== 'echo') return null;
            const same = before.phase === after.phase && before.prompt === after.prompt;
            return same ? null : `回声把 ${before.phase}/${before.prompt} 变成了 ${after.phase}/${after.prompt}`;
        },
        'an answer only moves the phase it was asked in': (before, label, after) => {
            if (!label.startsWith('answer')) return null;
            if (before.phase === 'normal' || before.phase === 'mini' || before.phase === 'leavingMini') {
                return before.phase === after.phase ? null : `不在问的时候回答把 ${before.phase} 变成了 ${after.phase}`;
            }
            const expected = label === 'answer yes'
                ? (before.phase === 'askingEnter' ? 'mini' : 'normal')
                : (before.phase === 'askingEnter' ? 'normal' : 'mini');
            return after.phase === expected ? null : `在 ${before.phase} 答 ${label} 去了 ${after.phase}，应是 ${expected}`;
        },
        'a user drag above the entry line never asks': (before, label, after) => {
            const match = /^resize (\d+)$/.exec(label);
            if (!match) return null;
            const height = Number(match[1]);
            if (height < ENTER_BELOW || before.phase !== 'normal') return null;
            return after.prompt === null ? null : `拖到 ${height} 也问了 ${after.prompt}`;
        },
        'pulling the mini window back above the entry line leaves without asking': (before, label, after) => {
            const match = /^resize (\d+)$/.exec(label);
            if (!match || before.phase !== 'mini') return null;
            const height = Number(match[1]);
            if (height < ENTER_BELOW) return null;
            if (after.phase !== 'leavingMini' || after.prompt !== null) {
                return `迷你档里拖到 ${height} 后是 ${after.phase}/${after.prompt}，应先记着往外拉且不问`;
            }
            return after.bounds.height === height ? null : `拖动中窗口被改成了 ${after.bounds.height}，用户拉到了 ${height}`;
        },
        'the provisional exit keeps the remembered normal size': (before, label, after) => {
            const match = /^resize (\d+)$/.exec(label);
            if (!match || before.phase !== 'mini') return null;
            if (Number(match[1]) < ENTER_BELOW) return null;
            return JSON.stringify(before.restore) === JSON.stringify(after.restore)
                ? null
                : `拖出迷你档的停顿改写了记住的正常尺寸：${JSON.stringify(before.restore)} → ${JSON.stringify(after.restore)}`;
        },
        'coming back below the line before the drag settles asks to exit': (before, label, after) => {
            const match = /^resize (\d+)$/.exec(label);
            if (!match || before.phase !== 'leavingMini') return null;
            const height = Number(match[1]);
            if (height >= ENTER_BELOW || height <= MINI_HEIGHT + OPEN_TOLERANCE) return null;
            return after.phase === 'askingExit' && after.prompt === 'exit'
                ? null
                : `拉过 600 又缩回 ${height} 后是 ${after.phase}/${after.prompt}，应问要不要出去`;
        },
        'confirming the provisional exit commits it': (before, label, after) => {
            if (label !== 'confirm leave' || before.phase !== 'leavingMini') return null;
            return after.phase === 'normal' && after.prompt === null
                ? null
                : `安静够久后落定成了 ${after.phase}/${after.prompt}，应回正常档且不问`;
        },
    },
    eventually: {
        'taking the echoes and answering every prompt ends without a prompt up': {
            drive: (system: System) => {
                for (let step = 0; step < 12; step += 1) {
                    if (system.echoPending) {
                        system.echoPending = false;
                        applyEffect(system, system.controller.onResize(system.bounds));
                        continue;
                    }
                    if (system.controller.phase() === 'leavingMini') {
                        system.controller.confirmLeave(system.bounds);
                        continue;
                    }
                    if (system.controller.phase() === 'askingEnter' || system.controller.phase() === 'askingExit') {
                        applyEffect(system, system.controller.answer(false, system.bounds));
                        continue;
                    }
                    return;
                }
                throw new Error('没在有限步内停下来');
            },
            // 停在正常档或迷你档都行（迷你档是用户选的），但不能停在「还挂着提示页」或者「还欠一次回声」。
            holds: (observed, system) => {
                if (observed.echoPending) return '还欠一次自己设过尺寸的回声';
                if (observed.prompt !== null) return `提示页还挂着：${observed.prompt}`;
                if (observed.phase !== 'normal' && observed.phase !== 'mini') return `停在了 ${observed.phase}`;
                if (observed.phase === 'mini' && (observed.bounds.width !== 600 || observed.bounds.height !== 100)) {
                    return `迷你档的窗口是 ${observed.bounds.width}×${observed.bounds.height}`;
                }
                if (observed.phase === 'normal' && system.controller.restoreBounds() !== null && observed.bounds.height < 600) {
                    return `回到正常档却还是矮窗口 ${observed.bounds.height}`;
                }
                return null;
            },
        },
    },
    // 一次完整的来回（拖矮 → 答是 → 拉高 → 答是 → 回到正常）再加上回声和重复回答，8 步走得完。
    maxDepth: 8,
    maxStates: 4000,
};

describe('mini player window (electron/miniModeWindow.cjs)', () => {
    it('keeps its promises over every order of resize, echo and answer', async () => {
        const result = await explore(model);
        expect(result.exhausted, '深度不够：结论只对这几步以内成立').toBe(true);
        expect(result.states).toBeGreaterThan(20);
    });

    it('goes to 600×100 when the prompt is accepted, and back when it is not', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        controller.seed(windowAt(800));
        // 拖到 599 松手：问，窗口变成 600×200
        const asked = controller.onResize(windowAt(599));
        expect(asked).toEqual({ bounds: { x: 0, y: 0, width: 600, height: 200 }, prompt: 'enter' });
        // 回声不算一次拖动
        expect(controller.onResize({ x: 0, y: 0, width: 600, height: 200 })).toBeNull();
        // 答「是」：600×100
        expect(controller.answer(true, { x: 0, y: 0, width: 600, height: 200 }))
            .toEqual({ bounds: { x: 0, y: 0, width: 600, height: 100 }, prompt: null });
    });

    it('remembers the last normal size above the line and restores it when the prompt is declined', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        controller.seed(windowAt(800));
        // 一路拖下来：601 还被记着，599 才问
        expect(controller.onResize(windowAt(601))).toBeNull();
        expect(controller.restoreBounds()).toEqual(windowAt(601));
        controller.onResize(windowAt(599));
        expect(controller.answer(false, { x: 0, y: 0, width: 600, height: 200 }))
            .toEqual({ bounds: windowAt(601), prompt: null });
    });

    it('asks to leave once the mini window is pulled taller, and ignores small jitter', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        controller.seed(windowAt(800));
        controller.onResize(windowAt(599));
        controller.onResize({ x: 0, y: 0, width: 600, height: 200 });
        controller.answer(true, { x: 0, y: 0, width: 600, height: 200 });
        controller.onResize({ x: 0, y: 0, width: 600, height: 100 });
        // 容差以内：还在迷你档，窗口被钉回 600×100
        expect(controller.onResize({ x: 0, y: 0, width: 600, height: 110 }))
            .toEqual({ bounds: { x: 0, y: 0, width: 600, height: 100 }, prompt: null });
        expect(controller.phase()).toBe('mini');
        // 明显拉高：问要不要出去
        expect(controller.onResize({ x: 0, y: 0, width: 600, height: 300 }))
            .toEqual({ bounds: { x: 0, y: 0, width: 600, height: 200 }, prompt: 'exit' });
        expect(controller.phase()).toBe('askingExit');
    });

    it('holds the exit until the pull above 600 settles, and remembers that size', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        controller.seed(windowAt(800));
        controller.onResize(windowAt(599));
        controller.onResize({ x: 0, y: 0, width: 600, height: 200 });
        controller.answer(true, { x: 0, y: 0, width: 600, height: 200 });
        controller.onResize({ x: 0, y: 0, width: 600, height: 100 });
        // 拉回 600 以上先记着「在往外拉」：不问，窗口留在用户拉到的高度，记住的正常尺寸不动
        expect(controller.onResize(windowAt(700))).toBeNull();
        expect(controller.phase()).toBe('leavingMini');
        expect(controller.prompt()).toBeNull();
        expect(controller.restoreBounds()).toEqual(windowAt(800));
        // 安静够久才算真的松手，落定退出
        controller.confirmLeave(windowAt(700));
        expect(controller.phase()).toBe('normal');
        expect(controller.restoreBounds()).toEqual(windowAt(700));
        // 差一格（599）仍然问，不是直接退出
        const other = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        other.seed(windowAt(800));
        other.onResize(windowAt(599));
        other.onResize({ x: 0, y: 0, width: 600, height: 200 });
        other.answer(true, { x: 0, y: 0, width: 600, height: 200 });
        other.onResize({ x: 0, y: 0, width: 600, height: 100 });
        expect(other.onResize(windowAt(599))).toEqual({ bounds: { x: 0, y: 0, width: 600, height: 200 }, prompt: 'exit' });
    });

    it('asks to exit, not enter, when a drag over 600 comes back before the exit settles', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        controller.seed(windowAt(800));
        controller.onResize(windowAt(599));
        controller.onResize({ x: 0, y: 0, width: 600, height: 200 });
        controller.answer(true, { x: 0, y: 0, width: 600, height: 200 });
        controller.onResize({ x: 0, y: 0, width: 600, height: 100 });
        // 拖过 600 时停了一下（settle），再缩回来还在同一次拖动里
        expect(controller.onResize(windowAt(700))).toBeNull();
        expect(controller.restoreBounds()).toEqual(windowAt(800));
        expect(controller.onResize(windowAt(400)))
            .toEqual({ bounds: { x: 0, y: 0, width: 600, height: 200 }, prompt: 'exit' });
        expect(controller.phase()).toBe('askingExit');
        // 取消回迷你档，确定回记住的正常尺寸
        controller.answer(false, { x: 0, y: 0, width: 600, height: 200 });
        expect(controller.phase()).toBe('mini');
        expect(controller.restoreBounds()).toEqual(windowAt(800));
    });

    it('falls back to a usable size when nothing normal was ever remembered', () => {
        const controller = createMiniModeController({ promptHeight: PROMPT_HEIGHT });
        // 一开机就矮着：不 seed，直接拖到 500
        controller.onResize(windowAt(500));
        expect(controller.answer(false, { x: 0, y: 0, width: 600, height: 200 }))
            .toEqual({ bounds: { x: 0, y: 0, width: 1200, height: 800 }, prompt: null });
    });
});
