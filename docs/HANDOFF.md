# DK Test Studio 开发交接

在另一台电脑的 Codex 中可以直接说：「按 `docs/HANDOFF.md` 在现有 InstaBox 继续 DKTS 开发。」以 GitHub `main` 及同一 SHA 的源码归档为最新同步基线。正式发行编号取同一 SHA 的 `DKTS canonical release sequence`。

## 继续使用现有环境

1. 登录同一 InstaBox 账号，复用现有 Free 实例 `box-fe583e`。开始前用 `instabox usage --json` 确认费用和超额均为 0，使用 `instabox get box-fe583e --json` 核对实例。
2. 从 GitHub `main` 的最新提交或该提交的源码 ZIP 接续。若另有更新且已校验的未提交源码，先核对其基线和改动。每轮验证后直接提交并推送唯一的 `main`，核对 [固定网页预览](https://davidkane0526.github.io/DK-Test-Studio/core/) 的 [部署 SHA](https://davidkane0526.github.io/DK-Test-Studio/core/preview.json)，确认同一提交后把网页地址交付给用户。主线同步与网页部署在每轮验证后执行，Windows 和 Android 编译须取得明确授权。

3. 使用 Node.js 22。运行 `npm install --omit=dev --ignore-scripts --no-package-lock` 安装预览所需依赖，然后运行 `npm test`、`node tests/test-dkds-native-plugin.cjs` 和 `node tests/test-dkds-native-host.cjs`。`node tools/build-dkds-native-plugin.cjs` 构建当前独立插件 0.8.52。
4. 同源预览使用只读 DKDS SHA `20f056851a61d2144e9524c3ed568628d4b8557c`。实例缓存是 `/data/home/DKTS/a207/upstream/DK-Data-Studio`，也可从 GitHub 的同 SHA 复原。把该目录和输出目录传给 `node tools/build-same-source-preview.cjs`。本地使用输出目录内的启动脚本。GitHub Actions 按同一提交部署固定网页；InstaBox 供本地开发和验收。
5. 最终发布由 `.github/workflows/dkts-framework-contract.yml` 执行。获得最终构建授权后，正式 `main` 提交附 `[DKTS-FINAL-BUILD]`。用 `gh run list --commit <SHA>` 对照源码归档、正式序号、Windows 原生预览／编译、Android 编译及固定签名。只有同 SHA 的发布任务成功后才交付 `dkts-v<版本>-a<序号>` 的统一 Release。核对 `PROVENANCE.txt` 的源提交，再下载资产并运行 `sha256sum -c SHA256SUMS.txt`。

## 源码位置与数据归属

- 工程共享源／漏／栅物理映射。旧项目用迁移时的当前测试作为共享映射基线，并记录其他测试原有的不同映射。每个测试保留扫描、量程和保护参数。连接后的端口扫描刷新实装模块清单，活动测量期间暂停查询。
- 流程和单项测试分别保存图窗设置。单击测试显示该测试的图窗和历史，双击或点设置进入参数页。由 DKTS 发布的新数据包含测试和流程 ID。没有该归属的旧数据仍可在工程总览查看。
- 时间扫描、保持特性与脉冲扫描分为扫描、目标和策略。时间扫描保存切换步长、采样步长、循环次数、分段偏置和测量事件。扫描页的时间电压表和计划预览共用 `model.js` 的 `timeSummary`，从 `plugin.js` 的 `renderTime` 和 `paintTimePreview` 接续。仪器适配与验收见 [4200A 能力与时序界面](TIMING_AND_4200A_UI.md)。
- DC 在策略标签右侧显示测试类型和参考设置。通过 `--dkts-dc-columns` 同步修改顶部与端子行的两道竖线。每个端子的扫描段共享一种方法，方法变更作用于该端子的全部段。旧项目如包含混合方法可继续打开，应用参数前在左侧明确选择一种共享方法。
- 外观沿用 DKDS 的公开主题变量（`--surface-primary`、`--surface-secondary`、`--surface-sidebar`、`--text-primary` 等）。同步修改顶部和正文的双侧滚动槽，保持 DC 参数纵向分隔线对齐。计划时序预览通过 DKDS 主题修订事件更新画布。

- 原生工作区、工程模型在 `integrations/dkds-native/`，派生主题在 `tools/dkts-fspro-unit-theme.css`。
- 端口识别和量程使用 `integrations/dkds-native/hardware-capabilities.js`、`measurement-runtime.js` 和 `measurement-plan.js`。依据为 [Keithley 4200A-SCS 规格表](https://download.tek.com/datasheet/1KW-60780-7_4200A-SCS_Parameter_Analyzer_Datasheet_20250320.pdf)。固定电流量程按实装 SMU、前放和扫描电压选择，未核验时用 Auto。
- Optimized DC、标准 PMU 脉冲和 Segment Arb 已开放受控实机验收，须通过模块、接线、量程及方案检查。逐点 SMU 与多通道 SMU 原生列表输出仍关闭。实机测量和安装回退分别现场核验。
- [需求记录](USER_REQUIREMENTS.md)、[开发日志](DEVELOPMENT_LOG.md)、[发布约定](RELEASE_VERSIONING.md) 和 [4200A 参考资料目录](reference/4200a/README.md) 均随源码提交。

## Windows 原生 PMU 验收插件

在 DKTS V0.3.53 a226 的 Windows 客户端，打开「软件管理 → 插件管理 → 安装插件」，选择本轮 `DKTS-4200A-native-v0.8.52.dkplugin` 后重启。此包以同 ID 0.8.52 覆盖 DKTS 内置的 0.8.39，软件版本仍显示 V0.3.53。通过插件管理的「恢复内置版本」可回退。Android a226 允许安装独立插件，现有安装流程不接受覆盖已内置的 DKTS 插件 ID。

连接 4200A 并完成物理模块验证，指定实际 4225-PMU 通道或已确认的 RPM 映射。标准脉冲选「类型 → Pulse I–V」，由活动端口自动匹配 SMU 或 PMU，Segment Arb 用「任意波形」或时间扫描的「分段脉冲 · PMU」。填写实际负载，Segment Arb 选择相符的固定电流档。执行前核对状态和接线确认对话框，核对仪器端的波形、时间戳、停止关断及 Data Center 原始数据。网页 Core 供离线预览。

Pulse I–V 的「输入设置」按端子分行。PMU 路径中漏极可选 Xsweep，栅极可选 Condition 固定偏置或 Psweep，并填写各自的负载。第二活动端子需另一路实装 PMU 或已核验的 RPM 路由。实体仪器上需核对固定电平、漏栅相对时序与停止后的关断。

`Pulse I–V` 匹配到 SMU 时，漏极直连实装 SMU，以仪器端 LPT `mpulse` 采样，可另设固定栅压。单段继续用 `Smupulse`，分段需在 4200A 的 KULT 中添加 `Smupulselist`。分段共享栅偏和仪器计时，最多 16 段、总计 256 点。安装见 [仪器端 SMU 脉冲用户模块](../integrations/4200a-kult/README.md)。

DC、Pulse I–V 和任意波形使用同一个类型菜单。工程 S/D/G/B 端口栏对三种类型共用。已有 DC 体端映射与工程映射不一致时，应先对照接线确认工程体端。PMU 窗内均值支持 Xsweep、Psweep 各最多 16 段。双轴分段每个 P 点跑完所有 X 段，再前进到下一个 P 点，输出在每次仪器采集后关闭。段间存在重配间隔，仪器时间戳独立，需在实机核对固定 P 脉冲伴随 X 扫描时两通道的读数与同步。双通道同步波形沿用原有单段配对执行。

SMU Pulse I–V 的「限值」沿用 DC 的端子表，D 与启用的固定偏置 G 分别编辑 `I (A)`。各扫段共享 D 限流。任意波形的「编辑序列」切换段表。时序预览可以独立按序列和段筛选，全部视图按顺序各画一遍。仪器按编号执行全部序列及各自的重复次数。PMU「估计负载」按通道传给 `:PMU:LOAD`，参与输出电压换算。阻值跨越较大时，用低幅值核对器件端实际 V/I。用低阻估值补偿高阻状态可能使实际电压偏高。原厂 Clarius 入口与适用模式见 [Keithley PMU 手册 §2-22 至 2-29](https://download.tek.com/manual/4200A-PMU-900-01C_May31_2024.pdf)。

### 4200A 中止与退出

底栏在测试或流程执行时显示全局「停止测试／停止流程」。停止会中断轮询等待，跳过还未发送的采集请求。正在进行的 KXCI TCP 交换依旧保持请求／回包顺序。关断指令收到确认后可继续读取保存已采集的数据。关断未确认时，底栏维持告警并锁定再次执行及主动断开。解除前要在仪器上核对所有活动通道。持久标记保存在当前客户端的插件设置中。

原生插件 0.8.52 提供全局停止、浏览器离开防护、正常插件卸载等待和退出检查处理器。DKTS 派生桌面宿主源码增加关闭前握手，等待结果后才走正式退出。旧桌面主程序的退出逻辑不会随插件覆盖更新；目前没有构建新的 Windows 或 Android 安装包。

### 阻态保持与 MCP／AI 审计

- 保持特性沿用已经验证的 SMU 时间读出指令链。漏极 SMU 读出，源极使用 GNDU。测量已有阻态，确认运行后开始计时，按线性或对数计划触发单点读出，每次读出后关输出。R–t 使用主机收到读数的实际时间。从实测 V/I 派生电阻，电流为零、非正常状态和非有限结果不生成电阻点。保留原始 V/I、仪器响应、计划时间、触发时间及每次仪器内部时戳，进入数据中心并随工程存档。读出稳定等待映射到仪器 WT，旧版仅规划的窗口值保留在工程中。带初始或保持偏置的旧方案可明确清除后使用。
- 固定 Core 的桌面 MCP 提供经 Token 验证的 Streamable HTTP，内置 AI Agent 支持 OpenAI 兼容和 Anthropic 工具调用。两个入口共用 Core Kernel。已用 MCP 消息处理器验证能从数据中心读出模拟采集的保持结果，能列出工程、数据、图表和通用操作。本轮未启动对外 MCP 监听或调用模型服务。
- DKTS 未注册测试专用域命令。AI 尚不能调用受 DKTS 参数校验、输出确认、采集和关断管理的测试流程。Core 完整权限另有通用能力调用，可能到达原始 TCP。这条路不走 DKTS 的仪器执行检查。后续应提供定型的读取状态、草拟参数、预检、提交运行申请、停止和读取结果接口。实际输出在客户端经操作者确认。
