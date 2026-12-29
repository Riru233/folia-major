import { isApplePlatform, isChromiumRenderer, isWindowsPlatform } from "@/utils/platform";
import { useThemeSettingsStore } from "@/stores/useThemeSettingsStore";
import { applyLiquidGlassParams as applyTextGlassParams } from "./liquidglasstext";
import { resolveDefaultLiquidGlassPreset } from "./liquidGlassPresets";
/*
   流体玻璃
  */
let uid = 0;
const SVGNS = "http://www.w3.org/2000/svg";
// 夜间模式条件：由主题 store 判定，供玻璃逻辑读取当前是否浅色模式。
export const isDaylight = useThemeSettingsStore.getState().isDaylight;
// 玻璃背景色的 RGB 随日夜切换；useGlass 每次 commit 都会扫到 makeGlass，发现变了就重刷在场玻璃。
let appliedDaylight = isDaylight;
const glassBackgroundRgb = (daylight: boolean) => daylight ? "255,255,255" : "0,0,0";
// 背景色浓度：缺省采用全局背景，显式 false 才一个字都不写，保留元素自己的背景。
const applyGlassBackground = (el: HTMLElement) => {
  if (el.dataset.glassBgGlobal !== "false") {
    // 安全模式下不读颜色浓度，强制成固定不透明底色：浅色 210,210,210 / 深色 46,46,46。
    el.style.backgroundColor = LIQUID_GLASS_DISABLED
      ? (appliedDaylight ? "rgb(210, 210, 210)" : "rgb(46, 46, 46)")
      : `rgba(${glassBackgroundRgb(appliedDaylight)}, ${global.bgOpacity})`;
  }
};
// 长度参数的单位：px 就是元素里的像素，% 是「元素短边」的百分比（50% = 短边一半）。
// 用短边当基准，是因为折射带只在短边方向上有意义：像素值在宽元素上会显得很窄，
// 百分比则跟着元素一起缩放，同一套设置在大面板和小按钮上观感一致。
export type LiquidGlassLengthUnit = "px" | "%";
// 带单位的长度参数：值 + 单位（滑杆旁边的 px / % 切换）。
export type LiquidGlassLength = { value: number; unit: LiquidGlassLengthUnit };
// 边缘扭曲（位移滤镜）与饱和度需要 backdrop-filter 能引用 SVG 位移图：Chromium 内核画得了，
// WebKit（macOS 的 Safari、iOS 上的所有浏览器）画不了。Windows 一律按支持处理；
// Apple 设备放开到 Chromium 内核（macOS / iOS 上的桌面版与 Chrome、Edge、Brave），
// Safari 与 iOS 上的浏览器仍然不画。Linux 维持原样，不在这一轮放开。
export const LIQUID_GLASS_DISTORTION_SUPPORTED =
    isWindowsPlatform || (isApplePlatform && isChromiumRenderer());
// 默认参数：出厂值就是这里，设置面板（useLiquidGlassSettingsStore）的兜底也读它。
// 强度、模糊、折射面距离、厚度只按预设 id 取（LIQUID_GLASS_DEFAULT_PRESET_ID，见 liquidGlassPresets.ts）：
// 出厂观感要改就改那个 id 指向的预设数值，别在这里写一份具体参数。饱和度和衰减曲线预设不管，出厂仍是下面两个数。
// bend = 折射面距离：边缘往内这么宽的一条带是折射带，带内边界之外是平面（不受折射），
//        bend 越大平面越小。可用 px 或 %（元素短边的百分比）。
// thickness = 玻璃厚度：折射带里显示的不是边框附近那几像素，而是从折射面往里「bend × thickness」
//        这么远的一段内容压扁后的样子 —— 厚度是折射面距离的倍数，所以折射带变宽时取的深度跟着变，
//        观感上就是「同一块玻璃」而不是「玻璃变厚了但只取表面」。
//        取样距离还要被两个上限压住：半个短边（不越出元素）和 0.5×弧心距离
//        （圆的曲率半径就是压扁深度的物理上限，越过弧心取样会在顶点打卷）。
// 取样距离 = 边框处最远、到带内边界收回到 0，沿元素法线方向取（直边纯垂直、圆角顶点斜向），
// 单调往里收，不会翻转成镜像。
// 单元素也可以用 data-glass-bend="80" / data-glass-bend="12%"、data-glass-thickness="8" 覆盖。
// gamma = 衰减曲线指数：边缘系数 m 在折射带内随到边框的距离从 1 降到 0，
//         压扁的分布按 pow(m, gamma) 走，越小压得越均匀，越大越集中贴在边框。
// textBendDivisor = 文字折射面距离的分母：文字玻璃的折射面距离 = 字号 ÷ 它，
//         即「文字粗度（按字号 em 近似）的 1/N」。文字玻璃只认字号基准，不受上面的 bend / bendUnit 影响。
// ★ 配置位置①：出厂的折射面距离与玻璃厚度来自出厂预设，这里不再写具体数字。
const factoryPreset = resolveDefaultLiquidGlassPreset(LIQUID_GLASS_DISTORTION_SUPPORTED);
const global: LiquidGlassParams = {
  strength: factoryPreset.strength,
  blur: factoryPreset.blur,
  sat: 180,
  bend: factoryPreset.bend,
  bendUnit: "px",
  thickness: factoryPreset.thickness,
  gamma: 2,
  // 文字折射面距离默认 字号/12.5 ≈ 0.08em，与两处文字玻璃原来写死的 data-glass-bend 观感一致。
  textBendDivisor: 12.5,
  // 位移图精度：数值越大越精细（1/4 → 1/1），默认 1/1 与原来的观感一致。
  precision: 4,
  // 背景颜色浓度：浅色模式用白、深色模式用黑，这里只存浓度（0.2~0.8）。
  bgOpacity: 0.5,
};
/** 数值参数（滑杆直接调的那几个）；bend 的单位单独作为 bendUnit，见 LiquidGlassLengthUnit。 */
export type LiquidGlassNumberParams = {
  strength: number;
  blur: number;
  sat: number;
  /** 折射面距离：折射带从边框往内延伸多远（单位见 bendUnit）。 */
  bend: number;
  /** 玻璃厚度：取样深度 = 折射面距离 × 这个倍数（倍数，不带单位）。 */
  thickness: number;
  gamma: number;
  /** 文字折射面距离的分母：文字玻璃的折射面距离 = 字号 ÷ 它（文字粗度的 1/N）。 */
  textBendDivisor: number;
  /**
   * feImage 精度：数值越大渲染越好。精度 N 表示位移图长宽砍到原来的 1/(5−N)，
   * 圆角和折射几何按同一比例缩小；N=4 即 1/1（不砍），N=1 即 1/4。
   * 宽或高不足 100px 的元素不受影响。
   */
  precision: number;
  /** 玻璃背景色的浓度：RGB 由日夜模式决定（浅色 255,255,255 / 深色 0,0,0），这里只存透明度。 */
  bgOpacity: number;
};
export type LiquidGlassParams = LiquidGlassNumberParams & {
  bendUnit: LiquidGlassLengthUnit;
};
export const LIQUID_GLASS_DEFAULTS: LiquidGlassParams = { ...global };
// localStorage 键 gpu_preference（useDesktopSettingsStore 的 GPU_PREFERENCE_STORAGE_KEY）为 low-power
// 时流体玻璃整体停用：玻璃滤镜、光效、果冻都不挂。位移图逐像素成图加 backdrop-filter 在省电卡上撑不住。
// 显卡偏好本身启动时生效（改动等下次启动），这里同样只在启动时读一次，两边时机一致。
export const LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE =
    typeof window !== "undefined" && localStorage.getItem("gpu_preference") === "low-power";

// 节能 GPU 或安全模式下所有模糊/滤镜一律关掉，不限于 data-glass：Tailwind 的 backdrop-blur-*、
// CSS 里写死的 backdrop-filter / filter: blur()、发光遮罩等都在内。用一份全局 !important 样式
// 压过组件自己的类，组件不需要各自判断显卡偏好 / 安全模式。
const NO_FILTER_STYLE_ID = "folia-no-filter";
export const installNoFilterStyle = () => {
    if (typeof document === "undefined") return;
    const existing = document.getElementById(NO_FILTER_STYLE_ID);
    // 节能预设可以切回别的预设：软禁用解除时把样式摘掉，滤镜随之恢复。
    if (!isGlassSoftDisabled()) {
        existing?.remove();
        return;
    }
    if (existing) return;
    const style = document.createElement("style");
    style.id = NO_FILTER_STYLE_ID;
    style.textContent = `*, *::before, *::after { filter: none !important; -webkit-filter: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }`;
    (document.head ?? document.documentElement).appendChild(style);
};
// 完全关闭玻璃（排查性能问题用）：和 GPU 偏好一样只在启动时读一次。
// 关闭时 useGlass 不扫元素、不挂监听、返回 false，makeGlass 也直接返回 null。
// 运行期切换要拆掉已挂的滤镜和监听，排查时重启一次应用即可，不做热切换。
export const LIQUID_GLASS_DISABLED_KEY = "liquidglass_disabled";
export const readLiquidGlassDisabled = () =>
    typeof window !== "undefined" && localStorage.getItem(LIQUID_GLASS_DISABLED_KEY) === "1";
export const LIQUID_GLASS_DISABLED = readLiquidGlassDisabled();
// 节能预设（eco）：强度、模糊、折射面距离全为 0，和节能 GPU / 安全模式一样软禁用。
export const isEcoPresetActive = () => global.strength === 0 && global.blur === 0 && global.bend === 0;
// 软禁用：节能 GPU、安全模式、节能预设都不挂滤镜/光效，但仍保留由颜色浓度控制的背景色，
// 所以这几种状态下只有「颜色浓度」可调、可即时生效。
export const isGlassSoftDisabled = () =>
    LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE || LIQUID_GLASS_DISABLED || isEcoPresetActive();
// 折射相关参数任一为 0，位移图就是恒等变换：画面上只剩模糊 / 透明 / 饱和度，看不到折射。
// 此时整条折射链路关掉——不建 SVG 滤镜、不逐像素成图，只留那三种基础观感（省 GPU）。
// useGlass 把这个判断返回给调用方，摇杆按压缩放之类依附折射的效果也跟着一起收起。
export const isLiquidGlassEffective = () =>
    global.strength > 0 && global.bend > 0 && global.thickness > 0;
// localStorage 键：面板读写同一组键；本模块启动时自行读回，
// 保证设置面板还没被打开（store 尚未被 import）时玻璃也用的是用户调过的参数。
export const LIQUID_GLASS_STORAGE_KEYS = {
  strength: "liquidglass_strength",
  blur: "liquidglass_blur",
  sat: "liquidglass_sat",
  bend: "liquidglass_bend",
  bendUnit: "liquidglass_bend_unit",
  thickness: "liquidglass_thickness",
  gamma: "liquidglass_gamma",
  textBendDivisor: "liquidglass_text_bend_divisor",
  precision: "liquidglass_precision",
  bgOpacity: "liquidglass_bg_opacity",
} as const;
// 边框材质：win7 是整圈极细 outline，os26 完全无边框无伪元素，os27 是左右外描边 + 竖向渐变遮罩。
export type LiquidGlassBorderStyle = "win7" | "os26" | "os27";
export const LIQUID_GLASS_BORDER_STYLE_KEY = "liquidglass_border_style";
export const readLiquidGlassBorderStyle = (): LiquidGlassBorderStyle => {
  const raw = typeof window !== "undefined" ? localStorage.getItem(LIQUID_GLASS_BORDER_STYLE_KEY) : null;
  return raw === "win7" || raw === "os26" || raw === "os27" ? raw : "os27";
};
export const applyLiquidGlassBorderStyle = (style: LiquidGlassBorderStyle) => {
  if (typeof document !== "undefined") document.documentElement.dataset.glassBorder = style;
};
// 模块加载即落地：首帧之前根元素就带上了边框材质，不必等设置面板被打开。
applyLiquidGlassBorderStyle(readLiquidGlassBorderStyle());
// 每个参数的量程：设置面板的滑杆和钳制共用同一份，UI 不会调出存不下的值。
export const LIQUID_GLASS_PARAM_BOUNDS: Record<keyof LiquidGlassNumberParams, { min: number; max: number }> = {
  strength: { min: 0, max: 6 },
  blur: { min: 0, max: 40 },
  sat: { min: 100, max: 300 },
  // ★ 配置位置③：设置面板滑杆量程（像素值最终还会被容器半个短边封顶，见 rebuild）。
  bend: { min: 0, max: 300 },
  // 玻璃厚度的量程（折射面距离的倍数）：1 以下比折射带还浅，20 已经厚到取样点必然被两个上限压住。
  thickness: { min: 0, max: 20 },
  // 设置面板滑杆量程；小于 1 让折射带更宽，大于 1 更集中在边缘。
  // 只限制设置面板（以及全局值），data-glass-gamma 单元素覆盖不受上限约束，可传更大的值。
  gamma: { min: 1, max: 3 },
  // 文字折射面距离分母：字号 ÷ 它。4 → 0.25em（粗笔画也吃满），40 → 0.025em（只剩一圈细边）。
  textBendDivisor: { min: 4, max: 40 },
  // feImage 精度档位：1 = 1/4，4 = 1/1（最清晰），越大渲染开销越高。
  precision: { min: 1, max: 4 },
  // 背景颜色浓度：再淡也要看得见玻璃，再浓也要透得出背后内容。
  bgOpacity: { min: 0.2, max: 0.8 },
};
// 折射面距离按单位给的量程与步长：px 直接是像素，% 是元素短边的百分比（50% = 延伸到中心）。
export const LIQUID_GLASS_LENGTH_BOUNDS: Record<LiquidGlassLengthUnit, { min: number; max: number; step: number }> = {
  px: { min: 0, max: 300, step: 2 },
  "%": { min: 0, max: 100, step: 1 },
};
// 预设表与出厂预设都在 liquidGlassPresets.ts（数值只有那一份，设置面板按 id 匹配当前值高亮）。
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
// 带单位的折射面距离 → 像素：% 以元素短边为基准（50% = 短边一半 = 延伸到中心）。
const lengthToPx = (length: LiquidGlassLength, shortSide: number) =>
  length.unit === "%" ? (length.value / 100) * shortSide : length.value;
