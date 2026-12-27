// electron/miniModeWindow.cjs
// 迷你播放器：窗口矮到 600 以下松手时问要不要进去（进去就缩成 600×100），迷你档里往外拉时问要不要出来。
// 决定全在 createMiniModeController 里——一个没有副作用的阶段机，交回“把窗口设成这个尺寸、提示页画成什么样”；
// attachMiniModeWindow 才把它接到一个 BrowserWindow 上。两段分开是为了让 test/formal 能穷举所有交错。

/** 迷你档的窗口尺寸。 */
const MINI_MODE_WINDOW_WIDTH = 600;
const MINI_MODE_WINDOW_HEIGHT = 100;
/** 迷你档的播放页预览尺寸。 */
const MINI_MODE_PREVIEW_HEIGHT = 500;
/** 提示页的窗口尺寸。 */
const MINI_MODE_PROMPT_HEIGHT = 180;
/** 矮于它松手就问要不要进迷你档。 */
const MINI_MODE_ENTER_BELOW_HEIGHT = 600;
/** 迷你档里高过迷你高度这么多，就算在往外拉。小于它的是拖动时的抖动。 */
const MINI_MODE_OPEN_TOLERANCE_PX = 20;
/** 松手后才判断：最后一次 resize 之后安静这么久算松手。 */
const MINI_MODE_RESIZE_SETTLE_MS = 260;
/** 我们自己改窗口尺寸时的动画时长（逐帧 setBounds，主进程这一层，不靠渲染层的 CSS）。 */
const MINI_MODE_ANIMATION_MS = 220;
/** 动画的一帧。 */
const MINI_MODE_ANIMATION_FRAME_MS = 16;
/** 动画结束后再安静这么久才重新听 resize：最后几帧的 resize 事件可能晚于动画收尾到。 */
const MINI_MODE_ANIMATION_GRACE_MS = 120;
/** 拖过 600 之后再安静这么久才落定退出：拖动中间的停顿也会 settle，这段里又拖了就按同一次拖动重判。 */
const MINI_MODE_LEAVE_CONFIRM_MS = 900;
/** 没有记住正常尺寸时（一开机就矮着）退回去的尺寸。 */
const MINI_MODE_FALLBACK_BOUNDS = { width: 1200, height: 800 };

const easeOutCubic = (t) => 1 - (1 - t) ** 3;

const roundBounds = (bounds) => ({
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
});

/**
 * 从 from 平滑走到 to：按帧插值，每帧一次 setBounds。返回取消函数。
 * 逐帧设而不是一次跳过去，是为了让窗口尺寸变化看起来是长过去的——这件事只能在主进程做，
 * 渲染层的 CSS 过渡改不了原生窗口的大小。
 */
function animateWindowBounds({ win, from, to, durationMs = MINI_MODE_ANIMATION_MS, onDone = () => {} }) {
    const startedAt = Date.now();
    let timer = null;
    const step = () => {
        timer = null;
        // 窗口没了就收尾：不调 onDone 的话调用方的“正在动画”会一直挂着，之后再也不听 resize。
        if (win.isDestroyed()) {
            onDone();
            return;
        }
        const progress = durationMs <= 0 ? 1 : Math.min(1, (Date.now() - startedAt) / durationMs);
        const eased = easeOutCubic(progress);
        const at = {
            x: Math.round(from.x + (to.x - from.x) * eased),
            y: Math.round(from.y + (to.y - from.y) * eased),
            width: Math.round(from.width + (to.width - from.width) * eased),
            height: Math.round(from.height + (to.height - from.height) * eased),
        };
        win.setBounds(at, false);
        if (progress >= 1) {
            onDone();
            return;
        }
        timer = setTimeout(step, MINI_MODE_ANIMATION_FRAME_MS);
    };
    timer = setTimeout(step, MINI_MODE_ANIMATION_FRAME_MS);
    return () => {
        clearTimeout(timer);
        timer = null;
    };
}

