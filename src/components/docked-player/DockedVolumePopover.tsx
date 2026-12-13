import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useGlass } from '@/shinoinject/useGlass';
import { capsuleGlassClass, capsuleGlassStyle } from '../floating-player/capsuleGlass';

// src/components/docked-player/DockedVolumePopover.tsx
// 停靠栏「特紧凑档」（紧凑档 + 窗口 ≤690px）专用的音量浮层。内容只有普通档那条音量杆本身——不加标题、不加图标、
// 不加静音钮、不加百分比；拖动时每次 onChange 都直接写音量，和普通滑杆一样平滑。
// 玻璃走 useGlass：layout effect 里挂滤镜，首帧就有 backdrop-filter。

export interface DockedVolumePopoverProps {
    anchorRect: DOMRect;
    volume: number;
    isMuted: boolean;
    onVolumeChange: (next: number) => void;
    onClose: () => void;
    isDaylight: boolean;
    accentColor: string;
    onEnter: () => void;
    onLeave: () => void;
}

const POPOVER_WIDTH = 112;
const POPOVER_HEIGHT = 44;
const VIEWPORT_GAP = 8;

const DockedVolumePopover: React.FC<DockedVolumePopoverProps> = ({
    anchorRect,
    volume,
    isMuted,
    onVolumeChange,
    onClose,
    isDaylight,
    accentColor,
    onEnter,
    onLeave,
}) => {
    const { t } = useTranslation();
    const panelRef = useRef<HTMLDivElement>(null);
    // 挂在 portal 里的浮层：useGlass 必须在组件自己的 layout effect 里跑，
    // 这样挂载那一次 commit 就把滤镜贴上，不会等到下一次别处重渲染才出现玻璃。
    useGlass();

    useEffect(() => {
        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target as HTMLElement | null;
            if (panelRef.current?.contains(target)) return;
            // 音量按钮自己由停靠栏那边的点击逻辑管：点它时不要抢先关掉再被 hover 重开。
            if (target?.closest('[data-testid="docked-volume-button"]')) return;
            onClose();
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('pointerdown', handlePointerDown, true);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [onClose]);

    if (typeof document === 'undefined') return null;

    // 贴在按钮正上方；贴到窗口边缘时收回来，不溢出屏幕。
    const centerX = anchorRect.left + anchorRect.width / 2;
    const left = Math.max(
        VIEWPORT_GAP,
        Math.min(centerX - POPOVER_WIDTH / 2, window.innerWidth - POPOVER_WIDTH - VIEWPORT_GAP),
    );
    const top = Math.max(VIEWPORT_GAP, anchorRect.top - POPOVER_HEIGHT - 12);

    return createPortal(
        <motion.div
            ref={panelRef}
            data-glass
            data-testid="docked-volume-popover"
            role="presentation"
            className={`fixed z-[141] flex items-center rounded-full px-4 ${capsuleGlassClass(isDaylight)}`}
            style={{
                left,
                top,
                width: POPOVER_WIDTH,
                height: POPOVER_HEIGHT,
                outline: '1px solid rgba(40,40,40,0.2)',
                ...capsuleGlassStyle(isDaylight),
            }}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onPointerEnter={onEnter}
            onPointerLeave={onLeave}
            onClick={event => event.stopPropagation()}
            onPointerDown={event => event.stopPropagation()}
            onContextMenu={event => event.preventDefault()}
        >
            <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                disabled={isMuted}
                aria-label={t('ui.volume')}
                onChange={event => onVolumeChange(Number(event.currentTarget.value))}
                className="w-20 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                style={{ accentColor }}
            />
        </motion.div>,
        document.body,
    );
};

export default DockedVolumePopover;