// 单位只认 px / %，别的值（旧配置、手改过的 localStorage）回落默认单位。
export const clampLiquidGlassUnit = (value: unknown, fallback: LiquidGlassLengthUnit): LiquidGlassLengthUnit =>
  value === "px" || value === "%" ? value : fallback;
// 每个参数各自钳到自己的量程；非有限值（含缺失键）回落到默认值。
// 画不了位移图的平台（Safari、iOS 上的浏览器）边缘扭曲与饱和度不存在可调空间：读回、设置面板、
// 外观导入三条路径都走这里，统一钉回固定值，state / localStorage / 实际渲染不会各说各话。
// bend 的像素量程跟单位走（见 LIQUID_GLASS_LENGTH_BOUNDS），所以要多收一个 unit。
export const clampLiquidGlassParam = <K extends keyof LiquidGlassNumberParams>(
  key: K,
  value: number,
  unit: LiquidGlassLengthUnit = "px",
) => {
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "strength") return LIQUID_GLASS_DEFAULTS.strength;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "sat") return 1;
  // bend / thickness / gamma 只作用于位移图，画不了位移图的平台上钉回默认值，state / localStorage 保持一致。
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "bend") return LIQUID_GLASS_DEFAULTS.bend;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "thickness") return LIQUID_GLASS_DEFAULTS.thickness;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "gamma") return LIQUID_GLASS_DEFAULTS.gamma;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "textBendDivisor") return LIQUID_GLASS_DEFAULTS.textBendDivisor;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "precision") return LIQUID_GLASS_DEFAULTS.precision;
  if (key === "bend") {
    const { min, max } = LIQUID_GLASS_LENGTH_BOUNDS[unit];
    return Number.isFinite(value) ? clamp(value, min, max) : LIQUID_GLASS_DEFAULTS[key];
  }
  const { min, max } = LIQUID_GLASS_PARAM_BOUNDS[key];
  return Number.isFinite(value) ? clamp(value, min, max) : LIQUID_GLASS_DEFAULTS[key];
};
const readStoredParam = (key: keyof LiquidGlassNumberParams, unit?: LiquidGlassLengthUnit) => {
  if (typeof window === "undefined") return LIQUID_GLASS_DEFAULTS[key];
  const saved = localStorage.getItem(LIQUID_GLASS_STORAGE_KEYS[key]);
  return saved === null ? LIQUID_GLASS_DEFAULTS[key] : clampLiquidGlassParam(key, parseFloat(saved), unit);
};
const readStoredUnit = (key: "bendUnit") => {
  if (typeof window === "undefined") return LIQUID_GLASS_DEFAULTS[key];
  const saved = localStorage.getItem(LIQUID_GLASS_STORAGE_KEYS[key]);
  return saved === null ? LIQUID_GLASS_DEFAULTS[key] : clampLiquidGlassUnit(saved, LIQUID_GLASS_DEFAULTS[key]);
};
// 读回持久化值；store 的初始状态也走这里，两边永远一致。
export const readStoredLiquidGlassParams = (): LiquidGlassParams => {
  // 单位先读：bend 的量程跟单位走，读值时要先知道自己按哪个单位存下的。
  const bendUnit = readStoredUnit("bendUnit");
  return {
    strength: readStoredParam("strength"),
    blur: readStoredParam("blur"),
    sat: readStoredParam("sat"),
    bend: readStoredParam("bend", bendUnit),
    bendUnit,
    thickness: readStoredParam("thickness"),
    gamma: readStoredParam("gamma"),
    textBendDivisor: readStoredParam("textBendDivisor"),
    precision: readStoredParam("precision"),
    bgOpacity: readStoredParam("bgOpacity"),
  };
};
// 光效（data-glass-light）与果冻效果（data-glass-jelly）是两个开关（不是数值参数），单独一组键。
// 默认都开；本模块启动时读回，store 的初始状态也走这里，两边永远一致。
export const LIQUID_GLASS_EFFECT_KEYS = {
  light: "liquidglass_light",
  jelly: "liquidglass_jelly",
} as const;
export type LiquidGlassEffects = { light: boolean; jelly: boolean };
const readStoredFlag = (key: string) => {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(key) !== "0";
};
export const readStoredLiquidGlassEffects = (): LiquidGlassEffects => ({
  light: readStoredFlag(LIQUID_GLASS_EFFECT_KEYS.light),
  jelly: readStoredFlag(LIQUID_GLASS_EFFECT_KEYS.jelly),
});
Object.assign(global, readStoredLiquidGlassParams());
/** 四个角的圆角半径（px），顺序与 CSS border-radius 一致：左上、右上、右下、左下。 */
type CornerRadii = readonly [number, number, number, number];
const cornerRadiusAt = (radii: CornerRadii, x: number, y: number) => {
  if (y < 0) return x < 0 ? radii[0] : radii[1];
  return x < 0 ? radii[3] : radii[2];
};
// 每个角单独读 computed style：border-radius 的简写可能只给一个值，也可能四角不同。
// 这里只取水平半径（第一个数），与旧实现一样不处理椭圆圆角。
const cornerRadiiFromStyle = (cs: CSSStyleDeclaration, w: number, h: number): CornerRadii => {
  const parseRadius = (value: string) => {
    const radius = parseFloat(value);
    return Number.isFinite(radius) ? Math.max(0, radius) : 0;
  };
  let radii: CornerRadii = [
    parseRadius(cs.borderTopLeftRadius),
    parseRadius(cs.borderTopRightRadius),
    parseRadius(cs.borderBottomRightRadius),
    parseRadius(cs.borderBottomLeftRadius),
  ];
  // CSS 规定相邻两角的半径之和超过边长时，四个角按同一比例缩小。
  // 四角不同时不能各自按 w/2 / h/2 硬截：例如宽 100 的 60px 40px 0 0 是合法的。
  const top = radii[0] + radii[1];
  const right = radii[1] + radii[2];
  const bottom = radii[2] + radii[3];
  const left = radii[3] + radii[0];
  const scale = Math.min(
    1,
    top > 0 ? w / top : 1,
    right > 0 ? h / right : 1,
    bottom > 0 ? w / bottom : 1,
    left > 0 ? h / left : 1,
  );
  if (scale < 1) radii = radii.map(radius => radius * scale) as unknown as CornerRadii;
  return radii;
};
const roundedRectSDF = (
  x: number,
  y: number,
  hw: number,
  hh: number,
  radii: CornerRadii,
) => {
  const r = cornerRadiusAt(radii, x, y);
  const qx = Math.abs(x) - hw + r,
    qy = Math.abs(y) - hh + r;
  return (
    Math.min(Math.max(qx, qy), 0) +
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) -
    r
  );
};
// 折射方向的过渡宽度（px）：圆角弧区与直边区、以及弧内侧两条等距边的 45° 线上，
// 用 sigmoid 权重把两个方向的法线调和开，避免方向硬切换在元素上留下一条明显的缝。
const EDGE_NORMAL_SOFT = 1.5;
// 取样距离相对「到最近弧心的距离」的封顶比例：取样越过弧心会翻到另一侧、两侧取样线对折，
// 顶点上出现一圈打卷的「眼睛」。0.9 仍留折线（实测相邻像素取样点跳变），0.5 全程连续。
const REFRACT_FOCUS_RATIO = 0.5;
// 圆角矩形的外向单位法线（屏幕坐标，y 向下）：折射沿它的反方向往元素内部取内容。
// 直边区（含弧内侧远离圆角处）只沿最近的那条边 → 位移是纯水平 / 纯垂直的垂直折射；
// 圆角弧区沿「点到弧心」的方向 → 顶点上是斜向折射（45° 附近正好是 45° 斜向）。
// 不用「指向元素中心」的向量：那个向量在直边靠近顶点时会带上切向分量，把直边也扭成斜的。
// 取样深度的上限另有算（要「到弧心的距离」，不是这里的 h），见 buildDisplacementMap。
const roundedRectNormal = (x: number, y: number, hw: number, hh: number, radii: CornerRadii) => {
  const r = cornerRadiusAt(radii, x, y);
  const qx = Math.abs(x) - hw + r,
    qy = Math.abs(y) - hh + r;
  const sx = x < 0 ? -1 : 1,
    sy = y < 0 ? -1 : 1;
  const ax = Math.max(qx, 0),
    ay = Math.max(qy, 0);
  const h = Math.hypot(ax, ay);
  // 弧内侧（ax = ay = 0）才取「最近的那条边」；到了弧区 ax / ay 有值，它自身就是斜向法线。
  const innerW = 1 / (1 + Math.exp(Math.max(qx, qy) / EDGE_NORMAL_SOFT));
  // 弧内侧两条边等距的 45° 线上，两轴权重各一半，方向随位置平滑转过 90°。
  const edgeW = 1 / (1 + Math.exp(-(qx - qy) / EDGE_NORMAL_SOFT));
  const gx = sx * (edgeW * innerW + (h > 0 ? ax / h : 0));
  const gy = sy * ((1 - edgeW) * innerW + (h > 0 ? ay / h : 0));
  const g = Math.hypot(gx, gy) || 1;
  return [gx / g, gy / g] as const;
};
// 玻璃滤镜统一挂在一个 <defs> 里。优先用 useGlass.tsx 渲染的 <defs id="filter-defs">（App 根常驻、
// 全应用一份，别的代码也往这一处注入）；它不在时回落到本模块自持的 <defs>，自持的只建一次且始终在文档内。
// 两者都靠 url(#lg-N) 按 id 解析，滤镜只要没被摘掉就能解析，所以回落不影响已有玻璃。
let ownDefs: SVGDefsElement | null = null;
const getDefs = () => {
  const shared = document.querySelector<SVGDefsElement>("#filter-defs");
  if (shared) return shared;
  if (ownDefs && ownDefs.isConnected) return ownDefs;
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  const defs = document.createElementNS(SVGNS, "defs");
  svg.append(defs);
  document.documentElement.append(svg);
  ownDefs = defs;
  return defs;
};

// 位移图分辨率长边封顶（px）：modal 等大元素逐像素重建是 O(w·h)，按原尺寸成图会掉帧。
// 边缘折射场是低频的，降采样后由 feImage（preserveAspectRatio=none）拉伸回元素尺寸，视觉无感；
// 几何与位移仍在元素 px 坐标系计算（feDisplacementMap 的 scale 单位是元素 px，不随降采样变化）。
const MAX_DISPLACE_DIM = 512;
// 长宽连续变化（modal 拖角/动画 resize）的重建节流窗口（ms）：窗口内多次触发合并成一次，
// 窗口末尾尾补一次保证最终尺寸正确；同尺寸的参数变更（设置滑杆）不走这道门，仍然即时重建。
const REBUILD_GAP = 64;
// 放大镜（data-glass-len）的量程：1 = 不变，>1 放大，0<len<1 缩小。
// 上限别再往上抬：位移图是 8 位 PNG，len 越极端边缘折射那点位移就占越少的量化台阶，边框会先发木、再出条带。
const GLASS_LEN_MIN = 0.2;
const GLASS_LEN_MAX = 4;

