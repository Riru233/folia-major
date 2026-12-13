// src/shinoinject/liquidStick.ts
// 「液态粘连」：两颗 data-glass-jelly 玻璃挨得越来越近时，把两颗与中间的液桥当成一个不规则图形来画——
// 覆盖层承担整团的模糊、折射与轮廓高光，两颗玻璃自己的折射与 outline 暂时让位，拉开时原样收回。
// 不让位的话，两道矩形折射带会横穿已经连成一片的玻璃，接缝处留一条断口与一道亮边；
// 描边也会把液桥割成两段——合并后的边只能有一条。
// 场怎么算见 liquidStickField.ts，描边的暂存与写回见 glassOutline.ts；这里只管 DOM：挑哪一对、
// 建覆盖层、按采样结果写样式、断开时收摊。

import {
    STICK_PARAMS,
    buildStickDisplacementMap,
    contourToSmoothPath,
    neckField,
    sampleStickGrid,
    stickBezelFor,
    traceContour,
    type Contour,
    type StickBlob,
    type StickParams,
} from './liquidStickField';
import { suppressOutlines, type OutlineSuppression } from './glassOutline';
import { suppressShadows, type ShadowSuppression } from './glassShadow';
import {
    LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE,
    LIQUID_GLASS_DISTORTION_SUPPORTED,
    readStoredLiquidGlassParams,
    setGlassStickMode,
} from './liquidglass';

const SVGNS = 'http://www.w3.org/2000/svg';
// 静止时的采样间隔（ms）：只量盒子、不建形状；有东西在动时切到逐帧。
const IDLE_SAMPLE_MS = 120;
// 一次「动过」之后保持逐帧采样的时长（ms）：过渡通常 200~300ms，留一截尾巴接上落定那一帧。
const HOT_WINDOW_MS = 420;
// 判定「正在靠近」的最小间距变化（px / 次采样）：比它小算抖动，不算靠近。
const CLOSING_EPSILON = 0.4;
// 两颗叠在一起（嵌套、已经被别的层盖住）时没有缝可拉：小于这个间距不参与配对。
const MIN_GAP = 1;
// 断开迟滞不再写死：attach（开始粘的间距）与 detach（松开的间距）都是参数，见 STICK_PARAMS。
// 断开后同一对的冷却（ms）：拉开的过程中不再立刻粘回去。
const PAIR_COOLDOWN_MS = 320;
// 位移图重建的最小间隔（ms）：颈的形状是低频的，30fps 已经看不出滞后，省掉一半重建开销。
const REBUILD_INTERVAL = 33;
// 松手后的回缩时长（ms）：先收颈、覆盖层淡出，结束时才把两颗自己的滤镜与描边交还。
const RELEASE_MS = 220;
// 覆盖层在并集盒子外面留的余量（px）：描边、折射带、轮廓高光、抗锯齿都要地方。
const BOX_PADDING = 6;
// 设置面板还没打开时，覆盖层替两颗玻璃做模糊 / 饱和的兜底值；store 接上后会被真实设置覆盖。
const NECK_BLUR = 2;
const NECK_SATURATE = 140;
// 颈上的高光：纵向一道浅白渐变，让拉出来的那段有厚度，不像纯色填充。
const NECK_HIGHLIGHT = 'linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 55%)';
// 颈的底色取自玻璃自己算出来的背景色；玻璃没有自己的底色（纯模糊）时用这一档兜底。
const FALLBACK_TINT = 'rgba(255, 255, 255, 0.18)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

// 设置面板还没打开（store 尚未被 import）时也要用用户调过的阈值：这里直接读 liquidglass 的持久化值。
// 两个值来自同一组设置，读回时已各自钳过量程；迟滞关系在 setLiquidStickParams 里统一兜底。
const storedStickParams = readStoredLiquidGlassParams();
const params: StickParams = {
    ...STICK_PARAMS,
    attach: storedStickParams.stickAttach,
    detach: storedStickParams.stickDetach,
};
if (params.detach < params.attach + 2) params.detach = params.attach + 2;
// 当前这一对生效的参数：折射带宽按两颗里更窄的那颗收，不能把大面板的带宽铺到 40px 的按钮上。
let pairParams: StickParams = { ...params };

