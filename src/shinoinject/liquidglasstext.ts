import { isApplePlatform, isChromiumRenderer, isWindowsPlatform } from "@/utils/platform";
/*
   文字流体玻璃
   基于 liquidglass.ts 改写：位移图不再由圆角矩形 SDF 生成，而是先把元素的文字画到离屏 canvas 上，
   用距离变换求每个笔画像素到笔画边缘的距离，折射带从笔画边缘向内延伸 bend 像素。
   触发标签：data-text-glass；data-glass-* 参数（strength / blur / sat / bend / gamma / len）全部兼容。
*/
let uid = 0;
const SVGNS = "http://www.w3.org/2000/svg";
// 默认参数与 liquidglass.ts 保持一致；设置面板改动时由 applyLiquidGlassParams 同步进来。
const global = { strength: 2.5, blur: 2.5, sat: 180, bend: 15, gamma: 2 };
export type LiquidGlassParams = typeof global;
export const LIQUID_GLASS_DEFAULTS: LiquidGlassParams = { ...global };
// 与 liquidglass.ts 同样的平台判断：位移图只有 Chromium（Windows 全量 / Apple 上的 Chromium）画得了。
export const LIQUID_GLASS_DISTORTION_SUPPORTED =
    isWindowsPlatform || (isApplePlatform && isChromiumRenderer());
export const LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE =
    typeof window !== "undefined" && localStorage.getItem("gpu_preference") === "low-power";
export const LIQUID_GLASS_STORAGE_KEYS = {
  strength: "liquidglass_strength",
  blur: "liquidglass_blur",
  sat: "liquidglass_sat",
  bend: "liquidglass_bend",
  gamma: "liquidglass_gamma",
} as const;
export const LIQUID_GLASS_PARAM_BOUNDS: Record<keyof LiquidGlassParams, { min: number; max: number }> = {
  strength: { min: 0, max: 6 },
  blur: { min: 0, max: 40 },
  sat: { min: 100, max: 300 },
  bend: { min: 0, max: 300 },
  gamma: { min: 1, max: 3 },
};
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
export const clampLiquidGlassParam = <K extends keyof LiquidGlassParams>(key: K, value: number) => {
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "strength") return LIQUID_GLASS_DEFAULTS.strength;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "sat") return 1;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "bend") return LIQUID_GLASS_DEFAULTS.bend;
  if (!LIQUID_GLASS_DISTORTION_SUPPORTED && key === "gamma") return LIQUID_GLASS_DEFAULTS.gamma;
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

// 位移图分辨率长边封顶、重建节流窗口、放大镜量程：与 liquidglass.ts 一致。
const MAX_DISPLACE_DIM = 512;
const REBUILD_GAP = 64;
const GLASS_LEN_MIN = 0.2;
const GLASS_LEN_MAX = 4;

// 文本签名：文字内容变了要重画笔画掩码。useGlass 每次 commit 都会再挂一遍，
// 这里靠签名对比触发 update，不必额外起 MutationObserver。
const textSignature = (el: HTMLElement) => el.innerText || el.textContent || "";

// 把元素文字画到离屏 canvas，取 alpha 通道当笔画掩码。
// 关键：位置不能靠「字号 / 行高 / text-align / 内边距」在 canvas 里重排一遍文字——
// 那套简化排版和浏览器真实排版不一致（flex 居中、letter-spacing、字体回退、<br> 都会偏），
// 掩码和 DOM 字错开，表现就是玻璃整块偏到左下角。这里用 Range 逐字符取真实布局矩形，
// 逐字画回掩码，保证掩码与文字像素级对齐。矩形是视口坐标，先换算回元素本地 px
// （offsetWidth 是布局尺寸，getBoundingClientRect 含 transform），再降到地图像素。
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
  const fontSize = parseFloat(cs.fontSize) || 16;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${fontSize * sy}px ${cs.fontFamily}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  const elRect = el.getBoundingClientRect();
  const rx = elRect.width ? w / elRect.width : 1;
  const ry = elRect.height ? h / elRect.height : 1;
  // baseline 必须用「字体」的 ascent/descent，不能用逐字符的 actualBoundingBox*：
  // 后者是实际字形的墨迹边界，'a'/'A'/'g' 各不相同，逐字算 baseline 会上下跳动，
  // 表现就是文字垂直不对齐。用同一个探测串取一次字体度量，所有字符共用同一条基线。
  const probe = ctx.measureText("Hg");
  const probeMetrics = probe as TextMetrics & {
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
  const ascent = probeMetrics.fontBoundingBoxAscent
    || probe.actualBoundingBoxAscent
    || fontSize * sy * 0.8;
  const descent = probeMetrics.fontBoundingBoxDescent
    || probe.actualBoundingBoxDescent
    || fontSize * sy * 0.2;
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
      const localX = (rect.left - elRect.left) * rx;
      const localTop = (rect.top - elRect.top) * ry;
      const boxH = rect.height * ry * sy;
      const baseline = localTop * sy + Math.max(0, (boxH - (ascent + descent)) / 2) + ascent;
      ctx.fillText(ch, localX * sx, baseline);
    }
  }
  const img = ctx.getImageData(0, 0, bw, bh);
  const mask = new Uint8ClampedArray(bw * bh);
  for (let i = 0; i < mask.length; i += 1) mask[i] = img.data[i * 4 + 3];
  return mask;
};

