import { CloudSnow, Feather, FilePenLine, FolderCog, Frame, Gauge, Image, Images, KeyboardMusic, Languages, LifeBuoy, PackageMinus, Palette, PanelsLeftBottom, PenLine, PenTool, PictureInPicture2, Scan, ShieldCheck, SlidersHorizontal, Smartphone, Snowflake, Sparkles, Terminal, Type, Waves } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { HomeViewTab } from '../../types';
import shinoBanner from '../../../assets/banners/folia-shino-27.1.0.png?url';

// src/components/modal/newFeaturesRelease.ts
// 当前版本的介绍：卡片 id 和文案 key 对不上会在 test/unit/newFeaturesRelease.test.ts 里报出来。

type NewFeatureCard = {
    id: string;
    icon: LucideIcon;
};

/** 更新日志顶部的一张图。带 targetTab 时点它跳到首页的那个页签（先关掉日志所在的窗口）；不带就只是图。 */
type NewFeatureBanner = {
    imageUrl: string;
    targetTab?: HomeViewTab;
    /** 文案 key 前缀：`<key>.alt` 是图的说明，`<key>.hint` 是图上的跳转提示（没有跳转时不显示）。 */
    i18nKey: string;
};

type NewFeaturesRelease = {
    i18nKey: string;
    /** 界面上写的版本（可以带渠道字母，如 0.7.29S）；不给就按 help 页的版本号显示。 */
    displayVersion?: string;
    banner?: NewFeatureBanner;
    /** 重大更新：介绍上方显示「<代号> Update · 重大更新」标签；代号不翻译，文案在 help.majorUpdateLabel。
     *  servicePack：同一重大更新的热修复版，标签改成「<代号> Update SP<n> · 重大更新」，文案在 help.servicePackLabel。 */
    majorUpdate?: { codename: string; servicePack?: number };
    features: NewFeatureCard[];
};


export const NEW_FEATURES_RELEASE: NewFeaturesRelease = {
    i18nKey: 'releaseNotes.v27_1_0',
    majorUpdate: { codename: 'Severance', servicePack: 2 },
    banner: { imageUrl: shinoBanner, i18nKey: 'releaseNotes.v27_1_0.banner' },
    features: [
        { id: 'animation', icon: Waves },
        { id: 'glassBorder', icon: Frame },
        { id: 'textGlass', icon: Type },
        { id: 'safetyMode', icon: ShieldCheck },
        { id: 'glassControls', icon: SlidersHorizontal },
        { id: 'miroSnow', icon: Snowflake },
        { id: 'miroTranslation', icon: Languages },
        { id: 'miroColors', icon: Palette },
        { id: 'nebbiaGlass', icon: PenLine },
        { id: 'modPreview', icon: Images },
        { id: 'fiaEditor', icon: FilePenLine },
        { id: 'miro', icon: PenTool },
        { id: 'handwriting', icon: Feather },
        { id: 'snowRide', icon: CloudSnow },
        { id: 'localCovers', icon: Image },
        { id: 'remotePlayback', icon: Smartphone },
        { id: 'windowsMedia', icon: KeyboardMusic },
        { id: 'lyricFallback', icon: LifeBuoy },
        { id: 'localLibrary', icon: FolderCog },
        { id: 'tune', icon: Terminal },
        { id: 'bravaisHome', icon: PanelsLeftBottom },
        { id: 'miniMode', icon: PictureInPicture2 },
        { id: 'navigationZoom', icon: Scan },
        { id: 'glassPerformance', icon: Gauge },
        { id: 'sourceTrim', icon: PackageMinus },
        { id: 'wording', icon: Languages },
        { id: 'moreDetails', icon: Sparkles },
    ],
};