let installed = false;
let enabled = !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE;
// 当前粘着的两颗。都为空时在找「正在靠近」的下一对。
let activeA: HTMLElement | null = null;
let activeB: HTMLElement | null = null;
let overlayEl: HTMLDivElement | null = null;
// 覆盖层挂在两颗玻璃的共同父节点里、它们的 DOM 前面：这样它只采页面背景，
// 玻璃里的图标文字在它上面，不会被整体滤镜一起糊掉。
let overlayHost: HTMLElement | null = null;
let refractEl: HTMLDivElement | null = null;
let tintEl: HTMLDivElement | null = null;
let edgeEl: HTMLCanvasElement | null = null;
let filterEl: SVGFilterElement | null = null;
let feImageEl: SVGFEImageElement | null = null;
let feDispEl: SVGFEDisplacementMapElement | null = null;
let filterId = '';
let filterUid = 0;
let outlineSuppression: OutlineSuppression | null = null;
let shadowSuppression: ShadowSuppression | null = null;
// 松手回缩的起点：0 表示当前没有在解除。回缩期间覆盖层还在，但不再接受新的粘连对。
let releaseStart = 0;
let outlineRestored = false;
let filtersReturned = false;
// 整组滤镜交给覆盖层时，它要替两颗玻璃做模糊与饱和；值随设置面板改动刷新。
let fusionBlur = NECK_BLUR;
let fusionSat = NECK_SATURATE;
let tintColor = FALLBACK_TINT;
let lastBuildKey = '';
let lastBuildAt = 0;

// 采样循环：静止时定时器、有动作时逐帧。两种句柄不能混着 cancel，用 frameScheduled 区分。
let loopHandle = 0;
let frameScheduled = false;
let hotUntil = 0;
let pointerDown = false;

// 上一帧每颗玻璃的盒子：用来发现「有没有东西在动」。
const lastBlobs = new WeakMap<HTMLElement, StickBlob>();
// 每一对的上一帧间距：间距在缩小才是「靠近」。用 WeakMap 套 WeakMap，元素移除后自然回收。
const gapMemory = new WeakMap<HTMLElement, WeakMap<HTMLElement, number>>();
// 断开过的对冷却到什么时候，避免拉开时又粘回去。
const cooldown = new WeakMap<HTMLElement, WeakMap<HTMLElement, number>>();

const getDefs = () => {
    const shared = document.querySelector<SVGDefsElement>('#filter-defs');
    if (shared) return shared;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    const defs = document.createElementNS(SVGNS, 'defs');
    svg.append(defs);
    document.documentElement.append(svg);
    return defs;
};

const toBlob = (rect: DOMRect): StickBlob => ({
    x: rect.left,
    y: rect.top,
    w: rect.width,
    h: rect.height,
    // 圆角按短边一半夹住：胶囊按钮的 border-radius 是 9999px，不夹会算出不可能的形状。
    r: Math.min(rect.width, rect.height) / 2,
});

/** 两个盒子之间的缝：重叠时为 0。 */
const boxGap = (a: StickBlob, b: StickBlob) => {
    const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
    const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
    return Math.hypot(dx, dy);
};

const unionBounds = (a: StickBlob, b: StickBlob) => {
    const left = Math.min(a.x, b.x) - BOX_PADDING;
    const top = Math.min(a.y, b.y) - BOX_PADDING;
    const right = Math.max(a.x + a.w, b.x + b.w) + BOX_PADDING;
    const bottom = Math.max(a.y + a.h, b.y + b.h) + BOX_PADDING;
    return { x: left, y: top, w: right - left, h: bottom - top };
};

