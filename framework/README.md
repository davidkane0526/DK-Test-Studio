# 准备移到 DKDS 的框架代码

这里放通用代码，不含 4200A 或 KXCI 的测量逻辑。构建 DKTS 时装进 DKDS 的副本，DKDS 上游不会被改动。

- `files/`：新文件，文件夹与 DKDS 相同，原样复制。DKDS 已有同名文件时构建会停止。
- `hooks.cjs` 和其他 `.cjs`：对 DKDS 已有文件的接线。找不到原文时构建会停止。
- DKTS 的名称、更新地址和 AI 文字都在 `tools/dkts-product.cjs`，这里只读取。

| 能力 | 文件 | 接到哪里 |
|---|---|---|
| 按结束符收完整回复 | `files/…/tcp-frame.js` | `tcp-runtime.js`；Android 在 `DkdsLanTcp.template` 内 |
| 共用一条 TCP 连接 | `files/…/interactive-tcp.js`、`interactive-tcp-panel.js` | 通信面板；能力名 `network.tcp.interactive` |
| 退出前询问 | `files/…/close-guard.js` | 桌面退出流程；事件名 `dkds:prepare-to-close` |
| 插件自带 AI 工具、对话随工程保存、自动化限制 | `ai/kernel.cjs` | 内核、AI、MCP、通信面板 |
| AI 操控动画 | `ai/presence.js`、`presence.css`、`AiStage.tsx`、`mobile.cjs` | 内核脚本、动效样式、Android 外壳 |
| Android 升级内置插件 | `mobile-plugin-override.cjs` | `web-bridge.js`、插件加载 |
| 更新：地址可配置、按版本号和构建号比较 | `update.cjs` | 桌面、Android 的完整更新和界面热更新 |
| 宿主缺陷 | `shell.cjs` | 网页服务、导航、窄屏顶栏 |
| Unit 分隔条尺寸、绿色按钮 | `unit.cjs`、`unit/buttons.css` | 分隔条样式、按钮外观 |
| Unit 部件的样式 | `unit/parts-*.css`、`unit/motion.css` | 样式层 `dkds.unit-base`、`dkds.unit-look`、`dkds.unit-state`；动效文件 |
| 插件页面样式层 | `page-styles.cjs` | 名字以 `-page.css` 结尾的插件样式放在主题之后 |
| 数字键盘、弹窗开关、列表框选、工程树、分组列表、收起导航抽屉、小提示框 | `files/…/parts-runtime.js` | 插件接口 `ctx.ui.parts` |
| 未保存工作的存储与恢复规则 | `files/…/recovery-runtime.js` | 插件接口 `ctx.recovery` |
| 插件包版本比较、SHA-256 校验 | `files/…/package-check-runtime.js` | 插件接口 `ctx.packages` |

后三项由 `plugin-services.cjs` 接线。插件在 `requiresCore` 写 `ui.parts`、`recovery`、`packages`；没有这些能力的旧程序会拒绝加载该插件，并列出缺少的名字。

## 还在插件里的部分

只有 4200A 页面自己的布局和样式。插件没有 `!important`，也不直接用框架的全局对象（模块登记 `DKDSPluginModules` 是规定入口，除外）。

## 插件怎样使用

- 完整回复：`network.tcp` 的 `exchange` 加 `responseTerminator:'nul'`。
- 共用连接：能力 `network.tcp.interactive` 的 `current/open/claim/release/exchange/close`；连接变化看事件 `communication:interactive-tcp`。
- 退出前询问：监听 `dkds:prepare-to-close`，调用 `event.detail.waitUntil(承诺)`。结果是 `true` 才会退出。
- Unit 部件：先取 `const parts=ctx.ui.parts`，再用 `createNumericPad`、`createPopoverToggle`、`attachBandSelect`、`createTree`、`createGroupedList`（表头可拖动换位和改宽，自动保存；`trail` 给出层级线）、`fitOrFold`（放得下显示完整形式，否则显示折叠形式，二者只出现一个）、`createRailDrawer`、`showCompactAlert`、`createCompactField`、`markRowButton`（行尾加减按钮）、`markHeader`（单行或紧凑标题栏）、`setShown`（显示或隐藏）。样式自带，插件不用再写。
- AI 跑马灯指向哪里：给元素写 `data-dkds-ai-target`。
- adb 点击时先亮灯：`node tools/adb-tap.cjs <设备> <x> <y> [包名]`。它只画光，不会操作仪器。
- 工程恢复：`ctx.recovery.create` 等；4200A 的用法见 `workspace-recovery.js`。
- 插件包：`ctx.packages.newerVersion`、`sha256Hex`、`install`（只能更新自己）。
- 切到别的功能：`ctx.ui.activities.activateEmbedded`。
- AI 工具：注册产品设置里 `workflow` 指定的能力，提供 `tools`、`conversation`、`appendTurn`、`scopeMatches`。

## 移到 DKDS 时

1. 复制 `files/`。
2. 把各接线写进 DKDS 对应文件，产品设置改成 DKDS 的正式配置。
3. 删除 DKTS 里对应的文件和接线。

框架里不出现 4200A、KXCI、`dkts` 等名字，由 `tests/framework-files.test.cjs` 检查；产品名只在 `tools/dkts-product.cjs`。

## 外观名称（`src/core/ui/look.js`）

插件样式不写颜色、边框、圆角、阴影和字体，只写名称，例如 `--dkds-look:soft line-bottom`。框架加载样式时填入真正的值；名称不存在会报错。数据颜色由插件放在 `--dkds-tone`。

控件大小和行高也用这些名字，数值以 DKTS 现在的界面为准。框架内部组件用公开名字引用：样式里写 `:dkds(list-item)`，脚本里写 `ctx.ui.parts.part('list-item')`；框架以后改内部类名，只改 `look.js` 一处。打开别的功能用 `openActivity`，导出图窗用 `plotImage` 和 `pageColor`。

`fixes.cjs`: Core corrections (explicit data assignment, presses in menus without an anchor, empty charts, `curve.pointMarks`, two-finger zoom of every data plot).

`language.cjs`: interface language as a Core service (`ctx.ui.parts.language`: current, toggle, subscribe, register); tables of {Chinese: English} with `§` for values; the Android shell shares the translator.
