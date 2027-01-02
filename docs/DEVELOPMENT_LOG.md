# DKTS 开发日志（累积，不删除失败记录）

每次实质开发均追加：时间、需求 ID、DKTS GitHub SHA/PR、测试与发布、失败和未验收项。此文件不是仪器实测日志；以前开发记录只做可核查的追溯摘要，不能声称包含全部历史聊天文字。

## 2026-11-10 / 所有权与架构纠偏（进行中）
- 需求：R-20261110-001。DKTS 专属开发；DKDS 只通用通信、热更新和本地完整更新；删除内置 4200；保留非分析插件并复刻 FS-Pro；需求/日志入 GitHub。
- 已完成：审计 DKDS `4200` 分支，发现源插件目录仅有通用插件、`builtin.connectivity-center` 以及禁止内置 4200 的回归测试。关闭 DKDS 业务开发 PR [#16](https://github.com/davidkane0526/DK-Data-Studio/pull/16)；未合并其代码、未修改 DKDS 源码。
- 新的 DKTS 统一开发分支 `work/dkts-framework-migration`，新增架构规范、用户需求台账、开发日志和 DKDS 上游只读核查方案。
- 待证实：用户机器上安装的 4200 是外部插件、旧安装缓存或实际旧发行包；不能凭当前 GitHub 源码断言已从用户机器删除。DKDS 的其他历史远程分支尚未删除。完整 DKDS Host 在 DKTS 内替代现有独立 WebView 壳尚未实现、不可宣称完成。

## 2026-11-10 / DKTS 只读框架与发布治理验证（PR #14）
- 需求 R-20261110-001、R-20261108-001，代码分支 `work/dkts-framework-migration`，首批提交 [1027b183](https://github.com/davidkane0526/DK-Test-Studio/commit/1027b1834a1ff0bad43c70739ad375c00ed48dff)，PR [#14](https://github.com/davidkane0526/DK-Test-Studio/pull/14)。
- 使用只读 DKDS `4200` SHA `20f05685`，上游实际为 17 个内置插件；在 DKTS **副本中**保留 11 个非分析插件，排除 6 个分析工作台/算法。保留插件包括通信、数据中心、主题、Status、Pulse import、Pulse Sampler 等；原始 DKDS checkout `git status --porcelain` 为空。
- 新增 `tools/dkds-host-profile.cjs`、`tools/stage-dkds-host.cjs` 和只读框架 CI，生成完整 DKDS 框架 DKTS 暂存源码和可审计插件清单。CI [框架核查](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42769073733) **成功**。该暂存源码 **不能作为完成的 Windows/Android 新宿主发布**，更新源/FS-Pro UI/实机验证仍是阻塞项。
- 正式 DKTS Release 从六个相互混淆的资源改为四个明确资源：Windows Portable、Android APK、UI Bundle、硬件能力数据库；legacy/native `.dkplugin` 留在 DKTS 研发预览源，不混入 DKTS 正式安装包。具体发布后仍须逐一验证 Release。
- 已添加 GitHub 跟踪事项：[DKDS/分支归属 #15](https://github.com/davidkane0526/DK-Test-Studio/issues/15)、[DKDS Core 迁移 #16](https://github.com/davidkane0526/DK-Test-Studio/issues/16)、[FS-Pro 和测量 #17](https://github.com/davidkane0526/DK-Test-Studio/issues/17)。
- 未完成：DKDS 多余远程分支删除（连接器无删除操作）、已安装旧 4200 插件来源核验、真正 DKDS 宿主版 DKTS 运行/更新器接线与 FS-Pro 全量界面验证。未主动修改任何 DKDS 仓库源码。

## 2026-11-10 / 早期可核查记录
- [DKTS PR #12](https://github.com/davidkane0526/DK-Test-Studio/pull/12) → `9731cc57`：Core-native 离线 X/P editor、参数行、None 端口、热更 a121；CI 与 Release 成功。**不足**：独立版未真正继承 DKDS 主宿主。
- [DKTS PR #13](https://github.com/davidkane0526/DK-Test-Studio/pull/13) → `1a615606`：原生插件 v0.8.1、分段预览大数据表、KXCI 规划规则一致、原生/旧插件分发区分，V0.3.13 a122 完整包 6 项资产发布。**不足**：旧版插件仍打包供兼容，易造成用户对两种分发的混淆；最新要求需要统一。
- [V0.3.13 a122 Release](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-preview-v0.3.13-a122)：Windows/Android/两种 DKDS 插件/UI Bundle/硬件能力数据库；CI 成功不构成真实 4200A 接线和输出验收。
- DKDS `4200` 分支 HEAD 曾验证为 `20f05685`、通用通信插件存在，源码清单无内置 Keithley 插件，但不代表本地历史安装无遗留。

## 长期日志模板（每次继续追加）

### YYYY-MM-DD HH:mm +08:00 — <变更>
- 需求 ID / 原话链接：
- DKTS commit / PR：
- 修改文件与原因：
- 单元、集成、真实桌面/Android 视觉测试：
- 构建与 Release 下载链接：
- 真实仪器验证（是否实际连接、型号、版本、只读/输出，原始数据证据）：
- 未完成、风险和回退方法：

## 2026-11-10 / 网页 UI Demo 与 DKTS 分支治理（实现提交待验证）
- 需求：R-20261110-002、R-20261110-003（GitHub Issue #19）。
- 在 DKTS 内新增从现有 Web UI 生成静态站点的工具、纯离线演示适配器、GitHub Pages/Actions 流水线及安全回归测试。演示不修改 DKDS，不允许连接 4200A 或执行任何输出，也不将规划曲线伪装成仪器采集。
- 加入对 main 已完全包含、非保护且无活跃 PR 的历史分支的保守自动清理；其他有独有提交分支保留用于后续归并审查。删除结果以 GitHub Actions 实际输出为准，不在本日志预先声称清理成功。
- 待验证：Actions 网站构建、GitHub Pages 是否已开启以及真实可访问地址；桌面/Android 实机视觉测试、真正 DKDS Core Host 迁移及实际 KXCI 安全运行。此次只交付 UI 预览构建，不是新原生安装包验收。


## 2026-11-10 / 网页 UI Demo 初次运行结果及浏览器检查
- DKTS 提交 [ecf42750](https://github.com/davidkane0526/DK-Test-Studio/commit/ecf42750bf0b8e5a07015dce153b7e71e4e43916)：网页资源构建、离线安全测试与 Actions artifact 成功。 [网页构建 #42784784297](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42784784297)。
- Pages 部署**失败（404）**，明确为仓库尚未启用 GitHub Pages：需有权限的维护者从 GitHub Settings > Pages 将 Source 设置为 GitHub Actions。网页打包产物已在本次构建工件可下载，不可声称线上地址已可访问。
- [分支治理 #42784784170](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42784784170) 成功删除已完全并入 main 的 `feat/kxci-native-smu-runner-ui-compact`，从 19 条减到 18 条；17 条有独有提交或保护关系的分支暂保留，不能把删除工作视为全部完成。
- 继续新增真实 Chromium 桌面和平板视觉交互测试：检查测试卡片、Xsweep/Psweep、禁用测量输出、无模拟 raw 行及无 `/api` 仪器请求；产出截图工件。测试结果以后续 CI 为准。

## 2026-11-10 / Chromium 回归与分支清理补充
- 初次 Chromium 运行进入真实桌面端 I–V 工作区，但断言只接受“等待仪器返回原始数据”，实际 UI 空数据提示为“暂无该测试方式的实测数据”。属测试文案匹配问题，不能据此声称网页功能通过；现已修正并重新触发测试。
- 分支清理升级为两项可核查的删除依据：① 已完全合并于 main 的历史分支；② 已合并 PR 对应分支、合并记录证明且该分支 HEAD 与合并时 PR HEAD 完全一致。活跃 PR、保护分支、备份和未审查的独有提交均保留。删除结果仍以 workflow 回报为准。

## 2026-11-10 / 自包含网页 Demo 与中文截图可读性
- 已用 GitHub Actions Chromium 渲染桌面 I–V 和平板 I–V/Psweep 页面，交互检查及无仪器请求检查通过；生成 4 张截图。容器截图审查发现 Ubuntu 浏览器环境缺少中文 CJK 字体，中文标题显示方框；已在 CI 浏览器步骤增加 `fonts-noto-cjk` 安装，待下一轮验证。
- 增加单文件 HTML 构建器，将当前网页、CSS、DKDS/D3 脚本和安全离线适配器打包为一个无需 Web 服务器的 HTML 文件，Actions 输出单独可下载工件；本地导出的首份 HTML 另已生成。该工件不替代未来真正 DKDS Core Host 开发。

## 2026-11-10 / 用户拒绝网页回退，FS-Pro 工作区纠正
- 需求 R-20261110-004。此前 `ce90a57c` 静态网页 Demo 的 build 脚本直接拷贝旧 `web/index.html` 及被拒绝的 a97 视觉回退样式；虽然 CI/Pages 成功，但**网页 UI 选型错误**。用户明确拒绝，必须保留此失败记录，不得再把旧界面作为新 Demo 首页。
- 基于 LabExpress/FS-Pro 公开界面资料和既有用户层级要求，新增 `web/fspro-workbench/` 的独立可复用 Page/Scan 编辑器：Project Explorer、Routine/Page、Info/Sweep/Target/Strategy/Limits/Page Var/Associate Spec、嵌套 X/P 扫描、端口独立量程/限流和固定偏置。构建器改从该新页面生成 Pages/单文件 HTML，完全阻止旧卡片 UI 误发。
- 运行时仅规划，不允许仪器连接或虚构原始数据。数据绘图视图继续引入现有 DKDS 科学绘图分发内核（空数据），规划曲线有清楚标识。FS-Pro 外观/层级尚须与完整厂商手册和用户确认截图进一步核对，不把此次演示当作 1:1 完成，也不把它称为真正的 DKDS Core Host 应用。
- 增加 Node 规划/安全边界回归、真实 Chromium 桌面/平板截图与交互测试。实际测试/Pages/附件以 GitHub Actions 报告为准；未合并的 Core Host 预览 PR #18、Windows/Android 新宿主应用仍是后续工作。没有修改 DKDS。

## 2026-11-10 / FS-Pro 与原生 DKDS 扫描契约对齐
- 网页 Xsweep/Psweep 规划器此前采用 `Math.floor(...)` 估算点数，可能默默截断无法到达的指定终点，例如 0→2 V、0.3 V 步长。这会造成网页预览与原生 DKDS/KXCI 规划不一致。
- 修正为与 `integrations/dkds-native/model.js` 一致的严格终点整除检查；单点段必须 0 步长；单段上限 4096 点。新增网页与 DKDS 原生插件模型双层循环总点数一致性测试。仍为离线规划，未授权仪器输出。

## 2026-11-10 / FS-Pro Project→Routine→Page 实体化
- 修复网页 Demo「＋ Routine」此前复用「＋ Page」弹窗、没有真正 Routine 对象的错误。新增 `routines` 数据模型、`routineId` 页面所有权、按 Routine 分组的项目树、真实 Breadcrumb 与新增 Routine / Page 操作。
- 规划草稿改存 localStorage，兼容旧 sessionStorage；导出项目包含 Routine 与 Page 的归属关系。新增桌面、平板 Chromium 交互断言，以 CI 为最终判定。此项仅在 DKTS 网页工作区实现，Core 宿主尚需进一步集成，未修改 DKDS。

## 2026-11-10 / FS-Pro 真实 Spec 对象与 Page↔Spec 关联
- 网页此前只有“Associate Spec”复选框，没有 Spec 实体。新增单独的 Spec 集合、项目树入口、Spec 选择器及可持久化的 `associateSpecId`，项目导出带 Spec 和 Routine 与 Page 所有权。
- 保持只规划、无测量输出、无虚构原始采集。新增 Chromium 测试要求新建 Spec 并验证 Page 关联。该层目前实现于 DKTS Web FS-Pro 预览，Core 宿主尚未集成 Spec，同样不声称像素级 1:1 验收。

## 2026-11-11 / FS-Pro Device 归属与发行版本
- 需求 R-20261111-001（用户原话已由 `3319f73` 入账）。DKTS Web 工作区将固定的 MOSFET 占位文字改为可创建/切换的 Device 实体，Routine 与 Spec 按设备归属隔离，Page 仍归属于 Routine。
- 对浏览器历史本地状态补充向后兼容的 Device ID，导出的规划 JSON 升级 v2 并包含 devices/routines/specs/pages；增加 Node 静态检查和 Chromium 桌面/平板的跨设备 Spec 隔离测试。
- 主程序 V0.3.13 不变；GitHub Actions 负责自动递增 `aNNN` 并发布匹配的 Windows/Android 全量包与 UI bundle，实际成功情况以工作流与 Release 为准。网页仍为离线预览，DKDS Core PR #18 及实机 4200A 均尚未验收。
- 未修改 DKDS。
## 2026-11-10 / DKDS Core Preview 宿主真实 Routine/Page 层级（PR #18 开发分支）
- 在现有 `feat/dkts-core-host-boot` 分支中进一步开发 DKTS 自有 native plugin（不触碰 DKDS）：新增 Routine 实体、页面归属、从历史 schema-1 项目的无 Routine 快照自动迁移，支持添加 Routine、在当前 Routine 添加 Page、跨 Routine 跳转。新增输出/耐久/保持/PUND/ARB 等离线类型列表，但尚未实现这些测试的仪器执行。
- 导航在真正 DKDS Core 的 UnitTemplates 面板中实现，不采用 iframe 或重新复制旧卡片 UI。原始科学 PlotView、Data Center、Prime 等 DKDS Core 组件仍由宿主维护。
- 扩展 Core mock integration 验证新建 Routine 与子 Page 映射。CI 结果以后续 GitHub Actions 为准。只有 Core Preview 分支代码已变更；不能说主线 APK/EXE 已迁移。

## 2026-11-10 / 原生 Core Spec 实体与 Page 关联（开发分支）
- 在 PR #18 内增加真正的 `specs` 项目对象、`associateSpecId` 关联、老 schema-1 快照缺省值迁移及 Spec ID/名称校验，不只是占位复选框。
- 采用 DKDS 原生 UnitTemplates 面板/选择器展现独立 Spec 列表、新建及取消 Page 关联动作。扩展实际 mock Core 宿主测试，网页与原生业务对象结构保持可逐步映射。仍不具备真实 4200A 测量或最终用户机器的 UI 验证。

## 2026-11-10 / 真实 DKDS Core Electron 启动错误及修复
- 在 [Windows/Android 真实 Core 预览 CI #42800809168](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42800809168) 中，Windows Electron 实际启动未通过，错误为 `UNIT_TEMPLATE_UNKNOWN_VARIANT: panel:standard`。此前仅用简化 mock 测试，未校验 DKDS SDK 组件变体。
- 查阅上游只读 DKDS SHA `20f05685` 的 `sdk/unit-template-catalog.json`，确认 Panel 合法变体为 plain、headed、portable、control-card、plot-card、accepted-portable；Workspace 的 standard 是合法变体，必须区分。现将新建的 Project Explorer、Routine、Spec 三个 Panel 改为 `headed`，保留 Workspace `standard`。
- 将 SDK 变体约束加入 DKTS 自有 Core mock 测试，后续若回归 panel:standard 则直接失败。Android 预览和其他真实启动后续继续验证；不提前宣称修复完成。

## 2026-11-10 / 第二次真实 Electron 启动约束：布局几何值
- [Core 实际构建 #42801280014](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42801280014) Windows 启动仍失败，错误：`UNIT_LAYOUT_GEOMETRY_VALUE_FORBIDDEN: identity.geometry:grid-template-columns:repeat(auto-fit,minmax(120px,1fr))`。
- 查证固定 SHA DKDS 的 `sdk/unit-template-geometry-values.json`，该表达式不是 SDK 注册允许的几何值。删除 DKTS 插件中 5 处未注册的手写布局几何，改为 DKDS 官方 `form-grid-2`、`form-grid-4`、`row-wrap` 响应式布局 Unit，采用宿主维护的移动端断点与尺寸规范。新增 Mock 校验禁止原生插件返回 `geometry` 手写值。仅修改 DKTS 分支，没有改 DKDS。

## 2026-11-10 / Output Sweep 复用原生 X/P 扫描工作台
- 原生 DKDS Core `output` 测试类型虽然已注册，但其参数区错误被分流至“仅离线草稿”，没有呈现 Xsweep/Psweep 编辑器。已将 Output Sweep 与 I–V / Transfer 一同使用 DKDS Unit 原生扫描编辑器。
- Core mock 回归增加新建 Output Page、分配 SMU、核查 Xsweep Panel 的检查。仅离线参数规划，不允许 4200A 真实执行。进一步真机验证仍必要。

## 2026-11-10 / Windows Core 实际截图发现中性空主界面，默认 SUPER 启动修复
- 检查成功构建 #42801595891 的真实 1200×760 Electron 截图，画面显示“尚未指定 / 当前主界面不可用”，尽管 4200A 插件状态为 active、SUPER identity 正确。早期 smoke 只检查加载状态和非空截图，没有检查当前真实 Activity，因此通过得过早。
- 根因：固定 SHA 的 DKDS `package-runtime.js` 通过 manifest `workspace.defaultSuper===true` 决定启动关键插件，而 DKTS 原生插件未声明该字段。即使派生文件里注入 fallback SUPER ID，插件可被延期加载，宿主启动选择时仍可能显示中性页面。故只在 **DKTS 自己的原生插件 manifest** 及内嵌 manifest 中设置 `workspace.defaultSuper:true`，保证首次启动进入关键加载序列。未修改 DKDS。
- 加强真 Electron smoke：必须确认 `activeActivity==='dkts-keithley-4200'`，而且中性主界面不可见，否则不再把构建判为成功。下一轮完整 Windows/Android 预览结果以 CI 为准。

## 2026-11-10 / 实机截图复核：FS-Pro 树与图布局改善
- 修复默认 SUPER 后的 [真实 Windows Core 截图](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42804640677) 显示 4200A 工作区确实可进入，但 Project Explorer 和新建操作仍是横向拉伸的大块按钮，不符合用户明确要求的 FS-Pro 层级。
- 仅在 DKTS 原生插件中把 primary 内容改用 DKDS Core SDK 的 `sidebar-main-compact` 栅格，在左侧放 `stack-compact` 工程树，右侧放继承 DKDS PlotView 的 Data/Graph 内容。不增加手写 CSS 或重复框架。新增 Mock 布局断言并继续以真实 Electron 截图验证，不能预先宣称达到像素级一致。

## 2026-11-10 / FS-Pro 原生 Page 编辑器业务数据与旧项目兼容
- 根据用户 R-20261110-006，将 Page 基础信息（名称、备注）、Target（通道与测量量）、Page Var（名称/数值/单位）加入 DKTS 唯一项目模型；历史已保存的 Project 自动增加安全默认值，不修改原始快照。
- 提供经过统一 validate 的 `editPage/editTarget/addVariable/editVariable/removeVariable` API，并增加不可变操作/非法输入/数据迁移回归测试。所有内容仅作为离线测试规划，不发送任何 KXCI 指令。
- 原生编辑器后续使用 DKDS Core Unit 层调用这些 API，在主工作区展示 Page 分区与字段，不再将重要参数默认隐藏为 PRIME 标签。无 DKDS 修改。

## 2026-11-10 / Core UI 主界面内嵌 FS-Pro 编辑器
- R-20261110-006：将当前在 PRIME 中默认隐藏的参数编辑器移到 DKDS Core 主工作区，使用正式 `sidebar-main-compact`、`responsive-two-column`、`form-grid-4` 实现项目导航 / 参数编辑 / 科学 Data/Graph；端口选择主屏可见，保留可停靠的 Port PRIME，不复制网页独立运行壳，绝不修改 DKDS。
- 新增 mock 断言 primary 双列与 Terminal 面板可见。该提交不代表 FS-Pro 全部标签或视觉验收完成，后续以 Electron 实际截图/Android 编译与 Android 真机为准。

## 2026-11-10 / FS-Pro 七项 Edit Page 迁移至原生 DKDS Unit
- 在 Primary 主屏通过 DKDS Unit Tabs 展示 Info / Sweep / Target / Strategy / Limits / Page Var / Associate Spec 7 项；Page 名称备注、Target、变量和 Spec 与工程持久化数据模型相连。参数默认直接展开，不再默认锁定或隐藏在 PRIME。
- Xsweep 在 SMU 尚未分配时仍允许离线编辑规划（真实硬件输出保持禁用）；独立 Terminal Settings 只显示已分配端口。复用 DKDS Field、Panel、Tabs、Scientific Plot，不建立 iframe/独立 WebUI 壳。
- 本变更仅修改 DKTS Core Preview 分支；CI 和真实截图是验收依据，不能视为已经达到 FS-Pro 1:1 像素对应，更未验证硬件。

### 测试约束调整
- 七标签迁移后的 Terminal Settings 使用一块紧凑 DKDS Panel 管理所有已分配端口，故原 mock 断言单端口独立 Panel（D · SMU1）失效。已将断言调整为真实设计意图；不是隐藏真实错误。仍以后续实机 UI 启动 smoke 为准。

## 2026-11-10 / Core Project Explorer 视觉层级与组件纠正
- 旧原生项目导航用多层 headed Panel + 独立按钮，截图中出现重复 Routine 标题、拉伸按钮及无意义空边距。替换为 DKDS 原生 List Unit 的 Research Project → Routine → Page、Spec 导航；主操作区域采用 Row-Wrap Unit，当前 Page 的删除动作用统一工具行承载。
- 仍使用 DKDS Core 的 Theme/Action/List/PlotView 基础，不创建独立网页或手写样式。模拟测试增加原生 list mock 并保留项目选择、关闭和所有权校验。仅修改 DKTS。

## 2026-11-10 / DKDS PlotView 真实截图标题栏顺序修正
- 在 Windows 真截图 `08c0a294` 中发现“Data / Graph”标题栏显示在空白曲线区域下方，原因是 DKTS 插件把 Core Header 挂到 Panel.element（body 之后），与 Panel.body 内的 PlotHost 形成错误 DOM 顺序。
- 改为在 Panel.body 内先建立 DKDS Core Plot Header，再放入 PlotHost，仍通过 DKDS `units.plotView.adopt` 共享标题栏/导出/移动功能；此修改只发生在 DKTS 原生插件，不修改 DKDS。需后续真 Electron 截图确认。

## 2026-11-10 / 原生视觉回归闸门：FS-Pro 七标签 + 窄屏截图
- 原先 Electron smoke 只判断 SUPER 与截图非空，可能让只有项目树和空图的粗糙屏幕错误通过。现增加 `hasNativePageTabs`、`hasTerminalEditor` 真实 DOM 断言，七标签与 Terminal 主屏不在则不能标记成功。
- 增加 Windows Electron 实际 UI 的 744×600 窄屏捕获 `core-host-narrow.png` 并加入 CI Artifacts，与 1200px 桌面截图并列评审。该截图仅模拟响应式桌面窗口，**不是 Android 实机界面验收**。
- 所有新测试和布局代码仍只在 DKTS 分支；上游 DKDS 坚持只读固定 SHA。

## 2026-11-10 / 与网页版尺寸比例一致的原生编辑区
- 真 Electron 1200px 截图显示编辑区和空数据图被平均分配，前者过窄导致 Xsweep 的起止步长/量程控件频繁折行。改用 DKDS 官方 Layout Unit `responsive-two-column` 和 DKDS 固定 SDK 已注册的 `minmax(0,1.25fr) minmax(320px,.75fr)` 比例，并增加 680px 下自动单列布局。
- 对扫描段使用 Core `form-grid-4` 的注册响应式几何覆盖：620px 以内优先四列，520px 内自动两列。这些值均在固定上游 `sdk/unit-template-geometry-values.json` 允许列表内，仍由 DKDS Core Layout 统一执行。新 mock 校验只容许这几项已注册值，禁止任意手写 CSS/几何。

## 2026-11-10 / Project Navigator 标签文本回归
- 检查实际 Electron 截图发现 DKDS List Unit 的 `meta` 在当前窄项目树样式中紧贴名称（`Routine 1Routine`、`I–V SweepDC`），视觉混乱。移除该处重复类型文字，保留 Routine / Page 的区分符号和层级顺序，依然使用 Core List Unit，而不是自制 CSS。

## 2026-11-10 / 原生 Terminal 档位栏桌面四列验收
- 真实 Electron 图中 Terminal 4 个端口 D/G/S/B 仍错误显示为两行，过度消耗垂直空间。将主工作区 Terminal DKDS 原生 `form-grid-4` 设置为 SDK 官方已注册 620px 以下四列、520px 以下两列 responsiveGeometry，使常见 1200px Windows 宽编辑器显示四端口同一行，狭窄编辑器才换行。
- 补充真实 Electron screenshot smoke `terminalGridColumns` 检查：桌面主屏达不到四列，CI 不应再报告成功；同时在 DKTS mock 中明确校验所用 SDK 已注册几何值。未修改 DKDS。

## 2026-11-10 / Electron 几何检查不应误拒绝已加载 UI
- 四端口单行的新增真实 Electron CI #42813318990 失败，`terminalGridColumns:1` 仅为基于 `getComputedStyle().gridTemplateColumns` 的字符串 split，插件容器嵌套 / UI 初始化可能不返回真实可视列数。7 个标签、Terminal、Core/SUPER 已经加载，该单一统计不能证明 UI 失败。
- 改为记录四个原生 Select 在 Electron 真实窗口的 `getBoundingClientRect()` 位置、所处分组行数/列数、布局 CSS 等，以真实截图进一步确认；保留真正功能性门槛，不再依赖脆弱字符串拆分作为阻止 EXE 构建的条件。该变更仅在 DKTS 自有 smoke 脚本与日志，DKDS 只读。

## 2026-11-11 / Core Host 原生 Device 归属与发布标识（PR #18）
- 按最高优先级 DKTS-only 迁移路线继续，仅改 DKTS `feat/dkts-core-host-boot`，不修改 DKDS。对应主线已记录的 R-20261111-001 与 R-20261110-001。
- 原生模型在原有 schema:1 下可无损迁移旧项目：`devices` / `activeDeviceId`、Routine.deviceId、Spec.deviceId，Page 通过 Routine 归属 Device；校验跨 Device Spec 关联失败，而非错误静默链接。
- 原生 DKDS Unit Project Explorer 添加真实 Device 选择和新增按钮，Routine/Spec 列表按当前 Device 过滤，Core 主界面不再把 Device/MOSFET 当作虚假固定层级。未改变端口安全、测量输出权限或 raw 数据来源。
- 增加模型状态与历史快照迁移、跨设备 Spec 隔离、原生 UI mock、真实 Electron smoke 的 Device 控件检查。测试与 Windows/Android Core Preview 工件以 CI 真实结果为准。
- 发行主版本仍为 **V0.3.13**。Core PR Preview 的独立 CI 构建序号显式标记为 `PR#`，避免与主线稳定版的 `aNNN` 混淆；只有合并后主线发布工作流才递增 `aNNN` 并生成同 V/a 的完整包。本 PR 尚不作为稳定 DKTS 安装包发布。


## 2026-11-11 / DKDS Core Android 预览补充 API 36 实际启动闸门
- 仅在 DKTS 的 `feat/dkts-core-host-boot` 修改 CI，不修改 DKDS。之前 Android Core 预览工作流只编译 ARM64 debug APK、检查包名和插件目录，不能证明 WebView/React Native 宿主能成功启动。
- 增加同一 debug APK 的 arm64-v8a + x86_64 ABI 构建，Android 16/API36 x86_64 模拟器执行 APK 安装、按 Manifest launchable-activity 启动、应用进程存活、截图非空和崩溃日志检查，并保留真实截图与日志为独立 Actions artifact。
- 模拟器检查不等于用户 OPPO ARM64 平板实机验证，也不代表有 4200A 输出控制、原始数据采集或完整 UI 手势验收。若 CI 失败必须记录具体步骤并修复，不能凭 APK 编译成功宣称 Android 完成。
- V0.3.13 不变；PR 构建号独立于 main 的 aNNN，合并到 main 并通过发布闸门后才由主线自动分配新 a 编号。

## 2026-11-11 / PR 与 main 兼容检查：修复旧原生插件断言
- PR 与 `cbc15ed` 主线同步后，main 的 `DKTS Core-native DKDS Plugin` CI 运行，发现单元测试仍以旧源码变量 `t/controls` 检测 Terminal 固定偏置条件，实际 Core 版本自此前改为 `term/grid`；这是静态断言版本漂移，不是重新引入重复 X/P 参数。
- 将正则断言对齐当前真实实现 `if(term.role==='CONDITION')numericField(grid,term.logical,'bias',...)`，仍要求仅 Condition 端口显示 Fixed Bias，Xsweep/Psweep 均由扫描段单一数据模型负责。其余安全验证不修改。
- 运行结果需以后续相同 SHA 的完整 CI 为准；如有其他失败继续定位，不能将全部工作流声明通过。

## 2026-11-11 / PR 外部插件安全扫描文本误报修复
- 与 main 同步后的原生插件 CI `#80` 在更正端口断言后继续失败。原因是静态黑名单 `/\\biframe\\b/` 把源码注释中的字面单词当成实际 iframe 代码；源文件没有创建 iframe，也没有调用私有 transport/fetch。
- 仅改写注释，使静态禁止 iframe/私有联网的断言保持原强度。未新增 iframe、未绕过原生 API 约束，也不改变测量安全策略。接下来的 CI 仍需独立判定。

## 2026-11-11 / 真实 Electron 截图审查：删除重复设备提示与双重高亮
- 下载并人工检查 Actions Core Preview PR58 工件中的 1200×760 与 744×600 真 Electron 截图及 report.json。证实启动 DKTS 真 DKDS Host、设备选择、七项 Page tab、Terminal 四列都存在，且状态栏/主题/数据中心/通信存活。截图仍显导航挤压、设备标题重复、Routine 与 Page 双选中等视觉问题；因此不能把“截图非空”当作 FS-Pro UI 1:1 完成。
- 在 DKTS 原生插件中只移除 Project Header 对已显示在 Device selector 中的设备名重复提示，并将 Routine 作为不高亮的祖先节点，仅 Page 选中显示焦点。保留所有 DKDS Unit API，不增加自制 CSS、点击阴影或独立网页壳。
- Core mock 补充重复元信息/双重选中回归断言；变化须以后续真 Windows/Android 截图再次核对。DKDS 上游未修改。

## 2026-11-11 / Android 16 启动脚本 POSIX Shell 兼容修复
- PR58 Android Core Preview 在双 ABI 编译及 API36 模拟器启动后失败，GitHub Actions 日志明确报 `/usr/bin/sh: set: Illegal option -o pipefail`。该 emulator-runner 的 `script` 默认用 `/bin/sh` 而不是 Bash，故尚未安装 APK，不能把失败误认为应用崩溃。
- 将该脚本的 `set -euo pipefail` 改成 POSIX 兼容的 `set -eu`，保留后续 APK 安装、Manifest Activity 启动、进程、截图和崩溃检查。其他安全逻辑、仪器输出和 DKDS 均未修改。

## 2026-11-11 / Android Core 预览脱离 Metro 的离线打包修正
- 审核 GitHub Actions 的 PR53 真实 APK `app-debug.apk`（约 55 MB）。APK 含 `assets/dkds/index.html` 与 Android ARM64 native libraries，但 **没有 `assets/index.android.bundle`**。故 Debug APK 虽可安装，其 React Native 宿主在无 Metro 环境下不能被认定为独立可用；仅用应用进程存活或非空截图可能产生误报。
- Core Android 预览切换为 `assembleRelease`，仍使用自动生成的 **Android Debug 测试签名**及隔离包名 `studio.dk.test.corepreview`，不使用正式 DKTS 稳定签名，也不上传到正式 Release。
- CI 强制验证 Android arm64/x86_64 native libraries、`assets/index.android.bundle`、debug signer、API36 模拟器实际安装启动、React Native 明确的离线加载/崩溃错误与截图文件。编译、签名和安装是否成功以下次 CI 为准，绝不把此预览称为正式版。
- 原始 DKDS 仓库仍只读；没有向实机 Keithley 4200A 输出电压，没有采集仪器 raw 数据。正式版版本仍 V0.3.13 a135，Core PR 只记录自己的 CI 序号。

## 2026-11-11 / 离线 Android 工作流 YAML 修复（未到编译阶段）
- `4551786` 的 Core Android 工作流 #66 未创建任何 job，GitHub 判定 YAML 无效。核查发现程序化文本替换把正则表达式中的 `$'` 误解析为 JavaScript replacement suffix，引入重复工作流尾段和不闭合的 grep 字符串。
- 不从受损文件继续补丁，而是从此前正常解析的 `5db82b` 工作流重建，使用 callback replacement 避免 `$'` 特殊展开；改用无需行尾 `$` 的 `grep -Fxq` 精确检查 `assets/index.android.bundle`。增加关键工作流步骤的数量检查，确保无重复 Android Job 和 heredoc。
- 重新提交后的 CI 必须正常解析、执行 Release JS Bundle 检查和 Android 16 启动，不能把错误提交的构建视为完成。

## 2026-11-11 / Core CI 去重避免 Windows/Android 大包重复构建
- 原 Core framework workflow 同时监听 `push: feat/dkts-core-host-boot` 与 `pull_request: main`；同一 PR 提交导致重复执行相同的 Windows Portable 和 Android Core APK 编译，浪费 CI 资源并制造难以对应的构建报告。
- 改为 `push: main`、`pull_request: main` 和手动 dispatch。PR 分支通过 GitHub PR 的同一合并候选代码进行完整框架/Windows/Android 测试，主线合并后仍自动复验；同一个 PR 提交不再触发双份重型构建。Core Preview Contract 的轻量分支 push 测试不受影响。

## 2026-11-11 / Android Core Preview 实际安装闸门修复
- 复查同一 PR 代码的 Framework Contract #69（SHA `4ee6344`）。Windows Electron 真启动/截图/Portable job 成功，DKDS 只读合约成功，Android `assembleRelease` 与离线 JS Bundle/双 ABI/APK 签名检查成功，但 API36 模拟器脚本在安装前失败。
- 根因：`reactivecircus/android-emulator-runner@v2` 将 `script:` 多行每一行独立用 `/bin/sh -c` 启动，`apk=...` 和 `package=...` 变量在下一行丢失，随后 `test -s "$apk"` 失败。此前已消除 `pipefail` 非 POSIX 兼容问题，但没有解决逐行独立 Shell 的根因。
- 仅修改 DKTS：新增 `tools/run-core-android-smoke.sh`，让 CI 通过 **单条** `script: bash tools/run-core-android-smoke.sh` 执行，从 manifest 解析真实 Activity、校验包名、离线 APK 安装、启动、pidof、截图、React Native 错误与 crash log；新增 `tests/core-android-offline-smoke.test.cjs` 回归，检查单 Shell 调用、Release JS Bundle 与 Bash 语法。相应失败日志/截图按 CI artifact 保留。
- 仍不把模拟器启动视为用户 OPPO 真机验收或 Keithley 实际采集/安全控制。DKDS 仓库未写入。程序主版本 `V0.3.13` 不变，`aNNN` 只在主线 Release 流水线分配；本次属于 Core Host PR 预览构建，正式稳定版最新已验证为 `V0.3.13 a135`。
- 回归是否通过以本次新 SHA 的 CI 结果为准，未事先宣称成功。

## 2026-11-11 / DKDS SDK 兼容性工作流固定只读上游 SHA
- 在 `c159238` 的 `Validate DK Test Studio #518` 中，Node Ubuntu / Node Windows 与能力数据库检查均成功，但 `DKDS Plugin API 1.19 compatibility` 的 `Checkout DK Data Studio SDK` 连续三次执行 `git fetch ... +refs/heads/4200*:...` 失败，未进入 SDK 验证阶段；因此不能将整套 CI 宣称通过。
- Core framework 读取的 DKDS 上游已固定为 `20f056851a61d2144e9524c3ed568628d4b8557c` 并通过只读检查。将旧 `.github/workflows/ci.yml` 中浮动 `ref:'4200'` 改为该精确 SHA，同时设置 `persist-credentials:false`，避免 SDK 检出与真实 DKDS Core 宿主针对不同版本、避免残留跨库授权。
- 不修改 DKDS，保留外部插件验证闸门的完整步骤。新工作流结果仍需下次相同 SHA 的成功日志确认。

## 2026-11-11 / Android 16 独立 Core Host 实际启动成功与截图质量追踪
- Core Host Framework Contract #70（PR merge SHA `9e7de859`）**全部成功**：Windows Electron 原生 Core 真实启动、双尺寸截图、Portable 预览构建；DKDS 只读检查；Android arm64/x86_64 独立 Release APK（包含 `assets/index.android.bundle`）完成构建、签名校验，并在 API36 emulator 安装与冷启动成功。
- 下载并检查 #70 的 Android Emulator Artifact（`DKTS-Core-Android-Emulator-V0.3.13-PR70`）：`startup.txt` 显示 `Status: ok`, `LaunchState: COLD`, `MainActivity`，`pid.txt` 有进程号，`runtime-errors.txt` 与 `crash.log` 均为空。但 `screen.png` **被 Android 首次 immersive-fullscreen 系统提示“Viewing full screen / Got it”遮挡**，属于真实 UI 验收盲点，虽然背后 DKDS Core 4200A Page 已可见。
- DKTS-only 改进：在 Core Preview 启动前静默确认 Android 全屏引导；用 UI hierarchy 检测并在固定 320×640 的模拟器上有条件关闭提示，拒绝残留系统遮挡；分别截取真实 320×640 窄屏和 1024×768 平板横屏，校验 PNG 真实尺寸、进程存活并保留文件。增加静态回归测试。UI 是否符合 FS-Pro 层级/手势仍需核查新截图，不因这次修改预先声称完成。
- GitHub PR 保持 draft；仅 DKTS 仓库发生变更。稳定发行仍为 V0.3.13 a135，预览 Build 使用 V0.3.13 PR CI 运行号，更新与 Keithley 4200A 实机数据尚未验收。

## 2026-11-11 / Windows Core 真截图：去掉重复的 4200A Page Header
- 下载并直接检查 Windows Core Preview #70 的 `core-host.png`（1200×760）。窗口上方 DKDS Host 原生 Activity Bar 已有 `4200A`；下方 42px 高的 `analysis-page-header` 再次显示 `4200A`，占据宝贵工作区高度。该 Header 是 DKTS 插件手动 `units.pageHeader.create(...title:'4200A')` 构建，并不是框架强制插入。
- 对照固定只读 DKDS Core 的 `src/core/ui/modules/composition/unit-template-foundation.js` 和 `src/styles/structure/plugin-workspace.css`：SUPER 根页面的 import 操作本就隐藏，Page Header 与 Host 的 Activity Bar 重复。因此在 DKTS 原生插件移除这一无用 Header/空动作槽，**仍使用 DKDS 的 page.create/body、Workspace Unit、Tab、PlotView、Theme 等原生服务**，不改 DKDS 样式或宿主。
- Core mock 新增禁用冗余 Page Header 的检查；真 Electron smoke 检测可见的同名 `analysis-page-header` 并拒绝回归。具体尺寸效果以后续截图为准，不把代码检查当作视觉验收。
- V0.3.13 程序版本保持不变，Core PR 仍为预览，不改变当前正式版 a135。

## 2026-11-11 / Android Core 窄屏布局修正，保持 DKDS Unit 规范
- Core Host Framework Contract #72 **全通过**（https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42967419152），下载 Android 模拟器实际 `phone.png`（320×640）与 `tablet-landscape.png`（1024×768）人工复核。系统全屏弹窗已经消失，安装、Activity/进程、错误日志正常。但 320px 手机上 Project Explorer 和参数编辑器仍被固定 150px/150px 双列割裂，严重影响可用性；1024px 横屏基本正常。
- 查固定只读 DKDS Core `src/core/ui/modules/composition/unit-template-layout-spec.js`：`sidebar-main-compact` 的原始 recipe 在宽度 <=760 时强制 `150px minmax(0,1fr)`，并不会进一步自动切为单列。继续使用相同宿主 `sidebar-main-compact` Layout Unit，只按 SDK 允许的 `responsiveGeometry: [{maxWidth:620,geometry:{gridTemplateColumns:'minmax(0,1fr)'}}]` 显式覆盖。DKDS Runtime 的 `LayoutUnitRuntime.bindLayout` 在 recipe 后应用该合法 Geometry，故 <=620px Project Explorer 与参数编辑器纵向排列；宽屏仍继承 235px 紧凑侧栏，未引入插件 CSS/iframe。
- 在 Core native mock 中精确检查此 override，不放松其它几何白名单；Android 模拟器增加窄屏顶端、窄屏实际手势滑动后、1024×768 平板三张截图。后续 CI 和真实图必须验证 320px 不再左右分栏且参数可触达。此计划仅改善 DKTS Core 预览，不修改 DKDS 上游。

## 2026-11-11 / Android 16 双尺寸实际截图复核及平板冷启动
- Core Framework Contract #73（https://github.com/davidkane0526/DK-Test-Studio/actions/runs/42969177415）**全部通过**：Windows Electron 真启动/预览 EXE、Android 双 ABI 离线 APK/模拟器、DKDS 只读框架。下载并人工检查 320×640 `phone.png`、`phone-scrolled.png`、1024×768 `tablet-landscape.png`，新手机布局确认纵向：Project Explorer 占整行，下面是 Edit Page/Terminal，滑动后扫描段参数确实可见；没有全屏 onboarding 遮挡，进程有效，runtime-errors/crash 为空。
- 发现 1024×768 平板截图仍处于之前手机上滑后的页面滚动位置，导致顶端 Project/Device/Terminal 上半区被截断。这是测试脚本的跨视口滚动状态污染，不能作为平板完整界面证据，也不等于应用自身闪退或丢失数据。
- 修改 DKTS-only `run-core-android-smoke.sh`：手机原始与滑动后的截图结束后设置 tablet 1024×768，`am force-stop` 再按 Manifest Activity 冷启动并单独记录 tablet-startup.txt、PID、截图、错误检查，确保平板首屏视觉对照有可重复的起始滚动位置。增加静态 regression。DKDS 不作任何变更。
- 主版本继续 V0.3.13，稳定 Release 仍 a135；PR Preview CI 编号与正式 a 编号分离。安卓实体平板和仪器真实输出仍未验收。

## 2026-11-11 / FS-Pro UI 结构及旧 DKDS 分支只读审计（R-20261111-002）
- 逐字需求已记录于本分支 `docs/USER_REQUIREMENTS.md`，跟踪 [Issue #20](https://github.com/davidkane0526/DK-Test-Studio/issues/20)；继续遵守仅开发 DKTS、DKDS 不作任何变动。
- 当前主线 `V0.3.13 a135`，`main` SHA `cbc15ed`；DKDS Core 宿主 PR #18 未合并，尚不能声称三端共用同一实装 UI。CI 绿色和网页演示不等于视觉验收或真机测量验收。
- 已核对当前 Web 演示 `web/fspro-workbench/index.html`：Data/Graph 仍与 Edit Page 参数区域并列；Limits/Page Var/Associate Spec 被放到一级标签；存在大量英文界面字段。依据用户 106 页 LabExpress 手册及 V6 规范，以上均需结构级修正。
- 旧 DKDS 分支 `feat/4200a-fspro-rebuild` 固定源 SHA `5424cdb`；对 DKDS main 有 1,218 个 ahead commits，含无关历史修改，**不能直接合并**。
- 在 DKTS 开发分支 `feat/dkts-core-host-boot` 的 `docs/reference/legacy-fspro-20261109/` 归档原分支 `src/4200a-fspro/` 整个子树、两份 docs/4200A 设计文档和一份 UI 视觉测试，共 22 个原始文件，并创建 `ARCHIVE_README.md`。此举只影响 DKTS 开发分支，未修改 DKDS 主分支/旧分支，也未删除任何分支；原始代码保留作对照，不自动参与构建。
- 原厂 `LabExpress User Manual(SC).pdf`（106 页）与 V6 UI PDF 规范可以在项目资料中读取；完整 V6 ZIP 当前未定位，不能谎称已找到。
- **实际状态**：本轮完成只读核查、项目需求/日志存档、旧文件归档。并未实现新 UI、未发布新版本、未执行 FS-Pro 35 条视觉验收、未进行真实仪器测量。下一步须以 106 页原厂手册为主，将图表从 Edit Page 中解耦，并将同一实现接入三端 Core Host。

## 2026-11-11 / R-20261111-003 图表层级、Core 与分支清理
- 用户接受网页截图的绝大部分样式，只纠正图表父层与 Page 参数切换。原话见 USER_REQUIREMENTS.md；不能再回退为卡片版或重做已经认可的样式。
- Web：web/fspro-workbench/index.html 将 data-pane 从 work-split 提升为 main-pane 同级子区域；app.js 的 editorOpen 默认 false，Page 点击显示参数，工程根/Routine/Device 可返回图表；styles.css 保留原样式，增加屏幕适配。
- 新增独立 PR Chromium 实际截图与互动验证，检查 desktop/tablet 的初始图表、Page 编辑、工程返回及不请求仪器 API；Actions #42974232833 success。
- 真正的 DKDS Core 派生宿主仍在 PR #18。integrations/dkds-native/plugin.js 让真实 ScientificPlot/Data Center 的图表在原生 Core Unit 工作区与参数编辑成为独立同级；只有选中测试时显示编辑，并整理 Routine/Page 行和主图尺寸。原生插件测试成功，Electron 宿主启动截图成功，但视觉尚不如用户认可的 Web，不能声称三端完成。
- GitHub Actions #42975051700 将三条无活跃 PR 的旧分支各自建立 archive/dkts-20261111-* tag 后安全删除，保留 unique commits。现仅 main、feat/dkts-core-host-boot（PR #18）、fix/native-update-cache-integrity（PR #8）三条分支。
- 未动 DK-Data-Studio；没有稳定包新 Release，没有 OPPO 真机 UI 验收，没有真实 KXCI 仪器输出核验。

## 2026-11-11 [R-20261111-005] Core 数据图/原始数据/更新器审计
- 查实正式 GitHub Pages `web/fspro-workbench` 是静态演示，四宫格 1 是自绘扫描规划 SVG、2~4 是空图框，不属于 DKDS Core 全功能绘图；**正式 Web 不等于 Core 结果**，暂不重新绘制此前用户认可的参数 UI。
- 在 `integrations/dkds-native/plugin.js` 上采用四个 Core PlotView/ScientificPlot，增加各图窗独立 `ctx.data.sources.list()` 已分配源选择与 Artifact revision 缓存，使用 `ctx.data.artifacts.columnMetadata/readColumnRange` 有界显示，不抽样保存为原始数据。数据变化事件刷新图窗。
- 在 Core Unit 中加入逐图窗“导出原始 CSV”操作：通过 `ctx.data.artifacts.get()` 取得 canonical 全量 DataTable、`ctx.data.model.rows()` 不抽稀并通过 `ctx.io.saveCsv()` 交给 DKDS 通用 IO。大于 250000 行时拒绝在此控件分配全部行并明确引导 Data Center 自有完整导出，绝不静默截断；PlotView image export 仍由 DKDS 拥有。
- 新增 `integrations/dkds-native/measurement-data.js`：只接受完成/停止/失败的真实 `4200A-KXCI-TI` 行，验证 runId、仪器 serial、顺序及真实响应，保留原始响应/多端口电流/状态，创建规范 DataTable 并 `ctx.data.artifacts.publish()`；新增测试 `tests/dkts-kxci-data-center.test.cjs`。**目前没有将此数据发布函数与真实 4200A controller 完成闭环连接**，不应声称已经实测入库。
- Core 打包程序同步加入 `measurement-data.js`，其 manifest 和 VM mock 注册代码一并更新。更新器安全审计工具 `tools/verify-dkds-updater-parity.cjs` 在 `tools/stage-dkds-host.cjs` 中校验真实只读上游：Windows/Android 完整包校验和缓存重复校验、APK signer、UI 备份恢复；测试专用人工 fixture 明确依赖注入以保留生产 fail-closed。此检查不代表 DKTS 特定正式发布资产/安装器已验收。
- [PR #8](https://github.com/davidkane0526/DK-Test-Studio/pull/8) 已在原 PR 留下保留与取舍审计，**关闭但未合并，原分支仍存在，供用户删除**；其自动 stamp 违反 V+a 规则，旧 minShell 不适配新宿主。PR #18 仍是 draft、不作为正式稳定安装包。
- 验收区分：Core 模拟 API 测试不代表真实 Electron/Android/4200A 端到端；正式 GitHub Pages 仍不具备 Core Data Center 数据导出。不能将当前 PR 的 aNNN CI 编号称作正式新架构版本。

## 2026-11-11 [R-20261111-006] UI 难点修复与实际验收记录
- 以 PR #18 真实 head 与 GitHub CI 为单一事实来源恢复先前超时工作。成功构建 `dd909979` 的 Windows DKDS Core / Android Core 两端预览，真实 Electron 截图 `core-host.png`、`core-host-page.png`、窄屏图和 Android API 36 手机/平板截图均已检查；Windows 和 Android 模拟器启动检查通过。稳定版并未升级，预览包不替代正式版。
- 原始图窗用真正 SDK `units.plotGroup.create` + 四个 `adoptPlot`、`units.scientificPlot.create`、`units.table.mount`，离线不伪造测量曲线；图窗类型/分配数据源与 1/2/4 布局保存到 DKDS project slice；独立图窗源读取严格按 KXCI 原始列类型匹配，原始 CSV 从 Data Center 全量 DataTable 走 DKDS IO，曲线预览可抽稀但原始数据不可抽稀。
- `c43408d7` / `452220eb`：修复 Android 320px 窄屏 PlotView 标题栏拥挤；把“数据源选择+导出完整原始 CSV”合并到真正 DKDS Action menu，只保留简短图形类型选择。用真实 Android 截图确认先前版本拥挤情况，新的渲染版本仍需视觉复测。
- `cbebfc74`：新增页面与器件/流程名称中文化，不强制重命名既有项目快照。
- `96e8e8a6` / `701880ab`：修复此前错误的“Page 编辑与 PlotGroup 同层左右并排”，改为 Project 顶层 PlotGroup 与独立 Page 参数编辑**相互替代**，移除额外响应式双列，同时添加架构回归测试，不再用 CSS 修补双列。
- `c0b7f856`：Page 顶栏增加“← 绘图区”明确返回 Project 图表工作区。图窗继续使用 DKDS 标准标题栏、悬浮/停靠和 Unit Action，不更改上游 DKDS。
- 已验证历史 `dd909979` 的所有 CI（含 Android 模拟器和真实 Electron）success；最新 UI 修改需要以最终对应 SHA 的完整 Core CI 和新截图为准。明确区分 CI、Electron/模拟器验收与 OPPO 真机/真实 4200A 调试。PR #18 仍是 draft，正式 stable 未被覆盖。用户之前认可的网页版参数 UI 本轮未重绘。

## 2026-11-11 / [R-20261111-007] PR #18 主线合并与发布治理（本轮记录）
- 用户原话：`继续，不过你可以直接合并 PR #18到main。现在的main没有意义，也不是我想要的`。用户明确授权后，将 DKTS PR [#18](https://github.com/davidkane0526/DK-Test-Studio/pull/18) 从 Draft 转为 Ready 并使用 merge commit 合并入 `main`，合并 SHA [cdc159dd](https://github.com/davidkane0526/DK-Test-Studio/commit/cdc159ddba33a4c96ad25478956f400720101fc3)。
- 新主线目标：DKDS Core 原生宿主，保留所有非分析插件、数据中心、DKDS PlotGroup/ScientificPlot、主题与通信；不修改 DKDS 上游。旧 root Electron/WebView 壳不得再冒充新主线发布。
- 图形/UI 原生烟雾测试修正 [480901264](https://github.com/davidkane0526/DK-Test-Studio/commit/480901264d39a77dcc985826668b7f031cd84376)、[8533798df](https://github.com/davidkane0526/DK-Test-Studio/commit/8533798dfee8ea9dded3ecf066b16b95c7d9e843)：为真实四个图窗加入可测试标记；修正“← 绘图区”错误匹配为图窗标题。Core Windows Electron 启动和截图通过；[CI #152](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43053026582) 实际生成 Windows Core Portable EXE、独立 Android Core 测试 APK 和模拟器截图。真实 OPPO Android 与 4200A 仪器输出未经验收。
- 移除失效的 DKDS 临时 FS-Pro 分支定时签名工作流 [4a7a3c049](https://github.com/davidkane0526/DK-Test-Studio/commit/4a7a3c04933c8ccfaf714b7c7d4fdd06565ddef6)；改造旧 Full Package 发布流水线为仅接收完整 Core CI 成功的独立预览版。由于 `workflow_run` 发布时 GitHub 返回 HTTP 403（[发布流程 #160](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43054712969)），已增加在 Release 调用前保存 EXE、APK、SHA256 和 provenance 的 Actions 构建工件兜底 [1730a593](https://github.com/davidkane0526/DK-Test-Studio/commit/1730a5938dc147a1bf667170395ba38ecb1284f1)。**403 尚未修复，不得声称 Release 已成功**。
- UI 修订 workflow 保留 `V0.3.13 aNNN` 身份，但旧独立壳 UI bundle 与新 DKDS Core 热更格式不兼容，暂停旧 bundle 自动投放，禁止不兼容更新；仍需实现原生热更/校验/回退及正式签名更新。
- 新默认源代码启动入口 [877c0b5e](https://github.com/davidkane0526/DK-Test-Studio/commit/877c0b5e72d00aeda90ad23287b938f31504d628) 及 [147434fa](https://github.com/davidkane0526/DK-Test-Studio/commit/147434fa7d0f2e8e20dbb6f68099390d3f0a436f)：`npm start` 从固定 SHA 的只读 DKDS 派生真正 Core；旧入口显式移为 `start:legacy`，旧 Windows 构建命令显式 `dist:win:legacy`。自动缓存源码保存在 DKTS `.dkts-cache`，不向 DKDS 原仓库写入。此新启动脚本已做静态契约测试，**尚未在用户 Windows 实机直接执行验收**。
- 迁移发布自动化后，8 条旧回归测试继续假定历史 standalone 工作流仍是新主线，产生失败。已将这些测试转为明确区分 legacy 与真实 Core 并加入防误发/独立包名/Android 模拟器/四图窗契约；[主项目 CI #619](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43055088988) 的 Windows、Linux、插件兼容及能力数据库全部成功，[Core Revision a157](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43055089021) 成功。以上成功仅对应 SHA `c375e204`，后续文档/工作流提交仍须各自检查，不将之前失败隐去。
- 未完成：Android OPPO 平板真实 UI 与更新、真实 Keithley KXCI 输出/失联安全停止、来源规范一致的 Data Center 数据全生命周期、正式 Android 签名及兼容 UI 热更/回退、GitHub Release 的 HTTP 403 权限阻塞。旧分支清理仍按用户要求谨慎进行，当前改动仅 DKTS 仓库。

## 2026-11-12 / Core 发布已成功、FS-Pro 页面修复与 Android 签名安全（进行中）
- 确认 [Core Preview a159 Release](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-core-preview-v0.3.13-a159) 实际存在 Windows Portable、Android TEST-SIGNED APK、`SHA256SUMS.txt`、`PROVENANCE.txt`，发布 [Action #43057145072](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43057145072) 成功；a158 也已发布。前一日志中记录的 403 属于当时失败事件，不能继续把 Release 表述为未发布。发布成功不等于真实 OPPO 平板与 4200A 现场验收。
- [f90883b16](https://github.com/davidkane0526/DK-Test-Studio/commit/f90883b16c9f6f4852f348fc92da274299a8cd95)：网页 CI 从有 DNS 故障的 Ubuntu apt 强依赖中恢复；[2fc5f6b87](https://github.com/davidkane0526/DK-Test-Studio/commit/2fc5f6b876cbbed2b5d1257feb1445c9d4625299)：工程级四图窗与 Page 全宽编辑互斥、增加返回绘图区按钮，只改路由/容器不重画参数；[d24280715](https://github.com/davidkane0526/DK-Test-Studio/commit/d242807151133db703d296d7ccfd26ef946d7352)：修复 Device 切换后自动测试误点击隐藏返回按钮。最终 [Web CI #43061154863](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43061154863) 的 Chromium 图窗、Page/Device/Spec 交互与 Pages 部署成功。
- [41671fe3f](https://github.com/davidkane0526/DK-Test-Studio/commit/41671fe3f7b4e834910611beb27139991f747986)：Core Preview 的 Android 版本码绑定工作流 run number，避免版本码一直为 1，增加输入保护与断言。[017926f2](https://github.com/davidkane0526/DK-Test-Studio/commit/017926f23732a586342ad8bebdb52e7b694fa9ba)：在真正 DKDS Core APK 构建任务之外设置独立的、可选的原 DKTS 固定密钥签名 job，使用可信已固定的签名指纹和包名/版本校验，秘密仅传给签名步骤。[0c9fe9ac](https://github.com/davidkane0526/DK-Test-Studio/commit/0c9fe9ac03047c907c7d36bbe761f178f5b6aee7)：Core Preview Release 在存在可信签名 Artifact 时优先固定签名，否则仍标记 TEST-SIGNED，不虚构签名成功。完整签名 CI 结果仍待验证。
- [b23ed534](https://github.com/davidkane0526/DK-Test-Studio/commit/b23ed534ba6d66c405b66c3219c8ff703b71569a)：网页截图 CI 为中文字体增加 Github Noto CJK 源下载校验，不将字体文件放入用户安装包，避免 apt DNS 故障导致 UI 检查失败。
- 本次仅修改 DKTS 仓库；没有提交任何 DKDS 上游文件。剩余验收：签名步骤和最终固定签名 Release、Core 热更新与完整升级回退、Android OPPO 真机界面、4200A KXCI 输出安全与 Data Center 完整原始数据链路。

- 2026-11-12 Core 主线完整发行触发纠偏：取消只针对部分路径的 `push.paths` 过滤器，确保 DKTS `main` 每一次提交都会触发真正 DKDS Core 的 Windows/Android 构建；保留 UI 修订 `aNNN` 与 Core 发行相同 SHA 的校验。变更和回归断言只在 DKTS，DKDS 上游未动。此前未触发 Core 的旧提交不会被冒称已有对应完整包；新规则从此次提交起生效。

- 2026-11-12 自动发行授权策略：连续 Core 发布器工作流的源码构建/发布前置工件检查已通过，但 `workflow_run` 下用 `GITHUB_TOKEN` 执行 `gh release create` 再次遇到 HTTP 403（如 [#43064728361](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43064728361)）。新增可选的 `secrets.DKTS_RELEASE_TOKEN` 作为**仅发布步骤**使用的授权覆盖；未配置时仍用 GitHub 内置 token，失败不伪报成功，已验证的 EXE/APK/SHA256 仍保存于 Actions Artifacts。只有具备该仓库 Release 写权限的凭据才可能解决服务器侧拒绝；未实际配置/验收前不宣称 403 已解决。

- 2026-11-12 API36 Android 实际失败根因复核：下载并解包 [Core 模拟器异常工件 PR166](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43065040925)，`runtime-errors.txt` 与 `crash.log` 中仅出现 `FATAL EXCEPTION: UiAutomation`，栈为 `android.accessibilityservice.AccessibilityInteractionClient` 的 `Bad file descriptor`；`activity-state.txt` 显示 DKTS 包 `studio.dk.test.corepreview` 的 `MainActivity` 仍为 topResumed，模拟器截屏亦已采集。这是 Android `uiautomator dump` 辅助进程崩溃，并非 DKTS 原生主进程崩溃。修复：`runtime-errors.txt` 只对 React Native 离线 Bundle 错误全局拒绝，Android 原生进程崩溃按 `crash.log` 的 `Process: studio.dk.test.corepreview` 精确匹配；仍保留完整日志和图片工件。加入自动化防误判测试；修复是否成功以新 Core CI 为准。

## 2026-11-12 / DKTS Core 同一主分支发布入口收敛（持续验证）
- 原先 `.github/workflows/windows-preview.yml` 使用 `workflow_run` 触发，其 APK/EXE 和固定证书校验已经成功，但 `gh release create` 在独立工作流令牌中多次返回 HTTP 403。现在将发布步骤（下载同 SHA 原生包、严格证书指纹和 SHA-256 检查、保留 Artifacts、建立 Release）移入 `.github/workflows/dkts-framework-contract.yml` 同次 `main push` 的 `publish-core-preview` job。要求 DKDS 只读框架、Windows Electron/Portable、Android 模拟器均成功；固定签名任务独立运行，签名密钥永远不传给 DKDS 源码编译任务。此前的跨工作流发布 YAML 已移除，避免重复、冲突的发行入口。
- 回归契约改为针对新的同一 push 发行架构；Windows/Android 仍采用 `V0.3.13 aNNN`，不得将已测试的 APK/EXE 与另一次提交混合。没有对应成功发布的 Release 时只报告 Actions Artifact，不宣称完成正式发布。所有修改仅 DKTS，DKDS 上游未修改。

- 2026-11-12 正式交付材料补齐：在 DKTS Core 的同一主分支发行任务中，使用 `tools/export-hardware-capabilities.cjs` 导出 `DKTS-4200A-Hardware-Capability-Database-v1.json`，要求 schema 为 `dkts.4200a.hardware-capabilities.v1` 且正文完整，并把该可移交其他 AI 检查的硬件能力与安全数据库列入 Release 附件和 `SHA256SUMS.txt`。不得从 DKDS 上游获取或修改数据库，数据库来自 DKTS 已测试的单一源码。新 CI 结果仍需实测。

## 2026-11-12 / 用户反馈 UI 极差后的原生 Core 工作区重整（视觉验收待执行）
- 新增用户需求 [R-20261112-008]，原话“UI极其糟糕”。针对实际 Core Windows 1200×768、Page 编辑与 744×600 窄屏截图定位：原 DKDS Core sidebar-main-compact 在窄屏把工程栏压至 150px，项目操作分散，图窗高度超过可用区域，布局缺乏明确约束。已有 CI 只证明进程启动成功，不等于界面合格。
- DKTS 侧新增 `integrations/dkds-native/ui-shell.js` 作为插件所加载的原生 UI 附加模块，CSS 严格作用于 `#dktsKeithley4200Page [data-dkts-*]`，不修改 DKDS 的主题、全局组件或绘图引擎；使用 DKDS 官方 `sidebar-main-standard`、`content-actions` 与 PlotGroup，桌面工程栏规范为约 252px；≤900px 采用工程导航抽屉，支持标题栏“项目”、遮罩及 Escape 关闭，避免 150px 侧栏永久占据画布。
- 工程器件/流程/规格新建集中到 DKDS Action Menu，不再散落三行按钮；页面类型选择及添加整合到同行。仍保留实际 DKDS 项目切换与数据持久化、四个独立 PlotView 和各自的源/绘图菜单、原生科学绘图/手势、Page 全宽编辑和原生数字键盘。PlotGroup 采用紧凑密度，图窗高度受视口约束。无虚构曲线、不放开实际 KXCI 输出，DKDS 只读。
- 同时更新真正的 DKDS Core mock 宿主测试与 Electron 截图烟测，要求桌面侧栏尺寸在合理范围、窄屏导航默认收起且工作区获得完整宽度。增加独立 drawer DOM/键盘回退测试。构建、真实截图和 Android 模拟器结果必须进一步核查，通过前不称为 UI 完成或正式版。

- 2026-11-12 严格 SDK 校验修正：第一版 CSS/遮罩由 `ui-shell.js` 直接创建 DOM，在 [Core-native SDK 1.19 检查](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43160278647) 被明确拒绝：`raw document DOM is not part of the Plugin API 1.19.0 development contract`。**不绕过该校验。**现改为 `plugin.json.styles=["ui-shell.css"]` 注册 DKTS 插件作用域 CSS，使用 DKDS SDK `units.layout.create(...,{variant:"identity"})` 创建遮罩与 Unit-owned 属性，移除原生 `document.createElement`、独立样式注入及窗口尺寸强行覆盖。所有 CSS 规则仅匹配 `#dktsKeithley4200Page [data-dkts-*]`，不设置宿主状态栏/窗口视口高度，不重绘 DKDS 按钮、表单、PlotView 边框或主题。四图窗高度改由 SDK `PlotView detailGeometry` (`contentAspectRatio:2.05`，最小164px，上限300px)与 PlotGroup 自身的高度策略管理。真实 SDK 重新验证与截图仍待 CI 结果确认。

- 2026-11-12 SDK 视觉归属二次修正：SDK 明确拒绝非主题插件 CSS 的 `background/color/box-shadow`，并非仅拒绝裸 DOM。删去插件覆盖配色/阴影，改由 DKDS 正式 `units.panel.create(main,{variant:"control-card",header:false})` 提供工程导航表面及主题；插件 CSS 只声明插件域的网格、滚动和抽屉位置。任何可运行 UI 都必须通过 SDK 检查，否则不作为验收通过。


## 2026-11-12 / Core 原生更新器 staging 修复与 V/a 计数统一（待 GitHub CI）
- 以 GitHub `main` SHA `75456dfc72462623e4425098d3108c237e686802` 为新基线，不再沿用早先 `22e9bac` 快照。该主线的 Core Framework Contract run `43190682770` 在 `stage-dkds-host.cjs` 失败，日志指向 `desktop/ui-hot-update.js` 的 `buildIdPattern` 精确替换锚点：JavaScript 正则源码被多转义一层，无法匹配固定 DKDS SHA 的真实文件。已修正 `buildIdPattern`、`releasePattern` 和 UI bundle build ID 的转义，并让轻量 fixture 显式跳过完整 updater patch；生产 staging 默认仍 fail-closed，完整 patch 由固定上游源码和 staged contract 验证。
- 复核历史发布后发现 `dkts-framework-contract.yml` 的 run number `179` 小于已有 `ui-update.yml` a 编号 `184`。若继续用 Core workflow 自己的 run number，会使同一 V 下 aNNN 倒退，且 Android `versionCode` 与 Release 标签错配。现将 `ui-update.yml` 的主线 run number 设为唯一单调 aNNN；Core workflow 在相同 `head_sha` 上查询 UI workflow run number，并将其传入 Windows `package.json.dktsBuildId`、Android `versionCode=100000+N`、Release tag 和 UI bundle。PR/手动构建仅用于 CI，不发布正式 Core Preview。
- Core Release notes 新增 `Build identity: aNNN` 与 `Android versionCode: 100000+N` 两项身份声明。Windows/Android 更新器仅接受同时满足这两项声明、V/a 标签与资产名、SHA-256 的 Core 资产；Android 另校验 package/version/versionCode/当前签名。历史旧 Release 缺少身份声明时会被跳过，避免旧标签导致重复安装。版本面板显示 V+a，主标题仍只显示 V。
- 在 Framework Contract 中新增 `tests/test-staged-core-updater.cjs`，直接加载真正 DKDS staged Windows updater，测试同 V 新 a、数值排序、历史 Release 拒绝、资产名与 SHA-256；同时静态检查 Android signer/versionCode 和更新面板身份。
- 本地使用 DKDS 固定 SHA `20f056851a61d2144e9524c3ed568628d4b8557c` 执行 `stage-dkds-host.cjs` 成功，生成测试身份 `V0.3.13 a185` / Android `versionCode 100185`；staged updater contract **PASS**；相关 45 项 Node 回归 **45/45 PASS**；两份修改后的 GitHub Actions YAML 通过 Ruby YAML 解析。完整 `npm test` 当前在本地容器为 192/200 PASS，8 项失败均因此容器未安装 `npm install` 依赖、缺少仓库要求的 D3 7.9.0 vendor 源，并非上述 45 项回归；需由 GitHub CI 在正常依赖安装后验证。
- 本轮尚未完成 Windows/Android 原生编译、固定签名安装、应用内更新与失败回退实机验收；当前修改仍待新 SHA 的 GitHub Actions 结果确认。所有改动仅在 DKTS；DKDS 仓库和固定上游 SHA 均未写入。


## 2026-11-12 / Windows staging line-ending compatibility
- PR #22 的 Ubuntu Framework staging 和 staged updater contract 已通过；Windows Core Preview 随后发现另一项跨平台问题：GitHub Windows runner 将固定 DKDS 文本文件检出为 CRLF，导致多行 `replaceExact` 锚点无法命中。已在 DKTS staging 副本的 `replaceExact` 读取阶段统一归一化 CRLF/CR 为 LF，并在轻量 fixture 中加入 CRLF 输入回归测试。只转换 DKTS 暂存副本，不修改 DKDS 上游工作区。等待 Windows/Android Core Preview 重跑验证。


## 2026-11-13 / 单一 main 与 ZIP 云端开发流程（进行中）
- 用户明确要求 GitHub 仓库只保留一个 `main`，未经明确许可不得创建其他分支；后续开发以完整项目 ZIP 为云端工作基线，每轮交付完整、干净的项目 ZIP。已将该要求写入 [R-20261113-001] 与 `AGENTS.md`，覆盖此前“保留 archive/backup 分支”的旧规则。
- 审核 PR #22：修复 DKTS Core 的 Windows/Android/热更新统一 `V0.3.13 aNNN` 身份、稳定包名 `studio.dk.test`、固定签名门槛和同一 Release 资产契约。PR run [43364536174](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43364536174) 的 Ubuntu/Windows 198 项测试、DKDS SDK 1.19、只读上游检查、Windows Electron/Portable、Android API 36 模拟器及 staged updater contract 均通过。签名发布任务因 PR 事件而跳过；不代表正式 Release、OPPO 真机或 4200A 实测。
- 已将 PR #22 squash 合并至 `main`，提交 `f9548c09ec592b5c1d20214754c0ffa0c3a35744`。此操作只涉及 DKTS，DKDS 上游未修改。
- 新增 `.github/workflows/source-zip.yml`，提交 `0c09fc952d221ee50c0bbc99faaed8e18946a33c`，用于从指定 main SHA 导出 DKTS 源码 ZIP、固定 SHA 的 DKDS 只读依赖 ZIP、manifest 与 SHA256 校验文件。首次加入 workflow 的 push 未触发该新 workflow，需由后续 main push 验证其产物。
- main push 的 Core workflow run [43377803530](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43377803530) 成功，但本次仅文档/workflow 变更，Core 原生构建、签名、发布任务按路径分类跳过；没有产生新的 EXE/APK Release。
- 分支审计发现旧分支 `fix/native-update-cache-integrity` 虽落后 main 330 个提交，但包含当前 main 尚未覆盖的 Windows 缓存 EXE 每次执行前 SHA-256 复核、Android 缓存 APK 每次安装前 SHA-256 复核及对应回归测试。**不得整支合并**，应将这两项安全修复移植到当前 V/a 更新器并验证后再清理该分支。其余 `feat/unified-update-release` 已落后 main、三个 `ops/source-archive*` 仅包含临时归档 workflow；PR #22 对应分支在合并后也应删除。
- 下一步：触发并下载 source ZIP artifact；在云端 ZIP 工作区移植 Windows/Android 更新缓存完整性校验并补齐测试；随后执行完整回归、更新日志、清理所有非 main 分支，交付最新完整 ZIP。真实 Windows/OPPO 设备更新回退及 4200A 实测仍未完成。


## 2026-11-13 / ZIP 云端工作流、更新缓存回归与单一 main 清理
- 开发基线来自 main 提交 `e495eb16bbdcca90dd863d7e4b506b087a72c31f` 的源码归档。通过 GitHub Actions 下载完整 DKTS 源码 ZIP 与固定 SHA 的 DKDS 只读依赖 ZIP，在云端工作目录解压开发；最终归档只包含受版本控制的源文件，不含 `.git`、node_modules 或临时构建缓存。
- 旧分支 `fix/native-update-cache-integrity` 的初步检查曾将旧 standalone updater 的缓存校验与当前 Core 混淆，现已纠正：DKTS 实际 Core 路径使用固定 DKDS SHA `20f056851a61d2144e9524c3ed568628d4b8557c`。`tools/verify-dkds-updater-parity.cjs` 和本地生成的 `DKTS_FRAMEWORK_STAGING.json` 已验证 10 项安全能力：Windows 下载/缓存 SHA-256、缓存大小、安装回退、UI SHA/上一版本恢复；Android 缓存 SHA-256、签名、UI SHA/上一版本恢复。旧分支实现不应整支合并。
- 扩展 `tests/test-staged-core-updater.cjs`，明确断言 Windows 缓存 EXE 在调用替换程序前重新校验 SHA-256；Android 缓存 APK 在打开系统安装器前重新校验文件大小和 SHA-256，并校验 buildId/versionCode。也增加单一 main 与 ZIP 归档工作流的治理测试。
- 本地以 `DKTS_BUILD_NUMBER=190` 对固定 DKDS SHA 执行 profile/staging：保留 11 个非分析插件、排除 6 个分析插件；得到 `V0.3.13 a190`、Android `versionCode=100190`；staged updater contract **PASS**。针对更新器、版本身份、发布契约、热更新、需求治理等 9 组目标测试 **44/44 PASS**；需求治理单测 **3/3 PASS**；两个 Actions YAML 语法检查通过。
- 完整本地 Node 测试因源码 ZIP 不包含依赖缓存，未执行 `npm install`，出现 **189/197 PASS**。8 项失败均由缺失的 D3 7.9.0 vendor 和依赖该文件的构建产物引起；未将其误报为代码通过。GitHub CI run [43379001775](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379001775) 的 Ubuntu 与 Windows Node 测试、DKDS Plugin API 1.19、能力数据库导出均通过。
- 已加入 `.github/workflows/source-zip.yml` 和 `.github/workflows/main-only-branch-policy.yml`。源码归档 run [43379001880](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379001880) 成功；分支清理 run [43379001843](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379001843) 成功。GitHub API 再次确认只剩 `main`，当前主线提交为 `bb429d429fdc9ab813170f801a790e0b26f2a913`。
- 归档 artifact `DKTS-Source-ZIP-bb429d429fdc9ab813170f801a790e0b26f2a913`（artifact ID `14015975729`）成功下载并验证：DKTS ZIP 242 个文件、无 `.git`；DKTS ZIP SHA-256 `c23d8cdc810d263e1640101ae250efa1213070deb2fd88226522aaac8a4e3478`；固定 DKDS 只读 ZIP SHA-256 `ebf283772098f0de6182c7472c9360dec88ec40de13248bd930cc2b54af73225`（以随包 `SHA256SUMS.txt` 为准）。
- Core workflow [43379001760](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379001760) 已通过框架只读检查；截至本日志写入时，Windows Portable 和 Android API 36 构建仍在运行，因此不宣称已有新的 a190 正式 Release。真实 Windows/OPPO 真机更新回退及 4200A 实测仍未完成。


- 2026-11-13 文档核对补记：当前 main 文档/路线图跟进提交为 `c2697bdb7cb71ff2dbfa91a95deb4ff3f9694676`；其源码归档 run [43379435241](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379435241) 成功，artifact ID `14015687629`，bundle SHA-256 `cf49d96e248eb181622c0405e944dd6534e21f61757176a7b274823204fa8688`。DKDS pinned ZIP SHA-256 已核对为 `ebf283772098f0de6182c7472c9360dec88ec40de13248bd930cc2b54af73225`。此跟进提交不修改应用运行时代码；Core 应用构建仍以代码提交 `bb429d42` 对应的 `a190` run 为准。


## 2026-11-13 / V0.3.13 a190 发布与 Android 系统状态栏修正
- Core build run [43379001760](https://github.com/davidkane0526/DK-Test-Studio/actions/runs/43379001760) 最终全部成功：Windows Electron 实际启动与 Portable 构建、Android APK 编译、Android API 36 模拟器安装/启动、固定 DKTS 签名、DKDS 上游未修改检查、统一 Release 发布均通过。
- 已发布 [DK Test Studio V0.3.13 a190](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-v0.3.13-a190)：Windows EXE SHA-256 `48a88345a2f32d2992770b25ef0b171080dd44441fefb7abc30f31e6a272c9c3`；Android APK SHA-256 `3fe009329d6954567b25e5bffb74481ca069f304c86a1daf9437223a6e4bd9ea`；同一 Release 附带 4200A 能力数据库、SHA256SUMS 和 PROVENANCE。应用包版本仍为 `V0.3.13`。
- Windows 真 Electron 截图与 report.json 证明 DKTS 4200A Core 工作区加载、4 个 DKDS PlotView 子窗口和 Page 编辑器可见；Android 手机竖屏与平板横屏 API 36 模拟器均启动成功，`crash.log` 和 `runtime-errors.txt` 为空。**这仅是模拟器/CI 验证，不是用户真机或 4200A 实测。**
- 检查 Android 模拟器截图发现系统顶部状态栏仍显示时间、Wi-Fi/网络、电量图标，与用户此前要求隐藏系统状态栏、增加垂直空间不符。追补记录为 [R-20261103-002]。
- 在 DKTS ZIP 工作区中仅修改 `tools/stage-dkds-host.cjs`：给派生 `mobile/app.json` 写入 `expo.androidStatusBar.hidden=true`；DKDS 固定上游只读。新增 staged contract 断言，要求生成的 DKTS Android 配置隐藏系统状态栏。固定 DKDS 的 `mobile/app.json`、Windows updater、Android updater 文件 SHA-256 前后相同。
- 本地使用 `DKTS_BUILD_NUMBER=193` 暂存：`V0.3.13 a193`、Android `versionCode=100193`；保留 11 个非分析插件、排除 6 个分析插件；staged updater contract **PASS**；目标回归测试 **45/45 PASS**。Android API 36 新截图仍待下一次 main CI 构建确认，未提前宣称状态栏已隐藏成功。


## 2026-11-13 / ZIP 云端继续开发：Android 状态栏宿主修正与 V0.3.14 a194
- 本轮基线为 `DK-Test-Studio-V0.3.13-source-bfcace90.zip`，SHA-256 `d10cb8ef94ca034569561357b4b53dbc58f7f9edaacfa67f44f193f1b037cf51`；解压至独立云端工作目录。DKDS 依赖固定为 `20f056851a61d2144e9524c3ed568628d4b8557c`，只读。未创建或使用 Git 分支。
- 复核发现此前只给 DKTS 派生 `mobile/app.json` 设置 `expo.androidStatusBar.hidden=true`，但 DKDS `mobile/App.tsx` 仍挂载 `<StatusBar style=... />`，没有 `hidden` 属性，可能在运行时重新显示系统状态栏。仅在 DKTS staging 脚本中将挂载组件改为 `<StatusBar hidden style=... />`，同时保留 `androidStatusBar.hidden=true`；DKDS 上游文件未修改。
- 新增 staged updater contract 断言，检查最终派生 `mobile/App.tsx` 确实使用 hidden 属性；修复轻量 staging fixture 对缺失 `mobile/App.tsx` 的兼容，不影响真实固定上游必需的完整 staged contract。
- 该修改位于 React Native 宿主/Android 配置，不能通过 CSS 热更新交付。按用户原始版本规则将 `package.json` 从 `0.3.13` 升级到 `0.3.14`，同步 legacy Android `versionName=0.3.14` / `versionCode=25`，版本身份为 `V0.3.14 a194`。`a194` 是本地云端暂存编号；正式编号仍需 main 上对应 SHA 的 `ui-update.yml` 运行号确认。
- 同步修正 README、Release 更新契约、版本台账、CI artifact 名称和版本测试；新增 `R-20261113-002`。
- 验证：DKTS 派生 staging 成功，保留 11 个非分析插件、排除 6 个分析插件；staged updater contract **PASS**；版本身份、DKDS framework staging、staged updater、原生更新器、发布契约和需求治理等目标 Node 测试 **34/34 PASS**。全量 Node 测试 **190/198 PASS**，8 项失败均由缺失的 D3 7.9.0 vendor 引起；本云端运行环境无 `node_modules`、npm registry 安装超时，不能据此宣称完整测试通过。五个 GitHub Actions YAML 文件通过 PyYAML 解析，关键 JS 文件通过 `node --check`。
- 尚未完成：当前云端环境没有 Android SDK、Gradle 或 Emulator，故未构建 APK，也未取得 API 36 手机/平板截图；系统状态栏隐藏仅完成源代码/配置层修正，必须等 Android CI 或真实设备验证后才能验收。未生成正式签名 APK/EXE，未创建 GitHub Release。


## 2026-11-13 / V0.3.15 a195：DKTS 原生 UI 第一轮结构重构（ZIP 云端工作区）
- 工作基线：用户交付的 `DK-Test-Studio-V0.3.14-a194-source.zip`，SHA-256 `3a59313fa862bc81061354be195ae9a106e818383b66c6809ec0da2ba866281d`；DKDS 固定只读 SHA `20f056851a61d2144e9524c3ed568628d4b8557c`（依赖 ZIP SHA-256 `ebf283772098f0de6182c7472c9360dec88ec40de13248bd930cc2b54af73225`）。本轮在独立云端工作目录解压 ZIP 后开发，未从 GitHub 创建或切换分支。
- UI 根因之一是原生插件同时创建 Page 顶部 Terminal 端口映射和可停靠端口 PRIME，导致四个逻辑端口出现重复入口。现删除端口 PRIME，`wb.compose` 与 TOP workspace 的 `prime` 均为空，保留 FS-Pro Page 顶部唯一 Terminal strip。
- Xsweep/Psweep 扫描段由“每段一个嵌套 Panel”改为六列连续 DKDS Unit Layout 行：起始、结束、步长、档位、点间延迟、删除；使用 SDK 接受的响应式 Geometry，宽屏单行、<=620px 两列、<=310px 单列。段间分隔由 Core Divider Unit 提供，插件 CSS 不声明颜色、背景、边框或阴影。
- 消除参数重复：Strategy 是整体循环、Xsweep/Psweep 重复次数及 Psweep 启用状态的唯一入口；Limits 是每个已分配端口量程模式、测量档位、限流/限压的唯一入口；Sweep 仅编辑 X/P 端口角色、扫描段和必要的源输出模式/固定偏置；Info 不再重复显示循环参数。
- Project Explorer 当前 Routine 与 Page 选中态均绑定项目状态。Target/变量字段进一步中文化。保留 DKDS Unit、PlotGroup、PlotView、ScientificPlot、Data Center、原始 CSV 导出和 Core Theme，不修改 DKDS 上游。
- 完整安装版本从 `0.3.14` 升为 `0.3.15`，云端暂存编号 `a195`；外部 DKDS 插件内部版本从 `0.8.1` 升为 `0.8.2`。a195 尚未由 main 上同 SHA 的 `ui-update.yml` 运行号确认，不是正式 Release。
- 验证：`node --check` 通过；`tests/test-dkds-native-plugin.cjs` 通过；`tests/test-dkds-native-host.cjs` 通过；固定 DKDS SDK 1.19 `dkds-plugin.js validate` 通过；DKTS 生成插件包、官方 SDK repack、DKDS 官方安装包 normalizer 检查通过；DKDS staging 成功（17 项插件中保留 11、排除 6），并确认 V0.3.15 / a195 / Android versionCode 100195 / plugin 0.8.2。DKDS 只读目录与固定 ZIP 逐文件比对 1,328 项，missing=0、changed=0；未修改上游内容。
- 回归：Core UI shell、DKDS framework contract、Core release identity 共 14/14 通过；Android shell 中与版本/状态栏相关的选定 3/3 通过。完整 `node --test tests/*.test.cjs` 为 190/198 通过，剩余 8 项均因源码 ZIP 未包含 npm `node_modules/d3@7.9.0`，导致 Android 资产同步、DKDS 共享壳生成和网页 Demo 构建类测试无法启动；修正 V0.3.15 后的 Release identity 测试已通过。没有用伪造 D3 文件绕过。
- 未完成：当前环境无完整 npm 依赖、Electron 运行环境、Android SDK/Gradle/模拟器，未能构建正式 Windows EXE/Android APK，未能生成新版本真实 Electron/Android 截图。因此这轮只算源码结构重构和 SDK/mock 验证通过，**不算视觉验收通过**。下一步必须在具备依赖的 CI 中构建并截取 1200×768 桌面、744×600 平板、320×640 手机页面，逐项检查导航、Page 编辑、端口条、扫描段、Limits、四图窗与触控滚动。
- 本轮未提交 GitHub、未推送 main、未创建任何分支；DKDS 仓库未修改。


## 2026-11-13 / V0.3.16 a196：DKTS 原生 UI 第二轮重构（ZIP 云端工作区）

- 基线：`DK-Test-Studio-V0.3.15-a195-source.zip`，实际 ZIP SHA-256 `955d226618f6a436fcfecaca8bdd61a068a5d940427ee4dbc59314f138cccc49`。DKDS 固定只读依赖 `20f056851a61d2144e9524c3ed568628d4b8557c`，本轮未修改。
- Project Explorer 增加可见 Test Library，10 种测试类型均可直接创建 Page，取消原先“选择类型下拉框 + 加号”的两步入口。Routine 显示页面数，Page 显示测试类型。
- Page Header 增加 Device/Routine 上下文，工程绘图区增加项目级摘要。Terminal 映射保留唯一入口并改用更紧凑的 section header。
- 扫描参数加入 DKDS Summary/Metric 点数摘要；Xsweep/Psweep 的新增段入口移动到各自面板标题栏；扫描行使用对齐的列标题、固定删除操作列和更宽的档位列。窄屏保留字段标签，宽屏使用列标题避免重复标签。
- DKTS 主工作区侧栏宽度及 900px 响应式断点改由 DKDS Unit Layout 声明，移除 CSS 对主网格的 `!important` 强制覆盖；插件 CSS 只管理 DKTS 领域布局，不接管 Core 组件绘制。
- 版本：原生插件 `0.8.3`，应用 `V0.3.16`，暂存编号 `a196`，Android 暂存 versionCode `100196`。原生插件运行时变更需要完整安装，故 V 递增；a196 尚待 main 对应 Actions 确认。
- 验证：`node --check integrations/dkds-native/plugin.js` 通过；`tests/test-dkds-native-plugin.cjs` 通过；`tests/test-dkds-native-host.cjs` 通过；固定 DKDS 源码中的 Plugin API 1.19 validator 通过。真实 Electron/Android 截图、完整构建和签名尚未完成，不能宣称视觉验收通过。
- 治理：未创建分支、未推送 GitHub、未修改 DKDS。


## 2026-11-13 / V0.3.17 a197：第三轮原生 UI 信息架构纠正（ZIP 云端工作区）

### 基线与边界
- 基线：`DK-Test-Studio-V0.3.16-a196-source.zip`，SHA-256 `7f12606d72ffaabe51d6ab82a7be5048cdea9c44946512bf9dfc9d2a90e1b9b9`。
- DKDS 只读依赖：固定提交 `20f056851a61d2144e9524c3ed568628d4b8557c`，未修改上游文件。
- 未创建 GitHub 分支，未推送 GitHub；当前工作仅在 ZIP 解压后的云端工作目录。

### 本轮修改
- Edit Page 主标签收敛为 Sweep、Target、Strategy 三项。
- 页面名称与备注移到主标签上方的 Page Info 区域；页面标题工具栏保留项目导航、返回绘图区和离线规划校验，移除无功能的禁用“测试”按钮。
- Limits、Page Var、Associate Spec 作为 Sweep 下方三栏；桌面三列、平板两列、窄屏单列，使用 DKDS Unit Layout 合法几何值和断点。
- S/D/G/B 端口选择器移入 Page 标题工具栏，按 Source/Drain/Gate/Body 排列，使用 DKDS Divider 与规划动作分隔，不再保留单独 Terminal 卡片。端口参数源模式/固定偏置归入 Input Setting；量程模式、测量档位和限流/限压归入 Limits。仍只为已分配 SMU 显示参数，None 不进入参数区。
- Project Explorer 测试类型改为单一“＋ Page”菜单，仍保留十种测试类型，减少十个常驻按钮的侧栏占用。
- 数值字段改为桌面失焦提交、触控设备使用 DKDS 科学键盘，避免每次输入字符都触发整页重渲染导致焦点丢失。
- 更新 DKTS 应用版本至 `V0.3.17`、本地暂存编号 `a197`、Android 暂存 `versionCode=100197`、原生插件版本 `0.8.4`。正式 aNNN 仍需 main 上同 SHA 的 Actions 运行号确认。

### 验证
- `node --check`：通过。
- DKDS SDK Plugin API 1.19 validate：通过。
- DKTS 原生 `.dkplugin` 生成及 DKDS 官方安装器规范化：通过。
- `tests/test-dkds-native-plugin.cjs`：通过。
- `tests/test-dkds-native-host.cjs`：通过，覆盖三项主标签、Sweep 三栏、十种测试类型菜单、Page Var 新增/编辑、Associate Spec 创建/关联、None 过滤、X/P 扫描、绘图和数据中心。
- DKDS Unit Layout 几何：7/7 值及 2/2 断点均存在于固定 SDK 白名单。
- DKTS Core staging：通过，确认 `V0.3.17`、`a197`、`versionCode=100197`；staged updater contract 通过。
- 完整 Node 测试：190/198 通过；8 项因环境缺少固定依赖 `d3@7.9.0` 而阻塞。尝试 npm 安装时 registry DNS 返回 `EAI_AGAIN`，未用假依赖绕过。
- 本环境没有可用 Electron、Android SDK/Gradle/模拟器；Chromium headless 无法完成启动。因此没有完成实际 Windows/Android 渲染截图、APK/EXE 构建或签名。**本轮只确认结构与宿主契约，不宣称视觉验收完成。**


## 2026-11-13 / V0.3.18 a198：原生 UI 第四轮重构（ZIP 云端工作区）

### 基线与边界
- 基线为 `DK-Test-Studio-V0.3.17-a197-source.zip`，SHA-256：`4798554800ac59326f034ce5ad8e6044635078eb94c94440c6088a6d8a4f9336`。
- DKDS 固定依赖 SHA：`20f056851a61d2144e9524c3ed568628d4b8557c`，只作为只读 SDK 和安装器校验来源。本轮没有修改 DKDS。
- 本轮在云端独立工作目录中修改 DKTS；没有创建 GitHub 分支、没有推送提交。

### UI 修改
- 取消 Sweep Setup 中的 Xsweep/Psweep 端口选择器，避免与 Page 标题栏的 S/D/G/B 物理端口映射形成双重入口。
- 在每个已分配 SMU 的端口行增加“端口用途”选择，支持固定偏置、Xsweep、Psweep；角色变更经模型验证，保持 X/P 唯一。固定偏置只在 Condition 行显示，X/P 行提示扫描段编辑位置。
- 桌面和平板继续使用 Page 标题栏 S/D/G/B 下拉；手机宽度隐藏四个下拉，改用单一“端口”动作打开 DKDS Core Popover，四个逻辑端口在同一编辑草稿中修改，点击“应用”后一次性校验和保存。
- Project Explorer 改用 DKDS `sidebar-main-compact` 标准布局（235px），保留 900px 以下导航抽屉断点。
- Page Info 与各面板标题、字段进一步中文化；测试类型只读显示，不虚构设备类型/极性等尚未进入项目模型的数据。
- 四个 PlotView 内容比例改为 2.25:1，内容高度约束 132–220px；图窗外层最小高度从 220px 降至 176px，手机进一步降至 160px。
- Core Electron smoke 脚本新增 390px 手机 Page 编辑器及端口 Popover 截图检查；此脚本需在带 Electron/Android SDK 的 CI 环境执行，本地未伪造截图。

### 版本
- DKTS 完整应用版本：`V0.3.18`。
- 本地暂存开发编号：`a198`，正式编号仍由 main 上同 SHA 的 `ui-update.yml` 分配。
- Android 暂存 `versionCode=100198`，`versionName=0.3.18`。
- DKTS 原生插件内部版本：`0.8.5`，DKDS Plugin API `1.19.0`。

### 本地验证
- `tests/test-dkds-native-plugin.cjs`：通过。
- `tests/test-dkds-native-host.cjs`：通过，覆盖端口角色分配、手机端四端口草稿应用、限流科学计数法键盘、X/P 扫描段、项目持久化及数据/绘图路径。
- `tests/core-ui-shell.test.cjs`：通过，覆盖 SDK compact sidebar、导航抽屉、手机端端口入口及图窗几何。
- `tests/core-release-identity.test.cjs` 与 `tests/release-identity.test.cjs`：通过，确认 V0.3.18、ui-update workflow run-name 与 aNNN/versionCode 规则一致。
- 完整 DKDS installer normalizer 校验使用固定 DKDS 源码执行；updater parity 的 10 项静态契约检查通过。
- 完整 `npm test`：190/198 通过；剩余 8 项依赖固定 D3 7.9.0，因当前容器访问 npm Registry 时 DNS 返回 `EAI_AGAIN`，无法同步 D3 并构建 Web/Android 资产。未用其他 D3 版本或假文件绕过。
- 真实 Electron 截图、Android APK/Windows EXE 构建和真机安装仍待 CI。


## 2026-11-13 / V0.3.19 a199：Sweep 信息密度与 Target 端口可用性

### 基线与边界
- 从用户上一轮交付的 `DK-Test-Studio-V0.3.18-a198-source.zip` 解压到独立云端工作目录。基线 ZIP SHA-256：`8d92080df48422aef2f07ef8c50e85ff0c7cd85ca6fca7cdb883daf56327d86b`。DKDS 固定只读提交 `20f056851a61d2144e9524c3ed568628d4b8557c`，未修改上游。
- 未创建 GitHub 分支，未推送 `main`。本地 `a199` 是暂存编号，不是已发布的正式 Actions 编号。

### 本轮修改
- 将扫描概览从四个独立 Metric surface 改为单行 DKDS Summary strip，保留 X/P 点数、循环次数、总点数与“离线规划/不发送仪器输出”的状态提示，减少参数区纵向占用。
- 将 Sweep 下方 Limits、Page Var、Associate Spec 从三等分三列改为 DKDS `two-card-grid` 两列结构：Limits 独占左侧列；Page Var 与 Associate Spec 纵向排列在右侧列；DKDS recipe 在 680px 以下自动切换单列。该调整避免 1200px 桌面扣除 235px 侧栏后，Limits 每个端口的 4 个字段被挤入约 1/3 宽度。
- Limits 按已分配端口分组：端口标识单独一行，档位模式、测量档位、限流/限压采用双列 DKDS Form Grid；多端口间使用 Core Divider。
- Page Info 删除重复的只读测试类型字段，测试类型继续由 Page titlebar meta 显示；仅保留可编辑 Page 名称和备注。
- Target 端口选择改用 `model.visible(p)` 过滤，仅列出已分配 SMU。所有物理端口为 None 时，端口字段禁用并显示“无可用端口”；如果当前目标尚未分配但其他端口已分配，则要求从已分配端口中选择，不展示 None。
- Psweep 未启用时，Strategy 的 Psweep 重复次数输入禁用，避免用户编辑当前不生效的外层扫描参数。
- 更新 DKTS 应用版本 `V0.3.19`、本地暂存身份 `a199`、Android 暂存 versionCode `100199`、原生插件版本 `0.8.6`，同步构建脚本、插件 normalizer 检查、Release identity tests、README、Roadmap、Build Info 和版本日志。

### 验证与未完成项
- `node --check integrations/dkds-native/plugin.js`：通过。
- `tests/test-dkds-native-plugin.cjs`：通过。
- `tests/test-dkds-native-host.cjs`：通过，覆盖两列布局、Summary strip、None 端口过滤、已分配 Target 选择、Psweep 禁用状态、端口事务、X/P 扫描段、PlotGroup 和 Data Center。
- 尚未执行完整 `npm test`、DKDS 官方包 normalizer、Electron 真实截图、Windows Portable 构建和 Android APK 构建；当前容器无 npm node_modules / D3 7.9.0、Electron、Android SDK、Gradle 与 ADB。不得宣称真实 UI 截图验收通过。
- DKDS 只读依赖没有写入；GitHub 仍未同步本地 ZIP 工作区，本轮未创建分支、未推送。


## 2026-11-14 / V0.3.20 a200：第六轮原生 UI 优化

### 基线与范围
- 直接从上一轮交付 `DK-Test-Studio-V0.3.19-a199-source.zip` 解压。DKDS 只读固定来源为 `20f056851a61d2144e9524c3ed568628d4b8557c`。
- 仅修改 DKTS 原生插件、作用域 CSS、对应测试/构建身份及开发文档；未创建 GitHub 分支、未推送 `main`、未修改 DKDS。

### 已实现
- 四图窗标题中的图形类型选择由占据较大宽度的 Select 改为 DKDS 原生菜单，保持单独数据源/原始 CSV 菜单；选中图形类型有明确标识。
- Page 顶栏在 <=980px 时使用已有端口 Popover，在更宽的桌面使用 S/D/G/B 一行下拉框，避免 744px 平板标题栏拥堵。
- 数值、页面名称、备注输入的无变化失焦不再触发项目持久化与整个编辑区重建；页面变量单位从 onChange 改为 onBlur，避免输入中途失焦。
- 扫描概览只在配置异常时显示提示，不再重复占据面板高度；测量指令和安全数据库保持不变。
- 原生插件升级为 0.8.7，应用版本升级到 V0.3.20，临时开发编号 a200，Android versionCode 暂存 100200，Gradle versionName 0.3.20 / versionCode 29。

### 验证状态
- Node 完整测试 190/198 通过，8 项因本地缺少固定 d3@7.9.0 及生成资产失败，均非已确认代码回归。
- 固定 DKDS SDK 1.19 插件规范化安装检查通过，原生 VM 插件测试、更新身份测试通过。
- Chromium set_content 对 DKTS 作用域 CSS 进行了 1200x768、744x600、390x844 三种尺寸的 DOM 几何检查，未出现水平溢出。**这是 CSS 几何夹具，不是 Electron 或 Android 原生运行截图，不能作为视觉验收。**
- 未编译 Windows Portable 或固定签名 Android APK；真实宿主图像与 OPPO 真机验证仍未完成。


## 2026-11-16 / 基线 V0.3.20 a200：最终构建触发策略调整

- 用户最新要求 [R-20261116-001]：继续 ZIP 云端开发；只在源码定稿后通过 GitHub Actions 编译安装包，禁止开发过程中重复编译。
- 本次只调整 DKTS 仓库工作流触发与验证策略，未修改 DKDS、测量逻辑、UI 运行时或 GitHub 分支。
- 统一 Core Release 的 push 启动条件加上 `[DKTS-FINAL-BUILD]` 明确标记，普通 main 提交不启动 Windows/Android 构建；正式 Core Release 不开放 workflow_dispatch；其他独立 CI 的 workflow_dispatch 仅用于用户要求的手动诊断。
- 其他会编译或构建前端的 CI/Preview/Smoke 工作流变为仅手动执行；无源码编译的 ui-update 身份计数、source-zip 归档与单一 main 分支策略保持独立。
- 本轮没有进行正式 EXE/APK 编译，没有 GitHub push 和 Release；仍以 V0.3.20 a200 为安装包基线，后续定稿按正式 main 同 SHA 流水线分配 aNNN。

## 2026-11-16 / V0.3.21 a201：同源 DKDS Core 浏览器预览与真实宿主 UI 修复

- 使用只读 DKDS `20f0568` 派生源和当前 DKTS 原生插件生成同源浏览器预览。
- 修复此前静态测试未发现的 TOP 激活失败：SDK Unit Layout 拒绝 `responsive gap:'0'` 与未批准的六列 `gridTemplateColumns`。已使用 SDK 接受值，真实 Core DOM 冒烟测试通过。
- 面板标题去除多余 meta，标题栏端口下拉显示 S/D/G/B 标识。
- 不创建分支、不修改 DKDS、不编译 Windows/Android 安装包、不推送 GitHub。


## 2026-11-16 / R-20261116-003 · V0.3.22 a202 源码阶段：扫描顺序与原生图窗细化

- **基线与许可**：从 GitHub `main` 提交 `c8ce9172aeeee942a09cf0c75b69356185c7f624` 的成功 `source-zip` 工件取得完整 DKTS 源码；固定 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c` 仅作为只读参照。只写 DKTS 文件，不新建分支，不推送 GitHub，不运行 Windows/Android 编译。用户原文及验收项见 `R-20261116-003`。
- **原生扫描序列**：`integrations/dkds-native/model.js` 新增只读 `pointAt(page,index)`，按完整循环→Psweep 重复→Psweep 点→Xsweep 重复→Xsweep 点的嵌套次序逆向定位单个计划点，支持多扫描段、精确终点、零步长单点、固定偏置、离线来源标记；大扫描计划不生成总长度数组，不执行 KXCI。`tests/native-sweep-order.test.cjs` 新增三项专项测试，包括 32 点顺序、段边界、安全拒绝。
- **网页参数安全**：`web/fspro-workbench/plan.js` 严格解析输入并验证扫描模式、速度、点间延迟、量程、限流、固定偏置；`app.js` 不再使用 `Number('')` 将被清空的输入隐式改为 0。关闭 Psweep 时按已设定固定栅压规划。HTML 中尚不支持的双向/回滞扫描选项禁用；网页始终 `executable:false`。
- **网页排布**：`web/fspro-workbench/styles.css` 收紧绘图区总标题、4 个独立子窗标题和空白内边距，删除图窗内容中重复标题；手机扫描表格以三列两行显示六个操作控件，工具条按钮禁止换行；七标签和数据图四宫格不删减。Chromium 1280×800、744×600、390×844 DOM/交互/截图通过，但该静态 Demo 并非真正 DKDS 原生验收。
- **原生图窗**：从 **当前提交实际 Android tablet emulator** 截图发现 4 图窗上下分层空白，检查固定 DKDS PlotView 的 `applyContentGeometry()`，确认 DKTS 传入 `contentAspectRatio:2.25` 会按宽度强制设定内容高度。仅在 DKTS `integrations/dkds-native/plugin.js` 撤销该过度约束、标识 rawHost，在 `ui-shell.css` 使 SDK 的单层 Panel body 及曲线/表格内容共用伸展布局。**模拟器旧截图只能支持问题诊断；修改后尚未真实原生截图，不能宣称根治。**
- **回归**：此前 `tests/test-dkds-native-host.cjs` 静态预期仍为过时六列几何与不应重复显示的 `meta:'D · SMU'`，与 V0.3.21 源码不一致，修复这些旧测试，并断言新的自适应 PlotView 不再带固定详情比例；`test-dkds-native-plugin.cjs` 对应检查通过。
- **版本**：修改原生插件代码，应以完整包升级发放。当前源码版本 V0.3.22、插件 0.8.9、本地 **临时** a202；正式 aNNN 必须由后续最终 `main` 同 SHA 的 Actions 分配。未创建、未上传 EXE/APK 或 GitHub Release。
- **测试**：`npm test` 198/206 通过，8 项因为离线环境缺少 `d3@7.9.0`，不能假称通过。`node tests/test-dkds-native-plugin.cjs`、`node tests/test-dkds-native-host.cjs`、`node --test tests/native-sweep-order.test.cjs tests/core-release-identity.test.cjs` 均通过。Chromium 页面渲染几何与原生 CSS-only 三设备夹具通过。
- **未解决**：FS-Pro 逐像素比对、真正相同 Core 的新截图、真实 4200A KXCI 测量循环、硬件级安全校验、双平台编译与签名。禁止把离线序列数据冒充测量记录。DKDS 上游文件未修改。


## 2026-11-16 / R-20261116-004 · V0.3.23 a203：DKTS Core 同源预览交付与 PlotView SDK 校验修正

### 基线与范围
- 以用户上一轮收到的完整 `V0.3.22 a202` DKTS ZIP 为工作基线；DKDS 固定只读来源为 `20f056851a61d2144e9524c3ed568628d4b8557c`（3.72.3）。只修改 DKTS；不创建分支、不推送 GitHub、不编译 Windows Portable/Android APK。
- 用户新增明确要求：每轮除源码 ZIP 外，必须交付 `DKTS-Core-Same-Source-Preview`，不能用独立 FS-Pro Web Demo 替代。需求已记录在 `R-20261116-004`。

### 本轮修改
- **修复 DKDS SDK 1.19 插件校验失败**：实际运行派生 Core `npm run plugin:validate` 时发现上一轮 `integrations/dkds-native/ui-shell.css` 对 semantic Unit panel body 使用 `overflow:hidden`，官方 validator 明确拒绝，因为会裁切 PlotView 语义内容。改为 `overflow:visible`，保留 flex 填充关系；在 `tests/test-dkds-native-plugin.cjs` 增加回归断言。此问题说明仅运行静态/VM 测试不足以替代真实 SDK 校验。
- **版本升级**：应用 `V0.3.22 → V0.3.23`；原生插件 `0.8.9 → 0.8.10`；Android legacy Gradle `versionCode 31 → 32`。本地暂存身份 `a203`，正式 `aNNN` 仍需由最终 main 同 SHA 的 `ui-update.yml` 分配。
- **新增同源预览构建工具**：`tools/build-same-source-preview.cjs` 从固定 DKDS 源码与本轮 DKTS 原生插件生成完整派生 Core 前端；保留真实 `src/index.html`、Core CSS、生成 runtime bundles、插件索引、11 个非分析插件，并排除 6 个分析插件。只在预览副本中增加 `dktsDesktopPreview=1` 主机布局选择，不修改生产 DKDS 源码。
- **新增本地预览服务器**：`tools/preview-server.cjs` 仅绑定 `127.0.0.1`，提供 Core 静态文件、来源健康端点和路径穿越防护。`Start-DKTS-Core-Same-Source-Preview.cmd` 作为 Windows 一键入口；首次运行安装固定 D3 7.9.0 等生产依赖（`npm install --omit=dev`），不安装 Electron dev binary，不编译 EXE/APK。
- **独立预览包**：输出 `DKTS-Core-Same-Source-Preview-V0.3.23-a203.zip`，含本轮派生 Core、DKTS 插件、Windows 启动脚本、localhost server、README 和 `PREVIEW-MANIFEST.json`。预览 manifest 记录 DKTS 源码树 SHA、DKDS 固定 SHA、插件版本和不支持的原生能力。

### 验证结果
- `node tools/build-dkds-native-plugin.cjs`：通过，生成 Plugin API 1.19 `.dkplugin` 包。
- `node tests/test-dkds-native-plugin.cjs`：通过。
- `node tests/test-dkds-native-host.cjs`：通过。
- `node tests/core-ui-shell.test.cjs`：通过。
- `node tests/dkds-framework-contract.test.cjs`：3/3 通过。
- `node --test tests/native-sweep-order.test.cjs tests/core-release-identity.test.cjs tests/same-source-preview.test.cjs`：10/10 通过，包含 X/P 点序、端点、端口安全、预览绑定与 HTTP 服务器路径防护。
- 派生 Core `runtime:build`、`styles:build`、`sdk:authoring`、`plugin:index`、`plugin:validate`、`brand:assets` 与 `prepare-build`：全部通过；`plugin:validate` 报告 12 个插件通过。
- `node --test tests/*.test.cjs`：200/208 通过；8 项因本容器无法访问 npm Registry（DNS `EAI_AGAIN`），缺少固定 D3 7.9.0 及派生网页/Android 资源而受阻。未用 stub 或其他 D3 版本绕过。
- 本地预览服务器 health、Core index、Core CSS、generated plugin index HTTP 检查通过；浏览器完整启动/真实 D3 绘图因上述依赖缺失未在本容器验收。Windows 一键脚本将在用户 Windows 环境联网安装依赖后启动。

### 明确未完成
- 同源浏览器预览不提供 Electron IPC、原生文件对话框、原生更新安装、真实 4200A 通信、KXCI 输出或原始测量采集；不能替代真实 Electron/Android 截图与真机验收。
- FS-Pro 像素级对照、真实仪器安全输出/停止、原始数据采集与异常恢复仍未完成。没有编译 EXE/APK，没有 GitHub push/Release，没有修改 DKDS 上游。

## 2026-11-16 · V0.3.24 a204 · Core 原生 KXCI 接入、ACK 修正与双门禁

### 基线与范围
- 基于上一轮交付的 DKTS V0.3.23 a203 源码快照继续开发；DKDS 仅使用固定只读 SHA `20f056851a61d2144e9524c3ed568628d4b8557c`。
- 本轮只修改 DKTS，不修改 DKDS；GitHub 不推送、不创建分支，仓库仍只保留 `main`。不编译 Windows EXE/Android APK。

### 本轮实现
- 原生插件升至 `0.8.11`，将硬件能力、KXCI 协议、身份控制器、扫描规划、KXCI runner 和 Data Center 发布器纳入 `com.dkts.keithley-4200` 插件脚本顺序。修复旧共享模块仍注册为 `com.dkds.keithley-4200` 的所有权错误。
- Core Page 标题栏加入一个紧凑的连接/设置菜单、连接状态和开始/停止操作。工作区按保存的连接设置自动尝试连接；默认地址为 `169.254.111.118:1225`、预期序列号 `1498377`，并支持 Ethernet/Wi-Fi/指定网卡。
- 身份解析接受完整制造商前缀和用户实测的紧凑 `KI4200A,1498377,V1.14` 格式。连接后枚举逻辑选件、物理模块型号与额定值。
- **KXCI ACK 缓冲修复**：KXCI Ethernet 写入命令返回 NUL 终止 ACK。`UL/DE/US/DV/RI/RG` 现在逐条读取并验证 ACK，不能使用 `noReply=true` 遗留响应字节，否则下一条 `GN result` 或 `TI` 可能误读旧 ACK。
- 原生 Page→Xsweep/Psweep 映射、点序列和 Data Center 原始数据列已接通到可测试运行时；增加 X/P 电压、点序、扫描段、循环/重复等字段。点序列改为惰性生成，避免预先分配整个嵌套扫描数组。
- 用户确认是启动测量的必要条件；异常停止后如果 SMU-off ACK 未获确认，运行时拒绝断开连接并阻止下一次测试。模拟回归验证了这一路径。

### 不能开放真实输出的原因
- 官方手册索引列出最新 KXCI Rev F（2026-10-09），但完整正文尚未取得并完成 Rev E→F 命令、响应、范围和时序逐项核对。数据库新增 `safetyPolicies.kxci`，生产 `allowInstrumentOutput=false`。
- DKDS Plugin API 1.19 不向插件开放受支持的主机延时调度器，SDK 校验禁止插件 raw timer。当前主机逐点 `DV/TI` runner 不能在生产插件中按要求调度，因此生产 `executionAdapterAvailable=false`。测试注入的 wait adapter 仅用于模拟 TCP 回归，不改变生产门禁。
- 主机逐点 `DV/TI` 不等于仪器内部扫描，不能据此宣称 20 ns。下一阶段必须先核验 Rev F，再实现仪器原生扫描命令或正式支持的 Core 调度契约。

### 验证与交付
- `npm test`：**214/214 通过，0 失败**。
- DKDS SDK 1.19 原生插件校验通过；DKDS 插件目录校验通过。
- 同源预览已从本轮源码与固定 DKDS Core SHA 重新生成，预览中的 `plugin.js`、`plugin.json`、`measurement-runtime.js`、`identity-core.js`、`kxci-measurement.js` 与源码哈希逐项一致；静态 HTTP 资源检查返回 200。
- 浏览器截图因当前容器的 Chromium 管理策略拒绝本地/虚拟域名页面，未取得可用于视觉验收的截图；因此本轮不宣称 FS-Pro 像素级复刻完成。
- 交付 `DK-Test-Studio-V0.3.24-a204-source.zip`、`DKTS-Core-Same-Source-Preview-V0.3.24-a204.zip` 和包含固定 DKDS 只读依赖的完整云端包。a204 为本地暂存编号，正式 aNNN 以最终同 SHA 的发布工作流为准。


## 2026-11-16 · V0.3.25 a205 · DKDS 生命周期定时服务接入

- 复核 DKDS Plugin API 1.19 SDK 定义，确认 `ctx.ui.dom.timeout(fn, delay)` 存在，且由 DKDS DOM Runtime 管理 timer 生命周期；上一轮关于“插件无受支持延时调度接口”的判断错误。
- 原生插件 manifest 新增 `ui.dom` Core 依赖；`measurement-runtime.js` 默认使用 DKDS DOM timer，测试注入 wait 仅用于确定性模拟。
- KXCI runner 的等待任务暴露 cancel，stop 会取消 pending timer 并立即进入 SMU shutdown；所有输出关闭命令仍逐条读取并确认 ACK。
- 专项测试 7/7 通过：包含缺少 DOM timer 时拒绝执行、默认 Core timer 正常完成两点 TI 测量、stop 取消待执行 timer、未确认 SMU-off ACK 时拒绝断开、Data Center 原始 TI 发布。完整 `npm test` **216/216 通过**。
- DKDS SDK 1.19 插件 `validate` 与 `test-runtime` 通过；`test-layout` 64 个 canonical cases 全部通过。
- 应用版本 `V0.3.25`，原生插件 `0.8.12`，Android legacy `versionCode 34`，临时编号 `a205`。生产 `allowInstrumentOutput=false` 未改变，Rev F 手册正文未核验，真实测量仍未授权。
- 同源预览按 a205 源码重新生成，静态 HTTP 首页、plugin-index、manifest、原生插件脚本和品牌资源返回 200；D3 7.9.0 直接随包提供，启动不再依赖 npm 安装或首次构建。Chromium 截图在当前容器未能完成，未宣称视觉验收。
- 未推送 GitHub、未创建分支、未修改 DKDS、未编译 EXE/APK。FS-Pro 像素级复刻、真实 Electron/Android 截图、硬件异常恢复仍未验收。

## 2026-11-16 / V0.3.26 a206（暂定）：恢复并冻结 FS-Pro 视觉基线

- 用户明确要求先恢复并锁定 FS-Pro 视觉基线，暂停新增功能。仅修改 DKTS 原生插件显示编排、Scoped CSS、回归测试和文档，不修改 DKDS 上游或 KXCI 执行器。
- 根因：DKDS Unit Action 容器拥有 Core 内联 display:flex，DKTS 原来的 CSS display:none 无效；导航、移动端端口按钮与桌面四端口选择同时出现。仅在三个已拥有的语义可见性选择器上使用 !important，不触碰 Core 网格/配色。
- Page 恢复为单一标题（不含 Device/Routine subtitle 与直流重复标识）、独立 Terminal strip、Page Info 与三主标签。X/P 扫描优先；Psweep 关闭时仍保留可启用卡。修复 Xsweep 列标题创建成空 SDK Identity Layout 的错误，改用 DKDS Note Unit。紧凑的扫描汇总移至后方内容尺寸 Panel。
- 项目导航取消“工程/项目”重复两行；工程绘图区取消重复眉标和图窗数量 meta。保存旧版已认可的 Web 文件及参考截图 SHA 供后续审查；新回归不以静态组件存在冒充像素一致。
- 发布：V0.3.26、a206 均为本地暂存，插件 0.8.13。真正 aNNN 只能来自将来 main SHA 的 ui-update.yml；无 EXE/APK、无 GitHub 推送、无 DKDS 修改。

- 本轮追加修复：宽屏扫描表格出现“总列标题 + 每个输入字段标签”重复问题。DKDS Core 样式层级覆盖了普通 display:none；只针对 `.dkts-sweep-segment .dkds-field-label-row` 在宽于 620px 的扫描容器中隐藏字段标签，手机小容器仍保留完整可访问标签。
- 真实 DKDS Core 生成代码经 Chromium 渲染四档（1591×900、1280×800、744×600、390×844）：端口/导航断点、X→P→Terminal 顺序、宽屏无重复标签、手机字段标签、汇总高度、横向溢出均通过；保留截图和 `VISUAL-REPORT.json`。这只是 Core 浏览器运行证据，不是原厂逐像素差异或 Electron/Android 真机验收。
- 完整 Node 测试 `npm test`：**220/220 通过**（与既有 216 项加四项基线锁测试一致）。原生功能/协议没有扩展；不得把测试数量当作 FS-Pro 像素级完成度。


## 2026-11-17 · UI 阶段重构开始（基线 a206，目标 V0.3.27 / a207）
- 用户原话 [R-20261117-001] 已写入 `docs/USER_REQUIREMENTS.md`；开发规约已写入 `AGENTS.md`；七标签结构已纠正 `docs/FS_PRO_VISUAL_BASELINE_LOCK.md` 和 `docs/UI_ARCHITECTURE.md`。
- 当前工作区基线：完整 DKTS `V0.3.26 a206` 源码 ZIP；固定 DKDS 3.72.3 SHA `20f056851a61d2144e9524c3ed568628d4b8557c`，只读。不得回退到 GitHub `main` 的 V0.3.21。
- 本阶段目标：把 FS-Pro 七标签、Page Info、Sweep 表格、Terminal Settings/Fixed Bias、Target/Strategy/Limits/Page Var/Associate Spec 重构为唯一原生 UI；若 DKDS Unit 不足，扩展 DKTS Unit adapter/派生 Core Unit，而不是删改 FS-Pro 信息架构。
- 开发节奏：先完成一整个 UI 阶段，再统一运行 Node/SDK 测试、构建一次 `DKTS-Core-Same-Source-Preview`、执行四种视口真实截图检查；本阶段不触发 EXE/APK 编译，不推送 GitHub，不创建分支，不修改 DKDS 上游。
- 尚未验收：本日志记录的是本阶段计划与文档修订，不代表 UI 已完成；需在代码修改和真实 Core 渲染后更新结果。


## 2026-11-17 · V0.3.27 a207 · 七标签 UI 与 DKTS 派生 Unit 阶段验收

### 已完成的代码与文档
- 以完整 `V0.3.26 a206` ZIP 为可写基线；基线 SHA-256 `642e60a9cb24924ad42ed3c92b1d769be961c588efa5fce71cc5b379d8738601`。DKDS 3.72.3 固定 SHA `20f056851a61d2144e9524c3ed568628d4b8557c` 只读。
- 将 Page Editor 实现为独立七标签 `Info / Sweep / Target / Strategy / Limits / Page Var / Associate Spec`；Info 内容只在 Info 标签中显示。
- Xsweep/Psweep 使用 `# / Start (V) / Stop (V) / Step (V) / Range (A) / Speed / 操作` 七列，扫描端口和重复次数放在各自标题栏；Psweep 未启用时保留启用入口和固定偏置说明。
- Terminal 只显示 Source/Drain/Gate 三个映射；None/GNDU 不进入测量参数行和 Target 通道。Terminal Settings、Fixed Bias 分离。
- 编辑器和四个独立 PlotView 使用同一 Core 工作区并列布局；返回绘图区时扩展绘图区。
- **未完成项**：`web/fspro-workbench/` 与 `integrations/dkds-native/plugin.js` 当前仍分别实现 Web DOM renderer 和 Core Unit renderer；虽然七标签、字段顺序与域模型已对齐，但尚未抽取完全共享的 UI renderer/DOM/CSS。不得把本阶段称为 same-renderer 或像素级完成。
- 新增 `tools/patch-dkts-derived-units.cjs`：只对派生 DKDS Core 副本扩展 FS-Pro Tabs、Field 和 Layout Unit variant/recipe；DKDS 上游字节不修改。
- 已把用户原话及“Unit 不满足则扩展 Unit、阶段完成后统一验证、不做小改动频繁编译、不在 UI 阶段构建 EXE/APK”写入需求台账、`AGENTS.md`、UI 架构和视觉基线文档。
- 修正了 SDK 对插件直接设置 textarea 控件 `min-height` 的拒绝：控件几何移至 DKTS 派生 Core 的 FS-Pro Field Unit theme，插件只声明领域结构。

### 统一验证
- `npm test`：**224/224 通过**。
- 派生 Core 插件目录 validator：**12 个插件通过**。
- SDK `dkds-plugin.js validate`：首次发现插件 CSS 直接设置 textarea `min-height`，已移至 DKTS 派生 Field Unit theme；修正后需重新运行并记录最终结果。
- 同源预览已从当前源码和固定 DKDS SHA 重新生成；health、Core index、Core CSS、D3、generated plugin index 与 DKTS 插件脚本 HTTP 检查：200。`PREVIEW-MANIFEST.json` 中源码树 SHA-256 与当前源码树重新计算值一致。
- 当前环境的系统 Chromium headless 截图进程挂起，未产出 V0.3.27 四视口截图；因此本轮**不宣称真实视觉截图验收通过或像素级复刻完成**。需要在可用 Chromium/Electron 宿主重新执行 1591×900、1280×800、744×600、390×844 截图叠加。

### 交付边界
- 本地源码身份 `V0.3.27 a207`，原生插件 `0.8.14`，Android legacy `versionCode 36`；a207 是暂存编号，不是正式 Release 编号。
- 未编译 EXE/APK，未推送 GitHub，未创建分支，未修改 DKDS 上游。
- 真实 4200A 输出仍受 KXCI Rev F 手册与硬件验收门禁约束。


## 2026-11-17 · V0.3.28 a208 · FS-Pro 工作区与可安装 Unit 插件

- 实施 R-20261117-002。以 a207 源码 ZIP 为工作基线，继续固定只读 DKDS 3.72.3（20f056851a61d2144e9524c3ed568628d4b8557c）。读取核对的 GitHub main 为 c8ce9172aeeee942a09cf0c75b69356185c7f624。
- 线上 FS-Pro 的工程绘图区与 Page 编辑器互斥。DKTS 恢复该流程，保留四个已挂载的 PlotView，进入 Page 时独占工作区。增加 Project 工具条、面包屑、常驻两列测试库，保留 Device/Routine/Page 数据结构。
- 七个编辑标签使用标准 DKDS Tabs Unit 的逐项 onClick。扫描表头与输入行使用一致的列定义，端口与重复次数按横排显示。窄屏按容器宽度改用有标签的行内字段。工具和表单继续使用标准 Unit。
- 删除派生 Core 的 Unit 注册和事件补丁。独立插件通过固定 SDK 校验和运行时合同测试。DKTS 分发的 FS-Pro 外观由 DKTS 派生宿主 Theme 层提供，安装到标准 DKDS 使用宿主主题。现场通过 DKDS 导入插件的操作仍待验收。
- 公开同源预览用真实 DKTS Core 派生宿主。HTTPS 入口 https://4174-agq6fanpizxnfznur35ehkm4ye.instabox.tech/ 无需账号或令牌；仅开放浏览器资产，60 分钟和 256 MiB 应用响应预算。会话为 Free。原生连接需要配置用户自己的地址和预期序列号；空白配置处于离线状态。测量协议和实际输出未启用。
- 云端 Node 223/223，通过原生插件和宿主 mock、DKDS SDK validate 和 test-runtime。外部 Chromium 1591×900、1280×800、744×600、390×844 通过七标签、导航、编辑器/图窗互斥与横向溢出检查，资源响应及 JS 错误均为空。相同分辨率附线上范本、真实截图、overlay 和 diff。四个图窗已保留，参考版的默认规划波形、顶部宿主样式和逐像素一致性未验收。Windows Electron、Android 与真实仪器仍待实测。
- 未推送 main，未创建分支，未编译 Windows EXE 或 Android APK。a208 为源码暂存编号，插件版本 0.8.15。



## 2026-11-17 · V0.3.29 a209 · 中英切换和页面批注修整

- 依据 R-20261117-003，以 a208 完整源码 ZIP 开发。GitHub main 核对基线 c8ce9172aeeee942a09cf0c75b69356185c7f624；固定只读 DKDS 20f056851a61d2144e9524c3ed568628d4b8557c。
- 在标准 DKDS 4200A 工作区的次级命令区注册中英按钮。默认简体中文，Core 插件设置保存偏好。切换保留当前页面、标签、编辑内容及图窗状态。390px 使用项目工具条的同一命令作为窄屏入口。宿主系统文案和工程数据归原有来源。
- 编辑器用单行标题，统一操作组间距，保存集中在 Core 顶栏。端子选择按 S/D/G 显示白字填充，扫描段删除控件居中。Info 等配置保留七标签并调整表单宽度和留白。
- 工程导航使用节点对齐、缩进与引导线，修正流程增多后列表压缩。流程与页面支持右键和更多按钮。流程菜单可回到绘图区和新增测试，页面菜单可编辑、进入信息或确认删除。
- 界面注明扫描段指定量程优先，选择沿用端子时按端子量程模式，电流保护单独校验。参考现有网页及概伦公开的 LabExpress 资料；原厂完整编辑器画面与各字段尚待逐项复核。
- 云端 Node 223/223，原生插件/宿主 mock 和 SDK validate/test-runtime 均通过。独立插件 0.8.16。公开同源预览继续由 Free 工作区承担，服务限制 60 分钟和 256 MiB。验收截图与浏览器报告随本次交付。
- 真正的 Windows Electron、Android 和仪器验收仍待进行。无 GitHub 推送或安装包编译。



## 2026-11-17 · V0.3.30 a210 · LabExpress 编辑分层和逐测试执行

- 实施 R-20261117-004，以完整 a209 ZIP 为工作基线。GitHub main 只读核对为 c8ce9172aeeee942a09cf0c75b69356185c7f624，DKDS 固定只读 SHA 为 20f056851a61d2144e9524c3ed568628d4b8557c。
- 结构证据：历史原厂手册的工程归档 FSPro_Rebuild_Baseline.md 和 Issue #20 保存了主标签、输入设置与下部三栏。用户提供的工程树图作为树形布局依据。当前本地和免费沙盒未找到中文 106 页 PDF 本体，无法验证手册截图像素、未支持字段或完整操作逐项一致。
- 顶部仅保留 4200A 所属语言命令；移除项目工具栏重复入口、侧栏重复绘图区入口和编辑页校验／执行／返回按钮。标题、导航行垂直居中，端子映射靠标题右侧。扁平下拉显示 SMU 名称，独立端子名标记沿用白字填充。
- 扫描页复原三主标签、输入设置内的 X/P 行、固定偏置、限值／变量／关联规格和最下方端子量程与保护。分段默认显示 Auto，量程与保护规则仍由既有计划验证。
- 每个测试右侧的执行按钮使用标准 DKDS 对话框选择次数。运行前校验次数、扫描草稿、计划与仪器可用性。非法扫描段保留输入、标注原因并可从执行入口定位。次数用于该次执行的独立计划；真实输出仍由实际模块、安全门禁和显式确认控制。
- Node 223/223、SDK validate/test-runtime 与 native mock 通过。公开页面继续使用原 HTTPS 地址，Free 沙盒 60 分钟及 256 MiB 响应上限。交付实际 Chromium 截图、完整源码、同源预览和独立插件 0.8.17。Windows Electron、Android 与真实仪器尚待验收。



## 2026-11-17 · V0.3.31 a211 · 工程树、端子及扫描联动

- R-20261117-005。以完整 a210 源码 ZIP 开始。依据本地 LabExpress 中文原厂手册印刷第 4、14–15 页（PDF 第 8、18–19 页）核对工程层级、扫描/目标/策略、输入设置与下方参数。手册留在本机。
- 工程树直接显示全部器件及各自的流程和测试；移除独立「测试工程」行。流程菜单保存独立循环次数；单页执行次数使用已有流程。整套流程编排未接入。
- 工程导航与绘图区标题在桌面与控件严格同高。主标签组使用平面样式；用 DKDS 原生悬浮提示呈现说明；规格使用单一选择字段。增大模板区上方间距。
- 端子映射保留在标题右侧，扫描角色选择已映射且可用的逻辑端子。端子名统一强调，SMU 文本沿用平面 Unit。扫描终止值变更后自动接续后续起点，并修正非零步进符号。精确终点、点数、限值和运行门禁保持校验。
- 文件：原生插件 model、渲染和布局，DKTS 派生主题，插件/发布身份与回归测试。只读 DKDS 固定提交 20f056851a61d2144e9524c3ed568628d4b8557c。开发期间查得 DKTS GitHub main 为 355e515fad7fdfbb03b10d2270b308543fc175ba；本轮未推送。
- npm 223/223、原生模型和宿主契约通过；DKDS SDK 插件及运行时验证通过。真实 Chromium 公共同源预览覆盖 1621×747、1280×800、744×600、390×844。桌面验证标题同高、悬浮提示、重复保存、分段联动及追加器件/流程后原测试可访问。四尺寸验证页面与离线执行门禁。
- 交付完整源码 ZIP、同源预览 ZIP、独立插件与校验清单。InstaBox 使用现有免费机器，预览限制 60 分钟与 256 MiB。未编译 EXE/APK；真实 4200A、原生 Windows/Android 宿主展示及整套流程执行尚未实装验收。

## 2026-11-17 / 4200A 参考资料恢复与私有归档（资料整理，不构建应用）
- 需求：R-20261117-001。仅 DKTS；保持唯一 `main`，不修改 DKDS，不创建分支；恢复可找回的 V2/V3/V5/V6、连接交接资料及用户上传的 LabExpress 手册。
- 已从 Library 找回：V2 PDF/DOCX、V3 PDF/DOCX、V5 PDF/DOCX、V6 UI 规范 PDF、V6 UI 实施 DOCX、4200 control.docx、OPPO Pad Mini/DKDS 连接交接 Markdown；本轮另收到 LabExpress 中文用户手册 2022.01（106 页）。
- 在 `docs/reference/4200a/` 新增来源目录、资料状态和 DKTS 自有文档的可检索文本摘录。LabExpress 原厂手册具有版权限制，仅进入私有交付 ZIP，不公开上传 PDF 或全文。官方 Tektronix 页面已核实 KXCI Rev F（4200A-KXCI-907-01F，2026-10-09）与 PMU Rev D（4200A-PMU-900-01D，2026-10-22）；两份 PDF 本身未下载，不作为已纳入文件。
- 未找回：`FSPro_4200A_Agent_Dev_Pack_V5.zip`、`DKTS_FSPro_V6_full_retry.zip`、`keithley-main.zip`。不以重建内容冒充原件。官方 KXCI 示例仓库链接已记录。
- 本轮不修改应用代码/版本，不运行 Windows/Android 最终构建，不执行真实 4200A 输出或测量。GitHub 参考资料 commit SHA 与私有 ZIP 的最终文件清单、SHA-256 将在后续交付记录中补齐。


## 2026-11-17 / 4200A 参考资料归档交付核验
- GitHub 资料恢复提交：[`0887ffb5124a72cff7ebca33f0bc63ed516ed124`](https://github.com/davidkane0526/DK-Test-Studio/commit/0887ffb5124a72cff7ebca33f0bc63ed516ed124)，直接提交到唯一 `main`；分支检查结果仅有 `main`。新增 9 个参考资料文件并更新用户需求/开发日志；未修改 DKDS，未改应用代码/版本，未触发应用构建。
- 私有交付包：`DKTS-4200A-Reference-Bundle-2026-11-17.zip`；27 个文件；13,782,750 bytes；ZIP 完整性检查 PASS；SHA-256 `f8b37d42220e68a186827a3cc02fa687bf88551549094f6357c1206cb6ed9349`。
- 私有 ZIP 含用户上传的 106 页 LabExpress 手册及找回的 V2/V3/V5/V6 PDF/DOCX、连接交接 Markdown、4200 控制笔记和检索文本。原厂 LabExpress 手册未公开上传到 GitHub；GitHub 仅保存书目/版权说明和 DKTS 自有规范的文本摘录。
- 尚缺原始 V5 Agent Dev Pack ZIP、V6 完整 ZIP、`keithley-main.zip`、官方 KXCI Rev F PDF、官方 PMU Rev D PDF；没有伪造或重建这些原件。
- 本 ZIP 是 4200A 参考资料包，不是完整 DKTS 应用源代码包，也不是 Windows/Android 安装包。

## 2026-11-17 · V0.3.32 a212 · 量程、工作区界面和 GitHub 交接

- R-20261117-006。a211 源码 ZIP 作为编辑基线，保留 GitHub 父提交 355e515 的参考资料及资源。
- 收紧工程导航缩进，参考端移入输入设置标题右侧，端子颜色统一。固定偏置同行，端子量程标题对齐。目标与策略表单减少重复，连接菜单使用单轮廓，执行对话框使用红色确认。
- 量程来自已核验的实装通道，按型号、前放和电压档逐段筛选。离线仅提供 Auto，显式保留旧值。目标沿用端子或扫描段设置，对遗留独立目标档位给出校验提示。
- 新增 docs/HANDOFF.md，继续复用现有 Free InstaBox。正式工件和源码归档由同一 GitHub SHA 的 Actions 生成。真实 4200A 输出仍受生产门禁限制，未进行实机测量。

- 224 项 Node 测试通过，独立插件与宿主契约通过，DKDS SDK 验证、运行时及 64 个布局用例通过。Chromium 在 1621×747 和 390×844 实测布局、端子颜色、离线档位及执行对话框。
- 统一 Release 自动附同 SHA 完整源码和独立 DKDS 插件，资产校验覆盖 EXE、APK、能力数据库和新增文件。Actions 构建结果和正式编号以 GitHub 该 SHA 的运行记录为准。

## 2026-11-18 · V0.3.33 a213 · 浏览器批注、跨电脑交接、正式发布

- 需求 R-20261118-001、R-20261118-002。基于 DKTS `main` 的 `c6d7187d9f323cdcfc1d1a48a3ad194c417bdd5b`，继续使用同一免费 InstaBox `box-fe583e` 和 Node.js 22。原生插件 0.8.20，DKDS 上游仍固定为只读 `20f056851a61d2144e9524c3ed568628d4b8557c`。
- 参数页：扫描端子下拉收窄、输入设置划分扫描与可编辑字段的视觉层级。端子量程的首行为 SMU 与字段名，次行为电极与输入。工程导航标题左对齐，保留高亮执行入口和设置／数据图切换。
- 工程：顶栏共享物理端口映射，原测试保留自身参数。旧项目以迁移时的当前测试作为共享映射，并归档其他测试原映射。启动连接使用保存的地址与序列号，连接后识别 SMU／PMU。手动端口扫描在活动测量期间禁用。离线四个 SMU 仅供规划，PMU 识别与映射未启用 PMU 输出。
- 绘图：流程和单项测试各自保存图窗选择；单击测试显示数据图与历史，双击进入参数。历史读取 DKDS Data Center 的真实记录并可放入指定图窗。无测试 ID 的旧数据保留在总览。结构对照使用归档中引用 LabExpress 2022.01 原厂手册 PDF 第 23–27 页的 Frame、叠图和 Data Viewer 资料。本实例未找到原厂 PDF，原图对照待补。
- 预览：Node 全量 224 项、插件与宿主契约、DKDS SDK 校验与运行时通过。InstaBox Chromium 1651×871、1280×800、744×600、390×844 验证端口宽度、量程两行、导航、图窗与设置往返、顶部按钮和历史区域。目标图窗分配和范围隔离通过宿主测试。
- Windows 启动验收修正：上一 SHA 的 Electron 已加载正确插件和四个图窗，等待超时由启动阶段仍要求旧的七标签编辑器、端子区和侧栏宽度所致。启动时验收现行数据页和共享端口，进入设置后再检查三个主标签及端子字段。正式 EXE、固定签名 APK 和 Release 以本轮标记提交对应的 Actions 为准，实机测量及升级回退仍待验收。

## 2026-11-18 · V0.3.34 a214 · 批注复核、保持特性和脉冲扫描

- 需求 R-20261118-003。起点为 GitHub `main` 的 `06a40a66a48d74d32bf61b79bd24a0cfe2eeb276` 和 [V0.3.33 a198](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-v0.3.33-a198)。仍使用原免费 InstaBox `box-fe583e` 和固定只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`。
- 工程导航设置／数据图改成有提示的图标，移除页内重复返回键，可双击重命名器件。顶栏次级命令统一间距，共享端口以竖线分组。历史浏览按测试、时间、状态和行数呈现，图窗选项按工程、流程和测试范围生成；V–t 曲线只使用真实时间列和电压列。
- 保持特性增加偏置阶段、读出时间轴、线性／对数取点与 SMU 电流保护。脉冲扫描增加基线／幅值扫描、平顶、周期、边沿、测量窗口与 PMU 采样预算。两种方案由 `model.js` 统一校验和保存，保留原有生产执行门禁。
- [4200A 能力与时序界面](TIMING_AND_4200A_UI.md) 记录了已实现界面、实装模块约束、待增交互及时间表、Measure Event、硬件同步和采样回传的接续顺序。LabExpress 参考库内 V6 转录。原厂截图、KXCI Rev F 和 PMU Rev D 正文差异及真实 4200A 行为仍待核验。
- Node 224/224 通过，独立插件、宿主契约、DKDS SDK 校验与运行时通过。InstaBox Chromium 在 1651×871、1280×800、744×600 和 390×844 验证两种参数页、保存后重入、非法读出窗提示、图标切换和无横向溢出，宽屏同时验证器件双击重命名和端口分隔。包和统一 Release 以本轮同 SHA 的 Actions 为准。

## 2026-11-18 · V0.3.35 a215 · 独立 DC 测试参数页

- 需求 R-20261118-004。使用现有 Free InstaBox，源码基线 V0.3.34 a214 与 GitHub main 99015c7e7efe4827cc31a25aa6aec68f747226af 一致。DKDS 3.72.3 继续固定只读 20f056851a61d2144e9524c3ed568628d4b8557c。
- 核对 LabExpress 2022.01 印刷第 14–16、34–36 页，Keithley 4200A-SMU-900-01A 第 5 节、KXCI 4200A-KXCI-907-01E 第 5 节。新类型使用 DKDS Unit，并按 D、G、S、已分配 B 排列；第一行是源模式、信号产生法及参数，第二行用 Ref 和扫描角色。Ref Node、参考值及 Outputs 同组。扫描页底部依次是限值、变量、关联规格；Target 有公式、Plot、Page Var、Quote Var；Strategy 可选全局、局部积分和延迟设置。DC 的 B 端映射仅保存在该测试内。原 I–V 数据模型、编辑器和执行路径通过回归检查。
- 扫描支持 Constant、Linear Step、Linear Points、Log Points、List、Generator；按角色提供选项。偏置表达式支持四则运算、页面变量、scale()，Generator 另识别 getx()/getp()。DC 保存时检查参考关系、角色、源输出规划范围及测量输出。Target 公式和 Plot 绑定保存为配置。真实目标公式求值、仪器执行、KXCI Rev F 正文对照和实机验收待接入或验证。
- Node 224/224、独立插件模型及 Core 宿主契约通过；DKDS SDK 1.19 validate、test-runtime、64 个 test-layout 用例通过。Chromium 同源 Core 1651×930、1280×800、744×600、390×844 检查分行、Ref、方法切换、跨标签保存、重开和原 I–V 编辑器，桌面和窄屏均检查 B 映射，窄屏经端口弹层设置。首轮 SDK 检查发现插件 CSS 持有边框与背景，已移到 DKTS Core 主题后通过。验收截图与源码和预览 ZIP 同批交付。
- 发布身份 V0.3.35 a215（开发暂存），原生插件 0.8.22。GitHub 未推送，未编译 EXE/APK。提供完整源码 ZIP、同源预览 ZIP、DKDS 插件和 SHA-256 清单。

## 2026-11-18 · GitHub Pages 批注入口与主线同步

- R-20261118-005，以 a215 的 GitHub 提交 `fa8a8c585610170ec39e043c5c3f11a8a0142ffe` 为基线。每轮修改验证后同步唯一的 main，直接使用该提交的源码归档接续开发。
- `core-pages.yml` 使用固定只读 DKDS Core 和同一 SHA 的 DKTS 插件生成静态网页，部署到现有 GitHub Pages 的 `/core/`。根地址继续提供旧 Demo，其原手动工作流保留离线产物。发布目录只复制浏览器资产，以 `/core/preview.json` 记录部署 SHA。
- Node 224/224 全部通过。Chromium 按 GitHub 项目子目录验证旧 Demo 根入口、Core 入口、DC 编辑器与 Ref 控件。验证部署目录排除原生宿主、测试和仓库元数据。线上部署以同 SHA 的 Core Web Preview Actions 结果为准。
- 此轮交付为网页部署流程与文档，应用版本维持 V0.3.35。Windows/Android 构建仍需明确最终构建授权，真实仪器与原生端安装验收留给对应测试轮次。

## 2026-11-18 · V0.3.36 a216 · 九条 DC 网页批注

- R-20261118-006，基线为 GitHub main 8ef823bc08701f0d33c178ebc8acdf8809d36f6e。修改 DKTS 的项目模型、Core 插件及布局。新建项目和流程自带 I–V 扫描和 DC 测试；已有项目保留已有测试与参数。新 DC 默认漏极 D 为 Linear Step / Xsweep，栅极 G 为 Constant / Condition。
- 顶部将测试类型、Ref Node、Ref (V)、Outputs 放在同一组。器件、极性、组别和名称退出参数页，新测试名称仍可在工程菜单编辑。保留旧数据的表达式极性语义。
- 核对 LabExpress 2022.01 第 14、33、35–36 页和 4200A SMU 用户手册第 3 节。DC 优化加速与逐点拥有独立选项。逐点显示分段量程、首点保持、超限与扫描方向。离线量程为 Auto，实装 SMU 核验后才列出适用档位。当前交付支持编辑、校验和保存，实机执行与 Target 公式求值待接入。
- 缩窄 Ref，SMU 与端子同排，隐藏角色文字并使模式及角色下拉对齐。为 DC 底部的变量面板覆盖其旧的内容对齐规则，使并排三栏同高。顶栏使用「端口」和统一字体。
- Node 224/224、插件及宿主契约、DKDS SDK validate/test-runtime/test-layout（64 项）通过。Chromium 验证 1621×747、1280×800、744×600、390×844 的默认测试、端子行、顶部顺序、预设切换和保存，无横向溢出。发布固定同源预览与同 SHA 源码归档；最终安装包留待发布授权。\

## 2026-11-18 · V0.3.37 a217 · 图窗、DC 扫描段与时间扫描

- R-20261118-007。基线为 GitHub main `fb29d4402a9e92ac69722a2c4682123e4246aa37`。沿用 Free InstaBox `box-fe583e` 和只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`，DKTS 插件升级至 0.8.24。
- `integrations/dkds-native/plugin.js` 与 DKTS 主题同步修改工程导航、工具栏、四宫格和 DC 页。四宫格使用 Core 网格的等高行，桌面下历史数据仍可见。DC 参考参数移到策略标签右侧。端子、模式和逐段参数分列，每个端子统一设置方法，新增时只扩展逐段参数。旧项目的混合方法可读，应用前须显式选择共享方法。
- `model.js` 与插件接入 Time Xsweep、分段偏置、独立切换和采样步长、循环、Measure Event 与离线校验。依据库内 LabExpress 2022.01 结构转录，原厂截图与真实 4200A 时序仍待核验。实机执行接口留待固件与同步能力验证。
- Node 224/224、独立插件和 Core 宿主契约、DKDS SDK 校验与运行时通过。InstaBox Chromium 覆盖 1651×871、1280×800、744×600 和 390×844，验证图窗等高与完整高度、历史区、DC 分段和导航、时序编辑与参数检查。固定网页及完整源码 ZIP 使用本轮 main 的同一提交。

## 2026-11-18 · V0.3.38 a218 · DC 参数对齐和 IVT 编辑区

- R-20261118-008。以 GitHub main `78f8ff6e3bb0a8d48723b41a170ddbe2f767bcb0` 接续。沿用 Free InstaBox `box-fe583e` 和只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`，DKTS 插件为 0.8.25。
- `integrations/dkds-native/ui-shell.css` 和 DKTS 派生主题使顶部测试类型、Ref 与端子行使用同一列宽。两道分隔线及 Outputs 和段输入的右缘对齐。窄屏按组换行，使用水平分隔。调整端子身份显示、方法组留白和分段按钮中心。顶栏连接、端口、语言使用 DKDS secondary 按钮，实测高度 34 px，圆角 7 px。
- 核对概伦公开资料第 2 页的 IVT 波形，结合仓库 V5、V6 转录的手册第 42–43 页独立 Table Input 和第 61–66 页 FastIV 测量事件。新增独立时间电压表和单循环计划时序预览，编辑后同步更新偏置阶跃、读出窗口和校验结果。该环境没有手册原 PDF，待对完整原界面验证，4200A 时序执行待实机核对。 [概伦 FS-Pro 公开资料](https://www.primarius-tech.com/uploads/20230307/EN_FS-Pro.pdf)
- Node 224/224、插件与宿主契约、DKDS SDK 校验、运行时、64 个布局用例通过。Chromium 覆盖 1651×871、1280×800、1150×720、1024×768、744×600 和 390×844，验证 DC 对齐及分段、宽窄重排和时序预览对参数编辑的联动。网页和源码归档以同一 main SHA 部署。

## 2026-11-18 · V0.3.39 a219 · DC 边距和 DKDS 明暗主题

- R-20261118-009。基线为 GitHub main `aa2322d7ea977b4e0b65960a52cb087c1b097b03`，沿用 Free InstaBox `box-fe583e` 和只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`，插件版本 0.8.26。
- DC 顶部与正文的滚动槽改为双侧保留。在验收浏览器中，参数卡片原左 12 px、右 22 px，修改后等宽 20 px。参考与扫描角色共用子网格行。桌面参考框由约 96 px 调到 110 px，标签间隔 12 px，端子标记、端子名和物理资源同排。标题改为「类型」，输入设置标题阴影随主题切换。
- 修正自定义背景、文字和分隔线对 DKDS 公开主题变量的引用。时间扫描画布订阅主题修订，随亮暗模式与主题配置重绘。仪器控制和原生安装包未在本轮验收。
- Node 224/224、独立插件、宿主契约与 DKDS SDK 的校验、运行时及 64 个布局用例通过。Chromium 验证 1651×871、1280×800、744×600、390×844 的明暗切换和几何，覆盖有无纵向滚动的情况。桌面另核对 DK Data Studio、Thin Glass 和 Aurora Pop 三种主题的明暗背景，并验证默认主题下的时间扫描预览重绘。网页和完整源码归档使用同一 main SHA。

## 2026-11-23 · V0.3.39 统一 Core 发布

- R-20261123-001。GitHub 最近发布的版本为 V0.3.34 a199。以已验证的 GitHub main `cb247cc35e00b8a634bee5a8edcbdd7bb2da534f` 为发布基线，更新发布记录并触发统一 Core 工作流。
- 基线的 Node 224/224、插件、SDK 和浏览器验证见 a219 记录。Windows 和 Android 产物由本次工作流生成，4200A 实机测量仍待验收。

## 2026-11-24 · V0.3.40 a220 · 网页显示、面板手柄与时序设置

- R-20261124-001。以 GitHub main `ba60a4630fbd7fb838d9762b4d0f3f1385351fef` 为基线。上一版最终构建已作为 V0.3.39 a206 预发行。同源网页采用 a219 开发编号。本轮 DKTS Core 插件为 0.8.27。
- DKTS 派生局域网服务规范化 `/app/`，并在既有配对规则下提供 Core 主题和平台脚本及品牌资源。浏览器预览保留真实的 Web 宿主识别。连接、端口扫描和语言采用同一组共享 DKDS 工具栏 Unit，窄屏用「映射」区分工程端口映射。
- 工程导航宽度、测试模板高度和历史数据高度采用 DKDS SplitPane；支持拖动和保存偏好。PlotGroup 的四宫格保持 2×2，窄图窗的标题与操作由 Unit 响应式换行。
- Time Xsweep 增加单周期与重复、可编辑的终止时间、切换段数和单周期采样点。终止时间与最后一行时长双向联动。脉冲设置包含基本和高级分区，旧方案中的测量起止值迁移为延迟和时长。Auto 使用可用平顶窗口估算采样预算，固件行为和实际输出待仪器验收。
- Node 224/224、原生插件模型与宿主契约、SDK 1.19 验证／运行时／64 项布局通过。同源 Chromium 覆盖 1651、1280、744、390、320 px，检查主题、三处拖动、窄屏图窗标题和菜单、时序保存及旧参数兼容。配对局域网测试将主题脚本从 404 修复为 200，桌面和窄屏页面资源加载正常。移动布局用 Chromium 触摸环境验证。Windows/Android 新安装包和 4200A 实机待验收。

## 2026-11-24 · V0.3.41 a221 · 顶栏与仪器时序复核

- R-20261124-002。基线为已部署的 DKTS main `f590d06cedd73b1b35882900a8db03a6c1b52ed8`。插件 0.8.28，DKDS 只读基线仍为 `20f056851a61d2144e9524c3ed568628d4b8557c`。
- DKDS 上下文溢出暂存的旧 TOP 入口曾跨导航重绘残留。DKTS 派生构建在重绘前只清理旧入口。桌面复用 Host Toolbar contribution 的 quiet 主题变体，移动壳通过同组 Activity Action 获得连接、端口和语言命令。窄屏 Web 顶栏分行保留这三个命令，320 px 实测可见。工程工具行只承载其工程操作和端口映射。
- 三处分隔线的轨道为 5–6 px，手柄缩到 24 px，触摸保留更大的命中区。导航最小宽 240 px，名称单行，长名称可悬停查看。测试模板支持收起到标题和恢复原高度，高度和折叠偏好均可回读。
- 取得 Tektronix KXCI Rev F 和 PMU Rev D 原厂 PDF。Time Xsweep 计划采样步长添加下拉预设，SMU 积分采用仪器默认和 PLC 三档。PMU 采样率按窗口和通道点数筛选，脉冲设置校核硬件和接口时序，连接后按实装 PMU/RPM 限定电流档。未映射的旧脉冲设置显示为只读。
- Node 224/224、插件模型和宿主契约、SDK 校验、运行时及 64 项布局检查通过。Chromium 在旧版强制重现上下文溢出后出现四个 4200A 入口，新版同样重绘和窄宽切换均仅一个。检查 320–1440 px、主题、240 px 导航下限、折叠回读、移动 Action 投影、时序预设保存和非法脉冲周期拒绝。原生安装及实装卡、固件和硬件时序待验证。源码和同源浏览器工件由同一源码树生成。

## 2026-11-24 · V0.3.42 a222 · DC、历史数据和工程树网页批注

- R-20261124-003。以部署过的 GitHub main `794b5f33a8384acf0cca07a3e9bbe2eac3cb8637` 为基线，DKTS 原生插件 0.8.29，沿用只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`。
- DKTS 派生主题使用 DKDS 前景和表面颜色给 DC 端子身份列生成中性底色。历史卡片改用 DKDS fill Panel，滚动范围移到卡片正文，表头与图窗边缘对齐，分隔距离从 6 px 增至 13 px。显示图窗菜单使用 DKDS quiet Action，记录数与标题之间留 6 px。
- Chromium 在 1387×758、导航宽 240 px 下测得，导航与绘图区标题行同步上移 4 px，测试名到设置齿轮、设置齿轮到运行图标的实际留白分别缩小 29.3% 和 10.2%，按钮命中区尺寸相同。默认主题、Aurora Pop 明暗和 Thin Glass 亮色检查了 DC 底色、文字对比、历史面板；390 px 验证了抽屉内文字单行和 2×2 图窗。
- Node 224/224；插件模型、宿主契约和官方 DKDS SDK 校验、运行时及 64 项布局用例通过。宿主测试覆盖历史图窗操作的无选中禁用、选中启用并绑定采集记录。核对「+ 规格」创建当前器件下的具名记录、关联当前测试并打开扫描页，当前模型保存名称和关联，尚无自动合格判定。完整源 ZIP、同源浏览器预览 ZIP 和 Chromium 截图随本轮交付。原生安装及 4200A 实机不在本轮网页验收范围内。

## 2026-11-24 · V0.3.42 主线同步与统一构建

- R-20261124-004。用户授权推送和编译本轮 V0.3.42，并明确后续每轮均应验证、同步 GitHub main、核对同 SHA 的 Core Pages 并给出地址。Windows 和 Android 编译沿用明确授权门禁。
- 发布提交继承本地已验收改动 `91eb5c2e54d866b4465b0b04accadb9349539e46`，只补交付规则与发布记录。参照上一节 Node 224/224、DKDS SDK 三项检查与实际 Chromium 验收。以本次 Actions、Pages `preview.json` 与 Release `PROVENANCE.txt` 分别核对编译产物与网页源码。4200A 实机验收单独进行。

## 2026-11-24 · V0.3.43 a223 · 参数即时校验及时间扫描

- R-20261124-005。基线为已发布的 GitHub main `d330d14088678fc0016ff61073dcc21cf096c9d3`，DKTS 原生插件 0.8.30，沿用只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`。
- `tools/dkts-fspro-unit-theme.css` 将 DC 端子列由中性深灰改为面板标题色与正文表面各半，主题渐变端点的透明度也减半。参数页共享同一层级的类型、参考、Outputs。桌面合并进现有参数区头部，手机保留抽屉入口。时间扫描参考为 GND，Outputs 从测量事件读取。
- `integrations/dkds-native/plugin.js` 移除 DC、时间、保持及脉冲编辑器的「应用参数」。输入触发本地校验，正确的方案自动保存，错误字段标记并灰显工程树运行按钮。执行入口重新检查当前方案。各工程恢复时清除临时编辑错误；不会覆盖上次有效方案。手机科学计数键盘在参数区上方且避开状态栏。
- `integrations/dkds-native/model.js` 增加时间扫描源模式及独立的电压／电流存储，迁移保留旧偏置。时间偏置表是各段持续时间的编辑入口，终止时间为合计。Linear Step 用下拉呈现。参照用户 FS-Pro 样例与库内 LabExpress 2022.01 第 42–43 页的转录，切换步数等于单周期时长除以 Switching Step，采样步长和测量事件单独计算。Tektronix 安装和维护手册确认 SMU 可输出 V 或 I。连接后进一步用已核验的实装 SMU 上限检查，时间扫描硬件执行仍待核验。
- Node 224/224、原生插件与宿主契约、DKDS SDK 校验、运行时和 64 个布局用例通过。Chromium 在 1387×758、390×844 检查即时校验、运行按钮、自动保存、V/A 值隔离、手机键盘。桌面核对 DKDS 默认亮色、Aurora Pop 明暗及 Thin Glass 亮色。交付同 SHA 源码 ZIP 和 Core Pages，原生编译及 4200A 实机执行未纳入本轮网页验收。

## 2026-11-24 · V0.3.44 a224 · DC 扫描页标题对齐

- R-20261124-006。基线 GitHub main `095b40a603725a135882240f08c0ac9e9146090b`，沿用只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`。
- DKTS 派生主题 `tools/dkts-fspro-unit-theme.css` 只调整 DC 扫描页底部同排的三个 DKDS Panel 标题。原限值约 34.6 px，带新增按钮的变量、关联规格为 41 px。设定共同的 35 px 最小高度与 4 px 竖向内距，按钮保留 26 px 高度。该主题层超出插件 CSS-only 原位热更新白名单，递增应用版本，插件 0.8.30 沿用。
- Node 224/224、原生插件与宿主契约、DKDS SDK 校验、运行时、64 项布局检查通过。Chromium 在 1387×758 Aurora Pop 暗色及 1280×800 默认亮色下验证三处边缘对齐，390×844 验证堆叠等高、新增变量和关联规格可点击。交付同一提交的 Core Pages 预览与完整源码 ZIP。原生安装包和实机执行未纳入此次网页调整。

## 2026-11-24 · V0.3.44 统一 Core 发布

- R-20261124-007。用户授权编译已上线的 V0.3.44。发布源码继承已验收的 `d43c9b0199518c55076028077e54c56858613fb0`，本次提交只涉及统一构建分类、测试和交付记录。
- 日常网页先行推送，最终授权提交可以只有文档。统一工作流仍只执行显式标记的 main 提交，前端已同步、最终提交仅有交付记录时也会编译完整包。保留同一推送含 CSS 白名单改动时的热更新判定。
- Node 225/225，包括先推网页再授权构建的分类回归验证。已在上一节验证同一界面。以同 SHA 的 Actions、Pages `preview.json` 和 Release `PROVENANCE.txt` 对照发布结果。4200A 实机验收单独进行。

## 2026-11-24 · V0.3.45 a225 · 共享 TCP 会话与 4200A 自动核验

- R-20261124-008。以 V0.3.44 a212 发布提交 `59dd86f417e6f6c5f0d8b3d2b32c9ee47fec5a68` 为基线。DKTS 插件 0.8.31，沿用只读 DKDS `20f056851a61d2144e9524c3ed568628d4b8557c`。
- 原通信面板的裸 TCP 会话和 DKTS 验证会话互不相知。DKTS 暂存构建给通用通信面板增加本地会话能力及排他接管。顶部与底部复用同一条连接并同步断开，接管期间通用字节发送不可用。DKDS 上游及通用 TCP 传输实现均未改写。
- 顶部首次连接只填仪器地址，KXCI 默认 1225，网卡由系统自动选择。借用底部已有的默认端口或已知端点自动进行 KXCI 身份及模块核验。其他端口可用顶部显式验证。识别失败时保留仍可用的底部原始会话。普通设置留存已核验地址与序列号，重连核对身份，空闲时只读复核。仪器执行门禁、模块额定值、输出互锁与安全关断不变。
- Node 227/227、原生插件与宿主契约、DKDS SDK 校验、运行时和 64 个布局用例通过。Chromium 通过模拟局域网 TCP 网关验证两入口共用单 socket、自动读取身份与实装模块、序列号变化阻断、掉线、上下断开和重启持久化。普通 TCP 端口保持原始通信，显式验证错误设备时恢复通用模式。公开 Pages 与完整源码 ZIP 同 SHA 同步。安装包编译和真实 4200A 验证仍待另行进行。

## 2026-11-24 · V0.3.45 统一 Core 发布

- R-20261124-009。用户授权编译 V0.3.45。以已验收的 `a4a82f27cb54348dc13e0869edbc5f3e44fa29ce` 为源码基线，发布提交只补本次交付记录。
- 继承 Node 227/227、DKDS SDK 校验及浏览器模拟网关验收。使用现有最终授权触发规则生成同一提交的 Windows Portable、固定签名 Android APK、源码和 Pages。分别核对 Actions、Pages `preview.json`、发布 `PROVENANCE.txt` 与 SHA-256。真实 4200A 验收单独进行。


## 2026-11-24 · DC/I–T 基础执行适配（待审查）

- R-20261124-010。基线 49f952903020ccff7d69239be449f8cf98a78579。接通 DC 逐点电压源（Linear Step、Linear Points、List）与固定偏置 I–T 单事件主机计时，明确不支持 Optimized、Log、Generator、电流源、B 端、多段时间和多目标。IT1/2/3 映射；采样超窗停止，保留原始读数，不声称多样本平均。NUL 帧、ACK、错误查询及最近 256 条收发跟踪。Rev E 第 2/4/5 节；Rev F 无法读取，保持生产门禁。
- 执行 7 个适配函数独立断言（模型替身）。未运行全量 Node、SDK、TCP 回归或实机测试。未移动 main，未合并、编译；版本待获批准后统一递增。


## 2026-11-24 · KXCI 帧接收与状态检查（第二次待审查提交）

- 延续 c06ec851。固定 DKDS 上游仍为 20f056851；只在 DKTS stage 副本加入 Windows/Android 可选 NUL 帧接收，完整帧立即返回，不再强制等待 30/120 ms idle。半帧、同块额外字节、超时失败，不改变普通 TCP 模式。KXCI 身份、模块、测量请求携带 responseTerminator:nul，解析端再次验证帧。
- Rev E 第 2-10、3-3/4、4-2/3、4-6、5-39/40、5-45：启动前 SP 检查 Busy，EM 1,0 仅本会话切换 4200A 命令集，US/BC 后检查语法错误位，失败时取详细错误；每次关闭输出后复核 SP；未尝试输出的运行不冒充已关断，亦不关闭外部测试。GET 无错误返回格式未获实机确认；记录未知格式而非猜测。Rev F 官网当前 403，旧档案记录曾取到但未保存 PDF。生产输出门禁保持关闭。
- 实际运行 7 项基于固定上游完整源码的补丁锚点/结构断言；补充真实 TCP loopback 测试文件，尚未执行全量 Node、Kotlin 或实机验收。未合并、未移动 main、未编译。版本暂留 V0.3.45，待获授权合入后统一递增。


## 2026-11-24 · TCP 回环实测与 SMU 执行顺序复核（待审查）

- 将固定 DKDS 20f0568 的 Desktop exchange 函数原样取出，使用 363a5f8 的实际补丁函数，在 Node.js 22 独立 TCP loopback 环境实测：8/8 通过。旧路径 ACK 146.82 ms，新 NUL 路径 1.70 ms；分段响应跨 20 ms idle、重复帧、半帧超时、EOF、通用 TCP、空 NUL 帧和错误请求均通过。此处只测试提取的 exchange 函数，不代表完整 Electron 或 Android 工程通过。未连接真实仪器。
- 每次 DV/RI/RG 后立即查 SP，避免一次错误后继续输出其他端口；DV 改变后重新设置所选量程。默认积分显式 IT2，防止继承上一次 IT1/IT3。补充实际 DC 与 I–T 模型接入模拟仪器、Busy 不干扰外部测试及语法错误停止的集成回归用例。完整仓库无法拉取到本地（DNS 失败），新增集成用例尚未运行。Rev F 仍未恢复，生产输出门禁未解除。未合并、未编译、未创建分支。


## 2026-11-24 · 4200A 原生 System Mode 执行草案（R-20261124-011）

- 根据用户上传 Rev F 原件第 5-7/10/20–30/34/45–49/54–57 页，实现 Optimized DC 与单段固定偏置 I–T 原生任务：一次配置 DE/CH/SS/VR1 或 VL/VP/VC/ST/EC/SM/LI/MD；ME1 启动；SP 只用于状态查询，RD 有界预览，DO 最终列对齐及仪器时间戳。每周期单独 ME1。DC 线性 VAR1/VAR2 及单轴列表；固定偏置 I–T 用 WT/IN/NR。IN 是读数后等待，平均窗口非独立多次平均，不能保证原计划绝对周期或总时间，执行确认必须明确。点数 4096、VAR1 1024、VAR2 32、LI 6 依据手册。纯数字状态 unknown，不虚构 N；RD 时间戳零不冒充已采，最终 DO 可接受实际 0。原始设定值与实测列分开，真实输出仍需现场确认。加入现有 DKDS PlotView 的临时预览曲线，不建立历史伪数据。
- 关闭未使用的实际 KCon SMU/VM/VS 默认通道，ST1 自动 standby，EC1 限流退出，停止 ME4 后核对 Busy 并逐通道 CH 关闭。原生指令内部使用本次已校验任务的精确白名单。修复 SMU 数字最大 12 字符。未删除旧用户模式。Rev F 子集已核对；生产输出门禁仍未解除，不能称真实仪器可运行。独立执行实际编译/解析/模拟任务函数 11 项断言通过；未完成实际项目集成和真实 TCP/仪器、UI、Android 验收。未合并、未编译、不动 main 或 DKDS 上游。


## 2026-11-24 · 原生任务边界与旧时序兼容补充（review only）

- 新建 Time 使用 Native Fixed Bias：明确 IN 是读数后等待（含 0），WT/NR 由仪器执行；旧 Linear Step Plan 保留原语义，不自动将绝对采样间隔重解释为 IN。原生模式隐藏无硬件语义的平均窗口与规划步长；时间图仅示意偏置，最终用实际仪器时间戳。DC Optimized 的共享 Delay 只配置 DT，不凭空再添加 VAR2 独立延迟。4096 单次点数、32 VAR2、1024 VR 等手册限制独立于显示刷新。
- 处理 DO 列的空单元、末尾分隔符，保存已确认 RD 前缀作为中断原始数据；预览按循环和外层扫描分组，避免污染 DKDS 曲线缓存。新增集成 mock 更新及回归用例（本会话未实际运行完整仓库）。
- 将已核对的 SMU System Mode 子集的文档门禁与其他执行模式分离：仅此草案允许进入现有实际模块型号、额定值、互锁、独占租约、用户现场确认后的受控调试路径；不授权实际部署，不声明真实硬件已验收。其他旧模式和未核验高级功能门禁维持。未合并、未编译；完整 Node/SDK/Android 和实机必须在合入/发布前或受控调试版本中验收。


## 2026-11-24 · 实际源码级模拟集成验证

- 直接从 615d7f9 Git 树读取 8 个实际模块（hardware-capabilities、kxci-protocol、identity-core、measurement-plan、kxci-measurement、model、measurement-data、measurement-runtime），在独立 JS 运行环境装载原始源码，以模拟 KXCI TCP capability、DKDS DataTable/Artifact facade 和计时服务完成两种实际页面模型的完整调用链。20/20 断言通过。两种测试均通过实际模块识别、Scoped System Mode 预检，分别发送一次 ME1，RD 预览、DO V/I/仪器时间戳、Data Center canonical publish、CH 关断；没有 DV/TI 逐点输出。Time 测试 IN=0。此为真实源码的模拟集成，不是实机测试或完整 Node/SDK/Electron/Kotlin 构建。
- 补充零时间戳尾部截断和中间缺口拒绝逻辑，保留限流及真正的零值；对最终提交中的实际解析函数另执行 5 项断言通过。更新集成 mock 的第二 SMU 原始列和 scoped gate 回归。GitHub main 不变；无分支、合并、构建、发布。PDF 原件未上传至仓库。


## 2026-11-25 · 独立端口与 RPM 接线公共能力（待审查）

- Rev F 4-5、4-18、7-17、7-24、7-34、7-72：新增独立 PMU 双通道目录、systeminfo 查询和模块/附件校准日期展示；KCon 接线确认按仪器序列号、模块/附件标识绑定，拒绝重复 SMU、缺少 RPM、签名过期；不冒充物理接线或继电器状态可自动读取。保持 FS-Pro 原布局、共享端口映射，旧 PMU 卡级选项标为未检测到，不自动映射。接线保存不触发硬件切换。
- System Mode DC/固定偏置时间测试在 ME1 前检查 PMU 空闲，关闭对应 PMU 输出，ZE 后按已确认 RPM 路径切换 SMU；结束后关断 SMU、ZE，再恢复 Pulse。内部白名单限定任务指令。PMU 原生执行器和 AC/连接补偿的实际操作尚未实现。保留现有额定值和安全门禁；不得称实体继电器已读回确认。无合并/编译/发布，DKDS 上游不变。

- 本会话实际执行 13 项源码独立断言：端口目录、双路/单路、错误与更换设备后的失效、系统信息、指令顺序、双 RPM 模拟执行、PMU Busy 不触发输出；另对五个修改 JS 文件进行语法解析。未执行完整 UI/SDK、真实仪器或全量回归。

- 保持工程共享端口逻辑：Pulse 页面根据一次确认的 SMU↔RPM 接线自动解析为对应 PMU1-1/1-2，DC/Time 原 SMU 映射不变；显式 PMU 通道优先，旧卡级带独立 CH 值兼容。此为脉冲规划，不等于已实现脉冲输出。修复通用 PMURPM 返回的双 RPM 识别（以实际附件记录为准），接线配置必须具有真实附件序列号。将测试确认、时间参数标签改为测试语义而非 KXCI 指令名称。实际执行 7/7 条别名及附件身份检查，5 个修改 JS 文件通过语法解析。


## 2026-11-25 · DC 源模式与扫描方式扩展（待审查）

- 依据 Rev F 5-10、5-20–25，Optimized DC 使用 CH 电流源模式、IC/IR/IP/IL，保留独立电流设定值及电压保护，实装 SMU 额定值、功率包络及高压互锁校验；电流源固定电压档未接入。Log Points 按用户设定点数预生成列表，不改变仪器自主执行模式；支持单轴，非线性嵌套仍待核验。允许已映射 SMU 的多个 Outputs，实际仍回收全部活动通道 V/I，Target 自定义图轴/公式尚未实现。原始数据增加设定/实测电流列，UI 确认对话框不混淆电流和电压。
- 直接加载修改后的实际 model/plan/runtime/runner/capabilities/data，执行 11 项编译及数据单位断言；含 IR/IC/IP/IL、对数点数、中功率 SMU 越限、限压互锁。未执行实体仪器、完整 UI、宿主或全量回归。不合并、不编译。

- DC Strategy 复用原位置：Local Setting 用 Fast/Normal/Quiet 对应 IT1/IT2/IT3（Rev F 5-47），既有秒数作为 legacy 值保存，不静默换算；原生首点保持 HT 可配置；RS7 内部指定完整数据分辨率，不额外增加数字位数控件。RI/RV 仅证实立即选档，不冒充原生全程固定量程。实际源码 10 条断言通过，覆盖默认电压扫描、三档速度、Hold、旧值拒绝、原生电流任务模拟执行/数据单位、单 ME1；4 个修改 JS 模块语法解析通过。未运行完整 UI/真实仪器。


## 2026-11-25 · PMU 单通道原生任务（review only）
Rev F 7-7–10、7-14–26、7-31–39：单通道脉冲列/幅值扫描、Spot Mean 高电平、完整波形编译与执行。相对幅值转换绝对峰值；基线多点扫不静默改变语义。PMU 自主执行，完成关断后 128 点索引分块读取，保存 V/I/T/S 及实际电极；PMU Busy 拒绝、中止及输出关闭。连接管理、原生执行器、数据入库及 Pulse 预检接入。真实输出门禁关闭；多通道、同步 SMU、部分波形窗口、校准补偿未完成。实际源码 14 项断言和 6 文件语法检查；未全量回归、UI、实体仪器、编译或合并。

- PMU Data Center 原始列与历史 I–V/I–t/V–t 曲线适配，按脉冲实际通道保存，拒绝混合通道、不会冒充 transfer 或漏极列；保留现有 SMU 图。实际源码 9 项断言通过，使用 mock DKDS facade 而非宿主/真实 UI。运行前确认明确其他 SMU 输出关闭；真实 PMU 输出仍禁止。


## 2026-11-25 · 双通道 PMU / Pulse Xsweep-Psweep

- Rev F 7-28、7-37–38：在既有 Pulse Sweep 中增加可选 Psweep 端子（默认 None），支持独立幅值、基线、负载、电流档、电压档及边沿/窗口，周期、采样率、burst 全局共用。主通道 SWEEP、外层 STEP，单次 INIT/EXECUTE；独立采样预算和双通道机箱功耗。当前仅双路 Spot Mean；不假设波形同步索引、未实现多点基线或任意多通道。所有输出关闭后回收各通道，分别发布原始表，保留每通道原始点序与任务接收顺序。源代码 15 项断言、六 JS 文件语法解析；模拟两通道各12条，检查重复资源、共享周期、停止及原始表。真实输出门禁仍关闭；UI未渲染、宿主全量测试与真实仪器均未完成。

- 双通道异常回收修正：单通道实际点数不匹配不丢弃另一通道，保留已收原始记录并标记 partial，整体任务 failed；每通道关断失败独立处理，所有可用通道仍尝试关断。UI 主副端子互斥，旧卡级端口可独立选通道，状态文案不再限定 SMU。6 项实际源码断言通过（包括模拟 10+12 条记录及输出关断失败）。未进行实机/完整UI测试。


## 2026-11-25 · Segment Arb 单序列原生编译

- Rev F 7-41–61：Pulse 增加可选 Custom sequence，默认原有扫描不变。独立时序段起止电压、持续时间、测量窗口、重复次数、固定量程；3–2048 段，10 ns 分辨率，10 V 最短 20 ns、40 V 最短 50 ns；TIME 首数组 40 s，TIME:ADD 文档 1 s，分开处理；数组按128项分块，精确小数时间，不静默舍入。支持单序列硬件重复至 1e12、纯写入（无测量不造数据）、同一采集模式的可选测量段。确认 RPM、负载、功耗、实装量程；复用 PMU 原生启动/停止/分块读取/数据中心。当前单端子、单序列，不支持多序列列表/双通道/混合测量模式/HEOR 切换；Spot Mean 的 SARB 明确字段返回仍需 V1.14 实机核验，真实输出禁用。界面未实际渲染。15项真实源码断言（含原生循环、写入、时间网格、连续性、128项追加、采样边界），五 JS 语法解析。未合并/编译/发布。

- 修复测试方式切换：使用持久化 testMode 区分普通扫描与自定义时序，保留非活动模式的序列及 Psweep 参数，兼容初版 arb 配置；SARB 单独输出许可（默认关闭）；原始表增加 pulseProgram，区分脉冲扫描和任意时序。9 项源码断言（状态切换、普通编译、旧值兼容、原始来源、独立输出门禁）通过，六 JS 文件语法解析。未做实际 UI 验收。


## 2026-11-25 · Segment Arb 多序列组合
Rev F 7-59–61：保留单序列旧工程，新增有序序列列表，每个块独立循环；先定义全部序列再发列表（64对/批追加），只触发一次硬件执行。检查序列之间/内部连续性、单通道总段数、512序列、累计采样容量；精确 BigInt tick 总时长字符串。Pulse 自定义时序页面复用段编辑器、增加序列选择/增删，不改变主布局。12项实际源码断言通过，含写100次/等待/读5次、65序列追加、累计容量与旧工程；尚无实机/UI 渲染。未开放真实输出、未编译/合并。

- 双通道 Segment Arb 原生编译：各通道独立序列列表、循环、采样窗口、采集模式和量程，共用采样率；精确 tick 总时长一致才允许组任务，不自动填充等待；统一 INIT/EXECUTE，独立关断、回收和实际通道标记。可选第二端子及编辑端子选择沿用时序段编辑器。10项实际源码断言通过（包括 10 ns 时长不匹配、纯写入第二通道、双路数据）。同步物理精度、混合采集模式及完整 UI 未实机验收，输出许可仍关闭。


## 2026-11-25 · P0 基础扫描与采样
- DC Forward/Reverse 按原厂 VL/IL 列表执行，转折点仅测一次，单轴 4096 点限制，逐点模式亦可使用同一扫描序列；Optimized 嵌套双向仍不声称支持。原有 Strategy 控件用于两模式。
- Native Fixed Bias 支持 1–6 个不同测量信号，共用 WT/IN/NR，新增/删除信号，公共时间只编辑一次；保留全活动通道的原始 V/I。当前仍需要漏极 SMU、单段电压偏置。独立时钟、多段、电流偏置待完成。
- RD 预览显式不可用不打断最终 DO 回收；停止时 RD 前缀标记 partial，不冒充最终数据。9 项实际源码断言、4 个文件语法检查通过，未实机/UI/编译。用户要求优先 P0、暂缓派生模板已记录。

- P0 逐点原始数据：依据 Rev F 5-41/42，增加 TV 触发 ID 映射与严格返回解析，设定电压和实测电压分列；部分 TV 回读失败仍保存实际 TI 数据并标记 partial。逐点时钟明确为主机经过时间，不冒充仪器时间戳。SMU5–8 返回字母约定仍需旧固件实测，User Mode 真实输出门禁维持关闭。7项源码断言和3文件语法检查通过；未运行全套测试、UI或实体仪器。

- DC Target X/Y 直接映射实测列，新增页面专属 Target 图窗（沿用已有绘图引擎/图窗菜单），自动识别电压/电流源横轴，显式自定义信号可用，历史和实时同一映射，缺列不回退、空值不造零；轴单位与当前信号同步。公式/H/P 仍须留空且执行前提示，不冒充支持。8 项源码断言与 4 文件语法检查；TV 模拟回读 fixture 已更新，但未运行整个 Node 测试套件、UI 实际渲染或实机。

- Native Fixed Bias Time 现支持混合固定电压/电流源，每个电流源显式独立限压，映射 IC；当前电压测量自动档，原有电压源限流/档位语义不变。电流偏置列与原始电压读数区分，实际模块功率和互锁校验复用 DC。8项实际源码断言及3文件语法检查通过；多段/独立事件仍未执行，UI/实机未验收。

- Segment Arb 波形预览：使用同一时序校验器的精确 tick，按当前端子/序列单次循环绘制电压及采样窗口，不展开 1e12 次循环，也不冒充实测图；沿用已有 canvas 与主题/ResizeObserver 生命周期。修复旧双通道时序段编辑函数 current 变量遮蔽导致的编辑/新增异常。6 项源码断言，2文件语法检查；实际 UI 渲染尚未验收。

- P0 DC Generator：Rev F 5-10/13/14/18 的 VAR1'、RT、FS、CM 原生线性同步输出，安全解析仿射表达式（变量、scale()、getx()），不 eval；实际生成电平经 SMU 功率/保护/互锁检查，确认窗口含 Generator 峰值。当前只核验电压线性 Xsweep；任意非线性/getp()/列表/双向组合明确拒绝，不静默转换。9 项源码断言、5 文件语法检查，未实机验收。

- P0 Pulse：Rev F 7-33 原生多点基线扫描（固定绝对峰值），旧单点相对幅值保留语义，多点旧方案须明确峰值；检查全基线/峰值的负载及电压跨度。7-16 主通道固定/最低自动/Auto 电流量程，7-36 波形前后采样比例及完整采样预算。第二通道仍固定/Auto，双路波形和外层基线尚未开放。9 项源码断言及4文件语法检查；无实机验收。

- P0 通用 Routine 原生顺序联合任务：执行前整流程预检及逐阶段许可、同一独占租约、全部阶段按工程顺序/流程循环执行；原生任务之间关断，失败/取消不继续；每阶段独立原始表、流程循环/阶段/全局点序及原本 PMU 通道元数据。现有 Routine 菜单加入执行/停止入口，不建派生页面。明确不保证跨阶段偏置连续或同步。9项源码模拟断言、4文件语法检查，含 SMU+PMU 两轮、关断失败禁止下一任务及实际 PMU 门禁。未实机/UI/全套回归。

- DC B 端接入原生 Optimized，完整四端资源互斥、实际模块能力与功耗校验、B 源与目标原始值。原厂 LI 最多六个测量函数：三活动 SMU 全部 V/I；四活动 SMU 优先保留漏极 V/I、各活动源保护相关读数及用户 Outputs/Target X/Y，超六项明确拒绝，未采集的列留空。逐点 B 及 Time B 未开放。8项源码断言、4 文件语法检查，未实机。

- P0 Time 增加 Native Bias List：每段独立偏置及读数数量、共同稳定等待 DT（不是准确采样周期）、每点实测信号与仪器时间戳，保留旧绝对时间计划不静默转换。Rev F 5-14/21 主/从列表（VL/IL，最大 4096 点），检查全部各端电平、保护与互锁；数据保留 timeSegment，预览按点序而非伪时间。单变动端原生列表，多个变动端生成主从列表但单独门禁关闭，待实机验收。独立事件时钟仍未实现。10项实际源码断言和7文件语法检查，未渲染/实机/全量回归。

### P0 Target 与曲线分组
- 接入 `set name=expression` 的逐点数学子集、别名及 X/Y 表达式，原始数据不修改；依赖信号参与采集校验。历史和实时绘图使用同一解析器，缺失/非有限结果不画点。H 第二输出轴、P 筛选、向量函数及派生 CSV 尚未验收。
- 历史曲线按实际 cycle/pPoint/pRepeat/xRepeat 分组，避免跨循环连线。完成 14 项源码断言；未进行整包构建或真实仪器测试。

- P0 Pulse Psweep: Rev F 7-29 native STEP:PULSE:BASE, independent absolute peak and range policy. Rev F 7-31/33 permits equal point counts for multi-channel sweeps; waveform mode compiles paired same-length sweeps or a companion train, never a waveform STEP:PULSE:BASE. Shared acquisition clock parameters, independent timings and raw channels. 10 assertions passed in source harness; existing PMU output gate remains closed until controlled hardware acceptance.
- P0 Generator: safe AST evaluation of nonlinear scalar functions and getx()/getp() using precomputed native master/subordinate VL/IL lists; affine linear VAR1' preserved. Nested scan flattened P-major, actual rows retain original X/P point index and planned P value. Limit checks on every generated output. 4096-point native list boundary, multi-channel output gate retained. 10 source assertions.
- P0 Target：H 表达式参与采集依赖检查，保留独立 Target H 图窗及完整计算导出；当前 DKDS ScientificPlot 单 Y 轴限制，不修改 DKDS，不声称同图双 Y 轴。P 输入采用逗号分隔设定值（不是按实测噪声值筛选），应用到实时/历史/计算导出，原始表不变。9 源码断言。

### P0: PMU live buffered acquisition
Rev F §7-7–7-9: COUNT? and DATA:GET permit in-progress, non-destructive reading. Per-channel cursors, bounded live drain, short reads, final drain after outputs off; cancellation aborts before output-off/final reads; ambiguous EXECUTE ACK never reads stale buffers. 19 source-harness assertions; no live instrument acceptance or safety gate change.


## 2026-11-26 · P0 Target 向量计算接入（恢复分支）
- 基线 a707b2d，完整 b7530e1 已恢复；仅 recovery/p0-20261125 开发，不修改 main/DKDS、不编译。依据 LabExpress §8.3.2.1–4 将既有 Target AST 扩展为 linsweep/linrange/logsweep/range、sum、正反一至三阶差分和累积梯形积分；Generator 不开放向量函数。按实际循环、Psweep、重复、通道及序号连续性分组；不跨缺失点/重复自变量或方向拐点求导。向量结果须与实际组长度一致，原始数据不修改。沿用 P 筛选、H 独立图窗及派生 CSV。
- 历史图通过 Data Center 有界连续分块读取完整记录后再计算和降采样；250000 行为当前 JS 计算预算而非仪器限制。短读或缺列不以抽稀点计算，已知失败/停止采集不进入向量计算；实时预览不计算全组函数。尚未实现 linefit、vth、查询和其他原厂算法及同窗双轴。
- 实际修改后的 model 运行 18 项源码断言通过（依赖、导数、积分、分组、缺失、广播、完整历史和短读、标量回归），model/plugin 语法解析通过；新增 Node 回归测试文件。完整仓库 DNS 不通，未执行 npm test / SDK / UI / 4200A 实机。

## 2026-11-26 · P0 恢复分支验证与合并

- R-20261126-001。以 GitHub `main` 的 `3ad5589` 和恢复分支头 `d989ff2` 为父提交，保留恢复提交历史，并同步复核和修复。
- 原生 SMU System Mode 使用角色到通道的映射。仅在 PMU 任务中建立脉冲通道白名单，修复原生 DC 与固定偏置 Time 在发送 ME1 前异常退出的问题。同步修正原生插件、宿主、帧补丁、Target 曲线、分支治理的测试断言和夹具。保留已移除的无条件分支删除工作流的现状。
- Node 271/271 通过，含真实本机 TCP 回环和固定 DKDS Android 模板检查。原生插件、模拟宿主、固定 DKDS 暂存更新器契约及官方 DKDS SDK 校验通过。GitHub Pages 和源码 ZIP 使用这次合并提交生成。
- 此次未运行真实 4200A、Windows Portable 或 Android APK 验收。受控 SMU 调试条件与其他测量模式的现场许可继续按现有协议策略判断。

## 2026-11-26 · V0.3.46 统一 Core 发布

- R-20261126-002。发布基线为已经过合并验证的 GitHub `main` 提交 `de55eacb9b9196226a95d4c0f96361d8c518a12d`。本轮将完整应用版本从 V0.3.45 提升至 V0.3.46，原生插件从 0.8.31 提升至 0.8.32。正式构建号以本次提交的同 SHA `ui-update.yml` 为准。
- Node 271/271 通过，含 TCP 回环帧校验。通过原生插件与宿主契约、固定 DKDS 更新器契约、官方 SDK 验证及独立插件打包。
- 最终授权提交由统一 GitHub Actions 编译 Windows Portable 和 Android APK，校验固定签名并发布到同一个 Release。以同一 SHA 核对 Pages、源码归档和 Release 的 `PROVENANCE.txt` 与 `SHA256SUMS.txt`。真实 4200A 测量和用户设备的覆盖安装仍需现场验收。

## 2026-11-26 · V0.3.47 时间扫描网页批注整改

- R-20261126-003，基线 `6087b66`。固定偏置的首次读数前等待、读数后等待与每周期点数在扫描页编辑，目标页只选择采集信号。偏置预览以采样点序显示，实测时长取仪器时间戳。保留线性计划独立事件及偏置列表的分段点数。
- 4200A 顶栏「端口」右侧增加工程级 SMU 积分档。DC 的 Global Setting 及继承设置的原生 Time 编译到相应 IT1/IT2/IT3。原有局部档位保留。Time 的 Ref Node 限于 GND 和已接地端子。新工程与新增流程默认 DC，新增菜单隐藏旧 I–V 模板，载入旧项目仍保留页面 ID、既有方案和历史归属。
- Node 271/271、原生插件/模拟宿主及固定 DKDS SDK 验证通过。Chromium 在 1387×758 和 390×844 检查固定偏置点数、目标信号、参考节点和积分入口。交付同 SHA Core Pages 与源码 ZIP。真实仪器执行仍待验收。

## 2026-11-26 · a219 积分浮层和线性步进整理

- R-20261126-004，基线 `a42210e`。4200A 顶栏按钮缩为「积分」，继续用 DKDS Popover 锚定在按钮下方，DKTS 浮层使用宿主的全局浮层层级。
- 线性步进移除顶部重复的只读终止时间，保持偏置表各段持续时间为单周期总时长的来源。预览横轴、切换步数、计划采样点仍实时更新。
- Node 271/271，原生插件及宿主契约通过。Chromium 在 1387×758 和 390×844 验证浮层位于按钮下方且选择器通过命中测试。线性步进两段 1 s 和 2 s 时，实际绘制横轴终点 3 s，0.1 s 切换步长得 30 步，0.01 s 计划采样步长得 300 点。交付同 SHA Core Pages 和源码 ZIP。

## 2026-11-26 · a220 积分面板文案

- R-20261126-005，基线 `7b69e4b`。缩短顶栏积分面板文案，只保留积分耗时与噪声说明。答复区分原生偏置列表的各段点数、每点稳定等待及实际时间戳，与按持续时间和事件定义的线性步进离线计划。
- Node 271/271、宿主契约、DKDS SDK 与 Chromium 桌面和窄屏通过。交付同 SHA Core Pages 与源码 ZIP。

## 2026-11-26 · V0.3.48 4200A 分段偏置脉冲

- R-20261126-006，基线 `534728d`。新增「分段脉冲」模板和「分段偏置」模式。每行设置电压、保持时间和可选测量窗口。相邻偏置变化时插入单独计时的过渡段，序列首尾为 0 V。时序图显示一次循环和测量窗口，方案汇总包含过渡和重复。原有脉冲扫描与任意波形参数随项目保存。
- 原生 DKTS 插件 0.8.34，开发编号 a221。硬件能力、预览和 KXCI Segment Arb 编译共用同一份按仪器时钟表示的计划。实际 Chromium 发现旧模块查找遗漏插件 ID，已修正并用符合宿主接口的回归夹具复验。
- Node 272/272、原生插件与宿主契约、固定 DKDS SDK 和同源构建通过。在 Chromium 1387、744、390 px 验证模板、新增和删除时序段、测量窗口校验、重复次数、模式间参数保留和布局。TCP 模拟验证逐段时间、平均窗口、一次设备触发、流式暂未读到数据、输出关闭以及保留仪器返回的原始时间戳。
- 交付同 SHA Core 网页和源码 ZIP。开发环境未连接真实 4200A。按 R-20261116-005 保留 PMU 实际输出门禁，等待受控实机验收。本轮为网页和源码交付。

## 2026-11-26 · V0.3.49 统一时间扫描及 PMU 采样步长

- R-20261126-007，基线 `40ee41f`。新工程、设备和流程默认包含 DC 测试、时间扫描。将分段脉冲放入「时间扫描 → 方式 → 分段脉冲 · PMU」。旧独立页面保持 ID、自定义名称、手动过渡和采集数据归属。SMU 时间模式与 PMU 分段模式独立保留各自设置。
- 原生插件 0.8.35，暂定开发编号 a222。新分段方案默认按 PMU/RPM、量程、偏置和采集配置自动计算每次过渡，与 KXCI 创建时序及预览共用校验。保留手动过渡。目标页可编辑采样步长，按倒数转换为 KXCI 整数采样率并验证窗口及容量。SMU 固定偏置仍用读数后等待，线性步进保留计划采样网格。
- Node 273/273，原生插件、Core 宿主及同源构建通过。模拟 TCP 验证时间页面使用 PMU 原生编译，自动过渡、采样指令、测量窗口、停止输出与原始时间戳一致；模拟硬件库存核对 RPM 的预览和编译时序。Chromium 在 1387、744、390 px 检查默认流程、模式切换及保存、过渡与采样换算、参数编辑和布局。
- 交付同 SHA 的 Core 预览与源码 ZIP。未连接真实仪器，按既有门禁等待 4225-PMU/RPM 受控实机验收。

## 2026-11-26 · V0.3.50 时间扫描控件对齐与采样频率

- R-20261126-008，基线 `9a13e0d`。固定偏置采样点数旁加入圆形问号，关键提示使用宿主浮层，移除 PMU 输入区、线性偏置表、目标和预览中的常驻说明。保留校验、采集状态和实机输出状态。固定偏置和循环次数的控件基线对齐。
- 线性步进和 PMU 的「扫描」均可输入采样步长和频率，双向更新并复用原有采样校验。PMU 设置合并到一个面板，桌面宽度一行 8 项。分段偏置表各段的测量窗口固定在相同列，未测量段禁用窗口控件，切换后保留原参数。窄屏空间不足时同一组字段按相同顺序排列。
- 原生插件 0.8.36，暂定开发编号 a223。Node 273/273、原生插件和模拟宿主通过。真实 Chromium 在 1387、744、390 px 验证 hover、浮层弹出时字段位置、问号大小及相对标签位置、设置布局、测量切换前后列坐标，以及采样频率双向换算和模式记忆。
- 交付同 SHA Core 网页与源码 ZIP。本轮验证界面和方案，未连接物理 4200A，PMU 实机输出仍待验收。

## 2026-11-26 · V0.3.51 统一 SMU 时间偏置和 PMU 上栏

- R-20261126-009，基线 `d695b24`。「时间偏置 · SMU」单入口和同一张表处理单段和多段偏置。新增第二段保留首段点数并进入列表，删回单段恢复固定偏置等待参数。既有列表按原设置打开。固定偏置 WT/IN/NR 与列表 DT/逐段点数仍按各自 KXCI 路径执行。时间页使用准确的单周期标题。
- PMU 根据表内峰值和负载选满足输出能力的最低电压档，未填负载时显示规划值，实际编译仍要求负载和匹配的电流档。预览、校验和编译共用档位。手动过渡仅显示一个可编辑时长，自动值与方式都在上栏右侧。采样步长和频率共用一项输入，由标题旁圆形切换图标切换。问号与切换统一使用反色填充和内阴影。PMU 表头、边界和增删按钮与 SMU 样式对齐。
- 原生插件 0.8.37，暂定开发编号 a224。Node 273/273，原生插件与模拟宿主通过。PMU 模拟验证负载变化时的档位、同一时序和越限拒绝。Chromium 在 1387、744、390 px 验证 SMU 增减行、计时和点数恢复、提示图标、采样切换、自动选档、手动/自动过渡的同位显示及响应式排布。
- 交付同 SHA Core 网页及源码 ZIP。PMU 实机输出仍需受控验收。

## 2026-11-26 · V0.3.52 SMU 等待示意与时间轴

- R-20261126-010，基线 `3fb80e1`。时间扫描的问号和切换共用 14 px 圆形控件，9 px 符号居中，标签同一水平线。背景用浅灰叠底，取消重阴影。修复 PMU 段表底部与新增按钮之间的灰色分隔线。
- SMU 固定偏置 WT/IN 和列表 DT 在字段旁有悬浮波形示意，显示当次设定等待值及每次积分、读出的位置。偏置图在点号和估算时间之间切换，估算只累计等待，保持测量记录中的实机时间戳。点号从 1 开始，表中显示含首末的范围。按目标信号画每个对应端子的读数标记，并与图例、端子徽标共用规定色。
- 原生插件 0.8.38，暂定开发编号 a225。Node 274/274、原生插件和模拟宿主通过。覆盖单段和多段点号、估算时间、零等待。Chromium 在 1387、744、390 px 验证横轴、精确端子色、图标居中和灰线、悬浮示意及表格范围。
- 交付同 SHA Core 网页与源码 ZIP。未连接物理 4200A，实际读数仍用仪器时间戳，PMU 输出仍待受控实机验收。

## 2026-11-26 · V0.3.53 Core 计划图窗与用户模板

- R-20261126-011，基线 `b941506`。SMU 等待移到时间偏置表旁，保持 WT/IN/DT 原语义和仪器时标。SMU 与 PMU 预览用 DKDS Core PlotView 和 ScientificPlot，显示、数据、位置和文件菜单接上相应操作。计划 CSV 走 Core CSV 序列化，实测图窗仍由当前测试与真实历史记录驱动。
- PMU 上栏右侧编辑循环次数，自动电压档移到策略。估计负载提示区分已知阻值范围、负载线假设和仪器运行前校核。时间页面的错误放到方案校验，字段保留错误标记。计划问号复用 Core 定位与视口限制。Pulse I–V 编译路径已存在，真实输出按既有受控验收策略。
- 工程树右键可批量复制、另存模板。新测试紧邻原测试下方，复制流程紧邻原流程。流程设置提供上移与下移后应用，顺序用于显示与执行。模板库通过宿主设置持久保存，三个组独立折叠。模板记录配置，使用时重新分配 ID 与所在工程约束。
- Node 275/275、原生插件和模拟宿主、同源构建通过。Chromium 在 1387、744、390 px 检查图窗菜单、轴切换、实测历史未改变、右侧提示、校验位置及批量复制和排序。实际下载 CSV 核对三行，以刷新验证两个用户模板都保留。
- 原生插件 0.8.39，开发编号 a226。交付同 SHA Core 网页和源码 ZIP。本轮未连接物理仪器。

## 2026-11-28 · KXCI Rev F 指令核对与门禁文档更正

- R-20261128-001，基线 `cf66ba0`。依据用户上传的 4200A-KXCI-907-01F（2026 年 9 月）第 2–5 节，逐条核对 `kxci-measurement.js`、`kxci-protocol.js` 生成的 SMU 指令。US/DV/TI/TV、EM/BC/IT/RS/EC/RG、DE/CH、VR/VP/VL/VC/IC/ST/RT/FS/CM、DT/HT、SM/DM/LI/WT/IN/NR、MD/ME、RD/DO、RP 的语法、参数顺序与取值范围一致。
- 核对发现代码中 System Mode 已经可以输出（`allowSystemModeOutput=true`），而 README 与架构文档仍写「生产输出由 allowInstrumentOutput=false 禁止」。按用户决定保留许可，只更正上述三份文档。未修改任何代码、开关或测试。
- 待批准修复（未实施）：(1) DO 时间戳名用 `V<n>T`，RD 用 `CH<n>T`，Rev F 5-45/5-56 示例为 `CH1T`；(2) 停止/收尾仅在用 RPM 时发送 `SS`+`ZE`，Rev F 未说明 ME4 后自动待机；(3) `*IDN?` 解析与 Rev F 4-4 的 `KEITHLEY INSTRUMENTS,MODEL nnnn,...` 格式不同；(4) RI 1 A 档 Rev F 未列出；(5) 注释仍引用 Rev E。
- 待实机确认：TI/TV 响应是否含空格、SP 返回文本格式、HiSLIP 与原始 TCP 1225、无错误时 `:ERROR:LAST:GET` 返回。PMU/PGU（第 7 节）与 CVU（第 6 节）未在本次范围。
- 仅文档变更，未运行测试，未连接物理 4200A，未构建预览或 ZIP。

## 2026-11-28 · 审阅叠加 PR 并整理主线（R-20261128-006）

- [#26](https://github.com/davidkane0526/DK-Test-Studio/pull/26)，原提交 `86617df`。集成图窗空状态、手机单列、模板对齐、GNDU 限值占位、只读样式、DC 窄屏布局和偏置图卡填充。Core Empty State 保持原生文字样式，模板展开标记移到右边。涉及 `plugin.js`、`ui-shell.css` 和宿主测试。
- [#24](https://github.com/davidkane0526/DK-Test-Studio/pull/24)，原分支 `afdcc95`。选取 `c448610` 的身份格式、TI/TV 空格、RI/HT 校验及 SMU 收尾修正，和 `0aeb3b1` 的逐端口状态列、限流汇总。关闭输出时即使 SS 未获确认也尝试 ZE，并据响应保留失败状态。混合流程的 SMU 汇总排除 PMU 记录。Rev F 第 5-56 页示例只确认 RD 使用 `CH<n>T`，批量 DO 的命名待实机核对，暂沿用主线命名。
- #24 的自检会清除仪器错误记录，也缺少与连接校验及模块查询的双向互斥。OV 清理把原保护值替换为 221 V。OS/OD、SR、IT4/RF/RK、原生对数和多 VAR2 的端到端指令与设置恢复待补验；若要恢复这些改动，从原 PR 的提交继续。参见 [Keithley KXCI Rev F 原厂手册](https://download.tek.com/manual/4200A-KXCI-907-01F_Sept2026.pdf)。
- [#25](https://github.com/davidkane0526/DK-Test-Studio/pull/25)，原分支 `35acd3c`。双通道编译器只发送 X 通道的全局平均模式，两路采集参数却可分别配置。PUND 按点数整除推定 P/U/N/D 边界，对截短记录可产生错误电荷。原提交保留，待核实双通道共享参数、PUND 时间戳/分段和不完整采集后继续；本轮发布的门禁沿用现有主线，PMU 标准脉冲和 Segment Arb 仍关闭。
- [#23](https://github.com/davidkane0526/DK-Test-Studio/pull/23) 的 Gradle 与 DC 烟测修正已在主线 `cf66ba0`。两个临时构建分支均指向发布标签 `dkts-v0.3.53-a226` 的 `a16f913`。这两个分支的剩余差异属于当次构建触发、固定版本号、临时诊断和发布说明。
- 验证：`npm test` 283 通过、2 跳过、0 失败。Core 原生插件和宿主测试均通过。以固定 DKDS `20f0568` 构建同源 Core，Chromium 验证图窗 1440／900／390 px、空状态、手机「数据」菜单与 DC 窄屏表单。4200A、Windows Electron 和 Android 真机验收待完成。本轮交付同提交源码 ZIP 和 Core Pages 预览。

## 2026-11-28 · 网页批注修订（R-20261128-007）

- 核对到批注时的 Pages 与 GitHub main 均为 `f67b053`。DC「类型」菜单的 Pulse I–V 接入另存在旧本地工作副本。本轮沿用其相关改动并验证，工作副本中的其余编辑仍在原位置。
- SMU 固定偏置的 WT、IN 与列表的 DT 移到扫描页「方式」右侧。偏置表恢复为通道偏置和分段点数。同一保存值传到计划预览及仪器适配，已验证零等待可保存。LabExpress 2022.01 第 42–43 页的项目转录记录了切换及采样步长，未能从当前资料核实是否在其他菜单设有独立等待字段。
- 线性时间计划每周期支持 1–65,536 个规划采样点。频率和步长视图指向同一校验路径，超限在输入框及方案校验显示，频率失焦后以科学计数法显示。旧超限设置可以加载并修正。Pulse I–V 可从测试「类型」进入，可恢复双向切换前各自保存的参数，继承原 PMU 门禁。
- 验证：`npm test` 285 通过、2 跳过、0 失败，两项 Core 原生插件/宿主测试通过。模拟 PMU 验证编译、关断与原样数据入库。使用只读 DKDS `20f0568` 构建同源 Core，Chromium 在 1367／390 px 验证等待位置、无横向溢出、`1e12 Hz` 超限提示及 `1e3 Hz` 的 1,000 点、DC 与 Pulse I–V 往返。交付同提交 Core Pages 与源码 ZIP。4200A 实机及原生 Windows/Android 宿主未验收。

## 2026-11-28 · PMU 受控实机验收（R-20261128-008）

- 在当前 `main` 上开放已存在的标准 PMU 脉冲／波形与 Segment Arb 受控输出。准备阶段与运行器核对 PMU 模式许可和手册标志，沿用 4225-PMU 实装型号、额定值、RPM 接线记录、负载、量程、采样容量、峰值 ≤21 V 及用户确认。关断 ACK 缺失时锁住后续执行。用户模式 SMU、多通道 SMU 列表与 PUND 的开发状态见前次记录。
- DKTS 原生插件升至 0.8.40（Plugin API 1.19）。以 a226 标签同一内置清单和固定 DKDS `20f0568` 的桌面安装逻辑，验证 `.dkplugin` 版本覆盖、读取内容和回退到 0.8.39。Android a226 的本地插件安装路径不支持覆盖已内置的 DKTS 插件。浏览器继续用同提交的离线 Core 预览。
- `npm test` 287 通过、2 跳过、0 失败，原生插件和宿主测试通过。模拟验证生产策略允许 Pulse I–V 和 Segment Arb；未核验与超过 21 V 的方案拒绝出源，取消确认无 PMU 指令，关断 ACK 失败时禁止再次启动。SDK 独立样式审计与上一版相同，仍报告 15 项既有样式所有权问题。桌面宿主的实际包规范化与安装逻辑通过。4200A 输出、Windows 真机安装与实际波形仍待现场验收。
- 交付 0.8.40 本地验收插件和同提交源码 ZIP。现有 Windows a226 套用插件，无需更换 Windows 软件安装包。

## 2026-11-28 · Pulse I–V 与任意波形网页批注（R-20261128-009）

- 对照 LabExpress 2022.01 Pulse IV 第 44–45 页、FastIV／WaveForms 第 61–62 页的仓库结构转录，以及 DKTS 的 DC／时间扫描控件。Pulse I–V 将 Xsweep/Psweep 放进同一个「输入设置」，端子、扫描方法、量程与扫描值分列。Psweep 未启用时只有紧凑选择入口。页头「类型」承担切换，去掉重复扫描类型卡。
- 保持、基线延迟和采样范围等解释放回原生问号提示，保留旧字段和方案校验。原 Pulse 与任意波形模式切换沿用保存状态，KXCI 编译与 PMU 核验模块没有代码差异。
- 任意波形每段占一行，测量起止单元保留原列及原值，测量关时禁用。较宽编辑区与时序预览并排，窄屏字段按现有时间扫描的两列节奏排列，预览移至下方。输入设置、序列选择和新增/删除动作沿用实际 Core Unit。
- 验证：`npm test` 287 通过、2 跳过、0 失败，插件及宿主测试通过。固定 DKDS `20f0568` 同源 Core 在 Chromium 1367／900／390 px 检查 X/P 对齐、问号焦点、类型切换、时序段新增删除、测量窗口值保留与横向溢出。未开展 4200A 实机测试；交付同提交网页与源码 ZIP。

## 2026-11-28 · Pulse I–V 端子角色与固定栅压（R-20261128-010）

- 从 Pages 同提交 `9bfae97` 接续。按 DC 的端子行组织 Pulse I–V。各端子独立显示所分配端口和角色，栅极可选「固定偏置」并填写恒定电压；Psweep 用于第二扫描。固定值与第二扫描的参数可单独保留，旧的无角色第二扫描继续按 Psweep 读取。
- 4200A + 4225-PMU 的 Pulse I–V 由 KXCI 驱动。根据 KXCI Rev F 第 7-22 页的基线及峰值定义，固定偏置在第二 PMU 通道上使用同值的 `:PMU:PULSE:TRAIN`。两路保留物理模块、功耗、负载、接线与峰值核验及关断确认，只采信主扫描通道的返回数据。未映射的独立 SMU 偏置显示方案提示并拒绝执行。参见 [Keithley KXCI Rev F 原厂手册](https://download.tek.com/manual/4200A-KXCI-907-01F_Sept2026.pdf)。
- 变更涉及 DKTS 原生插件的页面、模型、PMU 编译及运行时。验证 `npm test` 288 通过、2 跳过、0 失败，两项插件／宿主检查通过。通过模拟 KXCI 验证命令、非执行路径、读数来源与伴随通道关断；固定 DKDS `20f0568` 的 Chromium 验证 1367／900／390 px、角色切换数值保留和电压超档即时提示。
- 交付同提交 Core Pages、源码 ZIP 与 Windows 0.8.41 本地覆盖插件。固定 DKDS 桌面安装逻辑通过从 0.8.39 和 0.8.40 升级与回退验证。4200A 实际固定电平、仪器对同值脉冲的处理与漏栅相对时序待现场验收。

## 2026-11-28 · Pulse I–V 与 DC 共用端子行及 PMU 端口前置校验（R-20261128-011）

- 从已部署的 `6a9656d` 接续。DC 与 Pulse I–V 共用输入端子行、字母标识及列宽。参考在端子名下方，模式与方法同行，角色置于模式下方。PMU 电压档、负载和伴随通道专用参数移到「PMU 通道设置」。类型显示「Pulse I–V · PMU」。已保存的固定偏置、Psweep 与任意波形继续各自保存。
- 现有 Pulse 执行器只走 4225-PMU。适配前置校验在编辑页和运行时共用。独立 SMU、未检测到的已选 PMU 和重复的活动通道会阻止运行。只有明确指定的 PMU 或实机核验的 RPM 路由进入原执行器。网页可保存离线待核验的 PMU 端口方案。
- 概伦原厂规格把常规 Pulse IV（最小脉宽 50 μs）与高速波形套件（建议最短 130 ns）分开列出。Keithley 的 SMU 在 Clarius 内有 Pulse Mode，DKTS 现有 KXCI Pulse 入口未接入该模式。资料公开范围不能确认用户那台 FS-Pro 的通道配置。 [概伦 FS-Pro](https://www.primarius-tech.com/uploads/20230307/EN_FS-Pro.pdf#page=2) · [Keithley SMU 手册](https://www.tek.com/en/-/media/documents/4200a-smu-900-01a_dec_2020.pdf)
- `npm test` 288 通过、2 跳过、0 失败，插件及宿主测试通过。模拟 KXCI 断言 SMU 与未检测 PMU 均无输出，合法双 PMU 仍编译、读取与关断。同源 Chromium 验证 1367 像素下 DC/Pulse 控件坐标和列线一致，900／390 像素布局、拒绝提示、运行禁用、离线修正、固定偏置和溢出检查通过。交付同提交 Pages、源码 ZIP 和 Windows 0.8.42 本地覆盖插件。固定 DKDS 安装逻辑通过从 0.8.39 和 0.8.41 覆盖及回退，实机电平与时序仍待验收。

## 2026-11-29 · 4200A SMU 脉冲接入与时间扫描边界（R-20261129-001）

- 从 Pages `bcd859b` 接续。新增「Pulse I–V · SMU」，复用 DC 端子行。漏极是直连 SMU 的电压步进脉冲，0 V 关断基线，独立 SMU 栅极可设 Condition，源极接 GNDU。脉冲计划与既有 PMU、Arb、DC 参数分别保存。当前支持单项运行。
- 新增仪器端 KULT 源码及安装参数表。采用原厂 LPT `mpulse` 在仪器侧出脉冲并读取末端 V/I。DKTS 用 KXCI 核验模块 ABI、执行、匹配本次回执及读取原始列。导通和关断等待范围取 5–20,000 整毫秒。固定量程按物理模块及限流选择。取消走 AB，正常完成、失败或取消均在已出源路径执行安全关断，关断未核验阻断后续启动。LPT 返回后的仪器计时器与设定值有独立来源，过载标记保留原值及部分结果状态。
- 区分 FS-Pro 常规 50 µs、高速套件建议 130 ns、Clarius SMU 脉冲 5 ms 和 PMU 采样时序。LPT 的 1 ms 示例属于单项示例。线性时间步进明确标记为只规划并禁用执行，时间 PMU 模式沿用实装通道校验。固定 SMU 的 WT/IN 和列表 DT 仍由 KXCI 执行。
- `npm test` 289 通过、2 跳过、0 失败，原生插件及宿主测试通过。SMU 脉冲模拟覆盖：模块缺失不执行 EX，使用本次回执，V/I 原样及过载保存，停止 AB，关闭异常后的启动锁。使用模拟 LPT 头和实现以 C89 编译模块，验证范围检查、固定栅压、采集和错误复位。固定 DKDS 的桌面包安装逻辑验证 0.8.39 和 0.8.42 覆盖至 0.8.43 及回退。同源 Chromium 验证 SMU／PMU 选项及各自参数、50 µs 拦截、时间扫描执行权限和 1367／900／390 像素布局。
- 交付网页、同提交干净源码 ZIP、Windows 0.8.43 本地覆盖插件及 4200A KULT 源码。未在实际 4200A 配套 KULT 编译安装，未核验该机 GD／EX／AB 响应、实测波形或断线关断。实体仪器须安装对应用户库后验收。

## 2026-11-29 · Pulse I–V 单入口与端口驱动（R-20261129-002）

- 从已部署的 `0265edf` 接续。类型菜单合并为一个 Pulse I–V。输入区显示实际解析的 SMU 或 PMU 端口并切换对应参数。已核验的 RPM 路由解析成 PMU。任意波形继续使用原编辑器。
- UI 和执行器使用同一个扫描解析函数。可等价迁移时，起止值、步进和栅极固定电压随端口切换，各自的时序参数按原档案保留。已设定的专用 PMU 时序、非零基线、波形采集或 Psweep 等方案会在冲突时保留 PMU 字段并禁用运行。未分配、混合活动端口、缺负载提示指向实际问题。输出确认列出具体时序，确认后重新核对解析路径。
- `npm test` 290 通过、2 跳过、0 失败，两项 Core 插件及宿主测试通过。模拟仪器测试验证直连 SMU、直接 PMU、RPM 核验及冲突时无输出。固定 DKDS 的 Chromium 验证单入口、自动切换及 1367／900／390 像素布局。Windows 插件更新至 0.8.44，实际桌面安装逻辑验证从 0.8.39、0.8.43 升级与回退。交付同提交 Pages 与源代码 ZIP。
- 本轮不改 KULT 用户模块或底层输出指令。实机路由与脉冲波形仍待现场验证。

## 2026-11-29 · 脉冲页头、工程端口与分段（R-20261129-003）

- 从已部署的 `63c4e15` 接续。DC、Pulse I–V 和任意波形共同使用 IV 页头的 Unit 组件、字段类型及 CSS 网格。任意波形直接出现在 DC 类型下拉。三种模式切换保存各自程序。工程 S/D/G/B 端口栏与测试类型无关，保留确定的旧体端映射。多个不同的旧体端方案仍保留在工程，和工程映射不符时执行前提示核对。
- PMU Xsweep 复用 DC 的增删段控件，每段保存起止、步进和基线或固定峰值。最多 16 段，支持单轴和伴随 PMU Condition；SMU 和 Psweep 组合维持原能力边界。每段单独编译原生 KXCI，所有段核验后才出源。上一段关断未确认时阻止下一段。原始数据和曲线保留 Xsweep 段号及各段的仪器时间戳。参见 [Keithley KXCI 脉冲扫幅](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf)。
- PMU 通道控件同行，中间用现有主题分隔色，窄屏自然换行。模式说明使用字段旁问号；PMU 输出电压并测量电流，SMU 脉冲沿用电压 `mpulse`，GNDU 作为公共地。其余可用角色及扫描方法按端口和组合选择。参见 [4225-PMU 原厂电路说明](https://www.tek.com/-/media/documents/4200a-pmu-900-01a_dec_2020.pdf)。
- `npm test` 291 通过、2 跳过、0 失败，原生插件及宿主测试通过。同源 Chromium 核对 DC／Pulse／Arb 页头坐标、工程端口选项和位置、直接进入任意波形、增删段与保存、模式提示、横向分隔和 1367／900／390 px。模拟 KXCI 验证各段命令、样本身份和关断失败锁。Windows 0.8.45 插件通过固定 DKDS 安装逻辑的 0.8.39／0.8.44 覆盖与回退。交付同提交网页和源码 ZIP。实机波形和段间关断仍待验收。

## 2026-11-29 · PMU 双轴与 SMU 脉冲分段（R-20261129-004）

- 基线 `67cc221`。同一个 Pulse I–V 入口按端口解析。PMU 的 Xsweep／Psweep 和直连 SMU 的 Xsweep 都使用同一增删段控件，每轴最多 16 段。兼容旧工程及原模块。零基线的兼容漏极段可随端口在 SMU／PMU 同步迁移。
- PMU 双轴分段只在窗内均值执行。逐点展开 Psweep，每个外轴点用原基线与峰值的 `PULSE:TRAIN` 陪同原生 X 扫描，完成全部 X 段后前进。所有采集计划先做硬件校验，在同一仪器会话内执行，最多 4096 次采集。每次关断 ACK 和状态均核对，失败即停止。各通道保留原始 V/I、原始仪器时间以及段号，设定 P 基线和峰值单列。双轴单段沿用原生 STEP/SWEEP；同步波形保留原有单段配对。依据 [Keithley KXCI Rev E §7-16／21／26–29](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf)。
- 直连 SMU 单段保留 `Smupulse`，分段以 KXCI `EX` 数组调用 `Smupulselist` 一次，固定栅偏共享，漏极每个脉冲回到 0 V，仪器计时连续。允许降序、单点与重复的段端值，按实际输入保留顺序；总点数仍限 256。核对 ABI 后才出源，只发布匹配当次回执的实测结果。依据 [Keithley KXCI Rev E §4-9 数组示例](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf)。
- `npm test` 293 通过、2 跳过、0 失败，原生插件和宿主测试通过。模拟 KXCI 覆盖双轴顺序、逐通道原始数据与关断失败锁、老单段、SMU 单次电平表及缺失 ABI。新 C 模块通过严警告编译及模拟 LPT 的电平、偏置、漏极归零、时间和失败回执检查。同源 Chromium 1367／900／390 px 验证增删段、保存、工程端口和页头一致性。Windows 插件 0.8.46 经固定 DKDS 安装逻辑验证从 0.8.45 覆盖与回退。
- 同提交发布 Core 网页与完整源码 ZIP。待现场核对 PMU 伴随固定脉冲时双通道的实际波形、点数、时间与重配间隔，以及 4200A 固件的 KULT 构建、长电平表与关断。软件测试没有连接实体仪器。

## 2026-11-29 · SMU 限值布局与 PMU 帮助（R-20261129-005）

- 基线 `f0c3cc6`。SMU Pulse I–V 移除扫段和栅偏行内的限流控件，共用 DC 的「限值」表组件。D 与启用的 G 各用工程中原有的限流值，每个漏极分段的 Start／Stop／Step 同列。脉冲时序放在限值卡右侧，窄屏纵排。无效限流继续阻止运行，旧值和 KULT 参数路径保留。
- 任意波形区分选择编辑序列与实机按序执行，字段旁解释预览一遍、整块重复及测量窗口。重复次数输入后即时更新序列下拉的计数。标准 PMU、任意波形和分段偏置三处共用「估计负载」帮助，说明固定负载参与电压换算，低阻估值用于高阻态时有电压偏高风险。输出逻辑和保护策略沿用上一版。Clarius 对应 [Advanced Terminal Settings](https://download.tek.com/manual/4200A-914-01F_Clarius_April_2025.pdf)，固定负载和 LLEC 边界见 [Keithley PMU 手册 §2-22 至 2-29](https://download.tek.com/manual/4200A-PMU-900-01C_May31_2024.pdf)。
- `npm test` 293 通过、2 跳过、0 失败，原生插件和宿主测试通过。固定 Core Chromium 验证 1367／900／390 px 同列、限流报错与保存、序列选取与动态重复计数、三处负载帮助与键盘打开。0.8.47 插件通过固定桌面安装逻辑的 0.8.46 覆盖与回退。交付同提交 Core 网页和完整源码 ZIP，实体仪器验收待现场执行。

## 2026-11-29 · 任意波形时序预览（R-20261129-006）

- 基线 `e59910a`。时序预览新增显示序列与显示时序段筛选，默认显示当前端子的全部序列和时序段。曲线按段着色，颜色跨筛选保持一致，测量窗口随所属段显示。短序列使用图例按「序列号.段号」标注，长序列由筛选器定位。全部视图按执行顺序各画一遍，单独预览某一序列从零起算，测量窗口时间和 CSV 段号与当前预览一致。实机循环数仍由测试参数控制。
- 「编辑序列」与时序预览筛选独立。新增或删除序列使用当前草稿，保留已经编辑的重复次数和段值。测量窗口、独立端子切换及原 PMU 分段时间预览均保留。
- `npm test` 294 通过、2 跳过、0 失败，原生插件与宿主测试通过。固定 Core Chromium 在 1367／900／390 px 验证颜色、全部／单序列／单段、测量窗口、筛选与编辑独立、增删、第二端子及分段时间预览。0.8.48 插件通过固定桌面安装逻辑的 0.8.47 覆盖与回退。交付同提交主线网页和源码 ZIP，实体仪器待现场验收。

## 2026-11-29 · 测试指令及数据中心全链路审计（R-20261129-007）

- 基线 `1d97400`。使用固定 DKDS Core 加模拟 KXCI 发现并修复 DC／SMU 时间扫描的计划模块无作用域查找，以及历史图窗只读取文件导入目录的问题。采集记录通过原有 DataTable Artifact API 查找。工程记录保留状态、原始响应、实测时间与通道数据。
- SMU 时间测试依据本次所选采集信号绘制 I–t／V–t，历史兼容老记录的默认漏极曲线。数据归属启动测量的项目；切换标签时，结果在内存等候原工程标签返回。历史数据提供原生数据中心入口。项目存档复读保留改名后的标签和测量数据。
- PMU 所有相应负载控件支持主动采用 KXCI 1 MΩ 参考，默认隐藏无实际指令的零值旧版延迟，旧值可明确清除。保留已核验的输出路径、接线校验和保护策略。保持／PUND／耐久／C–V 标明仅方案编辑。按测试方式列出指令、控件、分析和实机边界，见 [原始指令及数据验收](P0_ORIGINAL_COMMAND_AUDIT.md)。
- 固定 Core Chromium 测试通过模拟 SMU 设置、启动、实际时间和栅极通道回读、关断、真实绘图、Data Center 改名、工程下载并重新导入。回归覆盖不同工程隔离和实际信号绘制。实体仪器、固件时序、负载变化及关断实测留待现场。

### 原始与计算结果导出（a242）

- 固定 Core 网页实际下载验证发现，原始和 Target 导出需要经 SDK CSV 表格式化器生成文本。改用同一 SDK 格式化器，输出含表头、原始列及文本数据的 CSV。工程文件继续提供全部设置和原始 Artifact 的归档与复读。
- Chromium 从同源 Core 页面实际下载并核对两类文件。原始导出保留栅极电流、仪器文本与行数，Optimized DC 的 Target 导出保留计算值和表达式列。工程下载、改名和重新导入继续通过。

## 2026-11-30 · 4200A 全局中止和退出防护（R-20261130-001）

- 基线 `cd6c7c1`。在 Core 顶栏加入跨工程的停止测试／流程入口。显示真实运行对象、正在中止、关断指令已确认及数据保存阶段。关断未确认时持续告警，以当前客户端的插件设置保存标记并锁定下一次测试。解除锁定弹窗默认选取消，现场核实后显式确认。
- KXCI System、PMU 和 KULT 在读取边界检查停止请求，并唤醒有生命周期管理的状态轮询。保留请求与回包顺序。PMU 先确认关断再取剩余数据。超时造成会话不可用时保留“关断未确认”，不推测仪器状态。
- Core 插件正常卸载等待该运行结束，关断未确认时不主动释放会话。DKTS 派生桌面宿主在常规关闭请求前等待测量结果并在未确认时拒绝退出。DKDS 源保持只读。现有安装只换插件可获得中止 UI 和运行时保护。桌面主进程握手需要含本轮宿主改动的构建。
- 通过固定 Core Chromium 模拟 4200A 验证跨项目停止、宽／窄屏入口、流程停止、退出拒绝和现场确认流程。模拟覆盖读请求未回包、断线、关断无回执、PMU 关断后保存。实体 4200A 端停输出时间、固件行为、桌面实机退出与 Android 强制退出留待现场。

## 2026-11-30 · 底栏运行状态、阻态保持和 MCP／AI 审计（R-20261130-002）

- 基线 `2bed597`。全局停止和运行状态从顶栏移到 Core 底栏，跨工程仍可停止。原有执行提示沿用。派生移动宿主提高这一状态项的显示优先级。
- 保持特性复用 SMU System Mode 时间单点、原始 DataTable 及既有中止逻辑。增加线性／对数调度和 R–t。输出在各次读出之间关断。保留原始 V/I、仪器回复和计划／实际时戳。此轮只读已写好的阻态，源极使用 GNDU。旧有工序中的初始和保持偏置保留，显式清理后可运行。
- Chromium 同源预览通过模拟仪器验证底栏位置、宽窄屏、跨工程停止、R–t 绘图及数据中心。实测数据通过 MCP 资源处理器回读，确认 Core 内置 Agent 与 MCP 的工具目录共享，DKTS 测试域命令尚未注册。未接入外部模型或实机。真正的 DUT 读扰动和时序留待现场验证。

## 2026-11-30 · MCP 与内置 AI 测量闭环（R-20261130-003）

- 基线 `d12fbb1`。内置 AI 和 MCP 共用 DKTS 测量域工具，复用原有编译、仪器、停止与数据流程。工程内授权绑定仪器会话、接线及方案，并以次数和时限约束。用户中止、异常或关断未确认结束授权。
- 保存实际 KXCI 交换、运行结果、分析、下一轮计划、对话和摘要。数据中心分析结果标注来源和统计覆盖范围。跨工程继承摘要时授权留在原客户端。内置 AI 可在测量完成并入档后继续，同轮模型仍在回复时先排队。
- Chromium 同源 Core 使用模拟 KXCI 与兼容模型响应，跑通内置聊天两轮测量、完成后自动继续、数据中心分析以及工程保存和恢复。另经 MCP 消息处理器完成预检、运行、实时回包读取及归档。源码提案通过独立目录实际应用的回归测试。实体 4200A、真实模型响应、原生 MCP 网络服务以及新 Windows／Android 安装包待后续验收。

## 2026-11-30 · 4200A 上机测试构建（R-20261130-004）

- 基线 `f6298db`。以同一应用逻辑制作 V0.3.54 原生验收包，使用签收标记触发唯一 main 的统一构建。Windows 便携包优先交付。正式 aNNN 由同一提交的主线工作流分配。
- 固定 DKDS 框架与 0.8.53 原生插件进入构建，保留 KXCI 实机通信、底栏停止、阻态保持与 AI/MCP。实验室实机验收由现场完成。

## 2026-11-30 · R-20261130-005 · 移动端参数与 4200A 端口扫描

- 基线为 GitHub `main` 的 `2a111a032db00a5eaebaf23b28e34ca10d040ada`。DKTS 原生工作区在平板和手机将工程导航放入抽屉，项目工具栏保留打开入口。DC／脉冲编辑沿用端子顺序和单端子区域，窄屏保留 Start、Stop、Step 同行。工程树、新增菜单和测试模板采用可区分的类型图标。
- 对照 Tektronix KCon 的模块清单和 KXCI 第 4 节。端口按钮打开实时进度，扫描结果显示端口映射、槽位、实装模块、PA／RPM、版本、校准和 KXCI 回包。SystemUtil 兼容直接数据与状态回包，按名称读取失败时以参数位置读取，恢复系统模式后再解锁执行。模块核验失败时保留诊断与已读记录，继续限制实装范围和测量执行。
- 核验后，DC、时间扫描和 PMU 从实装端口刷新适用档位。DC Optimized 和原生时间扫描通过已支持的 RG 设置最低自动电流档，逐点 DC、PMU 路径保留各自的量程语义。既有测试及工程迁移仍可加载。
- 涉及 `integrations/dkds-native/{plugin,ui-shell,model,kxci-protocol,identity-core,measurement-runtime}`、插件打包清单和回归测试。全量测试 305 通过、2 跳过，原生插件与宿主契约通过。实际 Core 浏览器验证 1440／1024／390 px，模拟仪器验证扫描进度、按钮保留、PA／RPM 列表和不同 SMU 的电流档位。
- 本轮交付原生插件 0.8.54、Git 同提交源码 ZIP 和 Core 网页预览。截图未提供仪器原始回包。实体 4200A、Windows 插件覆盖和 Android 原生运行待现场核验。

## 2026-11-30 · R-20261130-006 · V0.3.55 正式编译

- 基于 GitHub `main` 提交 `33ae9566646a0dfd825d70986676a1912f58583d`，用原生插件 0.8.54 发布端口扫描、实装量程和移动端布局修复。应用版本增至 V0.3.55。正式构建号由该发布提交对应的 `ui-update.yml` 运行分配。
- 在版本元数据更新后，`npm test` 305 通过、2 跳过，原生插件和宿主契约通过。正式编译由带发布标记的 `main` 提交触发，出包与签名以同提交 Actions、发布资产的 `PROVENANCE.txt` 和 `SHA256SUMS.txt` 为准。实体 4200A 仍待现场复测。

## 2026-11-30 · R-20261130-007 · 端口扫描等待 SystemUtil 完成
- 基线为 GitHub `main` 的 `adf6e3b`（V0.3.55）。实机 KXCI 控制台显示：`EX SystemUtil instrumentinfo(,4096,)` 立即返回状态后模块仍执行约 1 秒，期间 `GN result`、`GP 1`、`DE` 均被拒绝（-980 Command not valid during test execution），导致“instrumentinfo 未返回模块记录”误报，且 `DE` 被拒时程序仍按 ACK 视为已恢复系统模式。
- `identity-core` 端口扫描按 Keithley KXCI 示例在 EX 状态回包后轮询 `SP`，Busy（16）清除后才读取 GN/GP；`DE` 前同样等待空闲，等待上限约 15 秒，超时则不发 DE 并关闭会话。进入 `UL` 前先检查 `SP`，仪器已有测量时不扫描。连续 SP 轮询在 KXCI 诊断中合并为一行。`kxci-protocol` 导出 `SP_REQUEST`。
- 涉及 `integrations/dkds-native/{identity-core,kxci-protocol}.js` 与 `tests/dkts-native-measurement-runtime.test.cjs`。新增异步 SystemUtil 与持续 Busy 回归测试，忙碌预检测试改为在扫描阶段拦截且不发送 UL。该测试文件 37/37 通过；Windows 全量 298 通过、8 失败、2 跳过，8 项失败在未修改的 `adf6e3b` 上相同（打包/字节一致性类）。
- 未验证：实体 4200A 重新扫描、真实 instrumentinfo 回包格式是否以 `slotno:` 开头、DE 成功仍仅以 ACK 判断。Android 旧 `InstrumentBridge.java` 白名单未改。本轮未推送、未构建。

## 2026-11-30 · R-20261130-008 · V0.3.56 正式编译
- 基于 `da6769c`，用原生插件 0.8.55 发布端口扫描 SP 等待修复。应用版本增至 V0.3.56，Android versionCode 48；正式构建号由该发布提交对应的 `ui-update.yml` 运行分配。
- 本地 Windows 环境测试结果见提交说明；出包与签名以同提交 Actions、发布资产的 `PROVENANCE.txt` 和 `SHA256SUMS.txt` 为准。实体 4200A 仍待现场复测。

## 2026-11-30 · R-20261130-009 · DO/RD 读数兼容 0x0E 分隔符
- 基线为 `90b0873`（V0.3.56）。实机 4200A（1498377）DC 测试 11 点经 MCP `dkts_status` 报 `Invalid KXCI reading`：DO 回包为 `N 92.68073E-06␎N 100.0899E-03␎…␎N 1.000107E+00␎`，读数以 SO（0x0E）分隔，`parseSystemValues` 仅按逗号拆分。
- `integrations/dkds-native/kxci-measurement.js` 的 `parseSystemValues` 将 0x0E 视同逗号，空读数仍报错。DO、RD 与 PMU 分号分组均经此函数。新增实机原始回包解析与 SO 分隔 DO 列完整运行两项回归测试。
- 未验证：0x0E 是 4200A 固件原样输出还是 TCP 桥接转换所致尚未抓包确认；实机重测待现场。本轮未推送、未构建。

## 2026-11-30 · R-20261130-010 · V0.3.57 正式编译
- 基于 `a80eec6`，用原生插件 0.8.56 发布 0x0E 读数分隔符兼容修复。应用版本增至 V0.3.57，Android versionCode 49；正式构建号由该发布提交对应的 `ui-update.yml` 运行分配。
- 出包与签名以同提交 Actions、发布资产的 `PROVENANCE.txt` 和 `SHA256SUMS.txt` 为准。实体 4200A 仍待现场复测。

## 2026-11-30 · R-20261130-011 · DC 时间戳列改用 CH<n>T
- 基线为 `764d6da`（V0.3.57）。实机 DC 测试（run `dkts-kxci-1796028101098-1`）经 MCP `dkts_trace` 核对：0x0E 分隔的 `DO 'V1'`、`'I1'`、`'V2'`、`'I2'` 均返回 11 点并解析成功；`DO 'V1T'` 仅回 `ACK`，报“查询未返回数据”；同一运行中 `RD 'CH1T',n` 正常返回时间戳。
- `compileSystemPlan` 的批量时间戳列由 `V<n>T` 改为 Rev F 的 `CH<n>T`，与 RD 预览一致；相关测试与模拟仪器同步改名。
- 受影响测试文件 9/6/37 全部通过。未验证：`DO 'CH1T'` 尚未在实机执行，需重跑 DC 测试确认。本轮未推送、未构建。

## 2026-11-30 · R-20261130-012 · V0.3.58 正式编译
- 基于 `fff144e`，用原生插件 0.8.57 发布 DC 时间戳列 `CH<n>T` 修复（含 V0.3.57 的 0x0E 读数兼容）。应用版本增至 V0.3.58，Android versionCode 50；正式构建号由该发布提交对应的 `ui-update.yml` 运行分配。
- 出包与签名以同提交 Actions、发布资产的 `PROVENANCE.txt` 和 `SHA256SUMS.txt` 为准。实体 4200A 仍待现场复测。

## 2026-11-30 · R-20261130-013 · 实机全模式跑通、插件覆盖层与界面优化
- 基线 `eedcc8b`（V0.3.58）。V0.3.58 实机 DC 测试 11/11 完成（`DO 'CH1T'` 返回 11 个时间戳，0x0E 读数解析正确，关断命令完整）。
- 新增 `tools/bench-kxci.cjs` + `tools/bench-scenarios.cjs`：经平板 busybox nc 中继与 `adb forward`，用插件同一套 `measurement-runtime` 在实机上批量执行（含预检、执行、关断）。开路下实测：DC Optimized 步进/点数/对数/列表/往返/栅极恒压/Psweep/Generator/负向扫描、DC 电流源（Ref GND，开路触发 Compliance 属预期）、时间固定偏置/栅压/偏置列表/电流源 0 A、保持特性全部完成；逐点模式因用户模式输出策略关闭而被拦截（设计如此）。
- PMU 时间（偏置序列）实机发现：执行后 `:PMU:TEST:STATUS?` 为 0 且缓冲区已有数据，但 SP 的 Busy(16) 位持续置位，`:PMU:ABORT`（约 60 s 才 ACK）、`:PMU:INIT 0/1`、`DE`、`MD/ME4`、`SS/ZE`、`BC`、`RP` 均不能清除，导致之后所有测试被拒。仪器输出已关闭，需在 4200A 端重启 KXCI；PMU 收尾协议待与现场共同核对，期间不再执行 PMU。`disable()` 关断后改为最多 3 s 内复核 SP。
- `:ERROR:LAST:GET` 实机核对：无错误回 `ACK`，有错误回 `KXCI command error. (-992)\r\n`。新增 `kxciLastError` 统一解读，所有错误详情改用它。
- Android 内置插件覆盖层：`tools/dkts-mobile-plugin-override.cjs` 在打包阶段为 `src/web-bridge.js` 提供 `pluginOverrideList` 与 `installationKind:'override'`，同 ID 更高版本 `.dkplugin` 可安装为重启生效的本地更新层，旧覆盖被新基线取代时自动清理；锚点已对固定 DKDS `20f0568` 验证。
- 自动检验与提示：DC 电流源端自动设为 Ref GND（载入与编辑时）；参考端提示改中文；逐点模式与 RPM 拦截提示给出可执行的处理方法。
- 界面：PMU 负载改为预设下拉（默认 1 MΩ，可自定义），电流档等选项改用工程单位；DKTS 图窗坐标轴按 SI 前缀显示（200n、1µ，对数轴逐刻度）；端口扫描面板和时间参数说明气泡点空白处关闭，面板收窄；移动端导航抽屉加半透明遮罩、阴影圆角、自适应宽度和更高触控行。
- 测试：新增 kxciLastError、移动端覆盖层三项测试；全量 304 通过、8 失败、2 跳过，8 项为既有 Windows CRLF 字节一致性失败。未验证：覆盖层与界面改动待新 APK 实机确认；PMU 时间未完成。

## 2026-11-30 · R-20261130-014 · 插件自动更新与 V0.3.59 正式编译
- 用户要求软件自行检查新的 `.dkplugin`。Release 资产下载（302 至 release-assets）无 CORS 头，插件内无法 fetch；GitHub Pages 返回 `Access-Control-Allow-Origin: *`。`core-pages.yml` 每次部署时构建原生插件，经 `tools/publish-plugin-channel.cjs` 发布到 `/plugin/`（含 `latest.json`：版本、文件、字节数、SHA-256、来源提交）。
- 插件启动 8 s 后与每 30 min（仪器空闲时）检查通道；有更高版本时提示，「稍后」按版本记忆，「安装更新」下载并核对大小、SHA-256、ID 与版本后经 `DKDSPlugins.external.installPackage` 安装为覆盖层，重启生效；测量中拒绝安装。工具栏新增版本按钮（手动检查 / 更新）。Android 覆盖层补丁扩展到生成包安装路径。
- 基于 `a1c83fb`，应用 V0.3.59、原生插件 0.8.58、Android versionCode 51，包含 R-20261130-013 全部改动。新增更新通道与生成包覆盖测试；全量 307 通过、8 失败（既有 CRLF）、2 跳过。实机复测待 KXCI 重启。

## 2026-11-30 · R-20261130-015 · 撤回抽屉与版本按钮，插件 0.8.59 经更新通道发布
- 用户不满意 V0.3.59 的移动端导航抽屉样式和工具栏插件版本按钮，两者恢复为 V0.3.58 外观（`5d02a17`）；后台插件更新检查保留，端口扫描面板调整保留。
- KXCI 重启后测试台复跑 19 个 DC/时间场景：14 完成；逐点 2 项按策略拦截；电流源 3 项开路触发 Compliance（DC 电流源经 `model.editDc` 自动 Ref GND 后可执行）。PMU 时间未执行。
- 仅将原生插件升至 0.8.59（应用仍为 V0.3.59，不打正式编译标记），经 Pages 更新通道发布，用于实机验证应用内插件更新与 Android 覆盖层。

## 2026-11-30 · R-20261130-016 · 修复覆盖层重复加载并发布 V0.3.60
- 实机：V0.3.59 经应用内更新安装插件 0.8.59 覆盖层，重启后插件数 12→11，提示 `Plugin id already loaded: com.dkts.keithley-4200`，DKTS 顶栏按钮缺失。原因：Core `missingBuiltinCatalogRows` 只把 `packageSource==='builtin'` 视为已注册，覆盖层加载的插件被延迟补齐再次加载，`loadPackagedPlugin` 抛出重复 ID，`loadBuiltinRowSafe` 随即移除定义。
- `tools/dkts-mobile-plugin-override.cjs` 新增 `patchOverrideReconcile`（打包阶段补丁固定 DKDS `20f0568` 的 `package-runtime.js`）：覆盖层计为已注册，覆盖分支已加载时直接返回。新增回归测试。
- 应用 V0.3.60、versionCode 52，原生插件保持 0.8.59：新 APK 启动时 `pluginOverrideList` 会删除不高于内置版本的 0.8.59 覆盖，平板自动恢复。全量 308 通过、8 失败（既有 CRLF）、2 跳过。

## 2026-11-30 · R-20261130-017 · 导航常驻列、统一图标与插件 0.8.60
- 用户反馈：测试类型与图标不匹配、移动端图标大小不一、映射按钮再点不收起、不喜欢抽屉导航、图窗标题按钮应只用图标、抽屉打开时绘图区顶部空白。
- `93e4337`：抽屉打开时拖动手柄独占网格一行导致空白（Core 将 split handle 固定为 relative，高于插件层）。`eba62b9`：导航改为所有宽度常驻列，窄屏约 200 px，「导航」/「‹」收起为 48 px 图标栏（手机默认收起），选择后不再自动收起；测试类型、器件、流程改用统一 SVG 线条图标（CSS mask，16 px）；图窗「显示」「数据」改为纯图标；映射、端口扫描、SMU 积分、流程设置面板可点按钮自身或空白处收起。
- 本地网页版（`tools/build-same-source-preview.cjs` + 静态服务）按 1120/831 px 验证；全量 315 通过、2 失败（AI 源码提案、FS-Pro 截图不可变，均为既有）、2 跳过。
- 仅原生插件升至 0.8.60，经 Pages 更新通道发布，用于验证 V0.3.60 的覆盖层修复。平板触控与高分屏效果待实机确认。

## 2026-11-30 · R-20261130-018 · V0.3.61 正式编译
- 用户要求将插件 0.8.60（常驻导航列、统一线条图标、图标化图窗按钮、可切换弹出面板）编译进 Release。基于 `1eca5de`，应用 V0.3.61、Android versionCode 53、原生插件 0.8.60。实机效果待平板充电后验证。
- 首次 V0.3.61 正式编译（`7ea8745`）在 Windows「Start real Electron host and capture nonblank DKTS workspace」失败：`tools/dkts-core-boot-smoke.cjs` 仍按旧抽屉断言“窄屏导航关闭时完全让出宽度”。改为断言窄屏导航为 120–240 px 常驻列、点导航后收起为 ≤60 px 图标栏且工作区接近满宽；导航与手机端口面板检查改为先读状态再操作，避免重试时误收起。Android 构建与签名在该次运行中成功。

## 2026-11-30 · R-20261130-019 · 交接修订开发计划（文档）
- 根据用户提供的 2026-11-30 交接文件，新增 [DEVELOPMENT_PLAN_2026-11-30.md](DEVELOPMENT_PLAN_2026-11-30.md)，保留既有路线图。
- 修订实机状态：开路 19 项中 14 完成、2 策略拦截、3 Compliance；PMU Time 后 SP 持续 16/17，暂停 PMU 实机测试；DE ACK 不等于成功。优先恢复 Windows 发布和 KXCI 安全退出，再推进数据可靠性、插件覆盖验收及基础测量补齐。
- 本次经用户授权仅推送文档；未改业务源码、软件版本、DKDS 上游或硬件状态，未请求正式安装包构建。公开计划不含本地网络地址、个人路径或调试凭据。

## 2026-11-30 · P0-01 / P0-02 · Windows 冒烟修复与 KXCI 初审（本地补丁，未推送）
- 基线 main `1420cac720849f112e57c9df4075ceaddefcdd69`，业务源码 `5ff540a`，V0.3.61 / plugin 0.8.60；不修改 DKDS，不调整版本、不操作仪器。
- P0-01a：读取 CI run 46416924123 / job 141842028481，下载 Windows 附件 15377002234，SHA256 `3128fd1924f9617deef2f1b5234de8bef091faa597b7c502827be39dee12d12d` 与服务端一致。Android 编译、模拟器、签名通过；Windows 宿主启动和 12 插件加载成功，导航折叠断言失败（220 px，collapsed=false），发布跳过。
- P0-01b：修正 `tools/dkts-core-boot-smoke.cjs` 使测试点击真实可见、启用的原生 button 而非 Action 容器，保留原有宽度断言并新增恢复展开断言。新增 `tests/core-smoke-navigation.test.cjs`；基于 GitHub 精确源码片段的本地离线回归 3/3 通过。真实 Electron 回归尚未执行，未证明用户界面无缺陷。
- P0-01c：此次失败构建的 Electron 依赖安装成功，TLS 问题未在该次重现，尚未做跨次构建复验。
- P0-01d：AI 源码提案原测试在当前 Linux/Node 22 局部源码环境 1/1 通过。经 GitHub 原始字节核验，FS-Pro manifest 的 5 个 SHA256 全部匹配；未改锁定哈希和截图。此前失败的原环境仍需复现，全量测试未执行。
- P0-02a/b 与 P0-03a 初审：PMU executor 将 TEST STATUS 与 SP busy 分开判断；正常完成后先尝试输出关闭和 SP 校验，再读取剩余数据；SP 不清除时 shutdown=unconfirmed 会跳过最终 drain。若 SP=16/17 并非语法错误位，当前 verify 不会查错误队列；ACK 仍不能单独证明命令执行成功。应追踪每条命令、模式、SP/错误队列与输出关断证据，明确失联恢复和再执行门禁。此轮仅审计，未改变硬件指令或恢复路径。
- 限制：容器无法 DNS 解析 GitHub，未取得完整工作树；仅对已读源码片段生成补丁并测试，不伪称全量项目 ZIP、Windows EXE 或新 Release。正式发布和 PMU 实机仍未验收。

## 2026-12-01 · R-20261201-001 · P0 补丁评审、合并与 V0.3.61 正式编译
- 基线 main `1420cac`。按顺序应用 P0-01 导航、P0-02 运行时、P0-03/04、P0-04/05、P0-04b 五个补丁，全部可干净应用；分三次提交（`99c9141`、`2d6f0e4`、`c3c1c20`）。
- 评审结论：P0-01b 根因成立——DKDS Core `createAction` 对非 direct Action 返回包装 span，旧冒烟点击 span 不触发收起；补丁改为点击可见、启用的真实 button。PMU 关断与 DE 改为同时要求 TEST STATUS 空闲、SP 空闲、错误队列为空，否则判定未确认并阻止再次输出，符合“ACK 不等于成功”。数据日志与 IndexedDB 分块存储仅为候选模块，未进入插件 manifest，运行时注入口默认不启用，不改变现有行为。Release 能力 JSON 改由原生插件数据库导出，与实际运行权限一致；Shared 与 Native 仍有 15 处差异（12 处安全策略），未自动同步。
- 评审修正：`tests/dkts-pmu-native-review.test.cjs` 双 PMU 夹具对 `:ERROR:LAST:GET` 回 `0`，与实机回 `ACK` 不符，新逻辑据此判定关断未确认，夹具改为回 `ACK`（补丁已对 SARB 夹具做同样修改，但漏了这一处）。`tests/dkts-acquisition-chunks-browser.py` 初始化脚本以函数表达式结尾，被 Playwright 当作函数调用而报错，末尾补 `;true`。
- 证据：Linux / Node 22 全量 `npm test`：main 基线 317 通过、0 失败、2 跳过；合并后 350 通过、0 失败、2 跳过。真实 Chromium IndexedDB 回归两轮（含浏览器重启后恢复）共 10 项通过。均为夹具和本地证据，未操作仪器。
- 插件改动后升为 0.8.61；应用保持未发布的 V0.3.61，a 由 CI 分配，以 [DKTS-FINAL-BUILD] 正式编译。未修改 DKDS 上游，未调整额定值或输出策略。
- 编译结果：run 46576496299 全部作业成功（含 Windows 真实 Electron 冒烟、Android 构建与签名），发布 [V0.3.61 a260](https://github.com/davidkane0526/DK-Test-Studio/releases/tag/dkts-v0.3.61-a260)。5 个资产 SHA256 校验通过，插件包与本地同源构建逐字节一致。计划勾选 P0-01a/b/e/f、P0-02a，其余 P0 项只记录进展。

## 2026-12-01 · R-20261201-002 · MCP 插件安装工具与 ADB 自动安装脚本
- 基线 main `86da22b`。插件 0.8.61 → 0.8.62，应用版本不变，未改 DKDS 上游和 DKTS 宿主补丁。
- `ai-workflow.js` 新增 `dkts.plugin_install`（MCP 名 `dkts_plugin_install`）：接收 `.dkplugin` 原文 `packageText` + `sha256`，或 `channel=true` 从 Pages 更新通道安装。只接受 `com.dkts.keithley-4200`，默认拒绝不高于当前的版本（`allowDowngrade` 显式放开），测量中或关断未确认时拒绝。宿主的 `plugin.package.install`、`plugin.enable`、`plugin.uninstall` 和通用能力调用仍对自动化关闭。
- `plugin.js` 把更新通道的读取、下载、校验抽成共享函数，应用内更新与 MCP 安装走同一校验；新增纯 JS SHA-256 兜底（WebView 无 `crypto.subtle` 时，旧代码会静默跳过哈希校验）。
- `tools/dev-plugin-install.cjs`：经 MCP 推送本地 `dist` 插件包，ADB 重启 `studio.dk.test` 并核对激活版本；运行中插件没有该工具时可用 `--bootstrap` 经应用内更新对话框（uiautomator 定位并点击「安装更新」）完成首次引导。
- 测试：新增 `tests/dkts-plugin-install-tool.test.cjs` 5 项通过（含 SHA-256 兜底与 Node crypto 逐长度对照）；Windows / Node 24 全量 `npm test` 356 项：342 通过、12 失败、2 跳过，12 项失败在未修改的 main 上同样失败（采集日志 10 项 fsync EPERM、P0-01d 两项）；`test-dkds-native-plugin.cjs` 在 main 上同样因 identity-core 计时器断言失败（CRLF 检出）。
- 实机：平板 MCP 在线，插件 0.8.61、共 12 个插件；ADB 无线调试端口尚未取得，安装工具尚未在平板执行。
- 实机（2026-12-01，推送 `4db57af` 后）：Pages 通道发布 0.8.62（commit `4db57af`，776143 B；本地 Windows 构建因 CRLF 为 789329 B，SHA 不同属预期）。ADB 10.87.75.106:26461 连接 OPD2515，`dev-plugin-install.cjs --bootstrap` 自动点击「安装更新」与「关闭」并重启 `studio.dk.test`，激活版本 0.8.62；12 个插件全部启用，MCP 工具 82 个，含 `dkts_plugin_install`。实机调用：同版本包被拒（「不高于当前」），错误哈希被拒（SHA-256 校验失败）。尚未用更高版本包走完整 MCP 安装路径，未操作 4200A。
- 补充：脚本静默 adb 子进程的 stderr。

## 2026-12-01 · R-20261201-003 · 删除「AI 测量」按钮；开路 DC/时间复验；重启丢数据
- 插件 0.8.63：移除项目工具栏「AI 测量」按钮及其菜单函数（授权确认回调仍保留在 aiWorkflow 中，MCP 测量工具不变；无按钮时 `dkts_start` 无法取得本机授权）。受影响测试 48 项通过。
- 安装：`dev-plugin-install.cjs` 首次走完整 MCP 路径，0.8.62 → 0.8.63（override），ADB 重启后核对激活版本 0.8.63；截图确认按钮消失。
- 实机（平板 ADB 点击 ▶ 运行，开路）：
  - DC `dkts-kxci-1796102746015-1`：D 0→1 V/0.1 V，G 0 V，限流 10 mA；11/11 入库。每条指令后 SP=0；测量中 SP=16 时以 RD 增量读取；DO 后 `:ERROR:LAST:GET`=ACK；关断 SS→ZE→RP 恢复→DE→CH2/CH1，SP 未见错误位；shutdown=commands-sent。
  - 时间偏置·SMU `dkts-kxci-1796102825570-2`：D 0.5 V、G 0 V、9 点、WT/IN 0.1 s；9/9 入库，V1=0.50010 V，I1 1e-12 A 量级，CH1T 间隔约 0.376 s；错误队列 ACK，关断同上。
  - P0-03a（SMU 路径）：ACK 后逐条以 SP 错误位核验、读数后查错误队列，实机通过。PMU 路径（P0-02b/c、DE 后检查）未在实机执行。
- 发现（P0-04 实机复现）：未保存工程中两次测量的 Data Center artifact 在应用被结束（ADB force-stop 重启）后全部丢失，测试页恢复而原始数据未恢复，工程 tab ID 也随重启变化。采集日志/分块模块（`c3c1c20`）尚未接入，需要稳定的工程标识和启动时恢复发布。
- 副作用：调试中误点模板在工程 1 新增一个「DC 测试」页（page-3），未找到删除入口，待用户处理或后续清理。

## 2026-12-01 · R-20261201-003 · P0-02c PMU 退出后 SP 锁存：根因与修复（插件 0.8.64）
- 台架：平板 root 中继 + `tools/bench-kxci.cjs`（插件 measurement-runtime 原样运行于 Node vm），开路，PMU1-1 经 RPM，最大 1 V。
- 复现：`time-pmu-bias-steps-D`（SARB）在 `:PMU:EXECUTE` ACK 后首个轮询即 TEST STATUS=0、SP=17，并一直保持；关输出后同样。0.8.63 正确判为 shutdown=unconfirmed。
- 定位（原始 KXCI 逐条探测，均无输出）：`:PMU:DATA:COUNT? 1`=1，`DATA:GET` 读得 1.00008 V / 470.6 nA，读后仍 17；`BC` 只清数据就绪位（17→16）；`:PMU:INIT 0`、`:PMU:ABORT`（64 ms ACK）、`DE`、`UL`+`DE` 都不能清 busy；`UL` → `EX SystemUtil systeminfo(,2048,)` 执行完成后 SP 回 1，`GN result`、`DE` 后 SP=0、错误队列 ACK。结论：`:PMU:EXECUTE` 使 SP busy 位锁存，只有下一个 KXCI 任务正常完成才释放。此前「只能重启 KXCI」即因退出逻辑永远等不到 SP 空闲。
- 修复 `kxci-measurement.js`：关输出后只要求 TEST STATUS=0 与错误队列为空，SP busy 持续 3 次且任务空闲时记为锁存；先回收缓冲区数据，再执行无输出 SystemUtil 任务释放锁存，并以 SP=0、错误队列 ACK 作为关断确认；停止/失败路径同样释放。仍保留：TEST STATUS 不为 0、释放后 SP 仍 busy、错误队列非空均判 unconfirmed 并禁止再次输出。`identity-core.js` 测量白名单精确加入 `UL`、`EX SystemUtil systeminfo(,2048,)`、`GN result`。
- 测试：`dkts-pmu-shutdown-regression` 改写永久卡死用例（仍 unconfirmed，但保留数据）并新增锁存释放用例（数据读取在 UL 之前，末尾 SP/错误队列检查）；PMU/脉冲/SARB/KXCI/安全相关 120 项通过。`bench-kxci.cjs` 错误识别改为只匹配 `(-9xx)`，避免把 -922E-12 读数当错误。
- 实机：PMU → PMU → DC 连续三次全部 completed / commands-sent，无需重启 KXCI；完整台架 20 项：15 完成、2 策略拦截（逐点 SMU）、3 开路电流源 Compliance（预期）。此前 19 项中 14 完成，PMU 时间扫描首次完成。
- 未完成：0.8.64 尚未安装到平板（平板锁屏，MCP 不可达）；标准 Pulse I–V 与双通道 PMU 尚无台架场景；实际输出关断仍以命令确认为准，未做仪器端物理测量。
- 应用内复验（插件 0.8.64 经 MCP 安装，ADB 重启后核对）：时间扫描切换为「分段脉冲 · PMU」、端子 栅极·PMU1-1（RPM）、固定 10 µA、0→1 V→0 各 10 µs，▶ 运行 `dkts-kxci-1796105972303-1`：completed / commands-sent，1/1，读数 0.999045 V / 468.2 nA；指令记录显示 OFF → 错误队列 ACK → DATA:GET → UL/EX SystemUtil/GN/DE → TEST STATUS 0、SP 0、错误队列 ACK。紧接着 DC 11/11 completed，未重启 KXCI。测试后时间扫描页恢复为「时间偏置 · SMU」。

## 2026-12-01 · R-20261201-003 · PMU 脉冲、波形、序列与中途停止台架覆盖（插件 0.8.65）
- 用户要求：「重启丢数据最后改，现在集中在测试」。本轮只做测试与测试中发现的问题。
- 新增台架场景（`tools/bench-scenarios.cjs`，D 经 RPM 接 PMU1-1，开路，≤1 V，1 MΩ 估计负载，固定 10 µA）：`pulse-pmu-spot-amplitude`（0.1–0.5 V 5 点，读数 0.098–0.498 V）、`pulse-pmu-spot-base`（基线 0–0.2 V，峰值 0.5 V）、`pulse-pmu-waveform-single`（0.5 V 单脉冲 520 个采样，平顶均值 0.4988 V）、`pulse-pmu-sequence`（默认任意序列）、`stop-pmu-spot-midrun` / `stop-time-fixed-midrun`（运行中 `runtime.stop()`，各后接 DC）、`pulse-smu-sweep-D`（SMU 脉冲 KULT）。`bench-kxci.cjs` 支持 `stopAfterMs`，并把预期的 stopped 计为通过。
- 结果：完整台架 29 项——21 完成；2 项中途停止均 stopped / commands-sent，PMU 保留 527/1000、时间保留 13/50 行，随后 DC 正常；2 项策略拦截（逐点 SMU）；3 项开路电流源 Compliance（预期）；SMU 脉冲在任何输出前被拦：4200A 上未安装 `DKTSsmu/Smupulse`（GD 无法打开 DKTSsmu.dll）。
- PMU 停止：`:PMU:ABORT` 立即 ACK，关输出后先读完缓冲区再释放 SP 锁存，最终 SP=0、错误队列 ACK。运行中 `:PMU:DATA:COUNT?` 始终为 0，PMU spot 无实时数据，结束后一次取回。
- 修复：
  - 波形采集不再因测量窗口（默认 100/300 µs）被拦下「需选择完整脉冲窗口」；波形模式按整个脉冲采集，窗口字段不参与（`kxci-measurement.js`）。
  - Pulse/时间/保持方案校验的 28 条英文提示补中文（`plugin.js` planMessage），例如基线扫描缺峰值、步进方向、负载范围。
  - PMU 采样率范围提示取整，不再显示 `333333.00000000006`。
- 测试：PMU/脉冲/SARB/KXCI/插件/预览相关 141 项中 139 通过、2 跳过。
- 未完成：0.8.65 未安装到平板（平板锁屏休眠，MCP 不可达）；SMU 脉冲需用户在 4200A 上用 KULT 安装 DKTSsmu；双通道 PMU 需要第二路 PMU 接线；DE 失败场景未构造。

## 2026-12-01 · R-20261201-004 · 双通道 PMU 实机跑通；RPM1-2 接线更正
- 仪器清单：PMU1 带 RPM1-1、RPM1-2；KXCI 不报告 RPM 与 SMU 的线缆对应。用户确认 RPM1-2 接 SMU1。应用内原记录 PMU1-2↔SMU3 与实际不符，经「端口 → RPM 接线」更正为 PMU1-1↔SMU2、PMU1-2↔SMU1 并保存。`bench-kxci.cjs` 默认接线同步更正。
- 新增台架场景（D=PMU1-2，G=PMU1-1，开路，≤0.5 V）：`dual-pmu-condition`（漏极 0.1/0.3/0.5 V，栅极固定 0.5 V，3 点：0.100/0.300/0.4996 V）、`dual-pmu-psweep`（栅极 0/0.5 V 两档 × 漏极 3 点，两通道各 6 点，栅极读数约 0 与 0.4988 V）、`dual-pmu-waveform-condition`（520 采样）。均 completed / commands-sent，两路 RPM 均切换到 PMU，退出后 SP=0、错误队列 ACK。
- 4200A 端口探测（经平板）：445/139/3389/5985/22 均不可达，仅 KXCI 1225；DKTS 无法远程安装 KULT 用户库。本机 Clarius 1.13，仪器 1.14。已生成本机专用 SSH 密钥与 4200A 开启 OpenSSH 的脚本（未入库，含公钥），等待用户在仪器上运行。

## 2026-12-01 · R-20261201-004 · 流程、模板、停止与结果查看实机测试（插件 0.8.66–0.8.68）
- 测试流程：应用内「测试流程 1」（DC + 时间扫描）循环 2 次，`dkts-routine-1796109221888-1` completed / commands-sent，40 行，历史 4 条；循环 1 次复跑 20 行。
- 发现并修复：
  - 绘图区曲线颜色与图例不一致（DKDS ScientificPlot 图例用分类色板，未指定颜色的曲线用连续色阶）。DKTS 在 `frameCurves` 给每条曲线显式补色板颜色（0.8.66），应用内复验图例与曲线一致。Core 未修改。
  - 「转移特性」「输出特性」模板新建的旧扫描页只能走 KXCI 用户模式，实机被拦（用户模式未开放且 SMU 经 RPM），且提示用户去不存在的 DC 策略。`model.add` 改为新建 Optimized DC 页：转移=栅极 Xsweep 0→1 V、漏极 0.1 V；输出=漏极 Xsweep 0→1 V、栅极 Psweep 0/0.5/1 V；转移页默认首图窗为转移视图（0.8.67/0.8.68）。台架 `template-transfer` 11 点、`template-output` 33 点完成，CH/VC/VR 指令核对正确；应用内从模板库新建转移特性直接运行 11 点完成。
  - 保持特性编辑页「方案校验」误报「SMU 电压不是有限数值」（摘要无 peakV），改用读出/条件/保持电压的最大绝对值（0.8.68，待应用内复验）。
  - 原始数据表把单测试中为空的流程索引列显示为 NaN；显示层隐藏全空列、空单元格显示空白，数据不变（0.8.68，待复验）。
  - 安装脚本在应用启动端口扫描期间自动重试。
- 停止：应用内保持特性运行约 15 s 后点测试树的停止（■），stopped / commands-sent，保留 3 行。
- 模板默认值台架：时间扫描 9 点、保持特性 10 点（约 107 s）直接完成。
- 未完成：图窗「复制数据」无状态反馈，平板 adb 无法读取剪贴板，未核验内容；数据中心在平板上打开为空白页，未定位；之后平板离线（ping 不通、adb offline），0.8.68 未安装、上述两项修复未在应用内复验；Y 轴刻度过密属 Core 绘图，未改。
- 测试：全量 359 项，345 通过、2 跳过，12 项失败为既有 Windows 环境问题（采集日志 fsync 10 项、P0-01d 2 项）。
- 平板恢复后复验（0.8.68–0.8.71）：保持特性编辑页「方案校验」不再误报；原始数据表不再显示全空的流程索引列。
- 新发现并修复：
  - 「Xsweep 设定电压」记录为 `0.30000000000000004`：`axisValues` 按 12 位有效数字取整（不改变实际设定，仅去掉 1e-16 级浮点误差），同时用于 VL 列表指令与计划列。
  - 历史数据区「数据中心」在平板上打开为空白页：DKTS 从自身活动调用数据中心页面，工作区尺寸为 0。改为激活 `data-center` 活动；Android 先用 `activateEmbedded`（与移动端宿主和 MCP 相同），桌面先用插件 API。应用内复验数据中心正常显示，状态栏无失败提示。
- 发现未修：数据中心表格仍以 NaN 显示 DKTS 写入的空 float64 列（存储格式，未改）；平板 Wi‑Fi 曾短暂离线后恢复，地址不变。
- 测试：全量 359 项，345 通过、2 跳过，12 项为既有 Windows 环境失败。

## 2026-12-01 · R-20261201-006 · 修复重启丢数据（插件 0.8.72–0.8.73）
- 根因：DKDS 未保存工程只在内存中，没有会话恢复；DKTS 状态挂在工程切片上，重启后是新工程，显示的两个测试页只是 `model.initial()` 默认值；所有测量 artifact 丢失。Core 不向插件开放「从对象载入工程」，本轮不改 Core/宿主。
- 方案（仅插件）：新模块 `workspace-recovery.js`，IndexedDB `dkts-workspace-recovery-v1` 保存：
  - `snapshot`：DKTS 工程状态 + 当前工程内 `dkts:kxci:*` artifact ID；所有状态变更经 `patchStore` 后 800 ms 防抖写入，每次发布后立即写入；空的新工程（默认状态且无数据）不写，避免覆盖上一个未保存工程。
  - `run:<runId>`：每次发布的原始输入（仪器原始行与运行元数据），由 runtime 新增的 `onPublished` 回调写入。
  - 启动时若当前为全新空工程，写回状态并按快照引用的运行，用同一 `publishRun/publishSequence` 重新发布，得到相同 ID、相同原始行的 DataTable；读取失败时本次会话不写快照。未被引用的运行保留 7 天、总数上限 200。
- 实机（平板，开路）：新增转移特性页 + DC 11 行 → 强制结束重启，3 个测试页与 DC 数据恢复（ID、11 行原始值、序列号、runState 一致）；跑流程（DC/时间/转移，31 行）→ 再次强制重启，4 条数据（11/9/11/11 行）与测试页全部恢复；新建空工程标签后强制重启，仍恢复原工程与 4 条数据。
- 测试：新增 `tests/dkts-workspace-recovery.test.cjs` 4 项；全量 363 项，349 通过、2 跳过，12 项为既有 Windows 环境失败。`test-dkds-native-host.cjs` 在 main 上同样停在既有的「负载」断言。
- 未覆盖：测量进行中应用被结束时，该次运行尚未发布的原始行不会恢复（采集分块日志 P0-04b 仍未接入）；多个未保存工程同时打开时只恢复最后活动的一个；恢复后工程仍为未保存，需要用户另存为工程文件。

## 2026-12-01 · R-20261201-007 · 测试次数面板、点线图、数据中心空列、逐点模式、低电流档、测试 0 失败（插件 0.8.74–0.8.76）
- 本机测试（`1c27a45`）：Windows `npm test` 363 项 361 通过、0 失败、2 跳过；`test-dkds-native-plugin.cjs`、`test-dkds-native-host.cjs` 恢复通过。修正项均为环境依赖或过期断言：目录 fsync 仅 Windows EPERM 跳过；FS-Pro 基线文件 `.gitattributes -text`；stage-ai-patch 在目标目录内解包并对 archive/apply 关闭 autocrlf；identity-core 不再回退原生 setTimeout；过期断言（参考链中文提示、PMU 负载默认 1 MΩ、fetch 仅限更新通道）。
- 测试次数面板：▶ 只弹「测试次数」（默认 1，危险样式执行），不再弹接线确认与执行说明；执行前检查与参数检查保留。多次执行走原生流程循环，每次一条「循环 n」记录。流程「执行流程」同样只问次数并写回循环数。平板实测：DC ×2 → `dkts-routine-1796114204081-1` 22 行完成。
- 绘图：每帧 ≤600 点时用锁定 marker 画数据点（点线图）；图例去掉 ISO 时间戳改为本地 HH:MM:SS，单测试视图去掉重复的测试名；Y 轴超过 7 个刻度时隔一标注（0 必标）。图窗「复制数据」此前对 DKTS 曲线一直报「没有可复制的数据」，现由 DKTS 向 `adoptPlot` 提供 `csv`（曲线,X,Y 长格式）与 `copyText`（状态栏提示行数），并新增「数据 CSV」导出；平板实测「已复制 55 行数据到剪贴板」。
- 数据中心空列：发布时省略全空的数值列（流程索引、时间段、计划时间等），仅序号/时间/Compliance/漏极 V、I 始终保留；平板新数据不再含 NaN 空列。已保存的旧数据不变。
- P1-01：原生模式仅支持自动与限制最低档自动（`RG`），固定量程在原生 ME 扫描中被明确拦截（原厂 Rev F 不保证 RI 全程锁档）。台架：SMU1（带 PA）最低档 1 pA / 10 pA / 1 µA 均完成，`RG 1,1E-12` 被接受，开路首点 733 fA（1 µA 下限时 47 pA），1 pA 档 17.8 s 对 9.6 s。
- 逐点模式（KXCI 用户模式）：新增专用策略 `smuUserModeManualVerified`/`allowUserModeOutput` 并开放。台架 SMU3/SMU4（无 RPM）：单扫描 11 点、Psweep 33 点、固定 1 µA 档（每点 DV 后 RI 3,1E-6）均完成并以 DV3/DV4 关断。经 RPM 的 SMU1/SMU2 仍被拦截，提示改为说明原因并建议改用未接 RPM 的 SMU 或 Optimized。
- 未做：P1-03（SMU/PMU 混合同步）与 P1-04（时间扫描多端子独立事件）需新执行器，本轮只做评估；逐点模式经 RPM 的切换未实现；Core 的「复制数据」与刻度修正均在 DKTS 侧完成，Core 未改。

## 2026-12-01 · R-20261201-008 · 逐点模式经 RPM 切换（插件 0.8.77）
- 编译：用户模式编译结果新增 `userRpmRoutes`，与 System Mode 同样校验路由（PMU 通道格式、目标 SMU 在任务中、RPM 经模块识别、脉冲通道编号）。运行时不再拦截经 RPM 的逐点模式。
- 执行：`EM 1,0` 后、`US` 前：确认 `:PMU:TEST:STATUS?`=0 → `SS` → `ZE` → 每个路由 `:PMU:OUTPUT:STATE n,0`、`RP PMUx-y, 2`，每步查 SP（忙则等待、语法错误读错误队列后中止）。收尾：`DV` 关输出后 `SS` → `ZE` → 逆序 `RP …, 0` → `DE`；切换过 RPM 时成功、失败、停止都执行；切回失败记关断未确认、禁止再次输出。
- 白名单：测量通道仅新增 `SS`、`ZE`、`:PMU:TEST:STATUS?`（查询）、`RP PMU[1-9]-[12], [02]`、`:PMU:OUTPUT:STATE [1-8],0`（只允许关）。
- 台架（开路）：`dc-pointbypoint-step`（SMU1 漏极 + SMU2 栅极，11 点，TV1 0.9001/1.0001 V）、`dc-pointbypoint-no-gate`（11 点）完成，随后 PMU 脉冲与 Optimized DC 正常；`stop-pointbypoint-rpm-midrun` 运行中停止，保留 8 行，RPM 切回、DE、SP=0，随后 PMU 正常。
- 应用内（平板 0.8.77）：DC 测试切为「DC（逐点）」运行 11 点完成，指令记录 US…TI1…RP PMU1-2,0 / RP PMU1-1,0 / DE / SP 0；测试后类型恢复为「DC（优化加速）」。
- 测试：新增 `tests/dkts-user-mode-rpm.test.cjs`；全量 365 项 363 通过、0 失败、2 跳过；两个独立原生测试通过。

## 2026-12-01 · R-20261201-009 · 平板工作台 UI 紧凑化

- 基线 GitHub main `40797fa775ef0d9acd47a89c15994391686361d2`，DKDS 固定只读 `20f056851a61d2144e9524c3ed568628d4b8557c`。本地候选插件 0.8.78。
- ADB 检查 OPD2515 横屏现有界面，复现收起后图标偏移、图窗横轴裁切及历史标题过高；检查后恢复导航初始展开状态。
- 48 px 图标栏的项目图标统一 16 px 并居中；图窗四个菜单统一按钮尺寸与间距；历史标题约从 55 px 压到 34 px；图表根据实际可用高度渲染并保留横轴标题空间；图窗布局和端口下拉收窄。Android 派生宿主底栏将 AI/MCP 入口文案显示为 AI。
- 验证：同源 Core 源码构建通过。浏览器以 960×622、744×600、390×780 三种视口验证图标对齐、标题高度、控件尺寸、X 轴线／刻度／标题及下排图窗滚动；曲线只用于本地视觉夹具。预览及需求治理 6 项检查通过。独立 SDK 验证仍报告基线已有的 24 条 CSS 规则违规，无新增。
- 本轮只检查 UI，未启动仪器测量、未输出电压。自动审批拦截了 ADB 端口转发预览命令；候选未安装到现有平板。Android 底栏文案已核对暂存源码，待原生 APK 上复验。未推送 GitHub，未编译 EXE/APK。

## 2026-12-01 · R-20261201-010 · 图例减高、参数页紧凑布局与平板复验

- 基线为 GitHub main `40797fa7` 加本地 R-20261201-009 UI 修改。ADB 将本地 0.8.78、0.8.79、0.8.80 插件包送入下载目录，经应用插件管理器安装更新层并重启。平板最终显示 `com.dkts.keithley-4200 · v0.8.80`。
- 使用恢复的原有八条历史记录检查四宫格。主图窗图例压为单行；实机迭代修复 Core 默认裁剪，最终滑动图窗 1 的图例可以看到后续记录。X 轴线、刻度及标题完整显示，并增加 Y 轴左边距避免与长刻度叠字。历史标题按钮使用 Core 尺寸变量缩短。
- 实机逐页检查 DC 扫描、策略和时间扫描。DC 在平板宽度内将端子、方式和起止步进放在同一行，保留 Linear Step、Condition、SMU 1 等文本完整显示，单值输入限宽。策略栏限制短输入宽度。时间页压缩等待/循环布局、档位和输出方式下拉。
- 包构建、JS 语法、6 项预览/需求契约及 git diff --check 通过。独立 SDK 仍报告主线已有的 24 条布局/主题诊断，无新增。实机截图为图窗及图例滑动、DC 参数、时间扫描。由 APK 原生壳负责的 AI 底栏文案和部分派生主题尺寸仍待正式宿主复验。
- 仅进行 UI 检查，未启动测量、未改变任何测量参数、未向仪器输出电压；未发布 APK、未推送 GitHub。

## 2026-12-01 · R-20261201-011 · 当前轮结果、精简图例和科学数值键盘

- 基线 GitHub main `40797fa7` 与本地 UI 迭代。单项或流程启动成功后进入绘图区，自动图窗绑定当前执行或最新结果；历史记录与手动选定图窗保留。按栅极 X 扫描、时间、输出等类型选择左上主图。图例使用曲线分组条件，原有导出名称保留。
- Android ADB 依次安装 0.8.81、0.8.82。0.8.81 真机发现布局 Unit 会将键盘改为两列，0.8.82 改为固定四列并提供光标插入、退格、清除、指数和确认。实机按键输入 `-1e-1` 到 DC Start (V)，确认后字段显示该值，截图后还原到原值 `0`。只进行输入与显示验证，未启动 4200A 测量或输出电压。
- 利用原有历史记录核对左上图窗只显示最新单次记录、其他未指定的数据图保持空白，历史记录仍可查看。浏览器使用模拟执行入口验证实际 UI 逻辑：旧图 → 成功启动自动切图 → 等待时无旧数据 → 结束显示新数据。两个独立原生脚本、6 项预览/需求测试、git diff --check 通过。未发布新 APK 或推送 GitHub。

## 2026-12-01 · R-20261201-012 · V0.3.62 统一正式构建

- 用户授权合并提交 R-20261201-009 至 R-20261201-011 的全部 UI 改动并正式编译。基线 main 为 `40797fa7`。
- 正式应用版本 V0.3.62，内置原生插件 0.8.82。正式 aNNN 由同提交的 Actions 分配。此前确认图窗、参数编辑、图例和键盘的平板效果；Android 底栏 AI 文案随派生 APK 编译。
- 本地 `npm test` 365 项中 363 通过、0 失败、2 跳过，独立 Core host 与 native plugin 回归通过。此次未启动仪器，实际构建签名、发布与同 SHA 工件以 GitHub Actions 结果为准。

## 2026-12-01 · 阶段交接 · 进展汇总与下一步

- 基线 GitHub main `c4769d2`（Codex 的 V0.3.62 正式构建，已包含本会话 0.8.62～0.8.77 的全部测量修复与 Codex UI 轮次 R-20261201-009～012，插件 0.8.82）。
- 本轮只更新文档：开发计划勾选 P0-01d、P0-06a/b/d，记录 P1-01、P1-12 进展并追加「2026-12-01 进展与下一步」；HANDOFF 增加平板与台架调试流程（不含地址和令牌）。
- 未操作仪器、未改代码、未编译。待办：平板升级到 V0.3.62/0.8.82 后重跑台架和应用内 DC/PMU/逐点回归，确认 UI 改动未影响测量；随后 P1-03、P1-04。

## 2026-12-01 · R-20261201-013（一）· 网页服务状态、数值键盘、历史数据组织与紧凑控件（插件 0.8.84）

- 基线 main f352097（V0.3.62）。平板 ADB 安装 0.8.83/0.8.84 并逐项截图核对，仪器保持开路、本批未输出。
- 1 网页服务：实测 LAN 网页服务（45910）设置为关闭且未监听，8766 是 MCP 服务。原生状态栏只在启动和回到前台时读取网页服务状态，从面板关闭后仍显示「已开启」；曾开启过的设置会持久化导致下次自动启动。tools/stage-dkds-host.cjs 给派生 Android 宿主加 2 s 状态轮询（DKDS 只读，补丁在 DKTS 构建内）。需随下次正式 APK 生效。
- 3 数值键盘：恢复 v0.3.10（23df07c）九宫格布局：标题栏拖动、± / ×10ⁿ / 清空、3×4 数字含退格、‹ › 光标与完成；记住拖动位置；初始位置不遮挡正在编辑的字段。实机输入验证通过。
- 4 数据组织（参照 FS-Pro）：发布时按测试类型只标一个 X 列（DC 为 Xsweep 电压、时间类为时间），变化的 Psweep 为分组，实测电流为 Y，其余数值列保留为 raw，原始数据不改。记录名改为「测试名 #循环 · 本地时间」（原为 UTC ISO 字符串）。历史数据按测试分组显示，旧记录按元数据重新命名显示。新增回归测试。
- 5 控件宽度：数值输入上限 118 px、下拉 168 px，DC 扫描段列 104 px、限值表列收窄，端口下拉按内容宽度（GNDU 不再截断）；工程树按钮 24 px，测试名完整显示。
- 6 图窗标题栏四个图标统一为 16 px、1.8 线宽遮罩图标（原为文字字形、12 px/1.1 SVG 与 1.8 SVG 混用）。
- 7 收起导航：图标栏点测试弹出「数据图 / 参数设置 / 执行测试」菜单；收起箭头方向翻转。
- 9 发现的 UI 问题（待后续）：DC 端子块中「模式/方法」与「Xsweep/Condition」分两行，纵向浪费约 40%；顶部 Ref (V)、Outputs 仍偏宽；历史面板默认高度只够 1～2 行；体端端口下拉「未分配」被截断（已按内容宽度修正，待复核）；状态栏「网页服务」紧贴系统手势区，点按易触发 Dock。
- 测试：npm test 366 项 364 通过、0 失败、2 跳过。未做：网页服务修复需正式 APK 验证。

## 2026-12-01 · R-20261201-013（二）· P1-03 SMU 偏置 + PMU 脉冲、P1-04 时间多端子独立事件（插件 0.8.86）

- P1-03：Pulse 页中映射到直连 SMU（无 RPM，如 SMU3/SMU4）的非脉冲端子（含体端 B）可设固定偏置与限流。执行顺序：PMU 配置 → US → DV 输出 → TV 回读核验（偏差 >20 mV+1% 即中止）→ :PMU:EXECUTE → PMU 关断 → DV 归零/关断 → 回收 PMU 数据 → DE / 释放 SP 锁存。实测发现 DE 会清空 PMU 缓冲区，故 DE 放在数据回收之后。经 RPM 的 SMU1/SMU2 在脉冲期间输出偏置会被拦截并提示。0 V 偏置视为不输出。
- P1-04：Time 仪器固定偏置模式下，每个采集信号可有各自的起始时间、间隔、点数（平均窗口须相同）。仪器按各事件间隔的公约数、从最早起点做一次硬件计时采样（≤4096 点/循环），各事件按自身时刻从仪器时间轴抽取，分别发布为独立记录（名称带端子/量，保留仪器采样序号列）。没有用主机逐点调度。
- 台架（开路、≤1 V、限流 1 mA）：mixed-pmu-smu34-bias（SMU3 0.5 V、SMU4 0.3 V）、mixed-pmu-waveform-smu3-bias（−0.5 V，520 点）、mixed-dual-pmu-smu3-bias、time-events-independent（3 事件，8 点网格）、time-events-independent-cycles（2 循环 12 点）全部完成；mixed-pmu-rpm-smu-bias-blocked 按预期拦截；回归 pulse-pmu-spot-amplitude、dual-pmu-condition、dc-optimized-step、time-fixed-gate-bias、mixed-then-dc 完成。
- App 内：0.8.86 运行 DC 测试，新记录只有一个 X 列、名称为本地时间；历史按测试分组、显示「DC 测试 #10」并左对齐。
- 测试：npm test 367 项 365 通过、0 失败、2 跳过；新增时间事件拆分与列角色单元测试。
- 未验证：Pulse 页 SMU 偏置输入行与 Time 页多事件输入行未在平板截图验收（避免改动用户工程）；精度未验证；网页服务修复需正式 APK。

## 2026-12-01 · R-20261201-014 · P1-03 / P1-04 平板新建页面验收（插件 0.8.89）

- 在用户工程「测试流程 1」新建 Pulse I–V 页（漏极自动走 PMU1-2）与第二个时间扫描页。为演示把共享体端临时映射到 SMU3，测试后已改回「未分配」。
- P1-03 App 内执行：体端 SMU3 偏置 0.3 V、限流 1 mA，漏极 0.1→1 V 脉冲 10 点完成。指令轨迹：US → DV3,0,0.3,0.001 → TV3 = 300.16 mV → :PMU:EXECUTE → DV3,0,0 → DV3 → DE。历史显示「Pulse I–V #1 · PMU1-2」。
- P1-04 App 内执行：D 电流 0.1 s 起每 0.1 s 9 点；D 电压 0.2 s 起每 0.3 s 3 点。方案校验实时显示仪器网格 9 次读数；发布两条记录（9 行、3 行），图窗 1 自动显示本轮电流事件。
- 截图中发现并修复：SMU 偏置行缺「模式」标签导致下拉错位；采集信号行「起始时间」被压成「起…」（改为单行 6 列）；事件记录 ID 带 -e 后缀导致当前轮不自动出图；历史把同一轮的两个事件编为 #1/#2（改为按采集轮编号，事件名单列）；电压事件被画进电流-时间图（每个事件只带自身信号）；数值键盘按键无边框（覆盖 Core 按钮底色/边框）。
- 记录但未改：新建页与已有页同名（两个「时间扫描」）；「+ 新增采集信号」首次点击常只取消焦点、需再点一次；每个采集信号行重复列标题；「+ 页面」菜单图标为文字符号，与工程树 SVG 图标不一致；时间测试的时间轴从约 1.1 s 开始（KXCI TI 时间原点为主机计时，非计划 0.1 s，需另查）；脉冲图横轴最后一点贴边被裁；类型字段「IVT · 时间扫描」被截断。
- 测试：npm test 全量通过（见提交）；数据中心拆分测试补充每事件 timeSignals 断言。

## 2026-12-01 · R-20261201-015 · 时间轴排查与界面批量修正（插件 0.8.95）

- 时间轴：原生时间扫描的 timeS 是仪器时间戳（CH1T），读数无误。实测 WT 0.1 / IN 0.1 时首点 1.087 s、此后每点 0.376 s：IN 是「读数后等待」，每次读数另需积分与自动量程（本次 4 路信号、限流下限 1 nA，约 0.28 s），首点还有降档稳定约 1 s。P1-04 各信号的起点/间隔按仪器读数节拍对齐，已在「事件间隔」旁加说明，不再暗示为绝对时间。
- 1 坐标轴：轴标题按数据量级加统一 SI 前缀（电流 (pA)、(fA)…），刻度为纯数字；密集刻度隔一显示。
- 2 端口下拉截断：派生主题（APK 宿主构建）把下拉固定为 76 px，平板字号下「GNDU」「SMU 1」「未分配」被裁；此 WebView 不支持按内容定宽。插件内以更高优先级改为 90 px、14 px 字号，端口栏保持一行。
- 3 图窗标题栏图标：四个图标盒子、颜色、遮罩完全相同，差异来自图形在 24 格中的占位不同；重画为同一 16×16 范围、线宽 2/24，显示 17 px。双指缩放：Core 曲线视图的缩放状态由插件提供 getView/setView，原先未提供，导致缩放（含图上 +/−/主页按钮）无效；已补视图状态并接入双指捏合（adb 无法模拟多点触控，待手动确认）。
- 4 数值键盘缩小到约 228 px 宽、键高 30 px（Core 触屏控件高度需强制覆盖）。
- 5 多循环：同一次多循环运行的全部循环都留在图上，图例标「循环 n」；历史数据一轮一行（「DC 测试 #9 · 2 个循环」，合计行数），各循环缩进列在下面。
- 6 限值/变量/关联规格：容器 ≤720 px 才并排的阈值改为 560 px，限值列更宽（Windows 150% 缩放时编辑区约 693 CSS px，故原先变三行）。
- 7 扫描段：数值框改弹性（最小 64 px），量程下拉至少 112 px；± 按钮内容居中。
- 8 收起导航的菜单挂到文档顶层，显示在图窗之上。9 坐标默认留白 5%。10 执行前检查改为居中小浮层（约 340 px 宽）。
- 记录项：新建页面自动避开同名（如「时间扫描 2」）；只读「类型」框不再受输入宽度上限影响；采集信号行只在首行显示列标题。
- 未完成：「+ 新增采集信号」首次点击偶发无效未复现定位；「+ 页面」菜单图标仍为 Core 文本符号；逐点 DC 的多次执行/流程仍要求仪器原生执行（需单独实现主机顺序执行）；之前测试新建的第二个「时间扫描」未改名。
- 测试：npm test 全量通过；平板逐项截图（端口栏、图标、多循环历史、键盘、三列面板、收起菜单、坐标留白）。

## 2026-12-01 · R-20261201-016 · V0.3.63 统一正式构建

- 用户授权「推送完整的最新编译」。应用版本 V0.3.63（Android versionCode 55），内置原生插件 0.8.95，正式 aNNN 由同提交 Actions 分配（预计 a282）。包含 R-20261201-013～015 全部改动及派生 Android 宿主网页服务状态轮询补丁。
- 本地 npm test 365 通过、0 失败、2 跳过；独立 native plugin 测试通过。构建、签名与 Release 结果以 GitHub Actions 为准。

## 2026-12-02 · R-20261202-001 · 多工具入口与模块索引（仅文档）

- 新增 `docs/MODULE_MAP.md`（模块、入口、已核实的构建/测试命令，最后检查提交 `4c427d7`）与 `CLAUDE.md`（仅 `@AGENTS.md`，供 Claude Code 与 Codex 共用同一规则）；`AGENTS.md` 追加第 16 条指向索引与现有交接文件；`USER_REQUIREMENTS.md` 追加本条需求。
- 未新建 `DEVELOPMENT_STATUS.md`：现有 `HANDOFF.md` 与本日志已承担交接，避免两份状态互相矛盾。
- 未改源码、DKDS、工作流、版本号，不含 `[DKTS-FINAL-BUILD]`；无硬件影响。
- 测试：运行 `requirements-governance.test.cjs` 与 `final-only-build-policy.test.cjs`（结果见提交说明）。未运行全量 `npm test`（仅文档改动）。
- 未验证：`MODULE_MAP.md` 中各文件职责取自文件头、README、manifest 与 HANDOFF，未逐函数核对。

## 2026-12-02 · R-20261202-002 · 网页批注与弹层

- 基线 main `9aef48a`。插件 0.8.96 更新扫描字段伸缩、时间纵向设置与段卡片、SMU Pulse 单列分区、同排按钮高度与图标中心、端口文本宽度、折叠树支线、横向快捷图标和端口映射间距。
- 同源浏览器在 1387、1155、985、620、390 px 验证 DC、Pulse、时间、分段脉冲无横向溢出，并检查无标题的单行快捷菜单和端口映射。全量 365 通过、2 跳过；独立插件测试通过。独立宿主测试的历史记录断言在本次改动及原样导出的 main 均失败。未操作仪器或编译 EXE/APK。

## 2026-12-02 · R-20261202-003 · 两列偏置与单行 DC 参数

- 插件 0.8.97。时间偏置的量程与输出各按两列排列；逐点 DC 缩减字段的列宽下限，空间充足时量程和增减位于同一行；参数栏解除通用宽度上限。增减图形从按钮中心绘制，保留无障碍名称。更新负载与过渡方式文案。
- Chromium 同源预览在 1017 px 验证逐点 DC 六个控件同排、参数顶栏同排，按钮 28 × 28 px 且图形四边对称；在 968、1017、390 px 验证时间偏置两列，在 968 px 验证 PMU 文案。全量 365 通过、2 跳过，独立插件检查通过。本轮未操作仪器或制作安装包。

## 2026-12-02 · R-20261202-004 · 扫描单行布局与折叠菜单

- 基线 `f424768`，DKTS 原生插件 0.8.98。更新 `integrations/dkds-native/plugin.js` 与 `ui-shell.css`。Pulse I–V 每端子一行。时间偏置的量程和输出同排，计划时间扫描的五个字段同排。PMU 循环次数移入独立的重复卡片，工作区够宽时表与预览并排。
- 端子映射按三列两行排四组端子和两个操作。图窗标题栏四个图标统一细线。导航收起后，菜单从原测试图标位置向右展开，保留数据图、参数设置、执行测试三个现有入口。
- 同源 Chromium 在 390、620、972、1025、1052 px 检查布局、截图与展开动画。全量测试 365 通过、2 跳过，独立插件检查通过。独立宿主检查仍有此前记录的历史断言失败。本轮未操作 4200A、重装 Android 或制作 EXE/APK。

## 2026-12-02 · R-20261202-005 · 本地自动刷新预览与两端截图

- 基线 main `a67fc3e`（插件 0.8.98，本轮不变）。新增 `tools/dev-preview.cjs`、`tools/dev-preview-shots.cjs`、`tests/dev-preview.test.cjs`、`.claude/launch.json`；`MODULE_MAP.md` 增加两条命令。固定 DKDS `20f0568` 只读存放于 `.dkts-cache/`（已忽略）。
- 预览：`node tools/dev-preview.cjs`，桌面 `http://127.0.0.1:4173/src/index.html`，平板加 `?reactNative=1`。`ui-shell.css` 保存后原地替换、页面不重载；插件 JS 和派生主题保存后整页刷新。实测插件同步与目录重建 117～178 ms，三类文件均在浏览器确认生效，试验改动已还原。
- 截图：`node tools/dev-preview-shots.cjs <标签> [页面名]`，首页加 9 个测试页，桌面 1440×900、平板 960×640（真机 2520×1680、420 dpi 换算），20 张约 74 s，存 `dist/dev-shots/<标签>`，已目视核对页面对应正确。只截各页「扫描」首屏。
- 限制：网页平板模式没有安卓原生顶栏和系统键盘，不代替真机验收；派生主题在 App 内仍须重新编译才生效。修改 `tools/stage-dkds-host.cjs` 等构建脚本后须重启预览。本轮只用 ADB 读取平板屏幕参数和版本，未操作 4200A、安装插件或编译 EXE/APK。

## 2026-12-02 · R-20261202-006 · 工具说明与桌面更新报错诊断

- 基线 `d2546c4`。`AGENTS.md` 追加第 17 条，`HANDOFF.md` 追加「本地 UI 预览与截图」。工具代码与插件 0.8.98 不变。
- 诊断：仓库为 PRIVATE，桌面更新器匿名读取 Releases 返回 404（当时匿名额度仍有余量）。上游 `desktop/native-update.js` 的 `githubHttpError` 会把任何错误响应的 `x-ratelimit-reset` 记为 `retryAt`；`readJson` 随后按此时间缓存失败，重试时误报「GitHub API 暂时限流」。本机已用派生更新代码复现。
- 未修改更新代码，待用户选择更新来源。未操作仪器或编译 EXE/APK。

## 2026-12-02 · R-20261202-007 · 用网页发布整包更新

- 基线 `72cbbcc`。新增 `tools/publish-app-channel.cjs` 与 `tests/app-update-channel.test.cjs`；`core-pages.yml` 每次部署都带上最新正式版 EXE／APK，正式构建成功后自动再部署。`tools/stage-dkds-host.cjs` 让派生的桌面端、平板端（含 CSS 热更新）只读固定网页，并修正 404 误报限流。DKDS 上游未改。
- 测试：全量 370 通过、0 失败、2 跳过；派生更新器专项通过。本机实际下载 V0.3.63 a282 的 EXE（105419894 字节）和 APK（49413653 字节），与 Release 的 SHA-256 一致。
- 未验证：未编译新的 EXE／APK，平板 Java 改动只做了源码检查，未编译；未在两端实际走完下载安装。下次正式构建须升级到 V0.3.64。未操作仪器。

## 2026-12-02 · R-20261202-008 · 第一批界面修改（16 条）

- 基线 main `64b421d`，DKTS 原生插件 0.8.99，程序版本不变。改动：`integrations/dkds-native/` 的 `plugin.js`、`ui-shell.css`、`model.js`、`kxci-measurement.js`；`tools/dev-preview.cjs`、新增 `tools/dev-preview-demo.js`；新增 `tests/first-ui-batch.test.cjs`、`docs/UI_PREFERENCES.md`。
- 完成：图窗四图标统一画法；导航底色层级与矩形选中；收起菜单从原图标展开并去掉数据图按钮；图窗与历史按测试／流程／器件限定；历史勾选、父行、连线、框选；X／Y 自选与预设；下拉文字完整；DC 逐点和 Pulse 端子行；时间、脉冲、PMU 页并排；新一轮清除显示、同轮循环叠加（历史数据不删）。
- 实时显示：`liveRows` 保留同一阶段的较早循环，只影响显示，不改采集、保存和仪器输出。
- 预览检查：1280×860 与 960×640（平板模式），用 `?demo=1`。检查了 DC 逐点、Pulse、任意波形 PMU、时间偏置、PMU 分段、线性步进、历史、收起菜单，并用脚本查过编辑区下拉没有截断。
- 测试：全量 `npm test` 374 通过、0 失败、2 跳过；`tests/test-dkds-native-plugin.cjs` 通过。脚本模拟触摸：长按勾选、提前移动不选、长按拖动框选均符合预期。
- 未验证：真实平板的长按框选与原生下拉；4200A 实测时的清除与叠加；深色主题。未编译 EXE／APK，未操作仪器。
- 原有问题：`tests/test-dkds-native-host.cjs` 在基线就有历史断言失败，不在 `npm test` 中，本轮未处理。

## 2026-12-02 · R-20261202-009 · 第二批界面修改（11 条）

- 基线 main `cab9ae9`，插件 0.8.100，程序版本不变。改动：`plugin.js`、`ui-shell.css`、`tools/dev-preview.cjs`、`tools/dev-preview-demo.js` 与相关文档、测试。
- 完成：展开导航恢复 0.8.98 的树与引导线，保留矩形高亮；收起导航去引导线、逐级加深；抽屉与所在行同色、无外阴影；去掉 Pulse 说明文字；分隔线等粗；限值与脉冲设置单行；表与预览等高、标题栏都是 35 px；＋／− 边框改为不透明纯色，− 为红色；端子映射同行排布，焦点离开或窗口失焦时收起；本地预览默认显示演示数据，`?demo=0` 关闭。
- 分隔线原因：940 px 以下的主题规则给右侧另加一条上边框，与行边框叠成两条。演示数据原因：原来要加 `?demo=1`，且 4174 预览随会话结束被应用停掉。
- 测试：全量 `npm test` 374 通过、0 失败、2 跳过；独立插件检查通过。预览检查 1080、960（平板模式）、600 px；端子映射点外面收起已实测。
- 未验证：真实平板、深色主题、窗口失焦收起。未编译 EXE／APK，未操作仪器。

## 2026-12-02 · R-20261202-010 · 第三批界面修改（11 条）

- 基线 main `183c3fa`，插件 0.8.101，程序版本不变。改动：`plugin.js`、`ui-shell.css`、插件版本相关文件、`tests/first-ui-batch.test.cjs` 与文档。
- 完成：历史行去横线；连线改为不透明 1 px；图例居中；Y 轴与 X 轴按相同比例留白；SMU 脉冲设置单行；任意波形每段一行（窄时两行），预览不随表格拉高；− 按钮统一；收起导航高亮补满；选中条贴到引导线；历史右键导出数据或数据和图；表头各列可筛选、排序。
- 原因：连线原为 1.25 px 半透明线段，重叠处显得更粗更深。− 按钮不同是因为只剩最少行数时按钮被禁用，另有一条变浅规则，现已删除。
- 顺带修复：图窗工具栏的 PNG／SVG 导出原来报错，现可用。导出图为空时直接报错，不生成空文件。
- 测试：全量 `npm test` 与独立插件检查通过。预览在 1080×700 用演示数据检查：导出 CSV（63 行数据）与 PNG、状态筛选、任意波形表、Pulse 设置、PMU 分段、收起导航。脚本检查任意波形表宽 374 px 时单行、324 px 及以下两行。
- 未验证：真实平板、深色主题、Windows／安卓安装包里的保存窗口。未编译 EXE／APK，未操作仪器。

## 2026-12-02 · R-20261202-011 · 第四批界面修改（9 条）

- 基线 main `e4fe366`，插件 0.8.102，程序版本不变。改动：`ui-shell.css`、`plugin.js`（删除窄图窗标题换行）、插件版本相关文件与文档。
- 原因：− 原为文字字符，按钮不可用时被主题染灰，现改为绘制的红线；绿色按钮的边框在 Core 里是 32% 绿加 68% 半透明灰，DKTS 内改为不透明绿色，DKDS 未改；图窗标题错行是插件在 310 px 以下主动换成两行；历史表头粗糙是外层和内层各画一层底色。
- 预览检查（1080×700，玻璃主题亮色，演示数据）：抽屉、悬停、按钮高亮上下各 4.5 px、图窗 300／240／190 px 时标题同行、PMU 设置三种宽度下提示图标完整、绿色边框不透明、不可用的 − 为红色。
- 测试：全量 `npm test` 与独立插件检查通过。
- 未验证：完整暗色主题画面（只核对了暗色下抽屉的计算颜色）、真实平板、安装包。未编译 EXE／APK，未操作仪器。

## 2026-12-02 · R-20261202-012 · 第五批界面修改（2 条）

- 基线 main `4666920`，插件 0.8.103，程序版本不变。改动：`ui-shell.css`、插件版本相关文件与文档。
- 对齐：文本框原限宽 118 px、下拉框限宽 240 px，多行时右边不齐；参数网格内改为都填满所在列。PMU 设置单行的最小页宽由 780 改为 890 px，较窄时排两行，修正上一批“1 MΩ”被截断。
- 抽屉：底色不透明度由 62% 降到 34%，模糊由 12 px 改为 5 px，加亮边。上一批底色太实、模糊太强，后面的内容看不出来。
- 预览检查（960×700，玻璃主题亮色，演示数据）：两行四列左右坐标一致；抽屉可见模糊的坐标字；只把颜色方案切成暗色核对了抽屉。
- 测试：全量 `npm test` 与独立插件检查通过。
- 未验证：完整暗色主题、真实平板、安装包。未编译 EXE／APK，未操作仪器。

## 2026-12-02 · R-20261202-013 · V0.3.64 正式构建

- 用户明确授权编译和发布。基线 main `8868cfe`；程序 V0.3.63 → V0.3.64，Android versionCode 55 → 56，内置插件 0.8.103，预计正式序号 a295（以 Actions 为准）。
- 本次提交只改版本身份、对应测试和文档，运行代码已在前五批推送。
- 提交前全量 `npm test` 与独立插件检查通过；构建和 Release 结果以 Actions 为准。
- 未验证：安装包的真机安装与升级、真实平板、完整暗色主题、4200A 实机。未操作仪器。

## 2026-12-02 · R-20261202-014 · AI 操控界面的屏幕流光与触控轨迹

- 基线 main `69ad3ab`。新增 `tools/dkts-ai-presence.js`、`tools/dkts-ai-presence.css`、`tests/ai-presence.test.cjs`；`tools/dkts-ai-host.cjs` 在派生 Core 的内核调用处接入，`tools/stage-dkds-host.cjs` 附加样式。DKDS 上游未改，插件版本不变。
- 行为：`mcp` 与 `ai-agent` 来源的操作类调用显示四边流光，停约 2.6 秒后淡出；能找到可见控件时，荧光触控点沿弧线移动、按下并留轨迹，找不到则只显示流光，不虚构位置。只读调用不触发。用户操作不触发。覆盖层不接收点击。
- 时序：只有界面操作（切换页面、按按钮、开面板）会等触控点到位，通常不到 0.7 秒，上限 0.62 秒加系统定时误差；停止／中止／取消类和测量命令不等待。动画出错不影响原调用，原有权限检查仍执行。
- 预览检查：1080×700 与 960×640（平板模式）亮色；停止类调用耗时 2.5 ms；轨迹在动作时有、1.8 秒后清空；空闲后覆盖层隐藏；无控制台错误。轨迹用定时器代替帧驱动验证，因为预览窗格后台只有约 1.5 帧／秒。
- 测试：全量 `npm test` 378 通过、0 失败、2 跳过，含新增 3 项。
- 未验证：真实帧率与平板流畅度、完整暗色主题、真实 MCP 客户端与内置 AI 的整条链路、Windows／Android 安装包。
- 交付：这是派生宿主改动，插件热更新带不上，V0.3.64（构建中）不含本功能，需下一次正式构建。未操作仪器。

## 2026-12-02 · R-20261202-015 · 暗色抽屉去白边与动画演示入口

- 基线 main `f323a12`，插件 0.8.104。改动：`ui-shell.css`（亮边只用于亮色）、`tools/dkts-ai-presence.js`（`?ai-demo=1` 只播放动画，不调用任何操作）、插件版本相关文件与文档。
- 测试：全量 `npm test` 与独立插件检查通过。预览核对暗色抽屉阴影与演示流程。
- 未验证：完整暗色主题、真实平板、实际帧率。未编译安装包，未操作仪器。

## 2026-12-02 · R-20261202-016 · 默认布局与轨迹变化

- 基线 main `f071d7a`，插件 0.8.105。新工程默认双窗口（原四宫格），历史数据默认高 226 px（原 90）；已保存的布局不变。改动：`model.js`、`plugin.js`、`tools/dkts-ai-presence.js`、版本相关文件与文档。
- 轨迹：按速度变化，慢处粗、偏蓝紫，快处细、偏青，尾部渐细渐隐；每次弯曲方向和幅度略有不同；按时间均匀取点，低帧率也平滑。
- V0.3.64 构建失败原因：安卓任务在 APK 编译和包检查之后，安装模拟器系统镜像时报 No space left on device。同一提交只重跑失败任务，未改代码。
- 预览检查：1280×800 与 960×640（平板模式），全新存储；双窗口、历史 226 px、一轮三个循环可见；无控制台错误。
- 测试：全量 `npm test` 378 通过、0 失败、2 跳过；独立插件检查通过。
- 未验证：实际帧率、真实平板、完整暗色主题。未操作仪器。

## 2026-12-02 · R-20261202-017 · 清理编译机磁盘并重新编译 V0.3.64

- 用户明确授权重新编译和发布。基线 main `68e6ae3`。V0.3.64 从未发布，版本号不变；内置插件 0.8.105；预计正式序号 a299（以 Actions 为准）。
- 前次运行 46879165309 两次都停在安卓模拟器步骤。第一次日志写明 No space left on device；第二次 GitHub 未返回日志，原因未证实。
- 改动：`dkts-framework-contract.yml` 在安装包检查之后、模拟器之前删除编译临时文件和不用的预装工具（NDK、.NET、GHC、CodeQL），并确认 APK 仍在；清理前后和失败时的剩余空间写成注释，日志丢失时也能看到。模拟器测试不变。其余为版本信息和文档，应用代码未改。
- 测试：提交前运行全量 `npm test` 与独立插件检查。构建和 Release 结果以 Actions 为准。
- 未验证：安装包真机安装与升级、真实平板、完整暗色主题、4200A 实机。未操作仪器。

## 2026-12-02 · R-20261202-017 · 修正清理步骤后重新编译

- a299（`2421730`，运行 46885184400）失败：安卓包编译和包检查通过，但新加的清理步骤有 Bash 语法错误（`find` 的括号少了转义），模拟器没有启动，Release 未发布。提交前只检查了 YAML，没有检查脚本语法，这是疏漏。当时剩余空间 7.9 GB（已用 90%），清理尚未执行。
- 改动：修正该命令，并新增测试，用 Bash 检查工作流中每段清理脚本的语法。预计正式序号 a300。应用代码未改。
- 本地验证：在模拟目录实际运行清理脚本，临时文件被删、APK 保留。未操作仪器。

## 2026-12-02 · R-20261202-018 · 安卓端界面修正与历史数据标注

- 基线 main `cbcb891`，插件 0.8.106。改动：`plugin.js`、`ui-shell.css`、新增 `tests/history-labels.test.cjs`，以及版本相关文件与文档。
- 时间测试三种方式的减号固定为 28 px，与同行输入框等高。绿色按钮改纯绿边；「映射」外层分组的灰框去掉。
- 历史表头固定；去掉每段自带的滚动条；条目 30 px 改为 26 px；名称列加宽，长名字换行。
- 历史标注按层级：器件层有多个流程时加流程名（名字不带序号或重名时加「流程 N」）；同一流程内的同名测试按左侧顺序加 (1)、(2)；测试层不加。图例、导出和筛选用同一名称。测试改名后，历史显示新名字，原始记录不变。已删除的测试若与现有名称冲突，加「其他」。
- 同时修正：单测试图例的轮次匹配正则丢了反斜杠（`#d+`）。
- 预览检查：1000×667、760×700，亮色、暗色，并模拟安卓宿主类名；减号与输入框 28/28，条目 26，表头滚动后仍在顶部，无控制台错误。
- 测试：全量 `npm test` 与独立插件检查通过。
- 未验证：真实平板、完整暗色主题、真实多流程数据。未编译安装包（正式编译 a300 不含本轮），未操作仪器。

## 2026-12-02 · R-20261202-019 · 插件与框架边界总结

- 基线 main `21cd5d8`，插件 0.8.106。只做分析，未改业务代码、DKDS 或仪器状态。
- 固定 DKDS `20f0568` 的 SDK 校验对当前插件退出码 2：样式归属 301 条（外观 188、控件几何 64、标题按钮几何 26、Core 组件选择器 23），另有直接使用 document 1 条。
- `plugin.js` 4911 行、326 KB，约占插件脚本体积 41%；`ui-shell.css` 有 101 行含 `!important`。`model`、KXCI、计划、能力库和身份核验不访问 DOM 或 `ctx`。
- `stage-dkds-host.cjs` 有 90 余处精确文本替换，多数为品牌与更新通道。`src/shared` 与插件内 5 个同名模块均已不同。
- 未验证：在未打补丁的 DKDS 上实际运行插件；框架化后的行为只是推断。

## 2026-12-02 · R-20261202-020 · 分支 refactor/plugin-core-split：拆分插件（第 1、2 步）

- 基线 main `625f085`，插件仍为 0.8.106，未升版本。`plugin.js` 4911 行拆为 580 行，另有 19 个职责文件和 `panel-context.js`。正文按语法树搬移，只改共享变量写法（`ws.名字`）；拼回核对只有变量声明写法不同。
- 测量、KXCI、计划、模型、数据、AI、恢复文件和样式表与 main 完全相同。
- 测试：全量 387 通过、0 失败、2 跳过（新增接线检查 3 项）；独立插件检查通过。文字类测试改为一次读取全部界面文件。`test-dkds-native-host.cjs` 在 main 上已失败，分支在同一处失败（document is not defined）。
- 官方 SDK 校验与 main 数量相同：样式归属 301 条、直接使用 document 1 条，本轮没有减少。
- 界面对比：main 与分支同时运行，桌面 1440×900 与平板 960×640，9 种测试页加首页，含改参数、加减段、语言、积分、历史、树菜单、流程设置、布局。100 项的参数值和错误记录全部相同；网页内容在忽略随机编号和属性顺序后全部相同。像素差异最多约 100 个，main 与自己对比也会出现；平板时间扫描曾差 53 像素，复测两次为 0。另测坐标轴选择、窄屏端口弹窗、触屏数字键盘，相同。
- 未验证：真实平板、真实 4200A、连接后的界面、插件更新安装、手机宽度的测试页。未改 DKDS，未编译安装包，未操作仪器。

## 2026-12-02 · R-20261202-021 · 安卓端 AI 流光与轨迹覆盖整个屏幕

- 基线 main `625f085`。新增 `tools/dkts-ai-stage.tsx`、`tools/dkts-ai-mobile.cjs`；改动 `tools/dkts-ai-presence.js`、`tools/stage-dkds-host.cjs`、`tests/ai-presence.test.cjs`。DKDS 上游未改，插件版本不变。
- 原因：安卓顶栏、底栏和弹窗是原生界面，流光画在中间的网页里，所以到不了屏幕边缘。
- 做法：安卓网页只上报动作，最外层的透明层用同一份动画代码绘制。顶栏和底栏按钮登记位置；被收起的按钮落在「更多」上。抽屉、菜单和更新弹窗是独立窗口，各带一层，只由最上面的一层绘制。桌面版和网页版仍由网页自己绘制。
- 验证：真实安卓依赖下 `tsc --noEmit` 通过；全量 `npm test` 389 项，387 通过、0 失败；独立插件检查和派生更新检查通过。无头浏览器中全屏层能亮起、触控点到达坐标并回报、结束后隐藏。
- 未验证：真实平板。重点看触摸穿透、按钮坐标、弹窗内显示和流畅度。未编译安装包，未操作仪器。

## 2026-12-02 · R-20261202-022 · V0.3.65 正式编译

- 用户授权正式编译。改的是安卓外壳，需完整安装，故 V0.3.64 升 V0.3.65；预计正式序号 a304。插件仍为 0.8.106，包含 R-20261202-018 与 -021。
- 本次提交只改版本号和记录。编译、签名和发布结果以 Actions 为准，完成后补记。未操作仪器。

## 2026-12-02 · R-20261202-023 · 分支 refactor/plugin-core-split：框架代码独立（第 3 步，通信与退出保护）

- 先合并 main `4b50b36`（V0.3.65），只有两份文档冲突，两边记录都保留。另一会话在共用目录切到了 main，故本分支改用独立工作目录。
- 新增 `framework/`：`files/` 为原样复制的新文件，`hooks.cjs` 为对 DKDS 副本的接线，`README.md` 说明用法和移交方法。删除 `tools/` 下 `dkds-tcp-interactive.cjs`、`dkts-kxci-framing.cjs`、`dkts-measurement-exit.cjs`。
- 行为差异只有一处：桌面退出先发 `dkds:prepare-to-close`，没人回应时再发旧的 `dkts:prepare-to-close`；插件两个都听。新旧宿主与新旧插件可以混用。
- 构建结果对比：只有预期的 11 个文件不同（含删除 1 个），Android 通信模板逐字节相同；插件清单校验通过。
- 测试：全量 395 通过、0 失败、0 跳过（含本机 TCP 回环测试）；独立插件检查通过。`test-staged-core-updater.cjs` 直接运行时，main 与分支同样失败（版本号需要正式构建环境）。
- 界面对比（main 与分支同时运行）：完成的项目网页内容、参数值、错误记录全部相同；像素差异只出现在「运行」（main 与自己比也有）和平板数字键盘一次（单独重跑为 0）。通信面板在三种尺寸下打开并点连接，结果相同。对比程序「加测试页」一步本身有错，手机宽度测试页打不开，均未比。
- 未验证：真实 4200A 的急停、断开、异常断线；Windows 和平板真机的退出保护；Android 编译。未改 DKDS，未编译，未操作仪器，未安装。

## 2026-12-03 · R-20261203-001 · 分支 refactor/plugin-core-split：框架代码独立（第 3 步，其余四部分）

- 宿主侧：AI、Android 插件覆盖、更新、宿主缺陷和分隔条的接线移到 `framework/`。DKTS 的名称、更新地址和 AI 文字集中到 `tools/dkts-product.cjs`。`tools/stage-dkds-host.cjs` 减少约 340 行，只剩装配、品牌和预装插件。
- 插件侧：新增 `framework-unit.js`（数字键盘、弹窗开关、列表框选）、`framework-recovery.js`、`framework-update.js`。插件要装在现有宿主上，所以这三个文件先随插件发布。版本仍为 0.8.106。
- 没有搬：紧凑档、参数行、分组列表、工程树。它们主要靠样式，搬动会改变外观，留到 DKDS 里做正式 Unit。
- 构建对比：宿主侧搬完时整个结果逐字节相同；插件侧搬完后，只有 4200A 插件文件夹内 9 个文件不同。插件清单校验通过，插件包可生成。
- 测试：全量 397 通过、0 失败、0 跳过；独立插件检查通过。`test-dkds-native-host.cjs` 与 main 在同一处失败。
- 界面对比（main 与分支同时运行）：136 项完全相同。3 项只有像素差异：「运行」2 项各 34 个像素，此前 main 与自己比也有同类差异；平板数字键盘 74 个像素，位置是输入框光标，main 与自己比出现同样的 74 个。网页内容、参数值和错误记录全部相同。
- 实际操作过：改参数后等自动保存，刷新页面，工程恢复成功（桌面、平板）；历史列表框选 16 行中的 3 行（桌面、平板、手机宽度首页）。
- 44 项未比：手机宽度下对比程序打不开测试页。
- 未验证：真实平板和 4200A；AI 真实对话；插件和程序的真实更新安装；Android 编译。未改 DKDS，未编译，未操作仪器，未安装。

## 2026-12-03 · 分支插件平板实测（R-20261203-002）

- 环境：平板 DKTS V0.3.65。安装前用 root 备份应用数据到平板 `/data/local/tmp/dkts-backup-20261203.tgz`（不含缓存）。
- 测试包：由 `d67cddf` 打包，只在临时副本里把版本改成 0.8.107；分支版本仍是 0.8.106。通过应用内「插件管理」安装，重启后生效，无插件错误。
- 正常：首页除内存读数和系统 Dock 区域外与旧插件像素相同；5 个测试、24 条历史都在；列头筛选弹窗开关；触摸长按框选；数字键盘输入；连接窗口打开。
- 发现（旧版就有）：用数字键盘把 DC 步长 0.1 改成 0.2，等 8 到 25 秒后强制关闭再打开，步长仍是 0.1。0.8.107 测试包 2 次、内置 0.8.106 2 次都这样。内置版上改完 5 秒内 IndexedDB 文件没有写入，像是没有存；原因未查清，未修。此前桌面浏览器里刷新能恢复。
- 测完已恢复内置 0.8.106，步长是原来的 0.1，测试包文件已从平板删除，备份保留。
- 未验证：4200A 没有接到平板（无 eth0，ping 不通），因此运行、急停、断开、端口读取、退出保护都没测；AI 真实对话；网络更新安装；Android 编译。无仪器输出。未改代码。

## 2026-12-03 · 重开后参数页显示旧值（R-20261203-003）

- 原因：启动时编辑器先按默认工程建了草稿（dcDrafts、timeDrafts、timingDrafts）；`restoreWorkspace` 恢复工程时没有清掉，参数页继续显示默认值。存档和运行用的是真正的值，所以「显示的」和「会执行的」可能不同。`main` 与 V0.3.65 也有这个问题。
- 修复：`plugin.js` 新增 `dropDrafts()`，恢复工程前也调用。`tests/dkts-workspace-recovery.test.cjs` 加一项检查（检查源码，不是运行界面）。
- 更正 R-20261203-002 的记录：改动其实存住了，不是没存；当时存档里的步长是 0.2，不是 0.1；「测试包文件已从平板删除」也不对，当时没删掉。脚本取错位置曾误读存档，已重读。
- 平板验证：旧内置 0.8.106 显示 0.1（存的是 0.2）；装带修复的测试包（仍标 0.8.107）后显示 0.2；改回 0.1 再重开显示 0.1。这次两个测试包文件已删除并核对。平板现在运行这个测试包。
- 测试：`npm test` 398 通过、0 失败、0 跳过；独立插件检查通过。
- 分离程度：上次和这次都是「分支插件 + 旧程序 V0.3.65」，不能证明插件和 core 已分离。`framework-unit.js`、`framework-recovery.js`、`framework-update.js` 仍在插件包里；`framework/` 里的程序部分只在构建时加入，没有装到平板上。
- 未验证：时间页、脉冲页重开后的显示（同一修复，未单独操作）；4200A；Android 编译。未合并 `main`，未改 DKDS。

## 2026-12-03 · 剩下三部分从插件搬进主程序（R-20261203-004）

- 改动：`framework-unit.js`、`framework-recovery.js`、`framework-update.js` 移到 `framework/files/`，由 `framework/plugin-services.cjs` 接成 `ctx.ui.parts`、`ctx.recovery`、`ctx.packages`。插件清单要求这三项。版本仍为 0.8.106。
- 测试：`npm test` 399 通过、0 失败、0 跳过；独立插件检查通过。新增检查：插件包不含框架代码；没有这些能力的主程序拒绝插件。
- 新主程序 + 新插件：与 `main` 对比 183 项。135 项相同（HTML 忽略空行；新主程序多三个脚本标签，留下三行空白）。4 项只差像素，网页内容、参数值、错误记录相同：「运行」3 项 103、47、50 像素（此前 main 与自己比也有此类差异，这次未重跑自比），平板数字键盘 74 像素（此前 main 与自己比相同）。44 项手机宽度测试页对比程序打不开，未比。改参数后刷新恢复、框选、数字键盘都包含在内。
- 旧主程序 + 新插件：拒绝加载，列出缺少 `ui.parts`、`recovery`、`packages`；其余 11 个插件正常，停在「当前主界面不可用」。重试时另有「模块重复定义」报错。
- 新主程序、不带 4200A 插件：正常启动，控制台无错误。
- 合并前必须解决：插件更新通道由新旧主程序共用。旧主程序（V0.3.65 及以前）会下载新插件，下次启动加载失败，4200A 页打不开，要手动「恢复内置版本」。平板装着标为 0.8.107 的测试包，下个正式插件版本必须高于 0.8.107。
- 未验证：平板真机、Windows 正式程序、真实 4200A、真实更新安装、AI 真实对话、Android 编译。未合并 `main`，未改 DKDS，未操作仪器。

## 2026-12-03 · 新旧主程序的插件更新地址分开（R-20261203-005）

- 新插件只读 `/plugin-2/`。旧地址 `/plugin/` 每次从正式发布 `dkts-v0.3.65-a304` 取 0.8.106 插件包原样放上；大小或 SHA-256 不符时停止发布。改动在 `tools/publish-plugin-channel.cjs`、`core-pages.yml`、`plugin-update.js`。
- 测试：`npm test` 400 通过、0 失败、0 跳过；独立插件检查通过。本机实际生成两个地址：旧地址的 `latest.json` 和插件包与现在网上的逐字节相同，新地址放的是新插件。
- 合并前：如果 `main` 又给旧程序发布了新插件，要更新 `OLD_HOSTS` 记录。正式插件版本要高于 0.8.107，`main` 合并后 `/plugin-2/` 才会上线（现在是 404）。
- 仍会出问题的情况：在旧程序里手动安装新插件包；装了新插件后把界面或程序退回旧版。都要点「恢复内置版本」。
- 未验证：GitHub Actions 实际发布、真机检查和安装更新。未合并 `main`，未编译，未改 DKDS，未操作仪器。

## 2026-12-03 · 测试 APK（R-20261203-006，未完成）

- 正式签名只在 GitHub，规定只用于 `main` 正式发布；没有绕过。测试版改用独立包名 `studio.dk.testsplit`，准备与现有程序并排安装，不覆盖。因此测不到「覆盖安装后数据保留」。
- 本机编译两次都失败，没有 APK：第一次缺 Java 17（在临时副本改用 21）；第二次缺 Android NDK，`ndk/27.1.12297006` 是空壳，需下载。等用户同意。
- 平板：只做了备份 `/data/local/tmp/dkts-backup-20261203b.tgz`，没有安装，现有程序未变。未改 DKDS，未操作仪器。

## 2026-12-03 · 测试 APK 编译并在平板实测（R-20261203-006）

- 用户同意后下载 NDK 27.1.12297006，编译时自动装了 CMake 3.22.1。本机编译成功；改动只在临时副本：包名 `studio.dk.testsplit`、名称「DKTS 分支测试」、Java 21、Kotlin 目标检查改为警告、只含 arm64、调试签名。APK 未发布。
- APK 内的插件文件抽查 4 个，与分支相同；三个框架脚本在主程序里，插件文件夹没有 `framework-*`。
- 平板实测（真正的新主程序 + 新插件）：首页正常；插件管理 12 个启用、0 错误；数字键盘把 DC 步长 0.1 改成 0.2，强制关闭再打开仍显示 0.2；新增的 PUND 页重开后还在；列头弹窗、连接窗口能打开。
- 原程序：版本仍是 V0.3.65（100304），数据与安装前备份只差系统写的 `last-exit-info`（不比缓存）。
- 未验证：历史列表框选（测试版没有历史数据，仅电脑上测过）、覆盖安装后数据保留、真实更新安装、真实 4200A、退出保护、AI 对话、Windows 程序。未合并 `main`，未改 DKDS，未操作仪器。
- 电脑上的编译文件夹 `D:\dkts-apk` 未删。

## 2026-12-03 · 分支测试版接 4200A 实测（R-20261203-007）

- 环境：平板「DKTS 分支测试」（新主程序 + 新插件），4200A S/N 1498377；测试时原 DKTS 已强制关闭。
- 第一次连接失败：测试版没有 root，不能像原程序那样给 eth0 设 169.254 地址。用 adb 设了同样的地址和路由，测完已撤掉。没有给测试版 root，所以「自动设地址」没测到。
- 连接和端口扫描正常：6/6 端口（4 个 SMU、2 个 PMU 通道）。RPM 接线按用户 12 月 1 日确认的填写：PMU1-1↔SMU2，PMU1-2↔SMU1。
- DC：SMU1 0 到 1 V、步长 0.2 V，栅极 0 V，限流由默认 10 mA 改成 1 mA。跑完 2 次，各 6 点；2 次原始读数不同，第二次存下的数据与仪器回应逐位相同。电流最大约 −0.82 nA，原因未查，没有与旧版对照。
- 时间扫描：全程 0 V，9 点，正常完成。
- 停止：2 次都成功，1 次在设置阶段，1 次在测量中（ME1 后发 ME4）。测量中那次和第二次 DC 的关断命令仪器都回应 ACK；没有另外量输出电压。
- 历史框选：选中 3 条中的 2 条 DC。界面断开成功；强制关闭再打开，3 条历史还在。
- 未验证：测量中拔网线、测量中退出程序、PMU 脉冲、AI 对话、覆盖安装、真实更新、Windows。未合并 `main`，未改 DKDS，未改代码。

## 2026-12-03 · 框架归框架、插件归插件（R-20261203-008）

- 绿色按钮：在 Unit 的按钮样式里直接修，不再由插件补。可见变化 1 处：绿色添加按钮（如 DC 页「新增扫描段」）平时的边框由浅绿变为纯绿，与悬停时一致，等用户确认。
- 4200A 样式从主程序移到插件 `ui-page.css`；框架里的 KXCI、`dkts` 名字全部改成通用名，并有测试防止再混入。
- 工程树、分组列表、收起导航抽屉、小提示框、数字键盘、框选成为框架 Unit 部件，样式在 `framework/unit/`，插件通过 `ctx.ui.parts` 使用。
- adb 点击亮灯：`tools/adb-tap.cjs` 与 `AiStage.tsx`。只有单元测试；TypeScript 没编译，没装到平板。
- 回退一次并修正：小提示框改写后插件无法启动，`npm test` 的 402 项没发现。已修，新增 `tests/plugin-activates.test.cjs`，植入同一错误能抓到。`tests/test-dkds-native-host.cjs` 在 `main` 上本来就失败；这次只修到启动和绘制通过，后面的旧断言仍失败，没动。
- 对照 `main`：216 个场景（桌面、平板、深色、Aurora、Glass；含悬停、按下、焦点、键盘、框选、抽屉）。输入值和错误全部相同；样式差异只有上面的绿色按钮；HTML 差异只有通用改名、属性和类名顺序。个别动作在某些页面点不到（例如部分页面的端口、语言、坐标轴选择），这些没有覆盖。有 4 张图的像素差比绿色按钮多几十个点，样式相同，未查原因。
- 6 个被排除的 DKDS 分析插件：放进新框架和 `main` 框架，各 6 个页面、两种尺寸，逐元素相同（内存读数除外），0 错误。没有导入真实数据做分析。原版 DKDS 没有直接运行。
- `npm test` 403 通过、0 失败。
- 未做：紧凑参数行和图表标题栏的 Unit、42 处 `!important`、3 处直接用全局对象。未编译 APK/EXE，未操作仪器，未改 DKDS，未合并 `main`。

## 2026-12-03 · 清掉剩余部分（R-20261203-009）

- 用户同意保留纯绿边框。
- 3 处绕过接口改走正式接口：历史跳到数据中心、图表复制、插件更新。更新接口只允许插件安装自己，有测试。
- 紧凑参数行、图表标题栏、行尾加减按钮、显示隐藏成为框架部件。
- 插件 42 行 `!important` 全部去掉：通用的进框架样式，4200A 专用的进 `ui-page.css`。框架在元素上直接写了显示方式和间距的 3 处，用 `setShown` 和样式默认值处理。
- 4 条旧测试改为检查新写法（原来要求必须有 `!important`，或检查旧的隐藏写法）。
- 对照 `main`：216 个场景，输入值和错误全部相同。样式差异只有：绿色添加按钮（已同意）、减号按钮多一个等于自身高度的上限（大小不变）、端口下拉框一个不起作用的间距值（比较时忽略）。HTML 有预期的改名和隐藏写法变化。1 个场景第一次超时，重跑通过。运行中画面和数字键盘有几十个像素的差，样式相同，未查原因。
- 6 个分析插件在新框架和 `main` 框架上仍逐元素相同，只差内存读数；没有导入真实数据。
- 未验证：平板、Windows 程序、真实插件更新安装、adb 跑马灯、4200A。未编译，未改 DKDS，未合并 `main`。

## 2026-12-03 · 编译分支测试版并在平板检查（R-20261203-010）

- 代码 8a10df7，包名 `studio.dk.testsplit`，版本号 100400，只含 arm64，调试签名，没有发布。编译一次成功，移动端 TypeScript 检查在 `src/ai` 和 `App.tsx` 没有报错。编译改动只在 `D:\dkts-apk` 的副本里，文件夹未删。
- 覆盖安装成功：首次安装时间没变，工程和 3 条历史都在。APK 内 4 个插件文件与分支相同。
- adb 跑马灯：两次点击都先亮灯，有光点和轨迹，随后自动熄灭；没有点运行按钮。
- 平板上正常：首页、DC 参数页、数字键盘打开、收起导航和抽屉、历史长按选中、强制关闭后重开、历史跳到数据中心。日志没有崩溃。
- 收起导航后的一张截图里箭头朝左，下一张朝右；电脑上与 `main` 相同，未与平板上的原程序对照。
- 原 DKTS：版本 100304 和更新时间未变。测完已关闭测试版。
- 未验证：4200A、真实插件更新安装、图表复制、插件管理列表、Windows 程序、分析插件的真实数据。未改 DKDS，未合并 `main`。

## 2026-12-03 · 箭头、数字键盘与解耦审查（R-20261203-011）

- 导航箭头 12.5px 改为 24px。收起后按着或有焦点时箭头方向不翻转（`main` 也有）已修。
- 数字键盘：层级提到最上面，不再被图遮挡；标题栏 42px 改为 33.6px；宽 228 改为 251px，按键和字放大 10%。
- 补键盘：DC 限值表 I、V；旧扫描页重复次数；弹窗里的数字框（框架部件 `serveDialogs`，只在触摸屏生效）。逐页扫描后，其余没有键盘的可编辑框都是文字框（名称、公式、逗号列表、Outputs）。Ref (V) 在参考端接地时是只读，固定 0。
- 验证：1180×740 触摸模拟下实测打开、输入、完成；`npm test` 404 通过 0 失败；`test-dkds-native-plugin.cjs` 通过；对照 `main` 216 个场景，新差异只有箭头、键盘和数字框的键盘属性。旧扫描页重复次数框没有实际点过；弹窗用框架的同一个弹窗接口测，没有从 4200A 页面按钮进入。
- 审查（未改）：插件仍有不符合 DKDS 插件规定之处：`ui-*.css` 约 122 处颜色、边框、圆角等外观声明，10 种以上 Core 内部类名；`window.DKTSHardwareCapabilities` 全局对象；`panel-history.js` 直接判断 `ReactNativeWebView`；17 处直接 `addEventListener`。框架以补丁形式放在 DKTS，未进 DKDS。
- 未验证：平板真机、Windows 程序、4200A。未编译，未改 DKDS，未合并 `main`。

## 2026-12-03 · 清理插件不合规处（R-20261203-012）

- 外观：插件两个样式文件里 150 处颜色、边框、圆角、阴影、字体改为框架的外观名称（`framework/files/src/core/ui/look.js`，75 个）。展开后与改前的 644 条规则逐条比较，差 0 条。
- 全局变量 `window.DKTSHardwareCapabilities` 去掉，改用插件自己的模块表。
- 平台判断从 `panel-history.js` 移到框架部件 `openActivity`。
- 事件监听：挂在 window 上的长期监听全部改用 `ctx.ui.dom.on`，停用插件时全部移除（以前 1 处没有移除）。挂在元素自己身上的保留：规定只要求长期监听走框架，元素删除时它们一起消失。
- 新增 `tests/plugin-rules.test.cjs`，防止再混入。
- 保留未改：插件仍有控件尺寸、行高，仍按名字引用一些 Core 内部类名；导出图片仍直接创建 SVG 节点、读取页面背景色（Core 没有对应接口）；4 个端子颜色是数据颜色，由插件定。
- 验证：`npm test` 405 通过 0 失败；`test-dkds-native-plugin.cjs` 通过；对照 `main` 216 个场景，输入值和错误全部相同，没有新的差异种类。对比工具每次约有 11 个场景不可靠地显示完全相同，每次不是同一批。历史跳到数据中心在浏览器里能打开。
- 未验证：平板上的跳转（先试嵌入的分支）、Windows 程序、4200A。未编译，未改 DKDS，未合并 `main`。

## 2026-12-03 · 尺寸和部件名归框架，编译并安装分支测试版（R-20261203-013）

- 控件大小、行高 64 处改为框架外观名称，数值用 DKTS 现在的；Core 内部类名在样式和脚本里全部改用公开部件名（`:dkds(...)`、`ctx.ui.parts.part`）；图窗导出图片的节点操作移到框架。展开后 644 条规则只有 5 条写法不同（逻辑宽度改物理宽度、去引号），意思相同。
- `tests/plugin-rules.test.cjs` 增加相应检查。`npm test` 408 通过 0 失败；`test-dkds-native-plugin.cjs` 通过；对照 `main` 216 个场景，没有新的差异种类，输入值和错误相同。
- 编译：51ef718，包名 `studio.dk.testsplit`，100401，只含 arm64，调试签名，未发布；第一次失败是本地脚本把两行设置连在一起，改后成功。覆盖安装，首次安装时间和 3 条历史都在。原 DKTS（100304）没有变。
- 平板实测正常：启动、导航收起和展开的箭头、历史跳到数据中心（状态栏无报错）、时间扫描键盘完整盖在偏置预览上、强制关闭后重开。日志没有崩溃和未知名称。没有点运行按钮，没有操作 4200A。
- 剩余：插件自己页面的布局（网格、间距、各栏宽度）和 4 个端子颜色按规定由插件定。框架仍以补丁形式放在 DKTS，约 150 处接线未写进 DKDS。
- 未验证：导出图片、弹窗键盘、DC 限值键盘在平板上；Windows 程序；插件更新安装；新版 4200A 测量。未改 DKDS，未合并 `main`。

## 2026-12-03 · 导航箭头高亮被截断（R-20261203-014）

- 原因：触摸屏上按钮高 44px，上边伸出导航滚动区 4px 被切掉。
- 改为高亮 30×30px，上下各留 7px，点击范围仍是 44px 高；只在触摸屏生效，电脑尺寸和其他元素位置不变。
- 验证：触摸模拟下展开、收起两种状态，高亮上边都在可见区内 3px；对照 `main` 首页 42 个场景只有箭头按钮有差异；`npm test` 408 通过 0 失败；`test-dkds-native-plugin.cjs` 通过。
- 未验证：平板真机（未重新编译）。未改 DKDS，未合并 `main`。

## 2026-12-03 · R-20261203-015 · 试用反馈六项

- 端口：分离框架时丢了优先级，窄屏下端口设置和“映射”同时出现（本分支的退步）。现由框架 `fitOrFold` 按实际空间二选一，永不换行。横屏平板（960 宽）`main` 原本分两行，现在一行放下完整端口。
- 测试标题栏：以前只在宽于 900 px 时隐藏；现已删除整个部件和样式。
- 历史列表：表头与勾选框左对齐；表头文字到分隔线 5.25 px、首行文字 4.9 px；测试分组行改为带勾选框和层级线的一级，循环为第三级，字体与条目一致。只有一个测试时不加分组行。
- 表头拖动换位、拖边缘改宽度，存在本机，属框架 `createGroupedList`。鼠标和触摸均测过，重载后保留，点按仍打开筛选菜单。
- AI 灯：程序内 AI 停止操作 20 秒后才熄灭；adb 操作 60 秒后熄灭，`adb-tap.cjs <设备> end` 可立即结束。
- 验证：`npm test` 406 通过、2 跳过、0 失败；插件测试通过；与 `main` 对比约 230 个画面，除上述改动和以前已确认的差异外无其他样式变化（新增竖屏 640×960；玻璃主题最后几项未跑完即停止）。
- 未验证：Windows 程序、4200A 实机。平板安装结果见下一条。

## 2026-12-03 · R-20261203-015 · 测试版 100402

- 来源 `5acc221`。本机编译成功，APK SHA-256 `41beab79f20ca0ff29cff3e02ce22cb9ef8fcdc827a865f90860ba6334036de3`。正式发布流程只认 `main`，所以发布为预发布 `split-test-100402`；标签和文件名不符合更新通道规则，正式版不会提示更新。
- 平板已覆盖安装 100402（数据保留）。安装后平板锁屏，界面未在真机上检查。
- 以前的 DKDS 分析插件 6 个（脉冲、共振工作台、共振检测、输运算法、TER、Vth）已从固定版 DKDS 打包；平板拒绝 `builtin.*` 外部包，故 5 个改 ID 为 `com.dkds.*`，代码不变。在平板模式预览中 6 个都能启动、无错误。安装包已放到平板 `Download/DKDS-plugins`，**还没装进程序**，需解锁后进行。

## 2026-12-03 · R-20261203-015 · 真平板检查与测试版 100403

- 平板（横屏）实测：端口栏与“导航”同一行；历史层级、对齐正常；触摸拖动换列、改宽成功；AI 灯在操作间不灭，`end` 可熄灭。
- 6 个 DKDS 分析插件已装进测试版，升级到 100403 后保留（18 个插件，错误 0）；共振、TER、脉冲、Vth 四个页面都能打开（空数据，未跑分析）。脉冲空图的灰底是固定版 DKDS 自带颜色 `#1d232e`。
- 修正 `76f44cf`：触摸屏分隔线上下间距 25/19 像素改为 25/24；拖完后竖线不再残留。100403 由该提交编译，APK SHA-256 `10c84e69343c5412a9de87e7e1919d68d4307af9960af1a83a4b1a238e17dc8c`，预发布 `split-test-100403`。
- 未验证：真平板竖屏（只在电脑模拟）、分析插件用真实数据、Windows 程序、4200A。没有点运行按钮。

## 2026-12-03 · R-20261203-016 平板试用反馈 8 项（分支 refactor/plugin-core-split，测试版 100405）

1. 空图灰底：Core 的空图（没有数据的 D3 图）底色改为透明；有数据的图不变（`framework/fixes.cjs`）。
2. 历史分隔线：原来边线和阴影各画一条，现只留一条；平板为 1 个物理像素。
3. 双指缩放：根因是每次重画都会换掉手指按着的图形，之后的移动事件发给已移除的节点，到不了图窗。现在直接监听按下时的节点，按起始距离计算倍数；缩放期间不重读数据。
4. 数据点：Core 曲线新增 `pointMarks`，每条曲线只画一个路径，大小随屏幕上相邻点距、图窗面积和点数变化；太密时只画线，放大后重新出现。4200A 上限 8000 点（原 600 点）。
5. 图标：线宽一直相同；Aurora 主题把中间两个按钮画得更暗（154/165/184 对 197/204/218），所以看着粗细不同。四个图标和箭头改用同一颜色、同一透明度、同一高度；文件图标在触屏上对齐像素格。
6. 数据归属：插件清单新增 `data.assignment: "explicit"`，「全部分析」不含 4200A；导入数据只有点名给 4200A 才显示。4200A 自己的测量记录不变。
7. 长按菜单：抽屉的「点在外面就关闭」没把无锚点的菜单算作内部，按下即关抽屉并吃掉点击。已改为菜单内按下不算外部。
8. 读取速度：SMU 一组 8 点读满后不再停 100 ms；PMU 每块由 128 点改为测量中 512、结束后 1024（协议上限 2048）。命令、限值和停机顺序未改。

验证：npm test 409 通过、2 跳过、0 失败；插件测试通过；新增 `tests/framework-fixes.test.cjs`。电脑浏览器模拟触屏：张开 3.6 倍，图放大 3.6 倍。三种主题、明暗两套下图标颜色一致。平板 100404：菜单点击、用途开关、空图、数据点、分隔线；平板 100405：四个图标竖线均为 3 像素、亮度 240。
未验证：平板真机双指（adb 不能模拟两指）、第 8 项的实机速度（4200A 未接）、Windows、竖屏。未写 DKDS，未合并 main，未编译 EXE。

## 2026-12-03 · R-20261203-017 数据图内置能力与框架中英文（分支 refactor/plugin-core-split，测试版 100406）

1. 双指缩放移入框架 `core/ui/plot-pinch.js`：曲线图（Core scientific-curve）和图表（D3 图表，其他插件用）都自带；4200A 里的代码已删除。缩放期间曲线图不重读数据；没有自己视图的曲线图由 Core 保存视图。
2. 数据点半径系数加倍（四窗口 ≈ 原单窗口），上限 4，下限 .75 以下只画线；仍随图窗大小和点数变化。
3. 图窗图标样式移入 `framework/unit/parts-state.css`：位置、视图、数据、文件四个图标同一网格、线宽和透明度（.58，悬停 .9），无箭头，按钮宽 28、间距 2；插件用 `ctx.ui.parts.plotIcon` 加视图和数据图标。高度仍由 Core 规定。
4. 语言服务 `ctx.ui.parts.language`（`framework/language.cjs`、`language-runtime.js`、`language-translate.js`）：状态栏「主题」右侧一个按钮（中文时显示 EN，英文时显示 中文），重启保持，多窗口同步。界面按词表翻译文字和提示；插件可登记自己的词表。安卓外壳用同一份翻译代码（`framework/language.ts`）。4200A 工具栏按钮已删，旧设置迁移一次。词表：框架和内置插件约 1450 条、4200A 约 1440 条、6 个 DKDS 分析插件约 500 条（暂放框架，写入 DKDS 时应移回各插件）。平板上被截断的英文改短：Nav、Time、C–V。

验证：npm test 414 通过、2 跳过、0 失败；插件测试通过；新增 `tests/framework-language.test.cjs`。电脑浏览器（1440×900、平板 960×640）：9 个模板的各标签页、数据中心、插件管理、更新、导入窗口英文下无残留中文，切回中文正常；平板尺寸英文无截断。三种主题明暗两套下图标颜色一致。双指模拟对 D3 图表和 4200A 曲线图均有效。安卓外壳翻译代码单独验证通过；100406 编译成功，APK SHA-256 `80dcd473bac92f73b113eff1ca73097071e0f40d2a243b9ba8607ad6fcc57eb8`。
未验证：平板当时网络不可达，100406 未安装、未截图；真机双指；开发者调试页未翻译；系统对话框和通知；Windows；4200A 实机。自己起的名字若大部分是已知词语，英文下显示时也会被翻译（数据不变）。未写 DKDS，未合并 main，未编译 EXE。

## 2026-12-03 · R-20261203-018 合并到 main（第一步）

用户确认界面并授权同步。分支 `refactor/plugin-core-split`（37 个提交）快进合并到 DKTS `main`，未使用发布标记，未编译安装包。旧程序仍从 `/plugin/` 取 0.8.106；新插件只发布到 `/plugin-2/`。DKDS 写入另行进行：以 `dev`（v3.72.4）为底，不带 KXCI 专用的 `noReply`，4200A 插件没有使用它。
未验证：4200A 实机；Windows 真机；平板由用户自行安装确认。

## 2026-12-03 · R-20261203-018 通用框架写入 DKDS（第二步）

DKDS `main` 快进到 `b7985b38`。底是 `dev`（v3.72.4），因为 `main` 原停在 v3.71.115；`dev` 未动，没有触发编译或发布。另带入 4 个关机测试修正。没有带 KXCI 专用代码。
写入：`framework/` 的全部通用部分。未写入：`update.cjs`（DKTS 的更新地址和版本规则）、`ai/kernel.cjs` 的测量流程与 AI 限制（会禁掉 DKDS 用 AI 写插件）。
为符合 DKDS 规则改写：运行时样式走 Style Gate；画图文件和词表拆小；窄屏样式归到导航样式；按钮样式不碰输入框。
验证：DKDS test 547 项、check 527 项，只有改动前就不过的 2 项不过（主窗口关闭的文字检查、内存对比）；安卓 tsc 通过；浏览器打开无报错，语言来回切换正常。
未验证：DKDS 在真 Windows 和安卓上的运行。DKTS 仍用原来固定的 DKDS 加 `framework/`，界面行为不变；改用新 DKDS 并删除重复代码尚未做。

## 2026-12-03 · R-20261203-019 DKDS 与 DKTS 里的 DKDS 比对一致

DKDS `main` 到 `fbda9699`。补齐：安卓隐藏系统状态栏、AI 按钮名、测量状态优先显示、AI 测量流程和随工程保存的对话。AI 说明改由 4200A 插件提供（能力名 `studio.workflow`，来源 `studio-ai-agent`、`studio-mcp`）。
AI 可安装和启用插件。有测量插件时，AI 不能直接调用底层功能、运行自动化测试、停用或卸载插件，以免绕过测量授权。
剩余差别：更新地址和版本规则、产品名和图标、默认打开 4200A、KXCI 专用的只写 TCP（4200A 插件未使用），以及为符合 DKDS 规则拆分的文件。
验证：两边装同样的插件，电脑 1440×900 和平板 960×640、浅色和深色，共 68 个画面：元素、位置、样式差别为 0；像素差别只有内存读数和 1–2 级色差。DKDS check 527 项全过，test 547 项中 2 项不过（改动前也不过）；DKTS 414 项全过。
未验证：真平板、真 Windows、4200A；安卓原生外壳只做了类型检查，未编译。

## 2026-12-03 · R-20261203-020 DKTS 直接使用 DKDS main

DKTS 由 DKDS `main` 的提交 `277295ab`（V3.72.4）生成，提交只记在 `tools/dkds-pin.json`。`node tools/dkds-source.cjs update` 换到 DKDS `main` 最新提交，并同步改工作流；换后仍须跑测试并比对界面。不自动跟随，以免未验证的 DKDS 改动进入 DKTS。
`framework/` 已删。DKTS 只加：4200A 插件、名称、图标、版本号、更新地址和规则（`tools/dkts-update.cjs`）、默认打开 4200A、旧插件关闭检查的旧名称、启动自检。
框架自己的测试归 DKDS；DKTS 保留插件边界、AI 限制、TCP 完整收包、退出保护、恢复和安装测试，直接测 DKDS 的真实文件（首次运行须联网取得 DKDS）。插件使用说明移到 DKDS `docs/UI_PARTS.md`。修正 `npm start` 检查一个已不存在的字段而无法启动的旧错误。
验证：npm test 402 项全过（原 414 项，减少的是归 DKDS 的框架测试）；更新器测试通过；同源预览生成成功；电脑 1440×900、平板 960×640，浅色和深色共 68 个画面：元素和样式差别 0，像素差别只在内存读数（33 个画面），无报错。安卓测试包 100407 编译成功，SHA-256 `7fa3d687aefd62c4229e186381f50af83e73307b5d51d78f9d1460c59615f6a9`。
未通过：`tests/test-dkds-native-host.cjs` 第 195 行（「I–V 扫描」标题），改动前同样不过，不在 npm test 内。
未验证：100407 未安装到平板；真 Windows；4200A 实机。未使用发布标记，未编译 EXE。

## 2026-12-04 · R-20261204-001 修好 test-dkds-native-host

没有删：它检查插件能启动、错误参数会禁用运行按钮、参数能存进工程、原始数据能导出，日常测试也靠它。失败都是测试没跟上已有的改动：不显示测试标题栏、数据指定后才进 4200A、历史列表按测试名显示、图窗多了自定义类型、漏极用 PMU 时栅极 SMU 为固定偏置、每个信号有自己的点数。已改，并整个放入 `npm test`。程序代码未改。
未验证：真平板、真 Windows、4200A 实机。

## 2026-12-04 · R-20261204-002 发布 V0.3.66

版本 V0.3.66，插件 0.8.107（0.8.106 之后插件改动很多，须用新号；旧程序仍从 `/plugin/` 取 0.8.106）。DKDS `277295ab`。用 `[DKTS-FINAL-BUILD]` 编译 EXE 和 APK。发布后删除远端分支 `refactor/plugin-core-split`（内容已全部在 `main`）。
未验证：真平板、真 Windows、4200A 实机、真实更新安装。用户知道这些未测，要求发布。

## 2026-12-04 · R-20261204-003 发布 DKDS V3.72.6，清理本地编译文件

DKDS `main` 和 `dev` 均为 `2b2c868a`。V3.72.5 的 Windows 编译失败：改动不合 DKDS 代码规则，推送前没跑 `architecture:hygiene`；V3.72.6（`3213c988`）修好。V3.72.6 的 Windows 编译又失败：流程要下载 DKTS 源码来试装插件，而 DKTS 是私有仓库。经用户同意删掉这两步（`9e1b56ae`）；以后 DKDS 发布时不再检查 4200A 插件，由 DKTS 自己检查。
GitHub 编译触发延迟约 13 分钟，期间手动启动的编译被取消。安卓第一次重编因下载不到 foojay 插件失败，重新运行后成功。
发布：v3.72.6（预发布，a1057）。EXE 116735819 字节，SHA-256 `408819bde6b503650c32bb875f0653f966dcf0860933753ccaafd1e570a45f53`；APK 33066392 字节，SHA-256 `04c00b4967eb4fb97291ea00767770f278805199070104b8012e5e8a21d5ef7e`（均为 GitHub 登记值）。
本机已删：`D:\dkts-apk`、7 个测试 APK、`dist` 里的插件测试文件夹、旧插件包和临时编译目录；保留 `dist/bench` 数据、正在使用的预览目录。以后不在本机编译 EXE／APK。
DKTS 仍用 DKDS V3.72.4（`277295ab`），程序未改，未编译。本轮只改文档，未跑 DKTS 测试。
未验证：两个安装包的真机运行、4200A 实机。

## 2026-12-04 · R-20261204-004 发布 V0.3.67

固定的 DKDS 从 V3.72.4（`277295ab`）换到 V3.72.6（`2b2c868a`）：语言切换改用共享页面监听，脚本加载顺序调整。插件不变，仍为 0.8.107。npm test 402 项全过。用 `[DKTS-FINAL-BUILD]` 由 GitHub 编译 EXE 和 APK，本机未编译。
未验证：真平板、真 Windows、4200A 实机、真实更新安装。

发布结果：V0.3.67 a311（提交 `52a97228`，Actions 47245939131 成功，标记为预发布）。EXE SHA-256 `90f5d18f89df4686eb138ea2c3dafdee8668394caae4cae96af84e7ced74194b`，APK SHA-256 `03c5c34372e31474a4f234fc35e5266e4706b9625bf9cdaf5dac9ac0aae19341`；从更新通道下载后核对，与 GitHub 登记值一致。APK 固定签名由 Actions 核对通过。插件 0.8.107 与 V0.3.66 的文件完全相同。

## 2026-12-04 · R-20261204-005 一份框架、两个产品（第一步）

- 实验室版设置集中到 `product.json`：名称、图标、包名、默认工作区、插件位置、更新地址。`tools/stage-dkds-host.cjs` 不再写死这些值。改动前后用同一个 DKDS 生成的 DKTS 目录逐文件比对，完全相同。
- `tests/repo-boundary.test.cjs`：DKTS 里不许有 DKDS 框架文件夹，不许有从 DKDS 复制来的文件；已试过放一个复制文件和一个框架文件夹，都被拦下。旧外壳和旧网页还用着 8 个复制的绘图文件（`web/vendor/dkds/`），先列在名单里，以后随旧外壳一起删除，名单只能减少。
- AGENTS.md：加「改哪里」对照表；第 1 条改为框架问题去 DKDS `main` 改，发布 DKDS 仍需用户同意；第 13 条不再在 DKTS 派生构建中修补 Unit。
- DKDS V3.72.7（`fb44c8b8`，只推 `main`，未推 `dev`，所以没有发布）：新测试 `tests/test-dkds-no-product-code.js` 拦下进入 DKDS 的仪器和 DKTS 代码；修正 SUPER 页说明里写死的产品名（原来 DKDS 的英文翻译因此对不上）；AGENTS.md 加「改哪里」。DKDS 检查 527 项通过；完整测试除已知失败 `test-v371115-plot-export-desktop-lifecycle-brand` 外全过，`test-v36878-column-access-benchmark` 偶发失败，单独重跑两次通过。
- DKTS npm test 405 项全过。DKTS 仍固定 DKDS V3.72.6，未编译。
- 未做：自动跟随 DKDS（等用户决定自动发布还是确认后发布）；删除旧外壳和旧网页。

## 2026-12-04 · R-20261204-006 实验室版自动跟随 DKDS，确认后发布

- `tools/follow-dkds.cjs`：`check` 找比当前更新的 DKDS 正式版（`vX.Y.Z` 且同时有 EXE 和 APK）；`apply <commit>` 换到那个 DKDS 提交，DKTS 版本号加一、安卓 versionCode 加一。`tools/dkds-source.cjs update <commit>` 可指定提交。
- `.github/workflows/follow-dkds.yml`：每小时运行。有新版就换版本、跑测试、推送 `main`，再启动编号流程和编译（hold=true）。GitHub 机器人推送不会自动启动其他流程，所以由它手动启动。失败时开 Issue，同一版本有未关闭 Issue 就不再重试。
- 编译流程 `dkts-framework-contract.yml`：可由跟随流程启动；hold=true 时只编译、签名、保存安装包，不建 Release，改为开 Issue「实验室版 Vx 等你确认发布」。原来带 `[DKTS-FINAL-BUILD]` 的推送照旧直接发布。
- `.github/workflows/publish-held-build.yml`：只能手动运行，运行就是确认。检查编号对应的是成功的等待中编译，下载那次的安装包（不重新编译），建 Release，更新更新通道，关掉 Issue。建 Release 的步骤移到 `tools/create-dkts-release.sh`，两条路线共用。
- 测试：版本号不再写死在测试里，改查各文件一致；发布规则测试改为检查「跟随流程绝不发布、发布流程只能手动启动、等待中编译不建 Release」。npm test 405 项全过；在临时副本上把版本号从 0.3.67 自动升到 0.3.68 后再跑，405 项全过。
- 未验证：完整路线要等 DKDS 发布 V3.72.7 后才会真正跑一次（发布 DKDS 要用户同意）。本轮只在 GitHub 上运行了「查新版」这一步。

## 2026-12-04 · R-20261204-006 第一次真跑：修正

- 用户同意后发布 DKDS V3.72.7（`fb44c8b8`，Actions Windows 47273253022、Android 47273253032 成功；EXE SHA-256 `140b867f345e6df425e8d28b39b2aa1ba0526a9c476ddbdf747adc076e5d53f7`，APK SHA-256 `f75f13a534c25ebe1e03b965efeb041b37dbb0eea2179d13336226462aa23111`）。
- 手动启动跟随（run 47274313904）：找到 V3.72.7、换版本、测试都通过，但推送被拒：GitHub 机器人不许改工作流文件，而换 DKDS 会改 5 个工作流里写死的 DKDS 提交号和 `ui-update.yml` 标题里的版本号。失败处理按设计开了 Issue #27，没有推送也没有发布。
- 修正：工作流运行时从 `tools/dkds-pin.json` 读 DKDS 提交号（`jq -r .commit`），不再写死；`ui-update.yml` 标题不再带版本号；`tools/dkds-source.cjs update` 不再改工作流。测试改为要求工作流里没有写死的提交号。
- 在临时副本上模拟机器人：只改 6 个普通文件（不含工作流），换到 V3.72.7 后 npm test 405 项全过。
- 第二次跟随（run 47274776066）成功：机器人提交 `2e45a252`（DKDS V3.72.7，DKTS V0.3.68），启动编号 a317 和等待中编译 47274871843。编译全部成功（Windows、安卓、固定签名），安装包保存在 `DKTS-Core-Verified-Packages-a317-run47274871843`，没有建 Release，更新通道仍是 V0.3.67 a311。自动开了 Issue #28「实验室版 V0.3.68 等你确认发布」。
- 未验证：`publish-held-build.yml` 还没运行过（要用户确认才发布）。

## 2026-12-04 · R-20261204-007 发布 V0.3.68

用户确认后运行 `publish-held-build.yml`（run 47277606933，成功，未重新编译）。Release `dkts-v0.3.68-a317`（提交 `2e45a252`，DKDS V3.72.7）。EXE SHA-256 `940316d6da2b094b5d077bad2615f96e9b9c7ad67789234bb67237fe7d5e28c2`，APK SHA-256 `379c3f71e6a85dc410f480f87cbf294bdda41bb794d6b49148d5e2571dae37ec`；更新通道 `/app/` 已指向 a317，从通道下载后核对一致。Issue #28 已自动关闭。插件仍为 0.8.107。
未验证：真平板、真 Windows、从旧版更新、4200A 实机。

## 2026-12-04 · R-20261204-008 更换 DKTS 应用图标（方案 3A）

- 改动：`tools/generate-app-icons.cjs` 改为零依赖纯 Node.js 渲染方案 3A（深蓝钛金属超椭圆外框、内凹蓝宝石表盘、渐隐坐标网格、极光青绿阶跃响应主曲线与双参考曲线、拐点准星虚线与光环节点），内部渲染 512×512 主图并以面积加权缩放生成各尺寸，保持 `{ build, png, icon }` 导出接口不变；重新生成 `build/icon.ico`、`build/icon.png` 及 `android/app/src/main/res/mipmap-*/ic_launcher*.png`；DKDS 上游未改，插件与程序版本不变。
- 验证：目视核对 256×256 `build/icon.png` 与 48×48 `mipmap-mdpi/ic_launcher.png`；独立验证 `tools/dkts-core-brand.cjs` 在临时目录生成 `assets/dkds-icon.png`、`assets/dkds-icon.ico`、`mobile/assets/icon.png` 与 `adaptive-icon.png`；`native-icon.test.cjs`、`dkds-framework-contract.test.cjs`、`requirements-governance.test.cjs`、`final-only-build-policy.test.cjs`、`release-identity.test.cjs` 共 15 项全过（沙盒无外网与本地环回限制，完整 CI 与 Pages 部署由推送 `main` 后 GitHub Actions 核验）。
- 未验证：未触发 EXE/APK 正式编译（不含 `[DKTS-FINAL-BUILD]`），Windows 任务栏/安装包与真平板桌面实机效果需待下次正式构建验收；未操作 4200A 仪器。

## 2026-12-04 · R-20261204-009 编译发布 V0.3.69（方案 3A 图标）

- 用户明确授权「编译发布」。基于 `d7224f54`（方案 3A 图标）使用 `tools/follow-dkds.cjs` 的 `bump()` 将版本从 `V0.3.68` 递增至 `V0.3.69`（Android Gradle `versionCode` 递增 1），固定 DKDS 仍为 V3.72.7（`fb44c8b8`），内置插件仍为 `0.8.107`。
- 带 `[DKTS-FINAL-BUILD]` 推送 `main`，交由 GitHub Actions `DKTS Unified Core Release` 统一编译、固定签名、校验并发布 Windows Portable EXE 与 Android APK。
- 未验证：真平板、真 Windows 实机安装与图标显示、从旧版更新、4200A 实机。

## 2026-12-04 · R-20261204-010 原版 DKDS 桌面版装 4200 插件报错

- 原因：原版 DKDS（V3.72.7）把带 `window` 声明的插件放进独立插件窗口打开。插件窗口没有主窗口的上下文工具栏（`#pluginToolbarAnalysis`），插件启动时向它加「连接／端口／积分」按钮，DKDS 报「Toolbar mount not found: analysis」，整个工作台停在启动失败。DKTS 自己的程序把插件放在主窗口，所以以前没碰到。
- 改动：`integrations/dkds-native/plugin.js` 加按钮时，宿主回答「没有工具栏」就跳过这三个按钮（同样的操作仍交给 SDK 的原生按钮组），其它错误照常抛出。插件版本 0.8.107 → 0.8.108（`plugin.json`、`plugin.js`、两个测试、构建脚本、`BUILD-INFO.md`）。
- SFeRT Model Studio 的报错（`MOVABLE_PRIME_WITHOUT_CANONICAL_CHROME: inspector`）：是本地安装的第三方插件，不是 DKDS 自带，也不在本仓库；DKDS 新版要求可移动面板声明标准外框（`chrome:'auto'` 或 `handle`+`controlsHost`），需该插件自己更新。
- 更新对话框留白：DKDS `src/styles/structure/analysis-shell.css` 把 `.update-panel` 写死 `height:610px`；「本次跳过」在 DKDS `src/index.html` 与 `src/app/modules/floating-docks.js`。属 DKDS 框架，本轮未改，等用户同意再改 DKDS。
- 测试：npm test 405 项全过；`test-dkds-native-plugin.cjs`、`test-dkds-native-host.cjs` 通过；`npm run plugin:native` 生成 0.8.108 插件包。
- 未验证：未在真的 DKDS 桌面插件窗口里打开过（本机未运行 DKDS 桌面版），插件窗口里其余部分是否还有别的不兼容需实装确认；未编译 EXE/APK；未操作 4200A。

## 2026-12-04 · R-20261204-010 ③ 更新对话框（用户同意改 DKDS：「去吧」）

- DKDS 本地提交 `cf5a7dcd`（基于 `dev` 的 `481ca2e5`，**未推送**）：`.update-panel` 高度跟随内容（`height:auto`，最大 `100vh-120px`，竖向排列，内容区可滚动）；删去桌面「本次跳过」按钮、样式与英文翻译，点 × 关闭即记作本次启动不再自动弹出；安卓更新框按钮统一为「关闭」；测试 `test-dkds-startup-update-ui.js` 改为要求没有「本次跳过」、高度不写死；版本 V3.72.7 → V3.72.8，CHANGELOG 与 README_CN 已写。
- 验证：DKDS 全量 548 项中 546 项通过；失败的 `test-v371115-plot-export-desktop-lifecycle-brand.js`（主窗口关闭写法已改、测试过时）和 `test-v36878-column-access-benchmark.js`（性能计时）在未改动的 `dev` 上同样失败。浏览器打开 DKDS 页面实测：对话框高 226 px（原 610 px），没有「本次跳过」，展开「局域网更新」后高 624 px 未超出窗口，× 能关闭。
- 未推送原因：推送 DKDS `dev` 会自动编译并发布 DKDS V3.72.8 的 EXE/APK，发布需用户另行确认。DKTS 跟随该版本也要等 DKDS 发布后再走自动跟随。

## 2026-12-04 · R-20261204-011 发布 DKDS V3.72.8 与 DKTS V0.3.70

- 用户同意后把 DKDS `cf5a7dcd`（V3.72.8，更新对话框）推送到 DKDS `dev`，由 DKDS Actions 编译发布。
- DKTS：`node tools/follow-dkds.cjs apply cf5a7dcd…` 换到 DKDS V3.72.8，版本 V0.3.69 → V0.3.70（Android versionCode 62），内置插件 0.8.108（含插件窗口修复）。用户直接要求发布，带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 测试：npm test 405 项全过；`test-dkds-native-plugin.cjs`、`test-dkds-native-host.cjs` 通过；`test-staged-core-updater.cjs` 本地缺暂存构建（改动前同样报 MODULE_NOT_FOUND），交给 Actions。
- 未验证：真 Windows、真平板、从旧版更新、在原版 DKDS 插件窗口里装 0.8.108、4200A 实机。
- 结果：DKDS Actions Windows 47290570618、Android 47290571594 成功，Release `v3.72.8`（a1060）。DKTS 统一编译 47290689899 成功，Release `dkts-v0.3.70-a324`；网页预览 47292833898 成功。

## 2026-12-04 · R-20261204-012 替换安装插件报「Plugin module already defined」

- 原因：DKDS 替换插件（不重启直接装新版、或失败后回滚旧版）时会停用并移除旧插件，但不清理旧插件登记的模块（`src/core/plugins/module-runtime.js` 没有清理入口）。新包再登记同名模块就报错，回滚加载旧包也同样报错。插件里有 8 个文件登记模块时没写 `{replace:true}`（另外十几个早已写了）。
- 改动：`acquisition-chunks.js`、`acquisition-journal.js`、`hardware-capabilities.js`、`identity-core.js`、`kxci-measurement.js`、`kxci-protocol.js`、`measurement-plan.js`、`workspace-recovery.js` 的模块登记都加 `{replace:true}`（只覆盖本插件自己的名字空间）。新增 `tests/dkds-plugin-module-replace.test.cjs`：扫出插件全部模块登记（含跨行），要求都允许重新登记，并模拟连续加载两次。插件 0.8.108 → 0.8.109。`src/shared/*` 是旧插件 ID 的副本，不进插件包，未改。
- DKDS 侧：替换插件时清理旧插件模块是框架该做的，本轮未改 DKDS（需用户同意）。
- 测试：npm test 407 项全过；两个插件专项通过；`npm run plugin:native` 生成 0.8.109。
- 未验证：未在 DKDS 桌面版里实际替换安装过；未编译 EXE/APK。

## 2026-12-04 · R-20261204-013 DKDS 换插件时清理旧模块，发布 DKTS V0.3.71

- DKDS `fea956ae`（V3.72.9，推送 `dev`）：`src/core/plugins/module-runtime.js` 增加 `release(pluginId)`，只以一次性句柄 `DKDSPluginModuleHost` 交给插件内核，内核加载时取走并删除，公开的 `DKDSPluginModules` 接口不变；`removeDefinition` 移到 `kernel/modules/context.js`（`package-runtime.js` 原本只差 2 字节就超出 DKDS 单文件上限），移除插件定义时同时清掉它的模块，覆盖替换、回滚、卸载、加载失败清理。新增 `tests/test-dkds-plugin-module-release.js`。DKDS 全量 549 项中仅 `test-v371115-plot-export-desktop-lifecycle-brand.js` 失败（改动前已失败）。浏览器打开 DKDS 页面：句柄已被内核取走，公开接口仍是 6 项，17 个内置插件全部启用。
- DKTS：`follow-dkds.cjs apply fea956ae…`，V0.3.70 → V0.3.71（versionCode 63），内置插件 0.8.109。npm test 407 项全过，两个插件专项通过。带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 未验证：未在桌面版里实际不重启替换插件；真机安装、旧版更新、4200A 实机。

## 2026-12-04 · R-20261204-014 独立插件窗口里的 4200 界面（DKDS V3.72.10 `23a8c654`，DKTS V0.3.72）

- 原因（问题 1、2、5、6）：DKDS 独立插件窗口（`src/plugin-window/runtime.js`）加载已安装插件的样式时不分层，`*-page.css` 落到主题下面，被主题盖掉：端口行被隐藏、映射按钮回到旧样式、+ 按钮尺寸和页签外框不对、收起后的导航被裁切且没有抽屉效果。主窗口和 DKTS 按文件名选层，所以没有这些问题。
- 原因（问题 4）：标题栏点插件按钮时 DKDS 没把被点的按钮交给插件，且每次刷新都重建按钮，积分框找不到锚点就落到左上角；弹出框也不响应 Esc。
- 原因（问题 3，右侧约 30px）：DKDS 工作区右侧默认留 12px，再给可能出现的竖向滚动条预留约 10px，加上插件自身 8px，共约 30px；左侧几乎为 0。独立窗口的标题栏按钮一直排到窗口边缘，对比之下留白特别显眼。DKTS 主窗口里同样存在，只是不显眼。
- DKDS（推送 `dev`，V3.72.10）：`runtime.js` 插件样式按 `DKDSLook.layerOf(file)` 进层；`chrome.js` 点击时把按钮传入 `DKDSUI.actions.invoke`，按钮内容不变时不重建；`host/api.js`、`interaction/context-actions.js` 把按钮作为 `ctx.button` 交给插件动作；`unit-template-foundation.js` 弹出框按 Esc 关闭。新增 `tests/test-dkds-plugin-window-ui.js`。
- 插件 0.8.110：工作台整体不滚动（导航、图表、参数各自滚动），`workspace.create` 与主区域都设 `contained`、右侧内边距用 `content`，不再预留滚动条和 12px；`panel-connection.js` 在拿不到按钮（旧版 DKDS）时把积分、端口框放到标题栏右侧下方。
- 验证：在真 DKDS Electron（打补丁后）独立插件窗口装 0.8.110 实测：端口行显示，积分框出现在按钮下方（1053,47），点外面与 Esc 都能关；1381px 窗口工具栏为 [11,1371]、图表右边距 7px、无滚动条预留；820×560 最小窗口不溢出；DC 测试编辑页与收起导航截图正常。DKTS npm test 407 项全过；DKDS 全量 550 项中 549 项通过，仅改动前已失败的 `test-v371115-plot-export-desktop-lifecycle-brand.js` 失败；旧测试 `test-v36847` 改为接受带按钮的调用。DKTS 跟随：V0.3.71 → V0.3.72（versionCode 64），带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 未验证：安卓平板上 `contained` 后长页面能否滚到底；真 Windows 安装包；4200A 实机。
- 结果：DKDS Windows 47311142199 成功；Android 47311142402 第一次因 Gradle 插件仓库下载失败（foojay-resolver 1.0.0，与代码无关），重跑成功；Release `v3.72.10`（a1062）。DKTS 统一编译 47311286425 成功，Release `dkts-v0.3.72-a328`；网页预览 47311286427 成功。DKDS 提交里顺带带上了测试重新生成的 `assets/dkds-icon.ico`，编译时 `brand:assets` 会从同一源图重新生成，不影响安装包。

## 2026-12-04 · R-20261204-015 更新对话框：拉伸手柄、局域网更新、下载进度（DKDS V3.72.11 `7e898b09`，DKTS V0.3.73）

- 原因：①DKDS 所有浮动面板默认 `resize:both`，更新对话框沿用；②局域网更新（局域网服务器发现、electron-updater 安装、`tools/windows/publish-artifact-to-lan.ps1`）在代码里存在，但只能安装 Setup 安装版，DKDS 在 GitHub 只发布 Portable EXE，Portable 只能「发现」不能安装，实验室也没有局域网更新服务器；③主进程 `desktop/native-update.js` 一直记录下载百分比，界面点「下载并安装」后只等最终结果，从不读中间状态。
- 用户选择：从对话框去掉局域网更新（代码保留）。
- DKDS：`index.html` 删去局域网更新整块，`foundation.js`、`floating-docks.js`、`startup.js` 删去对应界面代码，主进程局域网客户端保留（局域网插件推送仍用它）；`analysis-shell.css` 更新对话框 `resize:none`、`min-height:0`；安装期间每 400 ms 读取更新状态，显示下载百分比、「正在校验下载文件」（`native-update.js` 新增 `verifying` 状态）、「正在关闭旧版并安装」，检查与安装按钮在进行中禁用；`test-dkds-startup-update-ui.js` 随之更新。全量 550 项中 549 项通过，仅改动前已失败的 `test-v371115-plot-export-desktop-lifecycle-brand.js` 失败。真 DKDS Electron 打开更新对话框：高 190 px，`resize:none`，无局域网一节。
- DKTS：`follow-dkds.cjs apply 7e898b09…`，V0.3.72 → V0.3.73（versionCode 65），插件仍 0.8.110。npm test 407 项全过，两个插件专项通过。带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 未验证：开发环境不能做应用内替换，下载进度只按代码和测试核对，未在已安装的 Portable 版上实际下载一次更新。
- 结果：DKDS Windows 47316540867、Android 47316540871 成功，Release `v3.72.11`（a1063）；DKTS 统一编译与网页预览（47316629073、47316628898）成功，Release `dkts-v0.3.73-a330`。

## 2026-12-04 · R-20261204-016 启动不弹更新框、版本号绿点、按钮提示不残留（DKDS V3.72.12 `50e3e708`，DKTS V0.3.74）

- 原因（提示残留）：DKDS Core 提示框在按钮获得焦点时也会显示。点「安装插件」后按钮保持焦点，弹出系统选文件窗口；回到窗口时焦点事件再次显示提示，鼠标已不在按钮上，只有点空白处让按钮失焦才隐藏。
- DKDS：`tooltip/group-plot.js` 只在键盘焦点（`:focus-visible`）时因焦点显示提示，按下任意位置或窗口失去焦点时立即隐藏；桌面 `floating-docks.js` 启动只后台检查，不再打开更新对话框，有程序更新时给版本号加 `data-dkds-update="available"`，`analysis-shell.css` 在版本号右上角画绿点；安卓 `App.tsx` 同样不再自动弹出，`ShellActionSheet.tsx` 在抽屉版本号右上角显示绿点。界面热更新仍在启动时后台检查并应用（原有行为）。`test-dkds-startup-update-ui.js` 随之更新。DKDS 全量 550 项中 549 项通过（仅改动前已失败的 lifecycle 测试）。真 DKDS Electron：启动后更新对话框未打开；悬停「安装插件」出提示，按下即消失，按钮重新获得焦点（等同从选文件窗口返回）不再出提示，键盘切到按钮仍显示；绿点位置截图确认。
- DKTS：`follow-dkds.cjs apply 50e3e708…`，V0.3.73 → V0.3.74（versionCode 66），插件 0.8.110。npm test 407 项全过，两个插件专项通过。用户确认发布，带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 未验证：安卓抽屉绿点未在平板上看过（本机无 TypeScript 检查，靠 Actions 编译）；真实有新版时的绿点（开发环境不能检查程序更新，绿点外观用手动设置属性确认）。
- 结果（V3.72.12 / V0.3.74）：DKDS 安卓 47321823381 成功（Release `dkds-android-v3.72.12-a1064`）；DKDS Windows 47321823485 失败，DKTS 网页预览 47321898032 失败，原因相同：DKDS 样式架构检查 `validate-styles.js` 不允许在 structure 层写颜色和圆角（绿点的 `background`、`border-radius`）。本地 `npm test` 不跑这项检查，所以没提前发现。DKTS 统一编译 47321898128 成功（Release `dkts-v0.3.74-a332`），但所带 DKDS 仍是有问题的 V3.72.12，以 V0.3.75 为准。

## 2026-12-04 · R-20261204-016 补发：绿点样式移到主题层（DKDS V3.72.13 `a256cdec`，DKTS V0.3.75）

- DKDS：绿点的位置和大小留在 `structure/analysis-shell.css`，颜色和圆角移到 `presentation/shell.css`；`validate-styles.js` 通过；测试加上对主题层的检查。本地跑了 Actions 用的 `npm run check`：527 项中只有已知不稳定的 `test-v36878-column-access-benchmark.js`（性能计时）失败，单独重跑两次都通过。真 DKDS Electron 截图确认绿点外观不变。
- DKTS：`follow-dkds.cjs apply a256cdec…`，V0.3.74 → V0.3.75（versionCode 67）。npm test 407 项全过，两个插件专项通过。带 `[DKTS-FINAL-BUILD]` 推送 `main`。
- 结果：DKDS Windows、Android（47325255179、47325255191）成功，Release `v3.72.13`（a1065）；DKTS 统一编译与网页预览（47325343525、47325343549）成功，Release `dkts-v0.3.75-a333`。

## 2026-12-07 · R-20261207-003 4200A 一键安装 DKTSsmu

- `integrations/4200a-kult/Smupulse.c`、`Smupulselist.c` 改为完整的 KULT 模块源文件：文件头写参数表（顺序、类型与插件 `EX DKTSsmu …` 一致）和描述（`DKTS_SMU_PULSE_ABI_1`／`DKTS_SMU_PULSE_LIST_ABI_1`），函数体不变；`Smupulse` 的数组长度参数由 `long` 改为 KULT 生成的 `int`，补 `receipt`／数组空指针检查。
- 新增 `install-DKTSsmu.cmd`／`.ps1`：KULT 命令行 `kult new_lib`、写入 src、`kult bld_lib`；已有库先备份到 usrlib 外；Clarius／KXCI 在运行时停下；去掉 PATH 中含 `sh.exe` 的目录（否则 KULT 的 CMake 拒绝构建）；以新 DLL 判定成败（`kult.exe` 失败也返回 0）；写日志。
- 验证：本开发机装有 Clarius 离线版 KULT，脚本实跑：`new_lib` 成功，`bld_lib` 构建成功生成 `DKTSsmu.dll`；KULT 生成的 `kitt_src/w_Smupulselist.c` 参数映射与插件一致（levels 输入数组 + points，三个输出数组各带长度，receipt 为 `long *`）；`help/*.hlp` 含两个 ABI 字符串。之后 `kult del_lib` 删除测试库，本机恢复原状。
- 未验证：4200A 实机上安装、KXCI `GD` 读出的描述、SMU 脉冲实际运行。

## 2026-12-07 · R-20261207-004 AI 测量授权放回 MCP 设置窗口；AI 光点对应真实操作（DKDS V3.72.21 `ee16e4f8`，插件 0.8.111）

- 起因：用户在 4200A（10.87.21.198）装好 DKTS，经 MCP（token 由用户提供）远程检验：连接、识别（KI4200A 1498377，KXCI 127.0.0.1:1225）、用户手动跑的两次 DC 测试（11、101 点，0→1 V，开路约 −1.17×10⁻¹⁰ A，全部状态 N）正常；两页预检通过。`dkts_start` 因授权入口在 R-20261201-003 随「AI 测量」按钮删除而无法获得本机授权；另发现 `dkts_plan` 的光点会在 ▶ 上「按下」而 `dkts_start` 不动。
- DKDS：「AI Agent / MCP」窗口 MCP Server 一节加通用授权区，内容由 `studio.workflow` 的 `authorization/authorize/revokeAuthorization` 提供，状态变化听 `studio:workflow-authorization`；`ai-presence.js` 先问 `presenceTarget(commandId,input)`，`press:false` 只指向不按下，按下类命令等光点落下再执行，停止不等待；安卓光效页重新生成。`npm run check`：526/527 通过；`test-v36878-column-access-benchmark.js`（堆分配烟测）只在全量顺序中失败，单独运行在本改动和未改动的 DKDS 上都通过，与本改动无关。
- DKTS 插件 0.8.111：`ai-workflow.js` 提供上述方法，授权对象为测试树当前选中的测试或流程，沿用原有「确认接线并授权」对话框和 1–50 次、1–240 分钟限制；`dkts.plan` 指向测试行（不按下），`dkts.start` 按该测试 ▶（流程为流程行），`dkts.stop` 指向运行按钮；流程行加 `data-dkds-ai-target`。新增测试覆盖授权窗口流程与光点目标；npm test 408 项全过。
- 本地同源预览（固定 DKDS + 本次 DKDS 改动）：授权区显示在 MCP Server 下，无仪器时显示「未授权 · 请先连接 4200A」且按钮禁用；`dkts.plan` 光点落在测试行无按下圈，`dkts.start` 等光点落到 ▶（194,279）并出现按下圈后才执行。
- 未验证：4200A 实机上的授权点击和 AI 发起的测试；等 DKDS V3.72.21 发布、DKTS 跟上并经用户确认发布后安装，再按低压规则实测。

## 2026-12-07 · R-20261207-003 实机：DKTSsmu 已装上 4200A，SMU 脉冲首次跑通

- 用户在 4200A 上运行 `install-DKTSsmu.cmd`，KULT 构建成功（Clarius V1.14）。经平板中继 `GD DKTSsmu Smupulse／Smupulselist` 读到两模块。
- 发现：KXCI `GD` 返回的是参数列表（`名称, 类型, 方向, 默认, 最小, 最大;…`），不是模块描述，原来按描述里的 `DKTS_SMU_PULSE_ABI_1` 核验会一直拒绝运行。改为逐项核对参数签名（名称、类型、方向、顺序）：`kxci-measurement.js` 新增 `SMU_PULSE_SIGNATURES`／`kultSignature`；测试替身改用真机抓到的 `GD` 回复。
- `tools/bench-scenarios.cjs` 新增漏极接 SMU3（无 RPM，才会走 KULT 而不是 PMU）的三个场景。原 `pulse-smu-sweep-D` 漏极在 RPM 的 SMU1 上，实际走 PMU。
- 实机（开路，≤1 V，限流 1 mA，固定 1 mA 档）：`pulse-smu-kult-smu3` 单段 0.1–0.5 V 5 点、`pulse-smu-kult-list-smu3` 两段 6 点（0.1/0.2/0.3/0.5/0.75/1 V）、`pulse-smu-kult-gate-smu4` 漏极 SMU3 + 栅 SMU4 固定 0.5 V 3 点，全部 completed，回执与任务标识一致，结束后 `DE/SS/ZE` 关断。实测 Vd 与设定差 < 0.3 mV；开路 Id 约 65 nA（1 mA 档的偏移）。仪器计时每点约 0.22 s，远大于设定的 5 ms 导通 + 20 ms 关断，开销来自 `mpulse` 本身，待查。
- npm test 408 项全过，插件专项通过。插件版本号未变（另一会话同时在改 0.8.111），本修复随下一个插件版本进平板。
- 未验证：平板应用内运行 SMU 脉冲（需新插件）；有负载时的读数与波形；中途停止。

## 2026-12-07 · R-20261207-001／002 Actions 构件额度（另一会话的改动，由本会话复核提交）

- R-20261207-002：`dkts-framework-contract.yml` 中只在同一次运行内传递的构件（Windows 便携包、安卓未签名/固定签名包、CSS 热更新包、框架暂存）保留 1 天；Windows 冒烟截图和安卓模拟器截图/崩溃诊断只在任务失败时上传（改名 `DKTS-Evidence-*`，保留 7 天，不再被发布任务的 `DKTS-Core-Android-*` 模式误收）；`DKTS-Core-Verified-Packages-*` 在 `hold=true`（跟随 DKDS 的等待确认编译）时保留 14 天，供 `publish-held-build.yml` 下载，其余 1 天；`source-zip.yml` 30→7 天。
- 复核：同次运行内的下载（`DKTS-Core-Windows-*`、`DKTS-Core-Android-*`、`DKTS-Fixed-Signed-Android-*`、`DKTS-Core-UI-a*`）名称未变；发布步骤不依赖被移出的截图。`android-shell`、`requirements-governance` 测试 17 项通过。
- R-20261207-001：V0.3.77 尚未发布（Release 列表最新仍为 V0.3.75）；构件额度重算后需重新编译并按用户确认发布。

## 2026-12-07 · R-20261207-005／006 授权「不限」、设置窗口不超出界面、RPM 接线改下拉（DKDS V3.72.22 `e877cf4f`，插件 0.8.112）

- R-005 DKDS：授权次数、时长改为下拉，选项由插件的 `authorization().choices/defaults` 提供，`null` 显示「不限」；状态显示「次数不限／时长不限」。「AI Agent / MCP」窗口原来没有前景层（z 920），在 800×600 下标题栏被工程标签栏（z 1300）盖住；改为与 SMB 窗口相同的 `data-dkds-overlay-stack="foreground"`（z 1600）。预览核对：800×600 窗口 36–564 px、标题栏可见、内容区内部滚动；平板模式 960×640 同样。下拉元素用 `dom.create` 生成（插件边界检查）。`npm run check` 527 项全部通过。
- R-005 DKTS：`authorize` 接受 `null`（次数 Infinity、不设到期计时器），状态与 `dkts_start` 的剩余次数以 `null` 返回；选项 次数 1/5/10/20/50/不限、分钟 10/30/60/120/240/不限，默认 5 次、30 分钟；确认接线对话框写「不限」。不限授权仍在结束授权、换工程、换仪器连接、测试失败或关断未确认时失效（沿用原逻辑）。
- R-006：「端口 → RPM 接线」每个 RPM 通道改为下拉选择 SMU（含「未接 SMU」），前面通道已选的 SMU 不再出现；已保存的接线预选；保存格式不变（`None` 仍写入 `None`）。
- 测试：新增不限授权测试、RPM 下拉源码检查；npm test 见下。
- 未验证：4200A 实机上的下拉与授权；RPM 下拉在无仪器的预览中无法打开，只做了代码与单元检查。

## 2026-12-07 · R-20261207-007／008 Windows 安装版与自签证书签名（DKDS V3.72.23）

- 发布：V0.3.78 a342（跟随 DKDS V3.72.22）已按用户「发布」运行 `publish-held-build.yml`（编译 47829409986），Issue #29 关闭，网页更新通道 `app/releases.json` 指向 `dkts-v0.3.78-a342`。之前网页预览与源码快照失败的原因是账号级构件额度已满（两个仓库改为公开后要等 GitHub 重新计算），重跑后通过。
- R-008 证书：本机生成自签代码签名证书 `CN=DK Studio`（RSA 3072，到 2036 年，指纹 `1A4C0243E07E5F26E19E2ACACD2589A855D683B6`），私钥以 `WINDOWS_SIGNING_PFX`／`WINDOWS_SIGNING_PASSWORD` 存入 DKDS 和 DKTS 的 GitHub 加密密钥后，本机的 pfx 与证书存储里的私钥已删除。公钥 `tools/windows/dk-studio-signing.cer` 和导入脚本 `trust-dk-studio-certificate.ps1`（当前用户的根证书和受信任的发布者）在 DKDS。本机核对：未导入时 `Get-AuthenticodeSignature` 为 UnknownError 且指纹正确，改动一个字节后为 HashMismatch。
- R-007 DKDS（框架、通用）：更新器识别 NSIS 安装（程序旁有 `Uninstall *.exe`），安装版只取下一版的 Setup 包，核对 SHA-256 和固定签名指纹后以 `/S --updated --force-run` 静默安装并重开；便携版照旧。启动 30 秒后删掉已下载的更新包和便携版回退副本 `*.dkds-previous`。Windows 工作流在编译和测试之后用 signtool 签安装版和便携版，并上传 `DK-Data-Studio-Setup-*` 资产。
- R-007 DKTS：`product.json` 加 `windowsSetupAsset`、`windowsSigner`；暂存时安装版文件名为 `DKTS-Windows-Setup-V<版本>-a<编号>.exe`；编译改为 `--win nsis portable`；签名放在可信的发布任务里（ubuntu，osslsigncode，编译任务拿不到密钥），签后核对签名证书指纹；Release 和网页更新通道带上安装版（旧版没有安装版也照常可选）；更新器替换表跟上 DKDS 新代码。
- 测试：DKDS 新增 `test-dkds-windows-setup-update.js`；DKTS 更新 release-identity、final-only-build-policy、app-update-channel、test-staged-core-updater。用本地 DKDS 工作副本模拟暂存，安装版／签名相关检查通过。
- 未验证：GitHub 上的签名步骤尚未实际跑过；安装版首次安装、从便携版换装、应用内静默更新都没有在用户电脑上试过；没导入证书的电脑从浏览器下载仍会有 SmartScreen 提示。
- 结果：DKDS V3.72.23（`af9f0d29`）发布，安装版和便携版由 signtool 签名，下载核对签名者 `CN=DK Studio`、指纹一致。DKTS V0.3.79 a348（编译 47843842314）按用户「发布」发布：安装版与便携版在发布任务中用 osslsigncode 签名并核对指纹，网页更新通道列出三个安装包。中途修正：暂存更新器测试仍找旧提示文字；第二个文件读取签名时被上次的临时文件挡住（osslsigncode 不覆盖已有文件）。

## 2026-12-08 · R-20261207-009 时间偏置·SMU 按段时长（新 KULT 模块 Smutimed）；Pulse I–V SMU 路径自动换档（插件 0.8.113）

- 仪器端：新增 `integrations/4200a-kult/Smutimed.c`（DKTSsmu 第三个模块，一键安装脚本默认一起装）。用 TIMER1 按段起点忙等切换输出，只重设电平变化的 SMU（第一个边沿设全部）；`rangev/rangei` 固定档、`KI_INTGPLC` 按计划、RPM 端口先 `rpm_config` 到 SMU；读数在段内按计划时刻执行，来不及在下一边沿前完成的读数跳过（rt = −1）并计数；返回每个读数的仪器时间与耗时、每个边沿的开始/结束时间、跳过数和回执。`Smupulse/Smupulselist`：电流档参数为 0 时 `setauto`（R-009 ⑤）。
- 本机离线 KULT 构建三模块成功（之后应 `kult del_lib` 清理）；另用 MinGW 加假 LPT 函数跑模块逻辑：边沿准确落在计划时刻、同电平不重设、读数让位于边沿、读数放不下的方案被拒（-1）。
- 插件：时间偏置·SMU 只剩「按段时长」一种方式（`smu-timed`）：每段填持续时间（整毫秒），全部信号共用采样间隔；旧工程的固定偏置／偏置列表打开时自动换算。计划（`model.smuTimedPlan`）：每个边沿按变化的 SMU 数 ×5 ms，读数每次按积分估计（0.01 PLC 10.8 ms、0.1 PLC 19.4 ms、1 PLC 105.6 ms，来自实测＋20 %），留 2 ms 余量，读数从段末往前按间隔排；积分默认「自动」，取能放进最短段的最长积分；低于下限的段在编辑处标红并给出最少毫秒数；间隔短于一次读数时按最快读。单次最多 4096 次读数。去掉了时间扫描里的电流档下拉（固定档按限流自动选）。
- 执行：`compileSmuTimed` 生成 `EX DKTSsmu Smutimed(...)`，先 `GD` 核对参数列表，跑完读 `GN receipt/skipped/rv/rt/rd/et/ed`；数据行来源 `4200A-KXCI-SMU-TIMED`，带计划读数时刻、段实际起点、段实际时长（下一边沿 − 本边沿）、读数耗时、设定电平；跳过的读数保留为空（partial），不合成。RPM 端口：先确认 PMU 空闲并关 PMU 输出，结束后 `RP …, 0`。时间偏置页可放进测试流程。AI 计划调整改为只能改 `sampleStepS`（不改偏置时长）。
- 测试：新增 3 项（计划与下限、旧工程换算、模拟仪器完整运行含跳过读数与缺模块提示），改写主机 UI 测试中时间扫描部分；npm test 413 项全过。本地预览确认：方式下拉只有「时间偏置 · SMU」，15 ms 段提示「每段至少 18 ms」，20 ms 段通过并自动降到 0.01 PLC，目标页只剩信号，策略页「自动（按段时长）」，控制台无错误。
- 编号说明：本需求最初记为 R-20261207-005，与另一会话同日的 R-20261207-005（AI 授权不限）重号，改为 R-20261207-009。
- 实机测试清单（开路、≤0.5 V、限流 1 mA，一次装模块、一次上机全部跑完）：`tools/bench-scenarios.cjs` 中 `timed-*`／`stop-timed-midrun` 13 项——20/50/100 ms 脉冲（SMU1 经 RPM 与 SMU3 直连对比）、栅极恒压＋双信号、5 循环、电流＋电压、1 s 段自动 1 PLC、固定 0.1/1 PLC、电流源读电压、64 段（EX 指令长度）、4096 次读数（GN 长度）、中途停止；另跑 `pulse-smu-kult-*`（Pulse I–V 自动档实际脉宽）与 `dc-optimized-step`（自动档每点耗时，回答⑥）。每项看：段实际时长与设定之差、读数耗时与估计之差、跳过数、开路噪声。
- 未验证：全部实机项目（模块尚未在 4200A 安装）；读数耗时估计来自之前的诊断，需要实机数据校准；KXCI 对很长 EX 指令和 4096 点 GN 的限制未知。

## 2026-12-08 · R-20261208-001 问题汇总、方案与上机指南；时间扫描自动短稳定等待

- 新文件 `docs/SMU_TIME_BIAS_GUIDE.md`：逐条回答用户关于 SMU 脉冲、时间扫描、积分、50 Hz、PMU、DC 每点耗时、开路与负载的问题；写明哪些由软件自动定（无新增控件）、4200A 要装什么、上机测什么、用户的 6 步操作。
- `model.smuTimedPlan`：自动设置按「1 PLC → 0.1 PLC → 0.01 PLC（延迟系数 1）→ 0.01 PLC＋延迟系数 0.1」顺序选，短稳定等待只在段太短时使用（读数估计 6 ms，来自实测 5 ms＋20 %），不会为了迁就采样间隔而选；`compileSmuTimed` 把延迟系数传给模块（opts[3]）；方案校验行在用到时显示「快速稳定」。只切漏极的最短段从 18 ms 降到 13 ms。
- 上机清单增加 15 ms 脉冲（自动短稳定），与 20 ms（正常）对比读数耗时与噪声。
- 测试：时间计划测试补充短稳定等待的选择与下限；npm test 413 项全过。
- 未验证：全部实机项目；短稳定等待在接器件时的读数是否已稳定（只有开路条件）。

## 2026-12-08 · R-20261207-009 上机第一轮：SMU1（经 RPM）失败的修复

- 上机结果：4200A 上 GD 核对 Smutimed／Smupulse 已装好；`timed-pulse-0.02-D-smu3`（SMU3 直连）完成，17 个读数，每次读数 8.0 ms（第一次 10.9 ms），边沿耗时 1.2–3.3 ms，开路电流 3–8×10⁻⁸ A（1 mA 固定档）。`timed-pulse-0.02-D`（SMU1 经 RPM1-2）没有回执（receipt 0）。
- 原因：Keithley 自带的 `RPM_switch.c` 只把 `rpm_config` 的负返回值当作失败，而 Smutimed 把任何非 0 都当作失败。手册中 `instr_id` 写的是「测试中所用的仪器」，Keithley 例程里两种写法都有（PMU＋通道，或 SMU＋1）。
- 修复（`Smutimed.c`）：所有 LPT 调用只有返回负数才算失败；RPM 先按 PMU＋通道切换，失败时再按 SMU＋1 切换；失败时 `et[0]` 写返回码，`ed[0]` 写出错的 LPT 状态（参数列表不变）。插件：没有回执时读 `GN et 1`／`GN ed 1`，报告「时间偏置模块未完成：设置量程、限流或 RPM 失败（返回 -3，LPT 状态 …）」这类原因，不再只说没有回执。本机 KULT 编译三模块通过，测试库已删除。新增测试覆盖失败原因；npm test 413 项全过。
- 事故：为查原因手动发送了一条数组长度写错的 EX（nsegs 写成 12，实际只有 4 个值），4200A 回「EX ERROR: Error parsing UTM par…」，此后 KXCI 能接受连接但不再应答任何命令，需要在 4200A 上重启 KXCI。以后手动发 EX 前必须先核对每个数组的长度参数。
- 曾考虑给 Smupulse 也加 RPM 切换，但 Pulse I–V 的 SMU 脉冲只接受直连 SMU（接 RPM 的漏极自动改用 PMU），这个改动用不上，已撤回。
- 待做：4200A 重启 KXCI 并重装 DKTSsmu（新 `Smutimed.c`）后，重跑全部 `timed-*`、`pulse-smu-kult-*`、`dc-optimized-step`。

## 2026-12-08 · R-20261207-009 上机第二轮：接线更正、实测校准、停止时卡住的修复

- 上轮「KXCI 卡死」更正：KXCI 没有卡住，是平板上的 DK Test Studio 占着 KXCI（只接受一个连接，连接在 IPv6 表里，我只查了 IPv4 表）。结束平板程序后连接正常。
- SMU1 失败的真正原因：RPM 接线记反。实测 SMU1 在 RPM1-1 上（只切 RPM1-1 即可输出；只切 RPM1-2 时 forcev 返回 -233「Cannot force when not connected」）。`tools/bench-kxci.cjs` 默认接线改为 PMU1-1↔SMU1、PMU1-2↔SMU2。插件遇到 -233 时提示去「端口 → RPM 接线」核对。上轮按 PMU 方式调用 `rpm_config` 的写法本来就对，为此做的第二版模块已撤回。
- 实测（开路，1 mA 固定档，SMU1 经 RPM1-1 与 SMU3 直连）：`timed-*` 13 项中 12 项完成，含 64 段、4096 读数（90.7 s）、5 循环、电流＋电压、栅极恒压。各段实际时长与设定之差全为 0.000 ms；切换电压 1.3 ms（首个边沿 3.6 ms，两路 6.6 ms）；读数稳定时 0.01 PLC 8.0 ms、0.1 PLC 13.4 ms、1 PLC 67.3 ms、短稳定等待 3.8 ms，首个读数 10.9／19.9／67.3／6.4 ms；短稳定等待与正常的开路噪声相同（|I| ≤ 3.6×10⁻⁸ A，受 1 mA 档限制）。电流源模式 forcei 开路时 73 ms，读数全被跳过（行为正确：没有合成数据）。Pulse I–V（SMU3/SMU4，自动档）3 项完成。DC 自动档每点：换档点约 320 ms，其余约 115 ms。
- 校准（`model.smuTimedPlan`）：读数估计取「稳定值 ×1.2」与首个读数中较大的（0.01 PLC 11 ms、0.1 PLC 20 ms、1 PLC 81 ms、短稳定 6.5 ms）；边沿每个变化的电压端口 3 ms、电流源 80 ms。只切漏极最短段：正常 16 ms、短稳定 12 ms。指南同步更新。
- `stop-timed-midrun` 失败：运行中发 AB 后模块没有退出，KXCI 一直报忙（需要在 4200A 上重启 KXCI，SMU1 可能停在 0.1 V，开路）。原因推测：AB 后 `meast` 返回非负的非 0 值且计时不再前进，而上轮改成「只有负数才算失败」，等待循环空转。修复：`meast` 任何非 0 都算失败；另加不依赖仪器计时器的看门狗（C 的 `clock()`，超过计划时长 + 10 s 即关输出退出，返回 -8）；插件停止后最多等计划时长 + 15 s。本机 KULT 编译通过，实机待重装后验证。
- npm test 413 项全过。
- 补充（同日）：装上带看门狗的模块后重测 `stop-timed-midrun`，运行中发 AB 后 KXCI 依然一直报忙，看门狗没有起作用（卡在 KXCI 或 LPT 调用里，不在模块的等待循环中）。结论：对 Smutimed 不发 AB。插件改为：时间偏置运行中按停止，不打断模块，等到计划结束（计划时长 + 15 s 内），保留读数，状态为「已停止」；等待模块结束的上限也从固定 180 s 改为按计划时长（之前超过 180 s 的计划会被误判超时）。只有模块超时仍不结束时才发 AB。新增测试：停止不发 AB、保留 8 个读数。看门狗保留。npm test 413 项全过。KXCI 需在 4200A 上重启一次。
- 补充：平板插件安装时 0.8.112 的 `dkts_plugin_install` 报「manifest is not defined」。原因是 8a10df7 把更新代码拆到 `plugin-update.js` 后，那里（以及 `panel-connection.js` 判断会话归属的一处）用到的 `manifest` 不在作用域里；插件的自动安装和更新检查因此失效。修复：`plugin.js` 把 `manifest` 放进 `app`，两个面板从 `app` 取。这次改用 DKDS 宿主的 `dkds_plugin_package_install` 装上 0.8.113，重启后核对版本为 0.8.113。
- 补充：平板装 0.8.113 后重测「中途停止」：状态「已停止」，20 个读数全部保留，KXCI 回到空闲。软件内实测：旧工程的时间扫描（6.1 s 一段，间隔 0.1 s）已自动换成「时间偏置·SMU」，连接后执行完成 61 行（自动 1 PLC）。指令显示平板里存的 RPM 接线仍是旧的（SMU1→PMU1-2、SMU2→PMU1-1），因为 D、G 两路都切了 RPM 才成功；需要用户在「端口 → RPM 接线」改正。读数约 135 nA 是 10 mA 固定档（漏极限流 10 mA）的零点与噪声，不是器件电流；指南补充「限流决定能看到多小的电流」。

## 2026-12-08 · R-20261207-009 上机第三轮：小电流档读数时间，按档位自动算计划

- 上机（开路，≤0.5 V）：按固定档、积分、SMU 类型各跑一遍（`timed-range-*`、`timed-range2-*`、`timed-min*`、`timed-min2-*`，共 36 项）。结果：带前置放大器的 SMU1 在 10 nA 及以上档读数与大档一样（0.01 PLC 8.0 ms、1 PLC 67.4 ms）；1 nA 档每次读数多约 66 ms，100 pA 档多约 385 ms；不带前置放大器的 SMU3 在 100 nA 档多约 15 ms、1 µA 档多约 7 ms，10 µA 及以上不变。短稳定等待（延迟系数 0.1）时多出的时间约为十分之一（1 nA 6.6 ms，100 pA 38.5 ms）。原估计没有考虑档位，读数超时导致下一次切换推迟 6–300 ms，段宽不准；这是本轮要修的。电流源在 1 nA 档切换 73–250 ms。限流 1e-11、1e-12 不允许（SMU 最小限流 1e-10），这两档只在电流源用到，未实测。
- `model.js`：`smuTimedRange` 按限流（电流源按最大电流偏置）取固定档；`smuTimedContext(page, preampFor)` 给出各 SMU 的档位和是否带前置放大器；`smuTimedPlan` 按每个信号所在 SMU 的档位加读数时间（实测值 ×1.2 × 延迟系数），电流源切换时间按档位（1 nA 300 ms，更小 1000 ms）；不知道有没有前置放大器时按慢的算；10 pA、1 pA 档未实测，故意取大；单次读数估计 ≥1 s 时提示提高限流。采样间隔放不下任何积分设置时，改为选能放下的最快一档（原来选最慢一档）。计划记录 `ranges`。
- `measurement-runtime.js`：时间偏置按实际模块（是否带前置放大器）计算计划；运行时对象新增 `smuPreamp(resource)`，时间页预览与校验用同一套档位。`kxci-measurement.js`：编译时核对计划假设的档位与仪器实际档位一致，不一致就拦下。
- 7.0e22 这类溢出读数在 `smuTimedRows` 中按空值处理（|值| ≥ 1e20），不作为真实数据发布。
- 测试：新增档位、前置放大器、未知时取慢的、页面限流取档的断言；npm test 413 项全过。
- 文档：`docs/SMU_TIME_BIAS_GUIDE.md` 补小电流档说明与最短段长例子。

## 2026-12-08 · R-20261208-002 发布 V0.3.80

- 应用版本 V0.3.79 → V0.3.80（安卓 versionCode 72），插件 0.8.114；DKDS 仍是 V3.72.23（`af9f0d29`，即 DKDS 最新正式版）。提交带 `[DKTS-FINAL-BUILD]`，由 Unified Core Build 编译 EXE/APK 并发布。
- npm test 413 项全过。实机：开路时间偏置复测通过（见上一条）；接器件后的读数稳定性尚未验证。

## 2026-12-08 · R-20261208-003 DKDS 分支整理

- DKDS `main` 原来比 `dev` 少 18 个提交，只多一个删除一次性清理工作流的提交。做法：把这个提交并入 `dev`（`b4586bf3`，提交说明带 `[skip ci]`，未触发编译或发布），再把 `main` 快进到同一提交。现在 `main` = `dev` = `b4586bf3`；DKTS 固定的 DKDS `af9f0d29`（V3.72.23）仍在历史里，不受影响。
- 删除 `backup/v3.61.22`、`backup/v3.61.42`、`backup/v3.67.21`、`backup/v3.68.66`、`backup/v3.69.4`。其中 v3.69.4 已在 `dev` 历史里并有标签 `v3.69.4`；v3.67.21 有标签 `v3.67.21-pre-mobile-clean`；另外三个与现有历史无共同祖先、没有标签，先打成 `backup-v3.61.22`、`backup-v3.61.42`、`backup-v3.68.66` 标签再删分支。DKDS 现在只有 `main` 和 `dev`。

## 2026-12-08 · R-20261208-004 Issue 清理

- DKTS 关闭 #15、#16、#19（已完成，或「不动 DKDS」已被 R-20261204-005 取代）和 #17、#20（跟踪入口过时；其中的 FS-Pro 层级、汉化、三端一致等要求仍有效，继续记在本需求文件）。每个 Issue 都留言写明原因。DKDS 没有未关闭的 Issue；两边都没有未关闭的 PR。

## 2026-12-08 · R-20261208-005 MCP 窗口紧凑、授权下拉显示值、未连 4200A 时的说明

- 下拉框空白的原因：DKDS `dom.create` 只认 `text`，AI 窗口给选项用的是 `textContent`，所以选项有值没文字。DKDS 修复（`cca5adf6`，`main`）：`dom.create` 同时接受 `textContent`，顺带修好另外两处同样写法（脉冲分析的「–」、谐振工作台的分组说明）。
- 布局（DKDS `connectivity-center`）：MCP 的 Token 与启动／停止／复制地址放一行；授权的「次数」「分钟」与授权／结束授权放一行；段距 12→8 px。窄屏时按钮行整体换到下一行，状态文字不被截断。本地预览核对：桌面 1440 宽每段一行；手机 375 宽两行，无横向溢出。下拉显示 1/5/10/20/50/不限 与 10/30/60/120/240/不限，默认 5 次、30 分钟。
- 插件（0.8.115）：未连 4200A 时状态显示「处理数据无需授权」，没选测试时「测量授权：先选测试」，悬停说明写明 AI 和 MCP 调试、处理数据、画图都不需要授权，授权只管让 AI 操作仪器测量。授权本身仍要求连上 4200A：授权绑定仪器序列号和已编译的测试计划（安全规则第 9 条），不能在没有仪器时预先授权。
- 测试：DKTS npm test 413 项全过；DKDS `npm run check` 527 项全过（更新了 a11y 计数、几何登记、样式指纹和 SDK 清单）。
- 待做：DKDS 改动在 `main`，要发 DKDS 新版（推 `dev`）后 DKTS 才能跟进，需用户确认。

## 2026-12-08 · DKDS V3.72.24 与 DKTS V0.3.81 发布

- 用户「发布 DKDS」：DKDS 升到 V3.72.24（含 R-20261208-005 的紧凑 AI/MCP 窗口和下拉显示修复，以及用户补充的「两个图标一样」：状态栏语言切换改用「文」，「通信」保留 ⇄），`npm run check` 527 项全过，推 `main` 和 `dev`，Windows／安卓编译并发布成功。
- 手动触发 `follow-dkds.yml`：DKTS 换到 DKDS V3.72.24，版本 V0.3.81（`88fb605`），编译通过后开 Issue #31。用户「发布」后运行 `publish-held-build.yml`（编译编号 48005663909），Release `dkts-v0.3.81-a365` 已发布，Pages 的 app/releases.json 已显示新标签，Issue #31 已关闭。

## 2026-12-08 · R-20261208-006 语言图标、R-20261208-007 内置截屏和录屏

- 在 DKDS 做（`f1221016`，只推 `main`，未发版）。
- 语言切换图标「文」→「文A」（中英两种文字并排，外国用户也能认出是切换语言），与「⇄ 通信」不同。
- 状态栏新增「▣ 截屏」「● 录屏」。录屏中按钮变红「■ 停止 m:ss」，再点一次停止并保存；结果和保存位置显示在状态栏。
- 实现：截屏和录屏放在 Core（`ctx.io.capture`，`src/core/host/io-runtime.js`），插件只放按钮，符合插件边界规则。
  - Windows：截当前窗口，PNG 存「图片/<程序名>」；录屏只允许录本程序窗口，存「视频/<程序名>」（mp4，不支持时 webm）。
  - 安卓：截屏用 PixelCopy 存到相册「Pictures/<程序名>」；录屏提示用系统下拉菜单里的「屏幕录制」（不假装支持）。
  - 网页版：浏览器先让用户选要录的标签页或窗口，文件以下载方式保存。
- 测试：DKDS `npm run check` 527 项全过。本地预览（网页版）：按钮显示正常；用模拟画面验证截屏得到 PNG、录屏计时、停止后得到 mp4。预览窗格本身拒绝屏幕采集，按钮如实显示「截屏失败：Permission denied」。
- 未验证：Windows 的 capturePage／录屏 IPC 与安卓 Kotlin 代码要等 DKDS 发版由 CI 编译后才能实测；DKTS 要等跟随新版 DKDS 后才有这两个按钮。

## 2026-12-08 · R-20261208-008 发布 DKDS V3.72.25，DKTS V0.3.82 待确认

- DKDS V3.72.25（`0600fe4c`，推 `dev`）：含截屏、录屏和「文A」语言图标。安卓编译一次通过（安卓截屏 Kotlin 首次编译通过）；Windows 第一次挂在「关窗后进程退出」检查，残留的是 csrss/winlogon/dwm（进程号被系统复用），与改动无关，重跑通过。发布页有 APK、便携版 EXE、安装版 EXE。
- DKTS：手动触发 `follow-dkds.yml`，换到 V3.72.25，版本 V0.3.82（`ff18f1d`）。安卓编译第一次因 Gradle 拉不到 Kotlin 插件 2.1.20（插件仓库临时故障）失败，重跑通过。Issue #32 等用户确认发布。
- 未验证：Windows 和安卓上的真实截屏、录屏操作。
- 用户「发布」：运行 `publish-held-build.yml`（编译编号 48015792132，发布运行 48020057165），发布 `dkts-v0.3.82-a368`，含安卓 APK、Windows 便携版和安装版、插件 0.8.115、源码 ZIP。Issue #32 已自动关闭。

## 2026-12-08 · R-20261208-009 通过桌面端 MCP 调试器件（第一步：只读）

- 用桌面端 MCP（10.87.21.198:8766）读取：仪器已连接（1498377），未授权，工程「项目 1」有「DC 测试」「时间扫描」两页。
- 读了用户手动测的 11 组数据：16:29 双端 ±2.75 V 扫描电流约 1e-10 A，有回滞；16:34 PMU 脉冲 ±3 V 约 1e-9 A；16:35 的 0→2.4 V（0.1 V 步）从 0.1 V 就有约 2 µA，2.4 V 触及 1 mA 限流后停止（标为失败）。器件状态比 16:29 明显变了（导通高了约 6 个数量级）。
- `dkts_plan` 预检 DC 测试不能执行：「System Mode 的 RI 不能保证整个 sweep 固定档位；请使用 Auto / 最低自动量程」——当前页面用了固定量程。MCP 只能调读数时间表，不能改电压、限流、量程（设计如此），所以要用户在桌面端把页面改成安全参数并授权。
- 未做任何硬件输出。

## 2026-12-08 · R-20261208-010/011 记录：MCP 全部权限、测试易用性问题

- 新建 `docs/USABILITY_REVIEW.md`，记下 9 条（U1–U9），每条有现象、原因、建议。
- U1（用户觉得像 bug 的 DC 报错）查明：DC 默认「优化加速」走 System Mode，只能 Auto 或「最低电流档」；但扫描段「量程」下拉框不分执行方式都列出固定档，选了固定档要到编译时才被拒，报错也不说哪个端口。确属设计缺陷。用户现在的绕过办法：把扫描段量程改 Auto（需要压低量程用「最低电流档」），或执行方式改「逐点」。
- U3／R-20261208-010 写了方案草稿（`dkts_page_get`／`dkts_page_edit`，授权改为每次运行重新预检）。尚未写代码。

## 2026-12-08 · R-20261208-010/011/012 MCP 全部权限与易用性修正（插件 0.8.116）

- 需求：R-20261208-012（U6 不做；其余都改；MCP 少设关卡）。处理结果逐条见 `docs/USABILITY_REVIEW.md`。
- 文件：`ai-workflow.js`（page_get／page_edit、授权简化、手动运行记录）、`plugin.js`（去掉授权确认框，save 接入界面持久化）、`measurement-runtime.js`（优化加速忽略隐藏量程、超限处理、参数快照）、`kxci-measurement.js`（逐点和优化加速按超限处理继续）、`measurement-data.js`（dktsSettings、名称摘要、脉冲时间列）、`panel-dc.js`、`model.js`、`language-en.js`。DKDS `85d120ad`（内核参数检查，只推 main）。
- 测试：DKTS npm test 416 项全过（新增 U1、U2、U4、U5、MCP 读写参数的测试，改写授权测试）；DKDS `npm run check` 527 项全过。
- 真机：插件 0.8.116 已通过桌面端 MCP `dkts_plugin_install` 装上（0.8.115 → 0.8.116），需重启 DKTS 生效。安装前看到用户又测了一次 DC（逐点），第 113/163 点触及限流后停止。
- 未验证：新插件在 4200A 上的实际运行（等重启和授权）；U8 中止后 DO 的仪器行为。

## 2026-12-08 · R-20261208-013 实时显示时叠加旧数据；图 2 显示不成功（插件 0.8.117）

- 原因 1：在历史数据里勾选记录会把图窗 1 的来源整个换成所选记录（`chooseHistory` → `saveGraphSetting(0,'source',ids)`），图窗只有「跟随当前测量」或「固定记录」二选一，所以实时曲线和旧数据不能同时显示。
- 原因 2（推断）：图窗 2 默认是 Ids–Vg（转移特性）；只扫漏极的两端数据画不出转移曲线，放进图 2 就是空白。
- 修改：图窗来源可同时含「当前轮结果」和所选记录（`latest\nid…`）。测量进行中勾选或「显示到图窗」会保留实时曲线；新一轮测量开始时保留用户选的对比记录。放进图窗的记录若当前图类型画不出，自动换成第一个能画的类型并在状态栏说明。（`panel-results.js` sourceWith／showRecords，`panel-history.js`，`panel-plots.js`）
- 测试：npm test 416 项全过；本地预览：历史记录「显示到图窗 → 图窗 2」正常显示。测量中的实时叠加离线预览无法模拟，未在仪器上验证。
- 插件 0.8.117 已通过桌面端 MCP 安装（覆盖 0.8.115，含 0.8.116 的全部改动），需重启 DKTS。

## 2026-12-08 · R-20261208-014 时间测试数据看起来不连续（插件 0.8.118）

- 查了桌面端 17:06 的「时间扫描」（SMU 时间偏置：2 V 1 s + 0.1 V 3 s，20 个循环，0.1 s 一个读数）：800 个点，时间 0.017–79.917 s，相邻间隔全部 0.1 s，仪器计时，没有缺点。数据本身连续。
- 原因：时间图按「循环」列把数据切成 20 条曲线（每条 4 s），曲线之间不连线、颜色各异，看起来断开（`model.js` curvesFromArtifacts 的分组列含 cycle；实时预览同样按 cycle 分组）。
- 修改：横轴是时间时（I–t、V–t、R–t 或 X 选时间）不按循环分曲线；I–V 等仍按循环分。新增测试。
- 测试：npm test 417 项全过。插件 0.8.118 已经 MCP 装到桌面端，需重启 DKTS 生效。

## 2026-12-08 18:40 — 两端器件小电压 DC 实测（桌面端 MCP）；插件 0.8.120

- 需求：R-20261208-009（通过桌面端 MCP 调试器件）、R-20261208-012（MCP 少设关卡）。
- 实测（4200A 1498377，SMU1→D，S 接 GNDU）：用 MCP `dkts_page_edit` 把 page-1 改为 DC 逐点，0→0.5→0 V，步长 0.05 V，限流 1 mA，量程 Auto，超限处理=标出该点并继续；`dkts_start` 运行，22 点全部状态 N，无限流。
  - 正扫 0.05–0.5 V：电流 0.9–11.5 pA，约 40 GΩ；回扫电流更低，0.25 V 以下变负（-0.6 至 -3.7 pA）。
  - 正、回扫之差约 ±3 pA，与扫描速率（约 0.04 V/s）下的线缆/样品电容充放电电流相符，属位移电流，不是电阻回滞。
  - 对比当天 16:35 的 µA 到 mA 低阻状态，器件现在是高阻（或接触变化），需用户确认探针接触。
  - 每点约 1.2 s（pA 档 Auto 量程加 normal 积分）。
- 修复：数据名把多段扫描写成「D 0→0 V」，改为列出每段终点（「D 0→0.5→0 V」）。`measurement-runtime.js` settingsSummary。
- 测试：`npm test` 全部通过；插件 0.8.120 已通过 MCP 安装到桌面端，重启 DKTS 后生效。
- 未验证：重启后的数据名显示；实时 + 历史叠加和时间图连续性仍待实机查看。

## 2026-12-08 18:45 — 重新扎针后的器件检查；咔咔声来源；MCP 可视化方案

- 需求：R-20261208-015/016/017 已先记录。
- 器件检查（桌面端 MCP，SMU1→D，S 接 GNDU，DC 逐点）：
  - ±0.1 V，步长 0.02 V，Auto 量程：约 780 Ω，正负对称，往返重合，接触良好。零偏读数 +2.0 µA / -0.54 µA，是换档后残余，未单独测。
  - ±0.5 V，步长 0.05 V，固定 1 mA 量程，限流 1 mA：电阻随电压下降（0.05 V 时 777 Ω，0.4 V 时 475 Ω），正负对称，无回滞，可重复。0.45–0.5 V 碰到 1 mA 限流，状态 C，按「标出并继续」保留。0.1–0.4 V 段近似 I∝V^1.3。
  - 限流点只有 TI（读到 C 后不再读 TV），所以电压列为空/0，是如实缺测。
- 咔咔声（R-015）：逐点模式每个点先发 DV（新电压 + 限流），再发 TI/TV 各读一次，所以确实是逐点下发。Auto 量程时，每点电流测量要从当前档位重新换档；pA 级电流要经过前置放大器各档的继电器，所以上一轮 ±40 GΩ 测试每点约 1.2 s 且咔咔多次。µA 级电流不进前置放大器低档，所以本轮每点约 0.23–0.26 s。固定量程或「DC 优化」可减少换档。未做声学确认，需要用户听本轮是否安静。
- MCP 可视化（R-016）：方案待用户确认后实现。
- 未验证：0.8.120 数据名需要重启后才看到。

## 2026-12-08 19:40 — R-20261208-018/019/020：限流后默认不再升压、MCP 操作逐项演示；插件 0.8.121

- 需求先记录：R-20261208-018（只要轨迹和屏幕边缘光，把过程做好）、R-019（接器件测各档读数时间）、R-020（限流后默认不再升压，停止只能手选）。
- R-020 手册核对：Clarius「Exit Condition」默认 None（继续），可选在测试、器件、站点或整个工程级别退出；KXCI 对应 `EC 0/1`。4200A 没有「限流后不再升压」的自带功能；限流时 SMU 自己把电流钳在限流值（输出电压降到刚好给出限流电流）。来源：4200A-SCS 参考手册（manualshive 镜像，Rev C）。
- R-020 实现：
  - `model.js`：「超限处理」新增 `hold`（不再升压）并设为默认。旧工程迁移出来的 stop/skip 不是用户选的，统一改为 hold，用 `limitPolicy:2` 标记已迁移；用户在下拉里手选的 stop 保留。
  - `kxci-measurement.js`：逐点模式下碰到限流后，同一次扫描中 |X| ≥ 限流点电平的点不施加、不测，扫回限流点以下或开始新一轮扫描再继续。这些点没有仪器回应，不进数据表，只在数据的 metadata `heldPoints` 中逐点列出（数据层本来就拒绝没有仪器原始回应的行）。限流点也读 TV，记下限流时器件上的实际电压，原来是空的。
  - 优化（系统模式）原来写死 `EC 1`，即默认碰限流就退出，现在只有选「停止」才发 `EC 1`，否则发 `EC 0`。整段由仪器扫描，所以「不再升压」在优化模式下等于继续，由 SMU 钳住电流；下拉的提示里写明了。
  - `panel-dc.js`：下拉顺序改为「不再升压 / 标出该点并继续 / 停止本测试」。
- R-018 实现：
  - DKDS `830c4838`（只推 `main`，未发版）：`ai-presence.js` 支持插件给出多个落点（`{steps:[…]}`），每个落点前调用插件的 `presenceStep` 准备界面（切标签、滚动到控件），落下后调用 `presenceArrived` 展示新值。只用于显示，钩子最长 4 s，停止类命令不等待。安卓舞台页已重新生成。
  - DKTS：`page_edit` 依次走「测试页条目（打开编辑器）→ 每个被改的控件（按应用顺序）」，输入框逐字打出新值，下拉直接显示新选项；之后一次保存，编辑器显示保存后的值。不加任何「AI」标签或提示文字。
  - 修复：AI 改参数后，如果编辑器里该页有未保存的草稿，会继续显示旧值。现在 AI 保存时先丢掉该页草稿。
- 验证：
  - `npm test` 418 项全过，新增限流不再升压、旧工程迁移、落点顺序和钩子参数的测试；DKDS `npm run check` 中 core-ui-services 因安卓舞台页未重新生成而失败，重新生成后通过；column-access-benchmark 单独运行通过（计时偶发）。
  - 本地预览（DKTS 固定的 DKDS 提交加本次 presence 改动）：用 `source:'mcp'` 走真实 `dkts.page_edit`，3 个字段依次落在 D.limitI、策略页的 onLimit、D.segments.0.step，共 4.5 s，结束后编辑器显示新值；截图可见边缘光、落点和正在打出的「0.75」。
- 插件 0.8.121 已通过 MCP 装到桌面端，重启 DKTS 生效。逐项演示需要 DKDS 发新版并让 DKTS 跟进；当前 DKDS V3.72.25 会退回到只指向测试页条目（不报错）。
- R-019 未做：用户正在用仪器（时间扫描页已改成 PMU 偏置阶梯并运行），为避免同时控制仪器没有改该页或启动测试。等用户空出仪器后再做。

## 2026-12-08 20:00 — R-20261208-021 插件更新「版本未提高」；插件 0.8.122

- 原因：这次不是没加版本号。我先用 MCP 把 0.8.121 装好，等待重启；推送后更新通道也发布了 0.8.121。运行中的 0.8.120 和自己比，认为有更新并弹窗；DKDS 安装时却和已装好待重启的 0.8.121 比，于是拒绝：「内置插件更新版本必须高于当前有效版本：0.8.121 ≤ 0.8.121」（PLUGIN_VERSION_NOT_NEWER）。我每轮都「MCP 先装、再推送」，所以每次都会撞上。
- 修复（`plugin-update.js`）：
  - MCP 安装和通道安装成功后，都记下已装好待重启的版本；检查更新时以它为准，相同版本不再弹窗，状态栏显示「v… 已安装，重启 DKTS 后生效」。
  - 收到 PLUGIN_VERSION_NOT_NEWER 时，弹窗显示「需要重启 DKTS」，并记下等待中的版本；其他错误照常报「插件更新失败」。
- 测试：新增 `tests/plugin-update-pending.test.cjs`，按用户遇到的情况重现（运行 0.8.120，已装 0.8.121 待重启，通道 0.8.121），并确认其他错误照常报失败；`dkts-plugin-install-tool` 测试补上新辅助函数。npm test 420 项全过。
- 本轮不用 MCP 安装 0.8.122：桌面端运行的旧代码遇到同样情况还会报错，所以让应用自己的更新弹窗来装（0.8.122 高于待重启的 0.8.121，可以装上）。

## 2026-12-08 20:30 — R-20261208-022 限流后照常加压并如实记录；R-023 PMU 每段 1 点；插件 0.8.123

- R-022（取代 R-020 的「不再升压」默认）：
  - 去掉「不再升压」。「超限处理」只剩「继续并标出限流点」（默认）和「停止本测试」（只能手选）。
  - 继续时每个点照设置加电压，SMU 自己把电流钳在限流值，数据表逐点记录读到的电流和电压，并标出限流点。限流点照样读 TV（R-020 加的），所以限流时器件上的实际电压也会记下。
  - 执行器去掉了跳点逻辑，数据 metadata 不再有 `heldPoints`。
  - 迁移（`limitPolicy:3`）：旧工程里迁移填入的 stop，以及 R-020 版本保存的 hold，都改为继续；R-020 版本（policy 2）下用户手选的 stop 保留。
  - 优化（系统模式）：只有选「停止」才发 `EC 1`，否则 `EC 0`（R-020 已改）。
- R-023 结论：是设置问题，不是程序错误。
  - 桌面端 18:57、19:06、19:08 三次时间扫描（PMU1-1 偏置阶梯）的设置都是采样方式「窗口均值」（spot）。PMU 段式任意波形每个测量窗口返回一个均值（`:PMU:SARB:SEQ:MEAS:TYPE` 为 1），所以 2 段 × 30 循环 = 60 条。
  - 用同样设置算「窗口波形」（MEAS:TYPE 2）：100 kSa/s，每段 500 µs 约 50 点，共约 3000 点，编译通过。
  - 界面原来只在「目标」页的悬停提示里说明这一点。现在「目标 → 采样方式」下方直接显示「窗口均值：每个测量段 1 点（逐点数据请在「目标 → 采样方式」选窗口波形）」或「窗口波形：每个测量段约 N 点」；「扫描」页的计划摘要也加上同一句。本地预览确认两种方式切换时两处文字都会更新，控制台无错误。
- 测试：限流测试改为「默认继续、每点都是真实数据行、限流时记录电压、迁移规则」；npm test 420 项全过。
- 不通过 MCP 安装 0.8.123，让桌面端自己的更新提示来装（避免 R-021 的撞车）。
- 未验证：0.8.123 实机；窗口波形模式在桌面端实测的点数和时间轴。

## 2026-12-08 · R-20261208-024/025 · 双页翻译图标与截屏和录屏插件

- DKTS 从 `2436df9` 接续。DKDS 本地提交 `10fbb91049757267465398f44f13a10a85df05f2` 负责状态栏图标、框架 `ctx.io.capture`、插件界面和 SDK 清单。DKTS 的 `tools/dkds-pin.json` 指向该提交，AI/MCP 测试随上游已有的参数校验更新用例。
- 语言切换使用「文」与「A」交叠的双页图标。截屏和录屏插件从「工具」进入，支持 PNG 文件名前缀、15/30/60 fps 与 2/4/8 Mbps，录制中可重新打开面板查看时长或停止保存。Android 由系统提供录屏。
- 验证：DKTS `npm test` 420/420，DKDS `npm run check` 527/527。DKDS `npm test` 550/551，唯一失败为旧版桌面退出断言 `test-v371115-plot-export-desktop-lifecycle-brand.js`，在基线 `830c4838` 独立复现。
- Chromium 同源预览核对中文和英文、桌面与平板尺度、工具菜单、参数面板及关闭键，并实际保存了自定义前缀的 PNG 和用 15 fps、2 Mbps 选项录制的 MP4。预览与两份独立源码 ZIP 存在 `dist/`。Windows 与 Android 实机采集未验收。本轮提供私有批注预览。

## 2026-12-08 · R-20261208-026 · 采集工具与 MCP 发布

- DKTS V0.3.83 指向 DKDS V3.72.26 `9f333c5500b7f9fd03d5b14456d453a176932ec8`，包含 `830c4838` 的 MCP 逐控件演示和 `85d120ad` 的未知／缺失参数提示。
- 采集工具在「工具」菜单显示图标，采用可拖动、可缩小的共享窗口。采集时自动隐藏设置。录屏底栏提供时长、暂停／继续、停止保存、中止丢弃。Windows 和兼容浏览器可选择保存文件夹。Android 截屏可选授权目录，录屏使用系统录屏。语言切换图形来自用户给定的两个 SVG，继承框架图标颜色。
- Chromium 同源预览验证双语图标、窗口拖动和折叠、采集自动隐藏、文件夹写入交互、暂停时计时停止、恢复录制、MP4 保存及中止丢弃。Windows 采集桥接测试验证所选目录、会话隔离及文件重名保护。DKDS 检查 527/527、测试 551/551，DKTS 测试 420/420。旧桌面退出断言已随现有退出协调器更新（测试修正）。未进行 Windows 和 Android 实机采集或 4200A 测量验收。
- 走 DKDS `dev` 的正式构建和 DKTS 的签名待发布构建。网页同源部署和源码归档由 DKTS `main` 触发。

## 2026-12-08 · R-20261208-027 · 采集菜单和录制控件对齐

- DKTS `7a9098c` 的预览采用 DKDS 本地提交 `79ff88f6a8a11b68b6441648d5ed66848ef39fac`。工具菜单的工作区和插件共用图标列，文字左对齐。录制状态放在「主题」左边，计时保留数字，暂停／继续、停止保存、中止均用图标。采集窗口标题栏的缩小和展开使用图标，提示从当前语言的无障碍名称读取。
- Chromium 在用户截图的 1367×881 尺寸下验证两行菜单文字横坐标一致，并核对录制图标的尺寸、次序、暂停／继续、MP4 保存、中止丢弃和窗口折叠。DKDS 检查 527 项、DKTS 测试 420 项通过。交付同源私有预览与两份源码 ZIP。

## 2026-12-09 · R-20261208-028 · 收紧录制控件和统一工具图标

- 接续 DKTS `31c7a18` 和 DKDS `79ff88f6` 的本地预览。DKDS 提交 `e00f2ebfb2b83656f3e05d0abc28c13c9d813ee0` 将录制控件间距缩至 2 px，组宽从约 155 px 缩到 119 px。语言切换采用图 3 的细线文／A 图形。工具菜单的波形和相机图标共用线宽、尺寸和主题颜色，文字仍左对齐。
- Chromium 复现旧版首次打开「工具」才发起截屏图标的 SVG 请求。图标改为随样式加载后，冷启动首次展开两个图标均已就绪，图标目录无独立网络请求。1367×881 下验证菜单对齐、语言切换、计时、暂停与继续、保存 MP4 和中止丢弃。DKDS 检查 527 项、DKTS 测试 420 项通过。
- 沿用原有私有批注入口，使用上述 DKDS 提交构建同源预览并提供两份独立源码 ZIP。本轮为网页预览验收。

## 2026-12-09 · R-20261208-019 实测结果、R-20261209-001 遗留问题修复 · 插件 0.8.124

**DKDS 核对：** `830c4838..9f333c55`（V3.72.26，Codex 发布）完整包含 MCP 逐控件演示（`ai-presence.js`、`aiStageHtml.ts` 未被改动）和 `85d120ad` 参数检查；新增截屏和录屏插件及保存目录、暂停／继续和中止功能，代码审阅未见问题。DKTS V0.3.83 指向该提交。

**R-019 接器件后各档读数时间（约 780 Ω，SMU1→D，S 接 GNDU，Smutimed，0.1 PLC 自动）：**

| 固定档 | 每次读数 | 首读 | 跳读 | 段边沿切换 | 与开路比较 |
|---|---|---|---|---|---|
| 1 mA、100 µA、10 µA、1 µA | 13.4 ms | 约 19.8 ms | 0 | 1.3–3.3 ms | 与开路一致 |
| 100 nA、10 nA | 13.5 ms | — | 0 | — | 0 V 偏置下读数全部超量程（器件偏置电流约 0.4 µA 大于档位），读数时间不变 |
| 1 nA（1 s 段） | 73.4 ms | — | 0 | — | 开路约 79 ms；规划按 +66 ms 估算偏保守，不改 |
| 100 pA（2 s 段） | 未得到 | — | — | — | 运行状态为完成（12 行），但通讯记录结尾是一串 `SP => 16`（忙），`GN` 无输出；用户随后断开设备，未复测 |

- 阶跃后几 µA 的拖尾在数十 ms 内衰减，属于器件本身。
- `smuTimedPlan` 的估算与实测一致或略偏保守，本轮不改；100 pA 档需复测。
- 测试页 page-2 仍是测量用的 smu-timed 设置（限流 1e-10、2 s 段、1 个循环、采样 0.02 s）。桌面应用已离线，未能恢复为备份（pmu-segmented、两段 2 V/1 s 和 0.1 V/3 s、采样 0.1 s、20 个循环、D 限流 0.01）。

**R-20261209-001 修复：**
- 时间扫描（仪器固定偏置／偏置列表）和阻态保持测试原先没有「超限处理」，触及限流时按旧默认 `EC 1` 停止。现在默认发 `EC 0`，每点照设置加电压并记下真实读数，限流点标 C。停止只在 DC 页手动选择（R-020）。Smutimed 本来就不因限流停止（只设 `limiti`），但不标限流点，这一点仍未处理。
- AI 改参数后，状态栏从程序路径改为界面名称，如「D 限流 I」「第 1 段 D 偏置」「策略 超限处理」。
- 文件：`measurement-runtime.js`、`ai-workflow.js`、新增 `tests/dkts-time-compliance-default.test.cjs`；插件版本 0.8.124。
- 验证：`npm test` 422/422，插件包已构建。未上机：时间扫描和保持测试限流继续的实际表现、100 pA 档读数时间、page-2 恢复。

## 2026-12-09 · R-20261209-002 · 统一底栏语言切换图标大小

- DKDS 的 `src/styles/presentation/control-status.css`（`ab9c82e4`）将状态栏语言图标从 16 px 缩到 12 px。首次排查确认原图标继承通用命令图标尺寸。再核对发现按钮与相邻按钮同为 18 px，调整按钮会影响点击区域，因此只覆盖状态栏内的翻译图标尺寸。相邻文字图标占 12×10 px，细线图形在新的 12 px 图标框内与之对齐。
- DKTS 更新固定的 DKDS 提交。Chromium 在 1371×758 下对照了新旧底栏，检查了首次渲染、按钮高度和 EN／中文双向切换。DKDS 检查 527 项、性能测试及 DKTS 测试 422 项通过。
- 更新同一个私有预览入口，HTTPS 返回 200 且健康检查报告新 DKDS 提交。交付 DKTS 和固定 DKDS 源码 ZIP。本轮验证范围为网页。

## 2026-12-09 · R-20261209-003 · DKTS V0.3.84 完整安装包构建

- 用户明确授权从 main 构建并发布。DKTS 固定使用 `ab9c82e48e365727229f931a4a2e1d30f56a24e6`，包含已随 DKDS V3.72.26 发布的两项 MCP 改进以及后续语言与录制图标修正。DKTS 插件为 0.8.124，包含时间扫描和保持测试的限流处理修正。
- 以上一已发布的 DKTS V0.3.83 a382 为基线递增应用版本至 V0.3.84。使用带最终构建标记的 main 提交触发统一工作流，正式构建序号以同 SHA 的 UI 工作流为准。Windows、Android 的签名及 Release 可用性以 Actions 和资产校验为准。

## 2026-12-09 · R-20261209-004 · DC 页易用性：分段、双向扫描、Outputs、历史图窗、框选、限流与校验提示 · 插件 0.8.125

**已做：**
- 分段（DC、脉冲、SMU 脉冲、波形、时间）：添加新段时，起点取上一段的终点，终点默认回到上一段的起点，步长自动改号，光标落在新段终点。改起点或终点时步长自动改号；改终点时，下一段的起点若与旧终点相同，也随之移动。用户仍可改任意值。
- DC 逐点：量程标签改为「测量量程 (A)」并加说明。固定量程小于限流时显示警告。限流列改名「限流 I (A)／限压 V (V)」，用不到的一列显示「—」并给出原因。
- Xsweep 行新增「双向扫描」复选框，对应原有的 `strategy.direction='forward-reverse'`（DKTS 生成回扫列表，转折点只测一次）。KXCI 没有双向扫描参数。策略页删去重复的「扫描方向」下拉框。
- 超限处理改为「继续（默认）／停止本测试」。继续时每个点都按设置加电压，并记下真实读数，限流点标 C；触及限流时额外读取该端口的实际电压。
- Outputs 起作用：逐点只读 Outputs 中的端口和物理量，例如 Ig 不读 Id／Is。删掉「逐点仅支持 Outputs=Id」的限制。默认图为 Outputs 对设定的 Xsweep，Psweep 用颜色区分；只有用户自己写了目标公式或 X／Y／H，才追加读取目标所需的信号。数据表的 x 为设定的 Xsweep，y 只含 Outputs。
- 历史：右键菜单可导出数据、导出数据和数据图、导出完整原始数据和删除（删除前确认）。点击的记录按 Outputs 作图；有多个图窗时依次显示在图窗 2、3……，只有 2 个图窗时固定显示在图窗 2，只有 1 个时显示在图窗 1。图窗 1 默认留给最新数据。
- 图中框选默认放大到所选范围。
- 策略页、目标页和时间页：标签与控件间留 3–7 px，字段等宽并两列排布，说明与字段相隔 10 px。
- 方案校验：在原因后另起一行给出解决办法，并加「跳到该设置」按钮，按钮会切到对应页签并高亮该字段。
- 文件：`panel-fields.js`、`panel-dc.js`、`panel-pulse.js`、`panel-waveform.js`、`panel-time.js`、`panel-history.js`、`panel-plots.js`、`panel-editor.js`、`panel-plan-check.js`、`panel-results.js`、`kxci-measurement.js`、`measurement-runtime.js`、`measurement-data.js`、`model.js`、`ui-shell.css`、`ui-page.css`；新增 `tests/dkts-dc-usability.test.cjs`。

**验证：** `npm test` 427/427 通过。本地预览中检查了分段自动填写与对焦、框选放大、历史点击到图窗 2、右键删除（演示数据）、策略页排布，以及从校验提示跳到 D 限流。

**未做或未验证：**
- 左右双 Y 轴需要 DKDS 绘图框架支持，本轮没有做；Id 和 Ig 先共用同一个电流轴，建议使用对数 Y。
- 未上机验证：逐点只读 Ig、限流时补读电压、桌面应用里的历史删除、安卓上的触摸对焦和数字键盘。

## 2026-12-09 · R-20261209-005 · 数据图左右双 Y 轴 · 插件 0.8.126

- DKDS `main` 提交 `f81cf786b4eb2903a1bc26fa91816530bea60f29`（未发布正式版）：ScientificCurveSurface 新增通用右侧 Y 轴。曲线加 `yAxis:'right'` 后，画在右轴上，右轴有独立范围、刻度（`y2TickFormat`）和标题（`y2Title`）。框选、滚轮、工具栏和双指缩放会同时移动两轴；适应数据、复位和对数切换会同时清空两轴。点选、数据点标记和范围高亮都按曲线所在的轴计算。没有右轴曲线时与原来一样。SDK 类型已同步，新增 `tests/test-scientific-secondary-y-axis.js`。DKDS `npm run check` 528 项通过。
- DKTS 固定 DKDS 更新为 `f81cf786`。`panel-plots.js`：Y 信号有两个以上时，第一个画在左轴，其余画在右轴，改用虚线，图例标注「（右轴）」；两轴各自做 SI 前缀换算并显示标题；框选时一并带上右轴范围。插件 0.8.126。
- 验证：DKTS `npm test` 428/428。本地预览（使用本地 DKDS）在图窗 2 选择 X=Vg、Y=Ids+Ig：左轴 Ids (µA)，右轴 Ig (pA，红色虚线)；框选两轴同时放大；双击轴切换对数后两轴同时变；复位恢复两轴；控制台无错误。
- 未验证：安卓上双指缩放时右轴的表现、桌面应用实机效果；右轴目前沿用左轴的线性／对数设置，不能单独切换。

## 2026-12-09 · R-20261209-006 · 双向扫描全覆盖、单行回退修复、SMU 脉冲目标/策略页、限流标记改为可选（插件 0.8.127）

- 回退原因：R-004 把时序字段列宽上限设为 220px，网格按 220px 算列数，6 个字段在 1600 宽下换成两行；R-004 又让方案校验的问题框与汇总各占一整行。两处均由我引入，已改回：`auto-fill` 配 `1fr` 列；方案校验改为可换行的单行 flex。
- 双向扫描：`model.dualSegmentRows` 生成回扫段（转折点只测一次，末段单点只提供转折点）。PMU Pulse I–V（`direction`、`secondary.direction`）和 SMU 脉冲（`smu.direction`）在 `timedSummary` 展开，`measurement-runtime` 把展开后的段送到仪器。DC 新增 `strategy.directionP`；优化加速带 Psweep 的双向扫描改走原生列表（与 Generator 相同的 VL 列表 + 跟随轴），不再禁止。复选框由 `panel-pulse.js` 的 `dualSweepBox` 统一生成，放在扫描角色下拉框右侧同一行。
- SMU 脉冲目标、策略页改为只读字段面板（采集端子／采集量／采样时刻；执行方式／时间来源／脉冲间）。
- 限流标记：`strategy.markCompliance` 默认 false。关闭时数据表不含 `complianceFlag`、`complianceRole`、`measurementStatus`、各端口状态列与端口状态 JSON；逐点模式限流点不再额外读 TV；结束提示不报限流点数。KXCI 原始响应列不变。
- 验证：`npm test` 431/431（新增双向扫描点数与 P 往返列表、限流标记默认关闭、无标记时不出 C 列的测试）。本地预览 1600 宽逐页检查 DC／转移／输出／时间扫描／保持／Pulse I–V（SMU 脉冲与任意波形）的扫描、目标、策略页；任意波形输入设置 6 个字段一行，方案校验一行；复选框与下拉框中心偏差桌面、平板均为 0 px。
- 未验证：4200A 实机上的双向扫描（PMU 分段回扫、SMU 脉冲回扫、优化加速 P 往返列表）；PMU Pulse I–V 扫描页因离线预览无法映射 PMU 只做了代码和点数测试；时间扫描、保持测试碰到限流的标记选项未加（这两类没有策略页超限选项，默认不标记）。

## 2026-12-09 · R-20261209-007 · 去掉双向扫描悬停提示；auto 量程说明（插件 0.8.128）

- `panel-pulse.js` `dualSweepBox`：去掉悬停提示，只有复选框被禁用时才显示原因。
- auto 量程（依据代码与仓库内 Rev F 核对记录，在线手册 tek.com 拒绝自动访问，未重新取到原文）：
  - DC 优化加速：「最低电流档」选 Auto 时发 `RG ch,1E-9`（带 PA 的 SMU）或 `RG ch,1E-7`（不带 PA），即「自动量程，下限 1 nA／100 nA」；选具体档位时发 `RG ch,该档`。固定档在原生扫描中被拦截（Rev F 不保证 RI 在 ME 扫描中全程锁档）。
  - DC 逐点：测量量程 Auto 时不发 RI/RG，用仪器当前的自动量程状态，下限沿用此前最后一次 RG（可能是上一次优化加速测试留下的）；选固定档时每次 DV 后发 `RI ch,档,限流`。
  - PMU：`:PMU:MEASURE:RANGE` 模式 0 自动、1 限制自动（最低档）、2 固定。
  - 4200A 没有「限流点自动旁路或导出时剔除」的功能：只有 EC（碰限流退出测试）与每个读数自带的 N/C 状态字母。
- 验证：`npm test` 通过（见提交）。未验证：逐点 Auto 继承上次 RG 下限的情况未在实机复现。

## 2026-12-09 · R-20261209-008 · 自动换档依据原厂手册；手册存放

- 读用户提供的 KXCI Rev. F（2026-09）与 Clarius 用户手册 Rev. G（2026-09）。结论写入 `docs/reference/4200a/manuals/README.md`：RG 为自动换档最低档，默认 100 nA（无前置放大器）／1 nA（有前置放大器），即本软件优化加速 Auto 所发值与仪器默认一致；RK 跳过档位；RF 换档后的延迟系数；SR 含 best fixed 源量程；PMU 限制自动用于缩短测试时间。自动换档何时升降档的算法不在这两本手册中（在 SMU 用户手册）。
- 仓库为公开仓库，两本手册版权页禁止未经许可复制，PDF 未入库，只提交页码索引；存放位置待用户决定。

## 2026-12-09 · R-20261209-009 · FS-Pro 限流与量程对照（仅回答，未改代码）

- LabExpress 手册印刷页 15：Limits 每个管脚一个限值，电压模式即限流、电流模式即限压（对应 4200A Compliance）。印刷页 35–36：逐点瞬态直流的策略有「Check Over Limit」（检查电流/电压限值、功率限值，默认不勾）和超限处理「停止本 page / 忽略超限点」；逐点模式每个扫描段有量程，默认 Auto 由测试驱动自动选，也可固定。手册没有「最低电流档」。
- DKTS 对照：限值表（限流 I／限压 V）与 FS-Pro 一致；逐点段量程一致；「最低电流档」（RG）是 DKTS 额外加的；超限处理有继续／停止，没有 FS-Pro 的「忽略超限点」，另有限流点标记。
- Auto：优化加速 Auto 发 RG 默认值（100 nA／1 nA，与仪器默认相同）；逐点 Auto 不发 RG，沿用此前设置，可能不一致。建议待用户决定。

## 2026-12-09 · R-20261209-011 · 最低电流档说明；逐点 Auto 恢复默认下限 · 插件 0.8.129

- `panel-dc.js`：限值表列可带说明，「最低电流档 (A)」表头用统一的 `timeHelp` 问号（与时序字段同一样式）。预览 1440×900 悬停核对通过。
- `kxci-measurement.js`：`compileSweep` 按模块清单给每个端子算出仪器默认下限 `autoFloors`（KXCI Rev. F 5-51：有前置放大器 1e-9，无 1e-7）；逐点 Auto 段在 DV 之后发送 `RG ch,默认值`，与优化加速 Auto 一致，防止沿用上一次测试的 RG。固定档仍发 RI，限制自动仍发用户值。
- 测试：`dkts-native-measurement-runtime` 新增断言（RG 1,1e-7 在首个 TI 之前）；全量 431/431 通过。
- 未验证：实机 4200A 上逐点 Auto 发 RG 后的读数（需台架）。

## 2026-12-09 · R-20261209-012 · 只采集 Outputs；Outputs 信号选择 · 插件 0.8.130

- 优化加速（System Mode）：以前不超过 6 项时把所有活动端子的 V/I 全部列入 `LI`；现在只读 Outputs（及用户自写目标公式用到的信号），Outputs 为空时只读 Id。`systemRows` 的原始应答改为取第一个已读信号；`measurement-data` 对 DO 记录按已读信号校验，漏极 V/I 未读时不再存成全空列。
- Outputs 控件：DC 与 SMU 时间扫描（时间偏置、线性步进）可输入；聚焦弹出允许信号列表，点选即追加/取消，失焦统一成「Id, Vg」（规范大小写、去重，中英文逗号与空格均可）。时间扫描的 Outputs 与「目标」页的采集信号是同一份数据。PMU 时间扫描、脉冲、保持、PUND/耐久的 Outputs 仍为只读：这些测试一次测量同时得到 V 和 I，或由测试类型目标决定。
- 未改：逐点模式（R-004 已只读 Outputs）；SMU 脉冲模块每个脉冲同时返回 vd/id，取舍需改模块并上台架。
- 耗时表现状：`model.js` 的 SMU_TIMED_RANGE_MS 是时间偏置（Smutimed）每次读数按 PLC 与电流档的实测附加时间，测的是读数本身，没有分「读电压／不读电压」；Pulse I–V（Smupulse）没有按档位的耗时表。需台架补测。
- 测试：全量 431/431；新增 LI 只含 'I1'、时间扫描不再读 I1 的断言。预览 1440×900：DC 点选 Ig、Vd 得「Id, Ig, Vd」，输入「id vg,ig id」失焦得「Id, Vg, Ig」；时间偏置点选 Vg 后目标页出现 G/Voltage。
- 未验证：实机 4200A 优化加速只读部分信号的运行。

## 2026-12-09 · R-20261209-013 · 脉冲测试 Outputs 可选 · 插件 0.8.131

- `model.js`：脉冲设置新增 `outputs`（空 = V、I 都保存），`pulseOutputQuantities` 解析出要保存的量；只接受 I/V + 端子字母，否则在 Outputs 处报错。
- `measurement-runtime.js` / `measurement-data.js`：Pulse I–V（PMU、SMU 脉冲）与 PMU 时间扫描的记录按 `pulseOutputs` 只保存选中的实测电压/电流列；仪器测量过程不变（每个脉冲本来同时测 V 和 I），不省时间。PMU 双通道时，所选的量对每个通道一样适用。
- `panel-dc.js` / `panel-time.js`：这些页面的 Outputs 可输入并带信号列表，信号名跟随当前脉冲端子；列表至少保留一个信号（DC、时间扫描同样）。保持、PUND、耐久的 Outputs 仍由测试类型目标决定，未改。
- 测试：全量 431/431；SMU 脉冲用例新增 Outputs「Id」时不保存 drainVoltageV、错误信号报错。预览 1440×900：PMU 时间扫描取消 Vd 得「Id」，再取消 Id 被拒绝。
- 未验证：实机运行。

## 2026-12-09 · R-20261209-014 · Outputs 就是显示和保存的数据；SMU 手册量程选项 · 插件 0.8.132

- `measurement-runtime.js`：每次测量的 scope 带 `savedColumns`：DC = Outputs 信号（+ 用户自写目标用到的信号）+ Xsweep 设定值 + Psweep 设定值；时间扫描 = 时间 + Outputs；保持 = 时间、Vd、Id、R；Pulse I–V / PMU 时间扫描 = 选中的实测 V/I + 设定值（波形或时间扫描再加时间；不存 V 时用脉冲序号作 X）。流程中的每一项沿用各自的 savedColumns。
- `measurement-data.js`：有 savedColumns 时，表里只留这些列、会变化的分曲线序号列（循环、P 点、段等）和用户开启的限流标记列；不再保存原始应答、状态、来源、各端子设定电压等文字/辅助列。R-013 的脉冲专用过滤并入此处。
- `kxci-measurement.js`：开启限流标记时不再额外读电压（Outputs 没有就不采）。
- SMU 手册 4200A-SMU-900-01 Rev. A：Force Range 与 Low Range 见 3-19，Measure Range（Auto / Limited Auto / Best Fixed / 指定档）见 3-23；Best Fixed 测量档按限流值选一个固定档，源档按全部源值选一个固定档；Pulse Mode 只能用固定档或 Best Fixed（3-21）；Report Status 勾选时才记录状态（3-24）。
- 测试：全量 431/431；更新依赖旧附加列的 4 个用例，新增优化加速只存 plannedXVoltageV + drainCurrentA 的断言。
- 未验证：实机运行；数据中心里已有的旧记录不变。

## 2026-12-09 · R-20261209-015 · 脉冲 Outputs 可选 Index · 插件 0.8.133

- Pulse I–V 与 PMU 时间扫描的 Outputs 列表为 Id、Vd、Index（脉冲序号）；选了 Index 才保存序号列，不再在没选电压时自动加入。至少要有一个 V 或 I（列表点选拒绝、模型校验报「Outputs needs a current or voltage」）。没存实测电压而存了 Index 时，Index 是默认 X 轴；数据图仍可自选 X。
- 测试：全量 431/431；新增 Index 解析、仅 Index 报错、未选 Index 不存 point 的断言。预览 1440×900 PMU 时间扫描：点 Index 得「Id, Vd, Index」，去掉 Vd 得「Id, Index」，再去 Id 被拒绝。
- 未验证：实机运行。

## 2026-12-09 · R-20261209-016 端口扫描弹窗标题栏不见了（插件 0.8.134）

- 原因：端口扫描弹窗的外框限高 480 px，标题栏和正文一起放在外框里。内容超高后（6 个端口加模块与诊断折叠项），焦点落在底部「重新扫描」按钮时浏览器把整个外框滚上去，标题栏移出可视区；Core 又把外框设为 overflow:hidden，用户滚不回来。
- 修改：`ui-shell.css` 外框改为纵向 flex、不滚动，标题栏固定，正文 `min-block-size:0; overflow:auto` 单独滚动；`panel-connection.js` 每次重画（含重新扫描）把正文和外框滚回顶部。
- 验证：本地预览按同结构生成 20 行弹窗并聚焦底部按钮，修改前标题栏 top=-266 px，修改后外框 scrollTop=0、标题栏停在弹窗顶部、正文自行滚动；`npm test` 431/431。
- 未验证：4200A 桌面版实机界面（需装 0.8.134 后打开「已识别」确认）。

## 2026-12-09 · R-20261209-017 对数纵轴用 A 作单位，刻度带词头（插件 0.8.135）

- 修改：`panel-plots.js` 每次画图读取 Core 的纵轴类型（`displayYAxisType` 或 `data-dkds-y-scale`）。对数时左右纵轴标题去掉词头（「Ids (A)」），十倍刻度写成「100 pA」「1 nA」「1 µA」；线性时保持「标题带词头、刻度纯数字」。只改显示，数据不变。
- 验证：本地预览演示数据。图窗 1 双击纵轴切换对数后标题「电流 (A)」、刻度「10 µA」，切回线性恢复「电流 (µA)」和纯数字；图窗 2 双纵轴对数时左轴「10 µA」、右轴「1 pA」「10 pA」，标题「Ids (A)」「Ig (A)」。`npm test` 431/431。
- 未验证：4200A 实机测得数据的对数图（需装 0.8.135）。

## 2026-12-09 · R-20261209-018 / 019 时间扫描默认按时间作图、默认窗口波形；窄范围刻度位数（插件 0.8.136）

- R-018：`panel-results.js` 时间扫描（含 PMU 分段脉冲）运行后图 1 默认 I–t；以前自动存下的 Ids–Vds 默认换成 I–t，尚无保存视图的时间页同样从 I–t 开始。`plugin.js` PMU 时间页的图类型顺序改为 I–t、V–t、I–V。用户仍可另选 X / Y。
- R-018：`panel-plots.js` 线性刻度按相邻刻度间距决定有效位数（至少 4 位，最多 12 位），照片里全是「11.23」的纵轴会显示 11.2301、11.2302 …。
- R-019：`model.js` 新建 PMU 时间扫描默认「窗口波形」；Pulse I–V 与任意波形互相切换时，采样方式取各自默认（任意波形 → 窗口波形，Pulse I–V → 窗口均值）。已保存工程不改。
- 测试：runtime 测试断言 PMU 时间默认 waveform 后再显式设 spot 继续原有核对；宿主测试断言任意波形 → waveform、切回 Pulse I–V → spot。`npm test` 431/431。
- 预览：演示时间扫描页图 1 为「时间 (s)」作 X 轴。未在预览中复现 PMU 时间页窄范围数据；刻度函数用 node 核对（步长 1e-4 时 11.2301/11.2302/11.2303）。
- 未验证：4200A 实机 PMU 时间扫描结果图。

## 2026-12-09 · R-20261209-020 图窗只显示勾选的数据（插件 0.8.137）

- 原因：图窗 2 的数据来源曾设为「当前轮结果」（选图类型或上一轮结束时自动设上）。`sourceWith` 在放入历史记录时保留了这一项，于是最新结果和勾选记录一起画；每轮结束 `openRunResults` 也给所有放过历史记录的图窗加回最新结果。
- 修改 `panel-results.js`：「显示到图窗」只写入勾选的记录；仅当测量正在进行且该图窗正在实时显示本轮时保留实时曲线（R-20261208-013）。新一轮结束后，图窗 1 照旧显示新结果加原选择；图窗 2 及以后只放了历史记录的保持原选择，原本含「当前轮结果」的仍跟随。
- 验证：本地预览 DC 测试页，图窗 2 先设「当前轮结果」，再勾选 DC 测试 #1 放入图窗 2，来源菜单只勾「DC 测试 #1」，「当前轮结果」不再勾选。`npm test` 431/431。
- 未验证：测量进行中把历史数据放进图窗的情形未在本轮实机复核。

## 2026-12-09 · R-20261209-021 时序预览时间轴自动换单位（插件 0.8.138）

- 修改：`panel-preview.js` 的 `createPlanPlot`。X 轴标题以「(µs)」或「(s)」结尾时，每次画图按可见范围（缩放后的范围，否则全部数据）选 s / ms / µs / ns，改写轴标题并把刻度换算成普通数字（位数随刻度间距）。首帧画完后补一次重画，让标题与刻度一致。PMU 分段脉冲、任意波形和 SMU 计划时序预览共用此函数。只改显示。
- 验证：本地预览时间扫描页。SMU 计划预览（约 1 s）为「时间 (s)」；改 PMU 分段脉冲默认（约 35 µs）为「时间 (µs)」0–35；段 2 保持改为 5000 µs 后为「时间 (ms)」0–5.5。验证后恢复预览工程。`npm test` 431/431。
- 未验证：4200A 上 200 ms 级 PMU 方案（照片中的情形）。

## 2026-12-09 · R-20261209-022 图窗实时自动坐标轴、X 轴按测试参数预设（插件 0.8.139）

- 原因：`panel-plots.js` 的图窗视图（userView）一经设置就一直保留到图窗重建。放大、框选、滚轮，以及 Core 切换对数／线性纵轴时把当前 X 范围一并写入，之后新一轮实时数据都不再自动调整坐标轴。
- 修改：跟随本轮的图窗在新一轮（`ws.foregroundRun.id` 改变）开始时清除视图，回到自动；本轮内用户缩放仍保持。切换对数／线性（reason `axis-scale-toggle`）不再写入 X 范围。新增 `model.dcXRange(page)`，按 Xsweep 各段起止（或列表、常数）算出计划范围；X 为 Xsweep 设定值的图窗从第一点起就按完整计划范围（加 5% 边距）显示。
- 验证：预览中 `dcXRange` 对 −1→1、1→0.2 两段返回 [−1, 1]；`npm test` 431/431。无仪器无法在预览中跑实时测量，实时坐标轴行为待 4200A 上确认。
- 插件更新入口：DKTS 启动 8 秒后及每 30 分钟（空闲时）自动查 `plugin-2/latest.json`；目前没有手动检查按钮，同一版本点「稍后」后只在状态栏提示。

## 2026-12-09 · R-20261209-023/024/025 插件管理「检查更新」、图窗保持对数轴、DC 逐点段间量程切换（插件 0.8.140）

- R-023：DKDS `main` 提交 `38e7e168`（`src/core/plugins/manager-ui.js`）：插件用 `ctx.registry.add('ui.pluginManagerActions', id, {label, title, onInvoke})` 登记的操作，在插件管理中该插件卡片上显示为按钮（插件未激活或处理中时不可点）。通用功能，不含 DKTS 名称。没有改 `plugin-api.js`：它离 48 KB 运行时模块上限只剩 28 字节。DKTS 换到该 DKDS 提交（`tools/dkds-pin.json`），并在 `plugin.js` 登记「检查更新」，调用 `checkPluginUpdate({manual:true})`，即使之前点过「稍后」也会再提示。DKDS 未发布正式版；安装包里的 DKDS 要等下一次 DKDS 发布后才有此按钮，旧宿主上不显示也不报错。
- R-024：`panel-plots.js` 用插件设置 `plot-axes.logY` 记录哪些图窗用对数纵轴（切换对数／线性时保存）。图窗重建（切换测试类型、页面、图类型）时按记录创建对数或线性纵轴。
- R-025：`measurement-runtime.js` 去掉「扫描段间量程切换尚未接入」的限制，每段用自己的量程（优化预设一律自动）。`kxci-measurement.js` 的 Point By Point 在量程设定变化的那一点重发 DV，并按新设定发 RI（固定）或 RG（自动）。新测试：两段（0→0.1 V 固定 1 mA，0.1→0 V 自动）断言前两点前有 RI，第 3 点前重发 DV 和 RG，且无 RI。
- 测试：DKTS `npm test` 432/432。DKDS `npm run check` 528/528。第一次两次运行中 `test-v36878-column-access-benchmark` 的峰值内存比较失败；单独跑 6 次全过，原版也全过，改动版重跑全过，判断为偶发。
- 预览：DC 页图窗 1 设对数后切到时间扫描页再切回，仍为对数「电流 (A)」；插件管理里 DKTS 卡片出现「检查更新」，点击后请求 `plugin-2/latest.json`，状态栏显示「DKTS 插件已是最新版本 v0.8.140」。
- 未验证：段间量程切换未在 4200A 实机跑过（DKTS MCP 连接超时，未能远程安装插件）；RI 固定量程与限流不匹配时的仪器反应未实测。

## 2026-12-09 · R-20261209-026 发布 DKDS V3.72.28；安卓状态栏语言按钮图标

- 原因：安卓端状态栏由原生外壳 `mobile/src/components/NativeStatusBar.tsx` 绘制，图标只取状态项的 `icon` 文字。DKDS V3.72.26 把语言按钮从文字图标「文A」改为 CSS 遮罩绘制的命令图标（`iconName:'translate'`，不再给 `icon`），桌面和网页版正常，安卓收到空图标。平板 WebView 158，不是 `mask` 兼容问题。
- 修改（DKDS `main` `11d31522`）：`src/core/ui/modules/presentation/model.js` 的 `statusRows()` 在状态项只有 `iconName` 时补文字图标（translate → 「文A」），原生外壳无需改动；桌面／网页仍用原来的绘制图标。新测试加在 `tests/test-v36727-mobile-shell-density-overflow.js`：去掉修改时失败，加上后通过。
- 发布：DKDS V3.72.28（含 R-023 的插件管理卡片按钮），`main` 推到 `dev`，UI 热更新已完成，Windows 和 Android 安装包在编译。DKTS 没有手动换版本：`follow-dkds.yml` 发现 V3.72.28 正式版后自动切换、DKTS 版本加一、编译并开 Issue 等确认。
- 测试：DKDS `npm run check` 528/528。
- 未验证：平板锁屏，未能在真机上看到状态栏；需安装新 APK（或 DKDS UI 热更新生效）后确认。

## 2026-12-09 · R-20261209-027/028/029 双向扫描限单段、DC 与 DC 逐点设置分离、限流与量程自动取小（插件 0.8.141）

- R-027：`panel-dc.js`、`panel-pulse.js`（PMU Pulse I–V 主轴与 Psweep、SMU 脉冲）在扫描轴多于一段时「双向扫描」变灰、显示未勾选，提示「多段扫描不做双向扫描」。运行时同样忽略：`measurement-runtime.js` 只在该轴单段时做往返，`model.js` 的 `pulseDualSettings`、`smuPulseSummary` 有附加段时不展开往返。保存的勾选不删，删回单段后恢复。
- R-028：原来「DC」与「DC（逐点）」只是改 `dc.preset`，共用同一份 `dc`，多段设置会带过去。现在 `setIvType` 切换时整份交换：当前设置存入 `page.dcAlternate`，另一种取回自己的设置，首次用默认设置。`dcAlternate` 经过同样的校验，经过脉冲类型来回也保留，复制测试/流程时一并复制，改 B 端资源时同步，改测试大类时清除。
- R-029：`measurement-plan.js` 新增 `fitCurrentRange`：固定电流档下限流大于量程则降为量程，限流低于量程 10 % 则量程降到覆盖限流的最小档。计划检查不再抛「电流保护值与固定档位不匹配」，执行器（`kxci-measurement.js` 逐点 DV/RI）用同一函数，发出的 DV 与 RI 都带调整后的限流。界面里的限流数值不改（一个端口的限流对应多段量程），实际按段取小。
- 测试：新增 R-027（DC 优化/逐点两段＋双向仍是 17 点；脉冲两种类型点数不翻倍）、R-028（DC 与逐点来回切换各自保留、经过脉冲也保留）、R-029（三种情形）；R-025 测试改为 10 mA 限流＋1 mA 档，断言发出 `RI 1,0.001,0.001` 和 DV 限流 0.001。旧宿主测试改为切到逐点后为默认 Linear Step。`npm test` 435/435。
- 预览：DC 页加第二段后双向框变灰、未勾选、显示提示；删回一段恢复可选。
- 未验证：4200A 实机。

## 2026-12-09 · R-20261209-030 全部发布

- 插件 0.8.141 随 `main` 推送由「DKTS Core Web Preview」发到更新通道 `plugin-2/latest.json`（已核对 version 0.8.141）。
- DKDS V3.72.28 正式版（`v3.72.28`，含 EXE 和 APK）。手动触发 `follow-dkds.yml`：提交 `dc241af` 切换到 DKDS V3.72.28，DKTS V0.3.86；编译 48294716107 成功；按用户「全部发布」运行 `publish-held-build.yml`（48296549399）成功，发布 `dkts-v0.3.86-a409`，Issue #35 关闭。
- 未验证：4200A 实机与平板上的新安装包。

## 2026-12-09 · R-20261209-031～036 设置不再共用、page_edit 路径、图窗行为一致、逐点多循环、两行图例（插件 0.8.142，DKDS V3.72.29）

- R-031：逐个检查「同一份设置、不同开关」。除上轮的 DC／DC 逐点外，还有两处：Pulse I–V 与任意波形共用 `page.timing`（只改 `testMode`），时间页「SMU 时间偏置／PMU 分段／Linear Step」三种方式共用段、周期、采样等字段。改为：`model.setIvType` 在脉冲扫描与任意波形之间切换时把当前设置存入 `page.pulseAlternate`，另一种取回自己的或默认；`model.switchTimeMode` 用 `timing.modeSettings` 为每种方式分别保存 `smuMode/reference/sourceModes/段/事件/周期/积分` 等字段，`panel-time.js` 和 AI `page_edit` 改 `timing.mode` 都走它。PMU 脉冲与 SMU 脉冲按接线自动选择，没有开关，不在此列。
- R-032：`dkts.page_edit` 的路径去掉两端成对的引号（`"\"dc.terminals.D.segments.0.stop\""` 与不带引号等效），支持 `edits:[{path,value}]`，与 `set` 合并；`dc.preset` 映射为测试类型，并最先应用。鼠标轨迹（presence）用规范化后的路径。
- R-033：AI（MCP `dkts_start`）启动的测试原来不经过 `openRunResults`，图窗 1 不切到新一轮、图窗 2 的来源不整理。现在与界面启动相同。另外，给空图窗选图类型时原来会自动加入「当前轮结果」，与 R-020「图窗 2 只显示点过的记录」冲突，已删除。
- R-034（问答）：逐点测试每段有自己的量程；固定档段按 `fitCurrentRange` 取小——限流大于该段量程则按量程限流，限流不到量程 10 % 则量程降到覆盖限流的最小档；自动档段用设定的限流。界面里的限流数值不变。
- R-035：原因是逐点（KXCI User Mode）只实现了单次执行，`prepareRoutine` 遇到非仪器原生执行就报错。现在把逐点执行抽成 `executeUserMode`，多循环／流程中的逐点阶段由 `executeUserStage` 逐段执行并按循环编号记录。新测试：逐点两段×3 循环得 6 段数据、两次 `US`。
- R-036：图例由 DKDS 框架绘制，样式在框架未分层的 CSS 中，插件盖不过，改在 DKDS 做成通用功能（`main` `91f9d369`，V3.72.29）：上方／下方图例自动换行、最多两行，更多时上下滚动；4 px 细滚动条（取消全局 `scrollbar-color` 才能生效），鼠标悬停直接用滚轮滚动。插件里原来的单行横向滚动样式删除。
- 测试：DKTS `npm test` 全部通过（见提交）；DKDS `npm run check` 528/528。新测试 R-031（脉冲／任意波形、时间三种方式各自保留）、R-033（AI 启动接入结果视图、选图类型不加当前轮）、R-032 扩展（带引号、edits、presence）、R-035。
- 预览：图窗 2 放 12 条记录共 24 条图例，注入新样式后显示两行、可滚动 267 px 内容、滚动条宽 4 px，滚轮在图例上滚动一次 scrollTop 0→100。
- 未验证：4200A 实机上逐点多循环、段间量程与限流；DKDS V3.72.29 安装包要等 `follow-dkds.yml` 切换并经用户确认发布后才在 DKTS 安装包里生效，此前图例仍是单行。
- 安装：插件 0.8.142 已由更新通道发布（`plugin-2/latest.json`）；平板经 MCP `dkts_plugin_install`（channel）安装并用 ADB 重启，`runtime.status` 显示 0.8.142 已激活。桌面端（10.87.21.198）MCP 在线但本机没有它的令牌，未远程安装；可在插件管理点「检查更新」。

## 2026-12-09 · R-20261209-037～043 启动不等历史、横坐标名、图窗自动类型、中间插段、删除不保存、对话框放大、提示位置（插件 0.8.143，DKDS V3.72.30）

- R-037：卡住的原因是插件启动时 `restoreWorkspace` 在一次同步循环里把上次未保存工程的全部测量记录重新发布，记录多时界面要等它跑完。现在先恢复测试页并显示，记录每帧发布一条、每 10 条刷新一次历史，状态栏显示「正在后台加载历史数据…」。DKDS 打开工程文件时的加载不在本次范围。
- R-038：横坐标来自 `XY_SIGNALS.plannedXVoltageV` 写死的「Xsweep」。改为按扫描端子取信号名（漏极→Vds、栅极→Vg、源极→Vs、衬底→Vb；电流源扫描→Ids/Ig…），范围内扫描端子不唯一时只写 V／I。图例的 Psweep 分组改为「Vg = 1 V」这类写法；数据中心列名「Xsweep 设定电压」等按记录的扫描端子改为「栅极扫描设定电压」等（新记录带 `sweepTerminals`，旧记录保持原名）；精简导出的列名同步。
- R-039：放入图窗时原来只看「有没有曲线」，曲线没有一个可画点也算能画，于是空白且不报错。现在：所选记录类型一致时优先用记录自己的图（Outputs 对扫描量，或该测试类型的第一个图），否则当前图能画就保留；判断以至少一个有限点为准；本页不列的图改用等价的 X/Y 组合。预览：图窗 2 设为 R–t 后点 DC 记录，自动换回 Ids–Vds 并画出。
- R-040：`sweepSegmentActions` 每段都显示绿色加号（非末段 id 加 `-after-<段号>`），新 `insertSweepSegment` 在该段后插入：Start 取该段 Stop，Stop 回到该段 Start，后一段 Start 跟随新段 Stop 并重定 Step 方向。DC、PMU Pulse I–V、SMU 脉冲共用。预览：在两段中间插入成功。
- R-041：原因是插件的本地恢复快照（IndexedDB）在关闭工程选「不保存删除」后仍保留，下次启动在空白工程上把它「恢复」回来。DKDS `main` `5909edf9`（V3.72.30）关闭项目标签时发 `dkds:project-closed {id,title,saved}`；插件收到 `saved:false` 清空快照，再为当前工程重新保存。预览复现：关闭不保存后重开，状态栏原来显示「已恢复上次未保存的工程」。
- R-042：DKDS 对话框新增通用 `size:'comfortable'`（宽 580、标题 17 px、说明 14 px、输入框 42 px／15 px、按钮 40 px／14 px）。插件的测试次数、复制测试／流程、流程循环次数对话框使用。预览注入新样式后测得上述尺寸。旧宿主忽略该选项。
- R-043：参数页的方案校验框原来挂在参数页最上方，改到参数下方（仍有「跳到该设置」，出错字段标红）；扫描段之间不再插入提示：删除「固定量程小于限流」提示（R-029 已自动取小，说明并入测量量程的问号悬停），混合方法的段标改为悬停提示；「DC 偏置需使用 SMU 或 GNDU」「已改用工程共享端口」「请分配 SMU 端子」等改到底部状态栏。
- 测试：DKTS `npm test` 全部通过；DKDS `npm run check` 528/528（`test-v36878-column-access-benchmark` 首次运行偶发失败，单独 3 次全过，重跑全过）。
- 未验证：4200A 实机；R-041、R-042 需 DKDS V3.72.30 进入安装包（`follow-dkds.yml` 切换后待用户确认发布）才在桌面／平板生效，此前插件照常运行；启动卡顿在真机上的改善程度未测。
- 安装：插件 0.8.143 已发布到更新通道。平板处于锁屏休眠（Doze），MCP 端口在监听但 WebView 暂停，不响应，未能远程安装；桌面端没有令牌。两端解锁后可在插件管理点「检查更新」。

## 2026-12-09 · R-20261209-044～047 脉冲分段规则、图窗 1 收不到 Pulse I–V、图例重做、时间测试边测边显示（插件 0.8.144，DKDS V3.72.31）

- R-044：Pulse I–V（PMU，Xsweep 与 Psweep）和 SMU 脉冲的分段原来只按 Start／Stop 调 Step 正负号，改某段 Stop 时下一段 Start 不跟随（DC 有）。新增共用 `editSweepSegment`：改 Start／Stop 定 Step 方向；改 Stop 时，若下一段原本接在这段后面（Start 等于旧 Stop），下一段 Start 跟随并重定方向。预览：SMU 脉冲第 1 段 Stop 改 2，第 2 段 Start 变 2、Step 变 −0.1。
- R-045：图窗 1 一直「等待本轮数据」的原因：该测试从 DC 改为 Pulse I–V 后，图窗 1 仍是 Ids–Vg（transfer），实时绘制对 PMU 行在 transfer 下直接跳过。新增 `fitRunPlots`：测量开始时，跟随本轮的图窗若是本测试不列的图，换成本测试的第一个图（Pulse I–V 为 Ids–Vds）。历史变空的原因：本测试范围按「记录类型族＝当前测试类型族」过滤，改成 Pulse I–V 后之前的 DC 记录全部隐藏；改为本测试范围显示本测试的全部记录。分段 PMU 扫描每段是一次独立 PMU 执行、段结束即读回，修好图窗后逐段显示；段内实时依赖 PMU 缓冲计数在执行中更新，未在实机确认。
- R-046：DKDS `main` `0d3180fa`（V3.72.31）。原因：分析工作台的通用按钮样式（最小高 32 px、内边距 4×9）也作用在图例按钮上，每行图例 33 px 高，43 px 的两行区只露出一行半；标签另有 120 px 截断；条目多时自动改到窄侧栏；外壳全局 `scrollbar-color` 使 4 px 细滚动条失效。现在：图例固定在图上方，自动换行、标签完整（单项超宽才省略）、最多两行，其余上下滚动，滚动条 4 px，鼠标悬停滚轮直接滚动且不缩放图。本地预览（换入 DKDS 新文件）：12 条记录，图例 4 行内容、显示 2 行（行距 19 px），无截断，真实滚轮滚动 36 px，滚动条宽 3.6 px。
- R-047：时间测试 SMU 用 KULT 模块 Smutimed 一次执行完整个时间表，模块运行期间 KXCI 忙，不能取数，结束后一次读回；单次调用内无法边测边显示。拆成多次调用（例如每个循环一次）会在调用之间关断／重配输出，改变偏置时序，未经用户同意不做，已在回复中请用户决定。PMU 时间测试、DC 扫描（RD 预览）本来就边测边显示。
- 测试：DKTS `npm test` 445/445；DKDS `npm run check` 528/528（`test-v36878-column-access-benchmark` 内存基准在套件中偶发失败，单独运行全过，收集模式下整套通过）。
- 未验证：4200A 实机；PMU 段内实时读数；V3.72.31 需 `follow-dkds.yml` 切换并经用户「发布」后进入安装包，此前设备上图例仍是旧样式。
- 安装：插件 0.8.144 已发布到更新通道；平板仍在锁屏休眠，按用户「不用mcp安装了」本轮不再远程安装。

## 2026-12-09 · R-20261209-048 安卓语言图标（DKDS V3.72.32）

- 原因：安卓原生状态栏的图标位宽 12 px，语言项的文字图标是两个字「文A」，被折成上下两行（截图中「文」在上、「A」在下）。DKDS `main` `36a72ab3`（V3.72.32）改为单字「文」，原生状态栏图标同时限定单行（`numberOfLines={1}`，需新 APK 才生效）。DKDS `npm run check` 528/528。
- 未验证：平板实机显示；需 DKTS 跟随 V3.72.32 并经用户「发布」后进入安装包。

## 2026-12-09 · R-20261209-049 更正：语言图标保持「文A」（DKDS V3.72.33）

- R-048 把图标改成单字「文」未经用户同意，已撤回。DKDS `main` `23eff77b`（V3.72.33）：安卓原生状态栏把语言图标画成和桌面端一样的「文」左上、「A」右下，放在 12 px 图标位内（两个绝对定位的小字），不再作为一行文字被折成上下两行。HTML 同尺寸模拟确认与主题图标同高、不溢出。DKDS `npm run check` 528/528。
- 未验证：安卓实机显示（原生改动需新 APK，跟随 V3.72.33 并经用户「发布」后生效）。

## 2026-12-10 · R-20261210-001 时间测试 SMU 不分批；发布 DKTS V0.3.87

- R-047 的分批执行按用户「先不加」不做。
- DKTS 安卓语言图标仍错行的原因：状态栏图标由原生外壳绘制，只能随 APK 更新；平板装的 V0.3.86 基于 DKDS V3.72.28，修复在 DKDS V3.72.33，插件更新和 UI 热更新不覆盖原生部分。
- 用户「发布」：`publish-held-build.yml`（48461690700，编译 48331475887）成功，发布 `dkts-v0.3.87-a418`（DKDS V3.72.33），Issue #36 关闭。
- 未验证：平板安装 V0.3.87 后的语言图标与图例显示；4200A 实机。

## 2026-12-10 · R-20261210-002 清理旧独立框架

- 删除：`src/`（旧服务器、`shared/` 领域旧副本、`controller/`、`protocol/`、`transport/`）、`desktop/`、`web/`、`cli/`、旧安卓 App 源码（只保留 `android/signing-certificate.sha256`，正式发布核对 APK 签名要用）、`integrations/dkds/` 旧开发者插件；旧工具 `build-ui-system`、`build-ui-bundle`、`sync-android-assets`、`build-dkds-plugin`、`stamp-native-ui`、`audit-hardware-capability-drift`、`build-web-demo(-single-file)`、`web-demo-visual-smoke`、`ui-visual-smoke`、`prepare-dkds-plot-vendor`、`verify-dkds-installability`；只编旧版的工作流 `pr-native-previews`、`android-dkds-smoke`、`web-ui-demo`、`fspro-web-visual-pr`，以及过期重复的 `dkds-native-core-plugin`。
- 原因：`src/shared/` 的 KXCI／测量方案／能力库／身份核验停在 11 月，插件那份已更新到 12-09，两份已不一致；`plugin:build` 和两个手动工作流仍可能用旧逻辑编出包。
- 改动：`package.json` 去掉旧脚本、`main`、electron-builder 配置和 electron 开发依赖（`npm test` 不再先跑 `build-ui-system`）；`ci.yml` 改为用固定 DKDS 的安装器检查插件包；`verify-native-dkds-install.cjs` 版本号改从 `plugin.json` 读；`follow-dkds.cjs/.yml` 不再改已删的 `android/app/build.gradle`、`web/index.html`（安卓 versionCode 本来就由编译号决定）；`generate-app-icons.cjs` 不再写安卓 mipmap；网页根地址改为跳到 `/core/`，`/app/`、`/plugin-2/` 更新通道不变；FS-Pro 验收网页基线原样移到 `docs/reference/fspro-accepted-20261116/web/`，哈希锁定不变；更新 `ARCHITECTURE_TARGET.md`（迁移状态、过时的「No upstream writes」）、`MODULE_MAP.md`、README。
- 测试：删除只测旧代码的测试；`hardware-capabilities.test.cjs` 改测插件能力库（PMU 手册内容已取到，断言随之更新）；`android-shell.test.cjs` 换成只检查 Core 的 `core-android.test.cjs`；`npm test` 281/281。本地用固定 DKDS（V3.72.33）构建同源预览和网页站点成功；插件包通过 DKDS 安装器检查。`test-dkds-native-host.cjs` 通过。
- 已有问题（不是本轮造成，未改）：`test-dkds-native-plugin.cjs` 第 96 行断言期待 `native-fixed`，实际为 `smu-timed`，清理前就失败；DKDS SDK `validate integrations/dkds-native` 报 1 个错（`ui-shell.css` 自设控件最小高度，SDK 认为应由 Core 决定），所以 `ci.yml` 暂不加这一步。
- 未验证：GitHub 上 `core-pages.yml` 实际部署（推送后核对）；4200A 实机；不编译 EXE/APK。

## 2026-12-10 · R-20261210-003 过期插件测试；SDK 控件尺寸报错

- 插件专项测试 `tests/test-dkds-native-plugin.cjs` 有两处过期：新建时间测试默认是 `smu-timed`（R-20261207-009 起），不是 `native-fixed`；模拟旧工程时只删了 `onLimit`、留着新字段 `limitPolicy:3`，迁移就不补 `onLimit`，而真实旧工程两者都没有。两处按插件当前行为修正，整份测试通过。插件代码未改。
- SDK 报错 `PLUGIN_OWNS_CONTROL_GEOMETRY` 来自 `ui-shell.css` 的 `#dktsKeithley4200Page .dkts-dc-target textarea{min-height:52px}`（DC「目标」页公式框）。在本地预览实测：插件页面由 Core 工作台渲染，位于 `.dkds-analysis-workbench` 内，Core 的 `.dkds-analysis-workbench textarea{min-height:64px}` 在更高的样式层，所以这条 52px 从未生效；桌面（1440×900）和平板模式（960×640）去掉它后公式框都仍是 64px。判断：不改 DKDS，只删插件这一行死规则。
- 核对：删除前后「目标」页 72 个可见元素的位置尺寸签名相同；`dev-preview-shots` 扫描首屏平板截图逐字节相同，桌面截图只有状态栏内存读数不同。DKDS SDK `validate integrations/dkds-native` 通过；`ci.yml` 恢复这一步，并新增 `tests/plugin-sdk-contract.test.cjs` 让 `npm test` 也检查。`npm test` 282/282。
- 插件版本不变（0.8.144），界面无变化，不需要发插件更新。未验证：真机（无可见变化）。

## 2026-12-10 · R-20261210-004～011 DC 大类历史、扫描方向下拉、限值表头、悬停数值、Outputs 弹窗（插件 0.8.145，DKDS V3.72.34）

- R-004：历史「只显示同类型」按大类：DC 大类包含 DC 优化、DC 逐点、Pulse I–V（PMU 脉冲或 SMU 脉冲）和任意波形，时间扫描等其他大类不显示（`plugin.js` `sources()`）。记入记忆：Pulse I–V 属于 DC 测试。
- R-005（问答）：Pulse I–V 按接线自动选仪器：漏极接 PMU → PMU 脉冲；接 SMU → SMU 脉冲（KULT mpulse）；SMU 后接 RPM 且设置需要 PMU → 经 RPM 用 PMU。用户截图 D=SMU1，所以走 SMU 脉冲。「任意波形 · PMU」是 PMU 分段任意波形（segment ARB），自定义电压-时间波形，不是 Pulse I–V。
- R-006：DKDS `mobile/src/styles/shell-styles.ts`：「文」占 12 px 图标位上 8 px、「A」占下 8 px，两字重合一半高度（需新 APK）。
- R-007：DC 和 Pulse 编辑器的「双向扫描」复选框改为与旁边一致的下拉框：单向扫描（默认）／双向扫描／正负循环。正负循环只给一段 s→e，补 e→−e 和 −e→s（−3→3 补 3→−3；0→3 补 3→−3、−3→0），PMU 脉冲、SMU 脉冲、DC 优化、DC 逐点都支持；多段扫描不允许回扫。`model.js` `bipolarSegmentRows`、`SWEEP_DIRECTIONS`；`measurement-runtime.js` `roundTrip`。
- R-008：限值表头「最低电流档 (A)」不换行：底部三栏改为限值栏按内容宽、变量和关联规格两栏压缩；表头 `nowrap`。1000×667 下表头一行 16 px，三栏 404／157／157 px，无溢出；时间扫描、Pulse I–V 页面检查无换行。
- R-009：模式／方法列加比端子列更淡的底色（`header-half`），浅色、深色主题都看过。
- R-010：DKDS 新增通用悬停提示 `scientific-curve/point-tip.js`：鼠标靠近数据点显示曲线名、序号、x、y；插件可用 `formatPointTooltip` 自定义、`pointTooltip:false` 关闭；提示不接收鼠标事件，框选缩放、滚轮、点选曲线不变；靠近顶部时放到点下方，不被缩放工具条挡住。DKTS 图窗用轴名和 SI 单位（如「漏极电压 = 500 mV」「电流 = 8.71 µA」）。
- R-011：DKDS 选择器类弹窗标题栏改为 32 px（原 42 px）；插件 Outputs 弹窗收窄到 208 px，信号两列居中。
- 编号说明：本轮最初把这些写成 R-20261210-002～009，与同日另一工具已提交的 R-002（清理旧框架）、R-003（过期测试）重号，提交前改为 004～011。
- 测试：DKTS `npm test` 283/283（新增正负循环、下拉框、大类过滤断言）；DKDS `npm run check` 528/528；插件通过固定 DKDS 的 SDK 校验。本地同源预览（1000×667）核对下拉框位置、限值表头、模式列底色、悬停提示、Outputs 弹窗。
- 提交：DKTS `5142958`；DKDS `main` `fff5bae7`（V3.72.34，尚未推 `dev` 发布，等用户确认）。第二次 DKDS 全量检查只有已知不稳定的内存基准 `test-v36878-column-access-benchmark.js` 失败，单独重跑通过。
- 依赖：悬停提示和紧凑标题栏要 DKTS 跟随 DKDS V3.72.34 后才在安装包里出现；插件 0.8.145 在 V3.72.33 上也能运行（没有提示、标题栏仍 42 px）。
- 未验证：4200A 实机正负循环扫描；平板实机（语言图标需新 APK）；不编译 EXE/APK。

## 2026-12-10 · R-20261210-012 核查缺口修复（插件 0.8.146）

- 需求：R-20261210-012（另一 AI 核查报告中的 6 条）。
- 正负循环：`model.bipolarSegmentRows` 与 `measurement-runtime.js` `roundTrip` 不再把短于一步的回程当作零长度丢掉；只有真正零长度的回程才省略，不在步长网格上的回程报错。原先 −1 → 0.25、步长 1.25 在四种执行方式下都只得 2 点。
- 关闭恢复：新增 `workspace-recovery.js` `forgetProject`，关闭未保存项目时只用当前项目的快照替换（无当前项目则删除快照），然后 `prune`；不再 `recovery.clear()`。被关项目的原始记录变成未引用，`load` 不再恢复，`prune` 按期清理。
- 历史选图：`panel-results.js` `showRecords` 先试当前图；`draws` 要求多点曲线沿 X 展开（输出特性记录在 Id–Vg 上是同一 Vg 的竖排点，不算画得出）。
- 图窗跟随：`fitRunPlots` 在运行页不是 DC 时，替换含 `plannedX*` 的自定义 X/Y。
- 图例：`panel-plots.js` `legend.maxRows` 1 → 2（DKDS 最多取 2）。
- 导出列名：`measurement-data.js` `sweepColumnName` 回退到 `scope.settings.dc.terminals`，再回退「主扫描／分组扫描」。已存进旧工程文件的表格列名在发布时已定，不会被改写。
- 未做：SMU 多段脉冲逐段显示（一次 `Smupulselist` 读回）需实机评估段间时序；平板、窄屏、密集悬停、4200A 点序仍未实测。
- 测试：见提交。

## 2026-12-10 · R-20261210-013 扫描名称回退更正（插件 0.8.147）

- `measurement-data.js` `sweepColumnName`：不知道端子时保留 `Xsweep／Psweep` 原名（撤回 0.8.146 的「主扫描／分组扫描」）。
- `plugin.js` `sweepName`：坐标轴、图型名、Psweep 图例不知道端子时显示 `Xsweep`／`Psweep`，不再显示光秃秃的 `V`／`I`。
- SMU 多段脉冲：不拆分。查证 KXCI 在用户模块运行期间拒绝 `GN`（-980，2026-11 实机记录），手册说明 KXCI 调用的 UTM 不能用 PostDataDoubleBuffer，所以一次 `Smupulselist` 期间读不出部分数据。替代方案（按计划时间显示段进度）待用户确认后再做。

## 2026-12-10 · R-20261210-014 SMU 脉冲进度、端口界面 RPM 接线（插件 0.8.148）

- SMU 脉冲进度：`compileSmuPulse` 增加 `progressPlan`（每点 onMs+offMs、各段结束点数）；`executeSmuPulseTask` 在 `EX` 发出后报 `onModuleStarted`，单测与流程两条路径都存进 `moduleTimer` 并放进 `publicState`。`model.smuPulseProgress` 按计划时间算当前段、总段数、剩余秒数；`plugin.js` 每 0.5 s 刷新状态栏，图窗 1 的空白提示显示同一文字（「SMU 脉冲 · 第 n/N 段 · 约剩 x s」，计划时间过后「正在读回数据」）。不画点，不拆 `Smupulselist`。
- 端口界面：端口扫描弹窗里每路 RPM 行末尾直接有「接 SMUx／未接 SMU」下拉，选完立即 `confirmWiring` 并保存；选中的 SMU 若在另一路上，另一路自动改为未接；测量中下拉不可用。去掉弹窗底部「RPM 接线」按钮（仪器连接对话框里的「接线」保留）。-233 提示改为指向端口界面。
- 问答：模块运行期间 KXCI 只回 `SP`，`GN` 被拒（-980），4200A 进程内存无外部读取途径，所以不能「从内存直接拿」。SMU1 接 PMU1-1 且在端口界面登记后，漏极映射 SMU1 的 Pulse I–V 由 `resolvePulseResource` 换成 PMU1-1，走 PMU 脉冲；未登记时按 SMU 处理，而 SMU 脉冲模块不支持经 RPM 输出。
- 测试：npm test 285/285。未验证：端口弹窗下拉的实际外观（本地预览无仪器，弹不出 RPM 行）、平板显示、实机进度与实际耗时的偏差（每点模块开销未计入）。

## 2026-12-10 · R-20261210-017 启动恢复不卡界面，图窗 1 不显示加载过程（插件 0.8.149）

- 原因：①每恢复一条记录，`publishRaw` 都调用一次 `ctx.project.capture()`（序列化整个插件状态并安排工程比对），记录越多越慢；②每 10 条调用一次 `refreshData()`，清缓存后重算所有图窗和原始表格；③图窗 1 跟随「最新记录」，恢复时按旧到新逐条发布，最新记录不断变化，所以图窗 1 逐条刷新。
- 修改：`measurement-data.js` `publishRaw` 增加 `capture` 选项，恢复时传 `capture:false`，结束后只 capture 一次；`plugin.js` 恢复循环按约 8 ms 一片切开，片间让出主线程；历史列表最多每 1.5 s 更新一次，期间不刷新图窗和表格，结束后只 `refreshData()` 一次；`ws.historyLoading` 期间 `runSources` 返回空，图窗 1 显示「正在后台加载历史数据 n / N」。
- 后台线程：DKDS 有 Worker 任务服务（`DKDSTasks`），但发布到数据中心必须在主线程进行，计算部分不是瓶颈，所以没有挪进 Worker，改为切片执行。
- 验证：本地预览写入 200 条×250 点的测试记录（仅本机性能测试用，测完已删除），重新加载：加载期间长任务监测 0 次（没有一次超过 50 ms），图窗 1 显示加载进度，没有逐条显示记录，结束后状态栏「已恢复…200 条测量记录」。预览窗格被当成后台页面，计时器被节流到约 1 s，测不出真实加载速度，也没截到加载后的图窗画面。npm test 285/285。
- 未验证：桌面安装版实际加载耗时与流畅度；数据中心自身对每次发布的响应（宿主侧）。

## 2026-12-10 · R-20261210-018 弹窗标题栏被遮挡；列名用公认电学符号（插件 0.8.150，DKDS main）

- 弹窗标题栏：原因在 DKDS。`.dkds-fixed-popover` 的 z-index 是 930，项目标签栏 `.project-tabs-bar` 是 1300、顶栏是 1400；从顶栏按钮弹出的端口扫描、积分弹窗落在标签栏位置，标题栏被盖住。DKDS `sdk-semantic-surfaces.css` 改为 1450（高于顶栏和标签栏，低于 1500 以上的全屏覆盖层），新增 `tests/test-v37235-popover-above-chrome.js`。本地预览用 `elementFromPoint` 核对：改前标题栏被 `project-tabs-bar` 盖住，改后标题栏与内容都在最上层。需要 DKDS 发布新版后桌面端才生效。
- 数据标题：DKDS 数据中心表头副标题原为 `data.table · dkts:kxci:…`，改为「数据表」／「分析结果」，内部类型与 ID 只放悬停提示。
- 列名（DKTS `measurement-data.js` `columnName`）：Vds、Ids、Vg、Ig、Vs、Is、Vb、Ib、t，与图窗坐标一致；设定值「Vds 设定」「Vg 设定」；扫描设定电压按端子写符号；PMU 脉冲电压、电流按脉冲端子（Pulse I–V 的 `timing.terminal`、PMU 时间的 `timing.pmu.terminal`），未知时 Vpulse／Ipulse；端子未知的扫描列保留 Xsweep 字样；序号、来源等非电学列保持中文。已保存在旧工程里的表格列名不改写。
- 测试：DKTS npm test 285/285；DKDS npm run check PASS 529，提交 eca57062（已推 DKDS main，未推 dev，未发布）。

## 2026-12-10 · R-20261210-019 · 插件 0.8.151

- 量程下拉统一 SI 写法：`panel-fields.js` 的 `rangeChoices` 标签改用 `formatSi`（1 nA、100 µA、10 mA；电压测量量程用 V），存储值保持原指数写法以兼容旧测试；PMU 电流档、任意波形「待核对」项同样改为 SI。
- Pulse I–V（PMU）：「PMU 通道设置」与「脉冲设置 · 基本」放进 `.dkts-pulse-pair` 同一行（1.5fr : 1fr，容器窄于 760px 时上下排）。
- SMU 偏置端子行补上角色格（只读 Condition），与其他端子行对齐。
- 数据列名全部 ASCII：Index、Time、Vd、Id、Vg、Ig、Vd set、Status、Status D、KXCI Raw…；时间列 Time，漏极 Vd/Id（不再是 Vds/Ids），图窗坐标同步；历史导出 CSV 的「记录」列改为 `Record`（按导出顺序编号），表头用列名不再用中文显示名。更正 R-018 的列名。
- 测试：npm test 286/286；本地预览截图核对布局（栅极行、并排面板）。
- 未验证：平板显示；旧工程里已存的表格列名不变；PMU 双通道同时输出未上机。

## 2026-12-10 · R-20261210-020 · 插件 0.8.152

- 报错原因：扫描点用 起点+i×步长 计算，浮点残差使 2.3−23×0.1 得到 −4.44e-16，原有 `toPrecision(12)` 只截位数不归零，KXCI 12 字符数字格式写不下就拒绝下发。DC（逐点）正负循环和 DC（优化加速）三段扫描都会出现。
- 修复：新增 `gridLevel`（离零不到步长十亿分之一即为 0），用于 model.js（正负循环、逐点取值、linsweep）、measurement-runtime.js（往返 / 正负循环、Generator 列表）、kxci-measurement.js（逐点轴、System 列表、PMU Psweep、SMU 脉冲电平）。用截图两组设置复现（修复前抛同一错误）并验证修复后 93 / 95 点、无残差。
- Pulse I–V（PMU）：spot 记录现在逐条带设定扫描值 `plannedXVoltageV`（幅度扫描=基线+幅度，基线扫描=基线），双通道带 `plannedPVoltageV`；保存列始终含它，列名按端子写（如 Vd set）；数据图 X 轴用设定值（实时与历史），旧记录没有设定列时退回实测电压；DC/SMU 脉冲 iv/transfer 也优先设定值。
- 测试：npm test 289/289（新增浮点残差回归、PMU 设定电平、无 V 列的脉冲记录绘图）。
- 未验证：上机运行；PMU 每点多脉冲时记录顺序按“逐点重复”假设（与仪器缓冲顺序一致性待机台确认）。
- 第 3 条「统一数据长度，不足补 0」含义待用户确认，未实现。

## 2026-12-10 · R-20261210-021/022 · 插件 0.8.153

- R-022 命名：设定电压直接用端子符号（扫漏极 = Vd，偏置设定 = Vg）；读回电压改名 Vd meas / Vg meas…；测得电流 Id / Ig…；设定电流 Id set（避免与测得电流同名）。数据列名、图窗坐标（sweepName 直接给 Vd / Vg）、XY 信号名同步。Outputs 里写 Vd 仍表示读取漏极电压，显示为 Vd meas。
- R-021 数字位数：新增 `model.formatDataColumn`，非整数列一律 7 位有效数字 E 记数、两位指数（5.814410E-05、2.300000E+00），整数列（Index、Record）保持整数；用于图窗数据表显示与两种 CSV 导出。存储的原始数值不变。
- 未改：DKDS 数据管理里的预览表（前 18 行，DKDS 用 toPrecision(7)），属于框架。
- 测试：npm test 290/290。未上机。

## 2026-12-10 · R-20261210-023 · 插件 0.8.154 · DKDS ac1114fe

- 命名规则（更正 R-022）：设定的量用裸符号（电压源 Vd，电流源 Id）；同一个量又读回时叫 Vd real / Id real；没设定的读取量用裸符号（电压源端子测得的电流 Id，电流源端子测得的电压 Vd）。端子源模式取自保存的 DC 设置，PMU / SMU 脉冲按电压源。图窗 XY 信号名：Vd real、Id；扫描轴：Vd（电流扫描为 Id）。
- 数字格式按用户示例文件（C %#.7g）：-3.000000、-0.9500000、0.05000000、0.000000、1.923858e-13；整数列保持整数。用于图窗数据表、两种 CSV 导出；导出表头改为 名称(单位)，如 Vg(V)、Id(A)，重名加 #2。
- DKDS（main `ac1114fe`）：数据管理预览表同样格式；新增 tests/test-v37236-data-center-number-length.js；`npm run check` 530 通过。未推 dev，未发布。
- 测试：DKTS npm test 290/290。未上机。
- 未照搬示例文件：首行标题行、每个输出前重复一列 X（vg,id,vg,is,vg,ig）。
- 限制：图窗坐标名不随端子源模式变（电流源时测得电压坐标仍写 Vd real）。

## 2026-12-10 · R-20261210-024 / 025 · 跟随 DKDS；时间扫描第二个 PMU 通道（插件 0.8.155）

- R-024：原因是跟随流程只靠 GitHub 定时任务（cron 每小时），当天 05:47 之后 GitHub 没再触发；V0.3.88（DKDS V3.72.34）在 Issue #37 等确认。已手动运行 follow-dkds（run 48561224323），生成提交 2044b09「Follow DKDS V3.72.35: DKTS V0.3.89」并启动等待确认的编译。是否改成自动发布待用户决定。
- R-025：
  - `hardware-capabilities.js`：`biasStepChannel(settings, which)` 给出第一或第二通道的视图；`expandBiasSteps` 在双通道时任一通道变化都插入过渡段，时长取两通道（含有无 RPM）所需的较长者，两通道段数和总时长一致；`normalizeArbPair` 支持 bias-steps。
  - `model.js` 默认值加 `biasPartner:null`；`timedSummary` 双通道时返回含 partner 的摘要。
  - `measurement-runtime.js`：端口校验含第二通道；运行时传 `input.arbPartner`。`kxci-measurement.js`：bias-steps 有第二通道时编译为成对 SARB。
  - `panel-waveform.js`：时间扫描「分段脉冲 · PMU」新增「第二 PMU 通道」面板（第二端子、卡内通道、估计负载、固定电流档）；分段偏置表每端子一列偏置；时序预览两条曲线；目标页两通道各自采样方式。
  - `panel-time.js` 输出列含两个端子；`panel-plan-check.js` 检查第二通道负载和电流档。
- 测试：新增双通道编译测试；`npm test` 291 通过。本地预览核对第二通道面板、双列偏置表和两条预览曲线，控制台无错误。
- 未验证：未上机；两通道在不同卡上时的同步启动；第二通道的读数列命名在实测数据里的效果。

## 2026-12-10 · R-20261210-026 / 027 / 028 · 直接发布；双 PMU 手册核对；端子左侧收窄（插件 0.8.156）

- R-026：follow-dkds 改为 `hold=false`，通过即发布；`dkts-framework-contract.yml` 手动运行默认不再等待；`core-pages.yml` 在手动运行的编译完成后也刷新网页和更新通道；AGENTS.md 与 `tests/final-only-build-policy.test.cjs` 同步。已运行 publish-held-build（run 48564745089）发布 V0.3.89（编译 48561347143），关闭过时的 Issue #37。
- R-027：查 4200A-PMU-900-01C 与 4200A-KXCI-907-01F：
  - PMU 手册 4-11：每个脉冲通道可输出各自独立的 Segment Arb 波形；段的时间、电压、测量窗口逐段可设；每个波形 3–2048 段、最多 512 序列。
  - KXCI 7-55 / 7-59：`:PMU:SARB:SEQ:TIME`、`:PMU:SARB:WFM:SEQ:LIST` 都按通道号设置，没有要求两通道段数或段时长相同。
  - KXCI 7-25：`:PMU:SAMPLE:RATE` 无通道参数，所有通道共用一个采样率；7-9 `:PMU:EXECUTE` 一次启动整个测试；`:PMU:INIT` 复位整块卡的两个通道。
  - PMU 手册 4-11：两通道同时用时，只有通道 1 的段触发电平送到 TRIGGER OUT；2-13：多块卡同步启动要把 TRIGGER OUT 接到另一块卡的 TRIGGER IN，KXCI 手册没有说明 SARB 跨卡同步。
  - 结论与改动：两通道段时长相同不是仪器要求，而是时间偏置表「共用时间列」的设计选择（保持）。双通道总时长相等是本软件的保守检查（保持）。新增：成对 SARB 的两个通道必须在同一块 PMU 卡上（`compileSegmentArbPair` 报错并有测试），第二 PMU 通道面板写明此要求。
- R-028：`panel-pulse.js` 的 `terminalInputRow` 改成三行：● 资源（圆点用端子色）、[D] 名称块、「参考 | S」前缀下拉框；左列 ≥670px 时从 146px 收窄到 118px，模式 / 方法列保持 226px。DC、Pulse I–V 等所有用这一行的页面同时生效。样式全部用 `--dkds-look` 令牌，无颜色 / 边框属性。
- 测试：`npm test` 292 通过；本地预览截图核对 DC 与 Pulse I–V（桌面浅色、平板、深色）。
- 未验证：手机宽度（≤440px）下的端子行只做了规则，未截图；双 PMU 未上机。

## 2026-12-10 · R-20261210-029 · 端子卡片、端子行、段表和时间扫描类型整改（插件 0.8.157）

处理的需求：R-20261210-029（9 条截图意见）。

改动：
- 顶栏（ui-shell.css）：「扫描/目标/策略」与「类型/Ref Node/Ref (V)/Outputs」在平板和手机宽度也保持一行，放不下横向滚动。
- 端子卡片左列（ui-page.css / ui-shell.css / panel-pulse.js）：左列用 `soft` 底色（所有主题、明暗都有），端子块 `accent-soft` 淡填充 + `surface-shadow`，参考框也加阴影；参考框与右侧 Xsweep 上边对齐（本地实测同为 308.95px）；「参考」前缀垂直居中（与选中值中线差 1px）；两字中文名在端子块显示为「漏 极」。
- 端子行（panel-waveform.js）：分段脉冲 · PMU 和任意波形 · PMU 都去掉「第二端子 / 编辑端子」下拉和右侧「第二 PMU 通道」面板；第一行「端子 …」末尾一个 +，点了出现第二端子行（端子、卡内通道、[电压档]、估计负载、固定电流档），行末 − 关闭。两行列宽一致。「重复」面板仍在单周期面板下方。
- 任意波形段表：改成偏置表写法——每端子一列「电平」（段结束时的电平，段从上一段电平线性变到该值，相同即保持），时长和测量窗口共用；第二端子的段时长、测量窗口随主端子同步（syncPartnerArb），保存格式和编译路径不变（仍是 startV/stopV 段）。预览加第二端子曲线。
- 时间扫描类型（panel-dc.js / panel-time.js）：顶栏「类型」直接选方式（时间偏置 · SMU / 分段脉冲 · PMU / 线性步进 · 计划），面板内「方式」控件去掉，原只读「IVT · 时间扫描」去掉。

测试：npm test 292 项通过。本地预览核对：时间扫描 PMU 加/去第二端子、任意波形加第二端子后的双列段表和预览、DC 测试平板宽度单行顶栏和左列对齐、深色主题左列底色。

未验证：手机宽度（≤440px）端子卡片未截图；双 PMU 未上机；任意波形旧工程中第二端子段数与主端子不同时，打开会按主端子的段结构对齐第二端子（保留其电平，缺的补上一段电平）。

## 2026-12-10 · R-20261210-030 · R-029 返工（插件 0.8.158）

处理的需求：R-20261210-030（8 条截图意见）。

改动：
- 端子块：高度改为跟随同行下拉框（标签行 + 1fr，不再写死 28px），字母块为该高度减 6px；去掉阴影，只留 `accent-soft` 淡填充和细边线。
- 端子行 +/−：改用与 DC 段行相同的 Core 行按钮（空标签 + markRowButton + data-dkts-segment-icon），28×28，与左侧控件同高。
- 第二端子：点 + 时先找与主端子同一块 PMU 卡另一通道（PMU1-1 → PMU1-2）所接的端子，找不到再找任何接 PMU 的端子；接 GNDU 的端子不出现在候选里。两行都显示「卡内通道」（端口已带通道号时置灰），两行列对齐。
- DC / Pulse 参数页：去掉单独的左右内边距和滚动条预留、顶栏网格，改用时间扫描页同一套（`data-dkts-iv-editor=false`，顶栏行加 `dkts-page-reference`）。本地实测 DC 与时间扫描的面板左边、标签页、类型框、Outputs 位置相差 ≤1px。
- 分段脉冲 · PMU：「重复」回到单周期面板右侧窄列；端子行、偏置表各控件拉满所在列（去掉 118px 上限）。
- 工具：`tools/dev-preview-shots.cjs` 支持 `DKTS_SHOT_ACTION`（截图前执行的页面脚本）和 `DKTS_SHOT_SCHEME`。

测试：npm test 292 项通过。截图核对（1440×900）：时间扫描 PMU 加第二端子（自动选 G·SMU2，S·GNDU 已排除）、任意波形 PMU 加第二端子、DC 测试端子卡片和边距。

未验证：Android 实机上控件高度不同时端子块是否同高（已改为按同行下拉框自适应）；端子块圆角 5px 与下拉框 7px 仍不同（插件 CSS 不能写圆角，Core 没有 7px 圆角 token）；双 PMU 未上机。

## 2026-12-11 · R-20261211-001（插件 0.8.159）

- 输入框拉满：端子行、分段偏置表、时序段表去掉 118px / 240px 宽度上限（用户 1.5 倍缩放下即截图中的 176px）。
- 端子块（实测，1440×900 与平板）：块 28px 高、顶边与同行下拉框同为 264px；参考框与 Xsweep 同高同顶。原因是名称行的 28px 行高把块撑到 30px，标签行高度也不同。字母方块 20×20，居中。底色改为 Core `hover` 浅色，不再发暗。
- Ref Node 单向同步到每个电压端子的「参考」（节点本身、GNDU 端子除外）；之后单独改某端子不影响 Ref Node。
- PMU 多端口 +/− 移到「时间扫描 · 单周期」「输入设置」标题栏右侧。
- 顶栏按内容分宽：类型、Ref Node、Ref (V) 按内容宽，Outputs 拿剩余；平板宽度下 Outputs 从 55px 增到 159px。
- 历史数据：图窗 1 不再显示加载进度，只在状态栏显示；按时间从新到旧加载；加载期间开始的测量照常显示本轮数据。
- 测试：npm test 292 通过；本地无头截图核对时间扫描 · PMU（加第二端子）、DC 页。
- 未做／未验证：「点开某条才加载内容」的按需加载未做（当前为后台从新到旧逐条加载，不阻塞测试）；Ref (V) 输入框仍较窄；安卓实机未看；双 PMU 未上机。

## 2026-12-11 · R-20261211-002（插件 0.8.160，DKDS main 37cdd3c + 7658bac）

- DKDS（main，未发布正式版）：
  - 新增只显示字段：`units.field.create({kind:'display'})` 和 `ctx.ui.parts.createDisplayField`。它本身就是字段控件，和下拉框共用标签行、控件高度、7px 圆角、边框，高度不超过控件高度。
  - 字段可设 `size:'content'`，宽度按内容定。
  - 新增 `radius-field` 圆角选项，与字段控件共用同一个圆角值。
  - 新测试 `test-v37236-display-field.js`。
  - DKDS 全量 530 项中 529 项通过。`test-v36878-column-access-benchmark` 未通过，但在未改动的 DKDS 上同样失败（本机 Node 24 堆分配比较），与本次无关。
- DKTS 换到 DKDS 7658bac。
- 端子块改用只显示字段，不再有实测写死的 17.4px／28px；端子列与模式列行间距统一为 8px。
  - 实测（1440×900 与平板）：端子块 28px、顶边与下拉框同为 264px；参考与 Xsweep 都在 308px；标签行同在 242.6px；圆角都是 7px；字母方块 20×20 上下各 4px。
- 面板标题栏 +/−：改用与行按钮相同的框架按钮（彩色轮廓 + 浅底，浅色、深色主题都已核对）。
- 「重复」：两块设置面板共用行（subgrid），标题栏同高；字段靠上，平板宽度下「循环次数」也与「端子」同一行。
- 顶栏：类型、Ref Node、Ref (V) 按内容定宽且不再被压缩，剩余空间按 1 : 1 : 0.6 : 1.4 分给四个控件。
  - 1440 宽：类型 213、Ref Node 159、Ref (V) 104、Outputs 278 px。
  - 735 宽：Outputs 收到最小宽度，文字都完整显示。
- 未验证：
  - 安卓实机还没看。平板上装的 DKDS 是 V3.72.35，没有只显示字段，插件会退回原来的端子块（保留了原来的实测数字）。DKDS 发布新版后才会用上新写法。
  - 双 PMU 未上机。

## 2026-12-11 · R-20261211-003 · plugin 0.8.161 · DKDS main 3e27c12

**Addressed**
1. Title-bar +/−: Core gave row buttons `align-self:end` (to line up with field bottoms), which also applied in title bars. DKDS now centres a row button inside `.dkds-surface-header`/`.dkds-content-header`. The plugin puts the button in a zero-height box, so the PMU title bar and 重复 are both 34.6px, the same as every other title bar. The button is centred on the title line. In a title bar the button's fill is a 10% tint over the bar instead of an opaque block (DKDS `--dkds-row-base:transparent` in headers).
2. Android top-bar lines: below 940px the old rule for a wrapped bar added a top line over the reference block and removed the dividers. The bar is one row at every width, so that rule no longer applies to the top bar. Locally at tablet width: no top border, dividers on 类型 and Ref Node, and all four controls 28px on the same top.
3. Outputs: `inputmode=none` on touch, so only the signal picker opens.
4/5. DKDS `ctx.ui.parts.createNumericField`: keeps only number characters (with `numbersOnly:false` to allow expressions) and, on touch, opens the Core number pad instead of the system keyboard. The plugin's `scalarField` (sampling, durations, bias values, cycles) and the DC number boxes now use it. Older hosts fall back to the previous field. DKDS read-only boxes are no longer focused by a tap, so 单周期总采样点, 切换步数, 起始, 过渡时间 and the GNDU 设定值 no longer call up a keyboard. Ref (V) has a minimum width of two digits.
6. DKDS: main 8c4e015 → 7a417c6 → 8a3d4d8 → 3e27c12 (new test `tests/test-v37236-numeric-field.js`). The full `npm run check` passed except the known `test-v36878-column-access-benchmark`, which also fails on clean main without `--expose-gc`.

**Tests**: DKTS `npm test` 294/294.
**Unverified**: on the physical Android tablet: separator rendering, the Core pad on each listed field, and Outputs without the IME. The local preview cannot emulate a coarse pointer or the RN client stylesheet.

## 2026-12-11 · R-20261211-004 · plugin 0.8.162

**Addressed**: the title-bar +/− in 0.8.161 sat in a zero-height box and relied on the DKDS 3.72.36 rule that centres row buttons in title bars. On a host still running older DKDS, the button kept Core's `align-self:end`, so its bottom edge sat on the bar's centre line and the button floated above the bar (user screenshot: 任意波形 PMU 「输入设置」). The box is now exactly 28px tall, the same as the button, with -14px block margins. Bottom alignment and centre alignment therefore land in the same place, and the bar keeps its normal height.
**Measured** (local preview): time sweep 分段脉冲 PMU and Pulse I–V 任意波形 PMU, desktop and tablet widths, with the new Core and with `align-self:end` forced to simulate old Core. The results were identical in every case. Title bar 34.56px, same as 重复. Button 197.78–225.78 against title 202–221.56: both centred at 211.78.
**Tests**: npm test 294/294.
**Unverified**: the Windows/Android apps themselves.

## 2026-12-11 · R-20261211-005 · plugin 0.8.163 · DKDS main b215add

**Cause**: on mobile, DKDS gives the title-bar action group `overflow-y:hidden` (native-client-shell.css). In 0.8.162 the button box had -14px block margins, so the group was 0px tall and clipped the whole button. Desktop has no such rule, so the button showed there.
**Addressed**
- The title-bar +/− is 20px, no taller than the title line. There are no negative margins, so nothing sticks out of the group.
- DKDS (parts-state.css) sizes every row button in a title bar at `--dkds-header-row-button-size` (default 20px) with an 8px glyph (`--dkds-row-glyph`). This covers the − as well, whose fixed 28px rule the plugin cannot override.
- On DKDS 3.72.36 the plugin alone already makes the + 20px; the − stays 28px tall until a DKDS release with b215add.
- Also caught locally: the look tokens `w-20`/`h-20` do not exist and stopped the plugin from activating. Plain sizes are used instead.
**Measured** (tablet width, title-bar group forced to `overflow-y:hidden` as on mobile): + and − both 20×20 at 104–124, title 104.22–123.78, title bar 35px = 重复 35px, group 20px (no clipping), glyph 8px.
**Tests**: npm test 294/294.
**Unverified**: the Android app itself; DKDS not yet released with the smaller −.

## 2026-12-11 · R-20261211-006 · plugin 0.8.164 · DKDS pin unchanged

**Cause**: the PMU + SMU fixed-bias readback in `executePulseTask` sent `'TV'+SMU number` and took the last number in the reply. Rev F numbers TV channels SMU5–8 as 7–10 (5/6 are VM1/VM2), so SMU5–8 bias was read from the wrong channel; the status letter (N/C) and the channel letter were never checked. The strict `voltageTrigger`/`parseTv` already existed in the same file for the user-mode path.
**Addressed**
- Bias readback now uses `voltageTrigger` + `parseTv`: the reply must name the requested channel and report N, and the reading must be within the existing tolerance; otherwise the pulse does not start and the existing shutdown path turns the bias off.
- Each readback (channel, trigger, status, value, raw reply) is returned as `smuBiasReadback` on the pulse result.
- `tools/bench-kxci.cjs` lists the plan only unless `--run` is given; `--run` needs name filters or `--all`. HANDOFF updated.
- README: removed a committed merge-conflict block (left by R-20261211-004/005) and set the plugin version line to 0.8.164.
**Tests**: npm test 298/298 (new `tests/dkts-pmu-bias-readback.test.cjs`, 4 cases, fake KXCI); `test-dkds-native-plugin.cjs` and `test-dkds-native-host.cjs` pass.
**Unverified**: no instrument run. The TV reply format for SMU5–8 is taken from Rev F 5-42 as already encoded in `parseTv`; this 4200A has no SMU5–8 to confirm it on. Not addressed this round: PMU row status interpretation, crash recovery wiring (`createAcquisitionPump` still not passed by `plugin.js`), KXCI command/manual matrix.

## 2026-12-11 · R-20261211-007 / R-20261211-008 · plugin 0.8.165 · DKDS pin unchanged (b215add)

**Causes**
- Title-bar +/− too wide / title bar too tall (figs 1–2): the published DKTS V0.3.90 (fc9131f) carries DKDS 3.72.36 and the plugin from before 0.8.161. Main already has the 20×20 +/− (0.8.161–0.8.163 plus DKDS b215add, released as DKDS v3.72.37); it needs a DKTS release that follows v3.72.37.
- 「SMU 1」 on the right (fig 3): since 0.8.160 the terminal block is a Core display field. Core's unlayered `.dkds-field-label-row{justify-content:space-between}` beats the plugin-layer `flex-start`, so the dot sat left and the label went to the right edge.
- Crash recovery: `createAcquisitionPump` existed in the runtime but `plugin.js` never passed it, and `acquisition-chunks.js` was not in the plugin bundle.
**Addressed**
- Fig 3: the terminal field label gets `margin-inline-end:auto`, so ● SMU 1 stays together on the left whatever Core's justify-content is.
- Figs 4–5: each terminal's 输出 (source mode) select moved from the time bias table into the 时间扫描 · 单周期 row (both the time-bias and linear-step layouts). At ≥600px container width the row is one flex line; fields start at their label width (`flex:1 1 max-content`, controls `field-sizing:content`) and share the rest, so ⇄ / ? are not clipped. Current-source voltage limits stay where they were.
- Crash recovery: `acquisition-chunks.js` added to the bundle; `plugin.js` opens the device IndexedDB journal and passes `durableProjectId` + `createAcquisitionPump` (meta also keeps the project name). A normal publication archives the run. On start, after workspace recovery, unarchived runs with rows are checked: those whose artifacts are already in the project are archived silently; the rest are offered in one dialog (count, points, project name, earliest start, and an output-shutdown-unknown warning in the message when a run never finalized). Import publishes them as `interrupted` (`dktsRun.recovered:true`), routine stage results rebuilt from row provenance; nothing is re-run. Later asks again next start. Archived runs older than 7 days are pruned (`pruneArchived`). A journal write failure is appended to the finish status, not raised.
- `measurement-data.publishRaw` accepts `interrupted` only with `recovered:true`; history shows 中断 and can filter it.
**Measured** (dev preview, Electron, pinned DKDS b215add): fig 3 label offset 12px from the row start (dot 6px + gap) on desktop and tablet; linear-step row at 960px tablet widths [94,57,118,93,90,90], no overflow; real IndexedDB: seeded interrupted run → dialog shown → 导入 → status 「已导入 1 次中断的测量，共 3 点原始数据」, next start no dialog and history shows 中断; same run re-seeded unarchived → archived silently by artifact match.
**Tests**: npm test 300/300 (new `tests/dkts-acquisition-chunks-store.test.cjs`: lifecycle and prune on an in-memory IndexedDB stand-in); `test-dkds-native-plugin.cjs`, `test-dkds-native-host.cjs`, plugin package build pass.
**Unverified**: no instrument run (the pump writing during a real KXCI acquisition is covered only by the existing pump/runtime tests); Android app itself; +/− in the installed app until a DKTS release follows DKDS v3.72.37. Journal is per device because Core exposes no stable project ID; a Core project ID would let recovery target the project directly.

## 2026-12-11 · R-20261211-009 · update channel after a dispatched release

**Cause**: installed apps read `app/releases.json` on GitHub Pages, written by core-pages.yml. A build started by follow-dkds runs under GITHUB_TOKEN, and GitHub raises no `workflow_run` for it, so the Pages channel was not republished after V0.3.91 a451's Release; follow-dkds had already dispatched core-pages at build start, before the Release existed. The channel only caught up on the next push (V0.3.90 reached it the same way, at the next push).
**Addressed**: `publish-core-preview` (actions: write) dispatches core-pages.yml right after `create-dkts-release.sh` for a non-held dispatched build. This push also republishes the channel now.
**Tests**: npm test; `tests/app-update-channel.test.cjs` checks the new step.
**Unverified**: the installed app seeing V0.3.91 (the channel host is not reachable from this session).

## 2026-12-11 · R-20261211-010 · plugin 0.8.166 · PUND on Segment ARB

**Cause**: PUND was a plan-only page kind; nothing compiled it to KXCI. The 4200A has no PUND command (Keithley's own PUND is the nvm `pundTest` user module), so it is built here on the existing Segment ARB path.
**Addressed**
- `model.js`: PUND parameters (Vp, rise/fall, width, delay, optional area in µm²) generate a 17-segment single-terminal waveform (delay, then P/U at +Vp and N/D at −Vp, each rise–top–fall–delay), every segment measured. A PUND page is a pulse page in sequence/waveform mode with `timing.pund`; sample rate is chosen so the run stays under 50 000 records; |Vp|>10 V selects the 40 V range. New PUND pages, legacy `kind:'pund'` pages and changing a page's type to PUND all produce this. `pundMatches` tells whether the segment table still equals the generated waveform.
- Editor: a 「PUND 参数」 row (five fields on one line, aligned with the port row) above the sequence list; changing a field regenerates the segment table and preview. When the table was edited by hand a note says charges will not be calculated.
- `measurement-data.js`: for a PUND run whose table still matches, the current is integrated over time (trapezoid) and the charge is read at each pulse window: P, U, N, D, Qsw+ = P−U, Qsw− = N−D, and with an area ΔP± and Pr = (Qsw+ − Qsw−)/4 in µC/cm². A derived cumulative charge column 「Q」 is added and the summary goes into the table metadata (`pund`). The finish status line shows the charges and Pr; 「数据不完整」 when the run did not cover all windows.
- PUND removed from the plan-only kinds.
**Checked**: generated commands for the default page: `:PMU:INIT 1`, `SAMPLE:RATE 200000000`, 17 `SARB:SEQ` segments 10 µs each at 0/±3 V, measure type 2 over the whole segment, `WFM:SEQ:LIST 2,1,1`, fields V,I,T,S. Dev preview (Electron): panel renders, Vp 3→5 rewrites the segment levels and preview to ±5 V.
**Tests**: npm test 305/305 (new `tests/dkts-pund-sarb.test.cjs`, 5 cases: waveform/windows, bounds and range, migration, synthetic charge C=10 pF Qs=0.2 nC → Pr 4 µC/cm² at 2500 µm², publication column/metadata); `test-dkds-native-plugin.cjs`, `test-dkds-native-host.cjs` pass.
**Unverified**: no instrument run. The analysis assumes the PMU waveform timestamps run continuously from the start of the sequence; if the 4200A restarts T per segment the windows would be wrong. No preset pulse: P assumes the device starts in the negative state (as Keithley's `pundTest`). Leakage over the top of each pulse is not subtracted beyond the P−U / N−D difference.

## 2026-12-11 · R-20261211-011 · plugin 0.8.167 · dual-gate templates

**Cause**: no dual-gate entry; the user had to rebuild one from a DC test by hand. The 4200A has no dual-gate test type: it is a DC sweep with a second gate SMU.
**Addressed**: `model.js` adds two built-in kinds that create optimized DC tests (G = top gate, B = bottom gate, D at 0.1 V, S on GNDU, outputs Id, Ig, Ib, both gates limited to 1 µA):
- 「双栅转移」: G Xsweep −2→2 V step 0.05 V, B Psweep −10→10 V step 5 V (KXCI `VR1` + `VP`).
- 「双栅同步」: G Xsweep the same, B Generator `getx()` (KXCI VAR1′: `RT 1`, `FS 0`), so the two gates move together; the ratio can be edited.
- B keeps the project's body SMU, otherwise takes the first free SMU (SMU3 first). Changing a page's type to either kind gives the same configuration; a saved page with these kinds loads as a DC test. Template icons and English labels added.
**Tests**: new `tests/dkts-dual-gate.test.cjs` (4 cases: compiled commands for both kinds, SMU choice and editPage, missing SMU3 rejected by the compiler).
**Unverified**: no instrument run. Default voltages are generic (thin top dielectric, thicker bottom dielectric) and need the user's device values.

## 2026-12-11 · R-20261211-012, R-20261211-013 · plugin 0.8.168 · Generator range and inputs; template types

**Cause**: DC point by point showed a measurement range only on X and P rows, and refused Generator and the B terminal. The Generator box needed a hand-written `getx()` expression. Template pages configured only DC Optimized, so the type menu opened blank defaults for the other three types.
**Addressed**
- `kxci-measurement.js` / `measurement-runtime.js` / `measurement-plan.js`: user-mode plans accept affine generators (`k·X + b`), evaluated at each point; B runs in user mode and its planned voltage is recorded. A non-affine Generator in point by point is rejected by the plan check.
- `panel-dc.js`: every read SMU row in point by point has its range select (Generator rows filtered by k × X ends); Generator shows Ratio k and Offset b, which write `k*getx()+b`; other expressions keep the expression box.
- `model.js`: `fillTemplateTypes` sets `dcAlternate`, `ivAlternate` (Pulse I–V: swept terminal on its PMU channel, other terminal on the second channel) and `pulseAlternate` (Segment ARB triangle with the partner holding its level, 10 mA range) for transfer, output and both dual-gate kinds, on creation and on a type change through editPage.
**Tests**: new `tests/dkts-template-types.test.cjs` (each template compiles under all four types against SMU×4 + PMU/RPM, type switching keeps settings, point-by-point Generator levels and body range); host test drives the k/b boxes; template preset test loads hardware capabilities.
**Unverified**: no instrument run. Pulse and waveform defaults are generic; B in pulsed dual gate is an SMU fixed bias, and synchronous pulsed dual gate needs a second PMU.

## 2026-12-11 · R-20261211-014 · plugin 0.8.169 · grouped template tree and + Page menu

**Cause**: built-in templates were a flat two-column grid and + Page a flat list.
**Addressed**: `model.js` `TEST_CATEGORIES` / `testCategories` (kinds without a group go to 其他). `panel-render.js` draws built-in templates with the Core tree parts (groups, group rows, leaves), one folding row per group, state kept in `templateGroups` (`builtIn:<id>`). + Page items are group headings (▾/▸, `closeOnInvoke:false`, the menu closes and opens again with the new list), entries with ├/└ and separators (`menu:<id>`). CSS only sets the tree list to one column.
**Checked**: dev preview (Electron): the tree lines match the project navigation, groups fold; + Page shows the groups, a heading folds and the menu reopens.
**Tests**: host test drives the menu fold; npm test, plugin and host tests pass.

## 2026-12-11 · R-20261211-015 · plugin 0.8.170 · endurance in two read modes

**Cause**: the endurance template was plan-only; the user asked for two read modes, off between cycles (pulsed read) and always on (continuous read).
**Addressed**
- `model.js`: `ENDURANCE_DEFAULTS`, `enduranceParams`, `enduranceCheckpoints` (per-decade cycle counts), `enduranceProgram` (Segment ARB blocks: looped unsampled stress cycles between sampled reads; pulse mode reads a PUND or a read pulse after each stress pulse; continuous mode samples a running cycle, or for resistance the holds at Vread), `enduranceTiming`, `enduranceMatches`. A shared `WAVEFORM_PRESETS` turns new, migrated and retyped PUND and endurance pages into pulse sequence pages. Blocks and segments are checked against 512 / 2048.
- `panel-waveform.js`: 「耐久参数」 panel (read mode, read type, levels, timing, cycles, reads per decade, read voltage and time or area) rebuilds the sequence on commit.
- `measurement-data.js`: `enduranceSummary` splits the sampled reads at time gaps (falls back to planned sample counts), integrates charge per window (PUND: P−U, N−D; cycle: Q+ and Q−) or averages V/I for resistance; adds the `enduranceCycle` derived column and `metadata.endurance`.
- `measurement-runtime.js`, `plugin.js`: scope carries the reads; the status line shows first and last read values; endurance is no longer plan-only and keeps its icon.
**Checked**: dev preview (Electron) shows the endurance panel under the port row.
**Tests**: new `tests/dkts-endurance-sarb.test.cjs` (6 cases: all four mode pairs compile against SMU×4 + PMU/RPM, checkpoints and limits, simulated ferroelectric and resistive devices give 2Pr, Pr and R per read, sample-count fallback, migration, published column and metadata).
**Unverified**: no instrument run. Whether the PMU time stamps of a Segment ARB record include the unsampled time between reads is not confirmed; the sample-count split covers the case where they do not. Continuous-mode charge includes leakage (no U/D subtraction).

## 2026-12-11 · R-20261211-016 · plugin 0.8.171 · built-in P-E loop

**Cause**: the user asked for a built-in 2D ferroelectric P-E loop using the pulse and sampling plugins, with settings from the literature.
**Literature used for defaults**: a 4200A-SCS study of β-In2Se3 capacitors (arXiv 2611.33405) measured bipolar triangular I-V loops at 62.5 Hz–5 kHz (500 Hz typical) and PUND with U/D subtraction on 40 µm diameter electrodes; CuInP2S6 capacitor work (PMC10716391) used PUND to remove leakage and non-remanent charge. Wake-up cycles and a negative pre-pulse follow the usual dynamic hysteresis practice.
**Addressed**
- `model.js`: kind `pe-loop` in 铁电与存储; `PE_DEFAULTS`, `peParams`, `peProgram` (optional unsampled wake-up block; negative pre-pulse; then a single sampled bipolar cycle or the four DHM triangles P, U, N, D with 0 V delays), `peTiming` (10 µA range, 100 µA on the 40 V range), `peMatches`; `WAVEFORM_PRESETS` gains `pe-loop`. XY signals `peFieldKVcm` and `pePolarizationUCcm2`.
- `measurement-data.js`: `peLoopSummary` (triangle: centred ∫I dt / A; DHM: ∫(I_P − I_U) and ∫(I_N − I_D), each branch from ∓Pr to ±Pr), Pr, Ps, Ec±, derived E and P columns, `metadata.peLoop`.
- `measurement-runtime.js`: scope carries the windows and sets the record's plot to P against E; `plugin.js`: status line note, icon, P–E plot option; `panel-waveform.js`: 「P-E 参数」 panel; `ui-shell.css`: loop icon; `language-en.js`: label.
**Checked**: dev preview (Electron) shows the P-E panel and the pre-pulse plus four-triangle preview.
**Tests**: new `tests/dkts-pe-loop.test.cjs` (3 cases: both methods with and without wake-up compile against SMU×4 + PMU/RPM; a simulated leaky hysteron capacitor gives Pr within 2 % and Ec within 5 % with DHM, while the single cycle shifts with leakage; published columns, metadata and the P–E plot key).
**Unverified**: no instrument run. Small flakes may need a lower current range than 10 µA and slower frequencies; PMU settling on low RPM ranges was not checked against triangle rise times.

## 2026-12-11 · R-20261211-017 · plugin 0.8.172 · resistive-memory built-ins

**Cause**: the user asked for the Clarius memory modules not yet in the plugin (forming, ReRAM/PRAM endurance and program/erase, pundEndurance).
**Addressed**
- `model.js`: kinds `forming`, `reram-sweep` (DC presets via `twoTerminal`: D Xsweep, G at 0 V, outputs Id; forming 0→6 V / 20 mV / 100 µA / stop at limit; SET/RESET 0→±1.5 V bipolar / 1 mA) and `prog-erase` (endurance preset: resistance read, 1 cycle, ±2 V, 1 ms). `DC_KIND_PRESETS` covers creation, retyping and saved pages. Categories split into 铁电 and 阻变与存储. Endurance gains `widthMinusUs` (PUND reads keep the + width; continuous-cycle windows follow the − width).
- `panel-waveform.js`: − pulse width field; `plugin.js`, `ui-shell.css`, `ui-shell.js`, `language-en.js`: icons and English labels, including the category names.
**Tests**: new `tests/dkts-memory-presets.test.cjs` (3 cases: both DC presets compile and keep limits on retyping, program/erase compiles with two reads, asymmetric widths and categories).
**Unverified**: no instrument run. Default levels are generic starting points; Flash program/erase is not done.

## 2026-12-11 · plugin 0.8.173 · R-20261211-018 SMU OV and PMU connection compensation

- Cause: the user asked for the 4200A instrument functions the plugin did not expose: SMU hardware overvoltage limit and PMU cable (connection) compensation.
- Addressed:
  - `kxci-measurement.js`: `compileSweep` now wraps `compileSweepCore` with `withInstrumentSettings`. OV commands are prepended to system and SMU-pulse setup, to PMU setup when SMU bias is used, or kept as `instrumentSetup` for Point By Point (sent before `US`). The DC compiler records the highest planned |V| per role (`roleMaxV`) and a plan above a set OV throws. Compensation enable commands are inserted right after `:PMU:INIT` for each card whose output is turned on.
  - `identity-core.js`: `OV ch, V` (0–221 V) joins the Point By Point whitelist; system programs whitelist their own setup as before.
  - `measurement-runtime.js`: `getInstrumentSettings` option feeds `input.instrumentSettings`; new `measurePmuCompensation(card,type)` runs the measure command as a one-command system program, polls SP, reads the last error and blocks run starts while it works.
  - `plugin.js` / `panel-connection.js`: `instrument-protection` settings, a 保护 toolbar button and popover with per-SMU OV fields, two compensation check boxes and per-card measure buttons with wiring confirmation.
- Checked: compile output for forming (DC) and program/erase (PMU) with and without settings.
- Tests: new `tests/dkts-instrument-protection.test.cjs`; host test lists the new toolbar action.
- Unverified: no 4200A run. The KXCI reply text of the measure command, its duration, and whether OV persists across Clarius restarts are not checked on hardware. Blank OV sends nothing, so an earlier value stays on the instrument.

## 2026-12-11 · plugin 0.8.174 · R-20261211-019 模板树、类型可选性、Generator 函数、耐久/保持/编程擦除简化、导航滚动、撤销

- Cause: 用户逐项反馈 11 个问题（见 R-20261211-019）。
- Addressed:
  - `model.js`: `TEST_CATEGORIES` 改为 DC 测试 / Pulse I–V / 时间扫描 / C–V 四个大类（大类即基础测试）；删除 `forming`、`reram-sweep`；新增 `ivTypeSupport`，扫描或 Generator 第三端子的测试拒绝 Pulse I–V 与 PMU 波形；耐久性增加 `readSpacing`、`readCount`（旧工程保留 `perDecade`）；编程/擦除带 `purpose:'prog-erase'`；保持特性增加 `hold`（off 断电 / on 不断电）。
  - `panel-render.js`、`ui-shell.css`: 模板树大类用布局容器加折叠按钮，消除双层 hover；+ 页面菜单按大类缩进；渲染前后保存并恢复导航滚动位置。
  - `panel-dc.js`: 类型下拉中不支持的项置灰并给出原因；Generator 线性/函数两种形式。
  - `measurement-runtime.js`、`measurement-plan.js`、`kxci-measurement.js`: 逐点模式下非线性 Generator 按点查表；优化模式跟随值取 7 位有效数字；不断电保持特性走逐点计时运行（`timeProgram.schedule`），每点给出 R。
  - `panel-waveform.js`: 耐久性/编程擦除参数面板重排；参数生成的时序段表（PUND、P-E、耐久、编程擦除）默认收起。
  - `panel-pulse.js`: 保持特性输入设置加入断电/不断电、读出电压、电流保护。
  - `plugin.js`: 通过 `ctx.ui.edit` 注册撤销/重做历史（`requiresCore` 加 `ui.edit`）。
- Checked: Electron 开发预览：模板树与 hover、导航滚动（821→821）、Ctrl+Z/Ctrl+Shift+Z、耐久/编程擦除/保持面板、双栅类型置灰。
- Tests: 新增 `tests/dkts-generator-function.test.cjs`、`tests/dkts-retention-hold.test.cjs`（含模拟 KXCI 逐点计时运行）、`tests/dkts-endurance-simple.test.cjs`；更新模板、类型、宿主测试。
- Unverified: 未在 4200A 实机运行。不断电保持特性两次读出之间的输出保持依赖 DV 在逐点模式下持续输出，未实机确认长时间（>100 s）漂移；非线性 Generator 逐点查表最多 16384 点。

## 2026-12-11 · Plugin 0.8.175 · R-20261211-020

- Cause: 用户反馈流程右键菜单过长、模板子项双层 hover、时序段表难懂、编程/擦除面板太长，并要求按其 NC 论文 Fig. 2 的写读脉冲测 P-E 型回线。
- Addressed:
  - `panel-navigation.js`、`model.js`: 流程菜单重排，新增测试改为二级菜单；新增 `removeRoutine` 与「删除流程」（确认后删除）；新流程按第一个空号命名。
  - `panel-render.js`、`ui-shell.css`: 模板子项不再用树行，改为布局容器，去掉第二层 hover。
  - `model.js`: `arbLevelRows`、`arbFromLevelRows`、`autoEdgeUs` 把段表读成「一行一个电平」并写回原段（存储与仪器命令不变）。
  - `panel-waveform.js`: 时序段表始终显示；单端子默认按电平编辑，「按段显示」切回原表；耐久/编程擦除两个面板并排；P-E 面板增加脉冲写读回线参数。
  - `model.js`、`measurement-data.js`、`measurement-runtime.js`、`plugin.js`: `pulse-read` 方式（写入阶梯 + 读取，窗口均值），`peWriteV`、`peReadConductanceS` 两列，默认图 G–V write，结果提示开关比。
- Checked: Electron 开发预览：流程二级菜单、模板子项 hover、PUND 与编程/擦除的电平表、编程/擦除并排、脉冲写读回线 240 个写入的预览。
- Tests: 新增 `tests/dkts-level-rows.test.cjs`（电平行往返、自动边沿、删除流程）；`tests/dkts-pe-loop.test.cjs` 增加脉冲写读回线编译（1921 段）与 G–V 分析；宿主测试改按电平行检查。
- Unverified: 未在 4200A 实机运行。40 V 档下 −2 V 读取的电流档需按器件电流实际调整；240 个窗口均值读取的总时长约 4.8 s，未实机确认。

## 2026-12-11 · R-20261211-021 · 插件 0.8.176

- 收紧模板树的子项排布。DC 与脉冲扫描的固定值和限值控件填满各列，统一左右内边距。PMU 电气设置按端子独占一整行，周期和脉冲数共用，其余时序按端子分入并排的基本和高级面板。
- 任意波形编辑器的单、双通道共用电平视图与实际段视图，时间列优先，切换和分页在段表标题右侧。增删序列时保持伴随通道的行与序列归属。双通道可独立编辑电压或用 `getx()` 表达式计算伴随电压，表格、预览与执行共用同一端点计算，执行仍经过已有限值与路由校验。支持 PMU 分段偏置。
- P–E 脉冲写读默认写入 ±2 V。耐久和编程/擦除参数区显示所属端子并使用稳定的双列字段布局，读取时点归入标题问号。保持特性加入读出计划图，两种保持模式分别显示持续偏置和逐点偏置。
- DKDS 主线 `1a0138e` 让未声明框选动作的科学曲线图默认框选放大，保留已有的自定义动作与触屏滚动策略。DKTS 固定引用新提交。
- 验证：DKTS 干净源码全量 343/343，插件模型与宿主专项通过。SDK 插件包 `DKTS-4200A-native-v0.8.176.dkplugin` 已构建。DKDS 检查 530/530，测试 556/556。Chromium 桌面 1367×881 与平板 960×640 检查 DC 边距、PUND 双通道与公式、删序列、P–E 默认值和保持曲线。桌面另外检查 PMU 双通道面板及默认框选放大与复位。截图在 `dist/dev-shots/ui-021/`。
- 已验证源码与浏览器预览，待台架核对实际输出和测量。双通道 PUND 继续保存原始数据，电荷计算仍按既有单通道规则执行。

## 2026-12-12 · R-20261212-001 · 插件 0.8.177

- 模板树采用工程导航的 Tree 与 List 控件，清楚展开基类与派生测试。DC 派生项切换执行类型后仍保留原测试图标。把 PUND、P–E、耐久性、编程/擦除收在任意波形基类下，Pulse I–V 保留单独入口。
- 任意波形、PMU 分段偏置和 SMU 时间偏置共用紧凑段视图入口与分页。PMU 详情列出编译后的保持、线性过渡和测量窗口。SMU 段详情列出时间以及计划切换或读数点数。PMU 电压关系放进第二端子一行的空位。
- 依据 [Tektronix 4225-PMU 应用说明](https://www.tek.com/en/documents/application-note/pulse-iv-test-automation-with-the-keithley-4225-pmu-pulse-measure-unit#Segment) 的 Segment ARB 段定义，PMU 电压斜坡由起止值和时长指定，仍须在仪器与实际负载上核对响应。PMU 显示电压源，电流源留在 SMU；SMU 时间偏置的依赖函数显式标注源与目标单位。跨单位的关系必须填写函数，修改输出单位后重新确认。手填值保留，校验、预览与编译共用计算结果。
- 脉冲公共周期与脉冲数独立分组，基本与高级设置成对排列，固定偏置 PMU 行显示电流量程及继承的时序。耐久和编程/擦除的伴随端可以单独设定各阶段电压，与主端共享生成时序。保持时序设置与预览同排，P–E 写读去掉重复说明。
- DKTS 干净源码全量 346/346，插件模型与宿主专项通过。SDK 插件包 `DKTS-4200A-native-v0.8.177.dkplugin` 已构建。Chromium 桌面 1367×881、平板 960×640 验证段表入口、分页无溢出、PMU 斜坡明细、SMU 关系、编程/擦除栅极独立电压和保持时序。桌面验证 Pulse I–V 固定偏置的量程与继承时序。截图在 `dist/dev-shots/ui-1212/`。
- 仪器输出、实际电压斜坡与测量结果仍待台架验证。双通道耐久/PUND 的既有统计限制仍有效。框架沿用固定 DKDS `1a0138e`，本轮改变均在 DKTS 插件内。

## 2026-12-12 · R-20261212-002 · 插件 0.8.178

- `panel-waveform.js`、`model.js`、`hardware-capabilities.js` 将 PMU 段表边沿改为独立比例面板，默认输入 0.1%，按各脉冲平顶计算时长。边沿低于当前输出条件下限时提示增大比例，已有固定边沿在有效编辑前保留。P–E 三角波继续以频率决定斜坡。计算和保护应用于波形、测量窗口与编译，源波形依据 [Tektronix 4225-PMU 应用说明](https://www.tek.com/en/documents/application-note/pulse-iv-test-automation-with-the-keithley-4225-pmu-pulse-measure-unit)。
- PMU 段表统一显示单循环，耐久可选有区别的阶段。实际循环次数、读出调度与重复序列保留在执行参数内。PMU 去掉固定电压源的模式选择，统一电压量程和电流量程名称。SMU 时间扫描偏置关系按端子并排。Pulse I–V 双通道共享脉冲时序与测量窗口，电压与量程按端子独立。
- 段表视图按钮有两个状态图标与悬停提示。模板树按工程导航对齐，右置展开按钮，显示各层引导线和模板分组图标，Pulse I–V 列入 DC。保持校验内容居中。
- 验证：干净源码全量 349/349，插件与宿主专项通过。宿主的模拟 AI 事件仍记录既有 `ctx.events.emit` 诊断。Chromium 桌面 1367×881、平板 960×640 验证主要交互及布局。截图在 `dist/dev-shots/ui-1212b/`。源码归档及 `DKTS-4200A-native-v0.8.178.dkplugin` 位于 `dist/R-20261212-002/`。
- 固定 DKDS `1a0138e`。实际 PMU 边沿、测量和负载响应待 4200A 台架核对。

## 2026-12-12 · R-20261212-003 · 插件 0.8.179

- PMU 段表的自动模式输入并显示包含边沿的总脉宽。根据全波形最短脉宽和各通道下限计算共用边沿，再从各行总时长扣除分配给该行的边沿，得到平顶和实际测量窗口。自动按钮持续采用可用下限，手填比例不足时提高到下限，无法容纳的边沿和测量窗口在方案校验定位。手动模式允许分别编辑过渡和平顶，并停用比例面板。已有工程的固定时序以原波形打开，切换或编辑时间时按新语义换算。依据 [Tektronix 4225-PMU Segment ARB 规格](https://download.tek.com/datasheet/1KW-60780-7_4200A-SCS_Parameter_Analyzer_Datasheet_20250320.pdf#page=29)。
- PUND、耐久、编程/擦除、脉冲写读参数与对应的编译时长共用换算。转移特性等不适用比例的波形可逐段或在当前序列统一调整时长。测试覆盖不同总脉宽、最小比例、单循环与执行重复、两种边沿模式及实际生成的 KXCI SARB TIME 数组。
- SMU 模式与偏置关系按端子同行。PUND/P–E 字段填满可用宽度，P–E 的波形差异提示进入标题，加序列保持原布局。图标、短悬浮提示、方案校验行与模板箭头对齐。采样率以采样点/秒表示。
- 验证：干净源码全量 352/352，插件专项通过。Chromium 1447×889 和 960×640 检查自动和手动时长、禁用状态、标题提示、方案校验、三类参数布局与模板对齐。截图在 `dist/dev-shots/ui-1212c/`，源码和插件包在 `dist/R-20261212-003/`。DKDS 固定在 `1a0138e`，真实边沿和负载响应待 4200A 实机测量。

## 2026-12-12 · R-20261212-004 · 插件 0.8.180

- PMU 采样预算和采样率错误统一指向采样率字段。预检跳转可跨页签定位控件。自动采样率用最短窗口、全部序列/循环累计窗口及两路预算交集选择硬件分频率，避开 65,536 点上限的歧义。输入以科学计数法显示。依据 [Tektronix KXCI 采样率指令](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf#page=148)。
- 转移与双栅的扫描时序可分别设定预偏置、正扫、回扫和归零，段表保留单段调整。双栅同步使用 G、B 两个 PMU 通道，D 由独立 SMU 偏置并在脉冲启动前读回验证。保留 G/B 数据，D 无同步电流波形。独立双栅 P 扫描与非线性同步仍按能力区分。模拟协议覆盖设置、读回、执行与关断。
- 时间事件与关系表达式撑满列，段表分页移至右下。耐久和编程/擦除将次数放到输入设置右侧，分开通道电压、公共时序与读取设置。新耐久默认电阻，保留已有工程读取类型。仪器未连接时按规格显示通用、直连 PMU 或需 RPM 的选项，连接后在方案校验处理量程不匹配。
- 验证：干净源码全量 355/355，插件专项通过。Chromium 1447×889 和 960×640 检查跨标签跳转、科学计数法/自动采样率、分阶段时长、双栅端子映射、耐久参数与分页。源码归档及插件包在 `dist/R-20261212-004/`。DKDS 固定在 `1a0138e`，真实双栅同步和漏极偏置待 4200A 台架验证。

## 2026-12-12 · R-20261212-005 · 插件 0.8.181

- 保持特性的「类型」提供定时读出和时间测试。后者用断电、保持偏置、读出三种阶段定义时序。SMU 提供电压源与电流源，采样速度受积分和通信限制。PMU 用仪器采样时钟，持续偏置按 KXCI 单段上限拆分，断电方案由主机定时触发独立读出。已有单点方案保留原执行语义。依据 [Tektronix KXCI Segment ARB 指令](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf#page=177)。
- 采样率与读出次数独立。均值起止时间以采样窗口为原点，有效样本的均值及实际参与计算的点数写入派生列。原始电压、电流、时间和 KXCI 回读均保留，可导出后分析。验证覆盖两种仪器的时序和回读、1000 秒持续偏置拆段、关断状态与均值保留原始数据。
- 扫描与耐久四字段整行排布，P–E 换位，同行操作与输入同高。耐久区明确生成的应力和读出阶段，可追加仅输出的自定义阶段，原读出时点保留。量程按已核验端口显示，离线显示已有设定值。
- 干净源码全量 360/360，插件与宿主专项通过。Chromium 1447×889 和 960×640 检查字段排布、操作高度、阶段增删、P–E 顺序、保持类型切换、原始波形与均值设置。截图位于 `dist/dev-shots/ui-1212e/`。插件和配对源码归档位于 `dist/R-20261212-005/`。DKDS 固定在 `1a0138e`，真实 4200A 的 1000 秒输出、采样到达速率和数据回读待台架验证。

## 2026-12-12 · R-20261212-006 · 插件 0.8.183

- 双分支评估与定向融合：以 `main`（`9111686`，插件 `0.8.181`）为基底，完整保留保持特性窗口采样（定时读出/时间测试双类型、SMU 电压源/电流源切换、PMU 1000s 连续拆段、子窗口均值及完整原始数据保留）与耐久性自定义阶段（`extraStages`），同时定向移植 `claude/4200-unify-test-types` 分支的架构与命名优化。
- 模型与图标：`model.js` 合入 `WAVEFORM_TEMPLATES`、`templateOf`、`templateLabel`、`parentOf`、`parentLabel` 及历史工程 `page.template` 自动识别；新建 PMU 测试默认 `10 mA`（`0.01 A`）通用电流量程；`plugin.js` 图标映射统一调用 `model.templateOf(page)`。
- 单一方案校验卡与命名统一：`panel-editor.js` 通过 `mountPlanCheck` 在所有标签页底部统一挂载唯一一张「方案校验」卡（空态自动隐藏），移除 `panel-pulse.js`、`panel-time.js`、`panel-waveform.js` 内部散落的局部校验面板与警告横幅；面板标题统一为「输入设置」「时序表」「时序预览」「测量策略」；中文采样术语统一为「采样间隔」与「采样率 (采样点/秒)」；策略页静态说明统一改为只读表单字段；`timeHelp` 采用显式白名单，仅保留 `getx()` 语法、耐久性动态读取时点、P–E 测量方式原理、保持特性定时与波形改动状态等非自解释悬停问号。
- 排布融合与修正：保留 `main` 经确认的耐久性/编程擦除常规桌面双卡并排及单行 4/5 字段、SMU 时间扫描每端子独立三列行、右侧独立「重复」卡片、保持特性左参数右预览并排、扫描时序 4 字段单行与段时长卡、P–E 写读字段顺序与脱机无 `· 需 RPM` 标签；吸收 `claude` 的全局标签 `3px` 间距、同行操作按钮 `28px` 等高、左右时序表与预览图 `align-self: start` 防拉伸留白、P–E 宽屏 7 列单行、保持特性输入设置 7 字段桌面单行（`122px` 轨道下限）及顶栏「类型」紧凑稳态宽度（`136px–210px`）。
- 验证：干净源码全量 `npm test` 361/361 通过，`test-dkds-native-plugin` 与 `test-dkds-native-host` PASS，构建 `dist/DKTS-4200A-native-v0.8.183.dkplugin`。Chromium 无头预览实测桌面 1440×900 与平板 960×640 的耐久性、保持特性、时间扫描、P–E 回线页面几何对齐与截图。DKDS 固定在 `1a0138e`，真实 4200A 台架输出与测量仍待现场验证。

## 2026-12-12 · R-20261212-007 · 插件 0.8.184

- 分支：旧分支 `claude/4200-unify-test-types` 本地已删；远端删除被本环境代理拒绝，需在 GitHub 页面手动删除。新分支 `claude/4200-parent-defaults-controls` 从 `main` `4707435` 建立。
- 父级统一默认值：`model.js` 新增 `arbParentTiming()`。新建任意波形、DC 切 PMU 任意波形、Pulse I–V 切任意波形都得到 `waveform` 执行方式、`10 mA` 固定量程、自动边沿和同一张两行段表（原 DC/Pulse 入口为空量程与三段表，任意波形模板执行方式误为 `spot`）。派生模板只覆盖自身波形或量程，P–E 保持 `10 µA`。
- 4200 规范控件库：新增 `panel-controls.js`（`app.controls4200`），集中 PMU 电压量程、固定电流量程、估计负载、循环次数、边沿百分比的标签与选项，边沿百分比显示 4 位有效数字。任意波形、Pulse I–V、保持特性 PMU 读出、时间扫描重复卡改用；保持特性估计负载由数字框改为预设选择，电压量程不再随核验状态缺项。
- 能一行放下不换行：保持时序 9 个字段由 2 列 5 行改为 3 列 3 行，右侧预览同行；单端子编程/擦除的「编程与擦除脉冲」与「共用时序」并为一行。R-20261212-005/006 已确认的独立「重复」卡、采样率科学计数法、SMU 每端子一行保持不变。
- 验证：`npm test` 364/364，插件与宿主专项 PASS，构建 `dist/DKTS-4200A-native-v0.8.184.dkplugin`。Electron 预览 1440 与 1920 宽度逐页截图复查。仅为预览与测试核对，不代表 4200A 实机验收。

## 2026-12-12 · R-20261212-008 · 插件 0.8.185

- 时序表行按钮：保持时序阶段、任意波形电平表、按偏置时间段、时间扫描时间段与测量事件，每行末尾改为 DC 段的标准 −/+（DKDS `ui.parts.markRowButton`，插件经 `app.controls4200.rowActions` 统一生成）。+ 在本行之后插入一行，底部「新增一行 / 新增时间段 / 新增阶段 / 新增测量事件」按钮移除。序列组合的「新增序列 / 删除当前序列」和耐久自定义阶段的「新增阶段 / 删除阶段」同样换成选择框旁的 −/+。
- 时序表显示切换由图标按钮加悬停提示改为两段文字切换（按偏置 / 按段，波形为自动边沿 / 按段编辑），当前方式高亮。
- 一行排布：时间扫描 D/G 的输出模式和偏置关系四个框同一行（带函数时该端子三框成组）；P–E 写读回线 8 个参数宽屏一行、平板 4×2；保持特性时间测试的采样率、读出结果、均值起点、均值终点一行；保持时序卡与预览卡等高。
- 科学计数法统一大写 E（采样率 1E+7，采样间隔等倒数显示同样处理）。
- 绿色实心按钮来自 DKDS 主题的 secondary 色，插件规则禁止插件样式自带颜色；本轮已用行按钮和文字切换替换新增序列、新增一行、切换按钮，对话框「取消」和「自动」等仍由 DKDS 主题决定，待用户确认是否在 DKDS 统一。
- 验证：`npm test` 368/368（新增 `tests/dkts-row-actions.test.cjs`），插件与宿主专项 PASS。Electron 预览 1440 宽度截图复查时间扫描、保持特性两种类型、任意波形、P–E、耐久、Pulse I–V 页面。仅为预览与测试核对，不代表 4200A 实机验收。
## 2026-12-12 · R-20261212-009 · DKDS 浅色 secondary 按钮

- DKDS 分支 `claude/secondary-light-tint`（提交 0635a73，基于 DKDS main 1a0138e）：新增 Core 色调 `--dkds-light-action-tone`，行「+」按钮与 secondary 按钮共用；secondary 默认改为 10% 浅色底、同色文字与 1px 描边；Aurora Pop 明暗两套不再把 secondary 画成实心；暗色模式 secondary 文字不再强制白色。DKDS `npm run check` 仅剩环境缺 d3 的既有失败（改动前同样失败）。
- 用 `DKTS_DKDS_SOURCE` 指向该分支，Aurora 明/暗模式下预览任意波形页：「自动」与行「+」外观一致。DKTS 仍固定 DKDS 1a0138e，未改 pin、未发布。仅为预览核对，不代表 4200A 实机验收。
- 2026-12-12 补记：经用户同意，DKDS 分支 `claude/secondary-light-tint` 已推送到 GitHub（未合并、未发布、DKTS 未改 DKDS 锁定版本）。

## 2026-12-12 · R-20261212-010 · 插件 0.8.186 · 应力–测量循环

- 新测试类型「应力–测量」（父类），派生 BTI（G −2 V，监测 Ig）与 HCI（G 1.5 V、D 2 V，监测 Id）。页面执行基础仍是 DC（测量段即转移特性扫描），新增 `page.stress`；类型菜单只保留 DC（优化 / 逐点），脉冲类型不可选。
- 新「应力」选项卡（扫描之后）：应力偏置 G/D/S、限流、监测端子、每段监测点数一行；初始测量、首次/末次累计应力、测量次数、对数/线性一行。说明（应力后先关输出再测量）放在测量次数的悬停提示里，不在面板插入文字。
- 运行：一个测试生成一条原生序列「[初始测量]，应力 1，测量 1，…」，应力段用 SMU 定时偏置模块（KULT Smutimed，整毫秒；超过 3600 s 的一段拆成多段同偏置），测量段沿用 DC 扫描。每段结束都关闭输出，所以应力与测量之间有毫秒到秒级的回复间隙。B 端在应力段不驱动。流程里暂不支持，需单项运行。
- 数据：每段单独成记录，名称「BTI · 测量 3（累计应力 10 s）」「BTI · 应力 3（9 s，累计 10 s）」，元数据带 `dktsStress`（阶段、序号、累计应力、偏置）。
- LLEC 核对（4200A-PMU 手册 2-21/2-23/2-24/3-13）：只用于标准两电平 Pulse I–V 与波形采集、PMU 量程；Segment ARB 不可用；4225-RPM ≤10 µA 量程由 RPM 自带模拟补偿。本轮未改界面，待用户决定。
- 验证：`npm test` 375/375（新增 `tests/dkts-stress-measure.test.cjs`），插件与宿主专项 PASS；Electron 预览 1440 宽度截图复查 BTI、HCI、应力–测量三页的扫描与应力选项卡。仅为预览与测试核对，不代表 4200A 实机验收。

## R-20261212-011 · 插件 0.8.187 · DKDS V3.72.38 与 LLEC 开关

- DKDS：`claude/secondary-light-tint` 快进合入 main，发布提交 `228d0541` 「DKDS V3.72.38: light secondary buttons」（10 个版本文件，Android versionCode 314，CHANGELOG 与 README_CN 补记，含此前未发布的「框选无动作时默认放大」）。`npm run check` 仅剩既有的 d3 缺失失败；release identity PASS。main 与 dev 已推送，dev 触发 Windows、安卓与界面热更新工作流。轻量标签 `v3.72.38` 推送被网络策略拒绝（HTTP 403），未改用其他途径；CI 自行创建 dkds-windows/android 发布标签。
- DKTS：`tools/dkds-pin.json` 与 BUILD-INFO 改到 `228d0541`（V3.72.38），全量测试 378/378。
- LLEC：PUND、P–E、耐久、编程/擦除即使用 PMU 也跑在 Segment ARB，手册写明 Segment ARB 不能用 LLEC，不加。开关不放「目标」，放在 Pulse I–V 的「PMU 通道设置」行，紧跟估计负载，默认关；`llec:'off'|'on'` 存在 pulse 设置与伴随端子上，编译为 `:PMU:LLEC:CONFIGURE ch,1|0`。RPM 且电流量程固定在 10 µA 及以下时开关置灰、编译强制为 0（RPM 自带补偿）。手册：状态码第 1 位 A 为 LLEC 状态（0 关，1 失败，3 成功；4/5/7 为跳过扫描的对应值）；KXCI 返回的状态格式未经实机确认，暂保留原始值 `pulseStatusRaw`，不解码。
- 新测试 `tests/dkts-pulse-llec.test.cjs`（3 项）。1440 截图：LLEC 与电压量程、估计负载、电流量程、量程模式同一行。仅为预览与测试核对，不代表 4200A 实机验收。

## R-20261212-012 · 插件 0.8.188 · 实机试用 0.8.187 后的 9 处

- 任意波形按段编辑：每行加 −/+（删本段 / 在本段后插入 10 µs 保持段），主、配对通道同步，上限 2048 段。
- 「自动边沿｜按段编辑」与「按偏置｜按段」两个切换器同一套代码；底色改用已有的 `header-half`（页眉色与白底各半），不加新 DKDS 色调，避免 3.72.37 报未知 look。
- 绿色「自动」按钮是 DKDS secondary 按钮，3.72.38 已改浅色；用户应用 V0.3.96 仍内置 3.72.37，换用 3.72.38 构建后才变。
- 采样率：小于 1000 直接显示数字，否则大写 E 科学计数。
- 编程/擦除周期标签改为「编程 · 擦除 · 读出」（无读出时「编程 · 擦除」）。
- 时序预览「画布悬浮」：PlotView 传入工作区 `portableSpec.layout`，悬浮层落在插件工作区内，背景与按钮样式不再丢失。
- 时序线条改柔和配色，线宽 2。
- 估计负载加「自动」（保持特性除外）：运行前用同一通道发 8 个 0.05 V、100 µs 小脉冲（1 MΩ 负载设定，LLEC 关），R = |平均 V / 平均 I|，限 1 Ω–1 MΩ；按测得负载核对峰值电压，不够则运行前报错；随后把 `:PMU:LOAD` 改成测得值，每行数据带 `pulseAutoLoadOhms`。同一资源只测一次。
- BTI/HCI：应力页签挪到最前、首次打开默认显示，区别于普通 DC 扫描。
- 验证：`npm test` 382/382（新增 `tests/dkts-pmu-auto-load.test.cjs`），插件与宿主专项 PASS；Electron 1440 截图复查按段编辑 +、悬浮时序预览、编程/擦除、BTI 默认页。仅为预览与测试核对，自动负载需 4200A 实机验证。

## R-20261212-013 · 插件 0.8.189 · 切换器文字统一

- 脉冲边沿自动计算的页面（PUND、P–E、耐久、编程/擦除等）原先切换器写「自动边沿｜按段编辑」，任意波形写「按偏置｜按段」；统一为「按偏置｜按段」。
- 验证：`npm test` 383/383（新增 `tests/dkts-view-switch-labels.test.cjs`），插件与宿主专项 PASS；1440 截图复查 PUND、任意波形时序表。仅为预览与测试核对。

## 2026-12-12 · R-20261212-014 · 正式发版 DKTS V0.3.97（DKDS V3.72.38 + 插件 0.8.189）

- 按用户明确发版指令，在 `main` 已合入 `R-20261212-007` 至 `R-20261212-013`（插件 `0.8.189`，锁定只读 DKDS `V3.72.38` `228d0541566e09d6ac42a897c9c67937f6cafb12`）基础上，将应用版本由 `V0.3.96` 递增至 `V0.3.97`（`package.json`、`README.md`、`BUILD-INFO.md`）。
- 验证：本地全量回归 `npm test` 383/383 通过，插件与宿主契约校验通过；推送带 `[DKTS-FINAL-BUILD]` 标记的 `main` 提交，由 GitHub Actions `dkts-framework-contract.yml` 构建签名 Windows Portable、Windows Setup、固定签名 Android APK、原生插件包及源码归档并发布 GitHub Release（仅代表 CI 打包与契约校验通过，真实 4200A 实机测量与 Windows/Android 设备覆盖升级仍以现场验收为准）。

## R-20261213-001 · 插件 0.8.190 · 安卓端界面 8 处

- 输入设置、双通道脉冲设置、脉冲设置、编程与擦除脉冲、共用时序：字段最小宽从 155 px 降到 96 px（编程/擦除卡 88 px，PMU 通道设置 92 px），原 155 px 规则选择器权重更高，压住了其他放宽规则，一并改掉。端子行窄屏断点 760→520 px。
- −/+ 不对齐原因：触屏（coarse pointer）下 Core 把 `--dkds-field-control-min-height` 提到 44 px，`.dkts-row-actions` 用了这个值，而紧凑输入框仍是 28 px，行内底对齐后按钮下沉约 8 px；桌面回退 28 px，所以桌面正常。改为固定 28 px。
- 时序表与时序预览从编辑区 600 px 起并排（原 760/780 px）。时序表在窄宽度下不再因通用 420 px 规则丢失列标题，只按自身 330 px 断点与行一起切换。
- 切换器：容器内设 `--dkds-field-control-min-height:22px`，高 26 px，在 34 px 标题栏中上下各 4 px；文字改为「偏置｜段落」。
- 验证：`npm test` 384/384（新增 `tests/dkts-android-layout.test.cjs`），插件与宿主专项 PASS；Electron 模拟触屏（Android UA、coarse pointer）896 宽截图复查时间扫描分段脉冲、Pulse I–V、耐久、编程/擦除、PUND、任意波形，1440 桌面截图回归。仅为预览核对，需在安卓平板实机确认。

## R-20261213-002 · 插件 0.8.191 · 循环时序表显示禁用的 −/+

- 用户平板截图仍显示「按偏置｜按段」与换行布局；0.8.190 包内已无「按偏置」，判断平板仍在运行内置的 0.8.189。DKDS 安卓端安装比内置版本新的插件属于覆盖安装，需完全退出应用后重新打开才生效。
- 耐久、编程/擦除（循环序列）的时序表行原先不加 −/+；现在每行都有 −/+，禁用，悬停提示说明行由上方参数生成。
- Core 的行按钮在禁用时仍是满不透明度，看不出禁用。插件把每个按钮放进 `.dkts-row-action-cell`，禁用时该格 `opacity:.4`；Core 侧加禁用外观更合适，需另发 DKDS 版本。
- 验证：`npm test` 385/385（新增断言），插件与宿主专项 PASS；模拟触屏 896 宽截图复查耐久、编程/擦除、PUND、任意波形。仅为预览核对。

## R-20261213-003 · 插件 0.8.192 · 曲线坐标轴不重叠，整体复查

- 原因在 DKDS Core 的科学曲线（`scientific-curve/render.js`、`model.js`）：x 轴标题固定画在距底边 10 px 处，与底边留白无关；图宽小于 420 px 时底边留白降到 42 px，标题压住刻度约 7 px。刻度数固定用 d3 的约 10 个，不随图宽减少，窄图上数字互相挤碰。y 轴标题同样固定在 x=18 px，数字较宽（如 -0.06）时也会压住。插件只提供标题文字和刻度格式。
- 插件侧处理（对当前 DKDS 3.72.38 即生效）：计划预览与测量图底边留白 50 px（测量图原 46 px）；x 刻度按估算字宽抽稀为每 2/5/10 个标一个，保证相邻数字至少 8 px，0 始终标注；计划预览按 y 数字宽度加宽左边留白。实测触屏 896 宽各类型：x 标题与刻度间距 9 px，y 标题与数字 16–19 px，刻度最小间距 ≥ 12 px；桌面 1440 宽一致。
- 根本修复应在 Core：标题按刻度实际高度放置、刻度数随宽度调整。需另发 DKDS 版本。
- 整体复查（触屏 896 宽 16 类）顺带修正：限值表等数值框里存的 1e-6 显示为 1E-6；擦除脉宽/负脉冲脉宽留空时以灰字显示实际沿用的值；时间偏置·SMU 时序表每行不超过 4 个字段时到 300 px 才折叠，平板上保留表头；顶栏 Ref Node/Ref (V)/Outputs 不再被压成「O…」，放不下时 Outputs 换到第二行。
- 验证：`npm test` 389/389（新增 `tests/dkts-plot-axis.test.cjs`），插件与宿主专项 PASS。仅为预览核对，需在安卓平板实机确认。

## R-20261213-003（续）· DKDS V3.72.39 在 Core 中根治坐标轴重叠，DKTS 改用

- 用户：「修 DKDS 并发版」，看过前后对比图后回复「发版」。
- DKDS：新增 `src/core/ui/modules/scientific-curve/axis-layout.js`（`fitPlotAxes`）。刻度文字在 SVG 中实测；左、下边距按「刻度 + 8 px + 标题」增长；x、y 标题放在刻度外 8 px；x 轴（及线性 y 轴）刻度数逐步减少，直到相邻刻度至少相距 8 px；无法测量时保持原固定位置。测试 `tests/test-v37239-axis-spacing.js`，DKDS 全量 558/558。发布提交 `6b3ee808`「DKDS V3.72.39: axis labels never overlap」，main 与 dev 已推送，dev 触发 Windows、安卓与界面热更新构建；发布标签由 CI 创建。
- DKTS：`tools/dkds-pin.json` 与 BUILD-INFO 改到 `6b3ee808`（V3.72.39），全量测试 389/389，插件与宿主测试 PASS。
- 插件 0.8.192 的坐标轴补偿暂时保留：用户平板上的 DKTS 应用 V0.3.97 仍内置 DKDS 3.72.38，去掉补偿会让旧应用重新重叠。在新 Core 下补偿与 Core 布局叠加后实测仍为标题间距 8 px、刻度间距 ≥ 12 px。等 DKTS 应用换用 3.72.39 发版后再删除 `spacedXTicks`、`yLabelRoom`、`PLOT_MARGIN_BOTTOM`。
- 预览实测（触屏 896 / 600、桌面 1440，带补偿与不带补偿两种）：标题与刻度、y 标题与数字均为 8 px。旧 Core 不带补偿时标题间距 −6.8 px、刻度最小间距 −4.7 px。
- 未覆盖：右侧第二 y 轴标题仍为固定位置（DKTS 当前不用）。

## 2026-12-13 · R-20261213-004 · 正式发版 DKTS V0.3.98（DKDS V3.72.39 + 插件 0.8.192）

- 按用户「发 V0.3.98」，将 `claude/4200-android-ui`（R-20261213-001 至 003：安卓界面单行排布、循环时序行 −/+ 禁用显示、坐标轴不重叠及 DKDS V3.72.39）快进合入 `main`，应用版本 `V0.3.97` → `V0.3.98`（`package.json`、`README.md`、`BUILD-INFO.md`）。
- 插件 `0.8.192` 的坐标轴补偿保留到用户装上 V0.3.98 之后再删除。
- 推送带 `[DKTS-FINAL-BUILD]` 标记的 `main` 提交，由 `dkts-framework-contract.yml` 构建并发布。CI 通过仅代表打包与契约校验通过，4200A 实机测量和设备升级仍以现场验收为准。

## R-20261213-005 · 插件 0.8.193 · 顶栏 Outputs 回退修复

- 原因：0.8.192 为避免 Outputs 被截成「O…」，给顶栏参考字段加了换行，并让每个字段最小宽度等于完整内容宽度。换行的行按字段的起始宽度排队，Outputs 输入框的默认宽度很大，平板上明明放得下也被挤到第二行（V0.3.98 起可见）。
- 修复：Ref Node、Ref (V) 仍保持内容宽度；Outputs 的起始与最小宽度改为 10.5em（完整标签加能放「Id, Vd」的框），之后按原权重 1.4 分剩余空间。
- 实测（触屏）：960 宽起任意波形、DC 一行，1000 宽起时间偏置一行，Outputs 框 83–358 px；896 宽（编辑区 671 px）仍换到第二行，不截断。全量测试 389/389，插件与宿主测试 PASS。

## 2026-12-13 · R-20261213-006 · 正式发版 DKTS V0.3.99（DKDS V3.72.39 + 插件 0.8.193）

- 按用户「发 V0.3.99」，将 `claude/4200-android-ui`（R-20261213-005 顶栏 Outputs 回退修复，插件 0.8.193）快进合入 `main`，应用版本 `V0.3.98` → `V0.3.99`。
- 推送带 `[DKTS-FINAL-BUILD]` 标记的 `main` 提交，由 `dkts-framework-contract.yml` 构建并发布。CI 通过仅代表打包与契约校验通过，4200A 实机测量和设备升级仍以现场验收为准。

### 2026-12-13 18:20 +08:00 — V0.3.99 实机复查：顶栏、输入设置、保持特性、BTI/HCI、保护面板（插件 0.8.194）
- 需求 ID：R-20261213-007（用户在 V0.3.99 平板截图中指出图1–图3 仍未一行、图4 过压上限面板无布局）。
- 失败原因：0.8.193 只在 ≥960 px 编辑区核对，用户平板（940×627 CSS px，导航展开）编辑区约 715 px，Outputs 被挤到第二行；Ref Node 标签「S · GNDU」比旧版「S」宽约 50 px。
- 修改：顶栏不再换行，Ref Node 只显示端子，Outputs 按内容宽度；时间扫描输入设置一行（输出模式标签与选项缩短，偏置关系占较大份额），「持续时间 (s)」→「时长 (s)」，时序表表头一行；保持特性七项一行；BTI/HCI 应力偏置一行，标签「G · 栅极 (V)」；保护弹窗改用 DKDS form-grid-2、与积分档弹窗同宽同内边距，删除两段说明（积分档说明一并删除），触屏用数字键盘。
- 验证：940×627 触屏与 1440 桌面预览逐页截图；npm test 389/389、原生插件与 Core-host 测试通过。仅为预览核对，不构成 4200A 实机验收。

## 2026-12-13 · R-20261213-008 · 正式发版 DKTS V0.3.100（DKDS V3.72.39 + 插件 0.8.194）

- 按用户「发 V0.3.100」，将 `claude/4200-android-ui`（R-20261213-007 平板排版修复，插件 0.8.194）快进合入 `main`，应用版本 `V0.3.99` → `V0.3.100`。已确认 Android 与桌面更新器按数字逐段比较版本号。
- 推送带 `[DKTS-FINAL-BUILD]` 标记的 `main` 提交，由 `dkts-framework-contract.yml` 构建并发布。CI 通过仅代表打包与契约校验通过，4200A 实机测量和设备升级仍以现场验收为准。

## 2026-12-13 · R-20261213-009 · 双仓离线修复与回归

- GitHub 基线：DKTS `03942eb6e34c7d94ae7ecf45eb51e24d89167873` / DKDS `6b3ee80802962c0e1bed38bec1b60a85975911af`。本批交付独立源码快照与补丁，没有推进 GitHub main，也没有更改正式发布 pin。
- DKDS 通用输入增加完整数字校验和可控焦点；工程持久 ID、恢复索引、写入/快照/删除顺序进 Core；身份、关闭协议、优先工作区走通用产品配置。旧更新器适配仍保留。
- DKTS 正确使用编译出的 PUND 脉冲窗口；缺样/状态未知不报可信 Pr，P–E 零实测不借用设定电压；双通道标签与流程入库保留实际端子、每阶段设置和事件分表；完整 CSV 保留原始响应。恢复先核工程、原始行和预期子表，再以持久回执归档；初始挂载后启动、不自动重跑。
- 分段 PMU 逐段补偿；KULT 自定义过压上限不能证明已执行时禁止输出，自动负载保持只读预览；预检区指出阻塞项、时间窗和未逐点监测端口。原始游标分块与 UI 实时窗口分开。插件清单、能力库、Core 来源和发布前离线检查统一核验。
- 集成 DKTS：436 项离线回归通过，云环境接口枚举限制由测试专用回环夹具处理；官方 SDK 验证、固定 Core 打包路径和同源本地浏览器预览通过。完整应用恢复脚本与独立 IndexedDB 重启脚本均只使用合成数据。
- 未运行 Keithley 4200A、Windows/Android 安装包或 OPPO 真机；未声称识别所有 PMU 状态字或实现未确认的 CVU 路径。无安装版、网页更新或 Release 发布。

## 2026-12-14 · R-20261214-001 / 002 · DKTS V0.3.101，插件 0.8.195

- 依据用户追加的发布要求，应用升级到 V0.3.101，插件升级到 0.8.195，避免同版内容覆盖。DKDS 固定为已核验的主线 da9902456adfa3716981fb8929c9f991a086bb0d（仍是 V3.72.39）。暂定 a481，以本提交对应的 UI 工作流编号为准。
- 在旧 Core 6b3ee808 与新 Core da990245 上，离线套件各 436 项通过；运行环境禁止枚举网络接口，回环测试使用专用本地夹具。两版宿主 SDK、插件包读取、37 个插件文件一致性验证通过；新固定源包含 1,381 个文件，校验摘要已写入 tools/dkds-pin.json。
- 浏览器离线模拟：旧宿主无持久工程 ID 时手动确认导入、中断的两张子表重启后无重复；新宿主另核对持久工程 ID。旧安装版单独升级插件不会替换 Core 数字输入或工程持久化逻辑。未连接仪器，不代表实机精度、输出状态或系统更新验收。
- 本条只记录发布前检查。正式安装包、签名、标签和网页更新结果以本次 main 对应的统一发布工作流与实际资产为准。

## 2026-12-14 · R-20261214-003 · 4200 视觉冻结、所有权与只读发现检查点

- 按协同规范单独留存阶段 0 / 2 证据与阶段 6 只读增量，未修改生产 CSS、测量、停止、审批、恢复或版本 pin。main/tag `59e00a81`、Core pin `da990245`、原 V0.3.101 a481 / 插件 0.8.195，未提交。新增命令、修改文件和回退见 `docs/4200-OFFLINE-DISCOVERY.md`；覆盖矩阵、完整摘要、差异坐标和复现入口见 `docs/unit-coverage-report.md`。
- `integrations/dkds-native/{ai-workflow,plugin}.js`：沿用内置模板、既有模型和端口目录，新增 test_types、page_schema、preview、hardware_capabilities，只读模型或既有会话缓存，不请求设备会话，不重复运行前授权。现有页描述不携带保存值，硬件摘要不返回序列号、会话、地址或回执。非完整可编辑 schema，不包含创建、修改、自动实验或云端联调。
- `tools/{verify-4200-layout,compare-4200-evidence,check-4200-reachability,audit-4200-mounted,inventory-4200-units}.cjs`：11 种视口，合成工程断网采证，保留独立 A/A 与原始参考。正式 APK 中的插件文件逐一匹配；未在原生宿主运行。固定时间 A/A2 严格图像 6/60 帧不同；最终本地 Core 树 `d649c44c` + 旧插件和只读增量分别 10/60 和 8/60 不同，所采 60 份几何与控件元数据均一致。390px 展开导航后的 Outputs 可达但文字空间不足。41 状态独立所有权追踪 332 次双写触发（10 种取值签名）。精确图像、所有权及真实宿主验收不放行。
- `tests/dkts-offline-discovery.test.cjs`（5）与 `tests/dkts-4200-unit-inventory.test.cjs`（3）和规范所列七组专项共 32/32。固定 Core 的离线全套 `node --require <loopback-only.cjs> --test --test-concurrency=2 --test-reporter=spec tests/*.test.cjs` 为 444/444；此前未加夹具的中间轮 440/441，唯一失败是云环境禁止 `uv_interface_addresses`。夹具仅在本地 TCP 分帧用例的系统枚举失败时提供 127.0.0.1 的接口记录；保留真实回环 socket 和断言，未模拟仪器外部连线。
- 回退：两组增量文件不交叉，均可在隔离工作树独立撤回。未改用户工程或设置，未连接或操作仪器、扫描端口或外发数据；未用 Actions，未推送、生成正式包、安装、更新或发布。真实 Electron / Android、用户认可像素、全插件和共振、云端 AI、真机仪器仍各需独立验收。

## 2026-12-14 · 主线来源与旧版升级兼容（R-20261214-004）

- 修复逻辑：原分支字段已为 main，但正式标签和显式更新 SHA 原先可指向未合入 main 的提交。现在读取 DKDS main 的完整提交图，不只检查文字；按版本由高到低检查符合双平台资产要求的轻标签或附注标签，仅接受 main 可达的实际提交。写入前复核，无法确认就停止。
- 统一发布、版本序号、跟随和批准保留包等入口限定 DKTS main；保留包还须同时验证同仓成功的 main 手动工作流、源提交在 main 历史中、该版 DKDS pin 在上游 main 历史中。普通源码提交不会申请发版。
- 仍然从 tools/dkds-pin.json 指定的提交生成单一宿主，不自动改为移动的最新 HEAD。旧应用继续读取 app/releases.json；plugin/latest.json 为旧宿主保留兼容版，plugin-2/latest.json 为新版宿主服务。未更换渠道、签名、版本或包名。
- 验证入口：node --test tests/mainline-release-policy.test.cjs，node tests/test-staged-core-updater.cjs <已生成的宿主目录>。合成 Git 分叉、标签、身份与本地清单选择不等于安装或设备实测。

## 2026-12-14 · R-20261214-003 阶段 6：系统模式中断后的单信号 RD 记录

- 基线 DKTS `beded2d6`、DKDS 固定 `da990245`。原先中断时，执行器已收齐并标记为 partial 的 RD 点仍因缺少一对漏极电压、电流而被数据中心和恢复重放共同拒绝；并非仪器没返回数据。
- 仅改 `integrations/dkds-native/measurement-data.js` 的单信号 RD 接收条件：复用原始解析器核对实际响应、时标、选列与状态；完整 DO 数据不变。工程的 `dktsRun.rdPrefix` 标示源、信号、起始行、行数和部分状态，原始字符串仍在采集及恢复记录中。未给普通工程增加原始列，未改变绘图规则、测量或关断指令、输出许可及重试行为。
- `node --test tests/dkts-system-rd-prefix.test.cjs` 原版 10 失败、3 通过，候选 13/13。对照包括先完整后中断、选列或端口缺失、错误时标、原始串或状态不符、未采集点及多信号完整 DO。额外离线运行时回放覆盖优化 DC 默认 Id、原生定时单选 Id / Ig / Vg 的取消、超时和断连；独立 Chromium 158 临时 IndexedDB 复开 15/15，含未取得终态的 interrupted/unknown。模拟传输不证明实机采集、物理关断或移动端表现。
- 此项可独立反向应用；回退后单信号 RD 可能再次无法重放，故保留原始恢复记录。未接实物、未改固定提交、未生成正式包或发布。

## 2026-12-14 · R-20261214-003 阶段 6：离线创建与预览（§11.2，I3 的一部分）

- 基线 DKTS `d9902ffa`，DKDS 仍固定 `da990245`，4200 插件 `0.8.195`。新增 [工程目录与三条创建命令](4200-OFFLINE-CREATION.md)，沿用领域命令、编辑器模型、状态、捕获与撤销；保留初始 DC 和时间测试。新建器件或流程仅附带所选首项测试，不自动插入第二步。
- 新增 11 个 Node 用例在基线上缺少命令，10 失败、1 手工对照通过；候选 11/11，包括 17 模板 × 3 入口的模型对照。中间轮整套 478/479，旧恢复检查发现绕过 `patchStore` 的直接写入；改回原路径，事务成功后才安排恢复快照，未放宽旧断言。随后整套 479/479（固定 Core；原有回环网络测试在系统接口枚举受限时仅使用回环接口夹具）。
- 初稿可把保留表的 `page-3` 分配给新测试。新增入口按现有历史作用域检查可见测量元数据；两条路径各用合成表验证三种创建冲突被拒、表内容不变、无冲突页可建。未改手工分配规则或历史表。
- 同源 Chromium 158：本地 MCP JSON-RPC 与 Agent 来源 Kernel，工程内三次创建、分别预览、各三次撤销与重做、切换和序列化恢复、同版本并发、保存后渲染异常回滚、数字草稿保护均过。固定条件下两尺寸 8 帧的原版复测和候选几何、像素一致。仅为离线抽样，未测所有界面、共振、真实宿主、云端服务或实机。
- 独立回退此组代码、测试和文档即可；工程对象沿用旧格式。没有更改 Core、版本、UI 样式、协议、更新渠道或授权，未制作正式包或发布。

## 2026-12-14 · R-20261214-003 阶段 6：从新建页到离线编译与合成向量回放（§11.2，I3 局部证据）

- 基线 DKTS `71bd9462`，DKDS 固定 `da990245`，插件 `0.8.195`。只增加[可复跑的测试和说明](4200-OFFLINE-CREATION.md)；没有增加产品接口、改动 UI、数据格式、测量链或协议。
- 同源 Chromium 158 的本地 MCP 与 Agent 来源 Kernel 分别创建三页。重读工程设置切片后，模型预览的轴和选列与生产编译一致；仅使用未核验槽位，三种默认单页计划为 11 / 11 / 33 点，均不可执行。生产解析器回放 3 点向量，分别缺 8 / 8 / 30 点，未补造数据。合成投影的负例被既有发布器拒绝，宿主中零测量表、无运行或授权。
- 新增 8 项 Node 测试通过，含修改终点重编译、错归属、非预期授权、缺槽位、时间倒序、缺读数、超出点数和跨回放隔离。固定 Core 全套 487/487（系统网卡枚举受限时沿用回环夹具）。这不是可调用的仿真器、实验分析闭环、断连恢复、实机或视觉验收。移除这组测试和文档即可回退；未制作正式包或发布。

## 2026-12-14 · R-20261214-003 阶段 6：只读单页预编译（§11.2，I3 局部功能）

- 基线 DKTS `da2fba9c`，固定 DKDS `da990245`，插件 `0.8.195`。唯一产品改动为 `ai-workflow.js` 的[只读命令](4200-OFFLINE-DISCOVERY.md) `dkts.offline_compile`，复用原摘要和公开编译器。按当前标签和版本读取指定已保存页面；只使用未核验的合成通道。无实测、运行授权、自动重试、测量准备或归档。未改默认 UI、Core、版本、协议、更新渠道或发布。
- 新增专项原版 0/13（缺命令），候选 13/13；相关 37/37，固定 Core 全套 500/500（系统网卡枚举受限时沿用回环夹具）。含过期版本、额外输入、端口互换、表达式求值、倒向步长、非整数网格、128×32 点及超限拒绝、异常编译器状态。隔离 Chromium 的 MCP 和 Agent 来源 Kernel 各核对三页预编译与独立回放，三页分别 11、11、33 个计划点。长时间观察中，原版与候选均有相同的后台插件更新索引请求，被网络隔离器拦截；不能称所有场景无请求尝试。
- 保留原 `dkts.preview` 和工程格式；未支持完整流程、模拟运行、实际耗时或设备核验。独立回退此组源码、测试与说明即可，不迁移工程。未构建正式包或发版。

## 2026-12-14 · R-20261214-003 阶段 6：只读合成样本（§11.2，I3 局部功能）

- 基线 DKTS `af24b1bd`，DKDS 固定 `da990245`，插件 `0.8.195`。产品仅在 `ai-workflow.js` 新增[离线合成命令](4200-OFFLINE-DISCOVERY.md) `dkts.offline_simulate`。重用单页预编译，明确区分合成样本与测量；不改真实仪器路径、Core、UI、存储格式或版本。
- 新增 Node 专项原版 0/8（缺命令），候选 8/8；含 SDK、保护、数据完整性及离线命令的关联测试共 56/56。对照独立协议解析器，三页计划分别 11、11、33 点，短读 3 点各缺 8、8、30 点。33 点场景的 0–32 取消边界逐一核对；原始归档器拒绝合成样本。固定 Core 的本地命令调度另以两个来源标记复核，工程版本未变，命令记录不含合成样本。
- 只验证确定性夹具，不代表异步取消、真实数据采集、器件模型、云服务或 I3 闭环。未启用硬件、编译正式包或发布。撤销这组源码、测试和说明即可独立回退。

## 2026-12-15 · R-20261214-003 阶段 6：单页异步合成回放与取消（§11.2 局部功能）

- 基线 DKTS `aba0fd81`，DKDS 固定 `da990245`，插件 `0.8.195`。会话中断后按该基线重建并重新验证。产品只改 `ai-workflow.js` 与 `plugin.js`，沿用公开命令、离线编译、合成算法和 SDK 定时器，增加[仅当前会话的回放](4200-OFFLINE-DISCOVERY.md)，不增加权限、Worker、持久化或 UI。现有宿主区分工具通道，不提供同通道的客户端级身份。
- 8 个异步用例和加强后的只读 Agent 用例，原版 0/9，候选 9/9；关联 67/67。覆盖 33 点所有提前取消位置、重复/迟到回调、完整终态、计时器拒绝或超时、切换工程、修改和卸载失效。用固定 Core 的参数校验器拒绝把回放引用或结果当作计划、启动或停止参数，没有调用真实执行器。
- 隔离 Chromium 158：本地 MCP JSON-RPC 和 Agent 来源 Kernel 均实际观察 0→1 点，另发取消保留 1/33；新回放 11/11 自然完成。终态稳定，旧引用被拒；未产生测量表、授权或运行。原同步夹具两入口回归摘要逐字节不变。只覆盖合成时间线，不是可恢复的后台队列、真实设备验证或完整 I3/I5。独立回退此组产品、测试和文档即可；未改协议、Core、版本或更新渠道，未制作或发布正式包。

## 2026-12-15 · R-20261215-001：4200 兼容双包与宿主能力选择（§8 PK4，部分 PK5）

- 基线 DKTS `147875ed`，固定 DKDS `da990245`、应用 `0.3.101`、插件 `0.8.195` 与 API `1.19.0` 不变。默认 `npm run plugin:native` 与 `plugin-2/` 顶层仍提供旧 JSON。新的 `tools/publish-plugin-channel.cjs <dist> <out> [commit] --with-format2` 明确选择双包；只写指定本地输出目录，不触发上传。须有经选定的 DKDS SDK 编解码器；旧固定版本没有，选择双包时明确失败。两包在写出前核对同一份清单和 37 个源文件；更老宿主的 `plugin/` 不变。
- `plugin-update.js` 只在宿主有 `ctx.packages.readPackage` 且有匹配的 `format2` 描述时请求 ZIP。顶层 JSON 和 ZIP 各有独立文件名、长度、SHA-256；共用 ID、版本、API。流式限制元数据 16 KiB、单包 10 MiB。继续通过既有安装入口并在异步验包后复查测量、关断和安装能力。验包失败不尝试另一包；哈希不代替来源信任。直接文本上传仍只接受原 JSON。
- 固定 Core 全套 520/520（受限网卡枚举仅用测试回环元数据）；新增 4 组路由、限额、失败、权限回归，既有三个测试的模拟响应改为实际可读流。显式以 DKDS 本地候选树 `dec6b560` 执行 `node tests/verify-plugin-format2.cjs`：确定性重打，桌面文件读取、双格式规范化、坏摘要/重算外层校验的坏包/错格式/错身份拒绝。该脚本止于安装交接，不把测试替身计为实装。
- 另在 Linux Electron 43.4.0 隔离进程，用本地频道响应、临时目录、仅测试版本 `0.8.196–198` 和真实 4200 模块复验。原 a481 源码配旧 pin 只收 JSON；候选 Core 的文件选择及插件管理手动、MCP 更新可收 ZIP，重启只保留一个生效版本，合成工程插件切片回读一致。拒绝声明冲突、包内版本不符、坏摘要、重算外层摘要的损坏、格式冒用、途中断流及离线，原覆盖包不变。内置覆盖安装保留原弹窗，未新增外部插件的 JavaScript 信任说明。
- 仅代码与离线验证。未改发布版本、固定依赖、频道、自动更新工作流或默认界面。旧签名应用不会因插件升级而获得原生 ZIP 读取能力；Android/LAN、正式签名应用安装、热更新、真实仪器均未验证，不切正式默认格式。可独立回退本组源码、说明和测试；保留已发布 JSON 与工程命名空间。

## 2026-12-15 · R-20261215-001：固定支持双读与移动选包的 DKDS main（§8）

- DKTS 基线 `dc7c8577`。用 `node tools/dkds-source.cjs update` 验证上游 main 可达性，`tools/dkds-pin.json` 从 `da990245` 指向 `9d5e3c7c`，内容摘要 `393c4865…`。桌面和移动暂存均核对固定源码；不改应用、插件、API 版本或默认界面。
- 原交付检查把宿主读包器里的 Electron 调用算成插件调用，单测失败。仅将 `tests/test-dkds-native-plugin.cjs` 的直接桥接与 iframe 禁令改为逐一检查清单内全部 35 个脚本。逐文件负控 35/35 被拒；Node 24 离线 520/520（受限环境只提供回环网卡元数据），两项独立 handoff 均通过。宿主测试旧桩停用时仍记录缺少 `ctx.events.emit` 的非致命告警。
- Windows 未签名开发目录的 ASAR 与 Android web 资源中，4200 的 37 个文件和清单逐一核对。Linux Electron 43.4.0 首轮高并发时，旧宿主多读一次更新清单，严格请求序列失败；未放宽断言，拆开并发后重跑 17 个进程通过，包括原 JSON、同 ID ZIP 选择、更新、重开和 7 种失败保护。Chromium 加模拟 RN 文件授权验证原 JSON 和 ZIP 选包；迟到确认被拒，保留先完成的新版本和原工程设置。0.8.194、0.8.196–198 只作夹具。
- 首轮同源页面对照：4200 60 个状态、上游共振 11 个宽度的布局/状态记录一致，但整图逐像素仅 50/60、3/11 相同，不作像素或实机验收。未运行 Windows 安装程序、Android APK、系统文件选择或真实仪器；未切换线上频道、签名或发版。

## 2026-12-15 · R-20261214-003 · §6.3 扫描段与时序 −/+ 布局

- DKTS `baad420e` / Core `9d5e3c7c`。两套段操作共用 `panel-controls.js` 的 Action 入口和现有 Layout Unit；保留容器间距、禁用状态及垂直居中。第一版被计算样式对照拦截，未采用；宿主测试只登记三个精确参数组合。
- 离线全套 523/523，独立插件、宿主检查及 37 文件 JSON / ZIP 回读通过。两轮各 60/60 结构状态及 35/35 交互状态相同；整图存在像素差异，见 [局部迁移记录](unit-coverage-report.md)。未改 Core、pin、版本、发布或更新通道，未连接仪器。

## 2026-12-15 · R-20261214-003 · §11.2 同流程复制已保存测试

- DKTS `854f0a47` / Core `9d5e3c7c`。原先单测试与整流程各复制 17 个模板，有 14/34 份副本丢失预设，其中 6 份还丢失应力设置。仅在现有复制白名单保留预设与规范化应力输入。修复后 34/34 保真；原模板快照与导入路径 34/34 和父版本相同。
- `dkts.page_clone` 复用原工作区保存、命令审计与撤销；只读 Agent 和资源入口不能写。只从指定页在同流程下复制一项配置，未授予运行权限，不另存实测数据。详见 [调用与边界](4200-OFFLINE-CREATION.md)。
- 离线全套 526/526，插件与宿主独立检查、37 文件 JSON / ZIP 回读通过。隔离 Chromium 1591×900 MCP、940×627 Kernel 各验证一次并发胜出、独立撤销与同 ID 重做、切片重开、原始表不变、草稿拒写及 BTI 菜单复制。另有固定宿主毫秒并列时全局撤销工程优先的已知限制；表与副本相隔 1 毫秒验证，不更改 Core。未发版、未连接仪器，非实机验收。

## 2026-12-15 · R-20261214-003 · §11.2 重命名已保存的测试

- DKTS `64fb43e8` / Core `9d5e3c7c`。新增 [`dkts.page_rename`](4200-OFFLINE-CREATION.md)，沿用已认证的写操作、工作区版本校验与单步撤销。提交前要求变化只限该页名称：既不换页、换 ID 或改配置，也不重标原始表。现有新建和复制仍拒绝新 ID 误占已采集的记录。
- 17 种模板、128 页容量边界、只读 Agent 拒写及离线全套 528/528 通过。隔离 Chromium MCP / Kernel 各复核并发只成功一次、旧版本拒绝、渲染故障回滚、原表不变、菜单取消与确认、撤销重做。通过原 Web 适配器保存并重开含合成表的完整工程，文件句柄只存在于用例内存中。非真实设备、磁盘或已安装客户端验收；未发版。

## 2026-12-15 · R-20261214-003 · §11.2 测试与流程编号的字符边界

- DKTS `727b2f10` / Core `9d5e3c7c`。原编号函数为 ` (2)` 等后缀腾位置时可能只留下半个 UTF-16 代理对。仅当截点位于一对代理项中间时再退一格；仍按 64 个 UTF-16 单元限制，沿用原有重名避让。未批改历史名称，也不声称对所有组合字形分簇。
- 原测试页及流程在编号 2、10、100 均可复现。修复后专项 18/18、全套 530/530。40,320 个边界输入中原有 39,680 个完整结果不变，另 640 个截断错误被纠正。隔离 Chromium 两入口验证：先占用编号 2，再复制含补充字符的长名称，正确让到 3；原名、撤销重做与内存工程保存重开通过。无仪器或发行变更。

## 2026-12-15 · R-20261214-003 · §11.2 离线调整同一流程中一项测试的顺序

- DKTS `18486009` / Core `9d5e3c7c`。新增 `dkts.routine_reorder`，以当前工程与修订版本、同流程的测试 ID 和锚点 ID 表达前移或后移，复用菜单原有排序模型、工作区保存和撤销。只改变日后单独启动该流程时的测试顺序，不运行、不授权、不绕过硬件预检。拒绝跨流程、空操作或夹带修改。没有改动界面、设备协议、发行或 Core 固定版本。
- 原版新增断言 3 项失败；候选专项 20/20、全套 532/532。独立模型对照覆盖 17 种模板：1,020 种相对位置中 928 次与菜单及独立顺序一致（含 46 次移至末尾）、92 次无变化被拒；另 54 次跨流程被拒。
- 隔离 Chromium 桌面 MCP 和触摸 Agent：同版本并发只提交一次，工作区单步撤销/重做，当前选择、旧合成表及其关联、循环与其他配置不变。原 Web 适配器二次保存、重开内存工程后顺序与树一致。未完成的输入和手动排序草稿受保护；手动取消、应用及其撤销重做通过。未连接仪器或外部服务；不代表实机验收。

## 2026-12-15 · R-20261214-003 · §6.3 扫描段与时序按钮垂直居中

- DKTS `18486009`。用仓库脚本在隔离副本将 DKDS 单一 pin 从 `9d5e3c7c` 更新到 `3bc77815`。只改动 4200 段操作布局及样式；新版 Unit 接管居中，旧宿主若清掉该属性再启用独立兼容样式。清单工具标注这条 E 类声明，三种精确布局参数、旧宿主及样式边界用例同步。
- 新要求在未迁移插件上 4 项失败；迁移后专项 14/14、独立干净副本全套 531/531，通过插件和宿主交接检查及 37 文件 JSON/ZIP 回读。宿主旧测试桩停用时仍出现缺少 `ctx.events.emit` 的非致命告警。
- 11 个视口 60/60 结构与状态快照一致，39/39 行操作状态一致；核对原 a481 APK 的 Web 资源另有 25/25 状态一致。保留整图差异、P–E 圆角及旧宿主行为实测，见[覆盖记录第 7 节](unit-coverage-report.md)。未连接设备、安装或发版，不等同于全插件或实机验收。

## 2026-12-15 · R-20261215-001 · §8 过渡期双包：版本不可复用与离线复验

- DKTS `bf619163` / DKDS `3bc77815`。这是发布工具的本地门禁，不是改版或部署。`plugin-2/` 的 0.8.195 快照来自 `ff53ff1b`，只有 JSON，1,486,686 字节；当前源码同号构建为 1,490,138 字节。不能直接覆盖，也不能靠另加同号 ZIP 让已装 .195 的用户发现升级。更早的 `plugin/` 仍固定 0.8.106。
- 既有 `tools/publish-plugin-channel.cjs` 可在 `--with-format2` 后传 `--previous-channel <上次可信的 plugin-2/latest.json 本地快照>`。本地输出目录已有清单也会校验；拒绝回退、复用版本换字节、撤掉已声明的 ZIP。相同内容重跑保留原记录；同号只可为原样 JSON 增补经 SDK 回读核对的 ZIP。先准备不可替换的版本文件，最后替换清单；受控失败撤回本次新增文件。新目录不带快照不能证明相对线上版本单调；工具不取网，现有工作流没有启用这两项参数。正式交付另需确认更高插件版本、可信最新快照与部署路径；本次不改工作流、版本、权限或线上文件。
- 新增 `tests/plugin-channel-immutable.test.cjs` 在旧工具上 0/3，候选 3/3；渠道、安装共 17/17。原版和候选的完整测试各有同一例网卡枚举受限；仅该 TCP 分帧用例使用本地 loopback 元信息后，候选 537/537。独立校验 `node tests/verify-plugin-format2.cjs` 通过。
- 使用发行 a481、a482 的 ASAR 和 Linux Electron 43.4 在全新临时配置中回放插件管理操作，网络用本地 Response、IPC 用受限测试桥，实际加载内置更新器、统一包读取及安装目录与重载逻辑。两个临时高版本夹具 .196、.197 均为同一 ID 的 37 文件包。a481 只取 JSON，a482 只取 ZIP；截断、404、错误摘要或身份不导致 ZIP 回退到 JSON。重开窗口后模板折叠偏好保留，重新导入合成工程的插件 settings 摘要相同；移除更新层可重载内置 .195。两版签名 APK 仅回放包内更新器与移动归一化至安装交接，均只取 JSON。未作 Windows/Android 实机安装、LAN、存储断电或仪器验收。

## 2026-12-15 · R-20261215-002 · 4200 0.8.196 双包发布准备

- 只升插件版本；官方 SDK 对同一 ID、API 1.19.0 和 37 个文件生成 JSON 与 Format 2 ZIP，保留原地址和扩展名。现有 Pages 以当前清单作版本门禁，并从 a482 Release 取回原 0.8.195 JSON、校验摘要，保留原链接。部署前复查读到的插件清单没有变化、旧宿主清单不动。插件专用派发填写 `plugin_only_sha`，必须与 main 本次提交完全相符，且上传前应用索引须与线上逐字节相同。未增加工作流、权限或整包构建。
- 回放发现：覆盖层曾生效又恢复内置版后，原先的待重启记录会阻止再次安装。现在只在 Core 发出本插件同版本已激活事件、且记录精确匹配时清空该字段。安装失败、未生效、其他版本及其余偏好不变。
- 已在隔离 Linux Electron 载入两个已发布的 ASAR，使用本地响应和受限测试桥，重放 .195 → .196 → 恢复内置 .195 → 重装 .196；a481 只取 JSON，a482 只取 ZIP，保留合成工程设置及折叠偏好。两版 APK 中的更新器回放到安装交接，均只取 JSON。未在真实 Windows 或 Android 安装；回退是移除覆盖层，不靠降低服务端版本。此记录不代表已经上线。

## 2026-12-15 · R-20261214-003 · §11.2 离线编辑已保存流程的循环次数

- 基线 DKTS `e31bc62f` / DKDS `3bc77815`。原有流程只能在自动创建时指定循环次数，后续需要手工进菜单。新增 `dkts.routine_edit`：沿用菜单设置模型和工作区写入事务，复核保存前后的工程游标、原有选择、测试顺序和配置。拒绝过期、未变化、越界、夹带、运行中、连接中、有测量授权及未确认的手工草稿。手动弹框期间避免自动写入；不改布局、测量指令、仪器授权、SDK、Core 或版本。
- 新断言先在原实现失败 3 项；新增断连后仍有授权的用例后，编辑专项 23/23。原版 538/539、候选 541/542 的同一 TCP 分帧测试因环境不允许枚举网卡而失败；仅在该测试提供 loopback 接口元信息后 542/542，套接字仍用真实回环。格式 1/2 的 SDK 本地验证均核对 37 文件，不是发布。
- 同源 Chromium 桌面 MCP 和触屏 Agent 均验证两次并发仅一次成功、工作区单步撤销重做、工程保存重开、合成历史表不变、菜单显示新值、手工草稿冲突保护、取消及确认。初版用例在重做后误用旧游标，按预期被拒；重读版本后通过。只测浏览器内的项目文件适配器和本地工具调用；没有连接真机、启动测量、做 Windows/Android 真机安装或改线上双包。单页预编译仍拒绝重复流程。

## 2026-12-15 · R-20261214-003 · §11.2 已保存流程的离线计划点数

- 基线 DKTS `a96adeb0` / DKDS `3bc77815`。新增只读、不可重放的 `dkts.offline_routine_compile`，只接受当前工程游标和流程 ID，复用单页基础直流校验与生产流程编译器。一次编译 1–32 项，保留重复因子，不展开循环；只返回每项、每轮与总计划点数。整段编译失败时可回到同一只读编译器定位问题项，不忽略不支持项、不报告局部合计。单页和合成接口仍拒绝重复流程。
- 在原实现上新增的 7 个用例先失败；加入 32 页、4096 点边界后编译与回放专项 37/37。编辑专项 23/23，含固定 Core 的只读 Agent 对话。完整测试 549/550，余一项为基线即有的网卡枚举限制；仅在该 TCP 分帧用例补回环接口元信息后 550/550。SDK 验证同一 37 文件的 JSON 和 ZIP，不更新线上版本。
- 同源 Chromium 的桌面 MCP 与触屏 Agent：DC、输出两页一次 44 点，换序后 33 + 11 点，三轮 132 点。默认流程的第 2 项时间页被明确拒绝，不报告部分点数。全程断连、空闲、未授权、无测量表。以上是合成双 SMU 的离线软件核对，不是测量、真实时长或安全保证；未验证 PMU、时间类流程、真实仪器、Windows 或 Android 安装。

## 2026-12-15 · R-20261215-002 · §8 新版发布时保留 0.8.196 的两条下载地址

- 基线 `17be31d4`。旧发布器的 `--previous-channel` 校验身份和版本，不复制旧包。用独立高版本夹具从空目录构建，确认先前仅保留的 .195、.106 不足以让缓存 .196 索引的客户端继续下载。
- 现有 Pages 作业在无令牌的读取步骤从固定 HTTPS 地址取回 .196 的两个包。发布器通过 `--retain-196-from` 核验固定文件名、长度和 SHA-256，拒绝软链接和冲突；与新包一同在清单写入前完成不可覆盖的暂存。上传前 `--check-retained` 再核对 .106、.195 和两份 .196 完整性。任一缺失、改动或下载失败都应停止，不能拿修改过的同号源码重建旧包。本项明确保留上述四份文件，不自动归档将来的所有版本。
- 从当前线上只读取得 7 份文件并与前次发布证据逐字节核对。SDK 回读 .196 JSON（1,490,559 字节）和 ZIP（1,467,722 字节）的 37 个文件相同。两项回归先在旧代码失败，候选相关测试 24/24；独立暂存检查 25 项、现有作业三段脚本本地回放 14 项通过，覆盖源文件缺失、篡改、提交中断和最终复查。完整测试 551/552，基线同一 TCP 用例无法枚举网卡；只给该用例提供回环接口元信息后 552/552。
- 未改应用或插件版本、Core 固定提交、签名或旧下载内容。高版本仅为隔离夹具，不是待发包。本项不代表已触发工作流、部署站点、安装或实机验收。

## 2026-12-15 · R-20261214-003 / R-20261215-002 · 4200 插件 0.8.197 双包候选

- 基线 DKTS `3ad7e694`，固定 DKDS `3bc77815` 不变。同步原生插件清单、入口、README 和 BUILD-INFO；相比已发布 .196，37 份包内文件只变更 `ai-workflow.js`、`panel-navigation.js`、`plugin.js`，包含已提交的流程循环编辑与离线点数预检。不变更应用版本、签名、插件 ID 或更新地址。
- SDK 重建与现有 Pages 三个步骤的离线复演生成一致的 JSON（1,498,155 字节，SHA-256 `ac138af3466e946d31a900ea60e481ae7b36b1e0703067fb4c0e1212cce71f3c`）及 ZIP（1,475,209 字节，`57b12a68741ae8a3ea319081963b0a48f06b09089f205a545c17c7594f12898a`）；.106、.195、.196 两包及 a482 应用索引原字节保留。
- 在 Linux Electron 43.4 隔离目录加载已发布 a481 / a482 ASAR，模拟更新响应与受限 IPC。由插件管理动作从内置 .195 直升或从已启用覆盖包 .196 升级，分别选 JSON / ZIP，重建窗口后激活 .197、回读工程设置、拒绝降级并卸载恢复内置 .195，4/4 通过。每条路径分别实调 MCP 工具与 Agent 内核：一次 44 点，换序后三轮 132 点，撤销重做通过；拒绝过期游标、注入配置及不支持的步骤，无授权、测量或数据产物。两个 APK 仅验证更新模块和包规范化，未安装。
- 全套原环境 551/552，唯一失败为沙箱无法枚举网卡；仅为 TCP 测试补回环网卡信息后 552/552。此处记录发布前候选，不代表已部署、已在 Windows / Android 真机安装，或已完成 4200 实测。

### 2026-12-15：§11.2/I3 流程离线预检一次收集异常页

- 基线 DKTS `aef452fc` 与 DKDS `37e7d61`。现有 `dkts.offline_routine_compile` 新增可选布尔值 `diagnoseAll`。仅按已保存的同一流程快照检出每个异常页的一项可定位问题，不绕过不支持项。旧调用的首错和成功结构不变；失败从不返回部分点数、运行时间、设备状态或票据。正常流程仍只编译一次，异常场景最多额外离线核查每个已保存测试一次（最多 32 项）。游标失效不返回旧项目的问题。未增加运行权限、写操作、界面或数据表示。
- 验证：目标 70/70；常规全量 556/557，唯一失败为云执行环境缺少系统网卡枚举的旧 TCP 环回测试；仅为该测试提供本机环回网卡夹具后 557/557。旧版 6 个新增条件均失败。实际同源 MCP JSON-RPC/Agent 隔离测试检出 4 个混合问题，正常流程仍为 44 点/轮、3 轮 132 点。原入口回放、旧游标拒绝、首错兼容、2 种尺寸 9 个 4200 画面逐像素一致，84 个 UI 资产字节一致。
- 未执行真机/安装/正式签名。局部对照只改 4200 包 37 个文件中的 `ai-workflow.js`。线上 a484 / 0.8.197 未动；发布器已实测拒绝覆盖已有 0.8.197 字节；如走插件发布需另行生成新版本。

### 2026-12-15 · R-20261215-003 · §8 保护已缓存的 4200 0.8.197 下载地址

- 基线 DKTS `dae54821`，仍固定 DKDS `37e7d61`。旧发布脚本在全新目录准备下一版时丢失 .197 两个包。现有 `core-pages.yml` 在不带令牌的步骤按固定名称读取 .196 和 .197；`tools/publish-plugin-channel.cjs` 在写入前核对大小和 SHA-256，拒绝同号异包，先写不可变资源再替换索引。上传前复核 .106、.195、.196/.197 双包。下一次跨版本若前序双包尚无固定保留规则，则停止而不丢掉缓存地址。
- 只读核对当时线上 9 个对象。原 .197 的 37 个文件重建后，JSON 1,498,155 字节（`ac138af3…`）、ZIP 1,475,209 字节（`57b12a68…`）与原索引均逐字节一致；`dae54821` 的新预检代码仍用 .197 时按预期被拒绝。原版先复现失败；通道测试 19/19、现有作业三段脚本离线演练 20 项、归档及中断恢复 27 项通过。全量原环境 558/559，仅旧 TCP 测试无法枚举网卡；只为这一项补回环网卡信息后串行 559/559。
- 将现有脚本生成的临时 .198 站点给已发布 a481/a482/a484 原桌面 ASAR 和 APK Web 更新模块回放。旧 .197 链接丢失时 4/4 拒绝写入，恢复后 4/4 可装载；下一版 6/6 正确选 JSON 或 ZIP。桌面隔离配置下 6/6 跨版本回退与再装载通过，应用索引仍为原 a484 字节。离线回放替代了网络及系统接入，不是实际安装、部署或 4200 硬件测试。未修改任何应用或插件版本、签名、固定提交、线上索引和发布权限；.198 仅为隔离测试编号。

### 2026-12-15 · R-20261215-004 · DKDS 独立窗口修复与 4200 0.8.198 本地整合

- 基线 DKTS 8da6d4c，固定 DKDS main 349929df（V3.72.39；1427 个 Git 文件，源树 SHA-256 dfddc3e5…）。不修改应用身份、正式编号、签名、更新地址或工作流。同步插件两份清单与版本说明；原 .197 不能覆盖。
- 现有 Pages 准备、发包、上传前校验段离线回放 20 项通过。模拟新包 JSON 1,499,265 字节（87289813…）和 ZIP 1,476,299 字节（08fd7363…）；相对官方 .197 共 37 文件只变更 ai-workflow.js 和 plugin.js，原 .106/.195/.196/.197、旧索引和 a484 应用索引不改。原 Windows ASAR 与 Android APK Web 模块兼容测试 32 项、桌面配置迁移回退 6 项、应用更新器 6 项通过。
- DKTS 单测 559/559：旧 TCP 测试用回环接口信息；一组被资源限制 SIGKILL 的七个测试单独通过。SDK 校验、同源预览、真实移动 WebView 源构建、Windows/Android 源码更新合同通过；精确 DKDS 移动回归 134/134，通过四项独立窗口/移动的框架专项。用双 Electron 渲染进程和原生 IPC 验证补读、重试、拒绝过期响应及保存重开。未连接仪器，未编译或签名原生安装包，未测试用户 Windows/Android 或任何线上更新切换。
- 仅给出本地候选；正式交付原生 app 仍须经过现有签名、验证、受控发布和自动更新流程，不能用只发 4200 插件代替 DKDS 修复。

### 2026-12-15 · R-20261215-005 · §8 首发与保留 4200 0.8.198 双包

- 基线 DKTS b3d7b32，DKDS 固定 349929df。0.8.198 当前仅为 a485 签名待验包的一部分，并未上线。现有 Pages 先验证前置索引，再按固定地址留档：.197→.198 不读尚未上线的 .198 地址，但新建 .198 的 JSON 与 ZIP 在写入和上传前都必须吻合已核验指纹；一旦前置索引已为 .198 或更高成对版本，重建站点必须留住当时的 .198 两个文件。旧 .106、.195、.196、.197 均保留。
- JSON 1,499,265 字节 SHA-256 87289813357b3323bd4135353e14bb51b0e4954995bef58631aec972f522b4fa，ZIP 1,476,299 字节 SHA-256 08fd7363d8b7d2431f95e38b26463a2af19cef3b81cc3da083163144aebe3c4d。暂存前拒绝同号异包或坏前置描述，上传前重新核对；不能借从 .197 跳过 .198 或用没有历史留档规则的 .199→.200 丢掉缓存。未改签名、安装包流程、应用/插件编号或自动更新地址。
- 真实现网九个只读对象保持原字节。现有 Pages 准备/暂存/上传前校验的模拟回放 21/21，覆盖 .197→.198 零次旧 .198 下载、.198 与 .199 同版字节不变、.198→.199 保留两包、前置索引篡改、缺件/坏件、降级及预期源 SHA 不匹配。全测 561/561（环境不能枚举网卡时仅为历史 TCP 用例提供隔离回环元信息）；原已发布 a484 Windows ZIP 与 Android Web JSON 更新模块回放 8/8，无实际安装、联网仪器或发布。.199/.200 均仅存在于临时测试夹具。

### 2026-12-15 · R-20261215-006 · §10 DKTS 使用 DKDS 通用表格清洗修复

- 基线 ff3d69f1。只更新 DKDS main 的框架固定提交至 671a7ef5（V3.72.39，1427 个源文件，固定摘要 4ef7b451…），不迁入或复制 4200 业务。应用 V0.3.101、4200 0.8.198、更新器、现有签名工作流和既有留档规则不变；a485 仅为旧源码 b3d7b32 的签名待验包。
- 实际同源 Linux Electron DKTS 启动并通过原 MCP 入口清洗合成表。独立 Data Center 显示批次 01、03、04，保留真实零、科学计数、原文本和单位；显式数字文本保持 0/+4.5E3/-2.0e-03。检查原表不改变、行 ID/谱系与 27,227 字节临时项目保存/重开结果一致。未连接网络、仪器、真实用户配置或项目。
- DKTS 回归 561/561（历史 TCP 用例仅提供隔离回环元信息），原 SDK/Windows-Android 更新合同、同源预览和既有留档暂存通过。预览依其原脚本使用 D3 7.9.0；真实 Electron 测试复用既有 7.9.2 资源，未改依赖。按固定哈希验证 .198 JSON/ZIP 与 a485 的原包投影逐字节相同。未分配新正式编号，未签名、发布、部署或做设备安装/真机验收。

### 2026-12-15 · R-20261215-008 · §07 桌面表格行距、§09 SDK 双包核验

- 基于 DKTS main `673d01f`，仅把 `tools/dkds-pin.json` 从 `671a7ef` 移到 DKDS main `03b6e3643c89fd23231e719ec38f19e6c9fc51e9`（3.72.39，含 `0913148c`）。源树 1,429 文件，摘要 `4f5e2eb6e728a0d55b65433f0dad6d1a3f0d8d58f83dbacb657e7c22f57dccca`，同源 staging verified。未改应用、插件版本、通道或工作流，0.8.198 JSON 和 ZIP 与原件逐字节相同。
- Linux Electron 同源主进程：软件管理 → 界面管理 · 桌面表格行距；独立数据中心实测默认 7、紧凑 4、标准 6、宽松 8、重置 7 px。合成 72 行源数据、行选中、列宽及 4200 双图历史/坐标不变。中英移动壳不显示、不应用桌面设置。另在 `0913148c` 同源预演验证排序、重启、复位及 4 份相同 CSV；最终与该预演的 desktop 全同，src 仅 SDK ZIP 和索引不同。
- 插件管理 → 导出 SDK：实取 511,179 字节，85 份 SDK/文档逐文件核验，内核列出的 58 份编写参考可检索新命令。独立运行导出包的 `verify-pair` 核对 0.8.198 两包共 37 个源文件；拒绝错误摘要、版本、长度、格式和已重算摘要的源内容差异。SDK 导出说明仍把 DKTS 0.3.101 误标为 DK Data Studio；最低版本 3.71.115 指 DKDS Core，宿主标识另行处理。
- 仓库测试 561/561（沙箱只对 TCP 测试补回环接口元数据，实际套接字不替代）。`0913148c` 预演对比原 pin 的 60 个布局状态结构全同，首轮 54 帧逐像素相同，另 6 帧共差 75 像素，不作全像素通过结论。仅源码验证，不是实体 Windows、Android、4200 或发布验收；未触发构建发布、签名或自动更新。

### 2026-12-15 · R-20261215-009 · §09 SDK 宿主和框架版本分列

- 基线 DKTS main `db6b9e94`。在 `tools/dkds-pin.json` 固定 DKDS main `5364b31a93b7210ececb2029cc9b879108c445cd`，1,429 个源文件，摘要 `7429609fcfce25c3ceabe6009a1ce5fa209cf629a3966075053564865d0c3a46`。仅在 `tools/stage-dkds-host.cjs` 覆写品牌之前取上游框架名和版本，向通用导出器提供 `sdkExportIdentity`；`tests/dkds-framework-contract.test.cjs` 用改名、改版本和旧标识夹具验证不误用宿主信息、不回写上游。
- 实测 Linux Electron 插件管理导出、Web 下载和 390/940 宽移动资产的原生保存请求，四份均为 511,899 字节、SHA-256 `41f24b9fa4de8a1296a2a94ade6b37bc03a44a91a0522fcebc9732e3a21d2d16`。清单、AI 入口和 58 份编写参考的查询明确 DK Test Studio 0.3.101、DK Data Studio 3.72.39、最低框架 3.71.115；SDK 1.51.90、API 1.19.0 不变。85 份文件逐一验源和摘要，导出工具独立核验 .196/.197/.198 双包；错误摘要、版本、长度、格式和重新计算摘要的内容错配均被拒绝。
- 与前一 pin 比较，桌面入口全部相同，src 仅有 SDK ZIP 和索引更改。合成 72 行表格的行距切换、排序、重启与重置通过，4 次 CSV 字节全同；中英移动壳不应用桌面设置，4200 双图和历史不变。.198 的 37 个源文件及 JSON/ZIP 字节不变。
- 全量测试原样运行 561/562，仅桌面 TCP 用例受沙箱 `uv_interface_addresses` 限制；仅为该用例补本地回环接口元数据后 562/562，未替换套接字。移动端只验到桥接参数和文件内容，未实测 Android 落盘、实体 Windows 或 4200。仅源码，不变更应用和插件版本、签名、待验包、发布及自动更新通道。

### 2026-12-15 · R-20261215-010 · DKDS pin 移到 3.72.40

- 基线 DKTS main `bbbb50eb`。用 `node tools/dkds-source.cjs update` 把 pin 从 DKDS main `5364b31a`（3.72.39）移到 `74f17d82a92aa8915c7fc375311a249a1a88dcff`（3.72.40），摘要 `3dd38e015f4f610dc43506f79aaca81f7558a18883b1c75da62f6dc97710c73c`。之间 4 个提交：`a3380ff8` 安卓内置插件更新启动失败恢复、`63efce77` 回滚回执交给当前插件、`ab142d50` 项目保存用户选的 PDF 引用、`74f17d82` 只升版本号。
- 仓库测试 562/562。Linux 无头 Chrome 离线预览，1440×900 与 940×627 平板宽度下直流、时间、任意波形、P-E、耐久 5 页的 ± 按钮截图与用户已认可的 0.8.197 基线逐像素相同，几何数据相同。
- 仅源码，未实测 Electron、Windows、Android 或 4200；不变更应用和插件版本、签名、待验包、发布及自动更新通道。

### 2026-12-15 · R-20261215-011 · 共振专项验收补记录

- 对比 DKDS `da990245` 与 `ab142d50`：共振检测器、特征峰/分析/数据运行时、领域适配和 `src/science` 逐字节相同；3 组合成数据 × strict/balanced/sensitive 及 raw/diff/dlog/dvdi/resistance 变换结果一致；共振、科学曲线、组图、手势、检查器、参数密度测试通过集合前后相同。
- 用户确认保留 `a3c77118`、`10c86602`、`f0fbe664`、`538177cb` 四处界面改动。仅源码和离线测试，未做浏览器手势、外观和真机验收；不改代码、版本、发布及更新通道。

### 2026-12-16 · R-20261216-001 / 002 · 共振主图及更多功能

- DKDS 3.72.41 主线 `d1fb2966`（修复 `375a1ce1`）：仅对原始键盘事件过滤按键，不再误丢菜单转发的点击。用 `dkds-source.cjs update` 同步，含 3.72.40 的窄屏布局修复。
- Chromium 合成数据：1440×900 和 940×627 菜单、1591×900 直接入口打开同一栅压分析页；特征场 CSV 逐字节相同，返回保留选峰，窄屏主图 928×222。
- DKDS check 553、test 579、mobile 134 均通过。DKTS 原环境 561/562（云端拒绝枚举网卡），仅补本机回环网卡信息后 562/562，TCP 仍用真实回环连接。
- 仅同步 DKTS 源码锁定与记录，不修改应用、插件、发布和更新通道。未在 Windows 安装版、Android 真机或 4200 上实测。

## 2026-12-16 / R-20261216-003 · §6.3 图区、树与共享布局
- DKTS `c7112abb` 至本地 `6e4897d`，DKDS `d1fb2966` pin 不变。41 个已挂载状态中双写 332→0、同值重复 1,552→0，581 次自定义几何提示保留。
- 首轮同源预览 60/60 几何和状态一致、55/60 整图相同；a484 静态资源 25/25 状态一致。具名接线修复、严格像素差和旧版自比详见 unit-coverage-report §8。
- 全量 562/565；其余 3 项受 .198 冻结指纹阻断。本地先保留原 .198 再投影新双包成功，未触碰渠道。Windows、Android、4200 实机未测；无推送、正式构建、签名或发布。

### 2026-12-16 · R-20261216-004 · 4200 插件第一阶段：冻结版 0.8.198
- 从 DKTS main `c7112abb` 与 DKDS `d1fb2966` 重新生成 JSON（1,499,265 B，87289813…）和 ZIP（1,476,299 B，08fd7363…），两包均匹配已封存指纹，通过 SDK 成对校验和宿主离线加载。
- 发布前实取 .106/.195/.196/.197，保留校验通过；应用索引与 a484 发布元数据逐字节一致。仅触发现有 Pages 插件通道，部署结果及下一阶段另验，不执行实机测试。

### 2026-12-16 · R-20261216-004 · 第二阶段：4200 Unit 迁移 0.8.201
- Pages 49722982598（`b1b0ba19`）部署后实取 .198 双包，与冻结指纹一致；.106/.195/.196/.197 及 a484 应用索引逐字节不变。跳过离线验证使用过的 .199 和 .200。
- 对照线上 .198 重演发布并保留旧文件，SDK 校验 .201 双包 37 个文件同源；专项 32/32、布局 64/64。原环境 564/565，仅补云端禁用的网卡枚举回环信息后 565/565，TCP 用真实回环。
- 本阶段沿用 Pages 插件通道，不改应用、签名流程或 DKDS 锁定。Windows、Android 及 4200 真机未测。

### 2026-12-16 · R-20261216-005 · §08 兼容包保留
- 基于 e27f1210 / DKDS d1fb2966。发布器和 Pages 在暂存前、上传前核对 .201 双包，并保留 .106、.195、.196、.197、.198；不修改插件或应用。
- 本地 567/567（云端仅适配回环接口枚举）；模拟下版、重复投影、缺件与同长破损验证。无推送、正式构建、签名、发布或实机操作。

### 2026-12-16 · R-20261216-006 · 时间扫描只读段落
- DKTS main `e27f1210` / DKDS `d1fb2966`：`panel-time.js` 在预览中仍创建共享 −/+，不传编辑回调；不改偏置、测量、样式或应用顶栏。旧 .197 和 .201 的同文件逐字节一致，均会跳过按钮。
- `test-dkds-native-host.cjs` 对 SMU 时间扫描及线性步进验证每次重绘的按钮、禁用、回调和数据；旧版首行得到空数组，修复后专项 5/5。全量 564/565（网卡枚举受限），仅补本机回环网卡信息后 565/565。
- 同源 Chromium 1919×1025、1440×900、940×627、390×844：切换按钮数 2→0→2 改为 2→2→2，段落两键禁用，回到偏置的表格截图与改前一致；模拟宿主逐次增到 64、删除回 63 及分页通过。
- 浏览器批量高速点击压力试验曾发生渲染进程退出，根因未确认；不作为实机验收。未连接仪器、操作用户安装、编译原生包、改版本、推送、签名或发布。

### 2026-12-16 · R-20261216-007 · 4200 时序表 0.8.204
- 沿用 plugin-2 双包通道，跳过离线候选 .202 和 .203。相对 .201 仅改变 panel-time.js 和内嵌版本，保留 .106、.195 及 .196/.197/.198/.201 原文件，DKDS 仍为 d1fb2966。
- 本地 567/567（云端仅适配回环网卡枚举）；原生插件、宿主和 SDK 双包同源验证通过。a484 已发布模块在隔离环境重演 .197、.201 更新、缓存回放、缺失和损坏拒绝，两端逻辑各 7 项。无真机、仪器或应用安装包变更。

## 2026-12-16 · R-20261216-008 旧 4200 工程兼容（本地待审）

- 基线：已上线的 0.8.204（DKTS `a05330ded8194dd161201da1ccab156cd677adc7`；仍使用 DKDS `d1fb2966`）。只改本仓 4200 插件和回归，包括 `model`、`measurement-runtime`、`ai-workflow`、时间参数及方案检查。保留既有 .106、.201、.204 包及发布通道，不改正式版本号。
- 原生固定偏置和偏置列表的项目字段不在读取或保存时转写为 Smutimed。参数页显示只读原时序。固定使用原有等待、事件偏移和积分；列表保留原组、每点等待及循环。老路径保留超限即停和原始采集列，免把旧的 9 点改成 10 点。新建时间、DC、保持路径仍与 .204 一致；人工修改受保护旧时间参数须新建测试，原页可另存。
- .106 的已保存 Stop（包括当年的有效默认）及 policy 2 显式 Stop 保留；旧格式的未证实 Continue 保留字段但拒绝执行，须操作员重新选保护。DC 新建默认仍是 Continue。无效／不完整、原端口映射不一致、占用 B 端、不支持的关系或超 4096 点的旧时序及含它的超额流程不执行；原项目和数据可保留。沿用原有设备身份、物理额定值和接线检查，不开放多通道列表输出。
- 验证：从真实冻结 .106 包在本机生成合成工程夹具，走 DKDS schema-v3 保存／打开／重存，保留数据和页面标识。离线对照实际 .106 与本候选的 13 个计划和一个跨页两轮流程；比较所有原生时间设置、事件、保护、读列、组、循环以及计划与清理的字节。现代 DC／时间／保持对照 .204 无变化。超限／端口／MCP 与 UI 只读验证均过。全量串行 574/574，插件/宿主检查均过。
- 没有连接真实 4200A，没有验证物理首读、Windows/Android 签名安装或生产自动更新。旧数据若已由 .201/.204 转写并覆盖原文件，新包不能从已转换字段反推出原时序；须用原备份。已发布 .201/.204 仍不可作为 DKDS 旧包自动迁移目标。本轮只留离线补丁和带独立测试身份的未签名双包，不发布、不改 SDK Core。

## 2026-12-16 · R-20261216-009 旧原生时间扫描可编辑，插件 0.8.205

- 基于已上线的 0.8.204（DKTS `a05330de`，DKDS 固定 `d1fb2966`），取代上一阶段只读参数页。打开旧时间扫描 → 编辑：在「扫描」设等待、点数、源、偏置和循环，在「目标」设各测量量、起点、间隔及点数，在「策略」设共用平均窗口和积分档。「应用旧时序」校验整份草稿并记为一次可撤销编辑，之后再保存工程。「取消修改」不改工程。
- 固定偏置保留原时钟、各事件偏移及步长。原生列表按各段点数组合，每点有独立于固定模式的稳定等待。等待为零不代表瞬时读数。两种原生模式只在单段且信号时序一致时显式切换，不自动切到 Smutimed。沿用旧超限停止和实际原始采集列。预览行保留禁用的 −/+，输出名由「目标」生成。AI/MCP 通用改写仍不得转换旧时钟。
- 旧页跨周期合计最多 4096 个原始读数；丢失必要参数、端口不符、无法确认的旧保护策略、窗口冲突和过界/数字下溢均不自动修补或启动。不能将已经覆盖保存为新时钟的工程反推回旧时序。
- 基于冻结的真实 .106 包生成合成工程；离线比较 13 组原计划、20 组编辑事务和两个浏览器回读的 7 份设置，核对编译配置、首读/间隔、原始列、清理与停止策略；DC + 列表 2 轮共 70 点。新建 DC、时间、保持测试的默认与计划和 .204 相同。Chromium 同源 1366×768 和 940×627 触摸模式验证实际编辑入口、取消、错误拒写、撤销/重做、序列化重开和列表编辑；桌面另验电流源、限压及备用电压。补齐窄宽度下等待单位显示。
- Node 串行测试 578/578，另跑原生宿主和插件测试通过（云端仅限回环网卡枚举）。SDK 验证双包 37 文件同源；a484 桌面及移动读取逻辑各 7 例，保留 .106、.195 与 .196/.197/.198/.201/.204 全部归档。旧包升级桥接用隔离宿主与模拟下载验证安装/重开/回滚，正式 DKDS 绑定须以发布后回读为准。
- 本阶段不更新 DKTS 应用或旧 /plugin/ 通道。未连接、输出或实测 4200A，不以离线编译代替硬件时序、Windows 安装或 Android 实机验收。

## 2026-12-16 · R-20261216-010 · DKTS V0.3.102 / 4200A 0.8.206，全部插件统一 ZIP

- 基线 DKTS main 7cfab6c55ab99852038ed9cb5b6b83cdd95f1577。沿用 DKDS 主线 SDK、签名身份及主程序更新入口。所有 .dkplugin 均为 Format 2（STORE ZIP），索引、工程和包内清单仍为 JSON。移除 Pages 双轨选择、历史归档回灌和 MCP 文本包，不删除历史 Release。改为复用同次构建验证过的插件包。
- 4200A 0.8.206：37 个源码文件，独立包 1,502,122 B，SHA-256 59187efc28be8d90a0fdb83e053be6679bc57db8782d7a287c4c9c46dc06fc83。桌面与 Android WebView 都通过统一的更新入口。真实 ZIP 经手动/自动四条路径送到安装边界，八个异常包被拒绝；本地 MCP 输入只传原始 ZIP 的 Base64 与版本、摘要。没有改动仪器或测量逻辑。
- DKTS 实际派生并读取 13 个内置 ZIP，逐个重新编码一致；12 个平台插件和 4200A 的 Android 资源副本与生成包逐字节一致，CRC 正常。4200A 内置清单由宿主补上空 window.scripts，故比独立包多 13 B；文件内容和规范化清单一致。
- 离线 .43 预览：106 个 Node 测试文件通过（566 个测试加 2 个独立脚本，云端仅适配回环网卡枚举）。原生插件/工作台、Android 与 Windows 更新契约、同源预览和 ZIP 专测通过。并行尝试曾触及内存限制，改为逐文件验证。用 a484 安装版及便携版的实际检查器验证了 V0.3.102 a490 的模拟更新索引，均选到原通道的正确文件；正式 a 编号由同提交 Actions 分配。
- 上述为离线结果，不等于签名或在线发布；未在用户 Windows、Android 真机或 4200A 上运行。发布及主程序索引以同提交 CI、Release 和 Pages 实际结果为准。

## 2026-12-17 · R-20261217-001 · §11 离线闭环（独立分支）

- 基线 DKTS f3a0f520，使用既有 Core c7554890（3.72.47）、4200 0.8.206 的开发树；没有修改 pin、版本、签名、正式包或更新索引。工作范围不含 Unit 或界面管理。
- `offline-routine.js` 复用 `ai-workflow.js` 的工程游标和离线编译投影，`plugin.js` 复用工作区事务；新增可撤销器件改名、删除测试设置和结构化 DC 子集编辑，模拟按保存顺序覆盖循环，显式合成分析归档。更新插件脚本清单、源码白名单和相应宿主装载测试，没有降低 SDK 校验要求。示例及边界见 [整段离线闭环](4200-OFFLINE-ROUTINE.md)。
- Node 新增 9 项通过：含 65,536 点分 512 批逐号核对，保留原始端点；只读 Agent 和间接写入拦截、内存模拟 API 中断后同请求重试、重复回调、超时、条件来源和拒绝路径。全量裸跑 576/577，仅云端系统网卡枚举 `uv_interface_addresses` 被拒；仅为原 TCP 测试提供 loopback 网卡元数据后 577/577，套接字仍为本机环回。原生插件及宿主独立脚本通过。
- 同源 Chromium 158 桌面 MCP JSON-RPC、触屏 Agent Kernel：两阶段两轮 88 → 108 点，第一组每类限流、未知、缺样与解析失败各 4，第二阶段匹配 11 个设定、9 对有效值。重试不重复写；取消与跨工程中断保留已生成前缀，保存再打开后合成行、快照、拟合预测、残差和对照结果逐值一致。旧版 async、preflight、create、rename、replay 五个浏览器脚本回归通过。
- SDK 本地 ZIP 试构建：38 个源码文件和 manifest 逐一一致，重建字节相同。仅本地验证，不能作为同版本发布物。没有向外传输数据、连接物理仪器或修改真实测量路径。未验证其他模板、云端模型/文件提取、真实 Windows/Android、实装硬件与长期运行。I1–I5 仅限明确的离线子集，不据合成数据判断科学机制。

## 2026-12-17 · R-20261217-002 · §11 设备操作与实验编排

- 继承独立离线分支。复用 `studio.workflow`、原命令和工作区事务；增加设备批注、模块缓存比对、分段读回、运行诊断。真实路径保留既有预检与停机，授权限定于已审查流程，防重复启动并区分已发命令和物理确认。非显示的原始响应分块保留，完整导出不以显示精度截断。见[设备操作](4200-OPERATIONS.md)。
- 本地开发树 0.8.206 / Core 3.72.47：Node 589/589（仅网卡枚举改用回环），原生宿主和插件脚本通过。SDK ZIP 的 38 份源码逐字节、manifest 逐字段及 CRC 一致。这是工作树验证，不是同版本发布。
- Chromium 158 桌面 MCP、触屏 Agent Kernel：合成 DC 两次 88 → 108 点，混合 SMU 时间、保持和脉冲 51 → 66 点。检查电流/时间与电流/电压的不同斜率单位、设备批注、撤销重做、工程重开、取消和切换工程后保留前缀。未调用外部模型或实机。未验收全部合法参数、其余模式的模拟、仪器关断、数据精度或原生 Windows/Android 实机。未改 Unit、版本、签名或发布索引。

## R-20261217-003 · 2026-12-17 · §07 / §11 / §12–13 同源联测

- DKTS 基线 f3a0f520，旧 Core c7554890（3.72.47）→ DKDS main 99edffdcf2006768bb5a53e9d62dcfca4f8f22a4（3.72.51）。官方 pin 更新器已校验主线祖先，下载的真实树与测试树相同，1,483 个源文件；摘要在 tools/dkds-pin.json。DKTS 0.3.104，4200 ZIP 0.8.207；构建号与签名以正式流水线为准。
- 桌面、Android WebView 资源、预览、Pages 四处逐一核对 13 个内置包中的 4200 ZIP、38 个源文件及规范化清单。修正离线预览在启动 8 秒后查询插件更新的问题。只在无安装能力的浏览器禁用；桌面及原生移动端保留安装/更新入口。正常、无效和重复 LAN 包、外部插件恢复、重装及独立窗口均在隔离的 Linux Electron 配置中验证。使用真实 ZIP 和本地字节，未进行双机网络传输。
- 数据、PDF 和图像以本地合成样本验证。SDK ZIP、原生渲染、项目重开与撤销、文档分页、Blob Worker 与中文 CMap 离线读图文均经验证。Provider 请求与下载使用可控应答，不据此宣称第三方云端能力。AI/MCP 通过实际内核、声明和返回值测试，未连接仪器或向其输出。
- 本轮没有更改 Unit。旧插件配新 Core 的 11 组尺寸/主题/触控、60 个观察点无几何/控件快照差异。新插件配新 Core 另保留各自原始版本与截图比较，不能把版本文字、动态内存及抗锯齿差异计为整窗逐像素相同。共振页 11 档对照科学数据与峰位一致。
- 验证：DKDS check 566、test 592、mobile 135、性能和 SDK/Unit 审计通过。DKTS 直接运行 588/589（环境拒绝枚举网卡），仅给网卡枚举提供测试进程专用本机回环地址后 589/589；连接、分帧与异常路径仍用真实本地 TCP。无运行时代码回退。Linux Electron、Chromium、TypeScript 与 Android Hermes 字节码已分别检查，不等同于 Windows 安装、真机触控、生产签名或线上更新。
- 复验入口：先按 tools/dkds-pin.json 获取干净 Core，运行 npm test 和插件/宿主构建；tools/build-same-source-preview.cjs 生成预览后，tests/dkts-offline-{create-browser,routine-browser,replay}.cjs 传预览根目录，tests/dkts-offline-idle-browser.cjs 与 tools/verify-4200-layout.cjs 传其 host 目录。tests/dkts-external-top-electron.cjs 接收已准备的通用 Core、旧 ZIP、新 ZIP；只用空白临时配置，不接仪器。
- 退回方式：插件管理恢复上一个外部包或清除覆盖回到内置包；应用恢复已验证的先前安装包，保留项目数据。若需再发布，使用新版本号而非覆盖同版本 ZIP。切换正式通道、签名结果和实机状态不由本条开发记录代替。

## 2026-12-17 · R-20261217-004 · 17 类离线流程、参数编辑与回放归档（4200 0.8.208）

- 基线 DKTS 15b3fba079ee54c87c759bed57ba6e0f94bb7502，DKDS 3.72.51 固定提交 99edffdcf2006768bb5a53e9d62dcfca4f8f22a4。只升级 4200 ZIP，应用 0.3.104 a492、Core 和 Unit 未改。
- 在 offline-parameters.js、offline-routine.js、ai-workflow.js 及现有项目事务中接入双栅、双栅同步、PUND、耐久、P–E、编程/擦除、任意波形、C–V、应力、BTI、HCI。旧 iv 仍可读。模型修正延后首次读出时的耐久起始边沿。C–V 在现有面板直接编辑偏压段，不再显示空白编辑器或把电容写成 Id。后台渲染不再占用应力测试首次打开的“应力”标签。
- 真实 Chromium 158 同源预览，桌面经 MCP JSON-RPC、触屏视口经 Studio Agent Kernel，17 × 2 全部通过。每端默认页分页返回 941 个字段描述（跨模板合计，含结构控制和当前不生效的字段，不代表 941 个独立参数）。逐模板改参、撤销重做、先后两次模拟、分段读数、比较、留档、保存及重开；每端合计 1,332 → 1,065 个合成位置。核验每个输出信号经 Core CSV 编解码后数值和空值一致。C–V 21 → 11 行，11 个条件相同、9 对有数值，拟合单位 F/V；仅为合成夹具。首点 1.2345678901234567 及五个细分电平有独立精度回归。C–V 双轴正反段、延迟原文 0.12345678901234567 保存重开通过。
- 原 88 → 108、51 → 66 混合示例，取消、切换、并发、65,536 点边界和旧工程读取均保留。桌面 1591×900、触屏 940×627 对照旧 iv、DC、转移和输出：8 组控件几何无变化，7 组编辑区截图完全相同，触屏 iv 仅 26 像素有差异、最大 2/255。FS-Pro 原回归未改。
- 638/638 测试通过。本地容器禁止网卡枚举；仅对 TCP 分帧测试在该系统调用失败时提供回环接口，仍使用真实 127.0.0.1 连接。插件、宿主、13 个内置 ZIP、DKDS 安装器规范化和更新器一致性测试通过。公开 .207 ZIP 的更新器与基线一致；离线使用其原更新器，桌面和移动桥的手动/自动共 4 路读取 .208 并交接给安装替身，另 8 项损坏/错版拒绝。候选 .208：39 源文件，1,660,887 字节，SHA-256 db93d5d5271884a2aaa15255829d6e3fa1ac39fa372dfcd7568770f23ced59de。
- 复核见 docs/4200-OFFLINE-ROUTINE.md、docs/4200-OFFLINE-PARAMETERS.md 和 tests/dkts-17-offline-browser.cjs。此处记录本地验证，不表示已发布、已在真实设备安装或已控制硬件；没有仪器操作、在线模型调用或新安装包签名。

## 2026-12-17 · R-20261217-005 · 顶栏 Outputs 输入框最小宽度（4200 0.8.209）

- 基线 DKTS 5ab16fa（4200 0.8.208）。只改 integrations/dkds-native/panel-dc.js：Outputs 字段通过 DKDS 3.72.52 的 Field `widthPolicy:{mode:'content',min:'10ch'}` 保留可读宽度，不写插件私有宽度 CSS，应用 0.3.104、Core 和 Unit 未改。
- 同源预览（DKDS 3.72.52 efab5b77）实测 Outputs 控件宽度：390×844 触屏 时间 25.02 → 78.84 px、保持 62.94 → 78.84 px，“Vd, Id, R” 与 “Id” 完整显示；940×627 73.84/75.84 → 78.84 px，参考行 557/557 无溢出（11ch 时 558/557，故取 10ch）；1920×1080 两页均 1003.84 px 不变。像素差只在 Outputs 区域，其余为 1–4/255 抗锯齿噪声。
- 在 DKDS 3.72.51（99edffdc）上该选项被忽略：三种宽度、两类页面的控件宽度与 0.8.208 相同，截图仅抗锯齿噪声（最大 3/255）。
- 638/638 测试通过。390 宽滑到最右时 Outputs 右边框被裁约 3 px 的旧问题在 3.72.52 下随宽度变化消失，在 3.72.51 下保持原样。
- 此处为本地验证，未发布、未在真实设备安装，没有仪器操作。

## 2026-12-17 · R-20261217-006 · 顶栏字段宽度交还 Core Field（4200 0.8.210）

- 基线 DKTS 030e93e（0.8.209）。`panel-dc.js` 新增 `legacyFieldSize`：Field 未被宿主标成内容宽度时，才给控件写 `data-dkts-legacy-field-size`；`ui-shell.css` 原来无条件作用于顶栏控件的 `field-sizing:content` 与 Outputs `min-inline-size` 只作用于该标记。盘点 C 442→439，E 18→20。
- 证据：11 视口 60 帧，在 DKDS 3.72.52 与 3.72.51 上各做前后对照及 A/A 重拍，DOM 与几何 60/60 相同，像素差只见内存读数、按钮过渡态和抗锯齿噪声。npm test 638/638；更新 dkts-plot-axis 中针对旧实现的断言。详见 docs/unit-coverage-report.md 第 9 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-007 · 字段控件填满宽度交还 Core Field（4200 0.8.211）

- 基线 DKTS 6583b5c（0.8.210）。删除 6 处对标准字段控件重复 Core 默认值的 `inline-size:100%` / `max-inline-size:none` / `min-inline-size:0` 规则（15 条声明）。策略字段那条删后 stress/BTI/HCI 三项输入变窄 5.4 px，已保留；截图流程覆盖不到的规则不改。盘点 C 439→424。
- 证据：覆盖探针 + 11 视口 60 帧，DKDS 3.72.52 与 3.72.51 前后对照，DOM 与几何 60/60 相同，像素差只见内存读数、过渡态和抗锯齿。npm test 638/638。详见 docs/unit-coverage-report.md 第 10 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-008 · 删除不起作用的 C 类声明（4200 0.8.212）

- 基线 DKTS daaf71a（0.8.211）。逐条移除探针找出 93 条在 60 个采集状态下不改变任何计算值的 C 类声明，本批删除其中 12 条（字段与标签的 `min-width:0`、几处 panel-body 的同值间距、标题 `margin:0`、标题栏 `box-sizing`、端子项说明 `white-space`）。盘点 C 424→412。
- 证据：整批删除后 11 视口 60 帧，DKDS 3.72.52 与 3.72.51 前后对照，DOM 与几何 60/60 相同，像素差只见内存读数和抗锯齿。npm test 638/638。详见 docs/unit-coverage-report.md 第 11 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-017 · 第 12 批：扫描轴标题、SMU 脉冲 Limits 正文和编辑器字段改由 Core 写出（4200 0.8.221）

- 基线 DKTS 4ace74b（0.8.220）。逐条在 DKDS 3.72.36 上核对第 11 批留下的候选，能迁的三组共 5 条声明：
  - 扫描轴标题 `display:flex;align-items:center;gap:7px`：写在 `panel.header.title` 上。3.72.36 写入时会丢掉单独的 alignItems，所以用 placeItems:'center'；在 flex 容器上 justify-items 不起作用，效果和 align-items:center 相同。
  - SMU 脉冲 Limits 正文的 align-items:center：它是 flex 容器，同样用 placeItems:'center'，由 `renderDcLimitTable` 新增的 `bodyGeometry` 参数只在脉冲页传入；DC 页的 Limits 是 grid，不传。display 和 flex-wrap 与窄屏规则共用，留在 CSS。
  - 编辑器字段 `.dkts-page-editor .dkts-native-field{align-content:start}`：`numberField`、`fsproField` 两个帮助函数在宿主位于页面编辑器内时写出；端子列的显示字段（不经这两个函数）单独写。
- 过程中发现的问题：第一次截图逐像素相同，但逐个元素比计算样式时发现直流端子列 6 个字段没有 align-content。原因是 Core 对同一节点的第二次 Layout 写入会替换第一次：端子“参考”字段（position）和脉冲 Limits 字段（flex:1）的第二次写入把 align-content 去掉了，显示字段则从未写过。三处补上后，60 帧里每个元素的计算样式与改前相同，只多了两个 flex 容器上不起作用的 justify-items:center。
- 补查前几批：用同样的逐元素计算样式对照 0.8.209（远程 main）和本批，发现第 9 批把扫描段 × 按钮的 display:grid、place-items:center 写到了 Action 的外壳上，而不是按钮本身（非 direct 的 Action 返回的 `element` 是外壳）。按钮本身由 Core 的按钮样式居中（flex、居中），外观一直相同。本批去掉这次写入，外壳回到 Core 原样。其余差异只有隐藏状态下图标的指定宽度（16px→auto，显示时由 flex:0 0 16px 给出同样 16px）和两个 flex 容器上不起作用的 justify-items。
- 不迁：SMU 脉冲时间字段和端子列字段的 align-items（它们是 grid，placeItems 会把列也居中）；PMU 设置标签行子元素 flex（站点分散）。
- 测试：新增断言不再在 × 按钮的 Action 外壳上写 Layout；第 9 批那条“扫描轴标题留在 CSS”的断言改为锁定 Core 写法；第 11 批两条匹配放宽为允许同一对象里还有 alignContent；新增一条锁定第 12 批。
- 盘点 C 298→293，A 176，D 1175，E 22；调用 A 297→298；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51、3.72.36 各 60 帧前后对照，控件位置、尺寸、颜色、样式摘要全部相同，差异只在 Unit 元数据；像素差只有状态栏内存读数、≤4/255 抗锯齿和关抽屉帧里图表工具条的显示时机。另加逐元素计算样式对照（21 项布局属性），三个版本结果一致。npm test 643/643（3.72.52、3.72.51 两个源）。详见 docs/unit-coverage-report.md 第 20 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-016 · 第 11 批：DC 面板内边距、脉冲限值字段和端子“参考”改由 Core 写出（4200 0.8.220）

- 基线 DKTS e6c09c9（0.8.219）。处理第 10 批跳过的无冲突候选里目标节点能拿到公开句柄的三组，共 5 条声明：
  - `:is(.dkts-dc-bottom,.dkts-dc-target,.dkts-dc-strategy) :dkds(panel-body){padding:8px 10px}`：这条规则命中的每个面板都改为在 `dcPanel` 的 `bodyGeometry` 里写 padding:'8px 10px'（Limits、Page Var、关联规格、公式、绘图、Quote Var、测量策略、应力偏置、测量时刻、SMU 脉冲设置）；`renderVariablesPanel` 增加 `bodyGeometry` 参数，只有 DC 页传入，设置页的 Page Var 不变。
  - SMU 脉冲 Limits 行的字段 flex:1：写在 `scalarField` 返回的 `element` 上。
  - 端子列里的“参考”选择框：字段 position:relative、标签行 position:absolute、选择框 grid-column:1/-1。`dcSelect` 在宿主是 `.dkts-dc-terminal-id` 时由新函数 `terminalReference` 写出这三项；inset、margin、grid-row、text-indent 等其余声明不在 Core 取值表或有冲突，留在 CSS。
- 第一次截图在 940 宽的应力、BTI、HCI 三页发现“应力偏置”“测量时刻”两个面板的内边距没了：它们也带 `dkts-dc-strategy` 类，但第一次没列进去。补上后重截，三页与改前逐像素相同。
- 不迁：PMU 设置标签行子元素的 flex（站点分散在多处字段帮助函数）；`.dkts-page-editor .dkts-native-field` 的 align-content（同时命中字段和控件）；带 align-items 的 3 条（DKDS 3.72.36 写入时会丢掉）。
- 测试：inventory 测试新增一条锁定第 11 批，第 10 批那条对 `bodyGeometry` 的匹配放宽为允许同一对象里还有 padding。
- 盘点 C 303→298，A 176，D 1175，E 22；调用 A 294→297；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51、3.72.36 各 60 帧前后对照，控件位置、尺寸、颜色、样式摘要全部相同，差异只在 Unit 元数据。像素差为状态栏内存读数、最大色差 7/255 的抗锯齿，以及图表工具条的显示时机（关抽屉帧和 3.72.36 首页，工具条在一边出现、另一边没出现，和本批改动无关）。npm test 642/642（3.72.52、3.72.51 两个源）。详见 docs/unit-coverage-report.md 第 19 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-015 · 第 10 批：再用 Core 公开的 Layout 几何参数替代 9 条插件 CSS（4200 0.8.219）

- 基线 DKTS e7c0101（0.8.218）。按第 9 批同样的方法，对剩下 50 条无条件、取值在 Core `ACCEPTED_LAYOUT_GEOMETRY_VALUES` 内的 C 类候选重新编号，逐条查同一元素、同一属性族在任何条件下有没有别的插件规则。
- 迁移的 9 条（目标节点都来自公开句柄）：
  - 编辑器标签栏：flex:0 0 auto、width:auto，改写在 `units.tabs.create` 返回的 `element` 上。
  - DC 的 Limits、Plot、Quote Var、Associate Spec 面板正文：align-content:start，改用 `dcPanel` 的 `bodyGeometry`（display:grid 和 gap 有窄屏规则冲突，留在 CSS）。
  - 项目端口选择框：flex:none，改写在字段句柄的 `control` 上。
  - SMU 脉冲设置的导通时间、关断等待：标签行 flex:none 与不换行，标签不换行，输入框 flex:1，改写在字段句柄的 `labelRow`、`label`、`control` 上（标签行 margin:0 与另一条规则冲突，留在 CSS）。
  - 耐久测试的四个参数面板：align-content:start，改写在面板里的 Layout 节点上。
  - 模板图标：display:inline-block，作为 `units.layout.create` 的 geometry；导航列表项的图标位没有公开句柄，这一条单独留在 CSS。
- 不迁：值里带 align-items 的（DKDS 3.72.36 写入时会丢掉）；直流端子名那组 position/grid-column（字段来自显示字段，要逐个状态核对）；`.dkts-page-editor .dkts-native-field` 的 align-content（同时命中输入框和选择框，站点太多）；`.dkts-dc-bottom` 下所有面板正文的 padding（覆盖共享面板，范围太大）。
- 测试：test-dkds-native-host 登记模板图标的 Layout geometry（只允许 identity + display:inline-block）；inventory 测试新增一条锁定第 10 批。
- 盘点 C 312→303，A 176，D 1175（拆出图标位那条），E 22；调用 A 285→294；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51、3.72.36 各 60 帧前后对照，控件位置、尺寸、颜色、样式摘要全部相同，差异只在 Unit 元数据（多出的 layout 角色和 identity 配方）。像素差为状态栏内存读数、最大色差 7/255 的抗锯齿，以及 3.72.36 上 940×627 关抽屉帧图表工具条的显示时机（第 9 批已核对）。npm test 641/641（3.72.52、3.72.51 两个源）。详见 docs/unit-coverage-report.md 第 18 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-014 · 用 Core 公开的 Layout 几何参数替代 14 条插件 CSS（4200 0.8.218）

- 基线 DKTS c5b55c7（0.8.217）。第 8 批之后仍生效的 158 条 C 类声明里，64 条无条件、不在伪元素上，且取值在 Core `ACCEPTED_LAYOUT_GEOMETRY_VALUES` 允许范围内。这些值通过已公开的 `units.layout.apply(node,{variant:'identity',geometry})` 就能由 Core StyleGate 写出。该 API、取值表和断点在 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 中相同，不需要改 DKDS。
- 逐条检查同一元素、同一属性族在任何条件下是否还有别的插件规则：约 40 条没有。其中目标节点能从公开句柄拿到的先迁移（Panel 的 `header.element/title/actions`、`body`，Action 的 `element`）：
  - 扫描轴面板：标题栏两端对齐、操作区右对齐、正文 padding 0。
  - 输入设置面板正文：纵向 flex、8px 间距（padding 保留在 CSS）。
  - DC/Pulse 输入设置面板：正文 grid、标题栏 position:relative（`dcPanel` 增加 `bodyGeometry`、`headerGeometry` 选项）。
  - 扫描段与时间段的 −/+ 按钮、PMU 第二端子按钮：place-items:center。
  - 工作区项目、模板库和图形标题的操作区：align-self:center、margin 0。
- 扫描轴标题（flex、居中对齐、7px 间距）试迁后在 DKDS 3.72.36 上“内层扫描”小字下移约 2px：该版本的 Layout 在写入时丢掉显式 align-items。这一条改回 CSS，并加测试锁住。
- 有冲突的声明（例如窄屏时隐藏又恢复的标签、窄屏改 display 或 gap 的规则）留在 CSS；其余需要 Core 提供可选 Unit 变体后才能迁移。
- `apply` 只给已有节点加 Layout 装饰（`data-dkds-unit-layout-decorator`），不替换节点原有模板。截图 JSON 的差异只有这一点：Unit 清单里 layout-v2/identity 增加，按钮多一个 layout 角色，标题栏按钮最近的 Layout 配方变为 identity；位置、尺寸、颜色和样式摘要 60/60 相同。
- 盘点 C 326→312，A 176，D 1176，E 22；调用 A 275→285；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51、3.72.36 各 60 帧前后对照，控件位置、尺寸、颜色、样式摘要全部相同，差异只在 Unit 元数据。像素差为状态栏内存读数、最大色差 4/255 的抗锯齿，以及 940×627 关抽屉帧里图表工具条的显示时机（加一次页面读取再截图，新旧两版逐像素相同）。npm test 640/640（3.72.52、3.72.51 两个源）。详见 docs/unit-coverage-report.md 第 17 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-013 · 容器查询里的 C 类声明逐条核对条件，删除 2 条被 Core 无条件盖住的声明（4200 0.8.217）

- 基线 DKTS 4a07752（0.8.216）。第 7 批的探测工具判断不了容器查询和媒体查询是否成立，这类声明当时一律保留。本批给探测工具加了条件检测：在声明所在的条件规则里插一条探测声明，只统计条件真正成立的元素。
- 在 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 上各跑 60 帧，五个版本结果相同。条件规则里的 54 条 C 类声明：17 条截图里没有覆盖到的元素，13 条在全部采集状态下条件都不成立，18 条生效，6 条条件成立时被 Core 盖住。
- 6 条里能找到 Core 无条件生效规则的 2 条删除：
  - 窄屏（≤620px）编辑器标签栏 `.dkts-tab-bar{padding-inline:0}`：Core `tabs-v2` 紧凑变体的 `padding-inline:3px` 在任何宽度都赢。
  - DC 页宽度 ≥600px 时时间设置网格里输入框的 `inline-size:100%`：Core `.dkds-field-control{inline-size:100%}` 本来就给了同样的值；同一规则的 `field-sizing:content` 保留。
- 另外 4 条（定位、最小宽度、列间距、一处宽度）找不到 Core 的胜出规则，无法证明 Core 已经是同一效果的 owner，按 §6.3 保留。
- 盘点 C 328→326，A 176，D 1176，E 22；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51 各 60 帧前后对照，DOM 与几何 60/60 相同；像素差为状态栏内存读数和最大色差 4/255 的抗锯齿。npm test 639/639（两个源）。详见 docs/unit-coverage-report.md 第 16 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-012 · 旧宿主兼容补偿改为能力探测，删除在整个支持范围都不生效的声明（4200 0.8.216）

- 基线 DKTS 72f4d42（0.8.215）。先确定支持范围：用同一份插件对 DKDS 旧标签构建预览并启动。3.72.5 到 3.72.35 能通过清单校验（`packages` 等 requiresCore 自 3.72.5 起都认识），但激活时报 `Unknown look: radius-field`，页面起不来；3.72.36 起正常。所以实际支持范围按 3.72.36 到 3.72.52 算。3.72.4 连清单都不接受。
- 在 3.72.36、3.72.44、3.72.49、3.72.51、3.72.52 上各跑 60 帧覆盖探测，逐条看被 Core 盖住的 C 类声明：
  - PMU 端子 +/− 按钮（`.dkts-pmu-port-button`）的 `--dkds-row-glyph:8px` 和 `inline-size:20px`：只在 3.72.36 上生效。3.72.37（a09e6a41）起 Core 自己给标题栏里的行按钮定 20px 和 8px 图形。改成 E 类：`ui-shell.js` 新增 `markRowButtonSize`，按钮挂进页面后读 `--dkds-row-button-size`，读不到才写 `data-dkts-legacy-row-button="rowGlyph inlineSize"`，样式只对这个标记生效。盘点工具登记 `row-button` 槽位。
  - 同一条规则里的 `min-inline-size`、`block-size`、`min-block-size`，以及另外 22 条规则里的 41 条声明，在全部五个版本、全部采集状态下都被 Core 盖住，删除（4 条规则因此整条删掉）。
- 仍保留：`ui-page.css` 绘图工具条下拉的 `min-width:0`（工具条只在悬停时出现，截图里看不到，无法证明无效）；所有落在容器查询里的声明（探测无法判断条件是否成立）。
- 盘点 C 374→328、E 20→22、D 1177→1176、A 176；SDK 静态检查 0 项。
- 证据：DKDS 3.72.52、3.72.51 各 60 帧前后对照，DOM 与几何 60/60 相同；像素差为状态栏内存读数、最大色差 7/255 的抗锯齿和绘图工具条悬停出现的时机。3.72.36 上按钮前后都是 30×20、图形 8px，标记已写上；3.72.52 上不写标记，按钮 20×20 不变。新增测试覆盖探测逻辑和盘点分类，npm test 639/639（两个源）。详见 docs/unit-coverage-report.md 第 15 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-011 · 删除从不出现的类名样式和被覆盖的声明（4200 0.8.215）

- 基线 DKTS 8380ff3（0.8.214）。盘点 C 376→374、D 1223→1177、A 179→176：
  - 15 个标识在插件 JS 和 DKDS 运行时里都不出现（也不是动态拼出来的），相关规则整条删除，多选择器里只删那一项：`dkts-arb-sequence-actions`、`dkts-arb-step-table`、`dkts-bias-details`、`dkts-bias-step-add`、`dkts-dc-legacy-method`、`dkts-dc-range-limit-hint`、`dkts-inline-issue`、`dkts-pmu-load-reference`、`dkts-psweep-disabled-note`、`dkts-range-explanation`、`dkts-retention-checks`、`dkts-template-leaf`、`dkts-timing-footer`、`dkts-time-preview-terminal`、`data-dkts-nav-scrim`。三个分隔条类名由 `'dkts-'+id+'-handle'` 生成，保留。
  - 8 条声明被后写的无条件同选择器规则覆盖（990/620 媒体查询里的编辑区 `overflow`/`padding`、标签栏滚动；940/560 容器里的 DC 参考行和段落间距），或被 `ui-page.css` 同选择器覆盖（坐标轴选择按钮的 `justify-content`、`text-align`，页面层高于插件层）。清掉因此变空的两个条件块。
- 仍保留：多选择器规则里只有一个选择器被覆盖的声明；600px 时间工作区的 1.4fr（测试固定文本）。
- 证据：11 视口 60 帧，DKDS 3.72.52 与 3.72.51 前后对照，DOM 与几何 60/60 相同；像素差只有状态栏内存读数和最大色差 4/255 的抗锯齿。坐标轴选择弹层不在截图里，依据层级规则判断。npm test 638/638（两个源）。详见 docs/unit-coverage-report.md 第 14 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-010 · 删除被同名规则覆盖的声明和两组永不匹配的旧样式（4200 0.8.214）

- 基线 DKTS 0621e8b（0.8.213）。只删在任何状态下都不可能生效的声明，盘点 C 393→376、D 1274→1223、A 180→179：
  - 同一文件里选择器字符串相同、`@media`/`@container` 条件相同、写在后面的规则重写了同一属性：前一条里的该属性删除（约 30 条规则，整条规则只剩这些属性时整条删除）。多选择器规则只在每个选择器都被覆盖时才删。
  - `.dkts-bias-entry`（ui-shell 两条、ui-page 一条）与 `[data-dkts-icon-action]`（图标选择器列表里的一项和一条 `action-label` 规则）：插件和 DKDS 都不创建这两个标识。
  - `:is(.dkts-dc-strategy-fields,.dkts-dc-plot,.dkts-dc-target) … field-label-row{margin-bottom:3px}`：这些都在唯一的 `.dkts-page-editor` 里，同层更靠后的通用规则给出相同值。
- 保留 600px 容器里 `.dkts-time-workspace` 的 `grid-template-columns:minmax(0,1.4fr)`：它其实被后面的 1.5fr 覆盖，但 `tests/dkts-android-layout.test.cjs` 固定了这条文本；按 §13.1 不改断言，留待确认那条测试要表达的比例。
- 证据：11 视口 60 帧，DKDS 3.72.52 与 3.72.51 前后对照，DOM 与几何 60/60 相同；像素差只有状态栏内存读数、最大色差 4/255 的抗锯齿，以及绘图工具条悬停出现的时机（基线重拍也会出现）。npm test 638/638（两个源）。详见 docs/unit-coverage-report.md 第 13 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-009 · 删除永不匹配和被覆盖的 C 类声明（4200 0.8.213）

- 基线 DKTS 934baff（0.8.212）。删除三类不可能生效的声明，盘点 C 412→393、D 1293→1274：
  - `[data-dkts-iv-editor="true"]` 的全部规则：自 0.8.158（fbf9c64）起该属性只写 `false`，选择器从不匹配。
  - 顶栏端口下拉：`.dkts-terminal-field`（含 ≤620px 媒体）与 `[data-dkts-project-ports] select.dkts-terminal-field` 两条规则，宽度、伸缩和 `field-sizing` 由同层更高优先级的三类名规则给出，`min-width` 由行内样式给出。
  - 端子编号字段与 +/− 按钮：被同一插件里更强或更后的规则盖住的 `display`、`grid-template-columns`、`max-width`、`margin-inline-end`、`inset-block`、`align-items`，以及同一规则里被 `inline-size` 覆盖的 `width`。
- 证据：11 视口 60 帧，DKDS 3.72.52 与 3.72.51 前后对照，DOM 与几何 60/60 相同；像素差只见内存读数和最大色差 7/255 的抗锯齿。npm test 638/638（两个源）。详见 docs/unit-coverage-report.md 第 12 节。
- 本地验证，未发布；未在真实设备安装，无仪器操作。

## 2026-12-17 · R-20261217-018 · 第 13 批：弹出框正文改由 Core 的可选 bodyGeometry 写出（4200 0.8.222，需 DKDS 3.72.53，向下兼容）

- 剩下 293 条 C 类声明按卡住的原因分组后，弹出框正文这一组最整齐：8 种弹出框、22 条声明（display、gap、padding、align-content、overflow、flex、min-block-size），值都在已接受的 Layout 词汇里，但 Core 没有让插件声明弹出框正文布局的入口，只能用 CSS 改 `:dkds(popover-body-any)`（规范 §3.3 不允许插件改 Core 部件）。
- DKDS 3.72.53（本地提交，未推送）：`popover.create` 新增可选 `bodyGeometry`、`bodyResponsiveGeometry`。Core 在挂载和第一次定位之前，用 identity Layout 变体和同一套已接受属性、取值、断点写到正文上，并标记 `data-dkds-unit-popover-body-geometry="core"`。不传新参数的弹出框不变；`header:false` 没有独立正文，传了会报错。
- 插件：`plugin.js` 新增 `popoverWithBody(host,spec,bodyGeometry)`。新 Core 自己写正文布局；旧 Core（3.72.52 及以前）忽略新参数，正文没有标记，插件就把同样的布局写到 Core 返回的公开 `body` 句柄上，再重新定位一次。8 个创建点都改用它。
- 删除 22 条 CSS。保留两条：端口扫描弹窗标题栏的 `flex:none`（不是正文），信号选择器正文的 `padding:6px`（6px 不在已接受的 padding 值里）。`gap:0` 写成已接受的 `0px`；`min-block-size:0` 写成 `minHeight:'0'`，横排时两者相同。
- 盘点工具把 `popoverWithBody(` 当作 Core Unit 调用计数（它就是 `units.popover.create` 加公开句柄兜底），否则 8 个创建点会被错算成插件自有代码。
- 盘点 C 293→271，A 176，D 1175，E 22；调用 A 298→300（新帮助函数两行）；SDK 静态检查 0 项。
- 证据：逐个打开弹出框（流程设置、SMU 积分档、过压上限与 PMU 补偿、DC 可采集信号、图窗 X/Y、390 宽端口映射）比正文 21 项计算样式、前 60 个子元素位置和截图，DKDS 3.72.53（Core 写出）、3.72.52、3.72.51、3.72.36（插件兜底）四个版本都与改前完全相同，0 像素差。端口扫描弹窗要连上仪器才会打开，用同结构的弹窗对照：Core 写法与原 CSS 的尺寸、滚动高度、样式和截图相同，不写时正文明显变形（说明对照有效）。带标题的时序示意提示目前没有页面调用。60 帧对照（3.72.53 新路径、3.72.52 兜底路径）控件、尺寸、样式摘要全同，像素差只有内存读数、≤7/255 抗锯齿和关抽屉帧里图表工具条的显示时机。`npm test` 644/644（3.72.53、3.72.52、3.72.51 三个源），DKDS 594/594。
- 本地验证，未发布；DKDS 3.72.53 也未推送。在 DKDS 3.72.53 发布前，已发布的宿主走兜底路径，外观相同。未在真实设备安装，无仪器操作。

## 2026-12-17 / R-20261217-019 · 第 14 批：表格列标签（本地未发布）

- DKDS 3.72.54 本地候选增加可选 Field 行标签；DKTS 0.8.223 改 PMU/ARB、时序行和旧宿主能力回退，未改变正式框架 pin、采集、试验状态或导出。来源：DKTS 7d4e91ef，DKDS dev 2ddd1115。
- 新 Core 测试 595/595。DKTS 对 Core 3.72.51、3.72.52（当前 pin）、3.72.53、3.72.54 候选各 645/645；受云机网卡枚举限制的单个 TCP 测试使用回环地址元数据夹具，网络协议代码、真实本地 TCP 和断言均未改。裸 .52 为 644/645。
- 最低旧宿主 3.72.36 在当代完整 SDK 测试上：未改版 626/635，候选 627/636；9 项同名故障属于旧插件安装、更新二次守卫与 ZIP/SDK 能力，不把完整旧套件写成通过。
- 视觉及临界宽度的方法与结果见覆盖报告 §22。保留可审查的本地源码和截图；未推主线、未签名、未上线、未在用户设备安装。

## 2026-12-17 / R-20261217-020 · 第 15 批：标准 Field 控件的逻辑尺寸

- DKDS 3.72.55 / 4200 0.8.224 为本地候选。现有 \`widthPolicy\` 表示“按内容尺寸”，不用于代替逻辑填充。新增可选的 \`Field.controlInlineSize\`，按书写方向定宽或设上下限，通过 Core 样式门写出；同一 Field 可替换/复位，不改变默认控件、内容尺寸机制、密度或标签，不加观察器。
- 4200 的端口映射、直流参考块（类型、参考量和端子参考）、波形双端关系及分页下拉由 Field 写出尺寸。保留端口下拉原先实际生效的 240px 主题上限和分页下拉原先实际生效的 50px 内容下限；没有照抄这两条被其他规则覆盖的 CSS 值。PMU 条件断点、分页容器 85px、合法布局和图表不变。
- 审计 C 246→233、E 47→60、A 176 与 D 1175 不变。跟随正式 DKTS pin 的宿主没有新能力，继续使用原 CSS，只在这几类控件上命中回退；未动应用 pin、签名或更新源。
- 真实同源离线入口、文字方向和容器的测试见覆盖报告 §23。本批与第 14 批各有独立提交，未推送、未签名、未发布、未触及仪器。

## 2026-12-17 / R-20261217-021 · 第 16 批：精准容器宽度下的标准 Field

- DKDS 3.72.56 / 4200 0.8.225 本地。可选 `Field.containerFit` 用 CSS 原生查询；不用取整的 JS 测量、不加观察器、不改变父级布局。端子参考 Field 在原命名编辑区 ≤440px 采用实际 118px 收缩基宽，保留旧级联有效的 8px 普通边距。PMU 偏置 Field 按原命名表 ≤330px 和编辑区 ≥600px 独立且可重叠的条件填充；保留原先的物理/逻辑轴区别。
- Pulse 原有的两个容器名、Time 表和编辑区的原命名保留，仅附加别名；合成测试不把较近匿名尺寸误认成编辑区。公共路径外的图表、终端分区和测量安排没有移动。
- 盘点 C 233→224、E 60→69、A176、D1175 不变。旧 CSS 仅保留在真实固定框架所需的能力回退。已签主线/更新源未变，本批不签名、不发布，未接仪器。
- 两条宿主路径各 72 个边界状态和 494 次控件观察等值；同时核验旧详情切换原始保存的值和计划数组在两版一致。DKDS 完整检查 597/597，DKTS .52 和 .56 各 647/647；方法、输入和限制见覆盖报告 §24。

### 2026-12-18 · 4200 Unit 第 17 批：Field 与 Panel 的响应布局（本地）
- 参考栏 Field、直流段 Field、SMU 脉冲时序与 Limits 正文、耐久测试字段网格走可选 Core 能力。保持现有命名容器、范围选择与原始输入，复用原有主题。普通扫描字段的有效下限仍为 0px，时序字段的有效列间距仍为 4px，不引入旧 CSS 输掉级联的尺寸。
- 现有正式 Core pin、硬件、数据和发布通道未动。按能力回退，不根据版本硬编码。详见 [Unit 报告第 25 节](unit-coverage-report.md#25-2026-12-18--r-20261218-001--fieldpanel-正文及标准字段网格第-17-批本地候选)。

### 2026-12-18 · 4200 Unit 第 18 批：Panel 标题栏与正文（本地）
- 标准标题高度、块向内距、窄视口换行、inline meta 间距及标准正文盒样式交由可选 Core 部件；保留原插件的状态、布局分支及旧宿主回退。
- 只动面板展示；真实数据、采集、共振图、设备和发布未动。验收输入见 [Unit 覆盖报告](unit-coverage-report.md)。

### 2026-12-18 · 4200 Unit 第 19 批：工程树、模板库及编辑页签（本地）

- 对照 R-20261218-003 新增可选标准导航树、紧凑 Header、List 掩膜、Action 单行和 Tabs 焦点写入，未改 Tree/Tab 结构或事件、模板读写/打开、项目数据与仪器流程。保留插件动作语义、SVG、库/分隔条可见性；.52 固定宿主只命中原声明的能力回退。
- C161→122、E132→169、A176；D1176 仅多出一条域规则拆分。同一界面的选择、原始保存的参数、图表和历史勾选不是迁移目标。
- 两个真实本地同源入口、工程树滚动/展开、键盘模板与页签、窗口方向、对照图和未验证的设备范围记录于 [Unit 覆盖报告 §27](unit-coverage-report.md)。不发布。

### 2026-12-18 · 4200 Unit 第 20 批：Field 整族（本地）

- 根据 R-20261218-004，按实际 CSS 级联把通用标签、状态、尺寸、共享行及前缀覆盖交给 Field。保留 4200 端子业务布置与旧固定 Core 的原权重回退；未修改项目模型、数据保存或实验路径。
- C122→68，E169→211，D1176→1188（仅对 12 条终端域声明重新归类），A176 未动。标准能力和 54 条审计范围见 [Unit 覆盖报告 §28](unit-coverage-report.md)。
- 本地测试比较旧/新 Core 与实际 Field 的所有权和布局，并核对小数阈值、RTL、真实控件状态、原始值和 35 行计划分页。不发 Release。

### 2026-12-18 · 历史曲线与图轴内存（R-20261218-005）

- 4200 插件候选 0.8.231（基于 DKTS 0.3.107、插件 0.8.230）：历史曲线缓存最多 8 个最近组合、共 65,536 个显示点；超额的单组仍完整返回但不缓存。刷新与卸载清空缓存。重绘直接扫描现有点计算 X/Y/右 Y 的范围与 SI 前缀，不建坐标整表，不用展开参数。未改变采集、存储、显示采样、数据值或 Unit 样式。
- 离线 Node 24.24，三组独立进程。同一 32,768 行合成模板依次选择 48 种记录，共生成 349,584 个显示点。GC 后比起始值多留的 JS 堆：原版 26.85–26.86 MiB，候选 4.51–4.61 MiB。一次 65,536 点叠图回调返回时堆增量从 33.90 MiB 变为 4.45–5.15 MiB（不是峰值）；262,144 点原版均抛出 RangeError，候选三次均返回全部曲线。
- 4 个新回归覆盖缓存淘汰、重新读取、精度、双轴、对数、已设范围和大曲线。固定 DKDS 3.72.62 的全套离线测试 654/655 通过；唯一未通过的本机 TCP 回环测试在未改的 73e1472 基线同样因沙箱禁止枚举网络接口而失败。ZIP 本地构建、解包校验通过。未连接实机，未测 Windows 应用总内存，未发布。

### 2026-12-18 · Core 3.72.63 自动跟随与旧插件迁移发布门禁

- 修复 #39：当前 Core 仍只由 `tools/dkds-pin.json` 决定，最新插件仍仅走现有单 ZIP 通道。把已经上线的 .106 → .206 迁移文件的不可变来源、重建命令与固定大小和 SHA-256 校验，原样移入独立的 Pages 组合步骤。没有改动仪器、AI、Core 或签名逻辑。
- 原先的两个发布边界测试未改动，新增回归覆盖迁移源、目标文件、哈希和两个实时索引的隔离。临时副本用正式 follow 命令生成 DKTS 0.3.108 / Core 3.72.63，655/656 通过；唯一未通过项为本地沙箱禁止枚举网卡。交由原 GitHub 的完整测试和签名流程判定发布。不把这些测试计作实机验证。

### 2026-12-18 · Core 3.72.64 AI 操作提示自动跟随

- 修复 #40：仅让现有 DKTS AI 操作提示测试使用浏览器标准的 `EventTarget`、`CustomEvent` 和页面位置，兼容 Core .64 新增的窗口失焦处理及状态事件。不改变 AI、仪器、插件或签名代码。
- 原四项回归在固定 Core 3.72.63、3.72.64 各通过 4/4，保留 AI/MCP 来源、调用结果、用户调用不触发提示、访问边界、防截获输入和 Android 急停不等待动画的断言。完整测试与正式包仍交给原 Follow DKDS 签名流程，不计作实机或真实模型验证。

### 2026-12-19 · R-20261219-001 · 测试流程多选拖动与工程树同级排序

- 4200 插件 0.8.234 在 `panel-ordering.js` 复用 Core 的 `ui.sortable`。流程设置支持非连续多选、整组拖动、取消／应用、一次撤销与重做；工程树设备、流程、测试仅在同一父项排序。保留原参数、活动对象及相邻设备／流程的子项。运行、停止处理和确认窗口中拒绝提交排序。不改采集或仪器路径。
- 复核真实同源渲染入口：1280px 深色、1100px 浅色鼠标以及 390px 安卓 WebView 模式的 Chromium 触摸输入。验证半透明拖影、组数、落点、减少动画、键盘焦点、树标签拖动不触发运行，且取消无持久修改。不是实物 Android 或 Windows 安装测试。
- 完整离线回归 671/671。云机不能枚举网络接口，裸跑 670/671；相同旧版回环 TCP 测试也在同一系统调用失败。仅对测试提供回环网卡元数据后跑原断言，未更改 TCP 实现。另通过官方 SDK、实际宿主包归一化和专用窗口载入检查。
- 独立 ZIP 1,684,542 字节，SHA-256 `bc60f285f966fea1c85ed8eca951e0ef7444a6fb0616bfe0057ffe357a21eaf0`。旧版 DKDS 3.72.71、DKTS 0.3.115 的 Windows/Android 包读取器能读 0.8.233，在写入前拒绝要求 `ui.sortable` 的 0.8.234；新 Core 能读两者。另将正式签名 .115 a513 便携包的原始 app.asar 放入隔离的 Linux Electron，模拟渠道响应并实际点击安装：拒绝更新后以及重启后，内置 .233 均保持启用、活动且无错误，插件与覆盖包目录没有变化。这不是 Windows 安装实测。沿用现有程序先行的一次签名发布路线。源代码和离线测试不代表已签名／上线、用户已安装或仪器已验证。

## 2026-12-19 · R-20261219-002 · 拖动现有条目，不另画手柄

- 归因复核：.234 的六点是新增按钮，本身和布局间距占用名称空间；只将按钮透明会留下占位和额外的键盘焦点。另一条问题在输入层：旧实现主动排除了标题上的触摸，而且原有流程一旦只有一个同级项，本就没有可移动的第二个位置。把整行设为禁止触摸滚动也不合适。
- 通过上游 Core 3.72.73 的 `ui.sortable.row-surface`，4200 0.8.235 将已有的树行与其主按钮、流程设置行与其文字标签作为拖动面，沿用原来标题及复选框的键盘焦点。删去六点按钮与其四条专用布局/绘制声明；该项不保留空列或替代图标。齿轮、运行和复选框不作为拖动起点。已有状态栏及测量代码未改。流程组可整支移动，本身的子测试、参数、当前测试与循环次数均不变。
- 源码及模型：完整 DKTS Node 测试 672/672；保护运行/确认/关闭状态、外来与过期顺序、同设备/流程的移动、无额外焦点/布局元素。受限环境的网络枚举使用已有仅补回 loopback 的测试环境适配，未跳过用例。旧 .72/.116 正式程序所带的桌面及 Android ZIP 读取器在选择文件和在线固定包路径均接受 .234、拒绝 .235；新 Core 接受两者。应用先行，独立插件沿用同一份 ZIP。
- 独立真实入口：Chromium 桌面 1280 深色、1100 浅色与 367×738 触摸的 Android 模式走项目树以及真流程设置弹窗。非连续多选、按住后拖/快速滑动原生滚动、拖流程标题并保留子树、原位取消、应用、Undo/Redo、键盘焦点、受保护按钮和无跨父项均通过。在窄屏展开导航，测试名区域 76→107 CSS px，设置/运行按钮各保持 26 px。另从已签名 .116 APK 提取 Android WebView 资源，与候选同源的安卓资源独立核对；这是离线浏览器验收，不是安装包或真机/真仪器测试。

### R-20261219-003 · 工程树菜单统一与流程重命名（4200 插件 0.8.236）

- 基于正式 DKTS 0.3.117/a515 `a3feb5e5b8ca74f92c3ad95929cc65e755eb3858`、Core 3.72.73/a1213 `2e9d5d8040198de2ab0d5a94f1ade2fcf303bd4c`。原工程树 `panel-navigation.js` 只为 `page.kind==='dc'` 打开改名框，其他测试把同一菜单项路由到 `showEditor(page.id,'info')`。流程标题菜单缺少改名。统一所有测试的五项菜单和改名对话框；非 DC 编辑器原有的扫描、目标、策略之后提供「页面信息」入口，原表单、类型、循环和备注保留。不改 DC 参数编辑器和原有测量逻辑，不添加树图标。
- `model.renameTreeItem` 根据不可变 ID 只更改目标显示名；遵循流程归器件、测试归流程的同级重名规则，检查有效单行、去首尾空白、最长 64 个 UTF-16 单位。空白/过长/重名可在原输入中改正；取消、仅同名、已换工程或目标变更不写入。新名字单独记一次撤销，不切走当前条目。触摸长按不动松手打开行菜单，按住并移动仍为整行拖拽；Shift+F10/菜单键和方向键可操作。
- 全量 674/674；另测 Linux Electron 43.10.1，工程树实际右击 DC/时间/保持/脉冲的五项相同，重命名四者和未选中的流程、取消、同级重名、键盘、撤销/重做、页面信息备注均通过。通过正式保存工具栏和应用的打开流程完成真实临时工程文件写入与重开（仅系统文件选择器使用指定测试路径）；工程内子测试、顺序、当前选择、端子/参数、已有离线测试表及其原归属没有变化。390×844 上使用生成的 React Native Android WebView 资源和 Chromium 原生触摸事件验证长按松手与移动排序、菜单、工程编解码、全部上述改名操作。没有接仪器、实装 Windows、实装 Android 或运行测量。
- 仅 4200 插件由 0.8.235 升至 0.8.236；Core capability、SDK、软件版本、设备路径未改。相同源码生成 Format 2 ZIP `1,688,938 B`，SHA-256 `ccbfc6c532d47e75052496261e205bf60bd395ace7572946be61dfe61fdaa31c`；已核对现有 DKTS 0.3.117 与 DKDS 3.72.73 正式 Windows/Android 读取器（含 Android 的两种校验路径）。这是一份候选回执，不代表已经发布。正式交付通过现有主线及 Pages 的 `plugin_only_sha` 精确提交，保留应用索引和已有签名安装包。不新建分支、整包或第二条插件通道。

## 2026-12-19 · R-20261219-plot1 · 图窗 1 自动绑定（离线候选）
- 页面激活、同一流程换阶段及重新进入页面时，跟随当前测试的首图使用实际测试配方：编程 DC X 与 Outputs、脉冲 I–V、PUND I–t、任意波形 V–t、P–E／脉冲读回、Retention R–t 及选定端子的时间事件。PMU I–V 不再把脉冲电压误写成漏极电压。
- 首图自选坐标若能画出当前组则保留（包括单点或定 X）；缺失／全非有限值时才按实际已发布数据回退，且不覆盖手选设置。数据表、只看历史、比较引用及其余图窗不被改写。项目、流程、测试、运行和发布清单共同防止旧轮、异工程及未完整同步组替代本轮。
- 验证：6 项必跑的实际组件回归，在签发 .236 的同源基线上六项全部复现，候选 6/6 通过。真实 DKTS .118 / DKDS 3.72.75 的 Core 浏览器镜像加载候选 4200 插件和实际 Data Center、SVG 绘图组件，不经历史点击，两个通道自动绘出两条不同 SVG 轨迹，各三点。在结束通知早于第二份数据表就绪时，首图不显示半组。原必跑宿主门禁现也实际回放生产完成／恢复回调和 artifact 事件，不依赖手动检查。
- 仅测试专用合成表；无 KXCI 或实物输出，无 Windows/Android 安装、打包推送或插件仓库发布。未改测试执行、原始采集／写入、显示采样规则和安装／更新路径。

## 2026-12-19 · R-20261219-plot1 / R-20261219-4200-view-lod · 长记录与实时图窗（本地候选）

- 基线 DKTS 0.3.119 708e1aa9 / DKDS 3.72.77 422fb997。图窗自动选轴和本轮发布完成后主动刷新、采集期间去重绘、按视口解析归档/实时三者合并。原始数据、仪器命令、关断路径不经显示降采样；不得把原始 .236 识别成本候选。
- 归档按原始行和像素列保留端点/局部极值及正反扫方向，保留缺测，对数零值断段。图窗 CSV/复制走可绘制原始坐标对，原始文件导出不变。实时按当前运行游标读增量，区分暂读和正式数据，复验 262,144 行与 250 行追加；多窗口、工程、修订与任务被取消的结果分别隔离。
- SDK 门禁暴露无归属的定时器，已改用 Core 受控生命周期；更新打包穷举测试以覆盖声明的 Worker entry/import，不放宽源文件白名单。真线程 Node 回放（131,072 行/512px）：旧抽样同步约 67ms 且漏单点尖峰；候选同步入口约 3.82ms，后台初次精确索引加出图约 931ms、1,863 个显示点；窄窗约 76ms，36 个有效点逐行一致，原表零重读，复位 0.06ms。此为合成单机样本，不宣称冷首图加快。
- Windows 真正源入口用小样本证实 PMU 选轴、无点击完成和真正缩放。未修正的上游 Data Center 在 12,000 行测试出现约 6.5 秒主线程停顿、90,000 行测试超时：不可据此声称长记录流畅。Chrome 性能采样将主要热点指向 entity-runtime.js 的逐实体全关系重建。上游 Core 按顺序保留父子联系的修复与实际窗口验证须一起记录。无公开发布；未连接仪器。开发者复验见 [图窗验证](plot-viewport-verification.md)。
- 同轮完成上游根因修复：新实体增量登记父边；隐藏数据中心的自动图形预览延后，精确保留可见时的原始点选取。真实 Windows Chromium 90,000 行：正式基线 72 秒内未出图，完整候选桌面首图 944 ms（图内 901 px，3,266 点）、390 px 首图 881 ms（图内 250 px，885 点）；局部缩放恢复全部 35 个有效点，CSV 导出 89,999 个有效坐标对，原 90,000 行含缺测保持不变。最长心跳分别 442、430 ms；仍有瞬时卡顿，未声称完全无阻塞。窄屏的真实双指缩放通过；随后复测确认工具条按 Core 设计自动隐藏，先轻触图面唤出后即可命中。DKTS 全部默认 Node 回归配对 Core 692/692。未发布或实机安装。
- 另以同一正式源入口实测 12,000 行：首图 6.51 秒降至 590.5 ms，最长心跳从 6.51 秒降至 278.4 ms。数据中心隐藏时 0 个绘图点实体，打开后准确映射到第 12,000 行；在可见的浮动图更新源表，可解析新修订第 4 行。在同一浏览器窗口切回 4200 会连同数据中心活动隐藏该浮动宿主，不冒充跨活动可见的浮窗测试。


## 2026-12-19 · R-20261219-4200-view-lod · 精简完成时前台工作（R5 本地候选）

- 同源应用采样区分稳定会话与后台插件启动重叠。在稳定会话，大量行被来源目录复制，随后 4200 完成事件做了两轮读图刷新并整树重建。上游来源目录走已存在的元数据读口，4200 结束/补存保留导航并只用一轮结果呈现。未改 Core 主题、硬件协议、原始数据保存或新旧插件版本。
- 云端同源 90,000 行（每版 3 次）通知到首图中位 764→462 ms，此期间最大心跳间隔中位 500→209 ms；同步完成回调 271→59 ms。首次宿主后台加载叠加仍可能造成约 0.9 秒心跳间隔，不作无停顿承诺。桌面和窄屏的原始数据、尖峰、断段、重置/缩放、分组完整性保持。DKTS 692/692；来源目录回归覆盖旧实现红、新实现绿，且验原先同步源目录及权限。仍未发布，未刷写或连接真实仪器。

## 2026-12-19 · R-20261219-4200-view-lod-release · 4200 R5 独立 ZIP

- 宿主固定 DKDS 3.72.79 `c7b4c464`。签名 DKTS 0.3.120/a519 提交 [1d5381e5](https://github.com/davidkane0526/DK-Test-Studio/commit/1d5381e501bd0ffd8d774c2286094ec41d9b91a3)，附带 0.8.236；本轮不重制安装包，不改原应用更新索引。
- R5 合成回放在固定 Core 上复核桌面和 390 px 数据图，覆盖含尖峰与缺口的 90,000 行归档、放大恢复 35 个有效原始点、89,999 行图窗 CSV、5,250 行实时点及分组完整性。正常 Core 能力检查保持不变；0.8.237 ZIP 声明 `ui.scientific-plot.break-before`。旧 .77/.119 实际签名包读取器拒绝新包；真实仪器测量和物理设备安装尚未验收。

## 2026-12-19 · R-20261219-004 · 正常测量结束保留授权（未发布）

- 基线 DKTS main `a3c4ed2faa22a5902657d8b4b696530ee785ae3e` / 4200 0.8.237。原 `recordFinish` 把同意长期运行和是否有独立物理回读混作同一个条件。正常终止且关断指令已发、运行时没有锁住仪器时，保留原有效授权；非当前授权的手动正常运行不消耗次数。MCP 与 Studio 均从原输入校验入口开始每个请求。
- 原来的工程/仪器会话、流程及参数绑定、过期、预算、取消、异常关断、输出限值、并发互斥和重复请求保护不变。记录继续区分 `commands-sent` 与现场确认；未独立确认不发送 Studio 自动续跑事件，不改任何仪器指令或状态位。
- 验证：原代码在新增 MCP 回归中实际失败；候选的授权边界 11/11、真实应用测量运行时的合成适配器中 3 项针对核对，包含同一授权连续三次调用且回读记录仍为 unknown；全量 698/698（仅云环境网卡枚举采用已有测试夹具）。未接真实 4200、未安装、未推送或签发。

## 2026-12-19 · R-20261219-005 · 长期 AI 测量观察与验收（未发布）
- 基于 R-20261219-004 候选；在现有只读 dkts_status / wait 回执增加 nextRun.blocker 和 requiresPreflight。仅解释忙、断线、关断锁和授权状态；不改变 start 守卫、真实输出、接线、保护、关断或归档路径。
- 通过真实应用测量运行时和合成 4200 传输：一次 MCP 启动保存流程后，不轮询也能自行完成 30 轮、90 行并归档；第 9 行注入限流且策略为停止时，止于第 3 轮并保留 9 行。相同请求只读回执，不再次输出；故障之后的新启动被拦。
- 授权与关断锁独立可见；全量 700/700，仅既有容器网卡枚举测试夹具，无跳过。另附 docs/AI_LONG_RUN_ACCEPTANCE.md。未接实体仪器，未确认各模块可独立回读物理关断，未推送、发布或安装。

## 2026-12-19 · 4200 插件 0.8.238 发布准备

- 用户批准仅发布 4200 0.8.238，包含 R-20261219-004/005；DKTS 应用仍为 0.3.120 a519，精确 Core 固定 3.72.79。不触发安装包或更改工作流，也不覆盖现有 0.8.237。
- 本地真实正式包读取器验证 0.3.120 Setup／Portable／Android 接受候选，.119 在安装前拒绝。现有应用更新索引已用原发布器重建，逐字节一致。700 项离线回归含原测试及故障注入；未在实体仪器实测。

## 2026-12-19 · Full DKTS release packaging (R-20261219-006)

- User approved a full update. Bump application source to 0.3.121; bundle the unchanged 4200 0.8.238 from main `f167aedd`, which passed 700 offline tests and was independently published. Core remains DKDS 3.72.79. No instrument commands or plugin/runtime/signing-workflow changes.
- Actual native, signing and deployment evidence is in the same-commit unified Core release run and its PROVENANCE/SHA256 assets. Do not infer hardware acceptance; this update has not been tested on a physical 4200.

## 2026-12-19 · 0.8.239, local ongoing AI measurement prompt (R-20261219-007)

- A first actionable MCP or Studio start obtains local consent and an idempotent pending receipt; confirmation launches only the reviewed request. Long authorization retains the current project and instrument identity but removes routine, count, elapsed-time and same-instrument connection-session restrictions. No Core, app version, readback or instrument-limit changes. Simulated requests cover duplicate start, cancellation, stale consent, interlock and reconnect; real instrument not operated.

## 2026-12-19 · 0.8.240, separate normal shutdown receipts from actual interlocks

R-20261219-008. Tektronix 4200A KXCI Rev. F §5-20 (ST), §5-26 (ZE), §5-40 (DV) and §7-17 (PMU output state) distinguish standby/disable from setting voltage to zero. Existing transport and cleanup paths are unchanged. MCP now exposes actual manual-check state separately from a normal commands-sent receipt and instructs callers not to prompt for normal completions. First start reports the inline approval path. Lifecycle and synthetic runner regression; no user hardware was operated.

## 2026-12-19 · 4200 0.8.241: local standing consent, connected creation and known-device connect

R-20261219-009/010. Maintain default unlimited values and a revocable local serial-scoped permission already set by the operator. A configured install can run an eligible request without a dialog. Ordinary public installs are not silently authorized. Page/device/routine creation from existing authenticated editing commands can write the project while already connected and idle, without exercising instrument I/O. The new connect_saved command uses the existing identity-checked connection flow with no user-supplied endpoint. Existing measurement preflight, stop and interlock stay in place. Fake native workflow and integration regression only; no real instrument action.

## 2026-12-19 · DKTS 0.3.122 full packages follow DKDS 3.72.81

- The owner requested publishing the capture-window restore. Pin the exact signed three-asset Core `a09e7ee03afe1acc63e862701db6cd8c30b10bce` after both platform gates. The 4200 package rebuilt from this pin equals the existing public 0.8.241 ZIP byte-for-byte. No 4200 behavior, safety logic or signing workflow changes in this handoff. No physical-device installation or capture performed.

## 2026-12-19 · R-20261219-field-execution · T3 / T8 与 P5 指令核对

- 基线 DKTS 0.3.122 a526，GitHub main `0eeb306617896236f7e1857db3e4e164221f8a23`，4200 插件 0.8.241。只修改插件和测试文档。
- T3：显式 SMU 模式保持 SMU 参数，拒绝直接分配 PMU 或通过 RPM，启动拦截时不下发仪器指令；通用 Pulse I–V 保留原有自动路由和参数切换。旧的未注明自动路由的 SMU 配置不猜测用户意图。
- T8：编译预检、运行界面、MCP 和归档记录停止能力。4200A 的 Smutimed 运行时仍需等当期模块结束后读取数据及走原关断，不新增 AB 或削弱关断保护。记录停止请求、等待模块、读回、关断、定时模块完成标志；不把指令回执当作实测，也不承诺 2 秒。模拟 60 秒阶段保留 600 行，末点 59.917 s，单项和流程均未发普通中止 AB；流程未再开始下一项。
- P5：按 0.5 V 标准 PUND 方案离线编译，核对 PMU1-1、17 段起终点、四个波形窗口、200 MSa/s 请求。所有生成端点为 0、+0.5、−0.5 V，未修改波形、量程、保护或历史数据。没有实测当次的 exchanges.json，不能证明实测时的完整上位机指令内容或实际端子峰值成因。
- 全量离线回归 713/713（本地 TCP 帧测试沿用容器回环枚举夹具），固定 Core 的 SDK 校验及宿主激活检查通过。旧手动脚本 test-dkds-native-plugin.cjs 在本轮前后均因其写死的旧脚本清单遗漏已发布的 plot-lod.js、plot-live.js 而失败，未改此非本轮门禁。未连接 4200A、未验证真机快速中止。交付源码，不发布签名整包或插件索引。

### 4200 插件 0.8.242 发布准备

- 用户已确认推送发布 T3/T8 修复。仅提升 4200 ZIP 版本，保留 DKTS 0.3.122 a526 及 DKDS 3.72.81 pin。通过 main 原有 Pages 发布，不添加最终构建标记或改变工作流。PUND 输出与现场数据未改。

## 2026-12-20 · R-20261220-existing-data · AI 已有数据保护

- 合并已有测量数据保护，不增加关机、终端或其他系统权限。DKTS 默认启用 Core 的 Agent/MCP 既有数据保护，即使 4200 插件未加载也不会放开通用写入；4200 ZIP 要求带此契约的 Core。
- 4200 保存旧结果、追加新结果，明确列出能继续运行的命令；人工操作不变。没有连接真机。

### 2026-12-21 · R-20261221-005
双 PMU 页用共享 Unit 新增漏极 SMU 电流档；连接且核验后，按模块、前放、电压及原限流筛选固定档，默认显式 Auto。按 Keithley KXCI 用户模式先 DV 再 RG/RI，然后才允许回读和触发。保护层拦截非计划、重复或触发后的量程命令。覆盖负电流、量程/限流不匹配、仪器拒绝及取消。78 项离线回归通过；未运行物理 4200A，未更新正式插件渠道。

### 2026-12-21 · R-20261221-006
现代「时间偏置 · SMU」将 B 端接通编辑、时序预算、原生 Smutimed 模块的通道/采集列表及 Ib/Vb 实测列。全局分配而当前页未使用 B 时不驱动该端；旧原生时间扫描无变化。未修改已经支持四通道的 KULT ABI。模拟验证 D/G/B 和负偏置、读数与设定分列、未映射拒绝、正常 ZE，99 项相关测试通过。PMU 同步 G/B 的漏极 SMU 仍只有独立触发前快照，不构造同步 Id。未上 4200A，未推正式插件通道。

### 2026-12-21 · R-20261221-007
正式插件 0.8.246：删除多通道 DC 和时间列表的实机验收前置开关、执行器拦截和弹窗文案，原生正负循环不降级为逐点。保留额定范围、协议、接线和真实故障保护；仅更正 ±21 V 提示语，不改变限值。回归用例改为从正常运行入口验证一条双栅模拟列表。按用户要求不等待额外验收，实机由用户测试。

### 2026-12-21 · R-20261221-008
0.8.247：波形和分段偏置从四端实际 PMU 路由取候选，B 支持显式端口与已确认 RPM 路由；独立 SMU 卡内通道显示为破折号；同卡双通道 Outputs 跟随实际端子。未新增 SMU 波形读数与未授权仪器操作。

### 2026-12-21 · R-20261221-009
0.8.248 新增 PMU + SMU 混合测试模板，沿用独立原生阶段：单个 ARB 序列及重复全部结束、关断回收后，再用直连 D 重新加读偏置和读取真实 Id/Vd。PMU 波形与 SMU 段后数据分别归档，后者时间从主机观察到 PMU idle 起算；不声称硬件同步，延迟含回收及仪器换阶段的开销。模拟覆盖双段、数据来源和关闭失败不进入后续读数；用户可自行做实机测试。不包括平台内并行采样或 LAN 工程同步。

### 2026-12-21 · R-20261221-010
0.8.249 新增 PMU / SMU 交错扫描。同一测试/触发中按序运行单个双 PMU 段和对应的独立 SMU 读段，每点 G/B/D 独立线性变化或保持；跨零等长时序、段后关断/入读条件、实测 Id/Vd 与设定值隔离及单一交错结果表均有离线回归。保留按点 PMU 原始波形；不声称切换零延迟、SMU/PMU 共时触发、SMU 持续偏置或在同一平台并行采样。0.8.248 页面原样保留。

### 2026-12-21 · R-20261221-011
0.8.250：脉冲方案卡不再调用全量编译器；次数窗口也不生成指令，确认运行后沿用原原生编译与设备保护。编辑态检查时长、采样预算、端口、已知负载，并报告延后生成。128 点长脉冲交错编辑回归证实不调用 prepare；27 项定向离线测试通过。未改动 PMU 读数、时序或真实仪器命令。

### 2026-12-21 · R-20261221-012
0.8.251 修复普通 Pulse I–V 的主／伴随 B 端 PMU 路由和两路实测 Outputs；固定偏置、不相干的 SMU、未映射、不同卡或重复物理通道不会显示成第二路采集。离线参数补齐混合/逐点交错的实际编辑字段和范围验证，保持真实硬件匹配与执行检查。验证包括模拟 KXCI 取得带符号的 B 主／配对实测、固定偏置、原始信号与编辑模板回归及 SDK 1.19 ZIP 完整性。未在 4200A 实机运行；没有增加 PMU 同时采集时由独立 SMU 回读的能力，未将已有段后／交错采集重命名为并行。Tauri 暂停，DKTS 整包与 Core 固定版本不变。

### 2026-12-22 · R-20261222-001
0.8.252 新增「时间扫描 → 多 SMU 主从列表脉冲」。默认原生系统模式按脉冲／返回行编译一个主列表及一至两个从列表（KXCI VL/IL），全部重复压成一次 ME1；共同稳定等待 DT 不定义绝对脉宽，不承诺 ADC 或物理边沿同步。显式切换「定时时序」时才用现有 Smutimed，保留逐段时长，依序驱动及读出；切换不自动降级。已在模拟执行器验证跨零、非零返回、固定从通道、两次重复仍一次启动、无漏极时使用真实主通道时间列、不把规划电平写作实测、取消和失败后不回退且发关断；已核验已安装模块限制、重复/错配和清理逻辑。现阶段没有 4200A 实机边沿标定。保留整包 0.3.123、Core 3.72.82、SDK 1.19，未改变双 PMU/SMU 并行工作与 Tauri。

### 2026-12-22 · R-20261222-002（第一部分：归类、图标、默认值）
「PMU / SMU 联合时序」移到「时间扫描」下，与「多 SMU 主从列表脉冲」相邻；两者各有自己的线条图标，模板列表不再显示黑块。修正四处默认设置：波形期间读取的允许迟到由 0／15 ms 改为 20 ms（0 会让模块把每次读数都判为漏读；15 ms 小于一个 15.6 ms 的 Windows 计时周期）；波形比读数短、读数间隔短于一次读数、允许迟到过小时在时序页提示，不阻止执行；多 SMU 新建时只选已分配 SMU 的从通道，并给出可编译的示例电平；该测试的方案错误在离线时也显示。新增 tests/dkts-new-timing-defaults.test.cjs。漏读判断用原 PmusmuCorun.c 加模拟 keithley.h 验证；没有在 4200A 实机运行。

### 2026-12-22 · R-20261222-002（第二部分）与 R-20261222-003（一张普通时序表）
插件 0.8.260，基于 DKTS 0.3.127、插件 0.8.259、Core 3.72.89；签名插件通道未更新。两个测试改名为「PMU 脉冲 + SMU 读出」和「SMU 脉冲时序」，已存的旧名称照常识别。

两页共用一张表：步、起始（自动）、时长（含边沿）、各端电压、每步要采的信号、−/＋。扫描页不再选测量模式；表是唯一来源，波形、窗口、D 的读法都由表推出。
- PMU + SMU（model.compileSteps）：在 G 或 B 不为 0 V 的步读 D，就在该步内读（CoRun 模块，一条连续波形）；只在 0 V 步读 D，按这些步把表切成「PMU 脉冲、关输出、SMU 读 D」若干段。量程、边沿、采样率、CoRun 首读时间／间隔／次数自动计算。读数不会被移到别的步；仪器做不到时写明第几步、为什么、怎么改。固定间隔凑出的多余读数会存下并在页上说明。
- SMU：参与的端就是已分配 SMU 的端；默认用仪器定时器按填写的时长执行，步数 1–64，不再要求脉冲／返回成对，也不再要求主通道两行电平不同。没有选信号的步只保持电压。「各端同一步切换」（原生列表）保留在策略页，时长为估算。
- 输入即保存，只重画推出来的部分，光标不跳走；不能运行的 PMU + SMU 表按输入保存，但运行前重新编译，不会沿用旧波形。
- 旧工程：能完全等价表示的联合时序直接显示为表；不能的保持原指令运行，用户点「转成时序表」后才转换。旧 SMU 页保持原来的端和执行方式。
- B 未分配时，脉冲后读 D 只编译 G 一路，不发第二通道指令；脉冲中读 D 仍需要同卡两路。D 偏置在 PMU 执行前接通、执行后关断、读数时重新加载。
- AI 离线编辑改为读写这张表，不再提供推出来的波形字段。

修正：SMU 页的预览此前没有画出读数点（字段名与模型不符，旧测试用替身没有发现）；新测试改用真实模型和真实表格代码。CI 版面门禁改为检查新表的列、采集下拉框和「不出现模式选择」。其他测试的时序表本轮未改。没有 4200A 实机运行；新界面尚未在渲染页面中检查。

### 2026-12-23 · R-20261223-001（采集改用信号下拉框）
两个测试的「采集」一栏由端子按钮改为 Outputs 的同一个「可采集信号」下拉框（复用 outputsPicker）：每一步点选 Ig、Vg、Ib、Vb、Id、Vd，也可直接输入；留空表示这一步不采。步的 read 改为信号文字，与 Outputs 写法相同。页头 Outputs 改为只读汇总，SMU 页「目标」里的电流／电压选择取消，积分档移到该页。仪器对同一端总是同时测 I 和 V：脉冲后读 D 时，每一端只保存选中的列，原始回复仍保留；脉冲中读 D 时两列都保存并在页上说明。SMU 定时方式只测所选信号，但有采集的步会读全表选过的信号，页上说明。旧测试按原 Outputs 换算。CI 版面门禁增加：打开下拉框，检查不出窗口、文字完整、选中项可辨。没有 4200A 实机运行；尚未在渲染页面中检查。

### 2026-12-23 · R-20261223-002（输入设置单独成卡片）
两个测试的循环次数、采样间隔、时间单位移到表上方的「输入设置」卡片，与时间扫描的位置和名称一致；时序表卡片只留表和执行说明。设计图上的测试标题行只是图注，页面里没有。CI 版面门禁检查表的卡片里没有其他输入。时间扫描和保持特性不改。

### 2026-12-23 · R-20261223-003（0.8.261 合并到 main）
用户同意合并并发布到正式插件更新通道。改动移到 DKTS 0.3.128、Core 3.72.90 上，插件号由试用包的 0.8.260 改为 0.8.261，装过试用包的设备也能收到更新。不改程序版本，不编译 EXE/APK。真实页面检查和签名发布在本次推送后进行，结果另记。没有 4200A 实机运行。
推送后的真实页面检查（1920×1080、1639×846、940×627、390×844）改正：表头操作列被共用表头样式压没；SMU 页在 940 宽时预览挤占表格，采集列要横向滚动，现与 PMU + SMU 页同一布局；「策略」里各端输出并排；未分配的端写「未分配」；绘图区标题与导航用同一名称；测试类型列表里两个测试相邻。门禁一次列出所有尺寸的问题，并检查两端的表在 900 以上宽度无需横向滚动。
同轮再改：PMU + SMU 页「目标」「策略」的卡片没有内边距，字段贴边，已改为与其他时间测试一致并横向排列；门禁增加对这两页的检查。
发布前最后一次页面检查又发现一处：端口映射是全工程共用的，做完 PMU + SMU 测试后 G 仍在 PMU 上，SMU 脉冲时序的表和实际指令都只含 D，但运行前检查和页头 Outputs 仍按保存的 Ig 判断，页面提示「测量端子未映射到 SMU」并禁止运行。现在检查、Outputs、绘图默认信号和离线预演都按实际参与的端计算；页上写明哪一端没有分配 SMU、不参与。增加两个回归测试。
签名发布：`dkts-plugin-recovery-v0.8.261` 已由签名工作流从 `9f1b6de` 生成并发布，插件包 SHA-256 `c83eaab7…379eeb`（1,972,507 字节），与本地同源构建一致；最低 Core 3.72.87。本次提交把它加入 `lock.json`，推送后由 Pages 作为 `latest-recovery.json` 提供，0.8.259 记录保留。真实页面已按 940×627 和 1639×846 逐页看过，四个尺寸的 CI 版面门禁通过。没有 4200A 实机运行。

### 2026-12-23 · R-20261223-004（两个测试合并为「脉冲时序」，0.8.263）
「PMU 脉冲 + SMU 读出」和「SMU 脉冲时序」合并为一个「脉冲时序」。指令形式只由端口决定：
- 所用端都接 SMU：SMU 定时列表；每步须为整毫秒。
- G（可加 B）接同一张 PMU 卡，D 接 SMU：PMU 波形加 SMU 读 D；D 在脉冲中读还是脉冲后读，仍由表里的「采集」决定。
- 只用一两端且都在同一张 PMU 卡上：一条 PMU 波形，每步都能读，没有 SMU 读数的 34 ms 限制。内部模板 `pmu-steps`，不在目录里单独出现。
其余接法不运行，写明要改哪一端。换端口时表的内容原样保留；没动过的示例表换成适合新接法的示例。D 的限流在各形式之间一致。0.8.261 存的两种测试打开后归入同一测试，名称和指令不变；当时接在 PMU 上、没有参与 SMU 测试的端，其隐藏电平清零，不会变成脉冲。
自查改正：表暂时编不出指令时，旧接法留下的波形会让换端口的操作被拒绝，现在一律接受并在表下写明缺什么；接线或表不能运行时，离线预演不再画出占位波形；离线助手能读写第三种接法的表，也能复制和重命名它。增加端口来回切换（33 种接法、4 张表）的回归测试。
本机 830 项测试和宿主测试通过。没有 4200A 实机运行；合并后的页面还没有在渲染页面中检查，CI 版面门禁已改为检查三种接法。
用户看过说明和示意图后回复「推送并发布」。试用包用了 0.8.262，正式版用 0.8.263，装过试用包的设备也能收到更新。双栅同步的任意波形页（连续扫描、B = f(G)、漏极触发前快照）保持原样，不并入。不改程序版本，不编译 EXE/APK。
推送后在真实页面（1639×846、940×627）换三种接法逐一看过，改正两处：PMU 卡两路都用满时，提示原来仍建议把 B 接到同一张卡，现在按剩余通道给出能照做的建议；全接 SMU 时预览图例原为 SMU3、SMU1、SMU2，现与另两种接法一致，写成 G、B、D。另查出一处：某端改成电流源后换到 PMU 接法，会按示例或隐藏的电压加偏置，现在从 0 V 开始，换回 SMU 时恢复原来的电流源设置。CI 门禁改为等工具栏折叠稳定后再选端口，三种接法在四个尺寸下全部通过。没有 4200A 实机运行。
签名发布：`dkts-plugin-recovery-v0.8.263` 由签名工作流从 `7bf367c` 生成并发布，插件包 SHA-256 `afab7f69…265eb3`（1,993,917 字节），与本地同源构建一致；最低 Core 3.72.87。本次提交把它加入 `lock.json`，推送后由 Pages 作为 `latest-recovery.json` 提供，旧记录保留。0.8.261 存的测试已在真实页面打开核对。没有 4200A 实机运行。


## 2026-12-23 / 原生插件热更新与实际桌面交接（正式发布候选）
- 版本：DKDS Core 3.72.94 对应 DKTS V0.3.129，4200 插件 0.8.264。保留外部 main 702c8449ff1e6053c877b3dde611abaa851571db 的全部已发布修改和独立签名 0.8.263 历史。
- DKTS 精确功能候选 f1aa6c58c59db76e6b3cae2cfda08cec7602e7ab；DKDS 实际 Windows 宿主证明 6c1c1be98feb008c910dab3e97dfc57a7d1c9604。已验证实际打包宿主内签名离线替换、回滚和连续三版本同一模拟 TCP 连接交接；本地逻辑空闲预检先于原生连接保留，现有测试不会被更新中断，原始测量数据不改写。真实 4200A 未接入，未声称实机输出验收。
- 新版 UI 仅在原生签名能力存在且准确确认后显示状态；暂存不等于生效，旧宿主明确重启路径，新宿主不自动重启。SDK 1.19.0 ZIP 与 Core 3.72.87 实际桌面包解析/标准化兼容性已验证，因此独立 recovery 通道的现有最低版本策略不变。
- 发布顺序：完成同源正式签名完整应用 V0.3.129 后，使用专用 recovery 公钥校验对应 0.8.264 独立签名 ZIP/描述符；确认字节、哈希及 commit 后追加历史锁并发布索引。此候选提交不预先声称正式签名或线上发布完成。

## 2026-12-23 · R-20261223-005（端口接线一次确认、体端端口、Tauri 缩放；插件 0.8.267）
- 端口扫描面板收起的原因：Core 的下拉列表画在面板之外，用鼠标点选项被当成「点了外面」，面板随即关闭；再打开又要重新扫描。用键盘选择没有这个问题。插件的弹出面板改为自己判断点击位置，点下拉选项不再关闭，点别处和按 Esc 仍关闭。窄窗口的「映射」面板同样修好。同一处理也加进 DKDS Core 的弹出面板。
- 端口扫描面板：各 RPM 通道的 SMU 先选进草稿，不保存；点「确认接线」一起保存一次，面板留在原处。同一个 SMU 改接到另一通道时，原通道立刻变为未接。面板关闭或重新扫描后草稿还在；换了模块则作废。接线由用户确认，仪器读不到，因此确认后不再重新扫描。
- 体端 B 与 S、D、G 使用同一份端口列表，任何测试页都能选 PMU1-1、PMU1-2（此前只在任意波形和 PMU 时间扫描里能选）。直流扫描不能使用 PMU：体端接在 PMU 时写明原因并禁止运行。此前体端留在 PMU 上时，直流扫描会不提示地当作未接运行，现已改正。
- 检查：本地同源页面用模拟模块清单操作旧、新两版面板（旧版复现收起；新版连续选两路、确认保存一次、关闭重开草稿保留、点外面和 Esc 关闭），体端在直流页和 620 像素宽的映射面板各看过一次。没有连接 4200A，没有实机输出。
- 已知：本机旧检出的工作流文件是 CRLF，`mainline-release-policy` 有一项只在本机失败，仓库内容为 LF；`tests/test-dkds-native-plugin.cjs` 对 `curvesFromArtifacts` 写法的检查在本次修改前已经不符，CI 不运行该文件。

## 2026-12-23 · R-20261223-006（签名发布插件 0.8.267）
- 签名发布 `dkts-plugin-recovery-v0.8.267`，源码提交 `81287ea`；下载公开的三个文件，验签和包校验通过，主线 `lock.json` 已登记。
- 更正：`baseline-history.json` 里 0.8.267 原来登记的是本机 CRLF 检出打出的包，与 CI 的 LF 包不同（文件内容相同，只差换行）。已改为公开包的摘要；本机转为 LF 后重新打包，摘要与公开包一致。
- 没有连接 4200A 实测。

## 2026-12-23 · R-20261223-007 / 008（插件热更新、Tauri 版 MCP 启动；插件 0.8.268）
- 热更新一直推迟的原因：插件只要有一条撤销记录就拒绝更新，而撤销记录在关闭软件前不会清空；MCP 服务开着也算占用。界面只写「操作结束后重试」，没有写原因。
- 插件 0.8.268：撤销记录不再挡更新。旧页面交出前把撤销、重做记录存进本窗口的会话存储，新页面只在工程、标签、内容完全一致时取回；过大时只留最近的步骤。推迟时写明原因；「暂不支持」状态也能点「检查更新」重试；等待期间通道又出新版时，可直接换成新版。
- DKDS Tauri 分支：空闲的本机 MCP 服务不再推迟更新，更新期间的 MCP 请求明确回绝，新页面按保存的设置重新启动服务；跨电脑地址不保存，仍会推迟。检查结果新增推迟原因。
- MCP 启动失败：原生端返回的文字原因没有传到界面，只显示「启动失败：undefined」；页面加载时绑定失败会被永久缓存；端口 8766 被另一个 Studio 占用时无法启动。三处都已修复，端口被占时改用 8768–8775 并在界面显示实际地址。
- 发布：DKDS Tauri 0.1.23 第一次发布任务失败，没有发出任何包。原因是发布测试没有跟上构建脚本的写法，已改测试。
- 验证：DKTS 全量测试只有 1 条失败，是本机换行符造成的旧问题；DKDS 全量测试与改动前的失败项相同（47 条）；原生端相关测试 28 条通过；带热更新的正式配置编译检查通过。
- 未验证：没有在真实 Tauri 窗口里做过带撤销记录的热更新，没有接 4200A。Electron 版的 MCP 占用问题在 DKDS `main`，本轮未改。0.8.267 及更早版本升级到 0.8.268 时仍受旧规则限制，需要先重启软件再更新。

## 2026-12-23 · R-20261223-007（签名发布插件 0.8.268；Electron 端 MCP 占用）
- 签名发布 `dkts-plugin-recovery-v0.8.268`，源码提交 `fd8ca2d`。公开的三个文件验签和包校验通过，包摘要与 `baseline-history.json` 一致，主线 `lock.json` 已登记。
- 第一次签名任务失败：任务运行时我又推送了同一分支，发布脚本发现分支变化后停止，没有留下标签或草稿。重新触发后成功。以后签名任务运行期间不推送该分支。
- DKDS `main` `4fa767ea`：Electron 版空闲的 MCP 服务不再推迟插件更新，更新期间的 MCP 请求明确回绝。要等 DKDS 下一次正式发版、DKTS 跟随后才生效；局域网网页服务开着时仍会推迟。
- 没有连接 4200A 实测。

## 2026-12-23 · R-20261223-006 / 009（两个 Tauri 预览版发布；热更新改为手动确认、确认后不推迟）
- 已发布 `dkds-tauri-preview-v0.1.23` 和 `dkts-tauri-preview-v0.3.147`（内含插件 0.8.268、MCP 启动修复、80%–150% 界面缩放），两边更新索引都已指向新版本。
- 更正：此前写的「先重启软件再检查更新」无效。原因：主程序把随软件自动启动的局域网网页服务和 MCP 算作占用，重启后仍拒绝；Electron 版又只把已确认的新插件放在内存里，重启即丢失。用户那次失败的机器日志没有拿到，以上由源码得出。
- 新规则：主程序从不自动应用，用户确认一次后先直接切换；切换不了就走正常退出流程并自动重启到新插件。DKDS Electron 版补上确认框和「下次启动选用」；Tauri 版原本已写入磁盘，补上自动重启，并先关闭独立窗口。
- 仅保留一种不继续的情况：测量停止后仪器输出未确认关闭，软件保持打开，需要先在现场确认。
- 插件 0.8.269：手动「检查更新」不再因为正在测量或未保存内容而停住；继续一个已确认过的更新时，如果正在测量，会先问是否停止。AI／自动化安装仍要求仪器空闲。
- 验证：DKTS 全量测试除一条本机换行符旧问题外通过；DKDS `main` 和 Tauri 分支全量测试没有新增失败；Tauri 发布配置下相关原生测试 73 条通过。
- 未验证：没有在真实安装的 Electron 或 Tauri 软件里走完「切换失败 → 自动重启到新版」，没有接 4200A。插件 0.8.269 和新的主程序尚未发布。

## 2026-12-23 · R-20261223-010（发布四项；修复 DKTS 自动跟进）
- 已发布并核对：插件 0.8.269（更新通道文件与签名发布一致）、`dkts-tauri-preview-v0.3.148`、`dkds-tauri-preview-v0.1.24`、DKDS 正式版 `v3.72.95`（Windows 安装版、便携版、安卓 APK）。
- DKTS 自动跟进第一次失败：0.3.130 发布时 `README.md` 和 `BUILD-INFO.md` 仍写 0.3.129，`follow-dkds.cjs` 找不到当前版本号。已改正，并在 `tests/app-update-channel.test.cjs` 加了一条检查，防止再漏。
- 在临时工作区完整演练了跟进到 DKDS 3.72.95（DKTS 0.3.131）：全量测试除一条本机换行符旧问题外通过。
- 未验证：真实安装软件里「切换失败 → 自动重启到新版」，以及 4200A 实机。
- 修正后自动跟进成功：DKTS 正式版 `dkts-v0.3.131-a580` 已发布（Core 3.72.95，内置插件 0.8.269；Windows 安装版、便携版、安卓 APK）。

## 2026-12-24 · R-20261224-001 / 002（清理过时提示和多余说明；系统弹窗改为框架风格；插件 0.8.270）
- DKDS `main` `dfcf6317`、`feat/tauri-rust-desktop` `f79a0887`：删除「Tauri 预览，暂不提供应用内更新」等过时提示，以及只重复标签或布局的说明。保留单位、错误、不可用原因、安全提示和界面上看不到的仪器限制。
- 两个桌面版的系统确认框全部换成框架风格的独立确认窗口：更新、插件安装／更新／卸载／恢复、工程共享、设备配对。窗口由主程序管理，主页面和插件脚本不能代替用户点「确定」；取消、关闭、Esc 都算「否」。文件打开／保存仍用系统窗口。
- 插件 0.8.270：删除 DC、Pulse I–V、任意波形、接线和连接设置中重复标签的说明，以及「Tauri 只允许…」字样；仪器行为和限制的说明保留。截图工具适配按钮文字里的不可见字符。
- 验证：DKTS 全量测试 891 条，除一条本机换行符旧问题外通过；DKDS 两个分支全量测试没有新增失败；Tauri 原生测试 292 条通过。Electron 和 Tauri 的确认窗口都在本机真实运行过：脚本点击无效、回车确认、Esc 取消。DKTS 界面在桌面和平板尺寸下截图检查了 DC、Pulse I–V、耐久性页面。
- 未验证：没有在安装版里走完真实的更新、共享、配对流程；没有接 4200A。Tauri 仓库里按标记触发的界面验收脚本仍按旧系统弹窗编写，下次使用前要改。安卓外壳自身的系统提示不在本次范围。均未发布。

## 2026-12-24 · R-20261224-003（发布）
- 已发布并核对：DKDS 正式版 `v3.72.96`；DKTS 正式版 `dkts-v0.3.132-a583`（Core 3.72.96，内置插件 0.8.270）；插件 0.8.270（源码 `ae8fad8`，更新通道文件与签名发布一致）；`dkds-tauri-preview-v0.1.25`、`dkts-tauri-preview-v0.3.149`，两边更新索引已指向新版本，安装包可下载。
- DKDS Tauri 分支云端检查第一次在「数据中心独立窗口」一步 115 秒超时，没有错误信息；同一份代码重跑全部通过后才发布。原因未查明，再出现时需专门排查。
- 未验证：没有在安装版里走完真实的更新、共享、配对流程；没有接 4200A。按标记触发的 Tauri 界面验收脚本仍按旧系统弹窗编写。

## 2026-12-27 · 4200A visual audit follow-up (held plugin 0.8.275)
- Fixed the audited default SMU time preview only when in its normal home position: actual card 340 → 244 px, plot 305 → 209 px, via existing portable sizing tokens and local plot height. The timing table retains its intrinsic height; complete scientific axes and relocation actions remain available. Actual float (340 px) → home (244 px) restored correctly.
- DC GNDU now has the existing terminal identity and a compact Core Unit note: Common · Condition · Constant · Ref GND · 0 V. No disabled editor imitation; SMU input controls and underlying DC test model/program untouched.
- Built the canonical .275 SDK archive with pinned DKDS 3.72.110 (26f773861f5d60fcc98dc9d210f8a8a986cf6bcc), 2,072,642 bytes, SHA-256 d65c09fc988a935d539866c3007cee023145f8e964ab5795db44bb9463c5a301. Recorded only the new baseline-history entry; old .274 digest, public key and signed publication lock unchanged. No release/signing performed.
- Targeted 71/71 pass: DC usability, Android layout, Unit inventory (19 exact layout declarations, no ownership lint), time compliance/current/list, port remapping, immutable DKTS seal. Actual same-source browser preview opened DC and Time using ordinary library UI at 1280, 1008, 860 and 390 widths, with 0 page errors/network calls and visible axes. Ground note in desktop sizes 65 px, 0 editor controls; the two real SMU rows retain 8 and 5 enabled controls. Explicit float/restore tested at 1008.
- No real instrument, user project or user PC was used. Native Windows packaged host verification and physical measurement acceptance remain unperformed; held source only.

## 2026-12-27 / P–E 回线与耐久读取窗口（0.8.278 候选）
- 基线：DK-Test-Studio `753a6277f787997a3a05ff9740df76c84c3dfe80`，已发布插件 `0.8.277`。离线构造 49,996 行 DHM 数据；在 P 窗中加入一个有待确认状态的电流样本后，旧版仍称结果完整，Pr 从 4.975 变成 16.910 µC/cm²。连续耐久读取也会将此类点计入 R。**这是合成对照，不是用户仪器读数。**
- 按现有 KXCI 证据规则逐窗处理：保留原始值/响应/状态，不为未经核实的状态字指定物理含义。DHM 保留正常的另一支，受影响的整环 Pr/Ps 留空；单三角的共同积分中点依赖整个回线；耐久按各次读取隔离。采样窗口缺口或截断不作为完整结果。三角回线不再对每个负半周索引逐项扫描正半周。
- 离线核查：覆盖正常与异常 S、部分样本、截断/缺点、未受影响的窗口、Data Center 原始导出，及实际点击 P–E 模板后的浏览器状态行。数据仅在隔离测试宿主中生成，未访问真实设备/工程。未修改既有版本、发布签名或通道。

### 2026-12-27 · Branded application 0.3.148
- Follow exact DKDS Core 3.72.115 (eab5c879fa527343a177fae3b8773f8ae962ad52); retain the 4200 package (0.8.278, SHA-256 761f31b734699cfd76d6bd0d70466cbf065a3a8af338ddd96a0f3f5b65c1cdba). No shell/host copy or scientific raw-data format change.
- Cloud branded renderer check: Cancel/Save As/Escape, five import actions over actual synthetic CSV selection and removal, and no page errors. Real 4200 acceptance is not claimed.
- Verified real staged Pixel geometry at 1280, 860 and 390 px across all three densities: four inline source-setting Fields have at most 0.008 CSS px center error, and four stacked strategy Fields retain 7 px label-to-control separation. This is not a global all-controls proof.

## 2026-12-27 / 逐点采集中的视口缓存压缩（0.8.280 合并候选；.279 未发布）
- 已发行基线 0.8.278 / DKTS `d3a358f1085a7825ee0eec2071e7b7101d2643e7`。离线合成采集 262,144 行后放大旧区间，原有细节缓存完整可见；继续采集 256 行跨越实时投影的历史块压缩门槛。旧缓存仍指向被淘汰的块，预算被占满，SVG 中原区间的 1,803 个代表点退化为 35 个，视口不恢复。
- 修复：合并历史块时转移可完整复用的有界精确投影缓存，保持间断与原始采集顺序；不完整的旧缓存或详情读取任务释放，允许按需重建。原始数据及保存 / CSV 路径未改。云端实际界面重复相同缩放、追加流程，视口 1,803→1,803，旧数据重复读取 0；262,400 行、含一处 NaN 的模拟序列导出 262,399 个有效绘图点。所有数据是隔离测试合成数据，未访问用户电脑或实机。

### 续：更长的实时测量（600,000 行）
- 即使缓存淘汰已经修正，多轮压缩后最早的投影块仍可大于 8,192 个详情点预算。旧逻辑直接跳过整个块；在合成 60 万行数据中，用户将横轴缩至 500～550 后只有 0/51 个可见真实点，原始光标未读取一次。
- 后续候选按源行切片读取与当前视口相交的大块，仅保留有限的视口真实点，以及连续视口外区段的首尾。缺读值仍断开；若窗口实际过密，则停止此域的详情构建并保留明确的 extrema 摘要，不会每次刷新徒劳重读。全局轴范围仍采用完整原始块的精确边界。
- 真实云端图窗中，最早大块被压缩后，缩放 245～275 取回 30 个有效点，缺点 255 处保持断开；移动到 500～550 取回 51/51 个实际点，只读相交的 16,384 行旧块。未改变原始数据和仪器指令。0.8.279 仅为离线候选，未签名或发布；两个修复合并为 0.8.280，保留此前已发行版本。


### 2026-12-27 · DKTS Electron/Android 0.3.149 integration candidate
- Follow the exact Core c073ac4766d54b19249349c1552b3f0b61a6d56b, incorporating the first menu-open intent on cold startup and earlier menu dismissal correction. The verified Core source now owns the full V2 paired UIA proof; stage the script byte-for-byte, not a downstream replacement.
- Bundle 4200 0.8.280 with the signed release digest 4a37cea34c244987b77c01e8cfe1017af7b6d052f7b05ad5728150f4803fac8c; no unsigned 0.8.279 trust history.
- Before official packaging, branded offline Chromium verified eight slow-start pointer/keyboard/cancellation/switch/synthetic/leaf cases, actual save-choice semantics and import queue action states at 860x640. No actual instrument or local user computer.

## 2026-12-27 / P–E 和脉冲写读的自动实时原始数据轴（0.8.281 候选）
- 基线：正式 4200 插件 0.8.280（DKTS `5c8ce30`，Core 3.72.117）。真实云端界面点击 P–E 回线模板并接入两条离线合成的原始 V/I/time，实时投影游标确实读取两行，但图窗仍选择仅由完成后的窗口分析生成的 P(E) 字段，SVG 中没有可绘制点。
- 修复：仅随测量的自动图窗在正在采集、等待保存或已保留的未完成结果时呈现真实原始 I–t（若仅选择电压则 V–t），完整发布当前测量组后重选 P–E / G–V 写入等真实派生轴。保留手动轴/历史选择与普通测试的对应关系。没有有效点不假画，没有可靠派生值时从实际保存的数据决定备用轴。原始采样、仪器命令、派生计算均未修改。
- 云端实际挂载：第一条缺失电流的合成记录继续显示进度，两个有效点到达即绘制且进度消失，新增到四个有效点立即刷新；完整结果发布后自动恢复 P–E，四个派生点可见。均为隔离测试数据，未连接仪器。


### 2026-12-27 · DKTS Electron/Android 0.3.150 integration candidate
- Follow exact Core ef9233a21ecbfcdec12a9c4545e76e65b0678d65: shared PageHeader action heights and density gaps, symmetric header insets, platform coarse pointer target retained, and eight metric card number slots aligned across Plugin Manager rows.
- Real branded Pixel renderer: 390/860/1280 × compact/default/spacious × two owning pages all green; summary card height/number top/number bottom 70/38/10 px on all eight cards at 860/default.
- Bundle independently signed 4200 0.8.281 (exact raw ZIP SHA da315e612811e9a5e1d7bb7c30507486c628b09e78d1eb339b5802767a96fa3e). Synthetic live P-E renderer: raw I-t gets 2 then 4 points, invalid derived data withheld; on completion qualified P(E) axis shows 4 points. No original measurement, instrument command or local user computer accessed.

## 2026-12-28 / 混合时序长表输入、ABI 预算与合法结构边界（0.8.282 候选）
- 基线：4200 0.8.281 / DKTS `c6dce22`。正式界面内 126 个 40 s 时序步骤（初始合法、同卡双 PMU 与 SMU D）修改读取间隔为 50 ms，旧版响应约 1244 ms，实际请求 100800 次却只提示固定间隔不等。单步 1 小时/50 ms 需要 72000 次；128 步 × 1 小时时旧离线保存与预检分别 4391/2829 ms，256 步最终出现 JS 最大堆栈异常。
- 改为先算完整请求数，再判断现有 ABI 的 888 对 SMU 读数上限。循环与只读取最后一轮的数学相同。无需生成超量读取时点或搜索其 cadence，给出真实请求数及触发超量的步骤。既有 2048 段每通道结构限制、前 128 定义段的 40 s 与后续 KXCI TIME:ADD 的 1 s 限制也在展开前按相同结构计算。未改变有效方案的边沿、时长、窗口、电压、指令顺序或保护。
- 同时复用已检验的 UI 结构预览、去掉无意义的额外校验，批量计算时序表起始显示值一次。云端同一真实表输入事件 1244→48 ms，准确显示第 2 步请求100800次/最多888，126 行和编辑控件均保留，未连接仪器。888 对仍有效；889 拒绝；长保持和循环的 40 s 原先分段及返回零的边沿保持一致。端口直接交换、双通道采集选择、SMU signed/Auto 编译等原测试保持。
- 后续可能扩展：根据 KXCI Rev F pp. 7-55/7-56，对前 128 定义段之后的 **不采集** 恒值保持，理论上可按 1 s 或更短的等电压子段保留原时间、原端点、配对通道同步及输出条件。需要独立验证准确段预算和连接时间。对于整段或单点平均的采集窗口，不能以新增均值采样记录替代原窗口；须先明确数据与窗口语义。本次不扩展硬件能力，不擅自改变现有有效命令或原始数据。


### 2026-12-28 · Branded Electron/Android 0.3.151 integration candidate
- Follow exact Core a4fef70270aaa235669a5349004dad7c0b26eee8. Alongside the shared header/metric spacing, mobile ContextMenu uses the platform 44px row target, while desktop density is retained.
- .150-a626 did not publish: original Windows physical UIA proof matched the statusbar with the same localized LAN title. Exact prior app and signed native artifacts in GitHub hosted diagnostic 52135966267 identified class plugin-status-item quiet; 52136780085 proved the actual menu leaf AutomationId lanWebBtn under manageMenu, rejecting the statusbar and passing real LAN/cross-PC/SMB postconditions. V3 is the exact shared source, preserved byte-for-byte by downstream staging.
- Bundle independently signed 4200 0.8.282 raw ZIP 2,085,686 B SHA256 0d58836d43d20f3cc01a210e7964bfd99c03cef790b84e91d123ca68885fff80; bounded mixed timing preflight preserves port mapping and measured raw data. No user computer or real instrument access.

## 2026-12-28 / 长时间不采集保持的合法 TIME:ADD 自动定义（0.8.283 候选）
- 基线：正式 4200 0.8.282，DKTS `c181010`。Keithley 官方 [KXCI Rev F](https://download.tek.com/manual/4200A-KXCI-907-01F_Sept2026.pdf)，印刷 7-55/7-56 页，规定 10 ns 计时、每次最多 128 个定义值，初始 TIME 可达 40 s，追加 TIME:ADD 每段最多 1 s。已有编译器按此切分 STARTV/STOPV/TIME/MEAS 数组，原保护和定义总量门禁保留。
- 实际旧版中，前 127 个 1 ms 采集步骤之后不采集的恒压保持由 1 s 改为 5 s 会被拒绝；用户若手工录入五个 1 s 不采集保持则可执行。新高层混合时序表只拆分明确不采集 G/B/D 的恒压保持，把追加部分按最多 1 s 定义为等电平、不采集的子段；保留一条逻辑行。两路共同段边界、测量窗口、边沿、循环及时间总和不变。若末尾剩余不足原厂最短段，则从前一个恒压子段平移少量整数时钟刻度，保持总时长精确。
- 保护边界：有任何采集标记的保持、线性边沿、会被补为隐式 PMU 采集窗的双通道块不拆。原有 2048 总段预算先算数量再展开，不能静默扩展过预算或发额外指令列表；直接编辑底层 SARB 段仍按原厂定义限值验证。
- 严格离线对照：正式 .282 手工五段的 KXCI 完整 setup 数组 SHA256 `9a7d03433a156bbb8111351b2830f15b4d1d6d3eb3eab6e5cd86f1a44315601d`，新自动分段生成完全相同的命令数组、每路135段、1025602000总时钟刻度（含两循环结束归零）。混合段后 SMU 与 CoRun 实际编译 wire 对照一致。真实云端表保留129行，该行显示5 s，内部5个1 s无采集恒值定义，原逻辑单循环5128000µs。无用户数据或实机操作；未宣称已完成物理验证。

### 0.8.284：PMU + SMU 联合时序结果图窗遵守独立时钟

- 复现 .283：统一时序测试生成 CoRun，合成的模块回传经原 parser / publishRun 出三张表（双 PMU 3+2 行、SMU 4 行，明确为离线合成数据）。此前图窗1一直没有数据，历史被拆成两个执行记录；原因是组 ID 去掉 PMU 后缀，却没有识别同组 D 表的后缀，三表收齐标记永远无法满足。
- 同一执行的三张原表仍分别保留，历史归为一组，仅已知 CoRun 能去掉 D 后缀。不重写测量行、原始数值、时钟、仪器指令或旧历史文件。自动图窗用 SMU 调用起始时刻展示 Id / Vd（I 与 V 读数依序各自的时间点）；图窗菜单可用 PMU 卡时钟展示两路 Ig / Ib 或 Vg / Vb。通用 timeS 不得把两种时钟作为同一横轴。用户手选合法时间轴仍保留；失败/取消但已经返回可用的 PMU 原表时选择正确 PMU 时间轴，仍标记非完整。
- 真正的云端 Electron .151 / Tauri .181 渲染入口通过三表自动恢复、SMU SVG 两条曲线、PMU 实际菜单及两条 SVG 曲线测试。SMU I 0.050 / 0.100 s、V 0.056 / 0.106 s；PMU A .001/.002/.003 s，B .0015/.0045 s，原始采样均保持。0.8.284 精确 SDK ZIP 用 .118/.119/Tauri Core SDK 产生一致哈希；923 项串行测试全部通过。无真实仪器或用户电脑/测量数据参与。
- 能力边界保持：CoRun 在一个 KULT EX 内先偏置独立直连 SMU、启动同卡双 PMU，SMU 按宿主节奏串行 I/V，并在确认 PMU idle 后归零。一条 EX 执行结束后 GP 才返回独立结果（参见 PmusmuCorun.ABI.md 和 Keithley KXCI 手册 Rev F），不能承诺硬件边沿同起停或 EX 内实时返回；现有 888 SMU I/V 对及每路 PMU 3999 行返回上限不变。原生多 SMU 主从列表按 Keithley KXCI Rev F p5-21 的 VL/IL 主/从 1/0 编译，主 SMU 时间戳非各 ADC 物理同步；模拟多从通道、非零返回、一次 ME 与数据映射回归通过。

### 2026-12-28 · DKTS 0.3.152 release source
- Pin DKDS Core `9698e47042a77035f3f5e9d82903ff65a464e754` (3.72.121), including the shared menu/keyboard, translated content sizing and deferred-registration changes. Keep the DKTS product-specific plugin selection.
- Include the canonical, independently signed 4200A 0.8.284 archive (2,089,695 bytes; SHA-256 `4bed4cbfa580fd66e8d07e967a185bda3115616840caa626fd960f12e2f5794e`). This wrapper does not change hardware instructions, source data or the independent update channel.

### 0.8.285 · 桌面 KULT 资源实际入口（独立插件候选）
- R-20261228-KULT-01：公开 .284 ZIP 的 `resources/kult-v1.json`（38,062 字节，SHA256 `e6f0496f02083b563d78eabdf1c52d95f5ad22b8a61b42bf05bb33eecadaa0dd`）和在线后备完全一致；四个测量模块及头文件均和 `.284` 源码一致。ZIP 中没有旧版单独源码包的 `install-DKTSsmu.cmd`。
- 修复实际执行失败路径：单/列表 SMU 脉冲、SMU 定时及双 PMU + SMU CoRun 在 `GD` 失败/ABI 不符时，保留具体 GD、原始错误原因且不发 EX，指明 4200A 本机的桌面版「插件管理器 → Keithley 4200A」。不把读异常断言为模块丢失、不自动重跑测量。旧宿主也有此状态入口，不依赖未来的重试按钮。更新中英文错误和当前安装指南，保留旧手工源码文档。
- 以正式 c059c772 / 锁 fd2f4bab 为起点。原执行器合成失败四例全部先红；两条路径人工再发起后正常恢复（SMU 600 合成点；CoRun 三经独立列）。固定 Core 3.72.119 的完整 `tests/*.test.cjs` 加模块独立事务组，932/932 通过。未操作真实设备或用户数据；KULT 文件内容、采集协议、原始数据格式与宿主应用更新索引不变。未签发时不视为正式上线。

### 2026-12-28 · DKTS 0.3.153 release source
- Pin DKDS Core `2d92be75b76a3afa62c77df42fc6dbc03f9be718` (3.72.123), for the independent resource owner and active-only KULT status/retry. Keep the product-specific plugin selection and payload protection.
- Include the canonical .285 ZIP, SHA-256 `6e78f7dfbb90be96c485058600c9c922698c96136f6b51726a645c594d848f83`. No KULT module code, instrument command or measurement-data changes.

### 2026-12-28 · DKTS 0.3.154 release source
- Pin DKDS Core `95845f29f2befc0e67c9d2922596f085424af3b3` (3.72.125), for common framework checks with real resource-card renderer. Preserve product-specific plugin selection and signed native members.
- Bundle exact .286 ZIP SHA-256 `3a9ce06bf105ed711813c250887501b5990757c08f29ea02f8cbe21fd5f4ad98` from the independent signed channel. Existing histories and KULT resource files unchanged.

### 2026-12-28 · DKTS 0.3.155 release source
- Pin DKDS Core `0cd738d1ba1e0dc865db27bb1ea93bdbe90326b3` (3.72.126) for genuine KULT v2 compatibility and SDK identity. Keep product-specific plugin inventory and existing data protection.
- Preserve officially signed .286 bundled ZIP; release v2 plugin separately only after compatible hosts are available.

## 2027-01-02 · DKTS 0.3.156 · Core 3.72.127 · Action optical spacing
- 复用 Core 的普通操作按钮：按文字可见范围与图标轮廓分别校准留白。容器分配的宽度、紧凑工具栏、键盘/指针命中区和移动触控下限保持原规则。
- 4200A 继续随宿主使用原有 0.8.292，不发布新的仪器插件，也不改测试流程、数据或硬件指令。
