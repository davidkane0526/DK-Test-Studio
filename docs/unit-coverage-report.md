# 4200 Unit 覆盖与视觉基线记录

**R-20261214-003｜阶段 0、2 的采证与门禁，非视觉迁移或发布验收。** 保留当前 UI 与所有领域 CSS。现场版本、用户实际接受的像素、物理触摸和真实仪器均不能由以下报告推定。环境为隔离的 Chromium 158.0.8127.0 / Linux、Playwright 1.62.1、PNGJS 7.0.0、DPR 1、默认 100%、合成项目；只有同一渲染入口、相同条件的截图互相比较，不跨 renderer 判定。

## 1. 基准与优先级

- DKTS main 与标签 `dkts-v0.3.101-a481` 同指 `59e00a81ffaa527d5896dc2a465383f05b107ce2`，Git tree `078262f2b5c0f1a1ab4fc8d92b43c6c83660e2f2`。DKDS pin `da9902456adfa3716981fb8929c9f991a086bb0d`，tree `991b91ff130de005251c5ec48fde4a5fd836ed62`，3.72.39，源码摘要 `0f61b09d879d70cdc9857853afccd166fc6551c9ed0504a2ee877f1b9dc035ba`。
- [已发布资产](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-v0.3.101-a481)：GitHub release 480599953，2026-12-13 16:38:27 UTC，原渠道标为 prerelease。源 ZIP 的 SHA-256 为 `ddf70000c600f7710d652e97d0a26b28fa5af070d022790f10a555676b0658f3`，解包与 main 逐文件一致。上游 ZIP 的容器摘要与旧 BUILD-INFO 中同提交的 ZIP 条目不同；本次以校验通过的源码内容及 pin 为准，未将不同容器说成同一文件。
- 本次实际取回的 Android APK SHA-256 为 `86e64e820a5dcb7ba6f8099770d4c4d5eb4c1c73e2d24f21c38ba8abdbccf24a`，与发行资产一致。应用 `studio.dk.test` 0.3.101 / 100481；只取 `assets/dkds`，38 个插件文件与基线相同。实际挂载 `com.dkts.keithley-4200` 0.8.195，API 1.19.0。没有在手机安装、重新验证签名或运行原生 WebView；Windows 安装版及便携版只核对发行元数据，不声称已运行。无法从这些资产识别用户安装的插件热更新版本。
- 以 R-20261213-007 的 715px 有效编辑区、保护面板和输入行复查为准，不按 R-20261213-005 中旧尺寸重排；早期 V0.3.99/100 仅用于追溯。沿用 R-20261211-019 的内置模板树、R-20261212-010 应力模板及既有 Routine、Device、Plot、历史语义；不恢复旧“七个固定标签”或替换当前图表。后续人工改变参考图必须单独审批。
- **A**：上述原版同源预览。**A2**：独立重复原版。**D1**：DKDS 本地候选树 `d649c44c1a82a90d22818d3f47e26fd408d63384`（非提交），配原始 4200。**D2**：同一候选树配本轮只读发现增量。D1/D2 的 Core staging 摘要均为 `5f4f6a97a702383c69ba8fc723ae25cdfd61a0833308afccfb7dbd797ebfa837`，均以 `local-preview` 标识，绝非已签发 pin。两个插件树只有 `ai-workflow.js` 和 `plugin.js` 内容不同。所有候选仍显示旧版号，仅为预览，不作更新或安装。
- 协同 Unit 审计 SDK v2 补丁 SHA-256 `7e85d4f3e6f0f215f81420f56967cac5e82460a0f62db293a89cfc1d07dd21c4`。独立追踪是在 `48b53f526db09880f1d101a4123f95a226e7c5da`（SDK v2 + 数据增量）上运行，`sdk/visual-contract.js` 和 `generated/runtime/ui-infrastructure.js` 与 D2 SHA-256 分别相同（`99a96d94…`、`b3ac636d…`）；不能把这一次说成其他所有 Core 的跟踪结果。

## 2. 几何和交互检查

共 11 种视口：1920×1080、1591×900、1440×900、1280×800；940×627、896×600、960×640、1000×650、1100×700、744×600、390×844。中/英文、浅/深色、触摸/鼠标抽样，非全部组合。每轮 60 帧（11 个首页、41 个模板场景和 8 个交互状态），另存关键区域图。所有模板从实际库行的稳定 action id 选入当前隔离工程，不复刻界面。全部 HTTP(S) 请求均拦截，只准读取本机固定资源，其他 fetch、WebSocket 拦截，禁 service worker；没有连接或输出链。

| 项目 | 实测与边界 |
|---|---|
| 平板 940×627 | 导航展开 17 模板实际编辑区 x=225、宽 715、高 586；折叠时，时间扫描宽 892。时间扫描参考节点为 S，顶部四控件 y=49、h=28；输入设置六项同一行，重复次数在旁；时序/预览轨道约 408.6 / 272.4。 |
| 保持、P–E | 保持输入七项一行，时序/预览轨道 360 / 324。P–E 默认 PUND 修正（DHM）为 7 个可用字段，平板四轨 4+3、桌面单行七轨；“2 行 4 列”不是强制添加第八字段。 |
| 行操作 | 静态状态加总可见布局节点 307 个（跨场景重复计数）：292 个 28×28，15 个 20×20；102 个 disabled 保留空间。这不是手指命中区域、物理尺寸或每一项可达性的证明。 |
| 输入与异常 | 1280×800 鼠标 hover、按下及输入 `1E-` 后记录数值错误；940、390 的触摸输入打开 Core 数字键盘。真实输入法、Android 截屏与 WebView 键盘行为仍待测。 |
| 弹出与保护 | 1591×900 中文桌面同源入口保护对话框 x=723、y=47、340×195，在视口内。未点击修改、补偿、扫描或连接。开启移动模式后原生工具栏入口不在静态 Web 资源内，移动保护面板无法据此验收。 |
| 窄屏既有缺口 | 390×844 导航展开仅余 165px，顶栏滚动宽 623，可横移 458，Outputs 中心滚动后可命中，但控件宽仅 25.94，扣内边距后有效文本宽约 0。按当前字体测 `Vd, Id, R` 需 47.84px；940 同项为 51px，1591 为 652px。仅同一行并不能证明可读。此项须单列经确认的主动视觉变更，不在本次静默改动。 |

## 3. 独立对照

首轮不改变时间：A/A 25 帧、阶段中间 Core/旧插件 29 帧、阶段中间 Core/新插件 28 帧存在严格图像差异（含二次截图取得的局部图）。这些中间树不同，仅作采证方法排查。原始数据已保留。示例：940 时间扫描收起导航，差异范围 (758,275)–(849,297)，2,056 像素，直接检视为工具栏出现与消失；Core `src/core/scientific/chart-runtime.js` 初次在触控模式显示 1,100ms。不能把其他差异全部归于该原因。

追加独立固定时间对照：真实呈现后等待图窗工具栏自身收起，截图不删组件、不加 CSS、不遮挡像素，区域从同一帧裁取。旧的比较仍保留，不自动生成“认可”参考。比较包括控件矩形、状态、文字、Unit / role / owner、颜色、图轴文字位置及可见分组网格。**仅说明已采集字段**，不是全 DOM 序列化。

| 原版独立重复 A/A2 全图 | 不同像素 | 范围，含两端，左上为原点 |
|---|---:|---|
| 940 任意波形 | 17 | (741,305)–(901,478) |
| 940 PUND | 6 | (737,416)–(739,418) |
| 940 P–E | 245 | (750,456)–(918,519) |
| 896 时间扫描 | 158 | (799,170)–(842,292) |
| 1000 首页 | 10 | (289,6)–(359,7) |
| 390 时间扫描 | 3 | (300,659)–(374,734) |

以上不构成豁免名单。D1/D2 另行比较，不从结果中扣除这六帧。

最终 D1 与 D2 对原版 A 的 60 份几何、控件属性、标签、状态与图轴快照均一致。D1 的全图 10/60 帧有差异（合计 352 个像素），D2 为 8/60 帧（550 个），局部截图各 5、6 帧；**不通过严格逐像素门禁**。940 中文浅色时间扫描和 DC 两帧在 A、D1、D2 全图完全一致，SHA-256 分别为 `a6e33205a84002decc1b7b58bb2a1e6b04e20a002150cb4be157b9e3c1dad795` 和 `95810814a10b1ffdb6fbcaaa344f1c5e0c9eea41b1ac80ad0e19158dd0872eff`。中间试验树 `2c6f5665` + 发现增量还曾在 896 英文首页出现两处“无数据”SVG 文字 y=222 而非 221（全图字节未变）；不把该次异步快照差异写成几何通过，最终 D2 未复现该现象。

| 视口 / 状态 | D1：像素数，范围 | D2：像素数，范围 |
|---|---|---|
| 940 任意波形 | 16，(899,471)–(901,478) | 16，(899,471)–(901,478) |
| 940 P–E | 0 | 245，(750,456)–(918,519) |
| 1920 时间 | 8，(242,9)–(375,9) | 0 |
| 1920 P–E | 8，(242,9)–(375,9) | 2，(1896,513)–(1897,513) |
| 1920 任意波形 | 24，(242,9)–(1896,501) | 16，(1840,400)–(1896,501) |
| 1280 首页 | 8，(238,9)–(401,9) | 8，(238,9)–(401,9) |
| 1280 DC | 8，(238,9)–(401,9) | 0 |
| 1000 首页 | 10，(289,6)–(359,7) | 10，(289,6)–(359,7) |
| 1000 保持 | 17，(764,171)–(980,200) | 0 |
| 744 时间 | 246，(548,426)–(690,500) | 246，(548,426)–(690,500) |
| 390 时间 | 7，(232,731)–(375,751) | 7，(232,731)–(375,751) |

范围是所有不同像素的最小包围框，其中并非每个像素都不同。744 时间扫描与 390 时间扫描的局部差异在 D1 和 D2 均出现，不能仅因几何相同而自动排除；下一步应在目标设备上裁决。

## 4. 逐项盘点与未清零的门禁

