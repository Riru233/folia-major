import { isApplePlatform, isChromiumRenderer, isWindowsPlatform } from "@/utils/platform";
import { resolveDefaultLiquidGlassPreset } from "./liquidGlassPresets";
/*
   文字流体玻璃
   基于 liquidglass.ts 改写：位移图不再由圆角矩形 SDF 生成，而是先把元素的文字画到离屏 canvas 上，
   用距离变换求每个笔画像素到笔画边缘的距离，折射带从笔画边缘向内延伸 bend 像素。
   触发标签：data-text-glass；data-glass-* 参数（strength / blur / sat / bend / gamma / len）全部兼容。
   折射面距离默认走全局「字号 ÷ textBendDivisor」（设置面板可调，文字粗度按字号 em 近似），
   单元素仍可用 data-glass-bend 的 em / px 覆盖；算法与矩形玻璃同源的「取样距离压扁」。

   与「矩形玻璃」最大的不同：玻璃必须严丝合缝地长在字形上。
   做法是元素只挂两层东西——
     1) backdrop-filter: url(#lgt-N) saturate(x)   —— 折射 + 提饱和，作用在元素盒子上；
     2) CSS mask-image: 字形 PNG                   —— 把上面那一坨裁成笔画形状。
   mask 是 CSS 属性，会跟着元素自身的 transform 一起变换，因此不会像 SVG 滤镜里的 feImage
   那样在 scale / rotate 下整块错位（那是之前文字重影和矩形色块的根因）。
   掩码本身仍按元素「未变换的布局盒」绘制：offsetWidth/offsetHeight 就是盒子，Range 逐字取
   真实位置，画出来的字形和 DOM 里的字形是同一套坐标。
*/
let uid = 0;
const SVGNS = "http://www.w3.org/2000/svg";
// 与 liquidglass.ts 同样的平台判断：位移图只有 Chromium（Windows 全量 / Apple 上的 Chromium）画得了。
export const LIQUID_GLASS_DISTORTION_SUPPORTED =
    isWindowsPlatform || (isApplePlatform && isChromiumRenderer());
// 默认参数：与 liquidglass.ts 的出厂一致，强度/模糊/折射面距离也按出厂预设取（见 liquidGlassPresets.ts）；
// 设置面板改动时由 applyLiquidGlassParams 同步进来。饱和度和衰减曲线预设不管，出厂仍是下面两个数。
const factoryPreset = resolveDefaultLiquidGlassPreset(LIQUID_GLASS_DISTORTION_SUPPORTED);
const global = {
  strength: factoryPreset.strength,
  blur: factoryPreset.blur,
  sat: 180,
  bend: factoryPreset.bend,
  gamma: 2,
  // 文字折射面距离 = 字号 ÷ 它（文字粗度按字号 em 近似）。默认 ≈ 0.08em，与原 data-glass-bend 观感一致。
  textBendDivisor: 12.5,
};
export type LiquidGlassParams = typeof global;
export const LIQUID_GLASS_DEFAULTS: LiquidGlassParams = { ...global };
export const LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE =
    typeof window !== "undefined" && localStorage.getItem("gpu_preference") === "low-power";
export const LIQUID_GLASS_STORAGE_KEYS = {
  strength: "liquidglass_strength",
  blur: "liquidglass_blur",
  sat: "liquidglass_sat",
  bend: "liquidglass_bend",
  gamma: "liquidglass_gamma",
  textBendDivisor: "liquidglass_text_bend_divisor",
} as const;
export const LIQUID_GLASS_PARAM_BOUNDS: Record<keyof LiquidGlassParams, { min: number; max: number }> = {
  strength: { min: 0, max: 6 },
  blur: { min: 0, max: 40 },
  sat: { min: 100, max: 300 },
  bend: { min: 0, max: 300 },
  gamma: { min: 1, max: 3 },
  textBendDivisor: { min: 4, max: 40 },
};
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
// backdrop-filter 里能不能写 opacity()：能写就把「玻璃本身」也一起淡掉，
// 不能写就只靠元素自身的 filter（外层合成结果）收尾，别把整条声明写成非法值。
const BACKDROP_OPACITY_SUPPORTED = typeof CSS !== "undefined"
  && typeof CSS.supports === "function"
  && CSS.supports("backdrop-filter", "opacity(0.5)");
export const clampLiquidGlassParam = <K extends keyof LiquidGlassParams>(key: K, value: number) => {
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "strength") return LIQUID_GLASS_DEFAULTS.strength;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "sat") return 1;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "bend") return LIQUID_GLASS_DEFAULTS.bend;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "gamma") return LIQUID_GLASS_DEFAULTS.gamma;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "textBendDivisor") return LIQUID_GLASS_DEFAULTS.textBendDivisor;
  const { min, max } = LIQUID_GLASS_PARAM_BOUNDS[key];
  return Number.isFinite(value) ? clamp(value, min, max) : LIQUID_GLASS_DEFAULTS[key];
};
const readStoredParam = (key: keyof LiquidGlassParams) => {
  if (typeof window === "undefined") return LIQUID_GLASS_DEFAULTS[key];
  const saved = localStorage.getItem(LIQUID_GLASS_STORAGE_KEYS[key]);
  return saved === null ? LIQUID_GLASS_DEFAULTS[key] : clampLiquidGlassParam(key, parseFloat(saved));
};
export const readStoredLiquidGlassParams = (): LiquidGlassParams => ({
  strength: readStoredParam("strength"),
  blur: readStoredParam("blur"),
  sat: readStoredParam("sat"),
  bend: readStoredParam("bend"),
  gamma: readStoredParam("gamma"),
  textBendDivisor: readStoredParam("textBendDivisor"),
});
Object.assign(global, readStoredLiquidGlassParams());

// 滤镜挂点与 liquidglass.ts 共用同一个 <defs id="filter-defs">，没有时自建一份。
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

// 位移图长边封顶、重建节流窗口、放大镜量程：与 liquidglass.ts 一致。
// 位移图是给 feDisplacementMap 用的平滑场，本身不该有细节，低分辨率就够。
const MAX_DISPLACE_DIM = 512;
const REBUILD_GAP = 64;
const GLASS_LEN_MIN = 0.2;
const GLASS_LEN_MAX = 4;
// 采样倍率：字小、边缘细，1:1 会有锯齿，2x 明显更顺。
const MASK_SUPERSAMPLE = 2;
// 字形掩码（CSS mask-image）是文字的直接轮廓，必须够「设备像素」才不糊：
// 它以前和位移图共用 512 封顶，大字号的行（宽 800+ CSS px）会被压到 512 再拉伸 2 倍，
// 于是同一屏里大的几行边缘全是锯齿。位移图仍然 512，掩码单独放到 2048。
const MAX_MASK_DIM = 2048;

