import { Cable, Clapperboard, createLucideIcon, Database, FolderOpen, FlaskConical, Gauge, Keyboard, LayoutGrid, Link2, LucidePuzzle, Monitor, PictureInPicture2, PlayIcon, SlidersHorizontal, Sparkles, Terminal, TextAlignStart, type LucideIcon } from 'lucide-react';
import { SHINO_LAB_ONLINE_VIDEO_HIDDEN } from '@/shinoinject/lab/labVideoGate';
// src/components/modal/settings/navigation/settingsNavModel.ts
// Single source of truth for the settings categories: their order in the side list, their grouping,
// icons and names. A category is cut by what the listener is looking at or doing, so each page holds
// one subject; which page an option is on is settingsAnchorModel's and the page files' to say.

// 外观图标沿用 Contrast 的原图，但拆成两段分别给 fill：外圈只描边，内部半圆填白，明暗对比更明确。
const APPEARANCE_ICON: LucideIcon = createLucideIcon('contrast-half-filled', [
    ['circle', { cx: '12', cy: '12', r: '10', key: 'ring', fill: 'none' }],
    ['path', { d: 'M12 18a6 6 0 0 0 0-12v12z', key: 'half', fill: '#fff' }],
]);

// 播放器图标沿用 MonitorPlay 的原图，同样拆开填色：中间的播放三角填白，外框和底座只描边。
const PLAYER_ICON: LucideIcon = createLucideIcon('monitor-play-filled-triangle', [
    ['path', { d: 'M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z', key: 'triangle', fill: '#fff' }],
    ['path', { d: 'M12 17v4', key: 'stem', fill: 'none' }],
    ['path', { d: 'M8 21h8', key: 'base', fill: 'none' }],
    ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2', key: 'screen', fill: 'none' }],
]);

export type SettingsSectionId =
    | 'appearance'
    | 'player'
    | 'home'
    | 'graphics'
    | 'playback'
    | 'lyrics'
    | 'localLibrary'
    | 'sources'
    | 'general'
    | 'interaction'
    | 'integration'
    | 'ai'
    | 'storage'
    | 'desktop'
    | 'lab'
    | 'remote'
    | 'video'
    | 'mods'
    | 'developer';

export interface SettingsNavItem {
    id: SettingsSectionId;
    icon: LucideIcon;
    /** 侧栏里这一项的图标色：每类一个色相，图标和它下面那块淡色底都用它。 */
    color: string;
    /** 图标的填充色：默认 #0000（透明、只留描边），个别图标（如播放三角）需要实心时给一个。 */
    fill: string;
    label: string;
}

export interface SettingsNavGroup {
    id: string;
    label: string;
    items: SettingsNavItem[];
}

type Translate = (key: string) => string;

interface SectionSpec {
    id: SettingsSectionId;
    icon: LucideIcon;
    color: string;
    /** 图标的填充色：#0000 为只描边。 */
    fill: string;
    labelKey: string;
    /** Sections that only exist on the desktop build. */
    electronOnly?: boolean;
    /** 只在 Shino 实验室打开「在线视频」时才出现。 */
    onlineVideoOnly?: boolean;
    /**
     * 这一版先不露面：侧栏不显示、命令面板不进、上次停留的页面读到也回退到默认页。
     * 页面本身还注册着（[pages] 里那份不删），所以谁也进不来，但改回来只动这个标记。
     */
    hidden?: boolean;
}

interface GroupSpec {
    id: string;
    labelKey: string;
    sections: SectionSpec[];
}