- 范围：`integrations/dkds-native/` 下 20 个 `panel-*.js`、`plugin.js`、`ui-shell.css` 和 `ui-page.css`。SDK 的 `ruleBlocks` 展开选择器列表后得到 873 个选择器出现项、1,956 条属性出现项，**不是** 1,956 个不同属性或 1,956 处违规。源 JS 记录 829 个词法线索，不能替代真实调用图。
- `unit-coverage-report.json` 提供每条属性的源文件、SDK 选择器顺序、属性名、值、候选归类，以及 JS 文件/行号和 Unit 或 class 引用。CSS 审计按现有 SDK 语法计数；媒体查询条件、最终覆盖、变量求值和隐藏态另看原文件、实际 trace 和截图，不能从静态结果推定。
- A：180 条已有公共 Theme/Unit 参数，`--dkds-look`、`--dkds-tone`、`--dkds-unit-icon` 等保留。B：10 条原始属性候选需核对现有 Unit 配置。C：457 条命中标准控件邻近选择器，有些仍是合法布局，不宣称全部须新增 variant。D：1,309 条其余领域候选，保留波形、端口、表格轨道与图例语义。E：10 处 JS 轴标尺度/留白相关线索（`panel-preview.js`、`panel-plots.js` 等），不是 10 个可删除补丁；验证旧宿主与新 Core 前保留。A–E 仅是可审计初筛，不是自动迁移授权。
- 静态 SDK CSS lint 无命中，不等于运行时零双写。单独挂载观察共 41 个模板/宽度状态，捕获两张实际插件样式表。332 次不同声明的命中（10 种“选择器组/长属性/值”签名）、1,552 次同值声明、191 次自定义布局复核提醒。**332 是跨页面重复计数，不是 332 个独立缺陷。** 对照 `owners-v2/owner-audit.json` 和 `unit-coverage-report.json`，属性目标如下：

| 来源 | 插件声明 | 观察到的 Unit 写入 / 计算值 | 决定 |
|---|---|---|---|
| `ui-shell.css:20–22,83` 项目图区 | gap 8px / 窄屏 6px | 行列间距 0px | 追溯 Layout 的 gap，不凭 computed 一次结果删除整个规则 |
| `ui-shell.css:77` 项目图区 | min-height 360px，overflow visible | 0px，双轴 hidden | 核对工作区填充和滚动策略；旧宿主无证据不删 |
| `ui-shell.css:89` graph | gap 5px | 行列间距 0px | 窄屏与多图交互独立验收 |
| `ui-shell.css:273–278` 导航树组 | min-height max-content | 0px | 不从联合选择器推断各分支都能删；逐查树、折叠、长列表、历史和轨道 |

`inspectMountedUnitStyles` 的 ERROR 在此次确实阻断迁移。重复声明和自定义布局复核也不是放行清单。D2 优先保持旧效果，未动生产 CSS、Unit variant、交互或采集路径。未覆盖真实 Electron、Android/OPPO WebView、真实 DPI/缩放、安装与升级、完整录制/绘图手势、所有状态、真实环境图轴/字体、运行历史或实验数据。Resonance 和 DKDS 全插件验收属于另一独立证据集，不能据 DKTS 的主机裁剪版得出结果。

## 5. 复查与回退

Node 24.24.0。浏览器脚本通过本机测试环境的 Playwright 和 PNGJS 运行，不为产品新增依赖。用 Windows 或其他平台的浏览器复核时，为该 renderer 单独建参考对照，不跨平台复用像素。以下参数均是离线、新建、空白的目录或只读树；不要传入活动工程或个人浏览器配置目录。

```sh
# 基线：用原始 DKTS 59e00a81 + 固定 DKDS da990245，D3 7.9.0。
DKTS_DKDS_SOURCE="$PINNED_CORE" node tools/dkds-source.cjs
node tools/build-same-source-preview.cjs "$PINNED_CORE" "$BASE"
# D1、D2 分别在原插件/候选插件源码中运行（目标必须各不相同）。
DKTS_LOCAL_CORE_PREVIEW=1 node tools/build-same-source-preview.cjs "$CANDIDATE_CORE" "$STAGE"
# 以下从候选工作树的工具目录运行；不要覆盖既有证据。
export DKTS_CHROMIUM="$LOCAL_CHROMIUM" DKTS_LAYOUT_SETTLED=1
node tools/verify-4200-layout.cjs "$BASE/host" "$A"
node tools/verify-4200-layout.cjs "$BASE/host" "$A2" "$A"
node tools/verify-4200-layout.cjs "$STAGE/host" "$D" "$A"
node tools/compare-4200-evidence.cjs "$A" "$D" "$DIFFERENCES"
node tools/check-4200-reachability.cjs "$STAGE/host" "$REACH"
node tools/audit-4200-mounted.cjs "$STAGE/host" "$CANDIDATE_CORE/sdk/visual-contract.js" "$OWNERS"
DKTS_DKDS_SOURCE="$PINNED_CORE" node tools/inventory-4200-units.cjs "$D" "$OWNERS/owner-audit.json" "$INVENTORY"
# 单独运行发布 APK 静态资源；不要拿它和桌面跨 renderer 判严格像素。
DKTS_LAYOUT_SETTLED=0 node tools/verify-4200-layout.cjs "$APK_ASSETS_DKDS" "$APK_EVIDENCE"
```

像素不符、样式双写、证据不全、保护弹窗不可用或代表性输出文字放不下时，相应工具返回非零；仍保存已有报告。没有为变绿重写原参考、去掉失败或降低门槛。撤销阶段 0/2 增量仅移除本轮审计工具、对应测试和记录。阶段 6 的只读补丁可独立撤回，参见 [4200 只读发现命令](4200-OFFLINE-DISCOVERY.md)。未改正式 pin、版本、主线、发布资产、用户安装或真实工程。

## 6. 2026-12-15 局部迁移：扫描段与时序行的 −/+（R-20261214-003）

上面第 1–5 节仍是原始基线。本节只比较 DKTS `baad420e` 与本次插件改动，均固定 DKDS `9d5e3c7c`，不代表全部 Unit 已迁移。

| 控件 | 原 owner → 当前 owner | 仍由 4200 保留 |
|---|---|---|
| DC / 脉冲扫描段组 | B：插件 CSS → Layout `identity.geometry`：`display:flex`、`minWidth:'0'`、`justifyContent:center` | 段上限、插入位置、禁用原因、操作 ID、焦点转交 |
| 时序组及两颗按钮各自的格子 | B：插件 CSS → 同一 Layout：组 `display:flex`、`minWidth:'0'`，格子 `display:flex` | 28 px 行高、末端对齐、禁用格子透明度 .4、生成行不许增删 |
| 两类行的按钮 | A：保留 Core Action 和 `markRowButton`；`panel-controls.js` 共用 `segmentPair` | D：默认间距 5 px，DC 容器 ≤560 px 时 3 px；独立规格行、Header 和图形不变 |

**保留垂直居中的依据。** 第一版也委托了 `alignItems:'center'`。60 个快照中有 42 个、合计 146 组的计算值从 center 变成 normal。Layout 2.5.38 的 `applyActiveStyle` 写入 align-items 后清除未配置的 place-items，CSSOM 也会清除前者。不要改用 place-items:center 顺带改变 justify-items。本次继续由原 CSS 单独负责 align-items；不改 Core，也不把这项算作已迁移。

**同源对照。** Linux Chromium 158.0.8127.0，DPR 1，固定时间，合成工程，外网和 WebSocket 拦截，未接设备。

- 第 5 节采集器的 11 个视口、60 个场景：两轮新旧 DOM、布局、文本、字段及图轴快照各 60/60 相同。首轮整图 52/60 字节相同，第二轮 55/60；原版自比 51/60，候选自比 53/60。整图比较仍按严格差异返回非零，未改参考图或加阈值。
- 首轮行按钮范围内只有 744×600 时间页的 (651,444)、(651,445)、(682,445) 三个圆角像素相差 1/255。两轮都不同且各自稳定的一个点在 940×627 任意波形页 (741,305)，为“边沿时长”输入框下沿而非按钮。独立同进程重查这四点，实际元素、边界、计算样式和像素均相同。
- 940×627 浅色中文触控、1591×900 深色英文鼠标、390×844 深色中文触控：DC 与时间行从禁用删除到点按新增、Enter 中间插入、删除中间行及恢复单行；桌面再检查焦点、无效草稿及恢复，另取脉冲、P–E、任意波形初态。35/35 组交互快照及对应首组按钮裁图相同。旧 `da990245` 同摘要源码的独立兼容预览：35/35 语义相同，34/35 裁图相同；唯一差异在 1591 时间页草稿裁图 (2,25)，每个色道差 1/255。不是已安装旧程序的升级实测。
- 独立 local-preview 打开 SDK trace，9 个页面状态、21 个按钮组、55 个布局节点实录 80 个 `core.unit-template.layout` 属性写入。两张插件样式表逐组检查，无双写，仍有自定义几何复核提示。此结论不扩大到第 4 节列出的其他区域。
- 回归：`node --test tests/dkts-android-layout.test.cjs tests/dkts-row-actions.test.cjs`；`node tests/test-dkds-native-host.cjs` 只登记上述三种精确布局，不开放任意几何参数。退回本次插件三文件可恢复原两个入口与 CSS，测试与本次改动一起回退。

## 7. 2026-12-15 局部迁移：把 −/+ 垂直居中交还 Layout（R-20261214-003）

只检查第 6 节的三个布局节点：扫描段按钮组、时序按钮组及两颗按钮各自的单元格。DKTS 基准 `18486009`，DKDS 原 pin `9d5e3c7c`；用 `node tools/dkds-source.cjs update 3bc77815d5596d0a973e4f7699a6a695ba436c57` 在隔离副本核对主线及新 pin。两端仍为 3.72.39，不能靠版本号判定能力。未改变版本、更新入口和仪器路径。

- B → A：`panel-controls.js` 共用 `identity.geometry` 的 `display:'flex', alignItems:'center'`。不写私有 inline style，不加 `place-items`，不改另一个轴。原 ID、禁用、辅助标签、行插入位置、焦点、28 px 行高、独立规格行和 560 px 容器下 5→3 px 的间距保持不变。
- E：旧 Layout 同步返回时如 `style.alignItems` 为空，才在该节点设置 `data-dkts-legacy-segment-align`，由唯一兼容规则补齐；不是按插件 ID 或版本号放行。两个常规选择器不再写此属性。清单工具将这条精确声明标为 E，不放宽 SDK。
- 独立 SDK trace（不混入截图）：940、1591、390 三个宽度，11 个页面状态，30 组、82 个布局节点。新 pin 实录 198 个 Layout 属性写入，含 82 个垂直居中，兼容规则命中 0；旧 pin 搭配新版插件，Layout 写入 116 项，居中由兼容规则命中 82 次。每条链保留 82 条定制几何复核提示，两张插件样式表在这些节点上没有重复声明或冲突。这不清除其他区域已记录的问题。