/** 两颗玻璃最近的共同父节点：覆盖层插在它前面，才能处在内容与页面背景之间。 */
const commonHost = (a: HTMLElement, b: HTMLElement) => {
    let parent = a.parentElement;
    while (parent && !parent.contains(b)) parent = parent.parentElement;
    return parent ?? document.body;
};

/** 覆盖层是宿主的绝对定位子元素，这里把视口坐标换成宿主内容坐标。 */
const hostOrigin = (host: HTMLElement) => {
    if (host === document.body || host === document.documentElement) {
        const scroller = document.scrollingElement ?? document.documentElement;
        return { x: scroller.scrollLeft, y: scroller.scrollTop };
    }
    const rect = host.getBoundingClientRect();
    return {
        x: rect.left + host.clientLeft - host.scrollLeft,
        y: rect.top + host.clientTop - host.scrollTop,
    };
};

const readTint = (element: HTMLElement) => {
    const color = getComputedStyle(element).backgroundColor;
    return color && color !== TRANSPARENT ? color : null;
};

/** 元素自己声明的折射面距离（`data-glass-bend`）：px 或短边百分比，与液滴玻璃同一套写法。 */
const readElementBend = (element: HTMLElement) => {
    const raw = element.dataset.glassBend;
    if (!raw) return null;
    const text = raw.trim();
    const value = Number.parseFloat(text);
    if (!Number.isFinite(value) || value <= 0) return null;
    if (text.endsWith('%')) return (value / 100) * Math.min(element.offsetWidth, element.offsetHeight);
    return value;
};

/** 这一对用多宽的折射带：两颗里更窄的玻璃说了算，再按短边封顶（见 stickBezelFor）。 */
const pairParamsFor = (a: HTMLElement, b: HTMLElement): StickParams => {
    const shortSide = Math.min(a.offsetWidth, a.offsetHeight, b.offsetWidth, b.offsetHeight) || 0;
    const bends = [readElementBend(a), readElementBend(b)]
        .filter((value): value is number => value !== null);
    const base = bends.length > 0 ? Math.min(...bends) : params.bezel;
    return { ...params, bezel: stickBezelFor(shortSide, base) };
};

/** 等值线按相邻点的中点做二次贝塞尔（格宽 2px，直接连会看出锯齿）；同一条路径供描边与阴影填色用。 */
const contourPath = (contours: Contour[], originX: number, originY: number) => {
    const path = new Path2D();
    let used = false;
    for (const contour of contours) {
        const points = contour.points;
        if (points.length < 3) continue;
        used = true;
        path.moveTo(points[0].x - originX, points[0].y - originY);
        for (let index = 1; index < points.length - 1; index++) {
            const current = points[index];
            const next = points[index + 1];
            path.quadraticCurveTo(
                current.x - originX,
                current.y - originY,
                (current.x + next.x) / 2 - originX,
                (current.y + next.y) / 2 - originY,
            );
        }
        if (contour.closed) path.closePath();
    }
    return used ? path : null;
};

const drawEdge = (
    rimContours: Contour[],
    outlineContours: Contour[],
    originX: number,
    originY: number,
    width: number,
    height: number,
) => {
    const canvas = edgeEl;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxWidth = Math.max(1, Math.round(width * dpr));
    const pxHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pxWidth || canvas.height !== pxHeight) {
        canvas.width = pxWidth;
        canvas.height = pxHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 先画整团阴影：填一次并集路径拿到它的外投影，再把路径内部挖空，只留容器外侧那一圈。
    // 两颗自己的 box-shadow 在融合期间摘掉，液桥上不会再压两道矩形阴影。
    const shadow = shadowSuppression?.look;
    const shadowPath = shadow ? contourPath(outlineContours.length ? outlineContours : rimContours, originX, originY) : null;
    if (shadow && shadowPath) {
        ctx.save();
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur;
        ctx.shadowOffsetX = shadow.offsetX;
        ctx.shadowOffsetY = shadow.offsetY;
        ctx.fillStyle = '#000';
        ctx.fill(shadowPath);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000';
        ctx.fill(shadowPath);
        ctx.restore();
    }

    // 再画容器原本那条描边：它落在轮廓外侧 1px，融合后是整团唯一的硬边。
    const look = outlineSuppression?.look;
    const outlinePath = contourPath(outlineContours, originX, originY);
    if (look && outlinePath) {
        ctx.strokeStyle = look.color;
        ctx.lineWidth = look.width;
        ctx.stroke(outlinePath);
    }

    // 再画玻璃自己的那道白色轮廓高光：原来由滤镜里的 feImage 给，折射让位后一起没了，这里补回来。
    const rim = ctx.createLinearGradient(0, 0, 0, height);
    rim.addColorStop(0, 'rgba(255,255,255,0.60)');
    rim.addColorStop(0.55, 'rgba(255,255,255,0.48)');
    rim.addColorStop(1, 'rgba(255,255,255,0.30)');
    const rimPath = contourPath(rimContours, originX, originY);
    if (!rimPath) return;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1;
    ctx.stroke(rimPath);
};

