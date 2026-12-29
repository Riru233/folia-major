import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useGlass } from '@/shinoinject/useGlass';

// src/library/suites/vertical/VerticalShelf.tsx
// 垂直样式一级分类下的横向二级入口条（参照 Windows Media Center 构图 + grid 液态玻璃质感）：
// 聚焦卡片水平位置钉死在锚点（--vertical-anchor-x，正对当前一级标题左缘），同分类内左右切换时横向轨道
// 平滑弹簧平移；跨一级分类上下切换时，水平栏整体随方向做上下进出过渡；整条栏共用一块常驻液态玻璃底板。

export type VerticalCategoryTile = {
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    disabled?: boolean;
    title?: string;
    /** 该二级分类下可用于聚焦卡片封面拼贴的封面地址列表（最多取前 6 张）。 */
    coverUrls?: readonly string[];
    onSelect: () => void;
};

type VerticalShelfProps = {
    tiles: readonly VerticalCategoryTile[];
    isDaylight: boolean;
    ariaLabel?: string;
    /** 所属一级分类键：切换一级分类时触发水平栏上下切换过渡。 */
    branchKey?: string;
    /** 一级分类切换方向：1 为向下切入（旧栏上移淡出、新栏自下而上进入），-1 为向上切入。 */
    branchDirection?: 1 | -1;
};

type PlateMetrics = {
    top: number;
    width: number;
    height: number;
};

const BRANCH_SLIDE_PX = 42;

const BRANCH_VARIANTS = {
    enter: (direction: 1 | -1) => ({ y: direction * BRANCH_SLIDE_PX, opacity: 0 }),
    center: { y: 0, opacity: 1 },
    exit: (direction: 1 | -1) => ({ y: direction * -BRANCH_SLIDE_PX, opacity: 0 }),
};

const MosaicCell: React.FC<{ url: string }> = ({ url }) => {
    const [failed, setFailed] = useState(false);
    if (failed) return <span className="vertical-tile-mosaic-cell" />;
    return (
        <span className="vertical-tile-mosaic-cell">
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
            <span className="vertical-tile-icon-hero" aria-hidden="true">
                {fallbackIcon}
            </span>
        );
    }
    const layoutClass = valid.length >= 5
        ? 'vertical-tile-mosaic-6'
        : valid.length >= 4
            ? 'vertical-tile-mosaic-4'
            : valid.length >= 2
                ? 'vertical-tile-mosaic-2'
                : 'vertical-tile-mosaic-1';
    const shown = valid.length === 5 ? valid.slice(0, 4) : valid.length === 3 ? valid.slice(0, 2) : valid;
    return (
        <span className={`vertical-tile-mosaic ${layoutClass}`} aria-hidden="true">
            {shown.map((url, idx) => (
                <MosaicCell key={`${url}-${idx}`} url={url} />
            ))}
        </span>
    );
};

interface VerticalStripTrackProps {
    tiles: readonly VerticalCategoryTile[];
    anchorRef: React.RefObject<HTMLSpanElement | null>;
    stripWidthVersion: number;
    calm: boolean;
    direction: 1 | -1;
    onPlateMetrics: (metrics: PlateMetrics | null) => void;
}

