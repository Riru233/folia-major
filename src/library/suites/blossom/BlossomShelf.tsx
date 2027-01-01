import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useGlass } from '@/shinoinject/useGlass';

// src/library/suites/blossom/BlossomShelf.tsx
// Blossom 样式一级分类下的横向二级入口条（参照 Windows Media Center 构图 + grid 液态玻璃质感）：
// - 液态玻璃底板用纯 CSS 钉死在 (--blossom-anchor-x, --blossom-strip-pad-top)，不依赖 JS 测量；
// - 外层绝对定位层只负责跨一级分类时的上下进出过渡（向下切入时旧栏上移淡出、新栏自下而上进入，反之亦然）；
// - 内层横向轨道只负责同分类内的左右弹簧平移，选中项始终稳稳落入固定玻璃槽位。

export type BlossomCategoryTile = {
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    disabled?: boolean;
    title?: string;
    /** 该二级分类下可用于聚焦卡片封面拼贴的封面地址列表（最多取前 6 张）。 */
    coverUrls?: readonly string[];
    /** 聚焦卡片内的自定义主视觉（例如“用户”子项的大尺寸头像或音源图标），设置后优先于封面拼贴显示。 */
    heroContent?: React.ReactNode;
    /** 非聚焦图标容器的附加类名（例如彩色头像 / 音源图标需要更高的默认不透明度）。 */
    glyphClassName?: string;
    onSelect: () => void;
    /** 点击按钮时的自定义动作（未提供时退回 onSelect），用于鼠标点击直达交互同时保持方向键只切焦点。 */
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
    /** 在聚焦态按 Enter 时的激活回调。 */
    onActivate?: () => void;
};

type BlossomShelfProps = {
    tiles: readonly BlossomCategoryTile[];
    isDaylight: boolean;
    ariaLabel?: string;
    /** 所属一级分类键：切换一级分类时触发水平栏上下切换过渡。 */
    branchKey?: string;
    /** 一级分类切换方向：1 为向下切入（旧栏上移淡出、新栏自下而上进入），-1 为向上切入。 */
    branchDirection?: 1 | -1;
    /** 首页隐藏时立刻收起高亮液态玻璃框，以便返回首页时重新触发宽高放大动画。 */
    plateHidden?: boolean;
    /** 首页可见时延迟至横向导航结束后再通过 width/height 放大高亮液态玻璃框。 */
    plateRevealDelay?: number;
};

const BRANCH_SLIDE_PX = 44;

const BRANCH_VARIANTS = {
    enter: (direction: 1 | -1) => ({ y: direction * BRANCH_SLIDE_PX, opacity: 0 }),
    center: { y: 0, opacity: 1 },
    exit: (direction: 1 | -1) => ({ y: direction * -BRANCH_SLIDE_PX, opacity: 0 }),
};

const HORIZONTAL_SPRING = { type: 'spring' as const, stiffness: 280, damping: 30, mass: 0.9 };

const MosaicCell: React.FC<{ url: string }> = ({ url }) => {
    const [failed, setFailed] = useState(false);
    if (failed) return <span className="blossom-tile-mosaic-cell" />;
    return (
        <span className="blossom-tile-mosaic-cell">
            <img
                src={getSizedCoverUrl(url, 180)}
                alt=""
                draggable={false}
                loading="lazy"
                decoding="async"
                onError={() => setFailed(true)}
            />
        </span>
    );
};

const renderMosaic = (coverUrls: readonly string[], fallbackIcon: React.ReactNode) => {
    const valid = coverUrls.filter(Boolean).slice(0, 6);
    if (valid.length === 0) {
        return (
            <span className="blossom-tile-icon-hero" aria-hidden="true">
                {fallbackIcon}
            </span>
        );
    }
    const layoutClass = valid.length >= 5
        ? 'blossom-tile-mosaic-6'
        : valid.length >= 4
            ? 'blossom-tile-mosaic-4'
            : valid.length >= 2
                ? 'blossom-tile-mosaic-2'
                : 'blossom-tile-mosaic-1';
    const shown = valid.length === 5 ? valid.slice(0, 4) : valid.length === 3 ? valid.slice(0, 2) : valid;
    return (
        <span className={`blossom-tile-mosaic ${layoutClass}`} aria-hidden="true">
            {shown.map((url, idx) => (
                <MosaicCell key={`${url}-${idx}`} url={url} />
            ))}
        </span>
    );
};

