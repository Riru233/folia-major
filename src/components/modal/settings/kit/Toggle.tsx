import React, { useCallback, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useRowAria } from './Row';
import { useKitReducedMotion } from './motion';
import { useToggleThumb } from './useToggleThumb';
import { ToggleThumbGlass } from './ToggleThumbGlass';
import { TRACK_HEIGHT, TRACK_WIDTH } from './toggleThumb';

// src/components/modal/settings/kit/Toggle.tsx
// The on/off switch of a settings row. Named by the row it sits in, or by `labelledBy`. Its thumb is
// a joystick after the Grid3D navigation thumb: it glides between its sides on a spring, grows a
// little while pressed (width and height, never a scale), follows a drag and stretches with the
// speed of the hand. Pressed, and while liquid glass is in effect, the solid thumb gives way to a
// glass lens that fades in (ToggleThumbGlass).
// The press multiplier is at the ★ mark in toggleThumb.ts (PRESS_GROW_RATIO).

type ToggleProps = {
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    /** The id of what names it, where it sits outside a settings row. */
    labelledBy?: string;
};

export const Toggle: React.FC<ToggleProps> = ({ checked, onChange, disabled, labelledBy }) => {
    const reduced = useKitReducedMotion();
    // Liquid glass is read only when a switch is pressed, and the module is loaded then: an untouched
    // switch carries neither the module nor a filter. The test is the glass module's own (no safety
    // mode, energy-saving GPU or eco preset; a refractive band), so the soft-disabled states keep
    // the solid thumb.
    const [glassAvailable, setGlassAvailable] = useState(false);
    const trackRef = useRef<HTMLButtonElement>(null);
    // The glass layers mount on the first press that can show them and stay mounted, so a switch
    // nobody has touched carries no filter at all.
    const [glassMounted, setGlassMounted] = useState(false);
    const handlePressStart = useCallback(() => {
        // Without ResizeObserver (a DOM outside a browser) liquid glass cannot mount.
        if (typeof ResizeObserver === 'undefined') return;
        // Until the answer is back, the press shows the solid thumb; a switch pressed before must not
        // leave the glass on after liquid glass was turned off.
        setGlassAvailable(false);
        void import('../../../../shinoinject/liquidglass').then(({ isGlassSoftDisabled, isLiquidGlassEffective }) => {
            const effective = !isGlassSoftDisabled() && isLiquidGlassEffective();
            setGlassAvailable(effective);
            if (effective) setGlassMounted(true);
        });
    }, []);
    const thumb = useToggleThumb({
        trackRef,
        checked,
        onChange,
        disabled,
        reduced,
        onPressStart: handlePressStart,
    });
    const glassOn = thumb.pressed && glassAvailable && glassMounted;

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

export default Toggle;
