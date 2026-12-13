// src/shinoinject/liquidStickField.ts
// 「液态粘连」的场：两颗玻璃与它们之间的液桥当成一个不规则图形，用平滑并集（smin）的 SDF 描述，
// 再从同一个场里取出三样东西——折射位移图、要重画的区域轮廓、液桥（两颗之外的那段缝）。
// 这里全是纯计算（SDF、位移场、等值线），不碰 DOM；挂到页面上的那部分在 liquidStick.ts。
//
// 为什么不用 goo 滤镜：filter / mask 挂在祖先上会成为 backdrop-filter 的 backdrop root，
// 里面的玻璃采不到页面背景；mask 与 backdrop-filter 也不能共存（docs/liquid-nav-bridge.md 里实测过）。
// 所以形状只能由 clip-path 给出，折射只能由「一张按形状生成的位移图」给出。

export interface StickBlob {
    /** 左上角（局部坐标，px）。 */
    x: number;
    y: number;
    w: number;
    h: number;
    /** 圆角半径（调用方已按短边的一半夹过）。 */
    r: number;
}

export interface StickParams {
    /** 开始粘连的间距（px）：两颗的缝小于它、而且还在缩小，才连成一片。
        平滑并集的平滑量取它的两倍——间距正好等于 attach 时颈消失，语义与参数名一致。 */
    attach: number;
    /** 松开的间距（px）：粘上以后缝大于它才断开。比 attach 大，留出迟滞，免得在阈值上每帧闪。 */
    detach: number;
    /** 平滑并集的平滑量（px，k）：颈有多粗由它定。0 = 取 2 × attach。
        粘着时按当时的缝算（见 liquidStick.ts），所以越近越粗、越远越细——都是同一条连通的路。 */
    smoothing: number;
    /** 折射带宽度（px）：从图形轮廓往内这么宽的一条带做折射。实际按两颗里更窄的玻璃收窄。 */
    bezel: number;
    /** 取样深度 = 折射带宽度 × 它；与文字玻璃一样取 1，折射只在边缘最明显，往内很快收掉。 */
    thickness: number;
    /** 衰减曲线指数：越大折射越贴着轮廓。 */
    gamma: number;
    /** 折射强度 0~1：1 = 轮廓处取到完整深度。 */
    strength: number;
    /** 向腰心收窄的比例 0~1：1 = 腰心的折射带完全消失。 */
    taper: number;
    /** 位移图长边像素（按长边封顶，等比缩小）。 */
    mapLong: number;
    /** 轮廓采样格宽（px）：越小越贴合形状，越贵。 */
    cell: number;
}

export const STICK_PARAMS: StickParams = {
    attach: 18,
    // 迟滞 8px：CSS 过渡里的间距每帧只差零点几像素，阈值挨太近会连断连。
    detach: 26,
    // 0 = 由 attach 推（2 × attach），只有脱离会话的单测 / 预览会用到这个缺省。
    smoothing: 0,
    bezel: 8,
    thickness: 1,
    gamma: 2,
    strength: 1,
    taper: 0.8,
    mapLong: 256,
    cell: 2,
};

// 折射带最多占短边的这一比例：再宽就不是「贴着边缘的一条带」，整块玻璃都在折，边缘和不边缘就没区别了。
const MAX_BEZEL_FRACTION = 0.16;

/** 两颗里更窄的那颗决定折射带宽度：40px 的胶囊按钮只给 6px，不能按大面板的 14px 铺。 */
export const stickBezelFor = (shortSide: number, base: number) => (
    Math.max(2, Math.min(base, shortSide * MAX_BEZEL_FRACTION))
);

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const smoothstep = (edge0: number, edge1: number, value: number) => {
    if (edge1 <= edge0) return value <= edge0 ? 0 : 1;
    const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
};

/** 圆角矩形的 SDF：负值在内部，负得越多离边越远。 */
export const stickBlobDistance = (x: number, y: number, blob: StickBlob) => {
    const hw = blob.w / 2;
    const hh = blob.h / 2;
    const qx = Math.abs(x - blob.x - hw) - hw + blob.r;
    const qy = Math.abs(y - blob.y - hh) - hh + blob.r;
    return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - blob.r;
};