**同源页面。** Linux Chromium 158.0.8127.0、DPR 1、D3 7.9.0，沿用第 2 节 11 个视口及原采集器 `DKTS_LAYOUT_SETTLED=1 node tools/verify-4200-layout.cjs HOST NEW_DIR [REFERENCE_DIR]`。同样的 60 份结构、状态、文字、轴和几何快照在原版、仅换 pin、换 pin 后迁移、旧 pin 加迁移四路均一致。原版对迁移版两轮整图分别 51/60、52/60 完全相同；原版自比 43/60，迁移版自比 54/60。**严格整图门禁仍非零**，未加像素豁免。两轮分别有 97、316 个像素差异，均未落入 307 个行按钮框（含 102 个禁用）。两轮都重复且两端各自稳定的唯一一点为 940 任意波形 (741,305)，位于“边沿时长”输入框下沿，红、绿各差 1/255；旧插件仅换 pin 也出现，在同一浏览器进程交错复核时，12 份局部裁图、位置和计算样式一致。

**交互。** 940×627、390×844 中文触控和 1591×900 英文鼠标；实际 tap/click、Enter 插入中间行、删除及恢复，桌面还验证 `1E-` 错误及修复。共 39 个状态、24 次增删操作。原版对新 pin 迁移、原 pin 兼容及 `da990245` 同摘要源码兼容，39/39 状态、63/63 可见分组裁图分别一致。监听原版及两种新插件组合的焦点事件：新增和插入先到新段的 Stop 或 durationS，触控再交给数字键盘。仅换 pin 的中间组有 2 个 P–E 裁图不完全相同。

**旧发布资源。** 按第 1 节 SHA-256 校验原 a481 APK，仅取其中 `assets/dkds` 与本地 `mobile/scripts/sync-web-assets.js` 生成物在同一隔离 Chromium 对照。Android 资源实际使用 D3 7.9.2；原 APK、两套本地移动资源的 D3 字节相同。940、390 两个宽度各自对照，合计 25/25 状态一致；迁移版和旧 Core 兼容版对原 APK 各 39/41 可见分组裁图相同。差异均在 P–E 页面两个加号圆角：8 个像素，单色道最大差 1/255。对同一位置按原版、新版、新版、原版、旧 Core 兼容顺序复核，10 份 72×51 局部图及位置、事件目标和计算样式一致。不能把局部复核当成整图完全相同。

以上仅为合成离线验证；无真实安装、WebView 或 Windows 桌面操作，无实机、发版或用户视觉验收。独立回退：先成组撤销本节插件、清单工具与对应测试，再单独恢复原 pin。

## 8. 2026-12-16 · R-20261216-003 / 4200 Unit：图区、树与共享布局

**范围。** 以 DKTS `c7112abb`、DKDS `d1fb2966`（3.72.41，固定 pin）为 A，与同一 Core、使用本次插件源文件的 B 比较。首轮 B 为 `4735dd8`，`a364fce` 只细化清单和测试，`6e4897d` 仅将构造好的相同对象改用具名简写接入面板，具体复核见下。两侧同为源树预览，不把版本号 0.8.198 的修改后字节作为发布包。无 Core、主题、共振、硬件、项目数据、采集及导出算法改动，无新增 API。

| 部位 | 当前可用的公开所有者 | 仍由插件负责的边界 |
|---|---|---|
| 项目绘图区 | Layout 的 `stack-comfortable`：纵向、双轴最小值 0、溢出 hidden、行列 gap 0 | 高度、padding、box-sizing；旧宿主只补未写的长属性，缺 gap 时保留 8px / ≤620px 5px |
| 工程树和模板树 | `ui.parts.createTree`：工程 root、branch、groups 为 compact 栈；group、leaves 为 identity。保留 Unit 的 0 高度下限，模板库最外层 root 不改 | identity 的 max-content、4px 间隔、折叠栏相应层级 0px、flex 项；不替换原行控件、选择和菜单 |
| 共享端口组与工具栏 | 两个 `row` Layout 分别管理 display、居中、最小宽度、双轴 7px 间距 | 只补当前节点缺失的槽，端口映射和逻辑名称不动 |
| 导航、模板库、原始表 | `stack-compact` / `scroll-pane` 各自管理缩小界限；模板库只涉及高度 | 原始表沿用 flex；Plot identity 的最小宽高继续由插件提供。未删除旧 ± 行的独立兼容补偿 |

**证据。** SDK 挂载审计与截图分开。11 种视口、41 个模板与视口组合，实际两张插件样式表全部可查，无脚本错误或未核实槽位。不同值双写从 332 次（原 10 类签名）到 0，同值重复从 1,552 次到 0，均为跨状态重复计数，不是独立故障数。581 次自定义几何提示原样保留：行操作格 252、行分组 126+12、模板切换 123、图区 41、其余 DIV 27；并未过滤。静态 A–E 初筛：覆盖两张 CSS、20 个 panel 和 1 个入口。CSS 声明出现项从 1,955 到 1,927（A 180→180，B 10→0，C 457→442，D 1,307→1,287，E 1→18）。74 类实际控件不变。E 只识别指定选择器、长属性和值；另保留 10 处图轴 JS 线索。C 类仅为候选，尤其 Field / 只读显示、数值、工具栏、时序、Popover 和 Plot/Axis 的公开参数仍需逐项核实；未因本轮清除 B 而直接删除领域 CSS、轴补偿或要求扩展 Core。

**同源预览。** Linux Chromium 158.0.8127.0，Playwright 1.62.1，DPR 1，复用第 2 节 11 种视口。两侧均固定时间、拦截外连，等待初始导航完成，未对截图设置遮罩。11 首页 + 41 模板状态 + 8 交互状态：60/60 结构、文本、选择、坐标轴与几何相同，5,507 个控件出现项。1440×900 深色脉冲（`1440-900-zh-CN-dark-pulse`）和 940×627 亮色时间扫描（`940-627-zh-CN-light-time`）两对整图均逐像素相同。严格像素门禁仍非零：55/60 整图相同，其余 5 张共 213 个差异像素，36 个超过 1/255，最大 7/255；没有落在 307 个 ± 按钮框内。旧版独立截图（1920 / 1000 任意波形、390 时间扫描）和定点重拍（940 任意波形、896 时间扫描）均有与候选像素相同的样本；这 5 处差异在未改版也能复现，不作自动豁免，不替换原始参考图。

**专项操作。** 1440 桌面鼠标，940 与 390 触摸模拟。折叠/展开分类和模板库、开时间扫描、收起和恢复侧栏，25/25 状态、6/6 整图一致。两组带 V / A 单位、各 7 点的合成表，选历史、双图/四图/单图/恢复双图，15/15 快照中的曲线、坐标、µA / nA 标签、选择和几何一致，读回值与原表一致。图区裁图 13/15 相同；1440 四图差 1 像素 1/255，390 恢复双图差 5 像素、最大 3/255。

**旧宿主。** 从 a484 留存归档重新计算 APK 的 SHA-256（`14999eec21d4f9d11a8178e9f006c02f9c8c5c1785a5965dadbf92d63d430b7f`），解出的 WebView 资源与 APK 内 251/251 个文件逐字节一致。将原版 .197 作为独立对照，在两份隔离副本中仅替换 `plugins/dkts-4200a` 和对应索引 manifest（版本 .198），分别加载 c711 与迁移版。相同 Chromium 下 940×627 / 390×844 合计 25 态，三路结构/几何/状态除声明版本外一致。两份 .198 之间 24/25 整图相同，940 任意波形差 17 像素；迁移版对原 .197 为 23/25。这是旧版静态资源兼容测试，不是安装、热更或原生 WebView。

**最终接线与自动检查。** 初次全量 561/565，除了冻结包检查还发现面板静态检查不识别内联键值。保留原检查，改为先绑定 `tree` 与 `markPortRow` 再按工作区惯例简写注册。最终字节复核采用与 A 相同的操作次序：1440、940、390 三档共 28/28 结构和几何一致，25/28 整图一致（940 首页 8、任意波形 17，390 时间扫描 6 个像素有差异）。最初把 940 的 17 个模板缩减为 3 个，因树中相差 14 个页面，不能用于对照，已按完整原顺序重新取证。`node --test --test-concurrency=1 tests/workbench-wiring.test.cjs tests/dkts-4200-unit-inventory.test.cjs tests/test-dkds-native-host.cjs` 10/10，含 326 组缺失槽组合。原版与候选的 `tools/inventory-4200-units.cjs` 分别检出 10 / 0 类冲突。独立源码副本 `node --test --test-concurrency=1 tests/*.test.cjs` 562/565，未跳过；仅在云机拒绝网卡枚举时由外部预载提供回环地址，未替换网络、采集或协议代码。另 3 项均是 `plugin-channel-immutable.test.cjs`：新字节保留旧版本号触发了原有指纹保护，早于这些历史分支所期望的错误；未修改测试或发布规则。

**离线更新通道演练。** 使用未经修改的 `publish-plugin-channel.cjs` 和本地前序描述符。拒绝改写冻结 .198，也拒绝前序仅有 .197 时直接跳至高于 .198 的版本。以 c711 复现原 .198（JSON `87289813…`，ZIP `08fd7363…`）后，在隔离副本只改 manifest 与内联版本，用 .200 作为测试占位，保留 .196/.197/.198 六个文件原字节，验证 JSON `085970ba…` / ZIP `18c6a115…` 与源码一致。没有替换用户安装或修改真实更新源。不能复用 .198，不能绕开原始双包的先行发布与留档；.200 不是指定发版号。

**边界与回退。** 本阶段未验证 Windows、原生 Android / 4200 实机、全部宿主组合或其他 DKDS 插件，不表示 §06 全部完成或用户已认可新基线。390 宽展开导航后 Outputs 可用宽度的旧问题未主动更改。按相反顺序撤销本批具名注册、审计与 3 个布局提交即可回到 `c7112abb` 的插件和测试；不需要回退 Core、项目或测量记录。未推送、未正式编译、签名或发布。

## 9. 2026-12-17 · R-20261217-006 / 4200 Unit：顶栏字段内容宽度交还 Field

