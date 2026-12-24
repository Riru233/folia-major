import React from 'react';
import { useTranslation } from 'react-i18next';
import type { MiniModePrompt as MiniModePromptKind } from './miniModePromptState';
import { useMiniModeAnswer } from './useMiniModePrompt';
import { useGlass } from '../../../shinoinject/useGlass';

// src/components/app/mini-mode/MiniModePrompt.tsx
// 迷你播放器的提示页：主进程把窗口缩成 600×180 后整窗只画这一页，问「进不进去 / 出不出来」。
// 它盖住整个应用（窗口在这一刻就是这一页），所以不走弹窗外框，也不受下面那些层的 z 序影响。

type MiniModePromptProps = {
    prompt: MiniModePromptKind;
    isDaylight: boolean;
};

const MiniModePrompt: React.FC<MiniModePromptProps> = ({ prompt, isDaylight }) => {
    const { t } = useTranslation();
    const answer = useMiniModeAnswer();
    const isEnter = prompt === 'enter';
    // 提示页在窗口动画里才挂载，别的组件不会在这时 commit 来扫它：自己扫一遍，按钮的
    // data-glass 才挂得上液态玻璃（折射 / 模糊 / 光效），不然只剩 CSS 的描边与阴影。
    useGlass();

    const title = isEnter ? t('miniMode.enterTitle') : t('miniMode.exitTitle');
    const description = isEnter ? t('miniMode.enterDescription') : t('miniMode.exitDescription');
    const stay = isEnter ? t('miniMode.stayNormal') : t('miniMode.stayMini');
    const confirm = isEnter ? t('miniMode.enterConfirm') : t('miniMode.exitConfirm');

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mini-mode-prompt-title"
            className="fixed inset-0 z-[10050] flex flex-col justify-center gap-3 px-6 py-4"
            style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-color) 60%, transparent)',
                color: 'var(--text-primary)',
            }}
        >
            <div className="flex items-center gap-2.5">
                <h2 id="mini-mode-prompt-title" className="truncate text-[20px] font-medium">{title}</h2>
            </div>
            <p className="text-[16px] leading-5 opacity-70">{description}</p>
            <div className="w-full mt-1 flex items-center gap-2">
                {/* relative：按钮自己必须是定位祖先。os27 的左右描边伪元素是 absolute + inset:-1px，
                    按钮 static 且没有 backdrop-filter（安全 / 节能等软禁用状态）时会挂到 fixed 的整窗根上，
                    按 rounded-full 拉出一圈幽灵边框。 */}
                <button
                    type="button"
                    onClick={() => answer(false)} data-glass data-glass-light data-glass-jelly data-glass-bend="5" data-glass-bg-global="false"
                    className={`relative h-9 rounded-full flex-1 px-3 text-[15px] ${
                        isDaylight ? 'bg-black/5 hover:bg-black/10' : 'bg-white/10 hover:bg-white/15'
                    }`}
                >
                    {stay}
                </button>
                <button
                    data-glass data-glass-light data-glass-jelly data-glass-bend="5" data-glass-bg-global="false"
                    type="button"
                    data-autofocus
                    onClick={() => answer(true)}
                    className="relative h-9 rounded-full flex-1 px-3 text-[15px] transition-opacity hover:opacity-90"
                    style={{ backgroundColor: 'color-mix(var(--text-accent) 40%,transparent)' }}
                >
                    {confirm}
                </button>
            </div>
        </div>
    );
};

export default MiniModePrompt;
