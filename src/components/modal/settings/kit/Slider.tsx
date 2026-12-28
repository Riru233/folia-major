import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform } from 'framer-motion';
import { useRowAria } from './Row';
import { useKitReducedMotion } from './motion';
import { SliderThumbGlass } from './SliderThumbGlass';
import { SLIDER_THUMB_PRESS_GROW_PX, SLIDER_THUMB_SIZE } from './sliderThumb';

// src/components/modal/settings/kit/Slider.tsx
// A slider with its value beside it. The filled part of the track is a gradient cut at --st-p, which
// the input sets from its value. The value is brought onto the track once (inside min and max, on a
// step), and the thumb, the fill, the text beside the track and what a screen reader hears all use
// that one number.
//
// Marks are the values people come back to: small ticks under the track, with a short name under a
// tick where one is given. A drag, or a press on the track, that ends within a few pixels of a mark
// lands on it; the arrow keys still move by the step, and every value between the marks stays
// possible. A press on a mark's name goes to that mark. Names need room: those of marks closer
// together than the names are wide run into each other.
//
// Stacked, for a narrow column: alone in its Row, the value ends the label's line and the track
// spans the row under it (kit.css lets the two parts lie in the row itself).
//
// Under liquid glass (the same boundary as Toggle / Segmented) the pressed thumb is an overlay that
// grows about its centre and fades a glass lens into it; the native thumb steps aside while pressed.
// Frosted glass / eco preset / safety mode (liquid glass not in effect): the original native thumb.

/** The thumb's side in px: its centre stops this far inside each end of the track. */
const THUMB_INSET = SLIDER_THUMB_SIZE / 2;
/** How near a mark, in px, the thumb has to be to land on it. */
const MARK_REACH = 6;
const PRESS_GROW_SPRING = { stiffness: 500, damping: 30 } as const;

const RANGE_CLASS = [
    'st-slider block h-5 min-w-0 max-w-full cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed',
    '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full',
    '[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--st-accent)_var(--st-p),var(--st-track)_var(--st-p))]',
    '[&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none',
    '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white',
    '[&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgba(0,0,0,0.14),0_1px_3px_rgba(0,0,0,0.35)]',
    '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[var(--st-track)]',
    '[&::-moz-range-progress]:h-1 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-[var(--st-accent)]',
    '[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white',
].join(' ');

const decimalsOf = (value: number) => (String(value).split('.')[1] ?? '').length;

/** `value` as the track can show it: inside min and max, on a step counted from min. */
const onTrack = (value: number, min: number, max: number, step: number): number => {
    const stepped = min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;
    return Number(Math.min(max, stepped).toFixed(Math.max(decimalsOf(step), decimalsOf(min))));
};

/** Where a drag lands: on the nearest mark when the thumb is within `reach` of it (in the value's unit), else where the thumb is. */
export const landOnMark = (value: number, marks: ReadonlyArray<number>, reach: number): number => {
    const nearest = marks.reduce<number | null>((best, mark) => (
        best === null || Math.abs(mark - value) < Math.abs(best - value) ? mark : best
    ), null);
    return nearest !== null && Math.abs(nearest - value) <= reach ? nearest : value;
};

/** Whether liquid glass is in effect. Read from the glass store once its module has loaded; the
 *  liquid-glass test is the glass module's own (safety mode, energy-saving GPU and the blur-only
 *  preset all count as off). Without ResizeObserver (a DOM outside a browser) it stays off.
 *  `null` until the answer is in, so the first frame (and a test) can tell "not yet" from "off". */