export const SETTINGS_NAV_GROUP_SPECS: GroupSpec[] = [
    {
        id: 'interface',
        labelKey: 'options.settingsGroupInterface',
        sections: [
            { id: 'appearance', color: '#8b7cf6', icon: APPEARANCE_ICON, fill: '#0000', labelKey: 'options.settingsPageAppearance' },
            { id: 'player', color: '#e07a3f', icon: PLAYER_ICON, fill: '#0000', labelKey: 'options.settingsPagePlayer' },
            { id: 'home', color: '#3b9ae1', icon: LayoutGrid, fill: '#fff', labelKey: 'options.settingsPageHome' },
            { id: 'graphics', color: '#18a67c', icon: Gauge, fill: '#0000', labelKey: 'options.settingsPageGraphics' },
        ],
    },
    {
        id: 'music',
        labelKey: 'options.settingsGroupMusic',
        sections: [
            { id: 'playback', color: '#e2568f', icon: PlayIcon, fill: '#fff', labelKey: 'options.settingsPagePlayback' },
            { id: 'lyrics', color: '#9b5cf0', icon: TextAlignStart, fill: '#0000', labelKey: 'options.settingsPageLyrics' },
            { id: 'localLibrary', color: '#eeeeee',icon: FolderOpen, fill: '#3b9ae1', labelKey: 'options.settingsPageLocalLibrary' },
            // Folium 2.0 (plan §5.3): every online source's state. The states live in the desktop main process.
            { id: 'sources', color: '#d9663d', icon: Cable, fill: '#0000', labelKey: 'options.settingsPageSources', electronOnly: true },
        ],
    },
    {
        id: 'app',
        labelKey: 'options.settingsGroupApp',
        sections: [
            { id: 'general', color: '#6b7c93', icon: SlidersHorizontal, fill: '#0000', labelKey: 'options.settingsPageGeneral' },
            { id: 'interaction', color: '#c9932a', icon: Keyboard, fill: '#0000', labelKey: 'options.settingsPageInteraction' },
            { id: 'integration', color: '#2fa7a7', icon: Link2, fill: '#0000', labelKey: 'options.settingsPageIntegration' },
            // 所有 AI 功能共用的接口与密钥：主题生成以及之后用到 AI 的地方都读这一份。
            // 网页版没有用户侧的密钥（部署自己配），所以只在桌面端出现。
            { id: 'ai', color: '#a855f7', icon: Sparkles, fill: '#0000', labelKey: 'options.settingsPageAi', electronOnly: true },
            { id: 'storage', color: '#4f7df3', icon: Database, fill: '#0000', labelKey: 'options.settingsPageStorage' },
            { id: 'desktop', color: '#4e8fe6', icon: Monitor, fill: '#fff6', labelKey: 'options.settingsPageDesktop', electronOnly: true },
            // The Remote Control window is a desktop-app window; its settings key opens this page.
            { id: 'remote', color: '#e05353', icon: PictureInPicture2, fill: '#0000', labelKey: 'options.settingsPageRemote', electronOnly: true },
        ],
    },
    {
        id: 'advanced',
        labelKey: 'options.settingsGroupAdvanced',
        sections: [
            // 实验室：还带着「实验」标签的功能。视频播放与 bilibili 的视频背景都在这里，关掉开关
            // 它们带来的设置、背景类型和面板入口就一起消失。
            { id: 'lab', color: '#38a169', icon: FlaskConical, fill: '#0000', labelKey: 'options.settingsPageShinoLab' },
            // 视频分区跟着实验室里的「在线视频」开关走：关掉时连侧栏项一起消失。
            // 这一版在线视频整体不露面：直接标 hidden，改 labVideoGate 的开关即可恢复。
            { id: 'video', color: '#d98f3c', icon: Clapperboard, fill: '#0000', labelKey: 'options.settingsPageVideo', onlineVideoOnly: true, hidden: SHINO_LAB_ONLINE_VIDEO_HIDDEN },
            // The loader only exists in the desktop main process; on web there is nothing to switch on.
            { id: 'mods', color: '#a1743c', icon: LucidePuzzle, fill: '#fff', labelKey: 'options.settingsPageMods', electronOnly: true },
            { id: 'developer', color: '#5a6472', icon: Terminal, fill: '#0000', labelKey: 'options.settingsPageDeveloper' },
        ],
    },
];

/** Resolves the grouping into translated nav items, dropping desktop-only sections (and groups left empty) on web. */
export const buildSettingsNavGroups = (
    t: Translate,
    options: { isElectron: boolean; onlineVideoEnabled?: boolean },
): SettingsNavGroup[] => (
    SETTINGS_NAV_GROUP_SPECS
        .map(group => ({
            id: group.id,
            label: t(group.labelKey),
            items: group.sections
                .filter(section => !section.hidden
                    && (!section.electronOnly || options.isElectron)
                    && (!section.onlineVideoOnly || options.onlineVideoEnabled === true))
                .map(section => ({
                    id: section.id,
                    icon: section.icon,
                    color: section.color,
                    fill: section.fill,
                    label: t(section.labelKey),
                })),
        }))
        .filter(group => group.items.length > 0)
);

export const flattenSettingsNavItems = (groups: SettingsNavGroup[]): SettingsNavItem[] => (
    groups.flatMap(group => group.items)
);

export const findSettingsNavItem = (groups: SettingsNavGroup[], id: SettingsSectionId): SettingsNavItem | undefined => (
    flattenSettingsNavItems(groups).find(item => item.id === id)
);