**范围。** 基线 DKTS `030e93e`（4200 0.8.209）。顶栏 类型、Ref Node、Ref (V) 已用 Core Field `size:'content'`（DKDS 3.72.36 起），Outputs 用 `widthPolicy:{mode:'content',min:'10ch'}`（3.72.52 起）。此前插件仍对这些控件无条件写 `field-sizing:content`，并对 Outputs 写 `min-inline-size:calc(2ch + …)`。现在 `panel-dc.js` 的 `legacyFieldSize` 只在 Field 外层没有 `data-dkds-field-size="content"`（宿主未接管）时给控件写 `data-dkts-legacy-field-size`，两条旧声明只作用于该标记（E 类，盘点工具已登记该槽）。宿主接管时插件不再写这几个控件的宽度。

| 部位 | 当前所有者 | 插件保留 |
|---|---|---|
| 类型 / Ref Node / Ref (V) 内容宽度 | Field `size:'content'` | 仅旧宿主：`field-sizing:content` |
| Outputs 最小宽度与内容宽度 | Field `widthPolicy`（3.72.52+） | 仅旧宿主：`field-sizing:content` 与原 `min-inline-size` |
| 顶栏四项的 flex 权重与不换行 | 插件（D，待 Layout content-row 评估） | 不变 |

**盘点。** CSS 声明出现项 C 442→439，E 18→20，A/D 不变；SDK 静态检查 0 项。

**证据。** `verify-4200-layout.cjs` 11 种视口 60 帧，每组前后各一次，另做 A/A 重拍判噪声：
- DKDS 3.72.52（efab5b77）：60/60 DOM、文本、选择与几何相同。像素差为状态栏内存读数（随运行变化）、390 深色时间页 + 按钮的过渡态和 ≤39 像素抗锯齿，A/A 重拍出现同类差异。
- DKDS 3.72.51（99edffdc，旧宿主路径）：60/60 DOM 与几何相同，像素差 4 帧共 61 像素，与 A/A 噪声同类。
- `npm test` 638/638（3.72.52 源）。`dkts-plot-axis.test.cjs` 原先断言 Outputs 的插件 `field-sizing` 规则，改为断言 widthPolicy 与旧宿主标记规则。

**边界与回退。** 只动顶栏字段宽度；flex 权重、不换行与横向滚动未改。未测 Windows、Android 真机。撤销本节提交即回到 0.8.209。

## 10. 2026-12-17 · R-20261217-007 / 4200 Unit：字段控件“填满宽度”交还 Field

**范围。** 基线 DKTS `6583b5c`（4200 0.8.210）。Core Field 控件本身已是 `width:100%;min-width:0`，没有上限。插件里有 6 处规则对标准字段控件再写一次 `inline-size:100%`、`max-inline-size:none`、`min-inline-size:0`（扫描段、时间网格、时间源与段、事件、脉冲通道、限流、计时字段，ARB 预览筛选，DC 段下拉，PMU 端口行与偏置表，时间端子，页内计时字段）。这些声明已删除，控件宽度由 Field 决定。

| 规则 | 处理 | 依据 |
|---|---|---|
| 上述 6 处填满宽度声明（15 条） | 删除 | 11 视口 60 帧中命中元素的几何前后相同 |
| `.dkts-dc-editor .dkts-dc-strategy-fields … :is(input,select)` | 保留（C） | 删除后 940 宽 stress/BTI/HCI 的三项输入从 123.4 px 变为 118 px，说明仍有实际作用 |
| `.dkts-port-map-row select`、`.dkts-dc-plot`、`.dkts-segment-footer select`、`.dkts-waveform-voltage-link`、`[data-dkts-bias-row]` 容器查询 | 保留（C） | 截图流程中没有命中元素，无法验证，不改 |
| 顶栏 `.dkts-dc-reference :is(input,select)`、端子编号字段 | 保留（C） | 与内容宽度和端子标签叠放相关，另批处理 |

**盘点。** C 439→424，A/D/E 不变；SDK 静态检查 0 项。

**证据。** 先用覆盖探针确认每条待删规则在哪些帧命中可见元素，再做前后对照：
- DKDS 3.72.52：60 帧 DOM 与几何相同；像素差为状态栏内存读数、390 时间页过渡态和少量抗锯齿，A/A 重拍同类。
- DKDS 3.72.51：60 帧 DOM 与几何相同；像素差同上。
- `npm test` 638/638。

**边界与回退。** 只删与 Core 默认相同的声明，未加新 API。未测 Windows、Android 真机。撤销本节提交即回到 0.8.210。

## 11. 2026-12-17 · R-20261217-008 / 4200 Unit：删除在所有采集状态下不起作用的声明

**方法。** 新增一次性探针（不进发布流程）：在 11 视口 60 帧的每一帧里，对每条 C 类声明单独从 CSSOM 移除，读命中的可见元素（含伪元素）的计算值和前 40 个元素的位置，再放回。93 条声明在所有命中帧里都不改变任何值。本批只取其中含义清楚、和顶栏、端子编号、+/− 按钮、图标、端口下拉、网格轨道都无关的 12 条。

| 规则 | 删除的声明 | 命中帧 | 不起作用的原因 |
|---|---|---|---|
| 各类字段容器（端子、脉冲通道、偏置行、ARB 序列/预览、PMU 端口行、固定偏置、SMU 脉冲限流行） | `min-width:0` | 1–25 | Core `.dkds-field` 已是 `min-width:0` |
| ARB 步骤表、端子里的字段标签 | `min-width:0` | 10 | Core `.dkds-field-label` 已是 `min-width:0` |
| 时间面板 panel-body | `min-width:0` | 9 | 其他规则或 Core 已给出同值 |
| 时间输入 panel-body | `row-gap:8px` | 9 | 其他规则或 Core 已给出同值 |
| DC 输入面板 panel-body | `padding:0` | 10 | 其他规则或 Core 已给出同值 |
| 工作区标题 | `margin:0` | 41 | 其他规则或 Core 已给出同值 |
| 时间/偏置编辑器标题栏 | `box-sizing:border-box` | 24 | 其他规则或 Core 已给出同值 |
| 端子项说明 | `white-space:nowrap` | 39 | 其他规则或 Core 已给出同值 |

单条“不起作用”不保证几条一起删也不起作用，所以另做整批前后对照。

**盘点。** C 424→412，A/D/E 不变；SDK 静态检查 0 项。

**证据。**
- DKDS 3.72.52：60 帧 DOM 与几何相同；像素差 4 帧共 65 像素，为抗锯齿噪声。
- DKDS 3.72.51：60 帧 DOM 与几何相同；像素差为状态栏内存读数和少量抗锯齿。
- `npm test` 638/638。

**仍保留。** 其余 81 条“不起作用”的声明涉及顶栏、端子编号叠放、+/− 按钮、端口下拉、图标或互相覆盖（单删不起作用、合删会变），需要分别判断。探针只覆盖 60 个采集状态，悬停、错误态和未采集的弹出框不在内。未测 Windows、Android 真机。撤销本节提交即回到 0.8.211。

## 12. 2026-12-17 · R-20261217-009 / 4200 Unit：删除永不匹配和被覆盖的声明

**方法。** 不再依赖“单删不起作用”，只删在任何状态下都不可能生效的声明：选择器永不匹配，或同一属性在相同元素上必然被另一条规则覆盖（同层更高优先级、同优先级更靠后、`plugin-page` 层高于 `plugin` 层、行内样式，或同一规则里后写的同义属性）。

| 位置 | 删除的声明 | 为什么不可能生效 |
|---|---|---|
| `[data-dkts-iv-editor="true"]` 下的编辑器标签栏、标签、标签列表（含 940 容器查询和 620 媒体查询里的几条） | 整条规则 | 自 0.8.158 起 `panel-editor.js` 只写 `data-dkts-iv-editor="false"` |
| `.dkts-terminal-field` | `width:auto;min-width:0` | 该类只用于 `[data-dkts-project-ports]` 里的端口下拉；`width` 由三类名规则给出，`min-width` 由行内样式给出 |
| ≤620px `.dkts-terminal-field` | `flex-basis:auto;width:auto` | 三类名规则的 `flex:none` 与 `width:auto` |
| `[data-dkts-project-ports] select.dkts-terminal-field` | 整条规则 | 三类名规则给出 `width`、`max-width`、`field-sizing`；`min-width` 见上 |
| `.dkts-dc-terminal-id>.dkts-native-field` | `display`、`grid-template-columns`、`max-width:146px`（保留 `align-items`） | 端子编号只出现在 `.dkts-dc-terminal` 里，`.dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field` 给出这三项 |
| 同上 `>field-label-row` | `margin-inline-end:8px` | 更强规则 `margin:0` |
| `.dkts-dc-terminal … field-label-row` | `inset-block:7px 8px` | 同选择器后一条规则 `inset-block:0` |
| `.dkts-dc-terminal … field-control` | `width:100%` | 同一规则后写 `inline-size:100%` |
| `.dkts-dc-segment-actions` 的 +/− 按钮 | `display:inline-flex;align-items:center` | `ui-page.css` 在 `plugin-page` 层给出 `display:inline-grid;place-items:center` |

保留：+/− 按钮的 `justify-content`、`text-align` 和端口按钮、图标、标签栏的同值声明，它们没有被覆盖，只是现在等于默认值，删除属于外观归属判断，留到后续。

**盘点。** C 412→393，D 1293→1274，A/E 不变；SDK 静态检查 0 项。

**证据。**
- DKDS 3.72.52：60 帧 DOM 与几何相同；像素差为状态栏内存读数和最大色差 7/255 的抗锯齿。
- DKDS 3.72.51：60 帧 DOM 与几何相同；像素差为内存读数和最大色差 2/255 的过渡噪声。
- `npm test` 638/638（3.72.52 与 3.72.51 各一次）。

**限制。** 层级判断依据 DKDS 3.72.5x 的 `*-page.css → dkds.plugin-page`；更早的宿主没有层时，同选择器的页面样式后加载，结论相同。未测 Windows、Android 真机。撤销本节提交即回到 0.8.212。

## 13. 2026-12-17 · R-20261217-010 / 4200 Unit：删除被同名规则覆盖的声明

**方法。** 静态扫描 `ui-shell.css`：同一文件、相同选择器字符串、相同 `@media`/`@container` 条件，后写的规则重写了同一属性，则前一条里的该属性永远不生效。含 `--dkds-look` 的条目跳过（外观名可能在构建时合并）；多选择器规则只在每个选择器都被覆盖时删除。另外删除插件和 DKDS 都不创建的两个标识的规则。