interface BlossomStripLayerProps {
    tiles: readonly BlossomCategoryTile[];
    anchorRef: React.RefObject<HTMLSpanElement | null>;
    stripWidthVersion: number;
    calm: boolean;
    direction: 1 | -1;
}

const BlossomStripLayer: React.FC<BlossomStripLayerProps> = ({
    tiles,
    anchorRef,
    stripWidthVersion,
    calm,
    direction,
}) => {
    const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
    const activeId = tiles.find(tile => tile.active)?.id ?? null;
    // 只有同一分类内 activeId 真实发生切换（左右按键/点击/横向滚轮）才开水平过渡；
    // 切分支首次挂载（含 StrictMode 双重执行）和窗口缩放一律直接落位，不产生水平动画。
    const prevActiveIdRef = useRef<string | null>(activeId);
    const lastWidthVersionRef = useRef(stripWidthVersion);
    const [trackState, setTrackState] = useState<{ x: number; animate: boolean } | null>(null);

    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        const activeButton = activeId ? buttonRefs.current.get(activeId) : null;
        if (!anchor || !activeButton) return;
        const targetX = anchor.offsetLeft - activeButton.offsetLeft;
        const resized = lastWidthVersionRef.current !== stripWidthVersion;
        lastWidthVersionRef.current = stripWidthVersion;
        const horizontalSwitched = prevActiveIdRef.current !== activeId;
        prevActiveIdRef.current = activeId;
        const shouldAnimate = horizontalSwitched && !resized && !calm;
        setTrackState(prev => (
            prev && prev.x === targetX && prev.animate === shouldAnimate
                ? prev
                : { x: targetX, animate: shouldAnimate }
        ));
    }, [activeId, anchorRef, calm, stripWidthVersion, tiles.length]);

    return (
        <motion.div
            className="blossom-strip-layer"
            custom={direction}
            variants={BRANCH_VARIANTS}
            initial={calm ? false : 'enter'}
            animate="center"
            exit={calm ? { opacity: 0 } : 'exit'}
            transition={calm ? { duration: 0 } : {
                y: { type: 'spring', stiffness: 320, damping: 32, mass: 0.9 },
                opacity: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
            }}
        >
            <motion.div
                className="blossom-strip-track"
                initial={false}
                animate={{ x: trackState ? trackState.x : 0 }}
                transition={trackState?.animate ? HORIZONTAL_SPRING : { duration: 0 }}
                style={{ visibility: trackState ? 'visible' : 'hidden' }}
            >
                {tiles.map(tile => (
                    <button
                        key={tile.id}
                        ref={node => {
                            if (node) buttonRefs.current.set(tile.id, node);
                            else buttonRefs.current.delete(tile.id);
                        }}
                        type="button"
                        role="tab"
                        aria-selected={tile.active}
                        data-blossom-entry={tile.id}
                        data-active={tile.active || undefined}
                        disabled={tile.disabled}
                        title={tile.title || tile.label}
                        className={`blossom-tile ${tile.active ? 'blossom-tile-focused' : 'blossom-tile-idle'}`}
                        onClick={event => {
                            if (tile.onClick) tile.onClick(event);
                            else tile.onSelect();
                        }}
                    >
                        {tile.active ? (
                            <motion.span
                                className="blossom-tile-card"
                                initial={trackState?.animate ? { opacity: 0.5, scale: 0.92 } : false}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={trackState?.animate ? { duration: 0.24, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
                            >
                                {tile.heroContent ? (
                                    <span className="blossom-tile-icon-hero" aria-hidden="true">
                                        {tile.heroContent}
                                    </span>
                                ) : renderMosaic(tile.coverUrls ?? [], tile.icon)}
                            </motion.span>
                        ) : (
                            <span
                                className={tile.glyphClassName ? `blossom-tile-glyph ${tile.glyphClassName}` : 'blossom-tile-glyph'}
                                aria-hidden="true"
                            >
                                {tile.icon}
                            </span>
                        )}
                        <span className="blossom-tile-label">{tile.label}</span>
                    </button>
                ))}
            </motion.div>
        </motion.div>
    );
};

const BlossomShelf: React.FC<BlossomShelfProps> = ({
    tiles,
    isDaylight,
    ariaLabel,
    branchKey = 'default',
    branchDirection = 1,
    plateHidden = false,
    plateRevealDelay,
}) => {
    const calm = useReducedMotionFor('uiMicroMotion');
    const stripRef = useRef<HTMLDivElement>(null);
    const anchorRef = useRef<HTMLSpanElement>(null);
    const lastStripWidthRef = useRef(0);
    const [stripWidthVersion, setStripWidthVersion] = useState(0);

    const hasActive = tiles.some(tile => tile.active);
    const shouldAnimatePlate = !calm && plateRevealDelay !== undefined;

    useGlass();

    useEffect(() => {
        const strip = stripRef.current;
        if (!strip) return;
        lastStripWidthRef.current = strip.clientWidth;
        const observer = new ResizeObserver(() => {
            const width = strip.clientWidth;
            if (width === lastStripWidthRef.current) return;
            lastStripWidthRef.current = width;
            setStripWidthVersion(version => version + 1);
        });
        observer.observe(strip);
        return () => observer.disconnect();
    }, []);

    return (
        <div
            ref={stripRef}
            className="blossom-strip"
            role="tablist"
            aria-label={ariaLabel}
            data-blossom-shelf
        >
            {/* 固定水平锚点探针：CSS 变量 --blossom-anchor-x 决定位置，JS 只读 offsetLeft。 */}
            <span ref={anchorRef} className="blossom-strip-anchor" aria-hidden="true" />

            {/* 常驻单块液态玻璃底板：外层槽位钉死位置，内层在进入/返回首页时通过 width/height 居中放大并全程保留液态玻璃滤镜。 */}
            <div className="blossom-tile-glass-plate-slot" aria-hidden="true">
                <motion.div
                    data-glass
                    data-glass-bg-global="false"
                    data-glass-light
                    className="blossom-tile-glass-plate"
                    initial={shouldAnimatePlate ? { width: '42%', height: '42%', opacity: 0 } : false}
                    animate={plateHidden ? { width: '42%', height: '42%', opacity: 0 } : { width: '100%', height: '100%', opacity: 1 }}
                    transition={plateHidden
                        ? { duration: 0 }
                        : shouldAnimatePlate
                            ? {
                                width: { duration: 0.42, delay: plateRevealDelay, ease: [0.16, 1, 0.3, 1] },
                                height: { duration: 0.42, delay: plateRevealDelay, ease: [0.16, 1, 0.3, 1] },
                                opacity: { duration: 0.24, delay: plateRevealDelay, ease: [0.16, 1, 0.3, 1] },
                            }
                            : { duration: 0 }}
                    style={{
                        visibility: hasActive ? 'visible' : 'hidden',
                        color: 'var(--text-primary)',
                        boxShadow: isDaylight
                            ? '0 14px 32px rgba(40, 40, 40, 0.14)'
                            : '0 16px 36px rgba(0, 0, 0, 0.32)',
                    }}
                />
            </div>

            <AnimatePresence initial={false} custom={branchDirection}>
                <BlossomStripLayer
                    key={branchKey}
                    tiles={tiles}
                    anchorRef={anchorRef}
                    stripWidthVersion={stripWidthVersion}
                    calm={calm}
                    direction={branchDirection}
                />
            </AnimatePresence>
        </div>
    );
};

export default BlossomShelf;