const unmountOverlay = () => {
    overlayEl?.remove();
    filterEl?.remove();
    overlayEl = null;
    overlayHost = null;
    refractEl = null;
    tintEl = null;
    edgeEl = null;
    filterEl = null;
    feImageEl = null;
    feDispEl = null;
    filterId = '';
};

/** 收摊：摘覆盖层、把两颗玻璃的滤镜与 outline 原样交还。两颗一起清，免得留下半截会话。 */
const releasePair = () => {
    const a = activeA;
    const b = activeB;
    activeA = null;
    activeB = null;
    releaseStart = 0;
    outlineRestored = false;
    filtersReturned = false;
    if (a) setGlassStickMode(a, 'off');
    if (b) setGlassStickMode(b, 'off');
    outlineSuppression?.restore();
    outlineSuppression = null;
    shadowSuppression?.restore();
    shadowSuppression = null;
    if (a && b) {
        let inner = cooldown.get(a);
        if (!inner) {
            inner = new WeakMap();
            cooldown.set(a, inner);
        }
        inner.set(b, performance.now() + PAIR_COOLDOWN_MS);
    }
    unmountOverlay();
    lastBuildKey = '';
    lastBuildAt = 0;
};

/**
 * 开始平滑解除：两颗自己的模糊与饱和度先回来，折射等覆盖层淡出后再回来。
 * 回缩期间仍占着这一对，不能另起一摊；采样循环会把这段交给 renderRelease。
 */
const beginRelease = () => {
    if (releaseStart || !activeA || !activeB) return;
    releaseStart = performance.now();
    // 前段保持整组交接，避免覆盖层还没淡出就和两颗自己的模糊叠成双层。
    kick(RELEASE_MS + 80);
};

/** 松手回缩的一帧：颈收细、覆盖层淡出，到时再收摊。 */
const renderRelease = (now: number) => {
    if (!activeA || !activeB || !overlayEl) {
        releasePair();
        return;
    }
    const progress = Math.min(1, (now - releaseStart) / RELEASE_MS);
    overlayEl.style.opacity = String(1 - progress);
    if (tintEl) tintEl.style.opacity = String(1 - progress);
    // 描边与阴影放到一半时先还给两颗：覆盖层已经半透明，原样跟着淡入，不会在收摊那一帧突然出现。
    if (progress >= 0.5 && !outlineRestored) {
        outlineSuppression?.restore();
        outlineRestored = true;
        shadowSuppression?.restore();
    }
    // 后段才把两颗自己的模糊与饱和度交还：折射留到最后，避免覆盖层还亮着时叠两层矩形带。
    if (progress >= 0.6 && !filtersReturned) {
        filtersReturned = true;
        setGlassStickMode(activeA, 'refractOff');
        setGlassStickMode(activeB, 'refractOff');
    }
    const a = toBlob(activeA.getBoundingClientRect());
    const b = toBlob(activeB.getBoundingClientRect());
    applyGeometry(a, b, progress);
    if (progress >= 1) releasePair();
};

