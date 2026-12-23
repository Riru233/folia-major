import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent, useSpring, useTransform } from 'framer-motion';
import {
    PRESS_GROW_PX,
    SPEED_SAMPLE_MIN_MS,
    SPEED_SMOOTHING,
    STRETCH_IDLE_MS,
    STRETCH_RETURN_EASE,
    STRETCH_RETURN_SECONDS,
    STRETCH_SPRING,
    STRETCH_X,
    STRETCH_Y,
    THUMB_OFF_LEFT,
    THUMB_ON_LEFT,
    THUMB_SIZE,
    TRACK_HEIGHT,
    isOnSide,
    isThumbAtEdge,
    stretchAmountForDrag,
    stretchAmountFromSpeed,
    thumbLeftForPointer,
} from './toggleThumb';

// src/components/modal/settings/kit/useToggleThumb.ts
// The joystick of a switch, after the Grid3D navigation thumb. The thumb is a separate element over
// the track: pressing anywhere grows it (width and height, as Grid3D's thumb does), dragging takes
// it off its stop and lets it stretch with the speed of the hand, and a release springs onto the
// nearest side.
// A plain tap still goes through the button's own click, so the keyboard and a screen reader see
// an ordinary switch. Continuous motion stays in MotionValues; only "pressed" is React state.

// The same springs as Grid3D's thumb: one spring carries every glide and retargets in place, so a
// change of side while the last glide is still running carries its velocity instead of restarting.
const THUMB_SPRING = { stiffness: 320, damping: 32, mass: 0.9 } as const;
const PRESS_GROW_SPRING = { stiffness: 500, damping: 30 } as const;
/** A move shorter than this is still a tap: the click toggles, the thumb stays where it was. */
const TAP_SLOP_PX = 4;

interface UseToggleThumbOptions {
    trackRef: React.RefObject<HTMLElement | null>;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    /** The app's reduce-motion setting for interface motion: glides and shape changes jump instead. */
    reduced: boolean;
    /** Called as a press starts, before it is known whether the hand will drag. */
    onPressStart?: () => void;
}

/**
 * Drives the switch's thumb: where its box sits, the press grow, the drag and the stretch.
 * `handlers` go on the button, `onClick` included so a drag that ends on the other side does not
 * also fire the toggle of the click that follows it.
 */
