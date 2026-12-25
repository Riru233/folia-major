import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { kitTransition } from './motion';
import { isChromiumRenderer } from '../../../../utils/platform';

// src/components/modal/settings/kit/SliderThumbGlass.tsx
// The glass a pressed slider thumb fades into: a liquid-glass lens and its dispersion edge. They are
// mounted from the first press on and show with the press; at rest they are display:none, so their
// backdrop filters take no part in compositing (the same treatment as ToggleThumbGlass). The
// opacity sits on each layer, never on an ancestor: an ancestor's opacity cuts a backdrop-filter off.
// The liquid-glass filter is mounted on the lens here, on mount; the module is loaded at that point
// so a page of sliders does not pull it in before one is pressed.

type SliderThumbGlassProps = {
    /** Shown: the slider thumb is pressed and liquid glass is in effect. */
    active: boolean;
    /** The app's reduce-motion setting: the glass appears at once instead of fading in. */
    reduced: boolean;
};

/** The dispersion filter id has to be unique per slider: every one of these layers is its own lens. */
const useDispersionId = () => `slider-dispersion-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

export const SliderThumbGlass = React.memo(({ active, reduced }: SliderThumbGlassProps) => {
    const filterId = useDispersionId();
    const lensRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const lens = lensRef.current;
        if (!lens || typeof ResizeObserver === 'undefined') return undefined;
        let cancelled = false;
        void import('../../../../shinoinject/liquidglass').then(({ makeGlass }) => {
            if (!cancelled && lens.isConnected) makeGlass(lens);
        });
        return () => {
            cancelled = true;
        };
    }, []);
    // A layer that has finished fading out stays in the DOM but leaves compositing until the next press.
    const [dismissed, setDismissed] = useState(!active);
    const shown = active || !dismissed;
    const fade = kitTransition('move', reduced);
    const display = shown ? undefined : 'none';

    return (
        <>
            <motion.div
                ref={lensRef}
                data-glass
                data-glass-bg-global="false"
                data-glass-len="1"
                data-glass-strength="10"
                data-glass-blur="0"
                data-glass-bend="5"
                data-glass-sat="3"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ display }}
                initial={{ opacity: 0 }}
                animate={{ opacity: active ? 1 : 0 }}
                transition={fade}
                onAnimationComplete={() => {
                    // Only a finished fade-out hides the layer; the fade in of a press leaves it shown.
                    if (!active) setDismissed(true);
                }}
            />
            {isChromiumRenderer() && (
                <>
                    {/* Dispersion: the widest edge of the lens splits into R/B fringes. The channels are
                        offset by 1.2px, about a twentieth of the thumb height; more would smear the whole knob. */}
                    <svg
                        aria-hidden="true"
                        width="0"
                        height="0"
                        style={{ position: 'absolute', left: 0, top: 0 }}
                    >
                        <filter
                            id={filterId}
                            x="-20%"
                            y="-20%"
                            width="140%"
                            height="140%"
                            colorInterpolationFilters="sRGB"
                        >
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                result="dispR"
                            />
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                                result="dispG"
                            />
                            <feColorMatrix
                                in="SourceGraphic"
                                type="matrix"
                                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                                result="dispB"
                            />
                            <feOffset in="dispR" dx="-1.2" dy="-1.2" result="dispRShift" />
                            <feOffset in="dispB" dx="1.2" dy="1.2" result="dispBShift" />
                            {/* screen adds the channels like feMerge would not: feMerge stacks opaque
                                layers and leaves only the last one. */}
                            <feBlend in="dispRShift" in2="dispG" mode="screen" result="dispRG" />
                            <feBlend in="dispRG" in2="dispBShift" mode="screen" />
                        </filter>
                    </svg>
                    <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full"
                        style={{
                            display,
                            backdropFilter: `url(#${filterId})`,
                            maskImage: 'radial-gradient(ellipse at center, #0000 60%, #000 80%)',
                            WebkitMaskImage: 'radial-gradient(ellipse at center, #0000 60%, #000 80%)',
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: active ? 1 : 0 }}
                        transition={fade}
                    />
                </>
            )}
        </>
    );
});

export default SliderThumbGlass;