const mountOverlay = (a: HTMLElement, b: HTMLElement) => {
    if (a === activeA && b === activeB) return;
    releasePair();
    activeA = a;
    activeB = b;

    const overlay = document.createElement('div');
    overlay.dataset.liquidStick = '';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = 'position:absolute;pointer-events:none;left:0;top:0;width:0;height:0;'
        + 'contain:layout style;';

    const refract = document.createElement('div');
    refract.dataset.liquidStickRefract = '';
    refract.style.cssText = 'position:absolute;inset:0;';
    const tint = document.createElement('div');
    tint.dataset.liquidStickTint = '';
    tint.style.cssText = 'position:absolute;inset:0;';
    const edge = document.createElement('canvas');
    edge.dataset.liquidStickEdge = '';
    edge.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    overlay.append(refract, tint, edge);
    overlayHost = commonHost(a, b);
    overlayHost.insertBefore(overlay, overlayHost.firstChild);

    overlayEl = overlay;
    refractEl = refract;
    tintEl = tint;
    edgeEl = edge;

    if (LIQUID_GLASS_DISTORTION_SUPPORTED) {
        const id = `ls-${filterUid++}`;
        const filter = document.createElementNS(SVGNS, 'filter');
        filter.setAttribute('id', id);
        filter.setAttribute('filterUnits', 'userSpaceOnUse');
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        const feImage = document.createElementNS(SVGNS, 'feImage');
        feImage.setAttribute('result', 'map');
        feImage.setAttribute('preserveAspectRatio', 'none');
        const feDisp = document.createElementNS(SVGNS, 'feDisplacementMap');
        feDisp.setAttribute('in', 'SourceGraphic');
        feDisp.setAttribute('in2', 'map');
        feDisp.setAttribute('xChannelSelector', 'R');
        feDisp.setAttribute('yChannelSelector', 'G');
        // feImage 的子区域必须显式钉住，否则 Chromium 以 -20% 为原点画，整张位移图错位。
        feImage.setAttribute('x', '0');
        feImage.setAttribute('y', '0');
        feDisp.setAttribute('scale', '0');
        filter.append(feImage, feDisp);
        getDefs().append(filter);
        filterEl = filter;
        feImageEl = feImage;
        feDispEl = feDisp;
        filterId = id;
    }

    // 整组交接：两颗玻璃自己不挂滤镜，模糊 / 饱和 / 边缘折射都由这一层按合并轮廓统一给。
    // 这样不会出现两道矩形折射带压在液桥上；松手时先交还模糊与饱和，再交还折射。
    setGlassStickMode(a, 'allOff');
    setGlassStickMode(b, 'allOff');
    const look = readStoredLiquidGlassParams();
    fusionBlur = look.blur;
    fusionSat = look.sat;
    overlay.style.opacity = '1';

    // 容器自己的 outline 也一起摘掉：融合后由覆盖层沿合并轮廓重画一条。
    // 快照在摘下之前取，写回的是内联原值，CSS 里定的那些也能恢复。
    outlineSuppression = suppressOutlines([a, b]);
    shadowSuppression = suppressShadows([a, b]);
    outlineRestored = false;
    filtersReturned = false;

    tintColor = readTint(a) ?? readTint(b) ?? FALLBACK_TINT;
    pairParams = pairParamsFor(a, b);
    lastBuildKey = '';
    lastBuildAt = 0;
};