type Glass = {
  el: HTMLElement;
  observer: ResizeObserver;
  // 画不了位移图的平台不建扭曲滤镜，这三个为空；update 据此跳过位移图并写纯 blur 的 backdrop。
  filter: SVGFilterElement | null;
  feImage: SVGFEImageElement | null;
  feDisp: SVGFEDisplacementMapElement | null;
  id: string;
  strength: number;
  zoom: number;
  // 每元素覆盖：带 data-glass-blur / data-glass-strength / data-glass-sat / data-glass-bend / data-glass-gamma
  // / data-glass-len（值是数字）的玻璃固定用自身值，未设置（null）时回落到全局 global 参数。仅在元素同时带
  // data-glass 时存在（只有 [data-glass] 会走 makeGlass），所以这些属性离开 data-glass 不生效。
  // 都是在 makeGlass 那次读进来的：要改就重挂（换 key / 先摘 data-glass 再挂回来），改属性本身不会重读。
  blurOverride: number | null;
  strengthOverride: number | null;
  satOverride: number | null;
  // 折射面距离（data-glass-bend，可带 %）：值和单位一起覆盖。
  bendOverride: LiquidGlassLength | null;
  gammaOverride: number | null;
  // 玻璃厚度（data-glass-thickness / 旧名 data-glass-depth，倍数）：取样深度 = 折射面距离 × 它。
  thicknessOverride: number | null;
  // 放大镜（data-glass-len）：透镜缩放系数，1 或未设置为不变，>1 放大、0<len<1 缩小。
  lenOverride: number | null;
  builtW: number; // 上次成图时的元素尺寸（尺寸变化节流的比对基准）
  builtH: number;
  builtKey: string; // 上次成图的指纹（尺寸 + 影响位移图的参数），相同则跳过重建
  builtAt: number; // 上次成图时刻（performance.now，节流窗口基准）
  rebuildTimer: number; // 尺寸变化节流的尾补定时器 id
  rebuild(): void;
  scheduleRebuild(): void;
  update(): void;
  dispose(): void;
};
// 同一元素只允许建一次玻璃：调用点写在组件渲染体里，每次渲染都会再跑一遍，
// 不去重就会反复换 backdrop-filter 的 id（旧 id 悬空 → 玻璃消失 → 频闪）并泄漏 observer。
const glasses = new WeakMap<HTMLElement, Glass>();
const buildDisplacementMap = (
  w: number, // 元素尺寸：几何与位移都用这个坐标系（feDisp 的 scale 单位 = 元素 px）
  h: number,
  bw: number, // 位移图实际分辨率（长边封顶，≤ 元素尺寸）
  bh: number,
  radii: CornerRadii,
  bezel: number, // 折射面距离（px）：边框往内这么宽是折射带，带内边界之外是平面
  depth: number, // 取样深度（px）= 折射面距离 × 玻璃厚度：边框处取到这么深的内部内容，到带内边界回到 bezel
  gamma: number,
  intensity: number, // 折射强度 0~1：1 = 边框处正好取到 depth，越小取越浅
  zoom: number,
  lens: number, // 放大镜系数：1 = 不放大也不缩小（循环里另有一个 len 表示半径，这里不能重名）
) => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  // 位移图必须有 2d context 才画得出来，拿不到就直接失败，别静默产出空滤镜。
  if (!ctx) throw new Error("[liquidglass] 2d canvas context unavailable");
  const img = ctx.createImageData(bw, bh);
  const raw = new Float32Array(bw * bh * 2);
  let maxD = 0.0001;
  const hw = w / 2,
    hh = h / 2;
  const amp = clamp(intensity, 0, 1); // 折射强度钳到 0~1：取样点始终落在元素内
  // 放大镜：位移图存的是「取样点相对自身的偏移」，要放大 k 倍就得往中心方向取样，
  // 取样点 = 中心 + (1/len)·到中心的距离，于是偏移 = 到中心的距离 × (1/len − 1)。
  // len > 1 时这个量为负（往中心取 → 放大），len < 1 时为正（往外取 → 缩小），len = 1 时恒为 0。
  const lensK = lens === 1 ? 0 : 1 / lens - 1;
  const stepX = w / bw, // 位移图像素 → 元素像素
    stepY = h / bh;

  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const cx = (x + 0.5) * stepX - hw,
        cy = (y + 0.5) * stepY - hh;
      const r = cornerRadiusAt(radii, cx, cy);
      const d = roundedRectSDF(cx, cy, hw, hh, radii);
      // t = 到边框的距离（px），m：边框处 1、折射带内边界处 0，gamma 越大压扁越集中在边框。
      const t = clamp(-d, 0, bezel);
      const m = Math.pow(1 - t / bezel, gamma);
      // 取样点距离 = bezel + (s0 − bezel)·m：边框处取到 s0（更深的内容），到带内边界平滑回到 bezel 本身
      // —— 折射带里显示的就是 [bezel, s0] 这段内容压扁后的样子。
      // 方向取圆角矩形法线的反面：直边纯垂直、顶点斜向；放大镜与 data-zoom 仍是整体的径向位移。
      const [nx, ny] = roundedRectNormal(cx, cy, hw, hh, radii);
      // 取样深度的上限：取样线在圆角处收敛到弧心，越过它就翻到另一侧、两侧取样线对折，
      // 顶点上会出现一圈打卷的「眼睛」。所以按「到最近弧心的距离」的一半封顶 —— 直边上离弧心远
      // （cap 很大，厚度说了算），进圆角后 cap 迅速收到 0.5×圆角半径，正好是圆的曲率半径给出的
      // 物理上限。这个量处处连续，所以 cap 不会在弧区边界上突然断层。
      // 之前用的是「到内缩矩形的距离」（h）：它在直边靠近边框处恒等于圆角半径，cap 只有 0.5×半径，
      // 于是小元素上取样深度永远被压回带内边界本身，玻璃厚度整条滑杆都没有反应。
      // 封的是「取样距离」而不是「位移」：位移封顶后 s = t + disp 会先增后减，反而折出一道弧。
      // 下限压在 bezel：圆角比折射带还小时（小圆角），取样点不会跑到边框外面去。
      const centerX = (cx < 0 ? -1 : 1) * (hw - r),
        centerY = (cy < 0 ? -1 : 1) * (hh - r);
      const toCenter = Math.hypot(cx - centerX, cy - centerY);
      const cap = Math.min(Math.min(w, h) / 2, REFRACT_FOCUS_RATIO * Math.max(toCenter, bezel));
      const s0 = Math.max(bezel, Math.min(depth, cap));
      // s0 与 m 都随 t 单调变小，所以 s 也单调变小 —— 带内是纯压扁，不会翻转。
      const s = bezel + (s0 - bezel) * m;
      const disp = (s - t) * amp;
      const dx = -nx * disp - cx * zoom + cx * lensK;
      const dy = -ny * disp - cy * zoom + cy * lensK;
      const i = (y * bw + x) * 2;
      raw[i] = dx;
      raw[i + 1] = dy;
      maxD = Math.max(maxD, Math.abs(dx), Math.abs(dy));
    }
  }
  const scale = maxD * 2;
  const data = img.data;
  for (let i = 0, p = 0; i < raw.length; i += 2, p += 4) {
    data[p] = clamp(raw[i] / scale + 0.5, 0, 1) * 255; // R → X
    data[p + 1] = clamp(raw[i + 1] / scale + 0.5, 0, 1) * 255; // G → Y
    data[p + 2] = 128;
    data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { url: canvas.toDataURL(), scale };
};

// 白色渐变边框：画成元素内的最顶层叠层，不占元素自己的 border，也不再被元素背景和内容盖住。
// 横向渐变 —— 左 / 右边是 #fff6，顶部和底部的中间是 #fff；圆角跟着元素走，
// 描边往里缩半像素，免得外半圈被滤镜区域（元素矩形）裁掉。
const buildGlassEdgeUrl = (w: number, h: number, radii: CornerRadii) => {
  const inset = 0.5;
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const clampCorner = (radius: number) => Math.max(0, radius - inset);
  const [tl, tr, br, bl] = radii.map(clampCorner) as unknown as CornerRadii;
  const arc = (radius: number, x: number, y: number) => (
    radius > 0 ? `A ${radius} ${radius} 0 0 1 ${x} ${y}` : `L ${x} ${y}`
  );
  const d = [
    `M ${x0 + tl} ${y0}`,
    `L ${x1 - tr} ${y0}`,
    arc(tr, x1, y0 + tr),
    `L ${x1} ${y1 - br}`,
    arc(br, x1 - br, y1),
    `L ${x0 + bl} ${y1}`,
    arc(bl, x0, y1 - bl),
    `L ${x0} ${y0 + tl}`,
    arc(tl, x0 + tl, y0),
    'Z',
  ].join(' ');
  const svg =
    `<svg xmlns="${SVGNS}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    '<defs><linearGradient id="e" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#fff2"/>' +
    '<stop offset="0.1" stop-color="#fffa"/>' +
    '<stop offset="0.9" stop-color="#fffa"/>' +
    '<stop offset="1" stop-color="#fff2"/>' +
    '</linearGradient></defs>' +
    `<path d="${d}" fill="none" stroke="url(#e)" stroke-width="1"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

// 白色渐变边框挂在元素最顶层（z-index 顶到内容、光晕和 ::after 之上），只随尺寸 / 圆角重建。
// 尺寸取 padding box（clientWidth/clientHeight）：绝对定位子层 inset:0 铺的就是 padding box，
// 带 border 或 overflow:hidden 的容器用 offsetWidth 会把边框缩进去一圈，撑不满容器。
const edgeLayerUrls = new WeakMap<HTMLElement, string>();
const syncGlassEdgeLayer = (el: HTMLElement) => {
  let layer = el.querySelector<HTMLElement>(':scope > [data-glass-edge]');
  if (!layer) {
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    layer = document.createElement("span");
    layer.setAttribute("data-glass-edge", "");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;pointer-events:none;border-radius:inherit;background-repeat:no-repeat;background-size:100% 100%;z-index:2147483647;";
    el.appendChild(layer);
  }
  const cs = getComputedStyle(el);
  const border = Math.max(
    parseFloat(cs.borderTopWidth) || 0,
    parseFloat(cs.borderRightWidth) || 0,
    parseFloat(cs.borderBottomWidth) || 0,
    parseFloat(cs.borderLeftWidth) || 0,
  );
  const w = el.clientWidth || Math.round(el.offsetWidth);
  const h = el.clientHeight || Math.round(el.offsetHeight);
  const radii = cornerRadiiFromStyle(cs, w, h).map(radius => Math.max(0, radius - border)) as unknown as CornerRadii;
  const url = buildGlassEdgeUrl(w, h, radii);
  if (edgeLayerUrls.get(el) === url) return;
  edgeLayerUrls.set(el, url);
  layer.style.backgroundImage = `url("${url}")`;
};

// 解析每元素参数覆盖：属性缺失或非有限数时返回 null（回落全局），否则钳到该参数量程。
// 画不了位移图的平台上 strength / sat / bend / thickness / gamma 本就不可调，clampLiquidGlassParam 会把它钉回固定值，覆盖随之失效。
// gamma 例外：设置面板只到 3，但 data-glass-gamma 用于单元素微调，不设上限（仅要求为正数），
// 这样 10、80 这类值能真正产生区别。
const parseGlassOverride = (raw: string | undefined, key: keyof LiquidGlassNumberParams) => {
  if (raw === undefined) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return null;
  if (key === "gamma") {
    if (!LIQUID_GLASS_DISTORTION_SUPPORTED) return LIQUID_GLASS_DEFAULTS.gamma;
    return parsed > 0 ? parsed : null;
  }
  return clampLiquidGlassParam(key, parsed);
};

// data-glass-bend：折射面距离。px 是默认单位，带 % 后缀按元素短边的百分比算（data-glass-bend="12%"）。
// 缺省 / 非法 → null（回落全局）；量程按单位取，和设置面板同一份。
const parseGlassBend = (raw: string | undefined): LiquidGlassLength | null => {
  if (raw === undefined) return null;
  const text = raw.trim();
  const unit: LiquidGlassLengthUnit = text.endsWith("%") ? "%" : "px";
  const parsed = parseFloat(text);
  if (!Number.isFinite(parsed)) return null;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED) return null;
  const { min, max } = LIQUID_GLASS_LENGTH_BOUNDS[unit];
  return { value: clamp(parsed, min, max), unit };
};

