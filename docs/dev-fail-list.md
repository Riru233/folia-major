# 开发失败功能清单

记录**尝试过但因技术不可行或效果不达标而回滚**的功能，避免重复踩坑。只记失败项；需求调整后成功交付的不算在这里。

状态截至 2026-12-06。相关代码已全部回滚，工作树干净，HEAD 为 `421fb7180 fix(window): 调整触控时窗口按钮的动作`。

---

## 1. hover 最大化按钮弹出 Win11 贴靠布局

**目标**：鼠标悬停自绘的最大化按钮时，弹出 Windows 11 的 Snap Layouts 原生 flyout， hover 即可选半屏 / 四分之一屏。

**结果**：判定不可行，三条路径全部作废并回滚。

### 尝试过的路径

1. **`BrowserWindow.showWindowMenu()`**（最初方案，文章推荐）
   - 参考资料：<https://www.volcengine.com/article/1250537>，声称 Electron 14 起支持。
   - 实测 Electron 43.7.5：运行时列出 `BrowserWindow` 原型链，`showWindowMenu` / `showSystemMenu` 均为 `undefined`；跟菜单 / 贴靠相关的只有 `isSnapped()` / `snapped` / `setTitleBarOverlay`。官方 `electron.d.ts`、在线文档、`electron.exe` 里也搜不到这个符号。文章说法不成立。

2. **模拟 Win+Z**（主方案，Windows 11 build ≥ 22000）
   - 新增 `electron/windowsSnapLayouts.cjs`，koffi 调 `user32.SendInput`，一次注入四个 `KEYBDINPUT`（Win 下、Z 下、Z 上、Win 上）。
   - `main.cjs` 加 `window-show-snap-layouts`（firstParty），壁纸模式 / 全屏 / 窗口没焦点时拒绝；preload、`vite-env.d.ts`、`dev/dedicatus/ipcChannels.mjs` 配套。
   - `WindowControls.tsx` 在最大化按钮 `onPointerEnter` 触发，只认鼠标，220ms 停留意图，同一轮只发一次（Win+Z 是开关，再发会收掉 flyout）。
   - 验证过 `sizeof(INPUT)=40`、SendInput 返回 4/4 事件被接收；但用户实测后判定**此功能无法实现**，整条链路回滚。

3. **自绘贴靠面板**（备用方案）
   - 只铺了后端：`window-snap-zone`（归一化矩形 → 当前显示器 workArea → `setBounds`，最大化时先还原）+ `snapWindowZone`，界面未接。
   - 方案作废后一并回滚。

### 不可行的原因

- 应用是 `frame: false` + 自绘标题栏，系统不知道最大化按钮在哪；原生 flyout 只有在 `WM_NCHITTEST` 返回 `HTMAXBUTTON` 时才会弹。
- Electron 没有「单独弹贴靠菜单」的 API。模拟 Win+Z 作用于**前台窗口**，是开关式，flyout 又是系统自己的窗口、不派发 DOM 事件；hover 场景里很容易出现「弹不出来 / 弹了又被收掉 / 状态不同步」。
- 真要原生还原，只剩 WndProc 子类化（原生插件，处理 `WM_NCHITTEST` + 自己接非客户区点击）或切 WCO 把按钮交回系统绘制，代价都远超这个功能本身。

### 回滚内容

`electron/windowsSnapLayouts.cjs`（新增后删除）、`electron/main.cjs`、`electron/preload.cjs`、`src/vite-env.d.ts`、`dev/dedicatus/ipcChannels.mjs`、`src/components/WindowControls.tsx` 中的相关代码全部撤销。

### 若以后重做

先定底线：能接受系统绘制右上角按钮（WCO），还是必须自绘。前者稳定但外观让渡给系统；后者要写原生插件。自绘面板不算「原生贴靠」，只能作为另一种交互，不要拿原生 flyout 当验收标准。

---

## 2. 光效：松手后散成光圈并展开消失

**目标**：`data-glass-light` 元素按下后松手，聚在指针上的那团光散成一圈亮环，向外推开并淡掉，同时环的粗细保持不变。

**结果**：两版实现均未达到预期，用户判定改动不理想，代码回滚。

### 尝试过的路径

1. **径向渐变环 + `transform: scale()`**
   - 环带用 `radial-gradient` 画在 70%–86% 半径处，整体缩放 0.12 → 1。
   - 缺陷：渐变按百分比定位，半径越大环带越粗；用户明确指出「光圈粗度要保持不变」。

2. **SVG 圆描边 + `vector-effect="non-scaling-stroke"`**
   - 环改用 `<circle>` 的 2px stroke，只缩放圆的几何，描边恒定。
   - 处理了 SVG 元素 `transform-origin` 默认在 (0,0) 的问题（不显式指到圆心，整圈会被甩出画布）。
   - 缓动从 `cubic-bezier(0.16,1,0.3,1)` 调成 `cubic-bezier(0.25,0.46,0.45,0.94)`：前者 40% 时间就冲到边框外，后半程空转。
   - 浏览器像素实测：缩放 0.25 / 0.5 时描边仍是 8px（对照组不加 `non-scaling-stroke` 只有 2px / 4px），整段动画量到的环带都是 2–3px（含抗锯齿），粗细确实恒定。
   - 但用户实测后仍判定效果不理想，回滚。

### 未达预期的点

- 「恒定粗细」在技术上解决了，视觉上却更像一根矢量线，不像原来那团光的消散。
- 环按容器矩形裁剪：小按钮（36×26）上 200ms 就走出边界，大玻璃上能走 350–400ms，同一套参数在不同尺寸的控件上观感差很多。
- 改动落在共用的 `liquidglass.ts`，所有带 `data-glass-light` 的表面（导航、命令面板、播放胶囊、速览条等）都会一起变；单个元素的观感不满意就得全局回滚。
- 光圈层挂在 `body` 上用 `position: fixed` + 高 `z-index`，层级上也有潜在冲突。

### 回滚内容

`src/shinoinject/liquidglass.ts` 的 `lightBurst` 及相关常量 / 按下起点记录全部撤销。

### 若以后重做

先给一张参考效果或明确判定标准（作用在哪类元素、是否允许溢出容器、环的软硬与粗细、时长），再决定是做共用光效还是给个别元素加 `data-glass-light-burst` 之类的可选属性。不要在没定效果前先改共用实现。

---

## 不算失败：需求调整但已交付

- **雾笺「雨夜街景」→「细雨都市」**：中途加过雨点，按用户要求撤掉，最终只做浅色模式适配（阴天冷灰天空、浅色下霓虹不闪），已提交 `49085d331`。这是需求收敛，不是技术失败。
- **窗口按钮触控放大与层级**：已提交 `421fb7180`，是当前保留的实现。

---

## 沉淀的经验

1. **先验证 API 真的存在**：运行时列原型链 + 官方 d.ts + 二进制符号，三处都过一遍，不要只看网上的教程文章。
2. **`Win+Z` 不适合做 hover 触发器**：作用于前台窗口、开关式、flyout 不派发 DOM 事件，状态同步天然不可靠。
3. **视觉改动先定验收标准**：效果类需求没有参考图或明确描述时，容易连续两版都被推翻；尤其是共用样式 / 共用动画，回滚成本是全局的。
4. **失败方案要连同配套一起回滚**：IPC 通道登记、preload 暴露、类型声明、备用后端都要清掉，不然下次会被残留代码误导。