// 笔画掩码转 PNG：白色 RGB + alpha = 覆盖率。给 SVG filter 的 feImage 做 operator="in" 裁切，
// 让 saturate 只落在文字笔画上，容器其余区域保持原背景。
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
// 掩码外为 0。O(w·h)，512 长边的图上跑得动。距离场梯度指向笔画内部，正好当折射方向的法线。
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

// 文字玻璃的位移图：折射带 = 笔画边缘向内 bezel px，边缘系数随距离线性从 1 降到 0，再按 gamma 取指数。
// 位移方向取距离场的梯度（指向笔画内部），等效于矩形玻璃里「朝中心取样」的透镜效果。
// zoom / lens 仍按元素中心做整体缩放，与 liquidglass.ts 的语义一致。
const buildTextDisplacementMap = (
  w: number,
  h: number,
  bw: number,
  bh: number,
  mask: Uint8ClampedArray,
  bezel: number,
  gamma: number,
  strength: number,
  zoom: number,
  lens: number,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("[liquidglasstext] 2d canvas context unavailable");
  const img = ctx.createImageData(bw, bh);
  const raw = new Float32Array(bw * bh * 2);
  const dist = chamferDistance(mask, bw, bh);
  const hw = w / 2;
  const hh = h / 2;
  const k = strength * global.strength;
  const lensK = lens === 1 ? 0 : 1 / lens - 1;
  const stepX = w / bw;
  const stepY = h / bh;
  // 距离场在地图像素坐标系，bezel 是元素 px，换算到地图像素。
  const bezelMap = Math.max(0.5, bezel / stepX);
  let maxD = 0.0001;
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const i = y * bw + x;
      const cx = (x + 0.5) * stepX - hw;
      const cy = (y + 0.5) * stepY - hh;
      const d = dist[i];
      let rx = 0;
      let ry = 0;
      if (d > 0 && d < 1e7) {
        // 只在笔画内部折射：d=0（边缘）最强，d=bezelMap 处归零。
        const e = clamp(1 - d / bezelMap, 0, 1);
        const m = Math.pow(e, gamma);
        const xl = x > 0 ? dist[i - 1] : d;
        const xr = x < bw - 1 ? dist[i + 1] : d;
        const yu = y > 0 ? dist[i - bw] : d;
        const yd = y < bh - 1 ? dist[i + bw] : d;
        const gx = xr - xl;
        const gy = yd - yu;
        const gl = Math.hypot(gx, gy) || 1;
        rx = (gx / gl) * m * k * bezel;
        ry = (gy / gl) * m * k * bezel;
      }
      const dx = rx - cx * zoom + cx * lensK;
      const dy = ry - cy * zoom + cy * lensK;
      const p = i * 2;
      raw[p] = dx;
      raw[p + 1] = dy;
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

const parseGlassLen = (raw: string | undefined) => {
  if (raw === undefined) return null;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return clamp(parsed, GLASS_LEN_MIN, GLASS_LEN_MAX);
};

type TextGlass = {
  el: HTMLElement;
  filter: SVGFilterElement | null;
  feImage: SVGFEImageElement | null;
  feDisp: SVGFEDisplacementMapElement | null;
  feSat: SVGFEColorMatrixElement | null;
  feMask: SVGFEImageElement | null;
  id: string;
  strength: number;
  zoom: number;
  blurOverride: number | null;
  strengthOverride: number | null;
  satOverride: number | null;
  bendOverride: number | null;
  gammaOverride: number | null;
  lenOverride: number | null;
  textSig: string;
  builtW: number;
  builtH: number;
  builtKey: string;
  builtAt: number;
  rebuildTimer: number;
  rebuild(): void;
  scheduleRebuild(): void;
  update(): void;
};

// 同一元素只建一次：useGlass 每次 commit 都重挂，去重避免 backdrop-filter 的 id 反复换导致频闪。
const glasses = new WeakMap<HTMLElement, TextGlass>();

// 给带 data-text-glass 的元素挂文字玻璃滤镜（幂等）。
export const makeTextGlass = (el: HTMLElement) => {
  const existing = glasses.get(el);
  if (existing) {
    // len 跟随交互变，每次重挂重读；文字内容变了（签名不同）也重画掩码。
    const nextLens = parseGlassLen(el.dataset.glassLen);
    if (nextLens !== existing.lenOverride) {
      existing.lenOverride = nextLens;
      existing.update();
    }
    const sig = textSignature(el);
    if (sig !== existing.textSig) {
      existing.textSig = sig;
      existing.update();
    }
    return existing;
  }
  if (LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE) return null;
  const id = "lgt-" + uid++;
  let filter: SVGFilterElement | null = null;
  let feImage: SVGFEImageElement | null = null;
  let feDisp: SVGFEDisplacementMapElement | null = null;
  let feSat: SVGFEColorMatrixElement | null = null;
  let feMask: SVGFEImageElement | null = null;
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
    feDisp.setAttribute("result", "displaced");
    // 饱和化只在文字笔画内生效：先对折射结果提饱和，再用笔画 PNG 的 alpha 裁切，
    // 最后把原 backdrop 垫回笔画外。于是高饱和只附着在文字上，容器其余区域不变。
    feSat = document.createElementNS(SVGNS, "feColorMatrix");
    feSat.setAttribute("type", "saturate");
    feSat.setAttribute("in", "displaced");
    feSat.setAttribute(
      "values",
      ((parseGlassOverride(el.dataset.glassSat, "sat") ?? global.sat) / 100).toFixed(3),
    );
    feSat.setAttribute("result", "saturated");
    feMask = document.createElementNS(SVGNS, "feImage");
    feMask.setAttribute("result", "glyph");
    feMask.setAttribute("preserveAspectRatio", "none");
    const clip = document.createElementNS(SVGNS, "feComposite");
    clip.setAttribute("in", "saturated");
    clip.setAttribute("in2", "glyph");
    clip.setAttribute("operator", "in");
    clip.setAttribute("result", "textOnly");
    const restore = document.createElementNS(SVGNS, "feComposite");
    restore.setAttribute("in", "textOnly");
    restore.setAttribute("in2", "SourceGraphic");
    restore.setAttribute("operator", "over");
    filter.append(feImage, feDisp, feSat, feMask, clip, restore);
    defs.appendChild(filter);
  }

  const g: TextGlass = {
    el,
    filter,
    feImage,
    feDisp,
    feSat,
    feMask,
    id,
    strength: parseFloat(el.dataset.strength || "0.5"),
    zoom: parseFloat(el.dataset.zoom || "0"),
    blurOverride: parseGlassOverride(el.dataset.glassBlur, "blur"),
    strengthOverride: parseGlassOverride(el.dataset.glassStrength, "strength"),
    satOverride: parseGlassOverride(el.dataset.glassSat, "sat"),
    bendOverride: parseGlassOverride(el.dataset.glassBend, "bend"),
    gammaOverride: parseGlassOverride(el.dataset.glassGamma, "gamma"),
    lenOverride: parseGlassLen(el.dataset.glassLen),
    textSig: textSignature(el),
    builtW: 0,
    builtH: 0,
    builtKey: "",
    builtAt: 0,
    rebuildTimer: 0,
    // 在元素当前尺寸上画笔画掩码并逐像素重建成图，成功后刷新指纹与时刻。
    // 注意：即便折射关着也要走一遍——笔画 PNG 是 saturate 的裁切依据，必须挂上。
    rebuild() {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      const { filter: curFilter, feImage: curFeImage, feDisp: curFeDisp, feMask: curFeMask } = this;
      if (!curFilter) return;
      const effGlobalStrength = this.strengthOverride ?? global.strength;
      // 折射带宽 = 笔画边缘向内 bend px，封顶为半个短边，中心平面区永远留着。
      const effBend = this.bendOverride ?? global.bend;
      const effGamma = this.gammaOverride ?? global.gamma;
      const effLens = this.lenOverride ?? 1;
      const lensOn = effLens !== 1;
      const refractionOn = lensOn || (this.strength > 0 && effGlobalStrength > 0 && effBend > 0);
      const k = Math.min(1, MAX_DISPLACE_DIM / Math.max(w, h));
      const bw = Math.max(1, Math.round(w * k));
      const bh = Math.max(1, Math.round(h * k));

      curFilter.setAttribute("width", String(w));
      curFilter.setAttribute("height", String(h));
      curFilter.setAttribute("x", "0");
      curFilter.setAttribute("y", "0");
      if (curFeImage) {
        curFeImage.setAttribute("width", String(w));
        curFeImage.setAttribute("height", String(h));
      }
      if (curFeMask) {
        curFeMask.setAttribute("width", String(w));
        curFeMask.setAttribute("height", String(h));
        curFeMask.setAttribute("x", "0");
        curFeMask.setAttribute("y", "0");
      }

      // 笔画掩码：saturate 的裁切区域。文字内容变了（签名变）这里会跟着重画。
      const mask = renderTextMask(el, w, h, bw, bh);
      if (curFeMask) curFeMask.setAttribute("href", buildGlyphMaskUrl(mask, bw, bh));

      // 位移图只在需要折射时成图（O(w·h) + PNG 编码最贵）；关着时 scale=0 让 feDisp 透传。
      if (curFeImage && curFeDisp) {
        if (refractionOn) {
          const bezel = Math.min(effBend, Math.min(w, h) / 2);
          const { url, scale } = buildTextDisplacementMap(
            w,
            h,
            bw,
            bh,
            mask,
            bezel,
            effGamma,
            this.strength,
            this.zoom * effGlobalStrength,
            effLens,
          );
          curFeImage.setAttribute("href", url);
          curFeDisp.setAttribute("scale", scale.toFixed(2));
        } else {
          curFeDisp.setAttribute("scale", "0");
        }
      }
      this.builtW = w;
      this.builtH = h;
      this.builtKey = `${w}x${h}|${this.strength}|${this.zoom}|${effGlobalStrength}|${effBend}|${effGamma}|${effLens}|${this.textSig}`;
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
    update() {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      const { filter: curFilter, feImage: curFeImage, feSat: curFeSat } = this;
      if (curFilter && curFeImage) {
        curFilter.setAttribute("width", String(w));
        curFilter.setAttribute("height", String(h));
        curFeImage.setAttribute("width", String(w));
        curFeImage.setAttribute("height", String(h));
        curFilter.setAttribute("x", "0");
        curFilter.setAttribute("y", "0");
      }
      const blur = this.blurOverride ?? global.blur;
      const sat = this.satOverride ?? global.sat;
      const effGlobalStrength = this.strengthOverride ?? global.strength;
      const effBend = this.bendOverride ?? global.bend;
      const effGamma = this.gammaOverride ?? global.gamma;
      const effLens = this.lenOverride ?? 1;
      // 饱和度写进 SVG filter（feColorMatrix），由笔画 PNG 裁切；CSS backdrop 上不再写
      // saturate()——挂在容器上会把整块背景一起拉高饱和，这里只让文字笔画吃到高饱和。
      // blur 保持在容器层：模糊本身是玻璃质感的一部分，不属于「颜色附着」。
      if (curFilter && curFeSat) curFeSat.setAttribute("values", (sat / 100).toFixed(3));
      const parts: string[] = [];
      if (blur > 0) parts.push(`blur(${blur}px)`);
      // 只要滤镜在就挂 url(#id)：饱和度的裁切在滤镜内部完成，不能只在折射开启时才挂。
      if (curFilter) parts.push(`url(#${id})`);
      const backdrop = parts.length ? parts.join(" ") : "none";
      el.style.backdropFilter = backdrop;
      el.style.setProperty("-webkit-backdrop-filter", backdrop);
      if (!curFilter) return;
      const key = `${w}x${h}|${this.strength}|${this.zoom}|${effGlobalStrength}|${effBend}|${effGamma}|${effLens}|${this.textSig}`;
      if (key === this.builtKey) return;
      // sat / blur 不进 key（只改 feColorMatrix 的 values 与 CSS 滤镜，无需重建成图）。
      if (w !== this.builtW || h !== this.builtH) this.scheduleRebuild();
      else this.rebuild();
    },
  };
  new ResizeObserver(() => g.update()).observe(el);
  glasses.set(el, g);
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
  refreshAllTextGlasses();
};