/*
   边缘高光
   玻璃的厚度在逆光处会有一道亮的反光。这里不去描边（描边会把字整体加粗、小字糊成一团），
   而是从同一张笔画掩码再算一张「内缘环」：距离变换后取 d ∈ (0, ring] 的像素，越靠边越亮，
   环宽按 0.04em 跟着字号走。环图只当伪元素 ::after 的 mask，伪元素自己再被元素的字形 mask
   裁一次，两级 mask 相乘 = 落在笔画内缘的一圈高光。

   亮度分布是一对斜向射光（不是上下渐变）：
     A 在右上角、B 在左下角，两束光各是一条 45° 的渐变线，等值线平行于 A—B 对角线；
     沿这条对角线最亮（两个射光点本身在两端，也是亮区），朝左上角与右下角衰减，
     到那两个角上正好为 0（完全透明）。用归一化坐标 u = (x + y) / 2 表示「在左上↔右下
     这条轴上的位置」，亮度就是 1 - |2u - 1| = 1 - |x + y - 1|：中心对角线为 1，
     左上 / 右下两角为 0，等值线正好是 45° 直线，也就是用户说的「渐变线」。
*/
const EDGE_RING_EM = 0.04;
const EDGE_RING_MIN_PX = 0.8;
const EDGE_RING_MAX_PX = 3.5;
// 光带衰减的幂次：>1 会让光带更窄、方向更明确，1 是纯线性。
const EDGE_BEAM_POW = 1.15;
const EDGE_STYLE_ID = "lgt-edge-style";
const EDGE_READY_ATTR = "data-glass-edge-ready";

