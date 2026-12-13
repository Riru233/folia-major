import { describe, expect, it } from 'vitest';
import {
    STICK_PARAMS,
    contourToPath,
    contourToSmoothPath,
    neckField,
    paintField,
    sampleStick,
    sampleStickGrid,
    stickBezelFor,
    stickBlobDistance,
    stickNormal,
    stickSampleDepth,
    stickUnionDistance,
    traceContour,
    type StickBlob,
} from '../../../src/shinoinject/liquidStickField';

// 液态粘连的场：两颗玻璃什么时候连成一片、什么时候断开、折射往哪边取、颈上折射带宽怎么收。
const params = { ...STICK_PARAMS };

const blob = (x: number, y: number, size = 40): StickBlob => ({ x, y, w: size, h: size, r: size / 2 });

// 竖着叠的两颗：上边那颗占 0..40，下边那颗从 top 开始。
const stacked = (top: number) => [blob(0, 0), blob(0, top)] as const;

describe('液态粘连的场', () => {
    it('缝小于 merge 时中点在图形内：两颗连成一片', () => {
        const [a, b] = stacked(48);
        const mid = sampleStick(20, 44, a, b, params);
        expect(mid.f).toBeLessThan(0);
        // 中点在两颗之外，属于「缝」，颈的底色与模糊要铺在这里。
        expect(mid.inner).toBeGreaterThan(0);
    });

    it('缝大于 merge 时中点在图形外：颈断开', () => {
        const [a, b] = stacked(48 + params.attach + 4);
        const mid = sampleStick(20, 44 + (params.attach + 4) / 2, a, b, params);
        expect(mid.f).toBeGreaterThan(0);
    });

    it('交换两颗算出来是同一个场（并集对称）', () => {
        const [a, b] = stacked(50);
        for (const [x, y] of [[20, 45], [8, 30], [34, 62]] as const) {
            expect(sampleStick(x, y, a, b, params).f).toBeCloseTo(sampleStick(x, y, b, a, params).f, 6);
        }
    });

    it('两颗离得远时等值线是两条，靠近时并成一条', () => {
        const bounds = { x: -12, y: -12, w: 64, h: 184 };
        const far = stacked(110);
        const farGrid = sampleStickGrid(far[0], far[1], bounds, params);
        const farContours = traceContour(farGrid, farGrid.f);
        expect(farContours.length).toBe(2);

        const near = stacked(48);
        const nearGrid = sampleStickGrid(near[0], near[1], bounds, params);
        const nearContours = traceContour(nearGrid, nearGrid.f);
        expect(nearContours.length).toBe(1);
        expect(nearContours[0].closed).toBe(true);
        expect(nearContours[0].points.length).toBeGreaterThan(12);
    });

    it('折射往图形内部取：轮廓处的法线朝外，位移是它的反方向', () => {
        const [a, b] = stacked(48);
        // 上边那颗的上边缘（y = 0）往内 3px：法线朝 -y（向外），取样点往 +y（里面）走。
        const normal = stickNormal(20, 3, a, b, params);
        expect(normal.y).toBeLessThan(-0.9);
        const sample = sampleStick(20, 3, a, b, params);
        expect(stickSampleDepth(sample, params)).toBeGreaterThan(0);
    });

    it('图形外没有位移，深处也回到 0：只有贴着轮廓的那一条带在折', () => {
        const [a, b] = stacked(48);
        expect(stickSampleDepth(sampleStick(20, 120, a, b, params), params)).toBe(0);
        expect(stickSampleDepth(sampleStick(20, 20, a, b, params), params)).toBe(0);
        // 边缘 1px 处最深，到折射带内边界归零——与文字玻璃同一条衰减曲线。
        const edge = stickSampleDepth(sampleStick(20, 1, a, b, params), params);
        const inside = stickSampleDepth(sampleStick(20, params.bezel - 1, a, b, params), params);
        expect(edge).toBeGreaterThan(inside);
        expect(inside).toBeLessThan(edge * 0.2);
    });

    it('折射带向腰心收窄：腰上比轮廓处窄', () => {
        const [a, b] = stacked(64);
        const atEdge = sampleStick(20, 40, a, b, params);
        const atWaist = sampleStick(20, 52, a, b, params);
        expect(atWaist.inner).toBeGreaterThan(atEdge.inner);
        expect(atWaist.bezel).toBeLessThan(atEdge.bezel * 0.85);
    });

    it('要重画的区域含缝与轮廓带，不含两颗深处（那里由玻璃自己盖着）', () => {
        const [a, b] = stacked(48);
        const at = (x: number, y: number) => {
            const sample = sampleStick(x, y, a, b, params);
            return { paint: paintField(sample.f, sample.inner, params.bezel), neck: neckField(sample.f, sample.inner) };
        };
        expect(at(20, 44).paint).toBeLessThanOrEqual(0); // 缝
        expect(at(20, 44).neck).toBeLessThanOrEqual(0);
        expect(at(20, 3).paint).toBeLessThanOrEqual(0); // 贴着轮廓的那条带
        expect(at(20, 3).neck).toBeGreaterThan(0); // 但不在缝里
        expect(at(20, 20).paint).toBeGreaterThan(0); // 深处不重画
        expect(at(70, 44).paint).toBeGreaterThan(0); // 图形外
    });

    it('路径串坐标有限、首尾闭合', () => {
        const [a, b] = stacked(48);
        const bounds = { x: -12, y: -12, w: 64, h: 100 };
        const grid = sampleStickGrid(a, b, bounds, params);
        const path = contourToPath(traceContour(grid, grid.f), bounds.x, bounds.y);
        expect(path.startsWith('M ')).toBe(true);
        expect(path.endsWith('Z')).toBe(true);
        expect(path).not.toContain('NaN');
    });

    it('平滑路径把每个顶点接成一段二次贝塞尔，首尾闭合', () => {
        const [a, b] = stacked(48);
        const bounds = { x: -12, y: -12, w: 64, h: 100 };
        const grid = sampleStickGrid(a, b, bounds, params);
        const path = contourToSmoothPath(traceContour(grid, grid.f), bounds.x, bounds.y);
        expect(path.startsWith('M ')).toBe(true);
        expect(path.endsWith('Z')).toBe(true);
        expect((path.match(/Q /g) ?? []).length).toBeGreaterThan(12);
        expect(path).not.toContain('NaN');
    });

    it('圆角按短边一半算：胶囊两端的距离与半圆一致', () => {
        const pill: StickBlob = { x: 0, y: 0, w: 120, h: 40, r: 20 };
        // 左端圆心 (20, 20) 往外 10px 的点，SDF 应当正好是 10。
        expect(stickBlobDistance(-10, 20, pill)).toBeCloseTo(10, 6);
        expect(stickBlobDistance(20, 20, pill)).toBeCloseTo(-20, 6);
    });

    it('折射带跟着窄的那颗收：短边 40 的按钮只给短边的 16%', () => {
        expect(stickBezelFor(40, 14)).toBeCloseTo(6.4, 5);
        expect(stickBezelFor(400, 14)).toBe(14);
        // 再窄也要留 2px 的带，否则位移图上一条像素都没有，折射等于关掉。
        expect(stickBezelFor(6, 14)).toBe(2);
    });

    it('平滑并集在相距很远时退化成普通并集', () => {
        // 平滑量只看两颗的间距，不看绝对远近：SDF 差远大于 merge 时就等于取小。
        expect(stickUnionDistance(0, params.attach * 4, params.attach)).toBeCloseTo(0, 3);
    });
});
