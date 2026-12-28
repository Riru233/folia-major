import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import ConfirmDialog from "../../../shared/ConfirmDialog";
import {
  MOTION_SURFACE_IDS,
  useMotionSettingsStore,
  type MotionSurfaceId,
} from "../../../../stores/useMotionSettingsStore";
import { useDesktopSettingsStore } from "../../../../stores/useDesktopSettingsStore";
import { usePlayerChromeSettingsStore } from "../../../../stores/usePlayerChromeSettingsStore";
import { useThemeSettingsStore } from "../../../../stores/useThemeSettingsStore";
import { useVisualizerSettingsStore } from "../../../../stores/useVisualizerSettingsStore";
import { useLiquidGlassSettingsStore } from "../../../../stores/useLiquidGlassSettingsStore";
import {
  LIQUID_GLASS_LENGTH_BOUNDS,
  LIQUID_GLASS_PARAM_BOUNDS,
  LIQUID_GLASS_DISTORTION_SUPPORTED,
  LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE,
  type LiquidGlassLengthUnit,
  type LiquidGlassBorderStyle,
} from "../../../../shinoinject/liquidglass";
import {
  LIQUID_GLASS_PRESETS,
  type LiquidGlassPresetId,
} from "../../../../shinoinject/liquidGlassPresets";
import type { LyricAntialias } from "../../../../types";
import { VISUALIZER_FRAME_RATE_OPTIONS } from "../../../../utils/frameRateLimiter";
import { formatLyricRenderScale, LYRIC_RENDER_SCALES } from "../../../../utils/lyricRenderQuality";
import { LYRIC_ANTIALIAS_LABEL_KEYS } from "../../../visualizer/renderQuality/LyricRenderQualityRows";
import { NATIVE_BLUR_SUPPORTED } from '../../../../utils/nativeBlurSupport';
import { isGlowBlurQuantizeSupported } from '../../../../utils/glowBlurQuantize';
import {
  openPerfCheck } from '../../../perfCheck/openPerfCheck';
import { Button, Group,
  Link,
  Reveal,
  Row,
  Segmented,
  Select,
  Slider,
  Toggle,
  option,
  useSettingsKitTheme,
  type SettingsGroupDef,
  type SettingsOptionDef,
} from "../kit";
import { GlassPresetGrid } from "./pictures";
import { GpuPreferenceRow } from "./graphics/GpuPreferenceRow";
import { useSettingsPage } from "./settingsPageContext";
import {lyricRenderScaleChoices, lyricAntialiasChoices } from  "@/components/visualizer/renderQuality/LyricRenderQualityRows"
// src/components/modal/settings/pages/GraphicsPage.tsx
// The 动画与性能 page: what trades picture for smoothness or works around a renderer problem
// (static mode, the home background, native blur, the frame-rate cap, the lyric canvas resolution and
// anti-aliasing every canvas / WebGL lyric style follows by default, background throttling, the
// Linux glow fix, the Windows render GPU), and which parts of the interface play reduced motion.

/** Docs page behind the "Fix lyric animation freeze on Linux" switch. */
const CHROMIUM_FD_EXHAUSTION_DOCS_URL =
  "https://folia-site.cielaniska.top/guide/chromium-fd-exhaustion";

/** The rate the frame-rate cap starts at when it is switched on. */
const FRAME_RATE_WHEN_SWITCHED_ON = 120;

/** Native blur is not offered on Linux. */
const IS_LINUX =
  typeof navigator !== "undefined" &&
  navigator.userAgent.toLowerCase().includes("linux");

/** The render GPU choice only does something in the Windows desktop app (electron/gpuPreference.cjs). */
const IS_WINDOWS_DESKTOP =
  typeof window !== "undefined" && window.electron?.platform === "win32";

const PERFORMANCE: SettingsGroupDef = {
  id: "graphicsPerformance",
  titleKey: "options.labPerformanceSection",
};
const MOTION: SettingsGroupDef = {
  id: "graphicsMotion",
  titleKey: "options.reduceMotionSection",
};
const GLASS: SettingsGroupDef = {
  id: "liquidGlass",
  titleKey: "options.liquidGlassSection",
};