// 伪元素样式只注入一次。用 [data-glass-edge-ready] 而不是直接 [data-text-glass] 兜底：
// 环图还没生成时变量是空的，mask-image 一旦失效伪元素会铺满整个盒子变成一块白板。
// 背景给纯白：亮度的起伏全部由环图的 alpha 决定（射光方向写在那张图里），
// 这里再叠一层渐变只会把斜光的方向搅乱。
//
// 两种挂法：
//   line  —— 高光挂在整行元素上，适合没有逐字动画的文字；
//   chars —— 高光下沉到每个字符容器（[data-tg-char]）。逐字淡化（span 上的
//            blur/opacity）是「字在淡入」的主干，行级高光不跟这层滤镜走，就会出现
//            「字还虚着、白边已经实了」。挂到字符上，高光就是字的伪元素，
//            和字共用同一份 filter，一起虚、一起淡。
//            mask 仍是整行那张环图，靠 mask-size/position 取本字那一块窗口；
//            窗口按「布局坐标」算（offsetLeft/offsetTop），所以字身上的
//            translate/scale 会连 mask 一起带走，不会错位。
const ensureEdgeStyle = () => {
  if (typeof document === "undefined") return;
  if (document.getElementById(EDGE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = EDGE_STYLE_ID;
  style.textContent = `
[${EDGE_READY_ATTR}="line"]::after,
[${EDGE_READY_ATTR}="chars"] [data-tg-char]::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: #fff;
  /* 消散进度（--lgt-fx 0..1）也压在这道高光上：白边和字一起淡，不留一圈「还亮着」的轮廓。 */
  opacity: calc(1 - var(--lgt-fx, 0));
  -webkit-mask-image: var(--lgt-edge-mask);
  mask-image: var(--lgt-edge-mask);
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
}
[${EDGE_READY_ATTR}="line"]::after {
  -webkit-mask-size: 100% 100%;
  mask-size: 100% 100%;
  -webkit-mask-position: 0 0;
  mask-position: 0 0;
}
[${EDGE_READY_ATTR}="chars"] [data-tg-char]::after {
  -webkit-mask-size: var(--lgt-edge-w, 100%) var(--lgt-edge-h, 100%);
  mask-size: var(--lgt-edge-w, 100%) var(--lgt-edge-h, 100%);
  -webkit-mask-position: var(--lgt-edge-x, 0) var(--lgt-edge-y, 0);
  mask-position: var(--lgt-edge-x, 0) var(--lgt-edge-y, 0);
}
`;
  document.head.append(style);
};

// 内缘环 PNG：alpha = 边缘衰减（边缘 1 → ring 处 0）× 斜向射光亮度。
// RGB 纯白，颜色交给伪元素，射光的方向与衰减全部烘进 alpha。
const buildEdgeHighlightUrl = (mask: Uint8ClampedArray, bw: number, bh: number, ring: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("[liquidglasstext] 2d canvas context unavailable");
  const img = ctx.createImageData(bw, bh);
  const dist = chamferDistance(mask, bw, bh);
  const data = img.data;
  const spanX = Math.max(1, bw - 1);
  const spanY = Math.max(1, bh - 1);
  for (let y = 0; y < bh; y += 1) {
    const ny = y / spanY;
    for (let x = 0; x < bw; x += 1) {
      const i = y * bw + x;
      const d = dist[i];
      // d=0 是掩码外（距离变换的外侧哨兵），要排除，否则笔画外围会出现一圈虚线。
      if (d <= 0 || d >= ring || d > 1e7) continue;
      const nx = x / spanX;
      // 45° 射光带：A（右上）—B（左下）对角线为 1，左上 / 右下两角为 0。
      const beamRaw = 1 - Math.abs(nx + ny - 1);
      if (beamRaw <= 0) continue;
      const beam = Math.pow(beamRaw, EDGE_BEAM_POW);
      const t = 1 - d / ring;
      const p = i * 4;
      data[p] = 255;
      data[p + 1] = 255;
      data[p + 2] = 255;
      data[p + 3] = Math.round(Math.pow(t, 0.85) * beam * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
};

// 字符容器相对元素的「布局」偏移。用 offsetLeft/offsetTop 而不是 getBoundingClientRect：
// 后者已经含了 transform，而字身上的 translate（错落）/scale（脉冲）不该参与取窗口——
// mask 自己也是 span 的 CSS 属性，会随同一份 transform 一起动，两者天然同步。
const layoutOffsetWithin = (root: HTMLElement, target: HTMLElement) => {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = target;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return node === root ? { x, y } : null;
};

// 挂边缘高光，返回挂到字符级时的字符数（0 = 行级）。
// 有 [data-tg-char] 字符容器就下沉到字符级：高光成为字的伪元素，和字共用 span 上那份
// blur/opacity 滤镜，逐字淡入时白边跟着一起虚、一起淡，不会出现「字还虚着、白边已实」。
// 字符级不可用时（没有标记 / inline 元素 / 算不出偏移）退回整行级。
const applyEdgeHighlight = (
  el: HTMLElement,
  mask: Uint8ClampedArray,
  bw: number,
  bh: number,
  ringMap: number,
  w: number,
  h: number,
) => {
  const chars = Array.from(el.querySelectorAll<HTMLElement>("[data-tg-char]"));
  const offsets: Array<{ node: HTMLElement; x: number; y: number }> = [];
  let charsUsable = chars.length > 0;
  for (const node of chars) {
    // inline 元素的绝对定位伪元素只挂在第一个行内碎片上，取窗口会错位。
    if (getComputedStyle(node).display === "inline") {
      charsUsable = false;
      break;
    }
    const off = layoutOffsetWithin(el, node);
    if (!off) {
      charsUsable = false;
      break;
    }
    offsets.push({ node, ...off });
  }
  el.style.setProperty("--lgt-edge-mask", `url(${buildEdgeHighlightUrl(mask, bw, bh, ringMap)})`);
  if (charsUsable) {
    el.setAttribute(EDGE_READY_ATTR, "chars");
    for (const { node, x, y } of offsets) {
      if (getComputedStyle(node).position === "static") node.style.position = "relative";
      node.style.setProperty("--lgt-edge-w", `${w}px`);
      node.style.setProperty("--lgt-edge-h", `${h}px`);
      node.style.setProperty("--lgt-edge-x", `-${x}px`);
      node.style.setProperty("--lgt-edge-y", `-${y}px`);
    }
    return offsets.length;
  }
  el.setAttribute(EDGE_READY_ATTR, "line");
  return 0;
};

// 文本签名：文字内容变了要重画笔画掩码。useGlass 每次 commit 都会再挂一遍，
// 这里靠签名对比触发 update，不必额外起 MutationObserver。
const textSignature = (el: HTMLElement) => el.innerText || el.textContent || "";

/*
   字形留白（只在 data-glass-fit="1" 的元素上开）

   mask-image 只覆盖元素自己的盒子：字一旦伸出盒子，伸出去的部分就是「掩码外」，会被整块裁掉。
   两种必然伸出盒子的情况：
     - 描边：-webkit-text-stroke 以字形轮廓为中线，外半圈落在字形外面（单词开头的竖笔首当其冲）；
     - 降部：y / p / g / j 的尾巴。行盒高度 = line-height，字体自己的 ascent+descent 往往比它大，
       半行距为负，降部就落到盒子底边以下。
   解决的不是「把字挪回来」（那会改版式），而是让盒子长大到能盖住字形：按真实墨迹算一圈 padding，
   再用等量负 margin 抵消，外面看到的尺寸一点不变，字还在原位。
*/
const applyBoxPad = (el: HTMLElement, left: number, top: number, right: number, bottom: number) => {
  const want: Array<[string, string]> = [
    ["paddingTop", `${top.toFixed(2)}px`],
    ["paddingBottom", `${bottom.toFixed(2)}px`],
    ["paddingLeft", `${left.toFixed(2)}px`],
    ["paddingRight", `${right.toFixed(2)}px`],
    ["marginTop", `${(-top).toFixed(2)}px`],
    ["marginBottom", `${(-bottom).toFixed(2)}px`],
    ["marginLeft", `${(-left).toFixed(2)}px`],
    ["marginRight", `${(-right).toFixed(2)}px`],
  ];
  for (const [prop, value] of want) {
    const style = el.style as unknown as Record<string, string>;
    if (style[prop] !== value) style[prop] = value;
  }
};

let measureCtx: CanvasRenderingContext2D | null = null;
const getMeasureCtx = () => {
  if (!measureCtx) {
    const canvas = document.createElement("canvas");
    measureCtx = canvas.getContext("2d");
  }
  return measureCtx;
};

// 按字体度量 + 这段文字的墨迹范围，算出盒子该补多少边。返回 false 表示没动。
const ensureGlyphBox = (el: HTMLElement) => {
  if (el.dataset.glassFit !== "1") return;
  const ctx = getMeasureCtx();
  if (!ctx) return;
  const cs = getComputedStyle(el);
  const fontPx = parseFloat(cs.fontSize) || 16;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontPx}px ${cs.fontFamily}`;
  const probe = ctx.measureText("Hg");
  const asc = probe.fontBoundingBoxAscent || fontPx * 0.8;
  const desc = probe.fontBoundingBoxDescent || fontPx * 0.2;
  const text = el.textContent ?? "";
  const ink = text.trim() ? ctx.measureText(text) : probe;
  const inkAsc = ink.actualBoundingBoxAscent || asc;
  const inkDesc = ink.actualBoundingBoxDescent || desc;
  const lineHeight = parseFloat(cs.lineHeight) || fontPx * 1.2;
  // 行盒比字体自身矮时半行距为负，字顶/字底都会溢出盒子。
  const halfLeading = (lineHeight - (asc + desc)) / 2;
  const strokeHalf = (parseFloat(cs.getPropertyValue("-webkit-text-stroke-width")) || 0) / 2;
  // 四个方向分别算「墨迹溢出多少」，再加上描边外半圈与半像素余量。
  // 左右还要管字形的外伸（斜体、手写体的 actualBoundingBoxLeft 会大于前进宽度）。
  const advance = ink.width || 0;
  const inkLeft = Math.max(0, ink.actualBoundingBoxLeft || 0);
  const inkRight = Math.max(0, (ink.actualBoundingBoxRight || advance) - advance);
  const left = inkLeft + strokeHalf + 0.5;
  const right = inkRight + strokeHalf + 0.5;
  const top = Math.max(0, inkAsc - (halfLeading + asc)) + strokeHalf + 0.5;
  const bottom = Math.max(0, inkDesc + halfLeading + asc - lineHeight) + strokeHalf + 0.5;
  applyBoxPad(el, left, top, right, bottom);
};

// 把元素文字画到离屏 canvas，取 alpha 通道当笔画掩码。// 坐标全部用元素「布局盒」：offsetWidth/offsetHeight 是未变换的盒子，Range 给的是视口坐标，
// 两者相减再按 elRect/offset 的比例换算回本地 px。元素自身或祖先的 scale 会被这个比例约掉，
// 所以掩码永远落在盒子里正确的位置。
// baseline 用字体度量（探测串 "Hg" 的 fontBoundingBox*，退化到 actualBoundingBox*），
// 不能用逐字符的 actualBoundingBox*——那是字形墨迹边界，'a'/'A'/'g' 各不相同，基线会上下跳。
// 元素本地坐标（CSS px）↔ 视口坐标。
// 玻璃掩码要画在「元素自身的布局盒」里，而 Range 给的字框是视口坐标。以前直接用
// (rect.left - elRect.left) 的比例换算，只在「未旋转、未缩放」时成立：一旋转，Range 的框是
// 字形的外接矩形，两个角根本不是字形的角，字就整体斜着偏出掩码（流光每个词都在转）。
//
// 这里改用 getBoxQuads 拿盒子四个角，反解回本地像素。用四点单应（homography）而不是仿射：
// 祖上有 perspective 或 3D 变换时，盒子投影出来是任意四边形，仿射反解会随位置累积误差，
// 表现为「一部分字偏、另一部分不偏」。四点单应连透视都能精确还原，退化成平行四边形时
// 与仿射完全等价。
//
// 另外 getBoxQuads 与 getBoundingClientRect 的坐标系不保证相同（文档滚动、某些祖先布局），
// 而 Rect 的外接框恒等于四边形外接框，所以用两者之差把四边形平移到 Rect 的坐标系里，
// 这样不论有没有滚动都对得上。
type BoxQuad = {
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  p3: { x: number; y: number };
  p4: { x: number; y: number };
};

const readBoxQuad = (el: HTMLElement): BoxQuad | null => {
  const withQuads = el as unknown as {
    getBoxQuads?: (options?: { box?: string }) => BoxQuad[] | undefined;
  };
  if (typeof withQuads.getBoxQuads !== "function") return null;
  try {
    const quads = withQuads.getBoxQuads({ box: "border" });
    const quad = quads?.[0];
    if (!quad?.p1 || !quad.p2 || !quad.p3 || !quad.p4) return null;
    return quad;
  } catch {
    return null;
  }
};

// 单位方块 (u,v) → 四边形四角的单应矩阵（3×3，行主序）。
const solveSquareHomography = (quad: BoxQuad) => {
  const [x0, y0] = [quad.p1.x, quad.p1.y];
  const [x1, y1] = [quad.p2.x, quad.p2.y];
  const [x2, y2] = [quad.p3.x, quad.p3.y];
  const [x3, y3] = [quad.p4.x, quad.p4.y];
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  let g = 0;
  let h = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < 1e-9) return null;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  return [
    x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
    y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
    g, h, 1,
  ];
};

const invert3x3 = (m: number[]) => {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  return [
    A * inv, -(b * i - c * h) * inv, (b * f - c * e) * inv,
    B * inv, (a * i - c * g) * inv, -(a * f - c * d) * inv,
    C * inv, -(a * h - b * g) * inv, (a * e - b * d) * inv,
  ];
};

// 返回把视口坐标换算成本地 CSS px 的函数，以及本地方向在视口里的缩放比；
// 拿不到盒子四边形（旧浏览器、inline 多片段）时返回 null。
const createViewportToLocal = (el: HTMLElement, w: number, h: number, rect: DOMRect) => {
  const quad = readBoxQuad(el);
  if (!quad || !w || !h) return null;
  // 四边形外接框与 getBoundingClientRect 的差 = 坐标系差异（滚动等），先补掉。
  const minX = Math.min(quad.p1.x, quad.p2.x, quad.p3.x, quad.p4.x);
  const minY = Math.min(quad.p1.y, quad.p2.y, quad.p3.y, quad.p4.y);
  const shiftX = rect.left - minX;
  const shiftY = rect.top - minY;
  const shifted: BoxQuad = {
    p1: { x: quad.p1.x + shiftX, y: quad.p1.y + shiftY },
    p2: { x: quad.p2.x + shiftX, y: quad.p2.y + shiftY },
    p3: { x: quad.p3.x + shiftX, y: quad.p3.y + shiftY },
    p4: { x: quad.p4.x + shiftX, y: quad.p4.y + shiftY },
  };
  const homography = solveSquareHomography(shifted);
  if (!homography) return null;
  const inverse = invert3x3(homography);
  if (!inverse) return null;
  return {
    scaleX: Math.hypot(shifted.p2.x - shifted.p1.x, shifted.p2.y - shifted.p1.y) / w,
    scaleY: Math.hypot(shifted.p4.x - shifted.p1.x, shifted.p4.y - shifted.p1.y) / h,
    toLocal: (x: number, y: number) => {
      const u = inverse[0] * x + inverse[1] * y + inverse[2];
      const v = inverse[3] * x + inverse[4] * y + inverse[5];
      const ww = inverse[6] * x + inverse[7] * y + inverse[8];
      const k = Math.abs(ww) < 1e-9 ? 1 : 1 / ww;
      return { x: u * k * w, y: v * k * h };
    },
  };
};

// 画布 alpha 通道 → 掩码。
const readAlphaMask = (ctx: CanvasRenderingContext2D, bw: number, bh: number) => {
  const img = ctx.getImageData(0, 0, bw, bh);
  const mask = new Uint8ClampedArray(bw * bh);
  for (let i = 0; i < mask.length; i += 1) mask[i] = img.data[i * 4 + 3];
  return mask;
};

// 单段文字的掩码：完全不看 DOM 的变换，直接在本地布局坐标里按 canvas 的字宽排一遍。
// Chromium 没有 getBoxQuads，而 Range 的字框一旦被旋转 / 缩放就只是外接矩形，
// 没法反解（流光每个词都在转，于是「一部分字偏移」）。这里换一条路：
// 元素里只有一段连续文字时，字的横向位置就是「起点 + 前面每个字的推进宽度」，
// 基线由字体度量与 line-height 决定——全是布局量，和 rotate/scale/translate 无关，
// 所以不论词怎么转、怎么放大，掩码都长在字的正上方。
// 借用浏览器自己的排版量一遍文字：在文档里挂一个脱离任何变换的临时元素，
// 用 Range 取每个字的横向起点、用零尺寸 inline-block 取基线。
//
// 为什么不自己用 canvas 排：canvas 的字体度量（fontBoundingBoxAscent 等）和排版引擎
// 用的不一定是同一套，个别字体能差好几像素（表现为「彩色字和玻璃错开」）；
// 逐字 measureText 也没有字偶（kerning）与连字，长单词会越走越偏。
// 让浏览器排一遍，字偶、连字、字距、字体度量全部一致，掩码就永远长在字身上。
type TextRun = { chars: Array<{ ch: string; x: number; w: number }>; baseline: number };

const measureTextRun = (cs: CSSStyleDeclaration, text: string): TextRun | null => {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  const s = probe.style;
  s.position = "fixed";
  s.left = "-100000px";
  s.top = "0";
  s.margin = "0";
  s.padding = "0";
  s.border = "0";
  s.width = "auto";
  s.height = "auto";
  s.whiteSpace = "pre";
  s.visibility = "hidden";
  s.pointerEvents = "none";
  s.contain = "layout style";
  s.fontFamily = cs.fontFamily;
  s.fontSize = cs.fontSize;
  s.fontWeight = cs.fontWeight;
  s.fontStyle = cs.fontStyle;
  s.fontStretch = cs.fontStretch;
  s.fontFeatureSettings = cs.fontFeatureSettings;
  s.fontVariant = cs.fontVariant;
  s.letterSpacing = cs.letterSpacing;
  s.wordSpacing = cs.wordSpacing;
  s.lineHeight = cs.lineHeight;
  s.textRendering = cs.textRendering;
  s.textTransform = cs.textTransform;
  s.direction = cs.direction;
  const textNode = document.createTextNode(text);
  // 空 inline-block 的基线就是它的下外边距边：拿它当基线的量尺。
  const marker = document.createElement("span");
  marker.style.cssText = "display:inline-block;width:0;height:0;overflow:hidden";
  probe.append(textNode, marker);
  document.body.appendChild(probe);
  try {
    const rect = probe.getBoundingClientRect();
    if (!rect.width && !rect.height) return null;
    const baseline = marker.getBoundingClientRect().bottom - rect.top;
    const range = document.createRange();
    const chars: TextRun["chars"] = [];
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (!ch || ch === "\n" || ch === "\r") continue;
      range.setStart(textNode, i);
      range.setEnd(textNode, i + 1);
      const r = range.getBoundingClientRect();
      chars.push({ ch, x: r.left - rect.left, w: r.width });
    }
    return chars.length ? { chars, baseline } : null;
  } finally {
    probe.remove();
  }
};

// 返回 false 表示这个元素不适合这条路（有逐字容器、折了行、没字），交回 Range 路线。
const renderSingleRunMask = (
  ctx: CanvasRenderingContext2D,
  el: HTMLElement,
  cs: CSSStyleDeclaration,
  sx: number,
  sy: number,
  strokePx: number,
): boolean => {
  if (el.querySelector("[data-tg-char]")) return false;
  if (el.getClientRects().length !== 1) return false;
  const text = el.textContent ?? "";
  if (!text.trim()) return false;
  const run = measureTextRun(cs, text);
  if (!run) return false;

  const padTop = parseFloat(cs.paddingTop) || 0;
  const padLeft = parseFloat(cs.paddingLeft) || 0;
  // 位置已经由浏览器给全了（含字距），canvas 再叠一层字距就会数错，这里归零。
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  }
  const baseline = (padTop + run.baseline) * sy;
  for (const { ch, x } of run.chars) {
    const px = (padLeft + x) * sx;
    ctx.fillText(ch, px, baseline);
    if (strokePx > 0) ctx.strokeText(ch, px, baseline);
  }
  return true;
};

const renderTextMask = (
  el: HTMLElement,
  w: number,
  h: number,
  bw: number,
  bh: number,
): Uint8ClampedArray => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("[liquidglasstext] 2d canvas context unavailable");
  const cs = getComputedStyle(el);
  const sx = bw / w;
  const sy = bh / h;
  const cssFontPx = parseFloat(cs.fontSize) || 16;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cssFontPx * sy}px ${cs.fontFamily}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff";
  // -webkit-text-stroke 的线宽（CSS px）。0 表示没描边，掩码只用填充。
  const strokeCss = parseFloat(cs.getPropertyValue("-webkit-text-stroke-width")) || 0;
  const strokePx = strokeCss * sy;
  if (strokePx > 0) {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = strokePx;
  }
  const letterSpacing = parseFloat(cs.letterSpacing);
  if (Number.isFinite(letterSpacing) && "letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing * sy}px`;
  }
  const elRect = el.getBoundingClientRect();
  const rx = elRect.width ? w / elRect.width : 1;
  const ry = elRect.height ? h / elRect.height : 1;
  // 有盒子四边形就按「反解回本地坐标」画字：旋转 / 缩放 / 位移全都跟着显示树走。
  const mapping = createViewportToLocal(el, w, h, elRect);
  ctx.textAlign = mapping ? "center" : "left";
  // 逐个字居中的画法要关掉 canvas 的字距：字距已经由 Range 给的框位置体现，重复加会偏。
  if (mapping && "letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  }
  const probe = ctx.measureText("Hg");
  const probeMetrics = probe as TextMetrics & {
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
  const ascent = probeMetrics.fontBoundingBoxAscent
    || probe.actualBoundingBoxAscent
    || cssFontPx * sy * 0.8;
  const descent = probeMetrics.fontBoundingBoxDescent
    || probe.actualBoundingBoxDescent
    || cssFontPx * sy * 0.2;
  // 没有盒子四边形（Chromium）时，靠浏览器自己的排版量出每个字的位置再画。
  if (!mapping && renderSingleRunMask(ctx, el, cs, sx, sy, strokePx)) {
    return readAlphaMask(ctx, bw, bh);
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (!ch || ch === "\n" || ch === "\r" || ch === "\t") continue;
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      if (mapping) {
        // 字框中心反解回本地像素：旋转后的外接框中心就是字框中心，这个点在旋转 / 缩放下都准。
        // 基线只由字体度量决定（行盒里上下留白对称），不再依赖被旋转撑大的框高。
        const local = mapping.toLocal(rect.left + rect.width / 2, rect.top + rect.height / 2);
        // 字框宽 = 字宽 + 字距（实测），中心因此比字形正中心偏右半个「多出来的宽」。
        // 不写死字距：量一次这个字的推进宽度，把框宽超出的部分对半分掉，
        // 「框里含尾随字距」和「不含」两种情况就都落在字形中心上（中英文、inline-block 都适用）。
        const advanceLocal = ctx.measureText(ch).width / sy;
        const rectLocalW = rect.width / Math.max(mapping.scaleX, 1e-6);
        const centerX = local.x - (rectLocalW - advanceLocal) / 2;
        const x = centerX * sx;
        const baseline = local.y * sy + (ascent - descent) / 2;
        ctx.fillText(ch, x, baseline);
        if (strokePx > 0) ctx.strokeText(ch, x, baseline);
        continue;
      }
      const localX = (rect.left - elRect.left) * rx;
      const localTop = (rect.top - elRect.top) * ry;
      // Range 的框是「行内盒」：基线 = 框顶 + 半行距 + ascent。
      // 逐字算，所以逐字的上/下错落（倾诉的 tilt 行）也能落在正确位置。
      const boxH = rect.height * ry;
      const baseline = (localTop + Math.max(0, (boxH - (ascent / sy + descent / sy)) / 2)) * sy + ascent;
      ctx.fillText(ch, localX * sx, baseline);
      // 文字带 -webkit-text-stroke 时，掩码也要按同样的线宽描一遍：
      // 否则 CSS 描边只露出被 mask 裁剩的内侧半圈，看起来比设定的细一半。
      if (strokePx > 0) ctx.strokeText(ch, localX * sx, baseline);
    }
  }
  const img = ctx.getImageData(0, 0, bw, bh);
  const mask = new Uint8ClampedArray(bw * bh);
  for (let i = 0; i < mask.length; i += 1) mask[i] = img.data[i * 4 + 3];
  return mask;
};

// 笔画掩码转 PNG（白色 RGB + alpha = 覆盖率）。这张图既当 CSS mask-image，
// 也决定折射带落在哪——它就是「字形」本身。
const buildGlyphMaskUrl = (mask: Uint8ClampedArray, bw: number, bh: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("[liquidglasstext] 2d canvas context unavailable");
  const img = ctx.createImageData(bw, bh);
  for (let i = 0; i < mask.length; i += 1) {
    const p = i * 4;
    img.data[p] = 255;
    img.data[p + 1] = 255;
    img.data[p + 2] = 255;
    img.data[p + 3] = mask[i];
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
};

// 两步 chamfer 距离变换：掩码内（alpha>127）的像素存到最近掩码外像素的近似欧氏距离，
// 掩码外为 0。O(w·h)。距离场梯度指向笔画内部，正好当折射方向的法线。
const chamferDistance = (mask: Uint8ClampedArray, bw: number, bh: number): Float32Array => {
  const INF = 1e8;
  const dist = new Float32Array(bw * bh);
  for (let i = 0; i < dist.length; i += 1) dist[i] = mask[i] > 127 ? INF : 0;
  const d1 = 1;
  const d2 = Math.SQRT2;
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const i = y * bw + x;
      if (dist[i] === 0) continue;
      let m = dist[i];
      if (x > 0) m = Math.min(m, dist[i - 1] + d1);
      if (y > 0) m = Math.min(m, dist[i - bw] + d1);
      if (x > 0 && y > 0) m = Math.min(m, dist[i - bw - 1] + d2);
      if (x < bw - 1 && y > 0) m = Math.min(m, dist[i - bw + 1] + d2);
      dist[i] = m;
    }
  }
  for (let y = bh - 1; y >= 0; y -= 1) {
    for (let x = bw - 1; x >= 0; x -= 1) {
      const i = y * bw + x;
      if (dist[i] === 0) continue;
      let m = dist[i];
      if (x < bw - 1) m = Math.min(m, dist[i + 1] + d1);
      if (y < bh - 1) m = Math.min(m, dist[i + bw] + d1);
      if (x < bw - 1 && y < bh - 1) m = Math.min(m, dist[i + bw + 1] + d2);
      if (x > 0 && y < bh - 1) m = Math.min(m, dist[i + bw - 1] + d2);
      dist[i] = m;
    }
  }
  return dist;
};

// 把高分辨率掩码按 box 平均缩到位移图尺寸：位移场只需要笔画内外的粗糙轮廓，
// 用平均值而不是最近邻，边缘的覆盖率才不会在缩小时跳变（跳变会让折射出现台阶）。
const downsampleMask = (
  mask: Uint8ClampedArray,
  mw: number,
  mh: number,
  dw: number,
  dh: number,
) => {
  if (mw === dw && mh === dh) return mask;
  const out = new Uint8ClampedArray(dw * dh);
  const sx = mw / dw;
  const sy = mh / dh;
  for (let y = 0; y < dh; y += 1) {
    const y0 = Math.floor(y * sy);
    const y1 = Math.min(mh, Math.max(y0 + 1, Math.ceil((y + 1) * sy)));
    for (let x = 0; x < dw; x += 1) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.min(mw, Math.max(x0 + 1, Math.ceil((x + 1) * sx)));
      let sum = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy += 1) {
        const row = yy * mw;
        for (let xx = x0; xx < x1; xx += 1) {
          sum += mask[row + xx];
          n += 1;
        }
      }
      out[y * dw + x] = n ? sum / n : 0;
    }
  }
  return out;
};

// 取样深度 = 折射面距离 × 这个倍数：折射带里显示的是 [bezel, bezel×N] 这段内容压扁后的样子。
// 比矩形玻璃的 5 小，是因为笔画比元素窄得多，取太深会翻过笔画中线出现镜像折线。
const TEXT_REFRACT_DEPTH = 3;

/**
 * 新折射逻辑的位移量（元素 px）：给定某笔画像素到边缘的距离 t，返回沿笔画内法线该取多远的内容。
 * t=0（边缘）取到最深的 depth，t=bezel（带内边界）回到 bezel 本身、位移收 0；中间按 gamma 压扁。
 * 抽成纯函数是为单测钉住「边缘深、内边界归零、单调不翻转」这三条对外承诺。
 */
export const resolveTextRefraction = (
  t: number, // 到笔画边缘的距离（元素 px），调用方已钳到 [0, bezel]
  bezel: number, // 折射面距离（元素 px）
  depth: number, // 取样深度（元素 px），>= bezel
  gamma: number,
  intensity: number, // 折射强度（= 单元素 strength × 全局 strength）
) => {
  const m = Math.pow(1 - clamp(t / bezel, 0, 1), gamma);
  const s = bezel + (depth - bezel) * m;
  return (s - t) * intensity;
};
// 位移图：与 liquidglass.ts 的 buildDisplacementMap 同一套「取样距离压扁」的新折射逻辑。
// 位移不再写成「幅度 m·strength·bezel」，而是「取样距离 s − 当前到笔画边缘距离 t」：
//   t = 到笔画边缘的距离（钳到 bezel），m = 边缘系数（边缘 1、带内边界 0）
//   s = bezel + (s0 − bezel)·m —— 边缘处取到 s0（更深的内容），到带内边界平滑回到 bezel；
//   disp = (s − t)·strength —— 折射带里显示 [bezel, s0] 压扁后的样子，到带内边界收 0，不会翻转。
// 方向取距离场梯度（指向笔画内部），等效矩形玻璃「沿法线反方向往里取样」：笔画直段梯度纯垂直/水平，
// 拐角处梯度天然斜向 —— 正是「顶点斜向、其余垂直」。
const buildTextDisplacementMap = (
  w: number,
  h: number,
  bw: number,
  bh: number,
  mask: Uint8ClampedArray,
  bezel: number,
  gamma: number,
  strength: number,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("[liquidglasstext] 2d canvas context unavailable");
  const img = ctx.createImageData(bw, bh);
  const raw = new Float32Array(bw * bh * 2);
  const dist = chamferDistance(mask, bw, bh);
  const k = strength * global.strength;
  const stepX = w / bw;
  // 距离场在地图像素坐标系，bezel 是元素 px，换算到地图像素。
  const bezelMap = Math.max(0.5, bezel / Math.max(stepX, 0.0001));
  // 取样深度的上限：笔画中线。先量出全图最粗笔画的半宽（距离场峰值），
  // 取样越过它会翻到笔画另一侧、在字脊上出现镜像折线；这里按峰值封顶，整张图只算一次。
  let strokeHalf = 1;
  for (let i = 0; i < dist.length; i += 1) {
    const v = dist[i];
    if (v < 1e7 && v > strokeHalf) strokeHalf = v;
  }
  const depthMap = Math.max(bezelMap, Math.min(bezelMap * TEXT_REFRACT_DEPTH, strokeHalf));
  let maxD = 0.0001;
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const i = y * bw + x;
      const d = dist[i];
      let rx = 0;
      let ry = 0;
      if (d > 0 && d < 1e7) {
        // t = 当前像素到笔画边缘的距离（元素 px），钳到折射带内。
        const tPx = Math.min(d * stepX, bezel);
        const disp = resolveTextRefraction(tPx, bezel, depthMap * stepX, gamma, k);
        const xl = x > 0 ? dist[i - 1] : d;
        const xr = x < bw - 1 ? dist[i + 1] : d;
        const yu = y > 0 ? dist[i - bw] : d;
        const yd = y < bh - 1 ? dist[i + bw] : d;
        const gx = xr - xl;
        const gy = yd - yu;
        const gl = Math.hypot(gx, gy) || 1;
        rx = (gx / gl) * disp;
        ry = (gy / gl) * disp;
      }
      const p = i * 2;
      raw[p] = rx;
      raw[p + 1] = ry;
      maxD = Math.max(maxD, Math.abs(rx), Math.abs(ry));
    }
  }
  // feDisplacementMap 的位移量 = (通道值 - 0.5) * scale；按最大位移定 scale，避免削顶。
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