// data-glass-len：放大镜系数。缺省 / 非法 / ≤0 一律当 1（不变），其余钳进量程。
// 它跟 data-zoom 的区别只在语义：zoom 是「位移量」，len 是「看到多大」——len 是 2 就正好放大一倍，
// 0.5 就正好缩到一半，不用自己换算。
const parseGlassLen = (raw: string | undefined) => {
  if (raw === undefined) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return clamp(parsed, GLASS_LEN_MIN, GLASS_LEN_MAX);
};

// data-glass-thickness（旧名 data-glass-depth 仍然认）：玻璃厚度，即取样深度相对折射面距离的倍数。
// 缺省 / 非法 → null（回落全局）；倍数不能为负，上限跟设置面板同一份。
const parseGlassThickness = (raw: string | undefined) => {
  if (raw === undefined) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return null;
  return clampLiquidGlassParam("thickness", parsed);
};

// 给元素挂流体玻璃滤镜（幂等）：同一元素只建一次，滤镜同步进文档，
// 保证 backdrop-filter 写下的 url(#lg-N) 立即可解析，不存在悬空引用窗口。
// 画不了位移图的平台只登记玻璃记录、不建滤镜，backdrop 只剩 blur。
export const makeGlass = (el: HTMLElement) => {
  const daylight = useThemeSettingsStore.getState().isDaylight;
  if (daylight !== appliedDaylight) {
    appliedDaylight = daylight;
    refreshAllGlasses();
  }
  // 满版封面这类「以封面为背景」的玻璃：保留 [data-glass] 的边框、内阴影与白色渐变描边，
  // 但不挂 backdrop-filter——身后就是封面本身，再模糊或折射只会把封面糊掉。
  if (el.hasAttribute("data-glass-no-filter")) {
    glasses.get(el)?.dispose();
    glasses.delete(el);
    el.style.backdropFilter = "none";
    el.style.setProperty("-webkit-backdrop-filter", "none");
    syncGlassEdgeLayer(el);
    return null;
  }
  const existing = glasses.get(el);
  if (existing) {
    // data-glass-len 每次走到这里都重读一次：放大镜往往跟着交互变（悬停、拖动、缩放），
    // 而 useGlass 每次 commit 都会把所有 [data-glass] 再挂一遍，于是改完属性下一次渲染就能生效，
    // 不必等元素重挂。其余覆盖参数仍然只在第一次挂载时读（改了要重挂才生效）。
    const nextLens = parseGlassLen(el.dataset.glassLen);
    if (nextLens !== existing.lenOverride) {
      existing.lenOverride = nextLens;
      existing.update();
    }
    // 背景是否采用全局是元素自己的属性，同样每次 commit 重读，属性后加 / HMR 也能生效。
    applyGlassBackground(el);
    return existing;
  }
  // 软禁用（节能 GPU / 安全模式）：不登记、不挂滤镜也不写 backdrop-filter，但保留由颜色浓度
  // 控制的背景色——这样两种模式下「颜色浓度」仍可调、可见，其余参数一律不生效。
  if (isGlassSoftDisabled()) {
    applyGlassBackground(el);
    return null;
  }
  const id = "lg-" + uid++;
  // 只有画得了位移图的平台才建位移滤镜；其它平台连 <filter> 都不落文档，url(#lg-N) 自然无从解析。
  let filter: SVGFilterElement | null = null;
  let feImage: SVGFEImageElement | null = null;
  let feDisp: SVGFEDisplacementMapElement | null = null;
  if (LIQUID_GLASS_DISTORTION_SUPPORTED) {
    const defs = getDefs();
    filter = document.createElementNS(SVGNS, "filter");
    filter.setAttribute("id", id);
    filter.setAttribute("filterUnits", "userSpaceOnUse");
    filter.setAttribute("color-interpolation-filters", "sRGB");
    feImage = document.createElementNS(SVGNS, "feImage");
    feImage.setAttribute("result", "map");
    feImage.setAttribute("preserveAspectRatio", "none");
    feDisp = document.createElementNS(SVGNS, "feDisplacementMap");
    feDisp.setAttribute("in", "SourceGraphic");
    feDisp.setAttribute("in2", "map");
    feDisp.setAttribute("xChannelSelector", "R");
    feDisp.setAttribute("yChannelSelector", "G");
    // 折射结果留个名字，便于滤镜链继续扩展。
    feDisp.setAttribute("result", "refracted");
    filter.append(feImage, feDisp);
    defs.appendChild(filter);
  }

  const observer = new ResizeObserver(() => g.update());
  const g: Glass = {
    el,
    observer,
    filter,
    feImage,
    feDisp,
    id,
    strength: parseFloat(el.dataset.strength || "0.5"),
    zoom: parseFloat(el.dataset.zoom || "0"),
    blurOverride: parseGlassOverride(el.dataset.glassBlur, "blur"),
    strengthOverride: parseGlassOverride(el.dataset.glassStrength, "strength"),
    satOverride: parseGlassOverride(el.dataset.glassSat, "sat"),
    bendOverride: parseGlassBend(el.dataset.glassBend),
    gammaOverride: parseGlassOverride(el.dataset.glassGamma, "gamma"),
    lenOverride: parseGlassLen(el.dataset.glassLen),
    // data-glass-thickness 是新名字（倍数），data-glass-depth 是旧名，仍然认，含义一样。
    thicknessOverride: parseGlassThickness(el.dataset.glassThickness ?? el.dataset.glassDepth),
    builtW: 0,
    builtH: 0,
    builtKey: "",
    builtAt: 0,
    rebuildTimer: 0,
    // 在元素当前尺寸上逐像素重建成图（贵的那步，O(w·h) + PNG 编码），成功后刷新指纹与时刻。
    rebuild() {
      // 折射链路被关掉时不再成图：可能还有参数归零前排下的定时器，到点也要直接跳过。
      if (!isLiquidGlassEffective()) return;
      const w = Math.round(el.offsetWidth),
        h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      const radii = cornerRadiiFromStyle(getComputedStyle(el), w, h);
      const { filter: curFilter, feImage: curFeImage, feDisp: curFeDisp } = this;
      // 每元素覆盖 data-glass-strength 优先于全局；折射强度 = 两者相乘（1 = 边框处取到完整深度），故进指纹。
      const effGlobalStrength = this.strengthOverride ?? global.strength;
      // 折射面距离（折射带宽度）：每元素覆盖 data-glass-bend 优先于全局，两者都进指纹（改设置要重建成图）。
      // 带 % 时按元素短边换算成像素；短边是折射带唯一有意义的基准（见文件头）。
      const shortSide = Math.min(w, h);
      const halfShort = shortSide / 2;
      const effBend = this.bendOverride ?? { value: global.bend, unit: global.bendUnit };
      const bendPx = lengthToPx(effBend, shortSide);
      // 玻璃厚度：取样深度 = 折射面距离 × 厚度倍数（每元素 data-glass-thickness 优先于全局）。
      const effThickness = this.thicknessOverride ?? global.thickness;
      // 衰减曲线指数：每元素覆盖 data-glass-gamma 优先于全局，同样参与位移图并进指纹。
      const effGamma = this.gammaOverride ?? global.gamma;
      // 放大镜系数（data-glass-len）：未设置就是 1，位移图里那一项恒为 0，等于没有。
      const effLens = this.lenOverride ?? 1;
      const lensOn = effLens !== 1;
      if (curFilter && curFeImage && curFeDisp) {
        curFilter.setAttribute("width", String(w));
        curFilter.setAttribute("height", String(h));
        curFeImage.setAttribute("width", String(w));
        curFeImage.setAttribute("height", String(h));
        curFilter.setAttribute("x", "0");
        curFilter.setAttribute("y", "0");
        // 折射关着（强度或折射面距离为 0）就不成图：位移图恒为零，省掉 O(w·h) 那一步。
        // 放大镜开着时例外——它自己就要一张位移图，哪怕边缘折射是关的。
        if (lensOn || (this.strength > 0 && effGlobalStrength > 0 && bendPx > 0)) {
          // ★ 配置位置②：折射面距离 / 玻璃厚度 → 位移图的算法在这里。
          // 折射面距离（折射带宽度）按上面的单位换算成像素，再封顶为半个短边，平面区永远留在中心。
          // 玻璃厚度（倍数）定取样深度 = 折射面距离 × 厚度：带里显示的是「从带内边界一直取到
          // bezel × thickness」这段内容压扁后的样子，同样被半个短边封顶，保证取样点始终留在元素内。
          // 实际取样距离还会被 0.5×弧心距离封顶（见 buildDisplacementMap）：圆的曲率半径就是压扁深度的上限，
          // 越过弧心取样会在顶点对折打卷。所以小圆角元素上压得浅，大圆角才能压得深。
          const bezel = clamp(bendPx, 0, halfShort);
          const depth = clamp(bezel * effThickness, bezel, halfShort);
          // feImage 精度：数值越大越精细，长宽砍到 1/(5−precision)，圆角与折射几何按同一比例砍。
          // 宽或高不足 100px 的元素不受影响，避免小玻璃因降采样糊掉。
          const divisor = w < 100 || h < 100 ? 1 : 5 - Math.round(global.precision);
          const gw = w / divisor,
            gh = h / divisor;
          // 大元素仍按长边封顶降采样成图，feImage 再拉伸回元素尺寸。
          const k = Math.min(1, MAX_DISPLACE_DIM / Math.max(gw, gh));
          const { url, scale } = buildDisplacementMap(
            gw,
            gh,
            Math.max(1, Math.round(gw * k)),
            Math.max(1, Math.round(gh * k)),
            radii.map(radius => radius / divisor) as unknown as CornerRadii,
            bezel / divisor,
            depth / divisor,
            effGamma,
            // 折射强度 = 每元素 strength × 全局 strength（1 = 边框处正好取到 depth），
            // 由 buildDisplacementMap 钳到 0~1，取样点不会越出元素。
            this.strength * effGlobalStrength,
            this.zoom * effGlobalStrength,
            effLens,
          );
          curFeImage.setAttribute("href", url);
          // 位移图的坐标按 1/divisor 缩小过，feDisp 的 scale 单位是元素 px，要乘回去。
          curFeDisp.setAttribute("scale", (scale * divisor).toFixed(2));
        } else {
          // 滤镜仍要挂着（边框在里面）：零位移是恒等变换，不会动到背景。
          curFeDisp.setAttribute("scale", "0");
        }
      }
      this.builtW = w;
      this.builtH = h;
      this.builtKey = `${w}x${h}|${radii.join(',')}|${this.strength}|${this.zoom}|${effGlobalStrength}|${bendPx}|${effThickness}|${effGamma}|${effLens}|${global.precision}`;
      this.builtAt = performance.now();
    },
    // 长宽变化的节流入口：窗口内只排一次尾补（窗口到期才成图），窗口已过则同步成图。
    // 首图（builtKey 为空）不节流：保证挂上玻璃的第一帧位移图就是对的。
    scheduleRebuild() {
      if (this.rebuildTimer) return;
      const wait = REBUILD_GAP - (performance.now() - this.builtAt);
      if (wait <= 0 || !this.builtKey) {
        this.rebuild();
        return;
      }
      this.rebuildTimer = window.setTimeout(() => {
        this.rebuildTimer = 0;
        this.rebuild();
      }, wait);
    },
    update() {
      const w = Math.round(el.offsetWidth),
        h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      const { filter: curFilter, feImage: curFeImage, feDisp: curFeDisp } = this;
      // 滤镜区域与 backdrop 每次同步写（都是 O(1) 属性写）：区域落后于元素尺寸会让边缘
      // 露出没有滤镜的带状区；位移图本体（逐像素重建，贵）交给 scheduleRebuild 节流换新。
      if (curFilter && curFeImage && curFeDisp) {
        curFilter.setAttribute("width", String(w));
        curFilter.setAttribute("height", String(h));
        curFeImage.setAttribute("width", String(w));
        curFeImage.setAttribute("height", String(h));
        curFilter.setAttribute("x", "0");
        curFilter.setAttribute("y", "0");
      }
      // 画不了位移图的平台没有扭曲滤镜：只剩纯 blur 的 backdrop（顺带保证 blur/sat 拖滑杆即时生效）。
      // 每元素覆盖（data-glass-blur / -sat / -strength / -bend / -thickness / -gamma）优先于全局，未设置时回落 global。
      const blur = this.blurOverride ?? global.blur;
      const sat = this.satOverride ?? global.sat;
      const effGlobalStrength = this.strengthOverride ?? global.strength;
      const effBend = this.bendOverride ?? { value: global.bend, unit: global.bendUnit };
      const bendPx = lengthToPx(effBend, Math.min(w, h));
      const effThickness = this.thicknessOverride ?? global.thickness;
      const effGamma = this.gammaOverride ?? global.gamma;
      // 模糊为 0 → 不挂 blur。没有扭曲滤镜的平台 curFilter 为空，只按 blur 决定。
      // 放大镜（data-glass-len）自己也走这张位移图，所以它开着时同样要挂 url(#id)。
      const effLens = this.lenOverride ?? 1;
      const parts: string[] = [];
      // 折射强度 / 折射面距离 / 玻璃厚度任一为 0 就把整条折射链路关掉：不挂位移滤镜、不逐像素成图，
      // 画面上只留模糊 / 饱和 / 元素自己的透明底色。参数调回非 0 时同一条 update 路径自动把 url 挂回来。
      // saturate 在关闭折射时也要留着。
      const effective = isLiquidGlassEffective();
      if (curFilter || !effective) parts.push(`saturate(${sat}%)`);
      if (blur > 0) parts.push(`blur(${blur}px)`);
      if (curFilter && effective) parts.push(`url(#${id})`);
      const backdrop = parts.length ? parts.join(" ") : "none";
      el.style.backdropFilter = backdrop;
      // lib.dom 没有 webkitBackdropFilter，用 setProperty 写 -webkit 别名，保持原来的双写行为。
      el.style.setProperty("-webkit-backdrop-filter", backdrop);
      applyGlassBackground(el);
      // 白色渐变边框独立挂在最顶层，不受折射开关影响。
      syncGlassEdgeLayer(el);
      if (!effective || !curFilter || !curFeImage || !curFeDisp) return;
      const radii = cornerRadiiFromStyle(getComputedStyle(el), w, h);
      const key = `${w}x${h}|${radii.join(',')}|${this.strength}|${this.zoom}|${effGlobalStrength}|${bendPx}|${effThickness}|${effGamma}|${effLens}|${global.precision}`;
      if (key === this.builtKey) return; // 尺寸与建图参数都没变，无事可做
      // 贵的那步（逐像素成图 + PNG 编码）由 rebuild 自己按折射开关跳过，这里不再拦。
      // 尺寸变了 → 节流重建（modal 动画 resize 不再每帧逐像素画）；同尺寸只是参数变 → 即时重建。
      if (w !== this.builtW || h !== this.builtH) this.scheduleRebuild();
      else this.rebuild();
    },
    dispose() {
      if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
      this.rebuildTimer = 0;
      this.observer.disconnect();
      this.filter?.remove();
    },
  };
  observer.observe(el);
  // 建完立刻写一次 backdrop-filter：ResizeObserver 的首次回调虽然也在首帧绘制前，但它替不在场
  // 尺寸（display:none 刚转出来、入场动画里刚插入的弹层）会晚一帧，那一帧里元素是「没有玻璃」的。
  // 这次同步写让「挂上即生效」，observer 之后的回调因指纹相同直接返回。
  g.update();
  glasses.set(el, g);
  return g;
};

