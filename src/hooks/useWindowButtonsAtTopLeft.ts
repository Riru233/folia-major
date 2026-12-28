import { useNativeTrafficLights } from './useNativeTrafficLights';

// 窗口按钮恒在右侧；只有 macOS 系统红绿灯在左上角，此时页面左上角返回按钮下移让开。
export const useWindowButtonsAtTopLeft = (): boolean => {
    const nativeTrafficLights = useNativeTrafficLights();
    return typeof window !== 'undefined' && Boolean(window.electron) && nativeTrafficLights;
};
