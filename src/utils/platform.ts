// src/utils/platform.ts
// One place to answer "is this a Mac" and "is this Windows", so keyboard handling, the shortcut
// hints the user reads and the places that offer a setting for one system can never disagree about
// it. Detection is by user agent because the renderer runs both in a browser and in Electron, and
// `window.electron?.platform` only exists in the latter.
export const isMacPlatform = typeof navigator !== 'undefined'
    && navigator.userAgent.toLowerCase().includes('mac');

// Linux desktop, not Android. Android's user agent also contains "Linux" (e.g. "Linux; Android 14"),
// so a bare `includes('linux')` misreports phones and tablets as desktop Linux — which would hide
// the player-page native blur toggle there for a renderer problem it does not have.
export const isLinuxPlatform = typeof navigator !== 'undefined'
    && navigator.userAgent.toLowerCase().includes('linux')
    && !navigator.userAgent.toLowerCase().includes('android');

/**
 * Linux (every distribution) or Android. The desktop app reports its platform through
 * window.electron.platform; browsers and Android builds of the web renderer through the user
 * agent, where Android's UA also contains "Linux".
 */
export const isLinuxOrAndroidPlatform = (): boolean => {
    if (typeof window !== 'undefined' && window.electron?.platform) {
        return window.electron.platform === 'linux' || window.electron.platform === 'android';
    }
    if (typeof navigator === 'undefined') return false;
    const agent = navigator.userAgent.toLowerCase();
    return agent.includes('linux') || agent.includes('android');
};

/**
 * Whether this is Windows. Pausing for voice input is for the Windows desktop app only: the
 * settings window asks this before it offers the row, the settings search before it lists it, and
 * the command palette before it offers the command.
 */
export const runsOnWindows = (): boolean => (
    typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('win')
);

/** A keyboard or mouse event: both carry the modifier flags, so Ctrl/Cmd+click asks the same question. */
type ModifierEvent = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey'>;

/**
 * The modifier a shortcut declared as `ctrl` actually uses here: Cmd on macOS, Ctrl elsewhere.
 * Shortcuts are declared once with `ctrl` and translated at the point of use, rather than each
 * declaration carrying a per-platform variant.
 */
export const isPrimaryModifierPressed = (event: ModifierEvent): boolean => (
    isMacPlatform ? event.metaKey : event.ctrlKey
);

/** The modifier that must stay *up* for a primary-modifier shortcut to be unambiguous. */
export const isSecondaryModifierPressed = (event: ModifierEvent): boolean => (
    isMacPlatform ? event.ctrlKey : event.metaKey
);

/** Label for the primary modifier, for shortcut hints shown in the UI. */
export const PRIMARY_MODIFIER_LABEL = isMacPlatform ? 'Cmd' : 'Ctrl';


export const isWindowsPlatform = typeof navigator !== 'undefined'
    && navigator.userAgent.toLowerCase().includes('windows')

/**
 * 打包 / Dev 的 Electron 桌面端（Windows、macOS、Linux）。renderer 里只有桌面应用才有
 * `window.electron.platform`，用它而不是 UA 判断，浏览器里模拟设备时不会误判成 PC 应用。
 */
export const isDesktopApp = (): boolean => typeof window !== 'undefined'
    && ['win32', 'darwin', 'linux'].includes(window.electron?.platform ?? '');

/**
 * Whether this is an Apple device (macOS, iPhone, iPad, iPod). Detection is by user agent for the
 * same reason as the rest of this file: the renderer runs both in a browser and in Electron.
 */
export const isApplePlatform = typeof navigator !== 'undefined'
    && /mac|iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * Whether the renderer is Chromium-based (Electron, Chrome, Edge, Brave and the rest).
 *
 * The glass's edge distortion is `backdrop-filter: url(#svg-filter)` with an SVG displacement
 * map: Chromium draws it, WebKit does not — that is Safari on macOS and, on iOS, every browser
 * (they are all WebKit under the hood, whatever they call themselves). So the Apple platforms
 * are not a single answer: the desktop app and the Chromium browsers there can distort, Safari
 * and the iOS browsers cannot.
 */
export const isChromiumRenderer = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const agent = navigator.userAgent.toLowerCase();
    // Chrome on iOS (CriOS) and Firefox on iOS (FxiOS) are WebKit under the hood.
    if (agent.includes('crios') || agent.includes('fxios')) return false;
    return agent.includes('chrome') || agent.includes('chromium') || agent.includes('electron');
};
