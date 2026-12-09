import React, { useCallback, useState } from 'react';
import { Grid3DSlider, type Grid3DSliderItem } from '../../src/library/suites/grid/home/Grid3DSlider';
import type { ProbeDefinition } from './definition';
// dev/probes/mountedSlider.probe.tsx
// 验证 Grid3DSlider 的 10 张滑动窗口：滚动方式不变，只有挂载范围跟着视口挪。

const ITEMS: Grid3DSliderItem[] = Array.from({ length: 100 }, (_, index) => ({
    id: `card-${index}`,
    name: `Card ${index}`,
    description: `Description ${index}`,
}));

const MountedSliderProbe: React.FC = () => {
    const [focusedIndex, setFocusedIndex] = useState(0);
    const handleSelect = useCallback(() => undefined, []);
    const openGridMap = useCallback(() => undefined, []);

    return (
        <div className="h-screen w-screen">
            <Grid3DSlider
                items={ITEMS}
                focusedIndex={focusedIndex}
                onFocusedIndexChange={setFocusedIndex}
                onSelect={handleSelect}
                isInteractive
                isDaylight={false}
                tabs={[]}
                mapButtonLabel="Map"
                openGridMap={openGridMap}
                actions={[]}
            />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'mountedSlider',
    title: 'Grid3D 滑块 · 10 张滑动窗口',
    description: '滚动不变，只挂 10 张卡；划到边缘增量加载，离开 10 秒后卸载。',
    Component: MountedSliderProbe,
};

export default definition;
