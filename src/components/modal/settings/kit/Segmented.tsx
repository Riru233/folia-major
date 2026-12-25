import React, { useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { kitTransition, useKitReducedMotion } from './motion';
import { useRowAria } from './Row';
import { useSegmentedThumb } from './useSegmentedThumb';
import { SegmentedThumbGlass } from './SegmentedThumbGlass';
import { SEGMENT_MARK_FULL_RADIUS, SEGMENT_MARK_RADIUS } from './segmentedThumb';
import { useGlass } from '../../../../shinoinject/useGlass';
import { isGlassSoftDisabled } from '../../../../shinoinject/liquidglass';

// src/components/modal/settings/kit/Segmented.tsx
// A choice between two to four short options, all of them in view. The raised mark under the
// chosen one slides to a new choice. It is as wide as its options need, or, asked to fill, as wide
// as the place it is in.
//
// Two forms, chosen by whether global liquid glass is within its refractive boundary (useGlass):
//   · Liquid glass on: the mark is a joystick after Grid3D/Grid3DNav's nav thumb. Pressing anywhere
//     on the track snaps it under the pointer and grows its width and height; dragging follows the
//     hand and stretches with its speed; a glass lens fades into it for the press.
//   · Frosted glass / eco preset / safety mode (liquid glass not in effect): the original control,
//     with a plain mark sliding on the kit's transition. No joystick, no grow.

type SegmentedProps<T extends string> = {
    /** The chosen value; none is marked when it is not among the options. */
    value: T;
    /** `icon`: a small picture before the option's label. */
    options: ReadonlyArray<{ value: T; label: string; disabled?: boolean; icon?: React.ReactNode }>;
    /** Called for a new choice, not for a click on the one already chosen. */
    onChange: (value: T) => void;
    /** As wide as the place it is in, each option an equal share of it. */
    fill?: boolean;
    /** The whole choice is dimmed and out of reach; one option alone has its own `disabled`. */
    disabled?: boolean;
};

/** The original segmented choice, for the modes where liquid glass is not in effect. */
const PlainSegmented = <T extends string>({ value, options, onChange, fill, disabled }: SegmentedProps<T>): React.ReactElement => {
    const markId = useId();
    const reduced = useKitReducedMotion();

    return (
        <div
            role="group"
            {...useRowAria()}
            aria-disabled={disabled || undefined}
            className={`${fill ? 'flex w-full' : 'inline-flex max-w-full flex-wrap'} min-h-8 rounded-full bg-[var(--st-fill)] p-0.5${disabled ? ' pointer-events-none opacity-40' : ''}`}
        >
            {options.map(option => {
                const selected = option.value === value;
                return (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        disabled={disabled || option.disabled}
                        onClick={() => {
                            if (!selected) onChange(option.value);
                        }}
                        className={`st-t-fast relative h-7 whitespace-nowrap rounded-full text-[13px] transition-colors disabled:cursor-not-allowed ${fill ? 'min-w-0 flex-1 px-2' : 'px-3'}${option.disabled ? ' opacity-40' : ''} ${selected ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t2)] enabled:hover:text-[color:var(--st-t1)]'}`}
                    >
                        {selected && (
                            // One element shared by the options: framer-motion moves it from the old
                            // choice to the new one, and only when the choice changes. Radius and
                            // shadow are in `style` so it can keep them true while it stretches
                            // between options of different widths.
                            <motion.span
                                layoutId={markId}
                                layoutDependency={value}
                                transition={kitTransition('move', reduced)}
                                className="absolute inset-0 bg-[var(--st-raise)]"
                                style={{ borderRadius: SEGMENT_MARK_RADIUS, boxShadow: '0 1px 2px rgba(0, 0, 0, 0.2)' }}
                            />
                        )}
                        {option.icon
                            ? <span className="relative inline-flex min-w-0 items-center gap-1.5">{option.icon}<span className="truncate">{option.label}</span></span>
                            : <span className={fill ? 'relative block truncate' : 'relative'}>{option.label}</span>}
                    </button>
                );
            })}
        </div>
    );
};

/** The segmented choice with liquid glass: its mark is a joystick and the glass fades into it on a press. */
const GlassSegmented = <T extends string>({ value, options, onChange, fill, disabled }: SegmentedProps<T>): React.ReactElement => {
    const reduced = useKitReducedMotion();
    const trackRef = useRef<HTMLDivElement>(null);
    // The glass layers mount on the first press and stay mounted, so a control nobody has touched
    // carries no filter at all.
    const [glassMounted, setGlassMounted] = useState(false);
    const thumb = useSegmentedThumb({
        trackRef,
        items: options.map(option => ({ key: option.value, disabled: Boolean(option.disabled) })),
        activeValue: value,
        disabled,
        enabled: true,
        onActivate: onChange,
    });
    const glassOn = thumb.thumbDragging && glassMounted;

    return (
        <div
            ref={trackRef}
            role="group"
            {...useRowAria()}
            aria-disabled={disabled || undefined}
            {...thumb.thumbHandlers}
            onPointerDown={(event) => {
                if (!disabled && (event.pointerType !== 'mouse' || event.button === 0)) setGlassMounted(true);
                thumb.thumbHandlers.onPointerDown(event);
            }}
            className={`${fill ? 'flex w-full' : 'inline-flex max-w-full flex-wrap'} relative min-h-8 rounded-full bg-[var(--st-fill)] p-0.5${disabled ? ' pointer-events-none opacity-40' : ''}`}
        >
            {/* 摇杆：独立铺在轨道上的一层透镜，宽高由弹簧与指针驱动，按中心撑开、不写 CSS scale；
                按下时抬到文字之上让透镜盖住文字，松手回到文字之下。文字与摇杆都压在设置弹窗顶栏
                （z-10）之下，放大时不会盖住顶栏。 */}
            {thumb.thumbReady && (
                <motion.div
                    aria-hidden="true"
                    className={`st-t-move pointer-events-none absolute transition-[background-color,box-shadow] ${glassOn ? 'z-[5] bg-transparent' : 'z-[1] bg-[var(--st-raise)]'}`}
                    style={{
                        left: thumb.thumbBoxLeft,
                        top: thumb.thumbBoxTop,
                        width: thumb.thumbBoxWidth,
                        height: thumb.thumbBoxHeight,
                        borderRadius: SEGMENT_MARK_FULL_RADIUS,
                        boxShadow: glassOn ? '0 2px 10px rgba(0, 0, 0, 0.25)' : '0 1px 2px rgba(0, 0, 0, 0.2)',
                    }}
                >
                    {glassMounted && <SegmentedThumbGlass active={glassOn} reduced={reduced} />}
                </motion.div>
            )}
            {options.map((option, index) => {
                const selected = option.value === value;
                const covered = thumb.thumbDragging && index === thumb.coveredIndex;
                return (
                    <button
                        key={option.value}
                        data-segment-option
                        type="button"
                        aria-pressed={selected}
                        disabled={disabled || option.disabled}
                        onClick={() => {
                            if (thumb.consumeSuppressedClick()) return;
                            if (!selected) onChange(option.value);
                        }}
                        className={`st-t-fast relative z-[2] h-7 touch-pan-y whitespace-nowrap rounded-full text-[13px] transition-colors disabled:cursor-not-allowed ${fill ? 'min-w-0 flex-1 px-2' : 'px-3'}${option.disabled ? ' opacity-40' : ''} ${selected || covered ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t2)] enabled:hover:text-[color:var(--st-t1)]'}`}
                    >
                        {option.icon
                            ? <span className="relative inline-flex min-w-0 items-center gap-1.5">{option.icon}<span className="truncate">{option.label}</span></span>
                            : <span className={fill ? 'relative block truncate' : 'relative'}>{option.label}</span>}
                    </button>
                );
            })}
        </div>
    );
};

export const Segmented = <T extends string>(props: SegmentedProps<T>): React.ReactElement => {
    // 折射强度 / 折射面距离 / 玻璃厚度任一为 0 时玻璃退化成只有模糊 / 透明 / 饱和度（毛玻璃、节能预设），
    // 省电 GPU 与安全模式也都不挂滤镜：这几种状态下摇杆不出现、也不放大。
    const glassEffective = useGlass() && !isGlassSoftDisabled();
    return glassEffective ? <GlassSegmented {...props} /> : <PlainSegmented {...props} />;
};

export default Segmented;
