import { useEffect, useState } from 'react';

// src/hooks/useUpdateIndicator.ts

export type UpdateIndicatorKind = 'available' | 'future' | null;

// 首页更新提示：开着更新检查、且用户还没在设置里看过它时，返回提示的种类。
// 'available' 是云端有新版本；'future' 是本地版本比云端 release 还高（未来版本/测试版）。
// 设置面板打开后会 markUpdateSeen，经 onUpdateStatusChanged 推回来，提示随之消失。非桌面端恒为 null。
export function useUpdateIndicator(): UpdateIndicatorKind {
    const [updateStatus, setUpdateStatus] = useState<ElectronUpdateStatus | null>(null);

    useEffect(() => {
        if (!window.electron?.getUpdateStatus) {
            return;
        }

        let disposed = false;

        window.electron.getUpdateStatus().then((status) => {
            if (!disposed) {
                setUpdateStatus(status);
            }
        }).catch(() => {
            if (!disposed) {
                setUpdateStatus(null);
            }
        });

        const unsubscribe = window.electron.onUpdateStatusChanged?.((status) => {
            setUpdateStatus(status);
        });

        return () => {
            disposed = true;
            unsubscribe?.();
        };
    }, []);

    if (!updateStatus?.updateCheckEnabled || updateStatus.updateSeen) {
        return null;
    }
    if (updateStatus.status === 'future') {
        return 'future';
    }
    return updateStatus.availableVersion ? 'available' : null;
}
