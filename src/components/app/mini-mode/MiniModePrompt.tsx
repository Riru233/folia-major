import React from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { MiniModePrompt as MiniModePromptKind } from './miniModePromptState';
import { useMiniModeAnswer } from './useMiniModePrompt';

// src/components/app/mini-mode/MiniModePrompt.tsx
// 迷你播放器的提示页：主进程把窗口缩成 600×250 后整窗只画这一页，问「进不进去 / 出不出来」。
// 它盖住整个应用（窗口在这一刻就是这一页），所以不走弹窗外框，也不受下面那些层的 z 序影响。

type MiniModePromptProps = {
    prompt: MiniModePromptKind;
    isDaylight: boolean;
};

const MiniModePrompt: React.FC<MiniModePromptProps> = ({ prompt, isDaylight }) => {
    const { t } = useTranslation();
    const answer = useMiniModeAnswer();
    const isEnter = prompt === 'enter';
    const Icon = isEnter ? Minimize2 : Maximize2;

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
                backgroundColor: 'color-mix(in srgb, var(--bg-color) 70%, transparent)',
                color: 'var(--text-primary)',
            }}
        >
            <div className="flex items-center gap-2.5">
                <Icon size={18} className="shrink-0 opacity-80" />
                <h2 id="mini-mode-prompt-title" className="truncate text-[15px] font-medium">{title}</h2>
            </div>
            <p className="text-[12.5px] leading-5 opacity-70">{description}</p>
            <div className="mt-1 flex items-center justify-end gap-2">
                <button
                    type="button"
                    onClick={() => answer(false)} data-glass data-glass-light data-glass-jelly data-glass-bend="5"
                    className={`h-8 rounded-full px-3 text-[13px] ${
                        isDaylight ? 'bg-black/5 hover:bg-black/10' : 'bg-white/10 hover:bg-white/15'
                    }`}
                >
                    {stay}
                </button>
                <button
                    data-glass data-glass-light data-glass-jelly data-glass-bend="5"
                    type="button"
                    data-autofocus
                    onClick={() => answer(true)}
                    className="h-8 rounded-full px-3 text-[13px] transition-opacity hover:opacity-90"
                    style={{ backgroundColor: 'color-mix(var(--text-accent) 60%,transparent)' }}
                >
                    {confirm}
                </button>
            </div>
        </div>
    );
};

export default MiniModePrompt;