| 位置 | 删除的声明 | 为什么不可能生效 |
|---|---|---|
| `.dkts-main-grid`、`.dkts-work-region`、`.dkts-page-editor`、`.dkts-editor-tabs`、`.dkts-parameter-content`、`.dkts-terminal-strip` | 尺寸、`overflow`、`padding`、`position` 等 | 后面同选择器的规则重写 |
| 990/620 媒体查询与 620 容器查询里的同名规则 | 同上，部分整条删除 | 同条件里后写的同名规则重写 |
| 时间页 `.dkts-time-workspace`、`.dkts-time-source-modes`、`.dkts-time-event.dkts-time-signal`、600 容器 | `grid-template-columns`、`gap` | 同上 |
| DC 页端子标签、端子说明、参考行、预设、段落字段 | `display`、`align-items`、`min-width`、`column-gap`、`grid-*` | 同上 |
| 保持时间 `.dkts-retention-input` 的 122px 列宽 | 整条规则 | 后面同选择器给出 84px |
| `.dkts-bias-entry`（3 条）、`[data-dkts-icon-action]`（2 处） | 整条规则或选择器项 | 页面里从不创建这两个标识 |
| DC 策略、绘图、公式区的字段标签 `margin-bottom:3px` | 整条规则 | `.dkts-page-editor` 下的通用规则给出相同值，这些区域都在编辑器里 |

保留：600 容器里 `.dkts-time-workspace` 的 1.4fr 列宽（被 1.5fr 覆盖，但测试固定了这条文本，不为通过测试改断言）；被 Core 层覆盖的旧宿主兼容声明（需按 §6.3 加能力检测，属 E 类，后续处理）。

**盘点。** C 393→376，D 1274→1223，A 180→179，E 20；SDK 静态检查 0 项。

**证据。**
- DKDS 3.72.52：60 帧 DOM 与几何相同；像素差为状态栏内存读数和最大色差 4/255 的抗锯齿。
- DKDS 3.72.51：60 帧 DOM 与几何相同；另有绘图工具条悬停出现的时机差，基线重拍同样出现。
- `npm test` 638/638（3.72.52 与 3.72.51 各一次）。

**限制。** 未测 Windows、Android 真机。撤销本节提交即回到 0.8.213。

## 14. 2026-12-17 · R-20261217-011 / 4200 Unit：删除从不出现的类名样式和被覆盖的声明

**方法。** 把 `ui-shell.css`、`ui-page.css` 里的每个 `dkts-` 类名和 `data-dkts-` 属性与插件全部 JS、DKDS 运行时源码逐一比对；不出现的再查动态拼接（`'dkts-'+…`），只有分隔条类名是拼出来的。覆盖扫描放宽到两种情况：后写的无条件同选择器规则覆盖前面任何条件里的同一属性；`ui-page.css`（`plugin-page` 层）的无条件同选择器规则覆盖 `ui-shell.css` 里的同一属性。

| 位置 | 删除 | 原因 |
|---|---|---|
| ARB 序列按钮、步骤表、偏置详情、添加步骤按钮 | 整条规则（含 520/330/600 容器里的几条，及 `ui-page.css` 两处） | 这些类名已不再创建 |
| DC 旧方法、量程提示、行内问题、量程说明、Psweep 禁用说明、负载参考图标、保持检查、模板叶子、时序页脚、时间预览端子、导航遮罩 | 整条规则 | 同上 |
| 990/620 媒体查询里的 `.dkts-page-editor`、`.dkts-editor-tabs` | `overflow`、`padding`、`overflow-x`、`scrollbar-width` | 后面无条件同选择器规则重写 |
| 940 容器 `.dkts-dc-reference-fields`、560 容器 `.dkts-dc-segment-fields` | `padding-inline-end`、`column-gap` | 同上 |
| 坐标轴选择按钮 | `justify-content`、`text-align` | `ui-page.css` 同选择器同值，页面层优先 |

**盘点。** C 376→374，D 1223→1177，A 179→176，E 20；SDK 静态检查 0 项。删掉的样式大多是 D 类（外观归属本来就清楚，只是已失效），C 类只少 2 条。

**证据。**
- DKDS 3.72.52、3.72.51：各 60 帧 DOM 与几何相同；像素差为状态栏内存读数和最大色差 4/255 的抗锯齿。
- `npm test` 638/638（两个源）。

**限制。** 坐标轴选择弹层没有截图覆盖。未测 Windows、Android 真机。撤销本节提交即回到 0.8.214。

## 15. 2026-12-17 · R-20261217-012 / 4200 Unit：旧宿主兼容补偿改为能力探测

**支持范围。** 同一份插件对 DKDS 旧标签构建预览后启动：3.72.4 不接受清单；3.72.5 到 3.72.35 接受清单但激活失败（`Unknown look: radius-field`）；3.72.36 起正常。按 §6.3，删除前先验证范围，本节按 3.72.36 到 3.72.52 判断。

**方法。** 在 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 上各跑 60 帧，逐条把 C 类声明换成探测值，看计算结果是否变化；不变时先去掉插件里同族属性再试，仍不变才算被 Core 盖住。容器查询里的声明探测不准，一律不动。

| 位置 | 处理 | 原因 |
|---|---|---|
| PMU 端子 +/− 按钮 `--dkds-row-glyph`、`inline-size` | 改为 `data-dkts-legacy-row-button` 标记下才生效（E 类） | 只在 3.72.36 上生效；3.72.37 起 Core 给标题栏行按钮定尺寸 |
| 同按钮 `min-inline-size`、`block-size`、`min-block-size`、`display`、`align-self` | 删除 | 五个版本都被 Core 盖住 |
| 编辑器标签栏、扫描轴标题栏和操作区、DC 参考行字段和输入框、模板图标宽度、段落字段和 +/− 按钮、端口下拉宽度、SMU 脉冲限值和时序字段、DC 策略输入框、端子编号字段、端子字段标签和控件、耐久字段 | 删除被盖住的那几个属性，规则其余部分保留；4 条规则因此整条删除 | 同上 |
| 绘图工具条下拉 `min-width:0` | 保留 | 工具条只在悬停时出现，截图覆盖不到 |

**探测。** `markRowButtonSize` 在按钮挂进页面后读 `--dkds-row-button-size`（最多等 3 帧），读不到才写标记。新版 DKDS 上不写标记，插件不再声明这两个属性，结果仍是 Core 的值。

**盘点。** C 374→328，E 20→22，D 1177→1176，A 176；SDK 静态检查 0 项。

**证据。**
- DKDS 3.72.52、3.72.51：各 60 帧 DOM 与几何相同；像素差为状态栏内存读数、最大色差 7/255 的抗锯齿和绘图工具条悬停时机。
- DKDS 3.72.36：按钮前后都是 30×20、图形 8px，标记已写上。
- `npm test` 639/639（两个源），含新增的探测测试。

**限制。** 3.72.36 以外的旧版本只做了覆盖探测，没有逐帧截图对照。坐标轴选择弹层、悬停才出现的工具条不在截图里。未测 Windows、Android 真机。撤销本节提交即回到 0.8.215。

## 16. 2026-12-17 · R-20261217-013 / 4200 Unit：容器查询里的 C 类声明

**方法。** 覆盖探测增加条件检测：在声明所在的 `@container`/`@media` 规则内插入探测自定义属性，只对条件成立的元素判断声明是否生效、是否被 Core 盖住。对 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 各跑 60 帧，五个版本结果相同。

| 类别 | 条数 | 处理 |
|---|---|---|
| 条件成立且生效 | 18 | 保留，需 Core 提供对应 Unit 变体后迁移 |
| 截图里没有对应元素 | 17 | 保留，无法证明 |
| 条件在全部采集状态下都不成立 | 13 | 保留，可能对应未采集的尺寸 |
| 条件成立时被 Core 盖住，且找到 Core 无条件胜出规则 | 2 | 删除 |
| 条件成立时被 Core 盖住，但找不到 Core 胜出规则 | 4 | 保留（§6.3 要求先证明 owner） |

**删除的 2 条。**
- `@media(max-width:620px)` 编辑器标签栏 `.dkts-tab-bar{padding-inline:0}`：Core `[data-dkds-unit-template="tabs-v2"][data-dkds-unit-variant="compact"]{padding-inline:3px}` 无宽度条件，始终胜出。
- `@container dkts-dc-page (min-width:600px)` 时间设置网格输入框 `inline-size:100%`：Core `.dkds-field-control{inline-size:100%}` 无条件给出同值；`field-sizing:content` 保留。

**盘点。** C 328→326，A 176，D 1176，E 22；SDK 静态检查 0 项。

**证据。** DKDS 3.72.52、3.72.51 各 60 帧 DOM 与几何相同；像素差为状态栏内存读数和最大色差 4/255 的抗锯齿。`npm test` 639/639（两个源）。

**剩余。** 整个 C 类 326 条中，约 158 条在当前 Core 上确实生效，要等 Core 提供可选的 Unit 变体（DKDS 改动）才能迁移；约 136 条截图覆盖不到；6 条被插件自己的其他声明盖住；绘图工具条下拉 `min-width:0` 仍保留。撤销本节提交即回到 0.8.216。

## 17. 2026-12-17 · R-20261217-014 / 4200 Unit：改用 Core 公开的 Layout 几何参数

**方法。** 第 8 批之后仍生效的 158 条 C 类声明中，64 条无条件、不在伪元素上，取值都在 Core `ACCEPTED_LAYOUT_GEOMETRY_VALUES` 内。这些其实属于 B 类：已公开的 `units.layout.apply(node,{variant:'identity',geometry})` 在 3.72.36 起的所有版本里都能由 Core StyleGate 写出同样的值，取值表、断点和 `applyLayout` 代码在 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 中相同。对每条候选检查同一元素、同一属性族在任何条件下是否还有别的插件规则，有则保留。

**迁移的 14 条声明（目标节点均来自公开句柄）。**

| 位置 | 原 CSS | 现在 |
|---|---|---|
| 扫描轴面板标题栏 / 操作区 / 正文 | justify-content:space-between；justify-content:flex-end；padding:0 | Panel 句柄 `header.element`、`header.actions`、`body` 上的 Layout geometry |
| 输入设置面板正文 | display:flex；flex-direction:column；gap:8px | `body` 上的 Layout geometry（padding 仍在 CSS） |
| DC / Pulse 输入设置面板 | 正文 display:grid；标题栏 position:relative | `dcPanel` 新选项 `bodyGeometry`、`headerGeometry` |
| 扫描段删除按钮 | display:grid；place-items:center | Action `element` 上的 Layout geometry |
| 段 −/+ 按钮、PMU 第二端子按钮 | place-items:center | 同上 |
| 工作区项目、模板库、图形标题操作区 | align-self:center；margin:0 | `header.actions` 上的 Layout geometry |