const useLiquidGlassMode = (): boolean | null => {
    const [on, setOn] = useState<boolean | null>(null);
    useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return undefined;
        let cancelled = false;
        let unsubscribe: (() => void) | undefined;
        void Promise.all([
            import('../../../../shinoinject/liquidglass'),
            import('../../../../stores/useLiquidGlassSettingsStore'),
        ]).then(([glass, store]) => {
            if (cancelled) return;
            const read = () => {
                const state = store.useLiquidGlassSettingsStore.getState();
                setOn(
                    !glass.LIQUID_GLASS_DISABLED
                    && !glass.LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE
                    && state.strength > 0
                    && state.bend > 0
                    && state.thickness > 0,
                );
            };
            read();
            unsubscribe = store.useLiquidGlassSettingsStore.subscribe(read);
        });
        return () => {
            cancelled = true;
            unsubscribe?.();
        };
    }, []);
    return on;
};

type SliderProps = {
    value: number;
    min: number;
    max: number;
    step?: number;
    onChange: (value: number) => void;
    /** How the value reads beside the track, e.g. `v => `${v}%``. */
    format: (value: number) => string;
    /** Values the track marks with a tick; one the slider cannot take is moved to the nearest it can. `label` is a short name under the tick. */
    marks?: ReadonlyArray<{ value: number; label?: string }>;
    /** For a narrow column, alone in its Row: the value ends the label's line, the track spans the row. */
    stacked?: boolean;
    disabled?: boolean;
};