/**
 * 多项式平滑并集：两团离得近时并集轮廓在中间鼓起一条颈，离远了各自复原。
 * attach 是「颈刚好消失的间距」，平滑量取两倍——间距 g、中点上两团各输 g/2，平滑量 k 抹平 k/4，
 * 于是 g/2 < k/4 即 g < k/2 = attach 时才有颈，正好是这个参数的语义。
 */
export const stickUnionDistance = (a: number, b: number, attach: number) => {
    const k = attach * 2;
    if (k <= 0) return Math.min(a, b);
    const h = clamp(0.5 + (b - a) / (2 * k), 0, 1);
    return b + (a - b) * h - k * h * (1 - h);
};

export interface StickSample {
    /** 并集的 SDF：负值在图形内。 */
    f: number;
    /** 两颗里更小的 SDF：≥ 0 表示落在缝里（两颗之外）。 */
    inner: number;
    /** 这一点上生效的折射带宽度（已向腰心收窄）。 */
    bezel: number;
}

/** 取一点上的场：并集距离、缝的判定、这一点上收窄后的折射带宽度。 */
export const sampleStick = (
    x: number,
    y: number,
    a: StickBlob,
    b: StickBlob,
    params: StickParams,
): StickSample => {
    const da = stickBlobDistance(x, y, a);
    const db = stickBlobDistance(x, y, b);
    // 平滑量 k：0 时退回 2 × attach（缝正好在 attach 处收口）。
    const blend = params.smoothing > 0 ? params.smoothing : params.attach * 2;
    const f = stickUnionDistance(da, db, blend / 2);
    const inner = Math.min(da, db);
    // 越往腰心走（离两颗都远）折射带越窄，到腰心收成 taper 的比例。
    const gapness = smoothstep(0, Math.max(params.attach, 1), Math.max(inner, 0));
    return { f, inner, bezel: params.bezel * (1 - params.taper * gapness) };
};

/** 位移图的取样步长（px）：要足够小才能跟住内凹的腰，又不能把 8 位量化吃掉。 */
const NORMAL_STEP = 0.75;

/** 场的法线（屏幕坐标、y 向下），指向图形外部。缺省朝 (+1, 0)，退化点不会算出 NaN。 */
export const stickNormal = (x: number, y: number, a: StickBlob, b: StickBlob, params: StickParams) => {
    const step = NORMAL_STEP;
    const dx = sampleStick(x + step, y, a, b, params).f - sampleStick(x - step, y, a, b, params).f;
    const dy = sampleStick(x, y + step, a, b, params).f - sampleStick(x, y - step, a, b, params).f;
    const len = Math.hypot(dx, dy);
    if (!len) return { x: 1, y: 0 };
    return { x: dx / len, y: dy / len };
};

/**
 * 一点上的取样深度（px）：与文字玻璃（liquidglasstext.ts）同一套曲线——
 * 边缘处最深，往里按 (1 - t/bezel)^gamma 衰减，到折射带内边界归零。
 * 图形外一律 0（移交给位移图的中性值），否则轮廓外会凭空出现一圈位移。
 */
export const stickSampleDepth = (sample: StickSample, params: StickParams) => {
    if (sample.f > 0) return 0;
    const bezel = Math.max(sample.bezel, 0.5);
    const t = clamp(-sample.f, 0, bezel);
    const m = Math.pow(1 - t / bezel, params.gamma);
    return bezel * params.thickness * m * params.strength;
};

