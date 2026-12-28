import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent, useSpring, useTransform } from 'framer-motion';
import {
    SEGMENT_DRAG_GROW_PX,
    SEGMENT_OPTION_HEIGHT,
    SEGMENT_SPEED_SAMPLE_MIN_MS,
    SEGMENT_SPEED_SMOOTHING,
    SEGMENT_STRETCH_CROSS,
    SEGMENT_STRETCH_IDLE_MS,
    SEGMENT_STRETCH_RETURN_EASE,
    SEGMENT_STRETCH_RETURN_SECONDS,
    SEGMENT_STRETCH_SPRING,
    SEGMENT_STRETCH_ALONG,
    isSegmentThumbAtEdge,
    segmentStretchFromSpeed,
} from './segmentedThumb';

// src/components/modal/settings/kit/useSegmentedThumb.ts
// The joystick of a segmented choice, after useNavTabThumb (Grid3D's nav thumb). Pressing anywhere
// on the track snaps the thumb under the pointer and grows its width and height; moving past the tap
// slop drags it along and stretches it with the speed of the hand; a release snaps to the nearest
// option and activates it. A plain tap still goes through the button's own click, so keyboard and
// screen readers see an ordinary group of buttons.
// Continuous motion stays in MotionValues; only discrete press/cover states are React state.

const THUMB_SPRING = { stiffness: 320, damping: 32, mass: 0.9 } as const;
const GROW_SPRING = { stiffness: 500, damping: 30 } as const;
/** A move shorter than this is still a tap: the button's click selects, the thumb stays put. */
const TAP_SLOP_PX = 4;

export interface SegmentedThumbItem<K extends string> {
    key: K;
    disabled: boolean;
}

interface UseSegmentedThumbOptions<K extends string> {
    /** The container whose direct children carry `[data-segment-option]`. Positions are relative to it. */
    trackRef: React.RefObject<HTMLElement | null>;
    items: ReadonlyArray<SegmentedThumbItem<K>>;
    activeValue: K;
    disabled?: boolean;
    /** Whether global liquid glass is in effect; off means no grow, no drag, no lens. */
    enabled: boolean;
    onActivate: (value: K) => void;
}