/**
 * 阶段：normal（正常窗口）、askingEnter（问要不要进）、mini（600×100）、leavingMini（拖过 600 还没确认松手）、
 * askingExit（问要不要出）。`prompt` 是要画在窗口里的提示页：null / 'enter' / 'exit'，和阶段一一对应。
 *
 * 窗口尺寸变化分两种：用户拖出来的，和我们自己设的。自己设完必然跟来一次 resize 事件，所以每次设完把尺寸记进
 * `expected`，下一个长这样的 resize 事件当作回声丢掉；不丢的话，“设成 600×200”会被当成用户又拖了一下，
 * 迷你档里立刻又被判成“要拉开”。
 */
function createMiniModeController(options = {}) {
    const width = options.width ?? MINI_MODE_WINDOW_WIDTH;
    const miniHeight = options.miniHeight ?? MINI_MODE_WINDOW_HEIGHT;
    const previewHeight = options.previewHeight ?? MINI_MODE_PREVIEW_HEIGHT;
    const promptHeight = options.promptHeight ?? MINI_MODE_PROMPT_HEIGHT;
    const enterBelowHeight = options.enterBelowHeight ?? MINI_MODE_ENTER_BELOW_HEIGHT;
    const openTolerance = options.openTolerance ?? MINI_MODE_OPEN_TOLERANCE_PX;
    const fallback = options.fallbackBounds ?? MINI_MODE_FALLBACK_BOUNDS;
    /** 设完窗口再夹一次（夹到屏幕里）：回声记的是夹过之后的尺寸，不然夹过的窗口会被当成用户拖的。 */
    const clamp = typeof options.clamp === 'function' ? options.clamp : (bounds) => bounds;

    let phase = 'normal';
    /** 最近一次正常尺寸：只在正常档里、高度不低于 600 时录。 */
    let restore = null;
    /** 迷你档里的「播放页预览」：窗口是 600×500，仍算迷你档。 */
    let preview = false;
    /** 我们刚设过的尺寸；下一个长这样的 resize 事件是回声。 */
    let expected = null;
    let prompt = null;

    const sized = (bounds, nextWidth, nextHeight) => ({ x: bounds.x, y: bounds.y, width: nextWidth, height: nextHeight });

    /** 把窗口设成 bounds，顺带决定提示页画什么；返回值就是调用方要做的两件事。 */
    const apply = (bounds, nextPrompt) => {
        const next = roundBounds(clamp(roundBounds(bounds)));
        prompt = nextPrompt;
        expected = { width: next.width, height: next.height };
        return { bounds: next, prompt: nextPrompt };
    };

    const isEcho = (bounds) => {
        if (!expected) return false;
        const rounded = roundBounds(bounds);
        if (rounded.width !== expected.width || rounded.height !== expected.height) return false;
        expected = null;
        return true;
    };

    /** 退出迷你档要回到的尺寸：记住的正常尺寸，没有就用退路。 */
    const restoreTarget = (bounds) => restore ?? {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: fallback.width,
        height: fallback.height,
    };

    return {
        phase: () => phase,
        prompt: () => prompt,
        preview: () => preview,
        restoreBounds: () => (restore ? { ...restore } : null),

        /** 迷你档里切换播放页预览；不在迷你档时交回 null。 */
        setPreview: (active, bounds) => {
            if (phase !== 'mini') return null;
            const nextPreview = active === true;
            if (preview === nextPreview) return null;
            preview = nextPreview;
            const targetHeight = nextPreview ? previewHeight : miniHeight;
            const rounded = roundBounds(bounds);
            if (rounded.width === width && rounded.height === targetHeight) return null;
            return apply(sized(bounds, width, targetHeight), null);
        },

        /**
         * 建窗时先记一次正常尺寸。开机时窗口本来就矮（上次留下的状态）不算一次松手，不弹提示。
         * 只在正常档且高度够时记；别的时候什么都不做。
         */
        seed: (bounds) => {
            if (phase !== 'normal') return;
            if (Math.round(bounds.height) < enterBelowHeight) return;
            restore = roundBounds(bounds);
        },

        /** 一次 resize（已经松手）。要设窗口 / 改提示页时交回效果，什么都不用做时交回 null。 */
        onResize: (bounds) => {
            if (isEcho(bounds)) return null;
            // 提示页的窗口尺寸是我们定的（600×200），用户在这两档里的拖动不理；被拖走了就拉回提示页的尺寸。
            if (phase === 'askingEnter' || phase === 'askingExit') {
                const rounded = roundBounds(bounds);
                if (rounded.width === width && rounded.height === promptHeight) return null;
                return apply(sized(bounds, width, promptHeight), prompt);
            }
            const height = Math.round(bounds.height);
            if (phase === 'mini') {
                if (preview) {
                    if (height <= miniHeight + openTolerance) {
                        preview = false;
                        return apply(sized(bounds, width, miniHeight), null);
                    }
                    if (height >= enterBelowHeight) {
                        phase = 'leavingMini';
                        return null;
                    }
                    const rounded = roundBounds(bounds);
                    if (rounded.width === width && rounded.height === previewHeight) return null;
                    return apply(sized(bounds, width, previewHeight), null);
                }
                // 容差以内的抖动不算在往外拉；窗口本身仍然钉在 600×100。
                if (height <= miniHeight + openTolerance) {
                    const rounded = roundBounds(bounds);
                    if (rounded.width === width && rounded.height === miniHeight) return null;
                    return apply(sized(bounds, width, miniHeight), null);
                }
                // 拖过 600 先记着「在往外拉」，不立刻落定：拖动中间停顿也会 settle，
                // 马上提交退出会把用户接着往下拖当成正常档里重新拖矮，问成「要不要进迷你」。
                if (height >= enterBelowHeight) {
                    phase = 'leavingMini';
                    return null;
                }
                phase = 'askingExit';
                return apply(sized(bounds, width, promptHeight), 'exit');
            }
            if (phase === 'leavingMini') {
                // 还没确认松手就又拉回 600 以下：还是这一次拖动，按「往外拉但没拉够」问要不要出去。
                // 拉回到迷你高度则是反悔，钉回 600×100。
                if (height <= miniHeight + openTolerance) {
                    phase = 'mini';
                    preview = false;
                    return apply(sized(bounds, width, miniHeight), null);
                }
                if (height < enterBelowHeight) {
                    phase = 'askingExit';
                    preview = false;
                    return apply(sized(bounds, width, promptHeight), 'exit');
                }
                // 还在 600 以上：维持暂定状态，由安静定时器落定。在这里直接提交的话，
                // 拖动中迟到的一次 resize 就会把退出定下来，接着往下拖又变成问「要不要进迷你」。
                return null;
            }
            if (height >= enterBelowHeight) {
                restore = roundBounds(bounds);
                return null;
            }
            phase = 'askingEnter';
            return apply(sized(bounds, width, promptHeight), 'enter');
        },

        /** 用户对提示页的回答。accept 为真表示「是」。不在问的时候交回 null。 */
        answer: (accept, bounds) => {
            if (phase === 'askingEnter') {
                if (accept === true) {
                    phase = 'mini';
                    preview = false;
                    return apply(sized(bounds, width, miniHeight), null);
                }
                phase = 'normal';
                preview = false;
                const target = restoreTarget(bounds);
                return apply(target, null);
            }
            if (phase === 'askingExit') {
                if (accept === true) {
                    phase = 'normal';
                    preview = false;
                    const target = restoreTarget(bounds);
                    return apply(target, null);
                }
                phase = 'mini';
                preview = false;
                return apply(sized(bounds, width, miniHeight), null);
            }
            return null;
        },

        /** 拖出迷你档后安静够久：把这次退出落定，记住用户拉到的正常尺寸。 */
        confirmLeave: (bounds) => {
            if (phase !== 'leavingMini') return;
            phase = 'normal';
            preview = false;
            restore = roundBounds(bounds);
        },
        /** 迷你档里点「返回完整模式」：直接退回进入前记住的正常窗口尺寸。 */
        leave: (bounds) => {
            if (phase !== 'mini') return null;
            phase = 'normal';
            preview = false;
            return apply(restoreTarget(bounds), null);
        },
    };
}