const applyGeometry = (a: StickBlob, b: StickBlob, releaseProgress = 0) => {
    const overlay = overlayEl;
    if (!overlay) return;
    // 容器在移动中被 React 重渲染会把描边 / 阴影写回来：交还之后就不能再压回 none。
    if (!outlineRestored) {
        outlineSuppression?.ensure();
        shadowSuppression?.ensure();
    }

    const key = [a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h, releaseProgress.toFixed(2)]
        .map(value => typeof value === 'number' ? Math.round(value * 2) / 2 : value)
        .join('|');
    if (key === lastBuildKey) return;
    const now = performance.now();
    // 回缩时每一帧都要换形状，跳过重建节流；平时静止 30fps 足够。
    if (!releaseProgress && now - lastBuildAt < REBUILD_INTERVAL) return;
    lastBuildKey = key;
    lastBuildAt = now;

    const bounds = unionBounds(a, b);
    // 盒子与形状在同一次重建里一起换：分开写的话路径相对盒子会偏出一段，看上去像在抖。
    const origin = hostOrigin(overlayHost ?? document.body);
    overlay.style.left = `${bounds.x - origin.x}px`;
    overlay.style.top = `${bounds.y - origin.y}px`;
    overlay.style.width = `${bounds.w}px`;
    overlay.style.height = `${bounds.h}px`;

    // 颈的粗细跟着当下的缝走：平滑量取 2 × 缝再多给一点，腰上刚好连住一条细颈。
    // 固定按 attach 给的话，40px 的按钮缝 10px 时腰就有 30px 宽，看上去是两颗并成了一根胶囊，没有颈。
    // 松手回缩时把这个量乘 (1 - progress)，液桥从腰上收回去，最后两颗自然分开。
    const neckWidth = Math.max(6, boxGap(a, b) * 2 + 3.5) * (1 - releaseProgress);
    const frameParams: StickParams = { ...pairParams, smoothing: Math.max(0.01, neckWidth) };
    const grid = sampleStickGrid(a, b, bounds, frameParams);
    const neck = new Float32Array(grid.f.length);
    for (let index = 0; index < grid.f.length; index++) {
        neck[index] = neckField(grid.f[index], grid.inner[index]);
    }
    // 整团的外轮廓：滤镜要铺在这条单一的不规则路径里，不是沿两颗各自的矩形边缘走一圈。
    const outline = traceContour(grid, grid.f);
    const shapePath = contourToSmoothPath(outline, bounds.x, bounds.y);
    // 容器描边落在轮廓外侧 1px：在 f = +1 那条等值线上重画，融合后才是一条连续的边。
    const outlineContours = outlineSuppression?.look ? traceContour(grid, grid.f, 1) : [];
    const neckPath = contourToSmoothPath(traceContour(grid, neck), bounds.x, bounds.y);

    if (refractEl) {
        // 裁成合并后的整条不规则轮廓：位移图本身只在边缘有位移，中央是平的，
        // 所以整团都有模糊与饱和，折射仍然只发生在那一条不规则边缘上。
        refractEl.style.clipPath = shapePath ? `path('${shapePath}')` : 'none';
        // 覆盖层这一张滤镜替两颗玻璃做完整的模糊与饱和；两颗自己这期间不挂 backdrop-filter。
        const parts = [`saturate(${fusionSat}%)`];
        if (fusionBlur > 0) parts.push(`blur(${fusionBlur}px)`);
        if (filterId) parts.push(`url(#${filterId})`);
        const backdrop = parts.join(' ');
        refractEl.style.backdropFilter = backdrop;
        refractEl.style.setProperty('-webkit-backdrop-filter', backdrop);
    }

    if (tintEl) {
        // 颈不存在（两颗已经叠在一起、没有缝）时整层不画，省一次合成。
        tintEl.style.display = neckPath ? '' : 'none';
        tintEl.style.clipPath = neckPath ? `path('${neckPath}')` : 'none';
        tintEl.style.backgroundColor = tintColor;
        tintEl.style.backgroundImage = NECK_HIGHLIGHT;
    }

    if (filterEl && feImageEl && feDispEl) {
        const map = buildStickDisplacementMap(a, b, bounds, frameParams);
        const filterWidth = String(Math.round(bounds.w));
        const filterHeight = String(Math.round(bounds.h));
        for (const node of [filterEl, feImageEl]) {
            node.setAttribute('width', filterWidth);
            node.setAttribute('height', filterHeight);
            node.setAttribute('x', '0');
            node.setAttribute('y', '0');
        }
        feImageEl.setAttribute('href', map.url);
        feDispEl.setAttribute('scale', map.scale.toFixed(2));
    }

    drawEdge(outline, outlineContours, bounds.x, bounds.y, bounds.w, bounds.h);
};