export const useSegmentedThumb = <K extends string>({
    trackRef,
    items,
    activeValue,
    disabled,
    enabled,
    onActivate,
}: UseSegmentedThumbOptions<K>) => {
    // Base box of the option under the thumb; the grow and the stretch are added on top of it.
    const thumbPos = useSpring(0, THUMB_SPRING);
    const thumbSize = useSpring(0, THUMB_SPRING);
    const thumbCross = useSpring(SEGMENT_OPTION_HEIGHT, THUMB_SPRING);
    const crossCenter = useMotionValue(SEGMENT_OPTION_HEIGHT / 2 + 2);
    // Press grow (0 → SEGMENT_DRAG_GROW_PX) is additive; the stretch multiplies the grown box.
    const dragGrow = useSpring(0, GROW_SPRING);
    const stretchTarget = useMotionValue(0);
    const stretch = useSpring(stretchTarget, SEGMENT_STRETCH_SPRING);
    // Width/height and centred offsets are written directly instead of a CSS scale: the glass keeps
    // true corner radii and a true displacement map while it grows and stretches.
    const alongRatio = useTransform(stretch, (amount: number) => 1 + amount * SEGMENT_STRETCH_ALONG);
    const crossRatio = useTransform(stretch, (amount: number) => 1 - amount * SEGMENT_STRETCH_CROSS);
    const boxAlong = useTransform(
        [thumbSize, dragGrow, alongRatio],
        ([base, grow, ratio]: number[]) => (base + grow) * ratio,
    );
    const boxCross = useTransform(
        [thumbCross, dragGrow, crossRatio],
        ([base, grow, ratio]: number[]) => (base + grow) * ratio,
    );
    const boxLeft = useTransform(
        [thumbPos, thumbSize, boxAlong],
        ([pos, base, box]: number[]) => pos - (box - base) / 2,
    );
    const boxTop = useTransform([crossCenter, boxCross], ([center, box]: number[]) => center - box / 2);

    const [dragging, setDragging] = useState(false);
    const [ready, setReady] = useState(false);
    const [coveredIndex, setCoveredIndex] = useState(-1);
    const reducedRef = useRef(false);
    useEffect(() => {
        reducedRef.current = typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }, []);

    type Entry = { pos: number; size: number; cross: number; key: K; disabled: boolean };
    const layoutRef = useRef<Entry[]>([]);
    const draggingRef = useRef(false);
    const positionedRef = useRef(false);
    const trackStartRef = useRef(0);
    const trackScaleRef = useRef(1);
    const gestureRef = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
    // 拖动中指针的 clientX：宽度弹簧跟着指针所在项变宽 / 变窄时，用它把基准盒子的中心重新钉回指针下，
    // 否则宽度在跑、left 只在 pointermove 那一下写，停住的那几帧中心会漂（同 grid 导航栏的摇杆）。
    const dragPointerXRef = useRef<number | null>(null);
    const itemsRef = useRef(items);
    const activeValueRef = useRef(activeValue);
    const enabledRef = useRef(enabled);
    itemsRef.current = items;
    activeValueRef.current = activeValue;
    enabledRef.current = enabled;

    const activeIndex = Math.max(0, items.findIndex(item => item.key === activeValue));
    const itemsSignature = items.map(item => `${item.key}:${item.disabled ? 1 : 0}`).join('|');

    const measure = useCallback(() => {
        const track = trackRef.current;
        if (!track) return;
        const buttons = Array.from(track.querySelectorAll<HTMLElement>('[data-segment-option]'));
        layoutRef.current = buttons.map((button, index) => ({
            pos: button.offsetLeft,
            size: button.offsetWidth,
            cross: button.offsetHeight,
            key: itemsRef.current[index]?.key ?? '',
            disabled: itemsRef.current[index]?.disabled ?? true,
        }));
        crossCenter.set(track.clientHeight / 2);
    }, [crossCenter, trackRef]);

    const glideToIndex = useCallback((index: number) => {
        const layout = layoutRef.current;
        if (layout.length === 0) return;
        const entry = layout[Math.min(index, layout.length - 1)];
        if (!positionedRef.current) {
            thumbPos.jump(entry.pos);
            thumbSize.jump(entry.size);
            thumbCross.jump(entry.cross);
            positionedRef.current = true;
            setReady(true);
            return;
        }
        thumbPos.set(entry.pos);
        thumbSize.set(entry.size);
        thumbCross.set(entry.cross);
    }, [thumbCross, thumbPos, thumbSize]);

    useLayoutEffect(() => {
        measure();
        if (!draggingRef.current) glideToIndex(activeIndex);
    }, [activeIndex, glideToIndex, itemsSignature, measure]);

    useEffect(() => {
        const track = trackRef.current;
        if (!track || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(() => {
            measure();
            if (!draggingRef.current) glideToIndex(Math.max(0, itemsRef.current.findIndex(item => item.key === activeValueRef.current)));
        });
        observer.observe(track);
        track.querySelectorAll('[data-segment-option]').forEach(button => observer.observe(button));
        return () => observer.disconnect();
    }, [glideToIndex, itemsSignature, measure, trackRef]);

    // ---- the stretch: sample the speed of the hand / glide, write a target, let the spring follow ----
    const stretchSampleRef = useRef<{ x: number; t: number } | null>(null);
    const stretchSpeedRef = useRef(0);
    const stretchIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const stretchReturnRef = useRef<{ stop: () => void } | null>(null);
    const clearStretchIdleTimer = useCallback(() => {
        if (stretchIdleTimerRef.current !== null) {
            clearTimeout(stretchIdleTimerRef.current);
            stretchIdleTimerRef.current = null;
        }
    }, []);
    const settleStretch = useCallback(() => {
        clearStretchIdleTimer();
        stretchReturnRef.current?.stop();
        stretchSpeedRef.current = 0;
        if (reducedRef.current) {
            stretchTarget.jump(0);
            return;
        }
        stretchReturnRef.current = animate(stretchTarget, 0, {
            duration: SEGMENT_STRETCH_RETURN_SECONDS,
            ease: SEGMENT_STRETCH_RETURN_EASE,
        });
    }, [clearStretchIdleTimer, stretchTarget]);
    const applyStretch = useCallback((amount: number) => {
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        stretchTarget.set(amount);
        clearStretchIdleTimer();
        stretchIdleTimerRef.current = setTimeout(settleStretch, SEGMENT_STRETCH_IDLE_MS);
    }, [clearStretchIdleTimer, settleStretch, stretchTarget]);
    const sampleStretch = useCallback((clientX: number, timeStamp: number, atEdge: boolean) => {
        if (reducedRef.current) return;
        const sample = stretchSampleRef.current;
        if (!sample) {
            stretchSampleRef.current = { x: clientX, t: timeStamp };
            return;
        }
        const dt = timeStamp - sample.t;
        if (dt < SEGMENT_SPEED_SAMPLE_MIN_MS) return;
        const instantSpeed = ((clientX - sample.x) / dt) * 1000;
        stretchSpeedRef.current = stretchSpeedRef.current * SEGMENT_SPEED_SMOOTHING
            + instantSpeed * (1 - SEGMENT_SPEED_SMOOTHING);
        stretchSampleRef.current = { x: clientX, t: timeStamp };
        const magnitude = Math.abs(segmentStretchFromSpeed(stretchSpeedRef.current));
        applyStretch(magnitude === 0 ? 0 : atEdge ? -magnitude : magnitude);
    }, [applyStretch]);

    // A thumb gliding on its own (click, release snap, options changing) stretches by its own speed.
    useMotionValueEvent(thumbPos, 'change', () => {
        if (draggingRef.current || reducedRef.current || !enabledRef.current) return;
        applyStretch(segmentStretchFromSpeed(thumbPos.getVelocity()));
    });

    useEffect(() => () => {
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        clearStretchIdleTimer();
    }, [clearStretchIdleTimer]);

    const posBounds = useCallback(() => {
        const layout = layoutRef.current;
        if (layout.length === 0) return { min: 0, max: Number.POSITIVE_INFINITY };
        const last = layout[layout.length - 1];
        return { min: 0, max: Math.max(0, last.pos + last.size - thumbSize.get()) };
    }, [thumbSize]);

    const pointerTarget = useCallback((clientX: number): { pos: number; max: number } => {
        const scale = trackScaleRef.current || 1;
        const local = (clientX - trackStartRef.current) / scale;
        const { max } = posBounds();
        return { pos: Math.max(0, Math.min(max, local - thumbSize.get() / 2)), max };
    }, [posBounds, thumbSize]);

    const indexAtClientX = useCallback((clientX: number): number => {
        const layout = layoutRef.current;
        if (layout.length === 0) return -1;
        const scale = trackScaleRef.current || 1;
        const local = (clientX - trackStartRef.current) / scale;
        let best = -1;
        let bestDistance = Number.POSITIVE_INFINITY;
        layout.forEach((entry, index) => {
            if (entry.disabled) return;
            const distance = Math.abs(entry.pos + entry.size / 2 - local);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = index;
            }
        });
        return best;
    }, []);

    // 真拖动（越过阈值）后，宽度弹簧带动的每一帧把中心对回指针；按下只吸附、还没拖时不抢
    // glideToIndex 设下的目标，免得摇杆先滑到落点再滑到项中心，变成两段式移动。
    useMotionValueEvent(thumbSize, 'change', () => {
        if (!draggingRef.current || !gestureRef.current?.moved) return;
        const clientX = dragPointerXRef.current;
        if (clientX === null) return;
        thumbPos.jump(pointerTarget(clientX).pos);
    });

    const updateCovered = useCallback((index: number) => {
        setCoveredIndex(prev => (prev === index ? prev : index));
    }, []);

    // A drag that changes the choice swallows the click that follows it. The timer clears the flag
    // if no click comes at all (release outside the button).
    const suppressClickRef = useRef(false);
    const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const clearSuppressClickTimer = useCallback(() => {
        if (suppressClickTimerRef.current !== null) {
            clearTimeout(suppressClickTimerRef.current);
            suppressClickTimerRef.current = null;
        }
    }, []);
    useEffect(() => clearSuppressClickTimer, [clearSuppressClickTimer]);

    const finishGesture = useCallback((event: PointerEvent | React.PointerEvent<HTMLElement> | null, cancelled: boolean) => {
        const gesture = gestureRef.current;
        if (!gesture) return;
        if (event && event.pointerId !== gesture.pointerId) return;
        gestureRef.current = null;
        draggingRef.current = false;
        dragPointerXRef.current = null;
        setDragging(false);
        updateCovered(-1);
        const track = trackRef.current;
        if (track?.hasPointerCapture(gesture.pointerId)) track.releasePointerCapture(gesture.pointerId);
        if (reducedRef.current) dragGrow.jump(0);
        else dragGrow.set(0);
        settleStretch();
        stretchSampleRef.current = null;

        if (cancelled || !gesture.moved) {
            glideToIndex(Math.max(0, itemsRef.current.findIndex(item => item.key === activeValueRef.current)));
            return;
        }
        const centerX = event && 'clientX' in event ? event.clientX : gesture.startX;
        const index = indexAtClientX(centerX);
        if (index < 0) {
            glideToIndex(Math.max(0, itemsRef.current.findIndex(item => item.key === activeValueRef.current)));
            return;
        }
        glideToIndex(index);
        const key = itemsRef.current[index]?.key;
        if (key && key !== activeValueRef.current) {
            suppressClickRef.current = true;
            clearSuppressClickTimer();
            suppressClickTimerRef.current = setTimeout(() => {
                suppressClickTimerRef.current = null;
                suppressClickRef.current = false;
            }, 0);
            onActivate(key);
        }
    }, [clearSuppressClickTimer, dragGrow, glideToIndex, indexAtClientX, onActivate, settleStretch, trackRef, updateCovered]);

    // A pointer let go outside the control, or the window losing focus, must still end the press.
    useEffect(() => {
        if (!dragging) return undefined;
        const release = (event: Event) => {
            if (event instanceof PointerEvent && event.pointerId !== gestureRef.current?.pointerId) return;
            finishGesture(null, true);
        };
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
        window.addEventListener('blur', release);
        return () => {
            window.removeEventListener('pointerup', release);
            window.removeEventListener('pointercancel', release);
            window.removeEventListener('blur', release);
        };
    }, [dragging, finishGesture]);

    // A control disabled, or liquid glass turned off, while held lets go without changing anything.
    useEffect(() => {
        if ((disabled || !enabled) && gestureRef.current) finishGesture(null, true);
    }, [disabled, enabled, finishGesture]);

    const handlePointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
        if (!enabledRef.current || disabled) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (gestureRef.current) return;
        const track = trackRef.current;
        if (!track) return;
        measure();
        const rect = track.getBoundingClientRect();
        trackStartRef.current = rect.left;
        trackScaleRef.current = track.offsetWidth > 0 ? rect.width / track.offsetWidth : 1;
        gestureRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
        dragPointerXRef.current = event.clientX;
        draggingRef.current = true;
        setDragging(true);
        // 按下就吸附到落点所在那一项：位置和基准宽度一起交给弹簧。宽度弹簧随即变成那一项的宽，
        // 和 grid 导航栏的摇杆一样从落点那一项的形状开始；还没越过阈值前不跟手（见 pointermove）。
        const pressedIndex = indexAtClientX(event.clientX);
        if (pressedIndex >= 0) {
            glideToIndex(pressedIndex);
        } else {
            const target = pointerTarget(event.clientX);
            thumbPos.set(target.pos);
        }
        updateCovered(pressedIndex);
        if (reducedRef.current) dragGrow.jump(SEGMENT_DRAG_GROW_PX);
        else dragGrow.set(SEGMENT_DRAG_GROW_PX);
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        clearStretchIdleTimer();
        stretchSpeedRef.current = 0;
        stretchSampleRef.current = { x: event.clientX, t: event.timeStamp };
        stretchTarget.set(0);
    }, [clearStretchIdleTimer, disabled, dragGrow, glideToIndex, indexAtClientX, measure, pointerTarget, stretchTarget, thumbPos, trackRef, updateCovered]);

    const handlePointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        if (!gesture.moved) {
            const dx = event.clientX - gesture.startX;
            const dy = event.clientY - gesture.startY;
            if (Math.abs(dx) <= TAP_SLOP_PX || Math.abs(dx) < Math.abs(dy)) return;
            gesture.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.preventDefault();
        }
        dragPointerXRef.current = event.clientX;
        // 宽度自动跟着指针所在项：和 grid 导航栏的摇杆一样，拖到哪一项就变成哪一项的宽（弹簧补间）。
        const hoveredIndex = indexAtClientX(event.clientX);
        if (hoveredIndex >= 0) thumbSize.set(layoutRef.current[hoveredIndex].size);
        const target = pointerTarget(event.clientX);
        thumbPos.jump(target.pos);
        updateCovered(hoveredIndex);
        sampleStretch(event.clientX, event.timeStamp, isSegmentThumbAtEdge(target.pos, target.max));
    }, [indexAtClientX, pointerTarget, sampleStretch, thumbPos, thumbSize, updateCovered]);

    const handlePointerUp = useCallback((event: React.PointerEvent<HTMLElement>) => {
        finishGesture(event, false);
    }, [finishGesture]);
    const handlePointerCancel = useCallback((event: React.PointerEvent<HTMLElement>) => {
        finishGesture(event, true);
    }, [finishGesture]);

    /** Whether the browser's click after a drag must be ignored by the option's onClick. */
    const consumeSuppressedClick = useCallback((): boolean => {
        if (!suppressClickRef.current) return false;
        suppressClickRef.current = false;
        return true;
    }, []);

    return {
        thumbDragging: dragging,
        thumbBoxLeft: boxLeft,
        thumbBoxTop: boxTop,
        thumbBoxWidth: boxAlong,
        thumbBoxHeight: boxCross,
        thumbReady: ready,
        coveredIndex,
        consumeSuppressedClick,
        thumbHandlers: {
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: handlePointerUp,
            onPointerCancel: handlePointerCancel,
        },
    };
};

export default useSegmentedThumb;
