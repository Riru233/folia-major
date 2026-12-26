import { describe, expect, it } from 'vitest';
import {
    PLAYER_CONTROL_SLOT_OPTIONS,
    isPlayerControlSlotAvailableInMini,
} from '../../../src/components/floating-player/playerControlSlotActions';

// test/unit/components/playerControlSlotMini.test.ts
// 迷你档只保留底部栏右侧的循环、上一首、下一首、随机队列和喜爱，其余动作不显示也不可选。

describe('player control slots in mini mode', () => {
    it('keeps only loop, previous, next, shuffle and like', () => {
        const allowed = PLAYER_CONTROL_SLOT_OPTIONS
            .filter(option => isPlayerControlSlotAvailableInMini(option.id))
            .map(option => option.id);

        expect(allowed).toEqual(['loop', 'prev', 'next', 'shuffle', 'like']);
    });

    it('hides every other action in mini mode', () => {
        const hidden = PLAYER_CONTROL_SLOT_OPTIONS
            .filter(option => !isPlayerControlSlotAvailableInMini(option.id))
            .map(option => option.id);

        expect(hidden).toEqual([
            'lyrics-timeline',
            'volume',
            'queue',
            'song-wall',
            'sleep-timer',
            'locate',
            'mark-moment',
            'add-to-playlist',
            'subtitles',
            'lyric-style',
        ]);
    });
});