const rememberGap = (a: HTMLElement, b: HTMLElement, gap: number) => {
    let inner = gapMemory.get(a);
    if (!inner) {
        inner = new WeakMap();
        gapMemory.set(a, inner);
    }
    inner.set(b, gap);
};

const previousGap = (a: HTMLElement, b: HTMLElement) => gapMemory.get(a)?.get(b);

const cooldownUntil = (a: HTMLElement, b: HTMLElement) => cooldown.get(a)?.get(b) ?? 0;

/** 页面上还活着的玻璃：带 data-glass-jelly 且真的挂了玻璃（data-glass）。 */
const collectJellies = () => {
    const elements: HTMLElement[] = [];
    document.querySelectorAll<HTMLElement>('[data-glass-jelly]').forEach(element => {
        if (!element.hasAttribute('data-glass')) return;
        const rect = element.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return;
        elements.push(element);
    });
    return elements;
};

/**
 * 挑一对「正在靠近」的玻璃：缝已经进了 merge 的范围，而且这一帧比上一帧更小。
 * 只是挨得近不动（并排的按钮）不算——它们本来就一直在那儿，粘起来就成了揭开时的噪声。
 */
const findApproachingPair = (elements: HTMLElement[], blobs: Map<HTMLElement, StickBlob>, now: number) => {
    let best: { a: HTMLElement; b: HTMLElement; gap: number } | null = null;
    for (let i = 0; i < elements.length; i++) {
        for (let j = i + 1; j < elements.length; j++) {
            const a = elements[i];
            const b = elements[j];
            // 互相嵌套的两颗（玻璃层套在容器里、按钮套在条里）缝恒为 0，不是能拉的颈。
            if (a.contains(b) || b.contains(a)) continue;
            const gap = boxGap(blobs.get(a) as StickBlob, blobs.get(b) as StickBlob);
            const before = previousGap(a, b);
            rememberGap(a, b, gap);
            if (gap < MIN_GAP || gap > params.attach) continue;
            if (before === undefined || gap > before - CLOSING_EPSILON) continue;
            if (now < cooldownUntil(a, b)) continue;
            if (!best || gap < best.gap) best = { a, b, gap };
        }
    }
    return best;
};

/** 一次采样：量盒子、发现动作、维持或挑选那一对。 */
const sample = (now: number) => {
    if (!enabled || document.visibilityState === 'hidden') return;
    // 解除过程独占采样：颈正在收、覆盖层正在淡出，这期间不挑新的粘连对。
    if (releaseStart) {
        renderRelease(now);
        return;
    }
    const elements = collectJellies();
    const blobs = new Map<HTMLElement, StickBlob>();
    let motion = false;
    for (const element of elements) {
        const blob = toBlob(element.getBoundingClientRect());
        blobs.set(element, blob);
        const before = lastBlobs.get(element);
        if (before && (
            Math.abs(before.x - blob.x) > 0.4
            || Math.abs(before.y - blob.y) > 0.4
            || Math.abs(before.w - blob.w) > 0.4
            || Math.abs(before.h - blob.h) > 0.4
        )) motion = true;
        lastBlobs.set(element, blob);
    }
    if (motion) hotUntil = Math.max(hotUntil, now + HOT_WINDOW_MS);

    if (activeA && activeB) {
        const a = blobs.get(activeA);
        const b = blobs.get(activeB);
        if (!a || !b) {
            releasePair();
            return;
        }
        // 粘着期间只有拉开到 detach 才断：attach 与 detach 之间是迟滞带，省得在阈值上每帧闪。
        // 断开也走同一段回缩，不在阈值那一帧直接撤掉。
        if (boxGap(a, b) > params.detach) {
            beginRelease();
            return;
        }
        applyGeometry(a, b);
        return;
    }

    const pair = findApproachingPair(elements, blobs, now);
    if (pair) mountOverlay(pair.a, pair.b);
};