/** 扭曲与饱和度只在画得了位移图的渲染器上可调（Chromium 内核；Safari 与 iOS 上的浏览器除外）。 */
const GLASS_DISTORTION = LIQUID_GLASS_DISTORTION_SUPPORTED;

/** 渲染显卡选了「省电」GPU 时流体玻璃整体停用（见 liquidglass.ts），整组设置只读并说明原因。 */
const GLASS_GPU_BLOCKED = LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE;

const O = {
    perfCheck: option(PERFORMANCE, 'perfCheck', 'options.perfCheck', { electronOnly: true }),
  glassDisabled: option(GLASS, "liquidGlassDisabled", "options.liquidGlassDisabled"),
  glassBorderStyle: option(GLASS, "liquidGlassBorderStyle", "options.liquidGlassBorderStyle"),
  glassPreset: option(GLASS, "liquidGlassPreset", "options.liquidGlassPreset"),
  staticMode: option(
    PERFORMANCE,
    "enableStaticMode",
    "options.enableStaticMode",
  ),
  homeBackground: option(
    PERFORMANCE,
    "disableHomeDynamicBackground",
    "options.disableHomeDynamicBackground",
  ),
  nativeBlur: option(
    PERFORMANCE,
    "enablePlayerPageNativeBlur",
    "options.enablePlayerPageNativeBlur",
  ),
  frameRate: option(
    PERFORMANCE,
    "visualizerFrameRate",
    "options.visualizerFrameRate",
  ),
  frameRateValue: option(
    PERFORMANCE,
    "visualizerFrameRateValue",
    "options.visualizerFrameRateValue",
  ),
  // 全局挡位：canvas / WebGL 画的歌词样式默认跟随它，样式自己也能覆盖。
  lyricRenderScale: option(
    PERFORMANCE,
    "lyricRenderScale",
    "options.lyricRenderScale",
  ),
  lyricAntialias: option(
    PERFORMANCE,
    "lyricAntialias",
    "options.lyricAntialias",
  ),
  backgroundThrottling: option(
    PERFORMANCE,
    "backgroundThrottling",
    "options.backgroundThrottling",
    { electronOnly: true },
  ),
    glowFix: option(PERFORMANCE, 'glowBlurQuantize', 'options.glowBlurQuantize', {
        available: () => isGlowBlurQuantizeSupported(),
    }),
  gpuPreference: option(PERFORMANCE, "gpuPreference", "options.gpuPreference", {
    electronOnly: true,
    available: () => IS_WINDOWS_DESKTOP,
  }),
  followSystem: option(
    MOTION,
    "reduceMotionFollowSystem",
    "options.reduceMotionFollowSystem",
  ),
  glassStrength: option(
    GLASS,
    "liquidGlassStrength",
    "options.liquidGlassStrength",
    { available: () => GLASS_DISTORTION },
  ),
  glassBend: option(GLASS, "liquidGlassBend", "options.liquidGlassBend", {
    available: () => GLASS_DISTORTION,
  }),
  glassThickness: option(
    GLASS,
    "liquidGlassThickness",
    "options.liquidGlassThickness",
    { available: () => GLASS_DISTORTION },
  ),
  glassGamma: option(GLASS, "liquidGlassGamma", "options.liquidGlassGamma", {
    available: () => GLASS_DISTORTION,
  }),
  glassTextBendDivisor: option(GLASS, "liquidGlassTextBendDivisor", "options.liquidGlassTextBendDivisor", {
    available: () => GLASS_DISTORTION,
  }),
  glassPrecision: option(GLASS, "liquidGlassPrecision", "options.liquidGlassPrecision", {
    available: () => GLASS_DISTORTION,
  }),
  glassBlur: option(GLASS, "liquidGlassBlur", "options.liquidGlassBlur"),
  glassSat: option(GLASS, "liquidGlassSat", "options.liquidGlassSat", {
    available: () => GLASS_DISTORTION,
  }),
  glassBgOpacity: option(GLASS, "liquidGlassBgOpacity", "options.liquidGlassBgOpacity"),
  glassLight: option(GLASS, "liquidGlassLight", "options.liquidGlassLight"),
  glassJelly: option(GLASS, "liquidGlassJelly", "options.liquidGlassJelly"),
};