export const Slider: React.FC<SliderProps> = ({ value, min, max, step = 1, onChange, format, marks, stacked, disabled }) => {
    // A pointer is moving the thumb: only then does the value land on marks.
    const dragging = useRef(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const aria = useRowAria();
    const glassMode = useLiquidGlassMode();
    const glassActive = glassMode === true;
    const reduced = useKitReducedMotion();
    // The pressed thumb: wider and taller about its centre, with a glass lens faded into it.
    // The glass layers mount on the first press and stay mounted, so an untouched slider carries no filter.
    const [pressed, setPressed] = useState(false);
    const [glassMounted, setGlassMounted] = useState(false);
    const pressGrow = useSpring(0, PRESS_GROW_SPRING);
    const pressedThumbSize = useTransform(pressGrow, grow => SLIDER_THUMB_SIZE + grow);
    const updatePress = useCallback((down: boolean) => {
        setPressed(down);
        const grow = down ? SLIDER_THUMB_PRESS_GROW_PX : 0;
        if (reduced) pressGrow.jump(grow);
        else pressGrow.set(grow);
    }, [pressGrow, reduced]);
    // A pointer let go outside the slider, or the window losing focus, must still end the press.
    useEffect(() => {
        if (!pressed) return undefined;
        const release = () => updatePress(false);
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        window.addEventListener('blur', release);
        return () => {
            window.removeEventListener('pointerup', release);
            window.removeEventListener('pointercancel', release);
            window.removeEventListener('blur', release);
        };
    }, [pressed, updatePress]);
    // A slider disabled, or liquid glass turned off, while held lets go without staying grown.
    useEffect(() => {
        if ((disabled || !glassActive) && pressed) updatePress(false);
    }, [disabled, glassActive, pressed, updatePress]);

    const shown = onTrack(value, min, max, step);
    const filled = max > min ? ((shown - min) / (max - min)) * 100 : 0;
    // Each mark where the track can show it: what the thumb lands on and what a press on its name sets.
    const stops = marks?.map(mark => ({ value: onTrack(mark.value, min, max, step), label: mark.label }));
    const named = stops?.some(mark => mark.label !== undefined) ?? false;
    const dim = disabled ? ' opacity-40' : '';
    const text = format(shown);

    const track = (
        <>
            {stops && max > min && (
                // As wide as the thumb's travel, and under the input (which is `relative` for this): the
                // thumb covers the tick it stands on.
                <span aria-hidden className="pointer-events-none absolute inset-x-2 top-0">
                    {stops.map((mark) => {
                        const left = `${((mark.value - min) / (max - min)) * 100}%`;
                        return (
                            <React.Fragment key={mark.value}>
                                <span className="absolute top-3.5 h-1 w-px -translate-x-1/2 bg-[var(--st-t3)]" style={{ left }} />
                                {mark.label !== undefined && (
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        disabled={disabled}
                                        // The name takes no focus (it is hidden from assistive tech): the
                                        // slider gets it, so the arrow keys go on from the mark.
                                        onMouseDown={event => event.preventDefault()}
                                        onClick={() => {
                                            inputRef.current?.focus();
                                            if (shown !== mark.value) onChange(mark.value);
                                        }}
                                        className={`st-t-fast pointer-events-auto absolute top-[22px] -translate-x-1/2 whitespace-nowrap text-[11px] leading-[14px] transition-colors enabled:hover:text-[color:var(--st-t1)] ${shown === mark.value ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t3)]'}`}
                                        style={{ left }}
                                    >
                                        {mark.label}
                                    </button>
                                )}
                            </React.Fragment>
                        );
                    })}
                </span>
            )}
            <input
                ref={inputRef}
                type="range"
                {...aria}
                aria-valuetext={text}
                min={min}
                max={max}
                step={step}
                value={shown}
                disabled={disabled}
                data-glass-mode={glassMode === null ? undefined : glassMode ? 'on' : 'off'}
                data-glass-pressed={glassActive && pressed ? '' : undefined}
                onPointerDown={(event) => {
                    dragging.current = true;
                    if (glassActive && !disabled && (event.pointerType !== 'mouse' || event.button === 0)) {
                        setGlassMounted(true);
                        updatePress(true);
                    }
                }}
                onPointerUp={() => {
                    dragging.current = false;
                    if (pressed) updatePress(false);
                }}
                onPointerCancel={() => {
                    dragging.current = false;
                    if (pressed) updatePress(false);
                }}
                // A pointer let go outside the slider may not say so here.
                onBlur={() => {
                    dragging.current = false;
                    if (pressed) updatePress(false);
                }}
                onKeyDown={() => {
                    dragging.current = false;
                }}
                onChange={(event) => {
                    const next = Number(event.currentTarget.value);
                    if (!dragging.current || !stops) {
                        onChange(next);
                        return;
                    }
                    // MARK_REACH px of the thumb's travel, in the value's unit.
                    const reach = ((max - min) * MARK_REACH) / Math.max(1, event.currentTarget.offsetWidth - 2 * THUMB_INSET);
                    onChange(landOnMark(next, stops.map(mark => mark.value), reach));
                }}
                className={`${RANGE_CLASS} ${stacked ? 'w-full' : 'w-[200px]'}${stops ? ' relative' : ''}`}
                style={{ '--st-p': `${filled}%` } as React.CSSProperties}
            />
            {glassActive && glassMounted && (
                // 玻璃拖杆：独立像压在原生拇指的落点上，按下时宽高按中心撑开（不写 scale，玻璃的圆角与
                // 位移图才不会被拉歪）；原生拇指在按下期间由 kit.css 的 [data-glass-pressed] 藏起来。
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-0 h-5">
                    <motion.span
                        data-slider-thumb=""
                        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                        style={{ left: `${filled}%`, width: pressedThumbSize, height: pressedThumbSize }}
                    >
                        <SliderThumbGlass active={pressed} reduced={reduced} />
                    </motion.span>
                </span>
            )}
        </>
    );

    if (stacked) {
        return (
            <span className="st-slider-stacked">
                <output className={`ml-auto shrink-0 text-[13px] text-[color:var(--st-t2)] tabular-nums${dim}`}>{text}</output>
                <span className={`relative mb-1 mt-1.5 min-w-0 basis-full${named ? ' pb-4' : ''}${dim}`}>{track}</span>
            </span>
        );
    }

    return (
        <span className={`flex min-w-0 gap-3 ${named ? 'items-start' : 'items-center'}${dim}`}>
            <span className={`relative min-w-0${named ? ' pb-4' : ''}`}>{track}</span>
            <output className={`w-[52px] shrink-0 text-right text-[13px] text-[color:var(--st-t1)] tabular-nums${named ? ' leading-5' : ''}`}>
                {text}
            </output>
        </span>
    );
};

export default Slider;