**退回的 1 处。** 扫描轴标题 `display:flex;align-items:center;gap:7px` 在 3.72.36 上迁移后“内层扫描”小字下移约 2px（该版本写入时丢掉显式 align-items），保留在 CSS，测试锁定。

**Unit 元数据变化。** `apply` 只给已有节点加 Layout 装饰（`data-dkds-unit-layout-decorator`），不替换原模板；截图 JSON 里 Unit 清单 layout-v2/identity 计数增加，按钮多一个 layout 角色，标题栏按钮最近的 Layout 配方显示为 identity。挂载审计对这类节点给 WARNING UNIT_REVIEW_CUSTOM_GEOMETRY（复核提示，不阻断）。

**盘点。** C 326→312，A 176，D 1176，E 22；调用 A 275→285；SDK 静态检查 0 项。

**证据。** DKDS 3.72.52、3.72.51、3.72.36 各 60 帧：控件位置、尺寸、颜色和样式摘要全部相同。像素差为状态栏内存读数、最大色差 4/255 的抗锯齿，以及 940×627 关抽屉帧里图表工具条的显示时机（在截图前多做一次页面读取，新旧两版该帧逐像素相同）。`npm test` 640/640（两个源）。

**剩余。** 有冲突的声明（窄屏隐藏又恢复的标签、窄屏改 display 或 gap 等）留在 CSS；其他无冲突候选的目标节点没有公开句柄或需要逐个状态核对，留待后续；其余仍需 Core 提供可选 Unit 变体（DKDS 改动）。撤销本节提交即回到 0.8.217。

## 18. 2026-12-17 · R-20261217-015 / 4200 Unit：第 10 批 Layout 几何参数

**方法。** 同第 17 节。第 9 批之后剩 50 条无条件、取值在 Core 允许范围内的 C 类候选，重新编号后逐条检查冲突，只迁移目标节点能从公开句柄拿到、且值里没有 align-items 的。

**迁移的 9 条声明。**

| 位置 | 原 CSS | 现在 |
|---|---|---|
| 编辑器标签栏 | flex:0 0 auto；width:auto | Tabs 句柄 `element` 上的 Layout geometry |
| DC Limits / Plot / Quote Var / Associate Spec 正文 | align-content:start | `dcPanel` 的 `bodyGeometry`（display、gap 仍在 CSS） |
| 项目端口选择框 | flex:none | 字段句柄 `control` 上的 Layout geometry |
| SMU 脉冲导通时间、关断等待 | 标签行 flex:none；标签行与标签 white-space:nowrap；输入框 flex:1 | 字段句柄 `labelRow`、`label`、`control`（标签行 margin:0 仍在 CSS） |
| 耐久测试四个参数面板 | align-content:start | 面板内 Layout 节点上的 geometry |
| 模板图标 | display:inline-block | `units.layout.create` 的 geometry（列表项图标位仍在 CSS） |

**没有迁的无冲突候选。** 带 align-items 的 3 条（3.72.36 会丢）；直流端子名字段的 position、grid-column 3 条；`.dkts-page-editor .dkts-native-field` 的 align-content；`.dkts-dc-bottom` 等面板正文的 padding；PMU 设置标签行子元素的 flex；SMU 脉冲 Limits 行字段的 flex。

**盘点。** C 312→303，A 176，D 1175，E 22；调用 A 285→294；SDK 静态检查 0 项。

**证据。** DKDS 3.72.52、3.72.51、3.72.36 各 60 帧：控件位置、尺寸、颜色和样式摘要全部相同，差异只在 Unit 元数据。像素差只有状态栏内存读数、最大色差 7/255 的抗锯齿和 3.72.36 关抽屉帧工具条的显示时机。`npm test` 641/641（两个源）。撤销本节提交即回到 0.8.218。

## 19. 2026-12-17 · R-20261217-016 / 4200 Unit：第 11 批

**迁移的 5 条声明。**

| 位置 | 原 CSS | 现在 |
|---|---|---|
| DC 底部、公式、测量策略、应力偏置、测量时刻、SMU 脉冲设置等面板正文 | padding:8px 10px | `dcPanel` 的 `bodyGeometry`；DC 页的 Page Var 通过 `renderVariablesPanel` 新参数 |
| SMU 脉冲 Limits 行字段 | flex:1 | 字段句柄 `element` |
| 端子列“参考”选择框 | 字段 position:relative；标签行 position:absolute；控件 grid-column:1/-1 | `dcSelect` 在 `.dkts-dc-terminal-id` 里调用 `terminalReference` |

**过程中发现的问题。** 第一次漏了同样带 `dkts-dc-strategy` 类的应力偏置、测量时刻两个面板，截图在应力、BTI、HCI 三页显示内边距消失；补上后三页逐像素相同。测试按面板数锁定 10 处 padding。

**盘点。** C 303→298，A 176，D 1175，E 22；调用 A 294→297；SDK 静态检查 0 项。

**证据。** DKDS 3.72.52、3.72.51、3.72.36 各 60 帧：控件位置、尺寸、颜色和样式摘要全部相同，差异只在 Unit 元数据；像素差只有内存读数、≤7/255 抗锯齿和图表工具条显示时机。`npm test` 642/642（两个源）。撤销本节提交即回到 0.8.219。

**还剩的无冲突候选。** 带 align-items 的 3 条（等 3.72.36 退出支持范围或 Core 修复）；PMU 设置标签行子元素 flex；编辑器字段 align-content；扫描轴标题。其余 C 类声明都与窄屏或其他规则冲突，要 Core 提供可选 Unit 变体后才能迁。

## 20. 2026-12-17 · R-20261217-017 / 4200 Unit：第 12 批

**迁移的 5 条声明。**

| 位置 | 原 CSS | 现在 |
|---|---|---|
| 扫描轴标题 | display:flex；align-items:center；gap:7px | `panel.header.title`，align-items 用 placeItems:'center' 表达 |
| SMU 脉冲 Limits 正文 | align-items:center | `renderDcLimitTable` 的 `bodyGeometry`，只在脉冲页传 placeItems:'center' |
| 页面编辑器里的字段 | align-content:start | `numberField`、`fsproField` 和端子显示字段 |

**为什么用 placeItems。** DKDS 3.72.36 按属性表顺序清除缺省属性，清 place-items 时会连带清掉刚写的 align-items。placeItems 先清后写，所以能保留；justify-items 在 flex 容器上不起作用，因此只用于 flex 容器，grid 字段的 align-items 不迁。

**过程中发现的问题。** Core 对同一节点的第二次 Layout 写入会替换第一次。第一次截图逐像素相同，但逐元素计算样式显示直流端子列 6 个字段缺 align-content：“参考”字段的 position 写入、脉冲 Limits 字段的 flex:1 写入把它去掉了，端子显示字段也没写。三处补上后，每个元素的 21 项布局属性与改前相同，只多了两个 flex 容器上的 justify-items:center。以后在同一字段上再写布局参数，要把编辑器字段的 align-content 一起写。

**补查前几批。** 拿 0.8.209 与本批逐元素比计算样式，发现第 9 批的扫描段 × 按钮居中写在了 Action 外壳上（非 direct Action 的 `element` 是外壳），按钮本身一直由 Core 按钮样式居中，外观相同；本批去掉这次写入。另有隐藏状态下图标的指定宽度 16px→auto（显示时 flex:0 0 16px 仍给出 16px），以及 flex 容器上不起作用的 justify-items。第 9 批表里“扫描段删除按钮”一行以本节为准。

**盘点。** C 298→293，A 176，D 1175，E 22；调用 A 297→298；SDK 静态检查 0 项。

**证据。** DKDS 3.72.52、3.72.51、3.72.36 各 60 帧：控件位置、尺寸、颜色和样式摘要全部相同，差异只在 Unit 元数据；像素差只有内存读数、≤4/255 抗锯齿和关抽屉帧里图表工具条的显示时机；逐元素计算样式三个版本一致。`npm test` 643/643（两个源）。撤销本节提交即回到 0.8.220。

**还剩的。** 无冲突、能用现有布局参数直接迁的候选已经做完。剩下 293 条 C 类声明都和窄屏规则或其他规则冲突，或者是 grid 字段的 align-items、分散在多处的 PMU 标签行 flex，要 Core 提供可选 Unit 变体（或 3.72.36 退出支持范围）后才能迁。

## 21. 2026-12-17 · R-20261217-018 / 4200 Unit：Core 可选变体（弹出框正文）

**为什么先做这一组。** 剩下 293 条 C 类声明里，弹出框正文是最整齐的一组：8 种弹出框、22 条声明，值都在已接受的 Layout 词汇里，卡住它们的只是 Core 没有让插件声明弹出框正文布局的入口（规范 §3.3 不允许插件改 Core 部件）。

**Core（DKDS 3.72.53，本地）。** `popover.create` 新增可选 `bodyGeometry`、`bodyResponsiveGeometry`，Core 在第一次定位前用 identity Layout 写到正文上，并标记 `data-dkds-unit-popover-body-geometry="core"`；不传则不变（规范 §3.4）。

**插件。** `popoverWithBody` 传入正文布局；在 3.72.52 及以前的宿主上，正文没有标记，就把同样的布局写到 Core 返回的公开 `body` 上。

| 弹出框 | 原 CSS | 现在 |
|---|---|---|
| 流程设置、时序示意提示 | padding:10px；display:grid；gap:8px | bodyGeometry |
| SMU 积分档、过压上限与 PMU 补偿 | padding:10px 12px | bodyGeometry |
| 端口扫描 | display:grid；align-content:start；gap:8px；padding:10px 12px；flex:1 1 auto；min-block-size:0；overflow:auto | bodyGeometry（min-block-size 写成 minHeight:'0'） |
| 端口映射 | display:grid；gap:12px；padding:12px | bodyGeometry |
| 图窗 X/Y | display:grid；gap:10px；padding:10px | bodyGeometry |
| DC 可采集信号 | gap:0（另继承 X/Y 的 display:grid） | bodyGeometry {display:grid, gap:0px}；padding:6px 仍在 CSS |

