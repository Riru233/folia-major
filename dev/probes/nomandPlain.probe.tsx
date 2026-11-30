import React from 'react';
import { DEFAULT_NOMAND_BACKGROUND_TUNING, type Theme } from '../../src/types';
import NomandBackgroundLayer from '../../src/components/visualizer/backgrounds/nomand/NomandBackgroundLayer';
import type { ProbeDefinition } from './definition';

// dev/probes/nomandPlain.probe.tsx
// 漫游新增的「透明」效果：左边 effect='transparent'（并入漫游的旧「透明」背景），右边是默认的
// pixel 抖动。左栏应当是原封面直接铺满——没有 shader canvas、没有叠色、没有像素化。

const theme: Theme = {
    name: 'probe',
    fontStyle: 'sans',
    animationIntensity: 'normal',
    primaryColor: '#ffffff',
    secondaryColor: '#a0a0b8',
    accentColor: '#ff2d55',
    backgroundColor: '#101014',
};

const picture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 640, 360);
    grad.addColorStop(0, '#ff2d55');
    grad.addColorStop(0.5, '#ffcc00');
    grad.addColorStop(1, '#3a6bff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#0a0a0a';
    ctx.font = 'bold 96px sans-serif';
    ctx.fillText('COVER', 170, 210);
    return canvas.toDataURL('image/png');
};

const NomandPlainProbe: React.FC = () => {
    const [url, setUrl] = React.useState<string | null>(null);
    React.useEffect(() => setUrl(picture()), []);
    if (!url) return null;

    return (
        <div className="fixed inset-0 grid grid-cols-2">
            <div id="plain-half" className="relative">
                <NomandBackgroundLayer
                    coverUrl={url}
                    theme={theme}
                    isDaylight={false}
                    tuning={{ ...DEFAULT_NOMAND_BACKGROUND_TUNING, effect: 'transparent' }}
                />
                <span className="absolute bottom-2 left-2 text-xs text-white">nomand / transparent</span>
            </div>
            <div id="dither-half" className="relative">
                <NomandBackgroundLayer coverUrl={url} theme={theme} isDaylight={false} />
                <span className="absolute bottom-2 left-2 text-xs text-white">nomand / dithering</span>
            </div>
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'nomandPlain',
    title: '漫游·透明效果',
    description: 'nomand 的 transparent 效果应直接铺原封面：无 shader canvas、无叠色',
    Component: NomandPlainProbe,
};

export default probe;