// 单个一级分类对应的横向轨道：独立持有横向弹簧，确保上下切换退场时原轨道水平位置冻结不乱跳，
// 新轨道从自身选中项位置顺畅滑入。
const VerticalStripTrack: React.FC<VerticalStripTrackProps> = ({
    tiles,
    anchorRef,
    stripWidthVersion,
    calm,
    direction,
    onPlateMetrics,
}) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
    const activeCardRef = useRef<HTMLSpanElement | null>(null);
    const hasPositionedRef = useRef(false);
    const lastWidthVersionRef = useRef(stripWidthVersion);

    const activeId = tiles.find(tile => tile.active)?.id ?? null;

    const trackXTarget = useMotionValue(0);
    const trackXSpring = useSpring(trackXTarget, { stiffness: 280, damping: 30, mass: 0.9 });
    const trackX = calm ? trackXTarget : trackXSpring;

    const syncTrack = useCallback((jump: boolean) => {
        const anchor = anchorRef.current;
        const track = trackRef.current;
        const activeButton = activeId ? buttonRefs.current.get(activeId) : null;
        if (!anchor || !track || !activeButton) {
            onPlateMetrics(null);
            return;
        }
        const targetX = anchor.offsetLeft - activeButton.offsetLeft;
        if (jump || calm || !hasPositionedRef.current) {
            trackXTarget.jump(targetX);
            trackXSpring.jump(targetX);
            hasPositionedRef.current = true;
        } else {
            trackXTarget.set(targetX);
        }

        const card = activeCardRef.current;
        if (!card) {
            onPlateMetrics(null);
            return;
        }
        onPlateMetrics({
            top: Math.round(track.offsetTop + activeButton.offsetTop + card.offsetTop),
            width: Math.round(card.offsetWidth),
            height: Math.round(card.offsetHeight),
        });
    }, [activeId, anchorRef, calm, onPlateMetrics, trackXSpring, trackXTarget]);

    useLayoutEffect(() => {
        const resized = lastWidthVersionRef.current !== stripWidthVersion;
        lastWidthVersionRef.current = stripWidthVersion;
        syncTrack(resized);
    }, [activeId, stripWidthVersion, tiles.length, syncTrack]);

    return (
        <motion.div
            ref={trackRef}
            className="vertical-strip-track"
            custom={direction}
            variants={BRANCH_VARIANTS}
            initial={calm ? false : 'enter'}
            animate="center"
            exit={calm ? { opacity: 0 } : 'exit'}
            transition={calm ? { duration: 0 } : {
                y: { type: 'spring', stiffness: 320, damping: 32, mass: 0.9 },
                opacity: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
            }}
            style={{ x: trackX }}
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
                    data-vertical-entry={tile.id}
                    data-active={tile.active || undefined}
                    disabled={tile.disabled}
                    title={tile.title || tile.label}
                    className={`vertical-tile ${tile.active ? 'vertical-tile-focused' : 'vertical-tile-idle'}`}
                    onClick={tile.onSelect}
                >
                    {tile.active ? (
                        <motion.span
                            ref={node => {
                                activeCardRef.current = node;
                            }}
                            className="vertical-tile-card"
                            initial={calm ? false : { opacity: 0.45, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={calm ? { duration: 0 } : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                        >
                            {renderMosaic(tile.coverUrls ?? [], tile.icon)}
                        </motion.span>
                    ) : (
                        <span className="vertical-tile-glyph" aria-hidden="true">
                            {tile.icon}
                        </span>
                    )}
                    <span className="vertical-tile-label">{tile.label}</span>
                </button>
            ))}
        </motion.div>
    );
};

const VerticalShelf: React.FC<VerticalShelfProps> = ({
    tiles,
    isDaylight,
    ariaLabel,
    branchKey = 'default',
    branchDirection = 1,
}) => {
    const calm = useReducedMotionFor('uiMicroMotion');
    const stripRef = useRef<HTMLDivElement>(null);
    const anchorRef = useRef<HTMLSpanElement>(null);
    const lastStripWidthRef = useRef(0);
    const [stripWidthVersion, setStripWidthVersion] = useState(0);
    const [plateMetrics, setPlateMetrics] = useState<PlateMetrics | null>(null);

    useGlass();

    const handlePlateMetrics = useCallback((next: PlateMetrics | null) => {
        setPlateMetrics(prev => {
            if (next === null) return prev === null ? prev : null;
            if (prev && prev.top === next.top && prev.width === next.width && prev.height === next.height) {
                return prev;
            }
            return next;
        });
    }, []);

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

    const cardBg = isDaylight ? 'rgba(255, 255, 255, 0.44)' : 'rgba(20, 20, 24, 0.38)';

    return (
        <div
            ref={stripRef}
            className="vertical-strip"
            role="tablist"
            aria-label={ariaLabel}
            data-vertical-shelf
        >
            {/* 固定水平锚点探针：CSS 变量 --vertical-anchor-x 决定位置，JS 只读 offsetLeft。 */}
            <span ref={anchorRef} className="vertical-strip-anchor" aria-hidden="true" />

            {/* 常驻单块液态玻璃底板：水平钉死在 --vertical-anchor-x 不动，仅在初次/视口缩放时同步宽高。 */}
            <div
                aria-hidden="true"
                data-glass
                data-glass-light
                className="vertical-tile-glass-plate"
                style={{
                    top: plateMetrics?.top ?? 0,
                    width: plateMetrics?.width ?? 0,
                    height: plateMetrics?.height ?? 0,
                    opacity: plateMetrics ? 1 : 0,
                    backgroundColor: cardBg,
                    color: 'var(--text-primary)',
                    boxShadow: isDaylight
                        ? '0 14px 32px rgba(40, 40, 40, 0.16)'
                        : '0 16px 36px rgba(0, 0, 0, 0.34)',
                }}
            />

            <AnimatePresence mode="popLayout" initial={false} custom={branchDirection}>
                <VerticalStripTrack
                    key={branchKey}
                    tiles={tiles}
                    anchorRef={anchorRef}
                    stripWidthVersion={stripWidthVersion}
                    calm={calm}
                    direction={branchDirection}
                    onPlateMetrics={handlePlateMetrics}
                />
            </AnimatePresence>
        </div>
    );
};

export default VerticalShelf;