// 每元素覆盖解析：与 liquidglass.ts 同规则，gamma 单元素覆盖不设上限（只要求正数）。
const parseGlassOverride = (raw: string | undefined, key: keyof LiquidGlassParams) => {
  if (raw === undefined) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return null;
  if (key === "gamma") {
    if (!LIQUID_GLASS_DISTORTION_SUPPORTED) return LIQUID_GLASS_DEFAULTS.gamma;
    return parsed > 0 ? parsed : null;
  }
  return clampLiquidGlassParam(key, parsed);
};

// bend 支持 em（"0.2em"）：字号随 clamp()/整体缩放变时，折射带宽要跟着笔画宽度走。
// 写死 px 会让小字被折射带吃满、大字只剩一圈细边。
const parseGlassBendEm = (raw: string | undefined) => {
  if (raw === undefined || !/^\s*[\d.]+em\s*$/.test(raw)) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return clamp(parsed, 0.01, 4);
};

// 边缘高光强度：data-glass-edge 是乘数，0 关掉，1 为默认。
const parseGlassEdge = (raw: string | undefined) => {
  if (raw === undefined) return 1;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return 1;
  return clamp(parsed, 0, 3);
};

// 折射面距离（元素 px）：em 覆盖优先（跟着字号走，逐元素精细控制），其次 data-glass-bend 的 px，
// 最后才是全局「文字粗度（字号）÷ textBendDivisor」——设置面板那条滑杆调的就是这个分母。
const resolveBend = (g: { el: HTMLElement; bendEm: number | null; bendOverride: number | null }) => {
  const fontPx = parseFloat(getComputedStyle(g.el).fontSize) || 16;
  if (g.bendEm !== null) return g.bendEm * fontPx;
  return g.bendOverride ?? fontPx / global.textBendDivisor;
};