/**
 * 把一个 BrowserWindow 接到阶段机上：听 resize（松手才算）、把效果设到窗口上、把提示页交给渲染层。
 * 我们自己改尺寸时逐帧走过去（animateWindowBounds），动画期间和刚结束的一小段里收到的 resize 都是我们自己造成的，
 * 不当作一次松手——否则动画的每一帧都会重新触发判断。
 * `isEligible()` 为假时不判断（最大化、全屏、壁纸、导出这些时候窗口尺寸不由用户说了算）。
 */
function attachMiniModeWindow({ win, isEligible = () => true, onPrompt = () => {}, onPreview = () => {}, onDragState = () => {}, workAreaFor = null, animationMs = MINI_MODE_ANIMATION_MS }) {
    const clamp = workAreaFor
        ? (bounds) => {
            const workArea = workAreaFor(bounds);
            if (!workArea) return bounds;
            const width = Math.min(bounds.width, workArea.width);
            const height = Math.min(bounds.height, workArea.height);
            const x = Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width);
            const y = Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height);
            return { x, y, width, height };
        }
        : null;
    const controller = createMiniModeController(clamp ? { clamp } : {});
    let settleTimer = null;
    let leaveTimer = null;
    let cancelAnimation = null;
    /** 动画还在跑，或者刚跑完（那段尾巴里的 resize 也是我们自己弄出来的）。 */
    let animating = false;
    /** 手动拖动中：will-resize 到 resized 之间，哪怕中途停顿也不能当成松手。 */
    let resizing = false;
    /** 拖动进行态：'enter'（完整模式拖向迷你）、'leave'（迷你拖向完整）或 null。 */
    let lastDragState = null;

    const clearLeaveTimer = () => {
        clearTimeout(leaveTimer);
        leaveTimer = null;
    };

    const setDragState = (next) => {
        const value = next ?? null;
        if (value === lastDragState) return;
        lastDragState = value;
        onDragState(value);
    };

    const currentDragState = () => {
        if (animating || win.isDestroyed() || !isEligible()) return null;
        const phase = controller.phase();
        const height = Math.round(win.getBounds().height);
        if (phase === 'normal') return height < MINI_MODE_ENTER_BELOW_HEIGHT ? 'enter' : null;
        if (phase === 'mini') {
            if (controller.preview()) return height >= MINI_MODE_ENTER_BELOW_HEIGHT ? 'leave' : null;
            return height > MINI_MODE_WINDOW_HEIGHT + MINI_MODE_OPEN_TOLERANCE_PX ? 'leave' : null;
        }
        return null;
    };

    const applyEffect = (effect) => {
        if (!effect) return;
        setDragState(null);
        // 提示页先画出来：窗口还在长过去的时候内容就该在了，不然会长到一半才闪出提示。
        onPrompt(effect.prompt);
        onPreview(controller.preview());
        clearLeaveTimer();
        cancelAnimation?.();
        animating = true;
        clearTimeout(settleTimer);
        settleTimer = null;
        const from = win.isDestroyed() ? effect.bounds : win.getBounds();
        cancelAnimation = animateWindowBounds({
            win,
            from,
            to: effect.bounds,
            durationMs: animationMs,
            onDone: () => {
                cancelAnimation = null;
                settleTimer = setTimeout(() => {
                    settleTimer = null;
                    animating = false;
                }, MINI_MODE_ANIMATION_GRACE_MS);
            },
        });
    };

    const settle = () => {
        settleTimer = null;
        if (win.isDestroyed() || !isEligible()) return;
        applyEffect(controller.onResize(win.getBounds()));
        // 拖过 600 的 settle 先不落定：再安静一会儿才算松手。这段里又收到 resize（用户还在拖）就取消，
        // 下一次 settle 按同一个拖动重判——这样中途停顿不会把「往外拉又缩回来」记成一次正常档的拖矮。
        if (controller.phase() === 'leavingMini') {
            clearLeaveTimer();
            leaveTimer = setTimeout(() => {
                leaveTimer = null;
                if (!win.isDestroyed()) {
                    controller.confirmLeave(win.getBounds());
                    onPreview(controller.preview());
                    setDragState(currentDragState());
                }
            }, MINI_MODE_LEAVE_CONFIRM_MS);
        }
        setDragState(currentDragState());
    };

    const onResize = () => {
        // 动画自己的帧、以及收尾那一小段里的 resize，都不是用户在拖。
        if (animating) return;
        // 又动了：上一次拖过 600 的安静是拖动中间的停顿，不是松手。
        clearLeaveTimer();
        clearTimeout(settleTimer);
        // 拖动进行态：完整模式拖向迷你 / 迷你拖向完整，只显示遮罩与提示。
        setDragState(currentDragState());
        // 手动拖动中只显示遮罩，等松手（resized）才结算，不按停顿时间缩窗口或弹提示。
        if (resizing) return;
        settleTimer = setTimeout(settle, MINI_MODE_RESIZE_SETTLE_MS);
    };

    const onWillResize = () => {
        resizing = true;
        clearLeaveTimer();
        clearTimeout(settleTimer);
    };

    const onResized = () => {
        resizing = false;
        if (animating) return;
        clearLeaveTimer();
        clearTimeout(settleTimer);
        settle();
    };

    win.on('resize', onResize);
    win.on('will-resize', onWillResize);
    win.on('resized', onResized);

    return {
        controller,
        /** 提示页上的回答。窗口已经没了时交回 false。 */
        answer: (accept) => {
            if (win.isDestroyed()) return false;
            clearLeaveTimer();
            applyEffect(controller.answer(accept === true, win.getBounds()));
            return true;
        },
        /** 迷你档里切换播放页预览（窗口 600×500）。 */
        setPreview: (active) => {
            if (win.isDestroyed()) return false;
            clearLeaveTimer();
            applyEffect(controller.setPreview(active === true, win.getBounds()));
            onPreview(controller.preview());
            return controller.phase() === 'mini';
        },
        /** 从迷你档直接返回完整模式。 */
        leave: () => {
            if (win.isDestroyed()) return false;
            clearLeaveTimer();
            const effect = controller.leave(win.getBounds());
            applyEffect(effect);
            onPreview(controller.preview());
            return Boolean(effect);
        },
        dispose: () => {
            clearTimeout(settleTimer);
            settleTimer = null;
            clearLeaveTimer();
            cancelAnimation?.();
            cancelAnimation = null;
            animating = false;
            resizing = false;
            win.removeListener('resize', onResize);
            win.removeListener('will-resize', onWillResize);
            win.removeListener('resized', onResized);
        },
    };
}

module.exports = {
    MINI_MODE_WINDOW_WIDTH,
    MINI_MODE_WINDOW_HEIGHT,
    MINI_MODE_PREVIEW_HEIGHT,
    MINI_MODE_PROMPT_HEIGHT,
    MINI_MODE_ENTER_BELOW_HEIGHT,
    MINI_MODE_OPEN_TOLERANCE_PX,
    MINI_MODE_RESIZE_SETTLE_MS,
    MINI_MODE_ANIMATION_MS,
    MINI_MODE_ANIMATION_FRAME_MS,
    MINI_MODE_ANIMATION_GRACE_MS,
    MINI_MODE_LEAVE_CONFIRM_MS,
    animateWindowBounds,
    createMiniModeController,
    attachMiniModeWindow,
};