// 设置变更后重刷所有已挂玻璃。走 [data-glass] 查询而不是自持注册表：
// WeakMap 无法遍历，而新 Set 强引用会让卸载的面板泄漏；querySelectorAll 只看在文档内的元素。
// 位移图是逐像素画的，拖滑杆一帧会来多次，所以用 rAF 合并到每帧最多刷一次。
let refreshQueued = false;
const refreshAllGlasses = () => {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    document
      .querySelectorAll<HTMLElement>("[data-glass]")
      .forEach((el) => {
        const glass = glasses.get(el);
        if (glass) glass.update();
        // 软禁用下 makeGlass 没登记玻璃记录：背景色仍要跟着颜色浓度滑杆即时重刷。
        else if (isGlassSoftDisabled()) applyGlassBackground(el);
      });
  });
};

// 应用一组玻璃参数（设置面板的 setter / 导入路径调它）：就地改 global 并重刷在场的玻璃。
// 末尾转调文字玻璃的入口（同一组参数），让 [data-text-glass] 跟着设置面板一起更新；
// liquidglasstext 不反向依赖本模块，无循环。
export const applyLiquidGlassParams = (next: Partial<LiquidGlassParams>) => {
  if (next.strength !== undefined) global.strength = clampLiquidGlassParam("strength", next.strength);
  if (next.blur !== undefined) global.blur = clampLiquidGlassParam("blur", next.blur);
  if (next.sat !== undefined) global.sat = clampLiquidGlassParam("sat", next.sat);
  // 单位先落地：bend 的量程跟单位走，切换单位时同一个数字要按新单位重新钳。
  if (next.bendUnit !== undefined) global.bendUnit = clampLiquidGlassUnit(next.bendUnit, global.bendUnit);
  if (next.bend !== undefined) global.bend = clampLiquidGlassParam("bend", next.bend, global.bendUnit);
  if (next.thickness !== undefined) global.thickness = clampLiquidGlassParam("thickness", next.thickness);
  if (next.gamma !== undefined) global.gamma = clampLiquidGlassParam("gamma", next.gamma);
  if (next.textBendDivisor !== undefined) global.textBendDivisor = clampLiquidGlassParam("textBendDivisor", next.textBendDivisor);
  if (next.precision !== undefined) global.precision = clampLiquidGlassParam("precision", next.precision);
  if (next.bgOpacity !== undefined) global.bgOpacity = clampLiquidGlassParam("bgOpacity", next.bgOpacity);
  refreshAllGlasses();
  // 文字玻璃（[data-text-glass]）折射面距离走自己的 textBendDivisor（字号 ÷ N），不认 bend / bendUnit；
  // 厚度对笔画没有意义，不传。整组 next 转过去，文字玻璃只挑它认的那几个键。
  applyTextGlassParams(next);
};

/* —— 拖拽果冻（data-glass-jelly 注入）——
   pointerdown 命中带 data-glass-jelly 的元素即开会话，指针从按下点拖出的距离 d 驱动形变：
   translate 走饱和曲线 T = max·d/(d+k)，位移比可配（1px:Npx），平移距离有上限（平移增量边界，px），
   到边界不再增加；
   缩放不用百分比，而是以元素的宽 / 高（px）为目标：拖动轴方向的尺寸按形变比增长
   （默认 1px:10px，拖 10px → 长宽变 1px），拖动轴的垂直轴同比例回缩；再由 scale = 目标尺寸 / 基准尺寸 得到缩放比。
   宽、高各走一个弹簧（输入是 px 尺寸），松手后目标回到基准尺寸，弹簧把元素带回原状。
   每帧 rAF 直写 transform（不进 React state）；framer / 拖拽组件可能随时改写
   el.style.transform，写前按 lastWritten 比对，外部改写收编为新的 base 再叠果冻项。 */

// 平移距离增量边界（px）：指针离按下点再远，元素也只平移这么多，不再继续增加。
// 想让跟手范围更大就调大这个数（同时也是饱和曲线的临界值）。
const JELLY_TRANS_DELTA_MAX = 60;
// 位移比（1px:Npx）：每拖 Npx，元素平移 1px（饱和曲线的起始斜率 = 1/N）。
const JELLY_TRANS_RATIO = 80;
// 形变比（1px:Npx）：每拖 Npx，元素的目标尺寸（宽 / 高）变 1px。
const JELLY_DEFORM_RATIO = 60;
// 拉伸增量边界（px）：单轴目标尺寸相对基准尺寸的增量绝对值上限。
// 拖到边界后不再继续增加（回缩方向不受它限制），想更夸张就调大这个数。
const JELLY_SIZE_DELTA_MAX = 20;
// 垂直拖动分量的回缩系数：拖动轴的尺寸增长时，垂直轴按此比例缩小。
const JELLY_PERP = 0.35;
// 目标尺寸的相对上下限（相对基准宽 / 高），防止拖过头把元素压扁或撑爆。
const JELLY_SIZE_MIN_RATIO = 0.5;
const JELLY_SIZE_MAX_RATIO = 1.4;
const JELLY_POS_K = 400; // 拖拽跟手用的平移弹簧：稍软，形变平滑逼近目标
const JELLY_POS_C = 24;
// 拖拽跟手用的尺寸弹簧（输入是 px 宽 / 高）：略硬，形变跟手。
const JELLY_STR_K = 120;
const JELLY_STR_C = 27;
// 回弹（松手后）位移用欠阻尼弹簧：ζ≈0.57（临界阻尼 c ≈ 85），越过原位再回摆一两下收住，
// 拉扯松手才有 Q 弹的甩尾感；想更弹就降 c，想更快收住就加 k。
const JELLY_POS_K_BACK = 1800;
const JELLY_POS_C_BACK = 48;
// 回弹尺寸弹簧：ζ≈0.42，过冲比位移更明显（拉长后先压扁一点再回原尺寸），
// 与位移一起构成「先越界再回底」的果冻复原；静止判定见 JELLY_REST_*，会等摆停才收摊。
const JELLY_STR_K_BACK = 1800;
const JELLY_STR_C_BACK = 36;
const JELLY_STEP = 1 / 120; // 定步长积分（s）
const JELLY_MAX_SUBSTEPS = 8;
const JELLY_REST_OFF = 0.05; // 贴住目标的静止判定（px，平移）
const JELLY_REST_SIZE_OFF = 0.05; // 尺寸贴住目标的静止判定（px）
const JELLY_REST_V = 0.6; // 弹簧速度静止判定
const JELLY_REST_SIZE_V = 2; // 尺寸弹簧速度静止判定（px/s）

// 饱和曲线：f(0)=0，f'(0)=max/k 最大，随 d 衰减 ~1/d²，f→max。鼠标越远平移越大但增量越小。
const jellySaturate = (d: number, max: number, k: number) => (max * d) / (d + k);

// 半隐式欧拉一步：a = -k·(x - target) - c·v。
const jellyIntegrate = (x: number, v: number, target: number, dt: number, k: number, c: number) => {
  const a = k * (target - x) - c * v;
  const v2 = v + a * dt;
  return [x + v2 * dt, v2] as const;
};

// 单指针单元素会话；模块级状态，不进 React state。
let jellyInstalled = false;
// 果冻效果总开关（设置面板的「果冻效果」）：关掉后带 data-glass-jelly 的元素也不再拖拽形变。
// 省电 GPU 上流体玻璃整体停用，果冻同样不生效（存下的开关值保留，换回显卡重启即恢复）。
let jellyEnabled = !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE && readStoredFlag(LIQUID_GLASS_EFFECT_KEYS.jelly);
let jEl: HTMLElement | null = null;
let jPointerId = -1;
// 触屏会话对应的 Touch.identifier：pointercancel 之后 pointermove 不再派发，改由 touchmove 跟手，
// 靠它从 touches 里挑出同一根手指。null 表示这一轮不是触屏会话（或还没收到 touchstart）。
let jTouchId: number | null = null;
let jDragging = false;
let jStartPX = 0;
let jStartPY = 0;
let jPx = 0; // 当前指针位置
let jPy = 0;
let jOx = 0;
let jVoX = 0;
let jOy = 0;
let jVoY = 0;
let jW0 = 0; // 拖拽开始时的基准宽（px，layout 尺寸，不受 transform 影响）
let jH0 = 0; // 基准高（px）
let jW = 0; // 尺寸弹簧当前宽度（px）
let jVW = 0;
let jH = 0; // 尺寸弹簧当前高度（px）
let jVH = 0;
let jTW = 0; // 目标宽度（px）
let jTH = 0; // 目标高度（px）
let jTOx = 0;
let jTOy = 0;
let jBase = ""; // 外部写在 el.style.transform 上的值（framer / 拖拽组件）
let jLastWritten: string | null = null;
let jRaf = 0;
let jLastFrame = 0;
let jAcc = 0;

const jellyStopLoop = () => {
  if (jRaf) cancelAnimationFrame(jRaf);
  jRaf = 0;
  jLastFrame = 0;
  jAcc = 0;
};