const tick = () => {
    loopHandle = 0;
    frameScheduled = false;
    const now = performance.now();
    sample(now);
    if (!enabled) return;
    if (now < hotUntil) {
        frameScheduled = true;
        loopHandle = requestAnimationFrame(tick);
    } else {
        loopHandle = window.setTimeout(tick, IDLE_SAMPLE_MS);
    }
};

/** 有动作：把采样切到逐帧一小会儿。已经在逐帧时只顺延窗口，不重排。 */
const kick = (ms = HOT_WINDOW_MS) => {
    if (!enabled) return;
    hotUntil = Math.max(hotUntil, performance.now() + ms);
    if (frameScheduled) return;
    if (loopHandle) {
        window.clearTimeout(loopHandle);
        loopHandle = 0;
    }
    tick();
};

const startLoop = () => {
    if (!enabled || loopHandle) return;
    tick();
};

const stopLoop = () => {
    if (!loopHandle) return;
    if (frameScheduled) cancelAnimationFrame(loopHandle);
    else window.clearTimeout(loopHandle);
    loopHandle = 0;
    frameScheduled = false;
};

const onPointerDown = () => {
    pointerDown = true;
    kick();
};

const onPointerMove = () => {
    if (pointerDown) kick(240);
};

const onPointerUp = () => {
    if (!pointerDown) return;
    pointerDown = false;
    // 松手即开始回缩，不再等间距超过 detach；回弹动画由这段回缩一起收尾。
    beginRelease();
    kick(RELEASE_MS + 100);
};

const onLayoutActivity = () => kick(320);

/** 幂等：window 级监听只装一次。 */
export const installGlassStick = () => {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    window.addEventListener('pointerup', onPointerUp, { capture: true, passive: true });
    window.addEventListener('pointercancel', onPointerUp, { capture: true, passive: true });
    window.addEventListener('wheel', onLayoutActivity, { passive: true });
    window.addEventListener('scroll', onLayoutActivity, { capture: true, passive: true });
    window.addEventListener('resize', onLayoutActivity);
    // 过渡与动画改的是盒子，不会有 pointer 事件：不盯住它们，靠近的过程只在静止采样里被切成 8fps 的台阶。
    document.addEventListener('transitionrun', onLayoutActivity, true);
    document.addEventListener('transitionstart', onLayoutActivity, true);
    document.addEventListener('animationstart', onLayoutActivity, true);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') stopLoop();
        else startLoop();
    });
    startLoop();
};

/** 结束整场会话（断开、停用、页面隐藏）。 */
export const releaseLiquidStick = () => {
    releasePair();
};

/** 总开关：省电 GPU 上无论传什么都保持关闭（与流体玻璃整体停用一致）。 */
export const setLiquidGlassStickEnabled = (next: boolean) => {
    enabled = next && !LIQUID_GLASS_BLOCKED_BY_GPU_PREFERENCE;
    if (!enabled) {
        releasePair();
        stopLoop();
        return;
    }
    startLoop();
};

/** 当前参数：attach / detach 是触发范围（开始粘 / 松开），其余是折射与轮廓的取样。 */
export const liquidStickParams = (): Readonly<StickParams> => params;

/** 就地改参数：下一帧重建，拖动中也能立刻看到变化。 */
export const setLiquidStickParams = (next: Partial<StickParams>) => {
    Object.assign(params, next);
    // 松开阈值必须大于开始阈值：反过来的话一粘上就满足断开条件，同一个位置会反复连断。
    if (params.detach < params.attach + 2) params.detach = params.attach + 2;
    // 设置面板改模糊 / 饱和也会走这里（store 的 commit），下一帧覆盖层就换上新的整体滤镜。
    const look = readStoredLiquidGlassParams();
    fusionBlur = look.blur;
    fusionSat = look.sat;
    if (activeA && activeB) pairParams = pairParamsFor(activeA, activeB);
    lastBuildKey = '';
    kick();
};
