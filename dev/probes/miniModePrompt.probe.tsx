import React, { useLayoutEffect } from 'react';
import MiniModePrompt from '../../src/components/app/mini-mode/MiniModePrompt';
import type { ProbeDefinition } from './definition';

// dev/probes/miniModePrompt.probe.tsx
// 迷你播放器提示页在 os27 边框材质下的样子：提示页自己会 useGlass() 给按钮挂液态玻璃滤镜，
// 而 os27 的左右描边伪元素必须贴在按钮自己身上，不能退到 fixed 的整窗根上拉出一圈幽灵边框。
// 浅色底是为了让深色半透明描边看得清（深色探针页上看不出差异）。

const MiniModePromptProbe: React.FC = () => {
    useLayoutEffect(() => {
        const root = document.documentElement;
        const previousBorder = root.dataset.glassBorder;
        const previousBg = root.style.getPropertyValue('--bg-color');
        root.dataset.glassBorder = 'os27';
        root.style.setProperty('--bg-color', '#fafaf9');
        return () => {
            if (previousBorder === undefined) delete root.dataset.glassBorder;
            else root.dataset.glassBorder = previousBorder;
            if (previousBg === '') root.style.removeProperty('--bg-color');
            else root.style.setProperty('--bg-color', previousBg);
        };
    }, []);
    return (
        <>
            <div aria-hidden="true" className="fixed inset-0 bg-[#fafaf9]" />
            <MiniModePrompt prompt="exit" isDaylight />
        </>
    );
};

const definition: ProbeDefinition = {
    id: 'miniModePrompt',
    title: '迷你模式 · 提示页边框',
    description: 'os27 边框材质下，提示页按钮有液态玻璃滤镜，描边伪元素贴在按钮自己身上，不铺满整窗。',
    Component: MiniModePromptProbe,
};

export default definition;