// 收摊：停帧、清会话、transform 还原 base（空则清空），下一轮 pointerdown 重新收编外部值。
// 还原只在我们还握着这个节点的 transform 时做：外部（framer 的 layout 动画、拖拽组件）在最后一次
// 写入之后又写过新值，那个新值才是当前基准，把会话开始时收编的旧 base 写回去会把动画结果抹掉。
const jellyFinish = () => {
  jellyStopLoop();
  const el = jEl;
  const ownsTransform = el !== null && el.style.transform === jLastWritten;
  jEl = null;
  jDragging = false;
  jPointerId = -1;
  jTouchId = null;
  jOx = jVoX = jOy = jVoY = 0;
  jW = jVW = jH = jVH = 0;
  jTW = jTH = 0;
  jW0 = jH0 = 0;
  jTOx = jTOy = 0;
  jLastWritten = null;
  if (el?.isConnected && ownsTransform) el.style.transform = jBase;
};

// 弹簧是否贴住目标（静止）：按住不动时贴住目标即停帧省电，松手后目标归基准尺寸即回原状。
const jellyAtRest = () =>
  Math.abs(jOx - jTOx) < JELLY_REST_OFF &&
  Math.abs(jOy - jTOy) < JELLY_REST_OFF &&
  Math.abs(jW - jTW) < JELLY_REST_SIZE_OFF &&
  Math.abs(jH - jTH) < JELLY_REST_SIZE_OFF &&
  Math.abs(jVoX) < JELLY_REST_V &&
  Math.abs(jVoY) < JELLY_REST_V &&
  Math.abs(jVW) < JELLY_REST_SIZE_V &&
  Math.abs(jVH) < JELLY_REST_SIZE_V;

// 按当前指针位置算形变目标：
// 位移向量 = 指针 - 按下点，模长走饱和曲线；
// 尺寸目标以元素的宽 / 高（px）表达：拖动轴方向按 1px:10px 增长，垂直轴同比例回缩。
const jellyUpdateTarget = () => {
  const dx = jPx - jStartPX;
  const dy = jPy - jStartPY;
  const d = Math.hypot(dx, dy);
  if (d < 1) {
    // 没拖动：目标归零，松手感（纯点按不会出现形变，天然免误触门槛）。
    jTOx = jTOy = 0;
    jTW = jW0;
    jTH = jH0;
    return;
  }
  // 平移：模长走饱和曲线 T = max·d/(d+k)，k = 边界 × 位移比 → 起始斜率 1/位移比；
  // 上限 JELLY_TRANS_DELTA_MAX（px），到边界后不再增加。
  const tk = JELLY_TRANS_DELTA_MAX * JELLY_TRANS_RATIO;
  const t = jellySaturate(d, JELLY_TRANS_DELTA_MAX, tk);
  jTOx = (dx / d) * t;
  jTOy = (dy / d) * t;
  if (!jW0 || !jH0) return; // 元素没有布局尺寸（隐藏 / display:none），尺寸目标保持基准
  // 沿拖动轴的分量让该轴尺寸增长，垂直分量让该轴回缩；
  // 两者都按形变比（JELLY_DEFORM_RATIO，1px:Npx）折算成 px。
  // 增量先受 JELLY_SIZE_DELTA_MAX（px）限制：增长到边界就不再增加（回缩同理封顶）。
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const dw = clamp((adx - ady * JELLY_PERP) / JELLY_DEFORM_RATIO, -JELLY_SIZE_DELTA_MAX, JELLY_SIZE_DELTA_MAX);
  const dh = clamp((ady - adx * JELLY_PERP) / JELLY_DEFORM_RATIO, -JELLY_SIZE_DELTA_MAX, JELLY_SIZE_DELTA_MAX);
  jTW = clamp(jW0 + dw, jW0 * JELLY_SIZE_MIN_RATIO, jW0 * JELLY_SIZE_MAX_RATIO);
  jTH = clamp(jH0 + dh, jH0 * JELLY_SIZE_MIN_RATIO, jH0 * JELLY_SIZE_MAX_RATIO);
};

// 外部写进 el.style.transform 的值里，`none` 不能当前缀拼接：
// framer 的 layout 动画落定后会把 transform 收敛成 "none"，而 `transform: none translate(...) scale(...)`
// 是非法值，整条声明会被浏览器丢弃 —— 这正是「切过一次页面后胶囊再没有果冻」的成因。
// 收编时把 none / 空值当作「没有基准」。
const jellyReadBase = (value: string) => {
  const trimmed = value.trim();
  return !trimmed || trimmed === "none" ? "" : trimmed;
};