/** One row per part of the interface whose motion can be reduced, in the store's order. */
const SURFACE_ROWS: Record<
  MotionSurfaceId,
  { option: SettingsOptionDef; hintKey: string }
> = {
  lattice: {
    option: option(
      MOTION,
      "reduceMotionLattice",
      "options.reduceMotionLattice",
    ),
    hintKey: "options.reduceMotionLatticeDesc",
  },
  transitionOverlay: {
    option: option(
      MOTION,
      "reduceMotionTransitionOverlay",
      "options.reduceMotionTransitionOverlay",
    ),
    hintKey: "options.reduceMotionTransitionOverlayDesc",
  },
  collectionMorph: {
    option: option(
      MOTION,
      "reduceMotionCollectionMorph",
      "options.reduceMotionCollectionMorph",
    ),
    hintKey: "options.reduceMotionCollectionMorphDesc",
  },
  monetBackground: {
    option: option(
      MOTION,
      "reduceMotionMonetBackground",
      "options.reduceMotionMonetBackground",
    ),
    hintKey: "options.reduceMotionMonetBackgroundDesc",
  },
  uiMicroMotion: {
    option: option(
      MOTION,
      "reduceMotionUiMicroMotion",
      "options.reduceMotionUiMicroMotion",
    ),
    hintKey: "options.reduceMotionUiMicroMotionDesc",
  },
  settingsScroll: {
    option: option(
      MOTION,
      "reduceMotionSettingsScroll",
      "options.reduceMotionSettingsScroll",
    ),
    hintKey: "options.reduceMotionSettingsScrollDesc",
  },
};

export const OPTIONS: SettingsOptionDef[] = [
  ...Object.values(O).filter((row) => row !== O.nativeBlur || !IS_LINUX),
  ...MOTION_SURFACE_IDS.map((surface) => SURFACE_ROWS[surface].option),
];
const FRAME_RATE_CHOICES = VISUALIZER_FRAME_RATE_OPTIONS.map((rate) => ({
  value: String(rate),
  label: `${rate} FPS`,
}));

/** 预设名走 i18n（三份语言文件一起加），效果图占位见 GlassPresetPicture。 */
const PRESET_LABEL_KEY: Record<LiquidGlassPresetId, string> = {
  frosted: "options.liquidGlassPresetFrosted",
  clear: "options.liquidGlassPresetClear",
  hazy: "options.liquidGlassPresetHazy",
  eco: "options.liquidGlassPresetEco",
};

/** 边框材质的三种风格：win7 极细 outline、os26 无边框、os27 左右渐变外描边。 */
const BORDER_STYLE_VALUES: readonly LiquidGlassBorderStyle[] = ["win7", "os26", "os27"];
const BORDER_STYLE_LABEL_KEY: Record<LiquidGlassBorderStyle, string> = {
  win7: "options.liquidGlassBorderWin7",
  os26: "options.liquidGlassBorderOs26",
  os27: "options.liquidGlassBorderOs27",
};

