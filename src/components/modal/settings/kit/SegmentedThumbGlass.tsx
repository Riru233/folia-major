import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { kitTransition } from './motion';
import { SEGMENT_MARK_FULL_RADIUS } from './segmentedThumb';
import { isChromiumRenderer } from '../../../../utils/platform';

// src/components/modal/settings/kit/SegmentedThumbGlass.tsx
// The glass a pressed segmented thumb fades into, after Grid3DNav's thumb: a liquid-glass lens, its
// dispersion edge and progressive frost blur. The layers mount on the first press and show with the
// press; at rest they are display:none, so their backdrop filters take no part in compositing. The
// opacity sits on each layer, never on an ancestor: an ancestor's opacity cuts a backdrop-filter off.
// The liquid-glass filter is mounted on the lens here, on mount, so a page of segmented controls does
// not pull the module in before one is pressed.

type SegmentedThumbGlassProps = {
    /** Shown: the thumb is pressed and global liquid glass is within its refractive boundary. */
    active: boolean;
    /** The app's reduce-motion setting: the glass appears at once instead of fading in. */
    reduced: boolean;
};

/** The dispersion filter id has to be unique per thumb: every one of these layers is its own lens. */
const useDispersionId = () => `segment-dispersion-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

export const SegmentedThumbGlass = React.memo(({ active, reduced }: SegmentedThumbGlassProps) => {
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
    const radius = SEGMENT_MARK_FULL_RADIUS;

    return (
        <>
            <motion.div
                ref={lensRef}
                data-glass
                data-glass-bg-global="false"
                data-glass-len="1"
                data-glass-strength="2.5"
                data-glass-blur="0"
                data-glass-gamma="1"
                data-glass-bend="8"
                data-glass-sat="3"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{ display, borderRadius: radius,boxShadow: 'inset 0px 8px 16px rgba(40,40,40,0.25)' }}
                initial={{ opacity: 0 }}
                animate={{ opacity: active ? 1 : 0 }}
                transition={fade}
                onAnimationComplete={() => {
                    if (!active) setDismissed(true);
                }}
            />
            {isChromiumRenderer() && (
                <>
                    {/* Dispersion: the outer edge of the lens splits into R/B fringes. The channels are
                        offset by 1.2px, about a twentieth of the thumb's height; more would smear the label. */}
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
                        className="pointer-events-none absolute inset-0"
                        style={{
                            display,
                            borderRadius: radius,
                            backdropFilter: `url(#${filterId})`,
                            maskImage: 'radial-gradient(ellipse at center, #0000 40%, #000 50%)',
                            WebkitMaskImage: 'radial-gradient(ellipse at center, #0000 40%, #000 50%)',
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: active ? 1 : 0 }}
                        transition={fade}
                    />
                    {/* Progressive frost: the same edge-only blur bands as Grid3DNav's thumb, kept off
                        the middle so the option's label stays legible through the lens. */}
                    {[
                        { blur: 'blur(1px)', edge: '20px', stop: '20px' },
                        { blur: 'blur(2px)', edge: '15px', stop: '15px' },
                        { blur: 'blur(5px)', edge: '10px', stop: '10px' },
                    ].map(({ blur, edge, stop }) => {
                        const mask = `linear-gradient(to bottom, #000 0, #0000 ${edge}, #0000 calc(100% - ${stop}), #000 100%)`;
                        return (
                            <motion.div
                                key={blur}
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0"
                                style={{
                                    display,
                                    borderRadius: radius,
                                    backdropFilter: blur,
                                    maskImage: mask,
                                    WebkitMaskImage: mask,
                                }}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: active ? 1 : 0 }}
                                transition={fade}
                            />
                        );
                    })}
                </>
            )}
        </>
    );
});

export default SegmentedThumbGlass;