export interface StickBounds {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface StickGrid {
    ox: number;
    oy: number;
    cell: number;
    cols: number;
    rows: number;
    /** 并集 SDF（逐顶点）。 */
    f: Float32Array;
    /** min(两颗的 SDF)（逐顶点）。 */
    inner: Float32Array;
}

/** 按格宽把场采样成一张顶点网格；后面的等值线、位移图都读它。 */
export const sampleStickGrid = (
    a: StickBlob,
    b: StickBlob,
    bounds: StickBounds,
    params: StickParams,
): StickGrid => {
    const cell = Math.max(params.cell, 0.5);
    const cols = Math.max(2, Math.ceil(bounds.w / cell) + 1);
    const rows = Math.max(2, Math.ceil(bounds.h / cell) + 1);
    const f = new Float32Array(cols * rows);
    const inner = new Float32Array(cols * rows);
    for (let row = 0; row < rows; row++) {
        const y = bounds.y + row * cell;
        for (let col = 0; col < cols; col++) {
            const x = bounds.x + col * cell;
            const sample = sampleStick(x, y, a, b, params);
            const index = row * cols + col;
            f[index] = sample.f;
            inner[index] = sample.inner;
        }
    }
    return { ox: bounds.x, oy: bounds.y, cell, cols, rows, f, inner };
};

/**
 * 「要重画」的区域：并集轮廓往内 bezel 的那条带 + 两颗之间的缝。
 * 两颗玻璃深处（离边超过 bezel）不在这里——那里由玻璃自己的模糊与底色盖着，
 * 重画会把玻璃里的图标一起糊掉。
 */
export const paintField = (f: number, inner: number, bezel: number) => (
    Math.max(f, Math.min(-(f + bezel), -inner))
);

/** 只有缝：并集之内、两颗之外。这是液桥要补底色与模糊的那一段。 */
export const neckField = (f: number, inner: number) => Math.max(f, -inner);

export interface ContourPoint {
    x: number;
    y: number;
}

export interface Contour {
    points: ContourPoint[];
    closed: boolean;
}

const CROSS_EPSILON = 1e-6;

const interpolate = (v0: number, v1: number, level: number) => {
    const span = v1 - v0;
    if (Math.abs(span) < CROSS_EPSILON) return 0.5;
    return clamp((level - v0) / span, 0, 1);
};

interface Segment {
    a: ContourPoint;
    b: ContourPoint;
}

/** 一个单元里四条边的过零位置（顺序固定：上、右、下、左）。 */
const cellCrossings = (
    grid: StickGrid,
    values: Float32Array,
    level: number,
    col: number,
    row: number,
) => {
    const { cell, cols } = grid;
    const x0 = grid.ox + col * cell;
    const y0 = grid.oy + row * cell;
    const x1 = x0 + cell;
    const y1 = y0 + cell;
    const index = row * cols + col;
    const v0 = values[index];
    const v1 = values[index + 1];
    const v2 = values[index + cols + 1];
    const v3 = values[index + cols];
    const points: ContourPoint[] = [];
    if ((v0 < level) !== (v1 < level)) {
        points.push({ x: x0 + cell * interpolate(v0, v1, level), y: y0 });
    }
    if ((v1 < level) !== (v2 < level)) {
        points.push({ x: x1, y: y0 + cell * interpolate(v1, v2, level) });
    }
    if ((v3 < level) !== (v2 < level)) {
        points.push({ x: x0 + cell * interpolate(v3, v2, level), y: y1 });
    }
    if ((v0 < level) !== (v3 < level)) {
        points.push({ x: x0, y: y0 + cell * interpolate(v0, v3, level) });
    }
    return points;
};

/**
 * 等值线（marching squares）。返回若干条闭合折线，坐标是格子的绝对坐标。
 * 方向由「内部在左」统一约定，于是孔洞自然与外壳反绕向——非零填充规则下拼成一个带洞的路径。
 */
export const traceContour = (grid: StickGrid, values: Float32Array, level = 0): Contour[] => {
    const segments: Segment[] = [];
    for (let row = 0; row < grid.rows - 1; row++) {
        for (let col = 0; col < grid.cols - 1; col++) {
            const points = cellCrossings(grid, values, level, col, row);
            if (points.length === 2) {
                segments.push({ a: points[0], b: points[1] });
            } else if (points.length === 4) {
                // 鞍点：用单元中心的场值决定两条线段怎么配对，否则会连出交叉的“蝴蝶结”。
                const index = row * grid.cols + col;
                const center = (
                    values[index] + values[index + 1] + values[index + 2 * grid.cols + 1] + values[index + grid.cols]
                ) / 4;
                const pairFirst = center < level;
                segments.push(pairFirst
                    ? { a: points[0], b: points[3] }
                    : { a: points[0], b: points[1] });
                segments.push(pairFirst
                    ? { a: points[1], b: points[2] }
                    : { a: points[2], b: points[3] });
            }
        }
    }
    return orientContours(joinSegments(segments));
};

const pointKey = (point: ContourPoint) => `${Math.round(point.x * 8)}:${Math.round(point.y * 8)}`;

const signedArea = (points: ContourPoint[]) => {
    let area = 0;
    for (let index = 0; index < points.length; index++) {
        const current = points[index];
        const next = points[(index + 1) % points.length];
        area += current.x * next.y - next.x * current.y;
    }
    return area / 2;
};

const pointInPolygon = (point: ContourPoint, polygon: ContourPoint[]) => {
    let inside = false;
    for (let index = 0, prev = polygon.length - 1; index < polygon.length; prev = index++) {
        const a = polygon[index];
        const b = polygon[prev];
        if ((a.y > point.y) !== (b.y > point.y)
            && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
            inside = !inside;
        }
    }
    return inside;
};

/**
 * 把散落的线段接成折线。线段方向是随机的（每格按自己的过零点顺序给两端），
 * 所以按「端点」登记、取另一端继续走，不能只认「起点接终点」。
 */
const joinSegments = (segments: Segment[]): Contour[] => {
    const byPoint = new Map<string, number[]>();
    segments.forEach((segment, index) => {
        for (const point of [segment.a, segment.b]) {
            const key = pointKey(point);
            const bucket = byPoint.get(key);
            if (bucket) bucket.push(index);
            else byPoint.set(key, [index]);
        }
    });
    const used = new Uint8Array(segments.length);
    const stepFrom = (point: ContourPoint) => {
        const bucket = byPoint.get(pointKey(point));
        if (!bucket) return null;
        for (const index of bucket) {
            if (used[index]) continue;
            used[index] = 1;
            const segment = segments[index];
            return pointKey(segment.a) === pointKey(point) ? segment.b : segment.a;
        }
        return null;
    };
    const contours: Contour[] = [];

    for (let start = 0; start < segments.length; start++) {
        if (used[start]) continue;
        used[start] = 1;
        const points: ContourPoint[] = [segments[start].a, segments[start].b];
        for (let guard = 0; guard < segments.length; guard++) {
            const next = stepFrom(points[points.length - 1]);
            if (!next) break;
            points.push(next);
        }
        for (let guard = 0; guard < segments.length; guard++) {
            const previous = stepFrom(points[0]);
            if (!previous) break;
            points.unshift(previous);
        }
        const closed = points.length > 3 && pointKey(points[0]) === pointKey(points[points.length - 1]);
        if (closed) points.pop();
        // 少于三个点的碎屑（斜着擦过一格）丢掉，留在路径里只会让 clip-path 变长。
        if (points.length >= 3) contours.push({ points, closed });
    }
    return contours;
};

/**
 * 定向：外壳统一正绕、孔洞反绕，非零填充才能把「玻璃深处不重画」挖成洞。
 * 嵌套层数为奇数的是孔——往里的那两条孔正好是两颗玻璃的内部。
 */
const orientContours = (contours: Contour[]): Contour[] => {
    const closed = contours.filter(contour => contour.closed);
    if (closed.length < 2) return contours;
    for (const contour of closed) {
        let depth = 0;
        for (const other of closed) {
            if (other === contour) continue;
            if (pointInPolygon(contour.points[0], other.points)) depth++;
        }
        const area = signedArea(contour.points);
        const wantPositive = depth % 2 === 0;
        if ((area > 0) !== wantPositive) contour.points.reverse();
    }
    return contours;
};

/** 把一组折线打成一条 clip-path 路径串；坐标相对 (originX, originY)。 */
export const contourToPath = (contours: Contour[], originX: number, originY: number) => {
    const parts: string[] = [];
    for (const contour of contours) {
        if (contour.points.length < 3) continue;
        const [first, ...rest] = contour.points;
        parts.push(`M ${(first.x - originX).toFixed(1)} ${(first.y - originY).toFixed(1)}`);
        for (const point of rest) {
            parts.push(`L ${(point.x - originX).toFixed(1)} ${(point.y - originY).toFixed(1)}`);
        }
        parts.push('Z');
    }
    return parts.join(' ');
};

const formatPoint = (value: number) => value.toFixed(1);

/**
 * 把一组折线打成平滑的 clip-path：每个顶点用一段二次贝塞尔接到相邻两点的中点。
 * 格宽 2px 的折线直接连会在圆角处留下看得见的台阶，中点法把台阶抹圆而路径点数不变。
 * 没闭合的折线按原样连直线——开口的轮廓不该被自动裹成环。
 */
export const contourToSmoothPath = (contours: Contour[], originX: number, originY: number) => {
    const parts: string[] = [];
    for (const contour of contours) {
        const points = contour.points;
        if (points.length < 3) continue;
        // 贴着取样边界的等值线不会自己闭合（走出网格就断了）：这里照样收口，
        // 那条直边落在覆盖层外面，看不见；不补的话 clip-path 的描边会缺一段。
        const at = (index: number) => points[(index + points.length) % points.length];
        const first = at(0);
        const last = at(points.length - 1);
        parts.push(`M ${formatPoint((first.x + last.x) / 2 - originX)} ${formatPoint((first.y + last.y) / 2 - originY)}`);
        for (let index = 0; index < points.length; index++) {
            const current = at(index);
            const next = at(index + 1);
            parts.push(
                `Q ${formatPoint(current.x - originX)} ${formatPoint(current.y - originY)}`
                + ` ${formatPoint((current.x + next.x) / 2 - originX)} ${formatPoint((current.y + next.y) / 2 - originY)}`,
            );
        }
        parts.push('Z');
    }
    return parts.join(' ');
};

export interface StickMap {
    /** 位移图（PNG data URL）。 */
    url: string;
    /** feDisplacementMap 的 scale。 */
    scale: number;
    width: number;
    height: number;
}

/**
 * 从场里画位移图：R 存 x 位移、G 存 y 位移，128 是中性。
 * 与 liquidglass 的位移图同一套编码（maxD 归一化到 8 位），所以 feDisplacementMap 的 scale 语义一致。
 */
export const buildStickDisplacementMap = (
    a: StickBlob,
    b: StickBlob,
    bounds: StickBounds,
    params: StickParams,
): StickMap => {
    const k = Math.min(1, params.mapLong / Math.max(bounds.w, bounds.h, 1));
    const width = Math.max(1, Math.round(bounds.w * k));
    const height = Math.max(1, Math.round(bounds.h * k));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('[liquidstick] 2d canvas context unavailable');
    const image = ctx.createImageData(width, height);
    const data = image.data;
    const stepX = bounds.w / width;
    const stepY = bounds.h / height;
    const rawX = new Float32Array(width * height);
    const rawY = new Float32Array(width * height);
    let maxD = 0.0001;
    // 取样深度上限：位移是往图形里面取的，取太深就把中间的内容也拖过来了，
    // 看上去整块玻璃都在折——折射只能发生在边缘。上限跟着两颗里更窄的那颗走。
    const depthLimit = Math.min(a.w, a.h, b.w, b.h) * 0.22;

    for (let row = 0; row < height; row++) {
        const y = bounds.y + (row + 0.5) * stepY;
        for (let col = 0; col < width; col++) {
            const x = bounds.x + (col + 0.5) * stepX;
            const index = row * width + col;
            const sample = sampleStick(x, y, a, b, params);
            const depth = Math.min(stickSampleDepth(sample, params), depthLimit);
            if (depth === 0) continue;
            const normal = stickNormal(x, y, a, b, params);
            // 采样往图形内部走（法线反向），轮廓处的内容被压到边上 —— 与玻璃边缘同一套方向。
            const dx = -normal.x * depth;
            const dy = -normal.y * depth;
            rawX[index] = dx;
            rawY[index] = dy;
            maxD = Math.max(maxD, Math.abs(dx), Math.abs(dy));
        }
    }

    const scale = maxD * 2;
    for (let index = 0, pixel = 0; index < rawX.length; index++, pixel += 4) {
        data[pixel] = clamp(rawX[index] / scale + 0.5, 0, 1) * 255;
        data[pixel + 1] = clamp(rawY[index] / scale + 0.5, 0, 1) * 255;
        data[pixel + 2] = 128;
        data[pixel + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return { url: canvas.toDataURL(), scale, width, height };
};