**盘点。** C 293→271，A 176，D 1175，E 22；调用 A 298→300；SDK 静态检查 0 项。

**证据。** 6 种弹出框实开，3.72.53、3.72.52、3.72.51、3.72.36 上正文计算样式、子元素位置和截图都与改前相同（0 像素）；端口扫描用同结构弹窗对照相同。60 帧两条路径全同，像素差只有已知噪声。`npm test` 644/644（三个源），DKDS 594/594。

**还剩的。** 271 条。下一组较大的是：逻辑属性名（inline-size、block-size 等不在属性表里，约 40 条）、窄屏 @container 断点不在已接受列表里（约 50 条）、标签行在宽屏隐藏成 1px、窄屏再放开的写法（约 10 条）。各自需要一个新的可选变体。

## 22. 2026-12-17 · R-20261217-019 / 可选的表格字段标签（第 14 批，本地候选）

基线：DKTS 7d4e91ef / 插件 0.8.222，DKDS dev 2ddd1115 / 3.72.53。候选：4200 0.8.223 + DKDS 3.72.54，未发布。没有修改主程序正式固定版本。请勿把旧 SDK 已实现的宽度选项和本批的列标签混为一项。

- PMU / 任意波形段表：330 CSS px 及以下显示字段自己的标签；更宽时保留可访问名称、视觉上改用共享表头。保留原命名容器，增加公共名字 dkds-field-label-table。即使中间出现更窄的匿名容器，也以这张表为准。
- 时序/保持：普通行以最近的容器 300 CSS px、字段较多的行以 420 CSS px 为界。无论断点哪侧，都使用同一 DOM 输入控件、原 label 关联、原单位和数值。只有直接 Field 子节点参加，默认不变。旧 Core 缺少能力才走原样式，不按版本号猜。
- 同一源码盘点：C 271→246，A176 和领域 D1175 不变，E22→47。25 条旧 CSS 并未凭空消失：只有没有新 Field 方法的宿主才写相同的 5 项标签属性。这不是减少了 25 个用户可见故障。
- 11 种视口共 60 帧原/新离线 Chromium 158 对照：60/60 仓库快照相同；另查每节点 28 项计算样式、边界盒（每侧共 51,059 个节点出现项）。唯一额外几何差异为 390 时间页的图区标题横坐标 0.002 CSS px，非字段；标签直接归属、名称和值无差异。54/60 整图像素相同；另外 6 帧散点差，最大色道差 7/255，未修改基线。UI 截图不等于 Windows、原生 Android 或仪器验收。
- 可复验命令：node tools/verify-4200-field-column-labels.cjs BEFORE_HOST AFTER_HOST（可设 DKTS_CHROMIUM）。从真实 PMU、普通时序、详细时序取得字段行，交叉改变外表与匿名内层尺寸，检查 24 个临界状态、96 个字段，标签关联、显示位置和值一致。此测试改变的是隔离容器宽度，不是实际设备。
- 本批未改采集、数值精度或已有绘图；其余 246 条候选继续按实际所有权迁移，保留合法领域样式。待用户确认前不推送，不替换既有正式包或更新源。

## 23. 2026-12-17 · R-20261217-020 / Field 控件逻辑尺寸（第 15 批，本地候选）

基线为第 14 批本地的 DKDS 6a6efe8d / 3.72.54 与 DKTS f5ffed7c / 4200 0.8.223。候选 DKDS 3.72.55 / 4200 0.8.224。应用仍是正式 DKTS 0.3.105 的 DKDS .52 pin，不伪造正式配对或安装。

