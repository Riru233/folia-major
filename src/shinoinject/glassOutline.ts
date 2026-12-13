// src/shinoinject/glassOutline.ts
// 「液态粘连」期间临时摘掉容器的 outline，断开后按快照写回。
//
// 只动 outline-style 这一条内联属性：它压住样式表里定下的描边，width / color / offset 的内联值
// 与 !important 优先级一概不碰。写回时逐条还原按下前的快照（原值是空串就 removeProperty，交还给样式表），
// 所以描边来自 CSS 类、来自 React 内联这两种都能恢复成原样——松手后 style 里不会留下融合的痕迹。

export interface OutlineLook {
    color: string;
    width: number;
}

export interface OutlineSuppression {
    /** 合并轮廓要画的描边外观：取有描边的那一颗（两颗都有时取更宽的那条）。 */
    look: OutlineLook | null;
    /** 重渲染可能把内联 outline 写回来：每帧确认一次仍然是 none。 */
    ensure: () => void;
    /** 写回快照；可重复调用，写回的是同一份值。 */
    restore: () => void;
}

// 一条 outline 简写能展开出的全部内联长属性：快照与写回都按这四条走，简写不在其中。
const OUTLINE_PROPS = ['outline-style', 'outline-width', 'outline-color', 'outline-offset'] as const;

const TRANSPARENT = 'rgba(0, 0, 0, 0)';

interface SavedOutline {
    element: HTMLElement;
    props: Array<{ name: string; value: string; priority: string }>;
}

/** 元素当前画出来的描边；没有可见描边（宽度 0 / style none / 全透明）时返回 null。 */
export const readOutlineLook = (element: HTMLElement): OutlineLook | null => {
    const style = getComputedStyle(element);
    const width = Number.parseFloat(style.outlineWidth) || 0;
    if (width <= 0 || style.outlineStyle === 'none' || style.outlineStyle === 'hidden') return null;
    const color = style.outlineColor;
    if (!color || color === TRANSPARENT) return null;
    return { color, width };
};

/**
 * 摘掉这些元素的可见描边，返回外观与写回函数。
 * 传进来的元素无论有没有描边都会被记一份快照：写回时空快照等于没动过，调用方不用先判断。
 */
export const suppressOutlines = (elements: readonly (HTMLElement | null)[]): OutlineSuppression => {
    const saved: SavedOutline[] = [];
    let look: OutlineLook | null = null;

    for (const element of elements) {
        if (!element || saved.some(entry => entry.element === element)) continue;
        const own = readOutlineLook(element);
        if (own && (!look || own.width > look.width)) look = own;
        const props = OUTLINE_PROPS.map(name => ({
            name,
            value: element.style.getPropertyValue(name),
            priority: element.style.getPropertyPriority(name),
        }));
        saved.push({ element, props });
        element.style.setProperty('outline-style', 'none');
    }

    return {
        look,
        ensure: () => {
            for (const entry of saved) {
                if (entry.element.style.getPropertyValue('outline-style') !== 'none') {
                    entry.element.style.setProperty('outline-style', 'none');
                }
            }
        },
        restore: () => {
            for (const entry of saved) {
                for (const prop of entry.props) {
                    if (prop.value === '') entry.element.style.removeProperty(prop.name);
                    else entry.element.style.setProperty(prop.name, prop.value, prop.priority);
                }
            }
        },
    };
};
