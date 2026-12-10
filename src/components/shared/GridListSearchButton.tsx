import React, { useState } from 'react';
import { motion, useIsPresent, useTransform } from 'framer-motion';
import { Command, List, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openCommandFilter, openCommandPalette } from '../../stores/useAppViewStore';
import { useInteractionSettingsStore } from '../../stores/useInteractionSettingsStore';
import { useEffectivePlayerBarStyle } from '../../hooks/useEffectivePlayerBarStyle';
import { usePlayerBottomBarBottomPx } from '../../hooks/usePlayerBottomBarBottomPx';
import { DOCKED_PLAYER_BAR_CLEARANCE_PX } from '../docked-player/DockedPlayerBar';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX } from '../../utils/playerBottomBarLayout';
import { SlideActionButton } from './SlideActionButton';

// Player-style grid action button: click for the list, or slide left to reveal search.
//
// Where the slide lands is a setting, so the destination is read here rather than passed in: the
// icon at the end of the track and the tooltip have to name the same place the gesture goes, and
// three grids each remembering to keep those three in step is three chances to get it wrong.
//
// The gesture itself is SlideActionButton, shared with the poster wall.

/**
 * 停靠样式下按钮要额外抬起来的高度。
 *
 * 浮动胶囊是一小块，基线（`usePlayerBottomBarBottomPx`）留出的净空够它用；停靠栏是贴底通栏的一条
 * （高 `DOCKED_PLAYER_BAR_HEIGHT_PX`），按基线放会把这颗按钮埋进栏里，所以在停靠样式下再抬
 * 「栏高 + 12 的缝」减掉基线，让它整个露在栏的上沿之上。
 */
const DOCKED_BAR_LIFT_PX = DOCKED_PLAYER_BAR_CLEARANCE_PX - PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;

interface GridListSearchButtonProps {
    isDaylight: boolean;
    accentColor: string;
    listTitle: string;
    /** What the slide is called when it opens this surface's filter, which is the default. */
    searchTitle: string;
    onOpenList: () => void;
    /** A smaller control of the same surface, stood above the button (a grid's "locate"). */
    above?: React.ReactNode;
}

export const GridListSearchButton: React.FC<GridListSearchButtonProps> = ({
    isDaylight,
    accentColor,
    listTitle,
    searchTitle,
    onOpenList,
    above,
}) => {
    const { t } = useTranslation();
    const slideTarget = useInteractionSettingsStore(state => state.gridActionButtonSlideTarget);
    const opensPalette = slideTarget === 'command-palette';
    const baseBottomPx = usePlayerBottomBarBottomPx();
    // 停靠样式下这条栏贴底通栏，按钮要整体抬到它上面；抬升量直接并进同一个 motion 值，
    // 这样用户拖动浮动胶囊调整基线时，两种样式的手感仍是一致的。迷你档强制停靠，用实际生效的外观。
    const playerBarStyle = useEffectivePlayerBarStyle();
    const bottomPx = useTransform(
        baseBottomPx,
        value => value + (playerBarStyle === 'docked' ? DOCKED_BAR_LIFT_PX : 0),
    );
    // 所在的网格层已经在退场时才挂上（打开集合后马上关掉，曲目在退场开始之后才到）就不渲染：
    // 父层退场中途才挂上的带 exit 的 motion 元素，framer 会把它登记为「退场未完成」却不再给它播退场，
    // 宿主的 AnimatePresence 于是等不到完成，透明的整屏网格层卸不掉、挡住首页。挂上时在场的照常随父层淡出；
    // 退场中同一个 key 又回到场内（AnimatePresence 复用旧实例）时再挂上。
    const isPresent = useIsPresent();
    const [mountedWhilePresent, setMountedWhilePresent] = useState(isPresent);
    if (isPresent && !mountedWhilePresent) setMountedWhilePresent(true);
    if (!mountedWhilePresent) return null;

    return (
        <motion.div
            initial={{ opacity: 0, x: 20, y: 12, scale: 0.92 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, y: 12, scale: 0.92 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            data-testid="grid-list-search-button"
            style={{ bottom: bottomPx }}
            className="pointer-events-auto fixed right-0 z-[60] pr-4 md:pr-8 group w-20 flex flex-col items-end gap-3"
        >
            {above}
            <SlideActionButton
                icon={List}
                title={listTitle}
                onActivate={onOpenList}
                slideIcon={opensPalette ? Command : Search}
                slideTitle={opensPalette ? t('options.gridSlideTargetCommandPalette') : searchTitle}
                onSlide={opensPalette ? openCommandPalette : openCommandFilter}
                isDaylight={isDaylight}
                accentColor={accentColor}
            />
        </motion.div>
    );
};