export type TextGlass = {
  el: HTMLElement;
  filter: SVGFilterElement | null;
  feImage: SVGFEImageElement | null;
  feDisp: SVGFEDisplacementMapElement | null;
  id: string;
  strength: number;
  blurOverride: number | null;
  satOverride: number | null;
  bendOverride: number | null;
  bendEm: number | null;
  gammaOverride: number | null;
  edgeScale: number;
  /** 消散进度 0..1：0 = 自带参数，1 = saturate(100%) 且 blur(0)（玻璃化回背景本色）。 */
  fx: number;
  /** 消散期间把 backdrop 的雾面模糊整段关掉（视觉模糊改由元素自身的 filter 承担）。 */
  blurOff: boolean;
  /** 高光挂到字符级时的字符数；0 = 行级。用来发现「字被换了一批」需要重挂。 */
  charCount: number;
  textSig: string;
  builtW: number;
  builtH: number;
  builtKey: string;
  builtAt: number;
  rebuildTimer: number;
  rebuild(): void;
  scheduleRebuild(): void;
  update(): void;
  /** 按 fx 重算 backdrop-filter（saturate → blur → url(#id)），不重画掩码。 */
  applyBackdrop(): void;
  /** 消散进度 0..1：saturate 收到 100%、blur 收到 0，逐帧调用即可。 */
  setFx(v: number): void;
  /** 消散开始 / 结束时切换：true 时 backdrop 里不再带 blur，背景不再发雾。 */
  setBlurOff(v: boolean): void;
};
// 同一元素只建一次：useGlass 每次 commit 都重挂，去重避免 backdrop-filter 的 id 反复换导致频闪。
const glasses = new WeakMap<HTMLElement, TextGlass>();