const GraphicsPage: React.FC = () => {
    const { t } = useTranslation();
    const { isDaylight } = useSettingsKitTheme();
    const { isElectron } = useSettingsPage();
    const theme = useThemeSettingsStore(useShallow(state => ({
        staticMode: state.staticMode,
        homeBackgroundOff: state.disableHomeDynamicBackground,
        setStaticMode: state.handleToggleStaticMode,
        setHomeBackgroundOff: state.handleToggleDisableHomeDynamicBackground,
    })));
    const nativeBlur = usePlayerChromeSettingsStore(state => state.enablePlayerPageNativeBlur);
    const setNativeBlur = usePlayerChromeSettingsStore(state => state.handleTogglePlayerPageNativeBlur);
    const backgroundThrottling = useDesktopSettingsStore(state => state.backgroundThrottling);
    const setBackgroundThrottling = useDesktopSettingsStore(state => state.handleToggleBackgroundThrottling);
    const visualizer = useVisualizerSettingsStore(useShallow(state => ({
        frameRate: state.visualizerFrameRate,
        glowFix: state.glowBlurQuantize,
        setFrameRate: state.handleSetVisualizerFrameRate,
        setGlowFix: state.handleToggleGlowBlurQuantize,
        renderQuality: state.lyricRenderQuality,
        setRenderQuality: state.handleSetLyricRenderQuality,
    })));
    const motion = useMotionSettingsStore(useShallow(state => ({
        surfaces: state.reducedMotionSurfaces,
        followSystem: state.followSystemReducedMotion,
        systemPrefers: state.systemPrefersReducedMotion,
        setSurface: state.handleToggleReducedMotionSurface,
        setFollowSystem: state.handleToggleFollowSystemReducedMotion,
    })));
    const glass = useLiquidGlassSettingsStore(
        useShallow((state) => ({
            glassDisabled: state.glassDisabled,
            borderStyle: state.borderStyle,
            strength: state.strength,
            blur: state.blur,
            sat: state.sat,
            bend: state.bend,
            bendUnit: state.bendUnit,
            thickness: state.thickness,
            gamma: state.gamma,
            precision: state.precision,
            bgOpacity: state.bgOpacity,
            light: state.light,
            jelly: state.jelly,
            setStrength: state.handleSetLiquidGlassStrength,
            setGlassDisabled: state.handleSetGlassDisabled,
            setBorderStyle: state.handleSetLiquidGlassBorderStyle,
            setBlur: state.handleSetLiquidGlassBlur,
            setSat: state.handleSetLiquidGlassSat,
            setBend: state.handleSetLiquidGlassBend,
            setBendUnit: state.handleSetLiquidGlassBendUnit,
            setThickness: state.handleSetLiquidGlassThickness,
            setGamma: state.handleSetLiquidGlassGamma,
            textBendDivisor: state.textBendDivisor,
            setTextBendDivisor: state.handleSetLiquidGlassTextBendDivisor,
            setPrecision: state.handleSetLiquidGlassPrecision,
            setBgOpacity: state.handleSetLiquidGlassBgOpacity,
            setLight: state.handleSetLiquidGlassLight,
            setJelly: state.handleSetLiquidGlassJelly,
            setParams: state.handleSetLiquidGlassParams,
        })),
    );
    // 软禁用（节能 GPU / 安全模式 / 节能预设）：滤镜、光效、果冻一律不生效，只有颜色浓度可调。
    // 节能预设本身仍可选，否则用户没法从这个预设切回其它预设。
    const ecoActive = glass.strength === 0 && glass.blur === 0 && glass.bend === 0;
    const GLASS_PRESET_DISABLED = GLASS_GPU_BLOCKED || glass.glassDisabled;
    const GLASS_SOFT_DISABLED = GLASS_PRESET_DISABLED || ecoActive;
    // 折射面距离的两种单位：px 直接是像素，% 是元素短边的百分比（50% 即延伸到中心）。
    // 切换单位时保留同一个数字、按新单位重新钳制（100px ↔ 100%），不做尺寸换算 —— 各元素的尺寸
    // 不一样，换算出来的数字对另一个元素反而不准。
    const glassLengthUnits: ReadonlyArray<{ value: LiquidGlassLengthUnit; label: string }> = [
        { value: 'px', label: t('options.liquidGlassBendUnitPx') },
        { value: '%', label: t('options.liquidGlassBendUnitPercent') },
    ];
    const bendBounds = LIQUID_GLASS_LENGTH_BOUNDS[glass.bendUnit];
    // 预设：画不了位移图的平台不列出通透/朦胧流体；按当前值高亮（那边强度与弯曲距离被钉死，只按模糊匹配）。
    const presetOptions = LIQUID_GLASS_PRESETS.filter(
        (preset) => !preset.needsDistortion || GLASS_DISTORTION,
    ).map((preset) => ({
        value: preset.id as string,
        label: t(PRESET_LABEL_KEY[preset.id]),
    }));
    const activePreset =
        LIQUID_GLASS_PRESETS.find((preset) =>
            preset.needsDistortion && !GLASS_DISTORTION
                ? false
                : GLASS_DISTORTION
                  ? glass.strength === preset.strength &&
                    glass.blur === preset.blur &&
                    // 预设里的折射面距离都是像素值，用百分比时不算命中。
                    glass.bendUnit === 'px' &&
                    glass.bend === preset.bend &&
                    glass.thickness === preset.thickness
                  : glass.blur === preset.blur,
        )?.id ?? "";
    const applyPreset = (id: string) => {
        const preset = LIQUID_GLASS_PRESETS.find(
            (candidate) => candidate.id === id,
        );
        if (preset) {
            glass.setParams({
                strength: preset.strength,
                blur: preset.blur,
                bend: preset.bend,
                // 预设的折射面距离按像素定义，套用时把单位也切回 px，否则「10」会被当成 10%。
                bendUnit: 'px',
                thickness: preset.thickness,
            });
        }
    };
    // Native blur can drop frames on some GPUs, so switching it on asks first.
    const [nativeBlurAsking, setNativeBlurAsking] = useState(false);
    const frameRateLimited = visualizer.frameRate !== 'off';
    const glowFixSupported = isGlowBlurQuantizeSupported();

  return (
      <>
        <Group def={PERFORMANCE}>
                {isElectron && (
                    <Row option={O.perfCheck} hint={t('options.perfCheckDesc')}>
                        <Button onClick={() => openPerfCheck()}>{t('options.perfCheckRun')}</Button>
                    </Row>
                )}
                <Row option={O.staticMode} hint={t('options.enableStaticModeDesc')}>
                    <Toggle checked={theme.staticMode} onChange={theme.setStaticMode} />
                </Row>
                <Row option={O.homeBackground} hint={t('options.disableHomeDynamicBackgroundDesc')}>
                    <Toggle checked={theme.homeBackgroundOff} onChange={theme.setHomeBackgroundOff} />
                </Row>
                {!IS_LINUX && (
                    <Row
                        option={O.nativeBlur}
                        hint={t(NATIVE_BLUR_SUPPORTED ? 'options.enablePlayerPageNativeBlurHint' : 'options.enablePlayerPageNativeBlurUnsupported')}
                        note={t('options.enablePlayerPageNativeBlurDesc')}
                        disabled={!NATIVE_BLUR_SUPPORTED}
                    >
                        <Toggle checked={nativeBlur} disabled={!NATIVE_BLUR_SUPPORTED} onChange={enabled => (enabled ? setNativeBlurAsking(true) : setNativeBlur(false))} />
                    </Row>
                )}
                <Row option={O.frameRate} hint={t('options.visualizerFrameRateDesc')}>
                    <Toggle
                        checked={frameRateLimited}
                        onChange={enabled => visualizer.setFrameRate(enabled ? FRAME_RATE_WHEN_SWITCHED_ON : 'off')}
                    />
                </Row>
                <Reveal when={frameRateLimited}>
                    <Row sub option={O.frameRateValue}>
                        <Segmented
                            value={String(visualizer.frameRate)}
                            options={FRAME_RATE_CHOICES}
                            onChange={(value) => {
                                const rate = VISUALIZER_FRAME_RATE_OPTIONS.find(candidate => String(candidate) === value);
                                if (rate) visualizer.setFrameRate(rate);
                            }}
                        />
                    </Row>
                </Reveal>
                <Row option={O.lyricRenderScale} note={t('options.lyricRenderScaleDesc')}>
                    <Segmented
                        value={String(visualizer.renderQuality.scale)}
                        options={lyricRenderScaleChoices()}
                        onChange={(value) => {
                            const scale = LYRIC_RENDER_SCALES.find(candidate => String(candidate) === value);
                            if (scale) visualizer.setRenderQuality({ scale });
                        }}
                    />
                </Row>
                
                <Row option={O.lyricAntialias} note={t('options.lyricAntialiasDesc')}>
                    <Segmented<LyricAntialias>
                        value={visualizer.renderQuality.antialias}
                        options={lyricAntialiasChoices(t)}
                        onChange={antialias => visualizer.setRenderQuality({ antialias })}
                    />
                </Row>
                {isElectron && (
                    <Row option={O.backgroundThrottling} hint={t('options.backgroundThrottlingHint')} note={t('options.backgroundThrottlingDesc')}>
                        <Toggle checked={backgroundThrottling} onChange={setBackgroundThrottling} />
                    </Row>
                )}
                {glowFixSupported && (
                    <Row
                        option={O.glowFix}
                        hint={(
                            <>
                                {t('options.glowBlurQuantizeDesc')}{' '}
                                <Link href={CHROMIUM_FD_EXHAUSTION_DOCS_URL}>{t('options.glowBlurQuantizeDocs')}</Link>
                            </>
                        )}
                    >
                        <Toggle checked={visualizer.glowFix} onChange={visualizer.setGlowFix} />
                    </Row>
                )}
                {IS_WINDOWS_DESKTOP && <GpuPreferenceRow option={O.gpuPreference} />}
            </Group>

        <Group def={MOTION} foot={t("options.reduceMotionSectionDesc")}>
          <Row
            option={O.followSystem}
            hint={t("options.reduceMotionFollowSystemDesc")}
          >
            <Toggle
              checked={motion.followSystem}
              onChange={motion.setFollowSystem}
            />
          </Row>
          {/* While the system asks for reduced motion and is followed, every row below is reduced whatever its switch says. */}
          <Reveal when={motion.followSystem && motion.systemPrefers}>
            <Row sub notice={t("options.reduceMotionForcedNotice")} />
          </Reveal>
          {MOTION_SURFACE_IDS.map((surface) => (
            <Row
              key={surface}
              option={SURFACE_ROWS[surface].option}
              hint={t(SURFACE_ROWS[surface].hintKey)}
            >
              <Toggle
                checked={motion.surfaces[surface]}
                onChange={(enabled) => motion.setSurface(surface, enabled)}
              />
            </Row>
          ))}
        </Group>

        <Group def={GLASS} foot={t("options.liquidGlassSectionDesc")}>
          {GLASS_GPU_BLOCKED && (
            <Row sub notice={t("options.liquidGlassGpuBlockedNotice")} />
          )}
          <Row
            option={O.glassDisabled}
            hint={t("options.liquidGlassDisabledDesc")}
          >
            <Toggle checked={glass.glassDisabled} onChange={glass.setGlassDisabled} />
          </Row>
          <Row
            option={O.glassBorderStyle}
            hint={t("options.liquidGlassBorderStyleDesc")}
          >
            <Segmented<LiquidGlassBorderStyle>
              value={glass.borderStyle}
              options={BORDER_STYLE_VALUES.map(style => ({
                value: style,
                label: t(BORDER_STYLE_LABEL_KEY[style]),
              }))}
              onChange={glass.setBorderStyle}
            />
          </Row>
          <Row
            option={O.glassPreset}
            disabled={GLASS_PRESET_DISABLED}
            hint={t("options.liquidGlassPresetDesc")}
            below={
              <GlassPresetGrid
                value={activePreset}
                label={t("options.liquidGlassPreset")}
                options={presetOptions}
                onChange={applyPreset}
              />
            }
          />
          {GLASS_DISTORTION && (
            <Row
              option={O.glassStrength}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassStrengthDesc")}
            >
              <Slider
                value={glass.strength}
                min={LIQUID_GLASS_PARAM_BOUNDS.strength.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.strength.max}
                step={0.25}
                onChange={glass.setStrength}
                format={(value) => value.toFixed(2)}
              />
            </Row>
          )}
          {GLASS_DISTORTION && (
            <Row
              option={O.glassBend}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassBendDesc")}
            >
              <Segmented<LiquidGlassLengthUnit>
                value={glass.bendUnit}
                options={glassLengthUnits}
                onChange={glass.setBendUnit}
                disabled={GLASS_SOFT_DISABLED}
              />
              <Slider
                value={glass.bend}
                min={bendBounds.min}
                max={bendBounds.max}
                step={bendBounds.step}
                onChange={glass.setBend}
                format={(value) =>
                  glass.bendUnit === "%"
                    ? `${Math.round(value)}%`
                    : `${Math.round(value)}px`
                }
              />
            </Row>
          )}
          {GLASS_DISTORTION && (
            <Row
              option={O.glassThickness}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassThicknessDesc")}
            >
              <Slider
                value={glass.thickness}
                min={LIQUID_GLASS_PARAM_BOUNDS.thickness.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.thickness.max}
                step={0.5}
                onChange={glass.setThickness}
                format={(value) => `${value.toFixed(1)}×`}
              />
            </Row>
          )}
          {GLASS_DISTORTION && (
            <Row
              option={O.glassGamma}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassGammaDesc")}
            >
              <Slider
                value={glass.gamma}
                min={LIQUID_GLASS_PARAM_BOUNDS.gamma.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.gamma.max}
                step={0.1}
                onChange={glass.setGamma}
                format={(value) => value.toFixed(1)}
              />
            </Row>
          )}
          {GLASS_DISTORTION && (
            <Row
              option={O.glassTextBendDivisor}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassTextBendDivisorDesc")}
            >
              <Slider
                value={glass.textBendDivisor}
                min={LIQUID_GLASS_PARAM_BOUNDS.textBendDivisor.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.textBendDivisor.max}
                step={0.5}
                onChange={glass.setTextBendDivisor}
                format={(value) => `1/${value}`}
              />
            </Row>
          )}
          {GLASS_DISTORTION && (
            <Row
              option={O.glassPrecision}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassPrecisionDesc")}
            >
              <Slider
                value={glass.precision}
                min={LIQUID_GLASS_PARAM_BOUNDS.precision.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.precision.max}
                step={1}
                onChange={glass.setPrecision}
                format={(value) => `1/${5 - value}`}
              />
            </Row>
          )}
          <Row
            option={O.glassBlur}
            disabled={GLASS_SOFT_DISABLED}
            hint={t("options.liquidGlassBlurDesc")}
          >
            <Slider
              value={glass.blur}
              min={LIQUID_GLASS_PARAM_BOUNDS.blur.min}
              max={LIQUID_GLASS_PARAM_BOUNDS.blur.max}
              step={0.5}
              onChange={glass.setBlur}
              format={(value) => value.toFixed(1)}
            />
          </Row>
          {GLASS_DISTORTION && (
            <Row
              option={O.glassSat}
              disabled={GLASS_SOFT_DISABLED}
              hint={t("options.liquidGlassSatDesc")}
            >
              <Slider
                value={glass.sat}
                min={LIQUID_GLASS_PARAM_BOUNDS.sat.min}
                max={LIQUID_GLASS_PARAM_BOUNDS.sat.max}
                step={5}
                onChange={glass.setSat}
                format={(value) => `${Math.round(value)}%`}
              />
            </Row>
          )}
          {/* 软禁用（节能 / 安全模式）只留颜色浓度可调：滤镜、光效、果冻都关掉，但背景色仍生效。 */}
          <Row
            option={O.glassBgOpacity}
            hint={t("options.liquidGlassBgOpacityDesc")}
          >
            <Slider
              value={glass.bgOpacity}
              min={LIQUID_GLASS_PARAM_BOUNDS.bgOpacity.min}
              max={LIQUID_GLASS_PARAM_BOUNDS.bgOpacity.max}
              step={0.05}
              onChange={glass.setBgOpacity}
              format={(value) => `${Math.round(value * 100)}%`}
            />
          </Row>
          <Row
            option={O.glassLight}
            disabled={GLASS_SOFT_DISABLED}
            hint={t("options.liquidGlassLightDesc")}
          >
            <Toggle checked={glass.light} onChange={glass.setLight} />
          </Row>
          <Row
            option={O.glassJelly}
            disabled={GLASS_SOFT_DISABLED}
            hint={t("options.liquidGlassJellyDesc")}
          >
            <Toggle checked={glass.jelly} onChange={glass.setJelly} />
          </Row>
        </Group>

        <ConfirmDialog
          isOpen={nativeBlurAsking}
          isDaylight={isDaylight}
          title={t("options.nativeBlurConfirmTitle")}
          description={t("options.nativeBlurConfirmDesc")}
          confirmText={t("options.nativeBlurConfirmAction")}
          onConfirm={() => {
            setNativeBlur(true);
            setNativeBlurAsking(false);
          }}
          onClose={() => setNativeBlurAsking(false)}
        />
      </>
    );
};

export default GraphicsPage;
