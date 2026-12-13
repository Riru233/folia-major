// src/shinoinject/glassShadow.ts
// 「液态粘连」期间临时摘掉容器的 box-shadow，断开后按快照写回。
// 与 outline 同理：只改内联 box-shadow，CSS 类里定的那条被 none 压住，写回时删掉内联就回到原样。
// 合并后的整体阴影由覆盖层沿并集轮廓画，不能让两颗各自的矩形阴影留在液桥上。

export interface ShadowLook {
    color: string;
    offsetX: number;
    offsetY: number;
    blur: number;
}

export interface ShadowSuppression {
    /** 容器原本那条阴影的外观，给覆盖层沿并集轮廓重画。 */
    look: ShadowLook | null;
    /** 重渲染把内联阴影写回来时再压一次。 */
    ensure: () => void;
    /** 按快照写回；可重复调用。 */
    restore: () => void;
}

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

// 取第一条非 inset 阴影。颜色里的逗号在括号内，regex 用 rgba?\(...\) 整体吃掉，不会被当成多条。
const SHADOW_PATTERN = /(?:^|,)\s*(inset\s+)?(rgba?\([^)]*\)|hsla?\([^)]*\)|#[\da-fA-F]+|[a-zA-Z]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?/;

/** 元素当前第一条可见阴影；透明或 inset 不算。 */
export const readShadowLook = (element: HTMLElement): ShadowLook | null => {
    const raw = getComputedStyle(element).boxShadow;
    if (!raw || raw === 'none') return null;
    const match = SHADOW_PATTERN.exec(raw);
    if (!match || match[1]) return null;
    const color = match[2];
    const alpha = Number(/,\s*([\d.]+)\s*\)$/.exec(color)?.[1] ?? 1);
    if (!color || color === TRANSPARENT || color === 'transparent' || alpha <= 0) return null;
    return {
        color,
        offsetX: Number(match[3]) || 0,
        offsetY: Number(match[4]) || 0,
        blur: Math.max(0, Number(match[5]) || 0),
    };
};

/** 摘掉这些元素的阴影，返回外观与写回函数。 */
export const suppressShadows = (elements: readonly (HTMLElement | null)[]): ShadowSuppression => {
    const saved: Array<{ element: HTMLElement; value: string; priority: string }> = [];
    let look: ShadowLook | null = null;
    for (const element of elements) {
        if (!element || saved.some(entry => entry.element === element)) continue;
        const own = readShadowLook(element);
        if (own && (!look || own.blur > look.blur)) look = own;
        saved.push({
            element,
            value: element.style.getPropertyValue('box-shadow'),
            priority: element.style.getPropertyPriority('box-shadow'),
        });
        // CSS 类里的阴影也可能是 !important，内联必须同优先级才压得住。
        element.style.setProperty('box-shadow', 'none', 'important');
    }
    return {
        look,
        ensure: () => {
            for (const entry of saved) {
                if (entry.element.style.getPropertyValue('box-shadow') !== 'none') {
                    entry.element.style.setProperty('box-shadow', 'none', 'important');
                }
            }
        },
        restore: () => {
            for (const entry of saved) {
                if (entry.value === '') entry.element.style.removeProperty('box-shadow');
                else entry.element.style.setProperty('box-shadow', entry.value, entry.priority);
            }
        },
    };
};