// 给外部（比如歌词消散动画）拿已挂好的实例：拿不到就现挂一个。
export const getTextGlass = (el: HTMLElement): TextGlass | null => glasses.get(el) ?? null;

const setMask = (el: HTMLElement, url: string) => {
  el.style.setProperty("-webkit-mask-image", `url(${url})`);
  el.style.setProperty("mask-image", `url(${url})`);
  el.style.setProperty("-webkit-mask-size", "100% 100%");
  el.style.setProperty("mask-size", "100% 100%");
  el.style.setProperty("-webkit-mask-repeat", "no-repeat");
  el.style.setProperty("mask-repeat", "no-repeat");
  el.style.setProperty("-webkit-mask-position", "0 0");
  el.style.setProperty("mask-position", "0 0");
};

// 给带 data-text-glass 的元素挂文字玻璃（幂等）。
export const makeTextGlass = (el: HTMLElement) => {
  const existing = glasses.get(el);
  if (existing) {
    const sig = textSignature(el);
    if (sig !== existing.textSig) {
      existing.textSig = sig;
      existing.update();
    }
    // 元素级覆盖（如琉璃面板的「文字背景模糊度」写回 data-glass-blur）由 React 更新属性，
    // 滑杆拖动时元素早已挂载：这里补读一次，变了就只重算 backdrop-filter，不重画掩码。
    const nextBlur = parseGlassOverride(el.dataset.glassBlur, "blur");
    if (nextBlur !== existing.blurOverride) {
      existing.blurOverride = nextBlur;
      existing.applyBackdrop();
    }
    return existing;
  }
  if (LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE) return null;
  const id = "lgt-" + uid++;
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
    feDisp.setAttribute("scale", "0");
    filter.append(feImage, feDisp);
    defs.appendChild(filter);
  }

  const g: TextGlass = {
    el,
    filter,
    feImage,
    feDisp,
    id,
    strength: parseFloat(el.dataset.strength || "0.5"),
    blurOverride: parseGlassOverride(el.dataset.glassBlur, "blur"),
    satOverride: parseGlassOverride(el.dataset.glassSat, "sat"),
    bendOverride: parseGlassOverride(el.dataset.glassBend, "bend"),
    bendEm: parseGlassBendEm(el.dataset.glassBend),
    gammaOverride: parseGlassOverride(el.dataset.glassGamma, "gamma"),
    edgeScale: parseGlassEdge(el.dataset.glassEdge),
    fx: 0,
    blurOff: false,
    charCount: 0,
    textSig: textSignature(el),
    builtW: 0,
    builtH: 0,
    builtKey: "",
    builtAt: 0,
    rebuildTimer: 0,
    // 在元素布局盒上画笔画掩码，重建位移图。掩码与盒子一一对应，所以滤镜永远和字形重合。
    rebuild() {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      const { filter: curFilter, feImage: curFeImage, feDisp: curFeDisp } = this;
      if (!curFilter || !curFeImage || !curFeDisp) return;
      const effStrength = this.strength * (global.strength || 1);
      const effBend = resolveBend(this);
      const effGamma = this.gammaOverride ?? global.gamma;
      // 掩码与位移图分开定尺寸：掩码要够清晰（长边 2048），位移图只求平滑（512）。
      const maskK = Math.min(MASK_SUPERSAMPLE, MAX_MASK_DIM / Math.max(w, h));
      const mw = Math.max(1, Math.round(w * maskK));
      const mh = Math.max(1, Math.round(h * maskK));
      const dispK = Math.min(MASK_SUPERSAMPLE, MAX_DISPLACE_DIM / Math.max(w, h));
      const dw = Math.max(1, Math.round(w * dispK));
      const dh = Math.max(1, Math.round(h * dispK));

      curFilter.setAttribute("x", "0");
      curFilter.setAttribute("y", "0");
      curFilter.setAttribute("width", String(w));
      curFilter.setAttribute("height", String(h));
      curFeImage.setAttribute("x", "0");
      curFeImage.setAttribute("y", "0");
      curFeImage.setAttribute("width", String(w));
      curFeImage.setAttribute("height", String(h));

      const mask = renderTextMask(el, w, h, mw, mh);
      setMask(el, buildGlyphMaskUrl(mask, mw, mh));

      // 边缘高光：伪元素铺满盒子，自己 mask 成「内缘环」，再被字形 mask 裁一次，
      // 两级相乘 = 笔画内缘那一圈亮边。环宽按 em 走，字号变了高光也跟着粗细。
      const cs = getComputedStyle(el);
      // inline 元素的绝对定位伪元素只挂在第一个行内碎片上，错位比没有高光更难看，直接跳过。
      if (this.edgeScale > 0 && cs.display !== "inline") {
        if (cs.position === "static") el.style.position = "relative";
        const fontPx = parseFloat(cs.fontSize) || 16;
        const ringCss = clamp(fontPx * EDGE_RING_EM, EDGE_RING_MIN_PX, EDGE_RING_MAX_PX) * this.edgeScale;
        ensureEdgeStyle();
        this.charCount = applyEdgeHighlight(el, mask, mw, mh, Math.max(0.7, ringCss * maskK), w, h);
      } else {
        el.style.removeProperty("--lgt-edge-mask");
        el.removeAttribute(EDGE_READY_ATTR);
        this.charCount = 0;
      }

      if (effBend > 0 && effStrength > 0) {
        const bezel = Math.min(effBend, Math.min(w, h) / 2);
        // 位移图从掩码下采样，省一次逐字 Range 重绘；它的距离场在 512 尺度上做就够。
        const dispMask = downsampleMask(mask, mw, mh, dw, dh);
        const { url, scale } = buildTextDisplacementMap(w, h, dw, dh, dispMask, bezel, effGamma, this.strength);
        curFeImage.setAttribute("href", url);
        curFeDisp.setAttribute("scale", scale.toFixed(2));
      } else {
        curFeDisp.setAttribute("scale", "0");
      }

      this.builtW = w;
      this.builtH = h;
      this.builtKey = `${w}x${h}|${this.strength}|${global.strength}|${effBend}|${effGamma}|${this.edgeScale}|${this.textSig}`;
      this.builtAt = performance.now();
    },
    // 长宽变化的节流入口：窗口内只排一次尾补；首图不节流。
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
    // backdrop-filter 的唯一出口：饱和度、雾面模糊、折射三段拼在一起写。
    // fx 是消散进度——饱和度从元素自带值线性收到 100%（颜色回到背景本色），
    // 模糊从自带值线性收到 0，折射（url）始终保留到最后，
    // 所以「消散」时玻璃是一路褪成一块平平的透明，而不是突然变灰或突然糊掉。
    applyBackdrop() {
      const baseSat = this.satOverride ?? global.sat;
      const sat = baseSat + (100 - baseSat) * this.fx;
      // 雾面模糊：以前这里只写了 saturate + 位移，global.blur（以及 data-glass-blur）
      // 完全没用上，所以面板拖「模糊」对文字玻璃毫无反应。和矩形玻璃一样挂在
      // backdrop-filter 上——它只作用于「被 mask 裁出来的字形」，容器其余区域不受影响。
      // 顺序与 liquidglass.ts 对齐：saturate → blur → 位移折射。
      // 消散期间（blurOff + fx）把这段整段撤掉：背景不再发雾，模糊只由元素自身的
      // filter 表达（那样糊的是这块玻璃的合成结果，不是它背后采到的画面）。
      const baseBlur = this.blurOff ? 0 : (this.blurOverride ?? global.blur);
      const blur = baseBlur * (1 - this.fx);
      const parts: string[] = [];
      parts.push(`saturate(${sat.toFixed(2)}%)`);
      if (blur > 0.01) parts.push(`blur(${blur.toFixed(2)}px)`);
      if (this.filter) parts.push(`url(#${this.id})`);
      // 玻璃自己也要淡：filter: opacity() 只作用在元素的合成结果上，某些内核里
      // backdrop-filter 采到的那层不跟着走（表现为「字淡没了、玻璃还挂在那儿」）。
      // 所以在 backdrop-filter 里也插一段 opacity()，让被 mask 裁出来的那块玻璃同步收到 0；
      // 放在折射之后，折射图本身不被提前削弱。
      if (this.fx > 0 && BACKDROP_OPACITY_SUPPORTED) parts.push(`opacity(${(1 - this.fx).toFixed(3)})`);
      const backdrop = parts.join(" ");
      el.style.backdropFilter = backdrop;
      el.style.setProperty("-webkit-backdrop-filter", backdrop);
      // 边缘高光（伪元素）读这个变量：消散时白边跟着一起淡。
      el.style.setProperty("--lgt-fx", this.fx.toFixed(3));
    },
    setFx(v: number) {
      const next = clamp(v, 0, 1);
      if (next === this.fx) return;
      this.fx = next;
      this.applyBackdrop();
    },
    setBlurOff(v: boolean) {
      if (v === this.blurOff) return;
      this.blurOff = v;
      this.applyBackdrop();
    },
    update() {
      // 先补字形留白：盒子长大后 w/h 才包含描边外半圈和降部，
      // 否则下面画出来的掩码会在盒子边界上把字切掉。改完盒子会触发一次 ResizeObserver，
      // 下一轮拿到的是补齐后的尺寸，第二轮起就稳定了。
      ensureGlyphBox(el);
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      this.applyBackdrop();

      // 字符级的 mask 窗口是逐字写到 span 上的：换了一批字（同一个盒子、不同节点）时
      // 新节点上没有变量，高光会整片消失，这里按字符数发现并重建。
      if (
        el.getAttribute(EDGE_READY_ATTR) === "chars"
        && el.querySelectorAll("[data-tg-char]").length !== this.charCount
      ) {
        this.rebuild();
        return;
      }

      const effBend = resolveBend(this);
      const effGamma = this.gammaOverride ?? global.gamma;
      const key = `${w}x${h}|${this.strength}|${global.strength}|${effBend}|${effGamma}|${this.edgeScale}|${this.textSig}`;
      if (key === this.builtKey) return;
      if (w !== this.builtW || h !== this.builtH) this.scheduleRebuild();
      else this.rebuild();
    },
  };
  new ResizeObserver(() => g.update()).observe(el);
  glasses.set(el, g);
  g.update();
  return g;
};

// 设置变更后重刷所有已挂文字玻璃：rAF 合并拖滑杆的一帧多次更新。
let refreshQueued = false;
const refreshAllTextGlasses = () => {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    document
      .querySelectorAll<HTMLElement>("[data-text-glass]")
      .forEach((el) => glasses.get(el)?.update());
  });
};

// 设置面板 / 外观导入改了参数时，由 liquidglass.ts 的 applyLiquidGlassParams 转调这里。
export const applyLiquidGlassParams = (next: Partial<LiquidGlassParams>) => {
  if (next.strength !== undefined) global.strength = clampLiquidGlassParam("strength", next.strength);
  if (next.blur !== undefined) global.blur = clampLiquidGlassParam("blur", next.blur);
  if (next.sat !== undefined) global.sat = clampLiquidGlassParam("sat", next.sat);
  if (next.bend !== undefined) global.bend = clampLiquidGlassParam("bend", next.bend);
  if (next.gamma !== undefined) global.gamma = clampLiquidGlassParam("gamma", next.gamma);
  if (next.textBendDivisor !== undefined) global.textBendDivisor = clampLiquidGlassParam("textBendDivisor", next.textBendDivisor);
  refreshAllTextGlasses();
};