- 4200 六个原规则共 13 个尺寸声明进入按能力检测的旧宿主回退；已验证的新宿主使用 Core 的逻辑轴而不重建控件。原规则中页码下拉的 0 下限、端口下拉的 none 上限实际未获胜；现代路径保留原有 50px 内容下限、240px 主题上限。剩余 C233；命名容器里的 PMU 偏置行条件、85px 分页容器和其它领域规则仍归插件所有。
- \`node tools/verify-4200-field-inline-size.cjs BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]\`（可设 DKTS_CHROMIUM）。1591/390 两种真实浏览器入口合计 28 次控件观察，包含接线弹窗、参考量、类型、端子参考、35 段 ARB 前后两页及双端电压函数。比较实际边界盒、逻辑及物理上下限、显示文字、选项、值、禁用、焦点和辅助标签；型号计划只在内存打开，不连接仪器。
- 另测 SDK 标准 Field：横排 LTR/RTL、直排 RL/LR 各含普通和按内容定宽场景，验证逻辑轴切换、容器上限、替换、复位与默认；真实控件路径不启用新的 field-sizing。不把页面截图当作 Windows/Android 安装结果。
- DKDS 完整检查 `npm test` 596/596；DKTS 精确候选源在正式 .52、候选 .55 都是 646/646（云机限制的一个网络枚举用旧回环夹具提供 127.0.0.1 元数据，实际本地 TCP 和断言未改）。两条宿主路径各通过 28 次控件等值；.55 的四种书写组合且普通/内容两型通过。桌面参考块和移动端口映射两组原图分别逐像素相同。

## 24. 2026-12-17 · R-20261217-021 / 标准 Field 命名容器断点（第 16 批，本地候选）

基线第 15 批 DKDS 5fbdcf9c / 3.72.55、DKTS b3e9e6c4 / 4200 0.8.224；候选 3.72.56 / 0.8.225。正式 DKTS 0.3.105 的 Core pin 仍为 .52。

- 端子参考 Field：编辑区内容盒 ≤440 CSS px。采用原先获胜的 118px flex 基宽与自动逻辑尺寸，不复述被覆盖的 146px，也不抢占 CSS 实际 8px 普通边距。脉冲编辑区原来的双名字都保留。大于阈值不写外观。PMU 偏置表控件：表宽 ≤330 时填满逻辑轴且不设上限；编辑区 ≥600 时保留旧的物理 width、逻辑最大与最小尺寸声明。两个条件交叉时真实 DOM 的尺寸、数值和文本均相同。未改动非偏置的任意波形 Field。
- C 233→224，9 条原候选声明仅在无该能力的宿主命中；A176、D1175 不变，E60→69。不移动终端三段的领域布局、图表或采集逻辑。
- `node tools/verify-4200-field-containers.cjs BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]`（可设 DKTS_CHROMIUM）。1591×900 与 390×844 每种 36 个场景：DC/Pulse 各 7，PMU 偏置和详情各 11。用额外边框及内距使边界盒比 CSS 内容盒多 7.75 px，交叉验证 439.75/440/440.25、329.75/330/330.25、599.75/600/600.25 px；附近放置相反宽度的匿名及同名容器。CDP 查命中条件，实际控件大小、标签/焦点、选项和原值逐项对照。每条路径 72 个条件、494 次控件观察。宽度变化前后保存的程序不变；显式打开详情会照旧分开记录边沿和保持时长，两版序列完全相同。
- 真实窄窗收起导航后，编辑区内容宽 342px、PMU 表 308px；直流端子和 PMU 表的原图两组分别逐像素一致。完整 DKDS 对照另测共振分析的 1591/940/390 视口，合成输入字节、6 个峰和三张主绘图区逐像素相同，状态栏有正常易变内容。
- DKDS 597/597；DKTS .52/.56 各 647/647（云机单个网络枚举沿用隔离回环元数据夹具，真实 TCP 和断言未改）。浏览器离线预览，不等同 Windows/Android 安装、更新或真机测试。

## 25. 2026-12-18 · R-20261218-001 / Field、Panel 正文及标准字段网格（第 17 批，本地候选）

基线是第 16 批 DKDS .56 / 4200 .225。本批 DKDS 3.72.57 / 4200 0.8.226；正式 DKTS 0.3.105 的 DKDS pin 仍为 .52，未更改推送、签名或自动更新。

| 标准部件 | Core 负责 | 仍归插件 |
|---|---|---|
| DC/Pulse/其他复用参考 Field | 标签与控件的两列 Track；560/940px 旧级联中，后写的 940px 规则把 560px 的单列覆盖。现代保持原来实际两列。 | 顶栏排列、固定宽与滚动 |
| DC 扫描段 Field | 670px 前普通 58px、下拉 82px 基宽；达到 670px 即普通 48px、下拉 84px 且 grow 1.2。普通 Field 实际下限仍为原生 0px，而不是旧 CSS 被主题盖掉的 40px。Pulse 共用段仍只使用基础轨道。 | 何时显示量程、布局父行、下拉主题语义和实际参数 |
| SMU 脉冲 Timing Field / Limits 正文 | Timing 单排内联 Field；560px 后以原 0px flex 基宽填满，但保持原生 4px 列距（旧 CSS 5px 未获胜）。Limits 的 Panel 正文沿用 560px 处的行流和间距切换。 | Timing 外层行、卡片排列和字段数值 |
| Endurance Fields | 普通 88px 自动列；脉冲编辑区达到 850px 时，从四个实际直接子项起采用四列，从五项起采用五列。 | 子项内容、各面板间位置、读出和程序规则 |

盘点 C224→198，E69→95，A176 与领域 D1175 不变，SDK 警告 0。26 条按原位置和权重保留为仅旧能力缺失才匹配的回退；这是 CSS 写入归属的变更，包括旧的影子声明，不是 26 项外观修复。两种原命名容器保留并增加公共别名；读取 CSS 的真实内容盒，没有设置取整阈值、监听器、重建控件或改动数据结构。

可复验：`node tools/verify-4200-editor-flow.cjs BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]`。1591、570、390 三种工作区；检查真实 560/670/850/940 的阈值上下 0.25px 以及等值点，分别使用已存在的外层或更近的命名容器。真实控件的状态、原始保存序列、布局、选项、焦点及布局前后默认 Unit 路径一并对照。使用隔离模拟项目，不访问真实仪器和用户设备。

验收见本地回执：新能力路径在三种浏览器视口共 180 个条件、660 次实际 Field 观察。完整 60 帧快照相同；复查 51,059 个节点的样式与位置，只有手机时间页一个未迁移的图区标题 x 相差 0.002 CSS px。54/60 整帧无像素差，其余总计 52 个低色差像素（最高 4/255）；前后对照图内的四组原始裁图逐像素一致。独立共振分析对照在 1591/940/390 下三个主图字节一致，合成原始数据与 6 个峰相同。DKDS 598/598；DKTS 两种 Core 源均 648/648。云机测试沿用回环网卡元数据夹具，不改真实 TCP 或断言。

## 26. 2026-12-18 · R-20261218-002 / Panel 标题栏与正文（第 18 批，本地候选）

从 DKDS 3.72.57 / 4200 0.8.226 续做：本批局部候选为 DKDS 3.72.58 / 4200 0.8.227。正式 DKTS 0.3.105 的 .52 pin、签名和更新源均未改。

- **Header**：标准 X/P 扫描标题、History 标题及 inline meta、DC 扫描页直接底栏卡片、时序表直属标题。X/P 按实际视口 ≤620px 换行；此前 CSS 写过 4px，但原生实际 gap 是 8px，本批保持 8px。DC 扫描页的 35px 下限与 4px 块向内距没有扩散到 DC 目标页或 SMU 脉冲；时序 35px 不作用于图窗或无头 Panel。
- **Panel 正文**：迁移旧输入/固定偏置/端子量程、扫描选项、目标与策略的真实内距；History 的本地滚动与定位；DC 输入/设置卡网格；Time 与 PMU 通道卡正文。DC “绘图”只迁设置卡 X/Y/H/P 的两列，不改图；Quote Var 保留 4px 而非共用的 5px。Time 输入设置在原编辑区达到 600 CSS px 且具有关系行时，仍由插件的领域规则采用 flex，Core 默认 grid 没有抢写。
- **未搬**：三个工作区标题不创建标题栈，保留对应的 3 条未命中声明；导航收起规则、X/P 徽标、Psweep 的开关隐藏、DC 输入标题 z-index、数据行和图窗都没有迁移。旧宿主通过同一个选择器权重仅恢复原声明。
- C198→161，E95→132，A176、D1175 不变。37 条原候选是 14 Header/meta、23 Body 源声明，含被覆盖的旧声明，不代表 37 项外观改动。SDK 静态检查 0。
- 可复验：`node tools/verify-4200-panel-chrome.cjs BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]`。真实挂载桌面与窄屏、中文与英文，多组布局、开关状态和数据字段；保持编辑器 410px 独立改变视口 619/620/621，还用真正的容器内容盒 599.75/600/600.25 区分 Time 的领域规则。History 使用仅在隔离预览出现的 22 个合成导入记录，不走仪器或实测写入路径；检查选择状态、滚动、筛选与清除选择。
- Core 完整检查 599/599，DKTS 两种 Core 源均 649/649；云机测试沿用回环网卡元数据夹具，没有修改真实 TCP 或断言。独立完整 DKDS 的三个共振主图区逐字节相同，合成输入和六个峰相同。浏览器证据不等同安装或仪器验收。

## 27. 2026-12-18 · R-20261218-003 / 工程树、模板库、编辑页签（第 19 批，本地候选）

从 DKDS 3.72.58 / 4200 0.8.227 续做；目标候选 DKDS 3.72.59 / 4200 0.8.228。正式 DKTS 0.3.105 仍固定原 3.72.52，不修改签名、更新源与构建计数。

| 核对对象 | Core 所有 | 插件所有 / 保留的有效差异 |
| --- | --- | --- |
| 工程树、紧凑导航 | 可选 Tree Layout 的滚动内容流、现有标题动作定位、标准行内容/操作隐藏、现有滚动宽度限制 | 48px 紧凑导航容器、显示状态、选择/路由、原滚动恢复、仪器流程按钮语义。未复制输掉级联的滚动条和指示线内容写入。 |
| 内置与自定义模板 | 真实内置 Tree 的隐藏分支、List 前导掩膜、直接 Action 单行裁切 | 原 SVG URL、领域标签、保存/打开、两层折叠状态、分隔条和手势。在原 Core 实际生效的 30px Action 最小宽度不改；History 分组勾选不是图标。 |
| 页签 | 可选的最小 37px 和键盘焦点 4px 下划线 | 原标签线、选中状态、滚动容器、焦点切换和参数编辑。没有新键盘监听器或新的焦点顺序。 |

CSS 盘点 A176 不变；C161→122，E132→169，D1175→1176。核对的 39 条中，37 条原声明改为缺能力时精确匹配的回退，2 条直接按钮中不存在的 `Action Label` 被移除。D 多一条只因拆出原先混写的库/分隔线显示，业务变化为零。不要把源声明计数当成 39 项功能或外观改动。

复验运行 `node tools/verify-4200-navigation-chrome.cjs BEFORE_HOST AFTER_HOST core|fallback [EVIDENCE_DIR]`（设置 `DKTS_CHROMIUM` 为本机 Chromium）。新 Core 和 .52 各与自己的第 18 批同源渲染比较。真实点击/键盘使用工程树、紧凑菜单、模板两层折叠、保存及打开测试/流程、中文/英文、RTL、页签焦点和历史分组勾选；本地合成历史条目只用来验证样式不误伤标准勾选，不代表测量。另对照原有 60 帧测试矩阵与共振分析数值/主图。验收回执必须区分浏览器、静态检查、原生安装和实机；本批不签名、不推送、不发布，不跑原生安装和设备。

## 28. 2026-12-18 · R-20261218-004 / Field 标签、标准尺寸与端子 Field（第 20 批，本地候选）

在 DKDS 3.72.59 / 4200 0.8.228 的基础上，候选 DKDS 3.72.60 / 4200 0.8.229。正式 DKTS 0.3.105 的公开 3.72.52 pin、签名、自动更新源及快照编译规则均未修改。

- **标签、状态**：可选 Field 标签按原来两个不同的宽度条件显隐。Sweep 以真实最近容器宽度为准，621 CSS px 起隐藏；620.25、620.75 的标签实际一直可见，旧 shell 的隐藏声明未获胜。旧 Target 按视口 621px，不改为容器。三条 Time 采集信号的六个标签实际一直可见，保留有效行为，不把旧的无效隐藏写进 Core。SMU 标签原来有效的底边距仍为 3px，PMU 通用标签子项保留不可压缩；只读输入可聚焦，可复制，不转换为 disabled。
- **标准尺寸**：DC 目标页 X/Y/H/P 设置只迁实际控件宽度，不改图区、公式或信号选择；Strategy 的原生控件仅去掉物理宽度上限。标签区顶部 Ref 构成仍由以前的条带、滚动和 Outputs 规则管理，只将直属标准 Field 的非末项固定内容、末项占空余写入 Unit。35 行 ARB 的原生分页 Field 壳仍是 85px，内层 select 的逻辑尺寸与选项独立。
- **端子字段**：传统 SMU 设置共享两行，真正视口 ≤620px 时变为原来的两个自动行。现代 Ref 覆盖标签保留同一 label/input 关联、14px 块高、31px 文本缩进、LTR/RTL 逻辑边缘和点击穿透，已有命名容器 ≤440px 的 118px 收缩基宽与原边距均未改。Scope 不扩展到独立模式/角色、测量拓扑或写入逻辑。
- **逐条计数**：C122→68，E169→211，D1176→1188，A176 不变，SDK 警告 0。从 54 条审计中，42 条原 CSS 改为只有旧能力缺失才使用的精确回退（含之前被覆盖的声明）；12 条明确是 GNDU 标牌组（2）、4200 模式/方法的列槽（8）、旧端子标签后的放置（2），不改变 CSS，明确归入领域。不能理解为 54 次外观修改。
- **复验方法**：`node tools/verify-4200-field-presentation.cjs BEFORE_HOST AFTER_HOST core|fallback [EVIDENCE_DIR]`（选择已安装 Chromium）。验证真实 legacy IV/C–V、DC、SMU 脉冲、PMU 耐久、Time 和 35 行 ARB；实际视口分别渲染，容器包含 619.75/620/620.25/620.75/621/621.25 及 439.75/440/440.25，另验 RTL 的标签点击穿透、真实已挂载 Field 的动态只读状态和禁用约束、可聚焦的连段只读起点、默认 Unit 及原样保留的 `-0.00000012345678901234567` 示例字符串。所有仪器相关项目都是本地模板/计划，不构成硬件测量、安装或发布。

## 第 21 批：绘图框、选择浮层与行按钮收口

候选版本 **DKDS 3.72.61／4200 0.8.230**。开发和验证仅在本地，没有更改 DKTS 的 3.72.52 正式 pin、签名、主线或自动更新通道。

- 图框继续使用原有的科学绘图与 Raw Table。Core 接管可选的图框正文、图例条目和下拉框外观。保留实际层叠结果：标题栏 190 px 的控件上限、正文 `1 1 auto`；图轴、输出文件、图表数据和计算不改。
- X／Y 和 Outputs 选择器接管标准按钮对齐与浮层顺序。Outputs 保留原 6 px 内边距，扫描浮层的标题和独立滚动正文不改。只有指定的 Picker 提升层级，普通浮层不受影响。
- Core 负责标准 −／+ 紧凑外观和单个禁用按钮的变淡，不增加也不删除按钮。不改新增／移除命令、可读／可写状态、4200 表格的字段顺序、窄屏格位和实验语义。
- [68 项逐条清单](unit-closeout-ledger.csv)：32 项转 Core 并保留限定的旧宿主回退；28 项逐字不改、仍由 4200 管理；6 项在实际结构中无法命中的规则删除；2 项已有 Core 负责，取消重复写入。这里的 C=0 是这份候选队列经过审计后的结果，不表示插件去除了全部 CSS。

## 3.72.61 单一路径：停止提供旧 Core 的 Unit 外观降级

DKTS 应用 V0.3.106 完整包固定 DKDS 3.72.61 的主线源码
`becc2970d89268a53c758d8bd34d94a5248fb6fc`，仍使用 4200 插件版本 0.8.230
和原有签名、应用标识及更新渠道。新插件明确要求 `ui.unit-templates.presentation`；
缺少此契约的 Core 会在插件校验时拒绝，不会安装一个缺少布局支持的版本。
这不是 CSS 热更新。

取消 249 条只针对旧 Core 标记的 CSS 声明及对应 UI 分支（此前计作
E 的 243 条，另有 5 条旧树布局与 1 条旧图标外观 token）。
在冻结的 60 个场景中，仍活跃的旧写入只有共享端口两层行容器的垂直居中；
通过 Core Layout 的 `placeItems:'center'` 保持其现有外观。
其余 1,386 条现用的 CSS 声明及顺序不变。项目数据兼容、浏览器本身的控件能力差异、
旧实验方案、测量数值与软件更新回滚，不属于这次删除范围。
