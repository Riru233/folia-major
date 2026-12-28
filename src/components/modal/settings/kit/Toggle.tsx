import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useRowAria } from './Row';
import { useKitReducedMotion } from './motion';
import { useToggleThumb } from './useToggleThumb';
import { ToggleThumbGlass } from './ToggleThumbGlass';
import { TRACK_HEIGHT, TRACK_WIDTH } from './toggleThumb';

// src/components/modal/settings/kit/Toggle.tsx
// The on/off switch of a settings row. Named by the row it sits in, or by `labelledBy`.
//
// Two forms, chosen by whether liquid glass is in effect:
//   · Liquid glass on: the thumb is a joystick after the Grid3D navigation thumb. It glides between
//     its sides on a spring, grows to PRESS_GROW_RATIO (width and height, never a scale) while
//     pressed, follows a drag and stretches with the speed of the hand. Pressed, the solid thumb
//     gives way to a glass lens that fades in (ToggleThumbGlass).
//   · Frosted glass / eco preset / safety mode (liquid glass not in effect): the original switch,
//     the thumb sliding on the CSS transition and widening a little while active. No joystick.
// The press multiplier is at the ★ mark in toggleThumb.ts (PRESS_GROW_RATIO).

type ToggleProps = {
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    /** The id of what names it, where it sits outside a settings row. */
    labelledBy?: string;
};

/** Whether liquid glass is in effect. Read from the glass store once its module has loaded; the
 *  liquid-glass test is the glass module's own (safety mode, energy-saving GPU and the blur-only
 *  preset all count as off). Without ResizeObserver (a DOM outside a browser) it stays off. */
const useLiquidGlassMode = (): boolean => {
    const [on, setOn] = useState(false);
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

/** The original switch, for the modes where liquid glass is not in effect. */
const PlainToggle: React.FC<ToggleProps> = ({ checked, onChange, disabled, labelledBy }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        {...useRowAria()}
        {...(labelledBy ? { 'aria-labelledby': labelledBy } : {})}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`st-t-move group relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-[var(--st-accent)]' : 'bg-[var(--st-track)]'}`}
    >
        <span
            className={`st-t-move absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.3)] transition-[translate,width,background-color] group-enabled:group-active:w-[22px] ${checked ? 'translate-x-4 bg-[var(--st-on-accent)] group-enabled:group-active:translate-x-3' : 'bg-[var(--st-knob)]'}`}
        />
    </button>
);

/** The switch with liquid glass: the thumb is a joystick and the glass fades into it on a press. */
const GlassToggle: React.FC<ToggleProps> = ({ checked, onChange, disabled, labelledBy }) => {
    const reduced = useKitReducedMotion();
    const trackRef = useRef<HTMLButtonElement>(null);
    // The glass layers mount on the first press and stay mounted, so a switch nobody has touched
    // carries no filter at all.
    const [glassMounted, setGlassMounted] = useState(false);
    const handlePressStart = useCallback(() => setGlassMounted(true), []);
    const thumb = useToggleThumb({
        trackRef,
        checked,
        onChange,
        disabled,
        reduced,
        onPressStart: handlePressStart,
    });
    const glassOn = thumb.pressed && glassMounted;

    return (
        <motion.button
            ref={trackRef}
            type="button"
            role="switch"
            aria-checked={checked}
            {...useRowAria()}
            {...(labelledBy ? { 'aria-labelledby': labelledBy } : {})}
            disabled={disabled}
            {...thumb.handlers}
            className={`st-t-move relative shrink-0 touch-pan-y rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-[var(--st-accent)]' : 'bg-[var(--st-track)]'}`}
            style={{
                width: TRACK_WIDTH,
                height: TRACK_HEIGHT,
                zIndex: thumb.pressed ? 10 : undefined,
            }}
        >
            <motion.div
                aria-hidden="true"
                className={`st-t-move absolute rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.3)] transition-[background-color] ${glassOn
                    ? 'bg-transparent'
                    : checked ? 'bg-[var(--st-on-accent)]' : 'bg-[var(--st-knob)]'}`}
                style={{
                    left: thumb.thumbBoxLeft,
                    top: thumb.thumbBoxTop,
                    width: thumb.thumbBoxWidth,
                    height: thumb.thumbBoxHeight,
                    pointerEvents: 'none',
                }}
            >
                {glassMounted && <ToggleThumbGlass active={glassOn} reduced={reduced} />}
            </motion.div>
        </motion.button>
    );
};

export const Toggle: React.FC<ToggleProps> = (props) => {
    const glassMode = useLiquidGlassMode();
    return glassMode ? <GlassToggle {...props} /> : <PlainToggle {...props} />;
};

export default Toggle;