// 每帧写入：先收编外部 transform，再合成 base + translate + 由目标尺寸换算出的 scale（无 rotate / skew）。
const jellyWrite = () => {
  const el = jEl;
  if (!el || !el.isConnected) {
    jellyFinish();
    return;
  }
  const cur = el.style.transform;
  if (cur !== jLastWritten) jBase = jellyReadBase(cur); // 外部改写（framer layout / 拖拽组件 inline transform）
  const sx = jW0 ? jW / jW0 : 1;
  const sy = jH0 ? jH / jH0 : 1;
  if (Math.abs(jOx) < 0.01 && Math.abs(jOy) < 0.01 && Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) {
    // 形变为零：还原 base，不留无意义的 transform 壳。
    el.style.transform = jBase;
    jLastWritten = jBase;
    return;
  }
  el.style.transform = `${jBase ? jBase + " " : ""}translate(${jOx.toFixed(2)}px, ${jOy.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  jLastWritten = el.style.transform;
};

const jellyFrame = (t: number) => {
  jRaf = 0;
  const dtMs = jLastFrame ? Math.min(t - jLastFrame, 64) : JELLY_STEP * 1000;
  jLastFrame = t;
  jAcc += dtMs / 1000;
  let steps = 0;
  // 松手后：位移切回弹弹簧；尺寸（宽 / 高）也切回弹弹簧，目标回到基准尺寸。
  const back = !jDragging;
  const pk = back ? JELLY_POS_K_BACK : JELLY_POS_K;
  const pc = back ? JELLY_POS_C_BACK : JELLY_POS_C;
  const sk = back ? JELLY_STR_K_BACK : JELLY_STR_K;
  const sc = back ? JELLY_STR_C_BACK : JELLY_STR_C;
  while (jAcc >= JELLY_STEP && steps < JELLY_MAX_SUBSTEPS) {
    [jOx, jVoX] = jellyIntegrate(jOx, jVoX, jTOx, JELLY_STEP, pk, pc);
    [jOy, jVoY] = jellyIntegrate(jOy, jVoY, jTOy, JELLY_STEP, pk, pc);
    [jW, jVW] = jellyIntegrate(jW, jVW, jTW, JELLY_STEP, sk, sc);
    [jH, jVH] = jellyIntegrate(jH, jVH, jTH, JELLY_STEP, sk, sc);
    jAcc -= JELLY_STEP;
    steps++;
  }
  if (steps >= JELLY_MAX_SUBSTEPS) jAcc = 0;
  if (!jDragging && jellyAtRest()) {
    jellyFinish(); // 松手后弹回原状，收摊还原 base
    return;
  }
  jellyWrite();
  if (jDragging && jellyAtRest()) {
    jellyStopLoop(); // 按住不动：形变已贴目标，停帧；再动由 pointermove 拉起
    return;
  }
  jRaf = requestAnimationFrame(jellyFrame);
};

const jellyEnsureLoop = () => {
  if (!jRaf) {
    jLastFrame = 0;
    jRaf = requestAnimationFrame(jellyFrame);
  }
};

const jellyOnPointerDown = (e: PointerEvent) => {
  if (!jellyEnabled || jDragging || typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // 多指触控只认主指针：第二根手指落下不该把进行中的会话抢过去。
  if (e.pointerType === "touch" && !e.isPrimary) return;
  // data-glass-jelly 是果冻注入开关：命中该属性的玻璃才参与拖拽果冻。
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-glass-jelly]") : null;
  if (!el) return;
  if (jEl) jellyFinish(); // 上一会话还有尾巴（如松手前又按下），先收干净
  jEl = el;
  jPointerId = e.pointerId;
  jTouchId = null;
  jDragging = true;
  jStartPX = jPx = e.clientX;
  jStartPY = jPy = e.clientY;
  jOx = jVoX = jOy = jVoY = 0;
  // 基准尺寸取 layout 尺寸（offsetWidth/Height 不受 transform 影响），拖拽期间不会自己变。
  jW0 = el.offsetWidth;
  jH0 = el.offsetHeight;
  jW = jTW = jW0;
  jH = jTH = jH0;
  jVW = jVH = 0;
  jTOx = jTOy = 0;
  jBase = jellyReadBase(el.style.transform);
  jLastWritten = el.style.transform;
};

const jellyOnPointerMove = (e: PointerEvent) => {
  if (!jDragging || e.pointerId !== jPointerId) return;
  // 会话中途节点被卸载（换页、整条控制条隐藏）时立刻收摊：留着 jDragging 会让之后所有
  // pointerdown 都走 early return，表现成「换过页之后果冻再也不响应」。
  if (!jEl?.isConnected) {
    jellyFinish();
    return;
  }
  jPx = e.clientX;
  jPy = e.clientY;
  jellyUpdateTarget();
  jellyEnsureLoop();
};

const jellyEndPointer = () => {
  if (!jDragging) return;
  jDragging = false;
  jPointerId = -1;
  jTouchId = null;
  jTOx = jTOy = 0; // 松手：位移目标归零，弹簧把元素带回原位
  jTW = jW0; // 尺寸目标回到基准宽 / 高，尺寸弹簧把形变收回去
  jTH = jH0;
  jellyEnsureLoop();
};

/* —— 触屏补位 ——
   手指按住移动时，浏览器一旦判定这是滚动 / 平移手势就会发 pointercancel 并接管指针，
   之后不再派发 pointermove。若按鼠标那套在 pointercancel 收摊，手指还在屏幕上形变却已经弹回，
   表现成「触屏没有果冻」。所以 pointercancel 只对鼠标收摊，触屏改由 touchmove 继续跟手、
   touchend / touchcancel 收场（和上面光效的处理一致）。
   这里不 preventDefault：果冻元素大多是可滚动区域里的卡片和按钮，吃掉滚动会让整页拖不动。
   代价是滚动中也会形变；用位移阈值把它压到「按稳了才动」的观感上（见 JELLY_TOUCH_SLOP）。 */
const JELLY_TOUCH_SLOP = 8; // 触屏起手容差（px）：手指移动小于它不形变，避免点按和滚动时抖一下

const jellyTouchPoint = (e: TouchEvent) => {
  if (jTouchId === null) return e.touches[0] ?? null;
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === jTouchId) return e.touches[i];
  }
  return null;
};

const jellyOnTouchStart = (e: TouchEvent) => {
  if (!jDragging || jTouchId !== null) return;
  const t = e.changedTouches[0];
  if (!t) return;
  jTouchId = t.identifier;
};

const jellyOnTouchMove = (e: TouchEvent) => {
  if (!jDragging) return;
  const t = jellyTouchPoint(e);
  if (!t) return;
  if (jTouchId === null) jTouchId = t.identifier;
  if (!jEl?.isConnected) {
    jellyFinish();
    return;
  }
  // 起手容差：小范围移动（点按的手抖、刚开始滚）不形变，过了阈值再跟手。
  if (Math.hypot(t.clientX - jStartPX, t.clientY - jStartPY) < JELLY_TOUCH_SLOP) return;
  jPx = t.clientX;
  jPy = t.clientY;
  jellyUpdateTarget();
  jellyEnsureLoop();
};

const jellyOnTouchEnd = () => {
  if (!jDragging) return;
  jellyEndPointer();
};

// 触屏的 pointercancel 是浏览器接管手势（滚动 / 平移），不是松手：这时收摊会让形变立刻弹回，
// 所以只对鼠标收；触屏的会话由 touchmove 续跟、touchend / touchcancel 收场。
const jellyOnPointerCancel = (e: PointerEvent) => {
  if (e.pointerType !== "mouse") return;
  jellyEndPointer();
};

// 由 useGlass 在 commit 后调一次（幂等）：挂 window 级指针监听。
export const installGlassJelly = () => {
  if (jellyInstalled || typeof window === "undefined") return;
  jellyInstalled = true;
  window.addEventListener("pointerdown", jellyOnPointerDown, { capture: true });
  window.addEventListener("pointermove", jellyOnPointerMove, { passive: true });
  window.addEventListener("pointerup", jellyEndPointer);
  window.addEventListener("pointercancel", jellyOnPointerCancel);
  window.addEventListener("touchstart", jellyOnTouchStart, { passive: true });
  window.addEventListener("touchmove", jellyOnTouchMove, { passive: true });
  window.addEventListener("touchend", jellyOnTouchEnd);
  window.addEventListener("touchcancel", jellyOnTouchEnd);
  window.addEventListener("blur", jellyEndPointer);
  document.addEventListener("visibilitychange", jellyEndPointer);
};

// 果冻总开关的运行时入口（设置面板与外观导入调用）：关掉顺手把进行中的会话收干净。
// 省电 GPU 上无论传入什么都保持关闭（设置面板在该状态下已禁用，这里挡住导入等旁路）。
export const setLiquidGlassJellyEnabled = (enabled: boolean) => {
  jellyEnabled = enabled && !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE;
  if (!jellyEnabled) jellyFinish();
};

// 让进行中的果冻会话立刻收摊（页面切换时由 FloatingPlayerControls 调）：
// 切换瞬间胶囊正在被 layout 动画改写 transform，这时继续形变观感上是「果冻失灵」，
// 等动画放完再把 data-glass-jelly 挂回去。
export const releaseGlassJelly = () => {
  if (jEl || jDragging) jellyFinish();
};

// 当前是否正有果冻会话（手指/指针按住拖拽）在进行。触屏拖动会被浏览器判定为手势接管而发
// pointercancel，控制条的自动隐藏在 3 秒后把整条控制条标记为隐藏；但手指还没松开，
// 外部据此区分「拖拽中」与「真的松手了」，避免拖到容器外就被收起。
export const isGlassJellyDragging = () => jDragging;

/* —— 拖拽光效（data-glass-light 注入）——
   指针悬停在带 data-glass-light 的元素上时，在该容器内挂一层铺满 inset:0 的光晕，光点中心跟随指针
   （换算成元素自身布局坐标），强度是悬停的微光；按下时同一个光晕升到最强，松手回到悬停微光（指针还
   停在元素上）或淡出（已离开）。半径取自属性值（px，缺省 LIGHT_DEFAULT_RANGE）。
   淡入 / 淡出 / 换容器都只在 lightSync 里收敛一处，节点用完即摘，不残留 DOM。不依赖 data-glass；
   可与 data-glass-jelly 叠加（形变 + 光晕）。光晕颜色走 CSS 变量 --lg-light-color（在容器上定义即可），
   缺省为柔和白光。 */

const LIGHT_DEFAULT_RANGE = 160; // 属性缺省时的发光半径（px）
const LIGHT_FALLBACK_COLOR = "rgba(255,255,255,0.6)"; // --lg-light-color 未定义时的颜色
const LIGHT_FADE_MS = 200; // 淡入 / 淡出 / 强弱切换时长（ms）
const LIGHT_HOVER_OPACITY = 0.32; // 悬停微光的强度（相对按下时的 1）
const LIGHT_PRESS_OPACITY = 1; // 按下时光的强度

let lightInstalled = false;
// 光效总开关（设置面板的「光效」）：关掉后带 data-glass-light 的元素也不再出光晕。
// 省电 GPU 上流体玻璃整体停用，光效同样不生效（存下的开关值保留，换回显卡重启即恢复）。
let lightEnabled = !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE && readStoredFlag(LIQUID_GLASS_EFFECT_KEYS.light);
let lightEl: HTMLElement | null = null; // 当前挂着光晕层的容器
let lightLayer: HTMLDivElement | null = null;
let lightHoverEl: HTMLElement | null = null; // 指针正悬停的容器（只认鼠标）
let lightPressEl: HTMLElement | null = null; // 按下的容器
let lightPointerId = -1;
let lightX = 0; // 光点在容器布局坐标里的位置（按下与悬停共用，换层时不用等下一次 move）
let lightY = 0;
let lightRange = LIGHT_DEFAULT_RANGE;
let lightForcedRelative = false;

// 属性值即发光半径；无值 / 非数 / ≤0 时回落到默认值，同时封顶避免离谱入参。
const parseLightRange = (el: HTMLElement) => {
  const raw = parseFloat(el.dataset.glassLight || "");
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 4000) : LIGHT_DEFAULT_RANGE;
};

// 指针视口坐标 → 元素自身布局坐标（除以视觉缩放，兼容 scale-90 这类 transform）。
const lightLocalPoint = (el: HTMLElement, clientX: number, clientY: number) => {
  const rect = el.getBoundingClientRect();
  const sx = rect.width ? el.offsetWidth / rect.width : 1;
  const sy = rect.height ? el.offsetHeight / rect.height : 1;
  return { x: (clientX - rect.left) * sx, y: (clientY - rect.top) * sy };
};

// 把光点挪到指针处：径向渐变铺满容器，range 之外透明，所以 radius 大于到最远角的距离时即覆盖整个容器。
const lightPaint = (el: HTMLElement, clientX: number, clientY: number) => {
  if (!lightLayer) return;
  const { x, y } = lightLocalPoint(el, clientX, clientY);
  lightLayer.style.background = `radial-gradient(circle ${lightRange}px at ${x}px ${y}px, var(--lg-light-color, ${LIGHT_FALLBACK_COLOR}), transparent ${lightRange}px)`;
};

// 收摊：淡出光晕层、还原临时 position、清会话；淡出结束再摘节点（可被下一次会话覆盖，互不影响）。
const lightUnmount = () => {
  const el = lightEl;
  lightEl = null;
  if (lightLayer) {
    const layer = lightLayer;
    lightLayer = null;
    layer.style.opacity = "0";
    window.setTimeout(() => layer.remove(), LIGHT_FADE_MS + 40);
  }
  if (el && lightForcedRelative) el.style.position = "";
  lightForcedRelative = false;
};

// 在 el 上挂一层光晕并淡入到 opacity（同一容器上加减强度不重建，见 lightSync）。
const lightMount = (el: HTMLElement, clientX: number, clientY: number, opacity: number) => {
  if (getComputedStyle(el).position === "static") {
    el.style.position = "relative"; // 光晕层要相对容器定位；原本非 static 的不碰它
    lightForcedRelative = true;
  }
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = `position:absolute;inset:0;pointer-events:none;z-index:0;opacity:0;transition:opacity ${LIGHT_FADE_MS}ms ease;`;
  // 光晕层要贴着容器的圆角裁剪；inline !important 才能压过 Lattice 把墙内所有子元素压成直角的 !important 重置。
  layer.style.setProperty("border-radius", "inherit", "important");
  lightLayer = layer;
  lightRange = parseLightRange(el);
  lightPaint(el, clientX, clientY);
  el.appendChild(layer);
  void layer.offsetWidth; // 先落地再拉透明度，保证有淡入过渡
  lightEl = el;
  layer.style.opacity = String(opacity);
};

// 每次状态变化（悬停进出、按下松开）后按当前状态收敛光晕：按下压过悬停，同一容器只调强弱，换容器才重建。
const lightSync = () => {
  if (!lightEnabled) {
    lightUnmount();
    return;
  }
  const want = lightPressEl && lightPressEl.isConnected ? lightPressEl
    : lightHoverEl && lightHoverEl.isConnected ? lightHoverEl
      : null;
  const opacity = lightPressEl ? LIGHT_PRESS_OPACITY : LIGHT_HOVER_OPACITY;
  if (!want) {
    lightUnmount();
    return;
  }
  if (lightEl !== want) {
    lightUnmount();
    lightMount(want, lightX, lightY, opacity);
    return;
  }
  lightPaint(want, lightX, lightY);
  if (lightLayer) lightLayer.style.opacity = String(opacity);
};

// 悬停的容器：按下不看（按下有自己的会话），只认鼠标指针（触屏的 pointerover 发生在点按上，不算悬停）。
const lightHoverTarget = (e: PointerEvent) => (
  e.pointerType === "mouse" && e.target instanceof Element
    ? e.target.closest<HTMLElement>("[data-glass-light]")
    : null
);

const lightReduceMotion = () => typeof window !== "undefined"
  && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const lightOnPointerOver = (e: PointerEvent) => {
  if (!lightEnabled || lightReduceMotion()) return;
  const el = lightHoverTarget(e);
  if (el === lightHoverEl) return;
  lightHoverEl = el;
  lightSync();
};

const lightOnPointerOut = (e: PointerEvent) => {
  if (!lightEnabled) return;
  // 离开的是同一个悬停容器的子元素时不动（relatedTarget 还在里面）；真正离开才收掉或换到下一个。
  const to = e.pointerType === "mouse" && e.relatedTarget instanceof Element
    ? e.relatedTarget.closest<HTMLElement>("[data-glass-light]")
    : null;
  if (to === lightHoverEl) return;
  lightHoverEl = to;
  lightSync();
};

const lightOnPointerDown = (e: PointerEvent) => {
  if (!lightEnabled || lightReduceMotion()) return;
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-glass-light]") : null;
  if (!el) return;
  lightPressEl = el;
  lightPointerId = e.pointerId;
  lightX = e.clientX;
  lightY = e.clientY;
  lightSync();
};

const lightOnPointerMove = (e: PointerEvent) => {
  // 按下时跟手；悬停时也让光点跟着指针走（没有光晕层时 lightPaint 直接返回，开销只是一次判空）。
  if (!lightEnabled || !lightLayer) return;
  if (lightPressEl) {
    if (e.pointerId !== lightPointerId) return;
  } else if (!lightHoverEl) return;
  lightX = e.clientX;
  lightY = e.clientY;
  lightPaint(lightPressEl ?? lightHoverEl!, lightX, lightY);
};

// 触屏的 pointercancel 多因手势被判为滚动 / 平移、浏览器接管而触发；此时按下会话应继续，
// 改由下面的 touchmove 跟手、touchend 收场，否则光晕会在滑动刚开始时就被收掉（表现为「光效散了」）。
const lightOnPointerCancel = (e: PointerEvent) => {
  if (e.pointerType !== "mouse") return;
  lightEndPress(e);
};

// 触屏跟手：pointercancel 之后 pointermove 不再派发，用 touchmove 补上光点位置（仍是按下时的高光）。
const lightOnTouchMove = (e: TouchEvent) => {
  if (!lightEnabled || !lightLayer || !lightPressEl || !lightPressEl.isConnected) return;
  const t = e.touches[0];
  if (!t) return;
  lightX = t.clientX;
  lightY = t.clientY;
  lightPaint(lightPressEl, lightX, lightY);
};

const lightEndPress = (e?: { pointerId?: number }) => {
  if (!lightPressEl) return;
  if (e && typeof e.pointerId === "number" && e.pointerId !== lightPointerId) return;
  lightPressEl = null;
  lightPointerId = -1;
  lightSync();
};

// touchend / touchcancel 是 Event，不带 pointerId；包一层只为收掉按下会话。
const lightOnTouchEnd = () => {
  lightEndPress();
};

const lightEndAll = () => {
  lightPressEl = null;
  lightPointerId = -1;
  lightHoverEl = null;
  lightSync();
};

// 由 useGlass 在 commit 后调一次（幂等）：挂 window 级指针监听，带 data-glass-light 的元素才参与。
export const installGlassLight = () => {
  // 节能 GPU / 安全模式下 data-glass-light 一律不激活：连 window 级指针监听都不装，
  // 光效开关即使被外观导入打开也只有 false，没有旁路能把光晕挂起来。
  if (isGlassSoftDisabled()) return;
  if (lightInstalled || typeof window === "undefined") return;
  lightInstalled = true;
  window.addEventListener("pointerover", lightOnPointerOver, { capture: true });
  window.addEventListener("pointerout", lightOnPointerOut, { capture: true });
  window.addEventListener("pointerdown", lightOnPointerDown, { capture: true });
  window.addEventListener("pointermove", lightOnPointerMove, { passive: true });
  window.addEventListener("pointerup", lightEndPress);
  window.addEventListener("pointercancel", lightOnPointerCancel);
  window.addEventListener("touchmove", lightOnTouchMove, { passive: true });
  window.addEventListener("touchend", lightOnTouchEnd);
  window.addEventListener("touchcancel", lightOnTouchEnd);
  window.addEventListener("blur", lightEndAll);
  document.addEventListener("visibilitychange", lightEndAll);
};

// 光效总开关的运行时入口（设置面板与外观导入调用）：关掉清会话并收掉在场光晕。
// 省电 GPU 上无论传入什么都保持关闭（设置面板在该状态下已禁用，这里挡住导入等旁路）。
export const setLiquidGlassLightEnabled = (enabled: boolean) => {
  lightEnabled = enabled && !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE;
  if (!lightEnabled) {
    lightPressEl = null;
    lightPointerId = -1;
    lightHoverEl = null;
    lightSync(); // lightEnabled 已置 false，这里只做收摊
  }
};

/* —— 按压缩放（data-glass 注入）——
   带 data-glass 的元素按下即缩到 1.1，松手回弹。写的是 CSS 独立属性 scale，不碰 transform：
   果冻的位移/形变与 framer-motion 的动画都在 transform 上，两边互不覆盖；用 WAAPI 而不是
   CSS transition，也就不用去改元素本来有的 transition-property（改简写会把颜色过渡一起吃掉）。
   含可交互后代的大玻璃面板（命令面板、搜索、速记簿…）整块缩一圈像页面在抖，跳过不缩：
   自身是控件（button / a / role=button…），或者内部没有交互件（纯装饰玻璃），才参与。 */

// 按下后的缩放比与两段时长：按下快、回弹稍慢并带一点过冲，手感才对。
const PRESS_SCALE = 1.1;
const PRESS_DOWN_MS = 90;
const PRESS_UP_MS = 190;
const PRESS_DOWN_EASE = 'cubic-bezier(0.3, 0.7, 0.4, 1)';
const PRESS_UP_EASE = 'cubic-bezier(0.22, 1.35, 0.36, 1)';
// 指针从按下点挪出这个距离就当作拖动（果冻 / 拖拽定位），不再保持缩小。
const PRESS_CANCEL_SLOP_PX = 8;
// 「自身就是控件」的判定。
const PRESS_CONTROL_SELECTOR = 'button, a[href], input, textarea, select, [role="button"], [role="tab"], [contenteditable="true"]';
// 面板类玻璃里常见的东西：出现任意一个，就说明这块玻璃是容器而不是控件。
const PRESS_CHILD_CONTROL_SELECTOR = 'button, a[href], input, textarea, select, [role="button"], [role="tab"], [role="slider"], [contenteditable="true"]';

let pressInstalled = false;
let pressEl: HTMLElement | null = null;
let pressAnim: Animation | null = null;
let pressPointerId = -1;
let pressStartX = 0;
let pressStartY = 0;

// 松手：先读当前生效值（可能按下动画才走到一半），再取消按下、从这个值弹回 1。
// 中途松手也不会先跳回 1.1 或 1，是一次连续的回落。
const pressRelease = () => {
    const el = pressEl;
    if (!el) return;
    pressEl = null;
    pressPointerId = -1;
    const down = pressAnim;
    pressAnim = null;
    const current = getComputedStyle(el).scale;
    down?.cancel();
    if (!el.isConnected) return;
    const up = el.animate(
        [{ scale: current === 'none' ? '1' : current }, { scale: '1' }],
        { duration: PRESS_UP_MS, easing: PRESS_UP_EASE },
    );
    up.onfinish = () => up.cancel();
};

const pressOnPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    const el = target?.closest<HTMLElement>('[data-glass]') ?? null;
    if (!el) return;
    // 点在玻璃里的某个控件上（导航竖栏底板里的按钮、搜索框里的 input）：
    // 缩的该是那个控件，不是它脚下的玻璃底板，否则整块底板会跟着抖一下。
    const control = target?.closest<HTMLElement>(PRESS_CONTROL_SELECTOR) ?? null;
    if (control && control !== el) return;
    // 面板类玻璃整块不缩：里面装着按钮 / 输入，说明它是容器而不是一个可点的控件。
    if (!el.matches(PRESS_CONTROL_SELECTOR) && el.querySelector(PRESS_CHILD_CONTROL_SELECTOR)) return;
    // 连点到另一块玻璃：先把上一块弹回去，别把它按在那儿。
    if (pressEl && pressEl !== el) pressRelease();
    else if (pressEl === el) return;
    pressEl = el;
    pressPointerId = event.pointerId;
    pressStartX = event.clientX;
    pressStartY = event.clientY;
    pressAnim = el.animate([{ scale: String(PRESS_SCALE) }], {
        duration: PRESS_DOWN_MS,
        easing: PRESS_DOWN_EASE,
        fill: 'forwards',
    });
};

const pressOnPointerMove = (event: PointerEvent) => {
    if (!pressEl || event.pointerId !== pressPointerId) return;
    if (Math.abs(event.clientX - pressStartX) + Math.abs(event.clientY - pressStartY) > PRESS_CANCEL_SLOP_PX) {
        pressRelease();
    }
};

// 由 useGlass 在 commit 后调一次（幂等）：挂 window 级指针监听。
export const installGlassPress = () => {
    if (pressInstalled || typeof window === 'undefined') return;
    pressInstalled = true;
    window.addEventListener('pointerdown', pressOnPointerDown, { capture: true });
    window.addEventListener('pointermove', pressOnPointerMove, { passive: true });
    window.addEventListener('pointerup', pressRelease, { capture: true });
    window.addEventListener('pointercancel', pressRelease, { capture: true });
    window.addEventListener('blur', pressRelease);
    document.addEventListener('visibilitychange', pressRelease);
};


/* —— 通用扩散让步（data-glass）——
   按下任意一块玻璃，以它为圆心，半径内的其它玻璃沿径向往外轻轻让开，松手带过冲回位。
   写 CSS 独立属性 translate（保留各元素原有 translate 基线），不碰 transform / scale：
   果冻、按压缩放、framer-motion 的动画都在那两个属性上，两边互不覆盖。 */
const YIELD_RADIUS_PX = 340;
const YIELD_MAX_PX = 12;
// 手感与导航栏让步动画同一组弹簧（Grid3DNav 的 stiffness 260 / damping 11 / mass 0.8，折算成
// 这里按质量归一的 k = 260/0.8、c = 11/0.8）：起手柔和、松手先越界再回底，不是一冲就到。
const YIELD_K = 325;
const YIELD_C = 13.75;
const YIELD_STEP = 1 / 120;
const YIELD_REST_OFF = 0.05;
const YIELD_REST_V = 0.6;

type YieldItem = {
  el: HTMLElement;
  baseTranslate: string | null; // 原来的 inline translate；null 表示收摊时删掉属性
  baseComputed: string;         // 开始时 getComputedStyle 的 translate，用来拼 calc
  dx: number;
  dy: number;
};

let yieldInstalled = false;
let yieldItems: YieldItem[] = [];
let yieldPressEl: HTMLElement | null = null;
let yieldPointerId = -1;
let yieldProgress = 0;
let yieldVel = 0;
let yieldTarget = 0;
let yieldRaf = 0;
let yieldLastFrame = 0;
let yieldAcc = 0;

// 在原 translate 上叠加让步位移（兼容 Tailwind 的 -translate-y-1/2 这类百分比基线）。
const yieldCompose = (base: string, x: number, y: number) => {
  const parts = base === "none" ? [] : base.trim().split(/\s+/);
  const bx = parts[0] ?? "0px";
  const by = parts[1] ?? "0px";
  const bz = parts[2];
  const out = `calc(${bx} + ${x.toFixed(2)}px) calc(${by} + ${y.toFixed(2)}px)`;
  return bz ? `${out} ${bz}` : out;
};

const yieldStopLoop = () => {
  if (yieldRaf) cancelAnimationFrame(yieldRaf);
  yieldRaf = 0;
  yieldLastFrame = 0;
  yieldAcc = 0;
};

const yieldFinish = () => {
  yieldStopLoop();
  for (const item of yieldItems) {
    if (!item.el.isConnected) continue;
    if (item.baseTranslate === null) item.el.style.removeProperty("translate");
    else item.el.style.translate = item.baseTranslate;
  }
  yieldItems = [];
  yieldPressEl = null;
  yieldPointerId = -1;
  yieldProgress = 0;
  yieldVel = 0;
  yieldTarget = 0;
};

const yieldFrame = (t: number) => {
  yieldRaf = 0;
  // 动画途中切到节能 / 安全模式：立刻收摊，不再推着周围元素动。
  if (isGlassSoftDisabled()) {
    yieldFinish();
    return;
  }
  const dtMs = yieldLastFrame ? Math.min(t - yieldLastFrame, 64) : YIELD_STEP * 1000;
  yieldLastFrame = t;
  yieldAcc += dtMs / 1000;
  let steps = 0;
  while (yieldAcc >= YIELD_STEP && steps < 8) {
    const a = YIELD_K * (yieldTarget - yieldProgress) - YIELD_C * yieldVel;
    yieldVel += a * YIELD_STEP;
    yieldProgress += yieldVel * YIELD_STEP;
    yieldAcc -= YIELD_STEP;
    steps++;
  }
  if (steps >= 8) yieldAcc = 0;
  const settled = Math.abs(yieldProgress - yieldTarget) < YIELD_REST_OFF && Math.abs(yieldVel) < YIELD_REST_V;
  if (settled && yieldTarget === 0) {
    yieldFinish();
    return;
  }
  for (const item of yieldItems) {
    if (!item.el.isConnected) continue;
    item.el.style.translate = yieldCompose(item.baseComputed, item.dx * yieldProgress, item.dy * yieldProgress);
  }
  if (settled) {
    yieldStopLoop(); // 按住不动且让步已落定：停帧，松手时再拉起
    return;
  }
  yieldRaf = requestAnimationFrame(yieldFrame);
};

const yieldEnsureLoop = () => {
  if (!yieldRaf) {
    yieldLastFrame = 0;
    yieldRaf = requestAnimationFrame(yieldFrame);
  }
};

// 侧栏 / 顶部胶囊 / 摇杆里的 [data-glass] 是铺满父容器的底色层，页签和文字是它的兄弟。
// 只移底色层会让内容留在原地，所以这类全铺背景改为带整个父容器一起让步。
const yieldHost = (el: HTMLElement): HTMLElement => {
  const parent = el.parentElement;
  if (!parent || parent === document.body || getComputedStyle(el).position !== "absolute") return el;
  const pPos = getComputedStyle(parent).position;
  if (pPos === "static") return el;
  const er = el.getBoundingClientRect();
  const pr = parent.getBoundingClientRect();
  if (pr.width > 0 && pr.height > 0 && er.width >= pr.width * 0.8 && er.height >= pr.height * 0.8) {
    return parent;
  }
  return el;
};

const yieldBegin = (el: HTMLElement) => {
  if (yieldPressEl === el) return;
  if (yieldPressEl) yieldFinish();
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const items: YieldItem[] = [];
  const seen = new Set<HTMLElement>([el]);
  for (const glass of document.querySelectorAll<HTMLElement>("[data-glass]")) {
    if (!glass.isConnected) continue;
    const host = yieldHost(glass);
    if (seen.has(host) || host === el || el.contains(host) || host.contains(el)) continue;
    seen.add(host);
    const r = host.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(host).visibility === "hidden") continue;
    // 嵌套玻璃只让最外层那一块动，避免父子两层位移叠加。
    if (items.some(item => item.el.contains(host) || host.contains(item.el))) continue;
    const vx = r.left + r.width / 2 - cx;
    const vy = r.top + r.height / 2 - cy;
    const d = Math.hypot(vx, vy);
    if (d < 1 || d > YIELD_RADIUS_PX) continue;
    const amp = YIELD_MAX_PX * (1 - d / YIELD_RADIUS_PX);
    items.push({
      el: host,
      baseTranslate: host.style.translate || null,
      baseComputed: getComputedStyle(host).translate,
      dx: (vx / d) * amp,
      dy: (vy / d) * amp,
    });
  }
  if (items.length === 0) return;
  yieldItems = items;
  yieldPressEl = el;
  yieldProgress = 0;
  yieldVel = 0;
  yieldTarget = 1;
  yieldEnsureLoop();
};

const yieldOnPointerDown = (event: PointerEvent) => {
  if (event.button !== 0) return;
  if (isGlassSoftDisabled() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target = event.target instanceof Element ? event.target : null;
  const el = target?.closest<HTMLElement>("[data-glass]") ?? null;
  if (!el) return;
  yieldBegin(yieldHost(el));
  yieldPointerId = event.pointerId;
};

const yieldOnPointerUp = (event: PointerEvent | Event) => {
  if (event instanceof PointerEvent && yieldPointerId !== -1 && event.pointerId !== yieldPointerId) return;
  if (!yieldPressEl) return;
  yieldTarget = 0;
  yieldPointerId = -1;
  yieldEnsureLoop();
};

// 由 useGlass 在 commit 后调一次（幂等）：挂 window 级指针监听。
export const installGlassRadialYield = () => {
  if (yieldInstalled || typeof window === "undefined") return;
  yieldInstalled = true;
  window.addEventListener("pointerdown", yieldOnPointerDown, { capture: true });
  window.addEventListener("pointerup", yieldOnPointerUp, { capture: true });
  window.addEventListener("pointercancel", yieldOnPointerUp, { capture: true });
  window.addEventListener("blur", yieldOnPointerUp);
  document.addEventListener("visibilitychange", yieldOnPointerUp);
};