export const useToggleThumb = ({ trackRef, checked, onChange, disabled, reduced, onPressStart }: UseToggleThumbOptions) => {
    // Resting position of the thumb's left edge. A spring, so a change of side glides and never jumps.
    const thumbLeft = useSpring(checked ? THUMB_ON_LEFT : THUMB_OFF_LEFT, THUMB_SPRING);
    // Press grow (0 → PRESS_GROW_PX) is added on top of the resting box; the box itself is what grows.
    const pressGrow = useSpring(0, PRESS_GROW_SPRING);
    // The stretch is a spring chasing a target written from the speed of the hand (see toggleThumb.ts).
    const stretchTarget = useMotionValue(0);
    const stretch = useSpring(stretchTarget, STRETCH_SPRING);
    const widthRatio = useTransform(stretch, (amount: number) => 1 + amount * STRETCH_X);
    const heightRatio = useTransform(stretch, (amount: number) => 1 - amount * STRETCH_Y);
    // The box: the grow is added first, the stretch multiplies the grown box. Both axes are anchored
    // at the centre, so the extra width takes half off the left and the extra height splits top and
    // bottom around the middle of the track. Left/top/width/height are written directly instead of
    // a transform: the glass layers inside then keep true corner radii and a true displacement map.
    const boxWidth = useTransform([pressGrow, widthRatio], ([grow, ratio]: number[]) => (THUMB_SIZE + grow) * ratio);
    const boxHeight = useTransform([pressGrow, heightRatio], ([grow, ratio]: number[]) => (THUMB_SIZE + grow) * ratio);
    const boxLeft = useTransform([thumbLeft, boxWidth], ([left, box]: number[]) => left - (box - THUMB_SIZE) / 2);
    const boxTop = useTransform(boxHeight, (box: number) => (TRACK_HEIGHT - box) / 2);

    const [pressed, setPressed] = useState(false);
    const gestureRef = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
    // Mirrors of the props so the pointer handlers and the release timeout read the latest ones
    // without being recreated for every render.
    const checkedRef = useRef(checked);
    const disabledRef = useRef(disabled);
    const reducedRef = useRef(reduced);
    const onChangeRef = useRef(onChange);
    const onPressStartRef = useRef(onPressStart);
    checkedRef.current = checked;
    disabledRef.current = disabled;
    reducedRef.current = reduced;
    onChangeRef.current = onChange;
    onPressStartRef.current = onPressStart;

    // Viewport geometry of the track, cached on press. The thumb grows while pressed but the track
    // does not, so one read per gesture is enough.
    const trackRectLeftRef = useRef(0);
    const trackScaleRef = useRef(1);

    const glideTo = useCallback((left: number) => {
        if (reducedRef.current) thumbLeft.jump(left);
        else thumbLeft.set(left);
    }, [thumbLeft]);
    const glideToChecked = useCallback(() => {
        glideTo(checkedRef.current ? THUMB_ON_LEFT : THUMB_OFF_LEFT);
    }, [glideTo]);

    // The side set from outside (a click, the keyboard, the parent) glides the thumb there. While the
    // hand is down the gesture owns the position; the release puts it right.
    useLayoutEffect(() => {
        if (gestureRef.current) return;
        glideToChecked();
    }, [checked, glideToChecked]);

    const setPress = useCallback((down: boolean) => {
        const grow = down ? PRESS_GROW_PX : 0;
        if (reducedRef.current) {
            pressGrow.jump(grow);
        } else {
            pressGrow.set(grow);
        }
    }, [pressGrow]);

    // ---- the stretch: sample the speed of the hand, write a target, let the spring follow ----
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
        stretchReturnRef.current = null;
        stretchSpeedRef.current = 0;
        if (reducedRef.current) {
            stretchTarget.set(0);
            return;
        }
        stretchReturnRef.current = animate(stretchTarget, 0, {
            duration: STRETCH_RETURN_SECONDS,
            ease: STRETCH_RETURN_EASE,
        });
    }, [clearStretchIdleTimer, stretchTarget]);
    const applyStretch = useCallback((amount: number) => {
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        stretchTarget.set(amount);
        clearStretchIdleTimer();
        stretchIdleTimerRef.current = setTimeout(settleStretch, STRETCH_IDLE_MS);
    }, [clearStretchIdleTimer, settleStretch, stretchTarget]);
    const sampleStretch = useCallback((clientX: number, timeStamp: number, atEdge: boolean) => {
        if (reducedRef.current) return;
        const sample = stretchSampleRef.current;
        if (!sample) {
            stretchSampleRef.current = { x: clientX, t: timeStamp };
            return;
        }
        const dt = timeStamp - sample.t;
        if (dt < SPEED_SAMPLE_MIN_MS) return;
        const instantSpeed = ((clientX - sample.x) / dt) * 1000;
        stretchSpeedRef.current = stretchSpeedRef.current * SPEED_SMOOTHING
            + instantSpeed * (1 - SPEED_SMOOTHING);
        stretchSampleRef.current = { x: clientX, t: timeStamp };
        applyStretch(stretchAmountForDrag(stretchSpeedRef.current, atEdge));
    }, [applyStretch]);

    // A thumb that glides on its own (a click, a change of side, a release snap) stretches by its own
    // speed; the sign then comes from the direction it travels. During a drag the hand's speed is
    // used instead and this listener stands aside.
    useMotionValueEvent(thumbLeft, 'change', () => {
        if (gestureRef.current) return;
        if (reducedRef.current) return;
        applyStretch(stretchAmountFromSpeed(thumbLeft.getVelocity()));
    });

    useEffect(() => () => {
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        if (stretchIdleTimerRef.current !== null) clearTimeout(stretchIdleTimerRef.current);
    }, []);

    // A drag ends on the other side: the click the browser sends after the pointer is not a tap on
    // the old state, so it is swallowed. The timer clears the flag if no click comes at all.
    const suppressClickRef = useRef(false);
    // A controlled parent may not take the side the thumb was dragged to. Once it has had a tick to
    // update `checked`, a thumb still on the other side returns to the side the prop names.
    const snapBackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const cancelSnapBack = useCallback(() => {
        if (snapBackTimerRef.current !== null) {
            clearTimeout(snapBackTimerRef.current);
            snapBackTimerRef.current = null;
        }
    }, []);
    const armSnapBack = useCallback((target: boolean) => {
        cancelSnapBack();
        snapBackTimerRef.current = setTimeout(() => {
            snapBackTimerRef.current = null;
            if (checkedRef.current !== target) glideToChecked();
        }, 0);
    }, [cancelSnapBack, glideToChecked]);
    useEffect(() => cancelSnapBack, [cancelSnapBack]);

    const finishGesture = useCallback((event: PointerEvent | React.PointerEvent<HTMLElement> | null, cancelled: boolean) => {
        const gesture = gestureRef.current;
        if (!gesture) return;
        if (event && event.pointerId !== gesture.pointerId) return;
        gestureRef.current = null;
        const track = trackRef.current;
        if (track?.hasPointerCapture(gesture.pointerId)) track.releasePointerCapture(gesture.pointerId);
        setPressed(false);
        setPress(false);
        settleStretch();
        stretchSampleRef.current = null;
        if (cancelled || !gesture.moved) {
            glideToChecked();
            return;
        }
        // Release on the side the thumb was let go on, not on the pointer: the thumb may have been
        // stopped by the end of its travel while the pointer went on.
        const next = isOnSide(thumbLeft.get());
        glideTo(next ? THUMB_ON_LEFT : THUMB_OFF_LEFT);
        suppressClickRef.current = true;
        setTimeout(() => {
            suppressClickRef.current = false;
        }, 0);
        if (next !== checkedRef.current) {
            onChangeRef.current(next);
            armSnapBack(next);
        }
    }, [armSnapBack, glideTo, glideToChecked, setPress, settleStretch, thumbLeft, trackRef]);

    // A pointer let go outside the button, or the window losing focus, must still end the press.
    // A normal release reaches the button first and clears the gesture, so these find none.
    useEffect(() => {
        if (!pressed) return undefined;
        const release = (event: Event) => {
            if (!gestureRef.current) return;
            if (event instanceof PointerEvent && event.pointerId !== gestureRef.current.pointerId) return;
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
    }, [finishGesture, pressed]);

    // A switch disabled while held lets go without changing anything.
    useEffect(() => {
        if (disabled && gestureRef.current) finishGesture(null, true);
    }, [disabled, finishGesture]);

    const handlePointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
        if (disabledRef.current) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (gestureRef.current) return;
        cancelSnapBack();
        const track = trackRef.current;
        if (!track) return;
        const rect = track.getBoundingClientRect();
        trackRectLeftRef.current = rect.left;
        trackScaleRef.current = track.offsetWidth > 0
            ? rect.width / track.offsetWidth
            : 1;
        gestureRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
        setPressed(true);
        onPressStartRef.current?.();
        setPress(true);
        // Start the stretch clean: nothing from an earlier glide may carry into this press.
        stretchReturnRef.current?.stop();
        stretchReturnRef.current = null;
        clearStretchIdleTimer();
        stretchSpeedRef.current = 0;
        stretchSampleRef.current = { x: event.clientX, t: event.timeStamp };
        stretchTarget.set(0);
    }, [cancelSnapBack, clearStretchIdleTimer, setPress, stretchTarget, trackRef]);

    const handlePointerMove = useCallback((event: React.PointerEvent<HTMLElement>) => {
        const gesture = gestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        if (!gesture.moved) {
            const dx = event.clientX - gesture.startX;
            const dy = event.clientY - gesture.startY;
            // A vertical move is the page scrolling (the button lets vertical pans through), not a
            // drag of the thumb.
            if (Math.abs(dx) <= TAP_SLOP_PX || Math.abs(dx) < Math.abs(dy)) return;
            gesture.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.preventDefault();
        }
        const scale = trackScaleRef.current || 1;
        const localX = (event.clientX - trackRectLeftRef.current) / scale;
        const left = thumbLeftForPointer(localX);
        thumbLeft.jump(left);
        sampleStretch(event.clientX, event.timeStamp, isThumbAtEdge(left));
    }, [sampleStretch, thumbLeft]);

    const handlePointerUp = useCallback((event: React.PointerEvent<HTMLElement>) => {
        finishGesture(event, false);
    }, [finishGesture]);
    const handlePointerCancel = useCallback((event: React.PointerEvent<HTMLElement>) => {
        finishGesture(event, true);
    }, [finishGesture]);

    const handleClick = useCallback(() => {
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
        }
        if (disabledRef.current) return;
        onChangeRef.current(!checkedRef.current);
    }, []);

    return {
        pressed,
        thumbBoxLeft: boxLeft,
        thumbBoxTop: boxTop,
        thumbBoxWidth: boxWidth,
        thumbBoxHeight: boxHeight,
        handlers: {
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: handlePointerUp,
            onPointerCancel: handlePointerCancel,
            onClick: handleClick,
        },
    };
};
