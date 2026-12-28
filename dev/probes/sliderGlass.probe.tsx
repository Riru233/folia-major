import React, { useMemo, useState } from 'react';
import { Slider } from '../../src/components/modal/settings/kit';
import { SettingsKitThemeContext, settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';

// dev/probes/sliderGlass.probe.tsx
// 设置共用滑块的液态玻璃拖杆：按住时放大并变成玻璃，松手恢复。

const SliderGlassProbe: React.FC = () => {
    const [value, setValue] = useState(50);
    const theme = DEFAULT_THEME;
    const kitTheme = useMemo(() => ({ isDaylight: false, theme }), [theme]);
    return (
        <SettingsKitThemeContext.Provider value={kitTheme}>
            <div
                className="st-window w-fit rounded-2xl bg-[var(--st-win)] p-6 text-[color:var(--st-t1)]"
                style={{ ...settingsTokens(false, theme), ...kitMotionTokens(false) }}
            >
                <Slider value={value} min={0} max={100} step={1} onChange={setValue} format={v => `${v}%`} />
            </div>
        </SettingsKitThemeContext.Provider>
    );
};

const definition: ProbeDefinition = {
    id: 'sliderGlass',
    title: '滑块 · 液态玻璃拖杆',
    description: '按住拖杆时放大并变玻璃（液态玻璃生效时）',
    Component: SliderGlassProbe,
};

export default definition;