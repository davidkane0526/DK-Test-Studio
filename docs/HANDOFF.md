# DK Test Studio 开发交接

在另一台电脑的 Codex 中可以直接说：「按 `docs/HANDOFF.md` 在现有 InstaBox 继续 DKTS 开发。」以 GitHub `main` 及同一 SHA 的源码归档为最新同步基线。正式发行编号取同一 SHA 的 `DKTS canonical release sequence`。

## 继续使用现有环境

1. 登录同一 InstaBox 账号，复用现有 Free 实例 `box-fe583e`。开始前用 `instabox usage --json` 确认费用和超额均为 0，使用 `instabox get box-fe583e --json` 核对实例。
2. 从 GitHub `main` 的最新提交或该提交的源码 ZIP 接续。若另有更新且已校验的未提交源码，先核对其基线和改动。每轮验证后直接提交并推送唯一的 `main`，核对 [固定网页预览](https://davidkane0526.github.io/DK-Test-Studio/core/) 的 [部署 SHA](https://davidkane0526.github.io/DK-Test-Studio/core/preview.json)，确认同一提交后把网页地址交付给用户。主线同步与网页部署在每轮验证后执行，Windows 和 Android 编译须取得明确授权。

3. 使用 Node.js 22。运行 `npm install --omit=dev --ignore-scripts --no-package-lock` 安装预览所需依赖，然后运行 `npm test`、`node tests/test-dkds-native-plugin.cjs` 和 `node tests/test-dkds-native-host.cjs`。`node tools/build-dkds-native-plugin.cjs` 构建当前独立插件 0.8.53。
4. 同源预览使用 `tools/dkds-pin.json` 所记的 DKDS `main` 提交（`node tools/dkds-source.cjs` 取得目录）。把该目录和输出目录传给 `node tools/build-same-source-preview.cjs`。本地使用输出目录内的启动脚本。GitHub Actions 按同一提交部署固定网页；InstaBox 供本地开发和验收。
5. 最终发布由 `.github/workflows/dkts-framework-contract.yml` 执行。获得最终构建授权后，正式 `main` 提交附 `[DKTS-FINAL-BUILD]`。用 `gh run list --commit <SHA>` 对照源码归档、正式序号、Windows 原生预览／编译、Android 编译及固定签名。只有同 SHA 的发布任务成功后才交付 `dkts-v<版本>-a<序号>` 的统一 Release。核对 `PROVENANCE.txt` 的源提交，再下载资产并运行 `sha256sum -c SHA256SUMS.txt`。

## 源码位置与数据归属

- 工程共享源／漏／栅物理映射。旧项目用迁移时的当前测试作为共享映射基线，并记录其他测试原有的不同映射。每个测试保留扫描、量程和保护参数。连接后的端口扫描刷新实装模块清单，活动测量期间暂停查询。
- 流程和单项测试分别保存图窗设置。单击测试显示该测试的图窗和历史，双击或点设置进入参数页。由 DKTS 发布的新数据包含测试和流程 ID。没有该归属的旧数据仍可在工程总览查看。
- 时间扫描、保持特性与脉冲扫描分为扫描、目标和策略。时间扫描保存切换步长、采样步长、循环次数、分段偏置和测量事件。扫描页的时间电压表和计划预览共用 `model.js` 的 `timeSummary`，从 `plugin.js` 的 `renderTime` 和 `paintTimePreview` 接续。仪器适配与验收见 [4200A 能力与时序界面](TIMING_AND_4200A_UI.md)。
- DC 在策略标签右侧显示测试类型和参考设置。通过 `--dkts-dc-columns` 同步修改顶部与端子行的两道竖线。每个端子的扫描段共享一种方法，方法变更作用于该端子的全部段。旧项目如包含混合方法可继续打开，应用参数前在左侧明确选择一种共享方法。
- 外观沿用 DKDS 的公开主题变量（`--surface-primary`、`--surface-secondary`、`--surface-sidebar`、`--text-primary` 等）。同步修改顶部和正文的双侧滚动槽，保持 DC 参数纵向分隔线对齐。计划时序预览通过 DKDS 主题修订事件更新画布。

- 原生工作区、工程模型在 `integrations/dkds-native/`，派生主题在 `integrations/dkds-native/ui-page.css`。
- 端口识别和量程使用 `integrations/dkds-native/hardware-capabilities.js`、`measurement-runtime.js` 和 `measurement-plan.js`。依据为 [Keithley 4200A-SCS 规格表](https://download.tek.com/datasheet/1KW-60780-7_4200A-SCS_Parameter_Analyzer_Datasheet_20250320.pdf)。固定电流量程按实装 SMU、前放和扫描电压选择，未核验时用 Auto。
- Optimized DC、标准 PMU 脉冲和 Segment Arb 已开放受控实机验收，须通过模块、接线、量程及方案检查。逐点 SMU 与多通道 SMU 原生列表输出仍关闭。实机测量和安装回退分别现场核验。
- [需求记录](USER_REQUIREMENTS.md)、[开发日志](DEVELOPMENT_LOG.md)、[发布约定](RELEASE_VERSIONING.md) 和 [4200A 参考资料目录](reference/4200a/README.md) 均随源码提交。

## Windows 原生 PMU 验收插件

在 DKTS V0.3.53 a226 的 Windows 客户端，打开「软件管理 → 插件管理 → 安装插件」，选择本轮 `DKTS-4200A-native-v0.8.53.dkplugin` 后重启。此包以同 ID 0.8.53 覆盖 DKTS 内置的 0.8.39，软件版本仍显示 V0.3.53。通过插件管理的「恢复内置版本」可回退。Android a226 允许安装独立插件，现有安装流程不接受覆盖已内置的 DKTS 插件 ID。

连接 4200A 并完成物理模块验证，指定实际 4225-PMU 通道或已确认的 RPM 映射。标准脉冲选「类型 → Pulse I–V」，由活动端口自动匹配 SMU 或 PMU，Segment Arb 用「任意波形」或时间扫描的「分段脉冲 · PMU」。填写实际负载，Segment Arb 选择相符的固定电流档。执行前核对状态和接线确认对话框，核对仪器端的波形、时间戳、停止关断及 Data Center 原始数据。网页 Core 供离线预览。

Pulse I–V 的「输入设置」按端子分行。PMU 路径中漏极可选 Xsweep，栅极可选 Condition 固定偏置或 Psweep，并填写各自的负载。第二活动端子需另一路实装 PMU 或已核验的 RPM 路由。实体仪器上需核对固定电平、漏栅相对时序与停止后的关断。

`Pulse I–V` 匹配到 SMU 时，漏极直连实装 SMU，以仪器端 LPT `mpulse` 采样，可另设固定栅压。单段继续用 `Smupulse`，分段需在 4200A 的 KULT 中添加 `Smupulselist`。分段共享栅偏和仪器计时，最多 16 段、总计 256 点。安装见 [仪器端 SMU 脉冲用户模块](../integrations/4200a-kult/README.md)。

DC、Pulse I–V 和任意波形使用同一个类型菜单。工程 S/D/G/B 端口栏对三种类型共用。已有 DC 体端映射与工程映射不一致时，应先对照接线确认工程体端。PMU 窗内均值支持 Xsweep、Psweep 各最多 16 段。双轴分段每个 P 点跑完所有 X 段，再前进到下一个 P 点，输出在每次仪器采集后关闭。段间存在重配间隔，仪器时间戳独立，需在实机核对固定 P 脉冲伴随 X 扫描时两通道的读数与同步。双通道同步波形沿用原有单段配对执行。

SMU Pulse I–V 的「限值」沿用 DC 的端子表，D 与启用的固定偏置 G 分别编辑 `I (A)`。各扫段共享 D 限流。任意波形的「编辑序列」切换段表。时序预览可以独立按序列和段筛选，全部视图按顺序各画一遍。仪器按编号执行全部序列及各自的重复次数。PMU「估计负载」按通道传给 `:PMU:LOAD`，参与输出电压换算。阻值跨越较大时，用低幅值核对器件端实际 V/I。用低阻估值补偿高阻状态可能使实际电压偏高。原厂 Clarius 入口与适用模式见 [Keithley PMU 手册 §2-22 至 2-29](https://download.tek.com/manual/4200A-PMU-900-01C_May31_2024.pdf)。

### 4200A 中止与退出

底栏在测试或流程执行时显示全局「停止测试／停止流程」。停止会中断轮询等待，跳过还未发送的采集请求。正在进行的 KXCI TCP 交换依旧保持请求／回包顺序。关断指令收到确认后可继续读取保存已采集的数据。关断未确认时，底栏维持告警并锁定再次执行及主动断开。解除前要在仪器上核对所有活动通道。持久标记保存在当前客户端的插件设置中。

原生插件 0.8.53 提供全局停止、浏览器离开防护、正常插件卸载等待和退出检查处理器。DKTS 派生桌面宿主源码增加关闭前握手，等待结果后才走正式退出。旧桌面主程序的退出逻辑不会随插件覆盖更新；目前没有构建新的 Windows 或 Android 安装包。

### 阻态保持与 MCP／AI 审计

- 保持特性沿用已经验证的 SMU 时间读出指令链。漏极 SMU 读出，源极使用 GNDU。测量已有阻态，确认运行后开始计时，按线性或对数计划触发单点读出，每次读出后关输出。R–t 使用主机收到读数的实际时间。从实测 V/I 派生电阻，电流为零、非正常状态和非有限结果不生成电阻点。保留原始 V/I、仪器响应、计划时间、触发时间及每次仪器内部时戳，进入数据中心并随工程存档。读出稳定等待映射到仪器 WT，旧版仅规划的窗口值保留在工程中。带初始或保持偏置的旧方案可明确清除后使用。
- 在 4200A 工作区选择已保存测试或流程，连接并确认仪器，然后用「AI 测量 → 授权当前方案」设置次数与分钟数。内置 AI 从底栏打开并沿用 Core 的模型配置。桌面 MCP 仍使用 Core 的 Token 和 Streamable HTTP。两者共用 `dkts_list`、`dkts_plan`、`dkts_start`、`dkts_trace`、`dkts_wait`、`dkts_stop`、`dkts_analyze` 与归档工具。通用能力调用与直接插件安装不向自动化开放。
- 授权绑定工程、已核验的仪器会话和方案。保持／SMU 固定偏置时间扫描允许在授权范围内调整读出计划。其他测试可调用已经通过执行预检的模板。底栏停止也结束该轮自动授权。`continueOnFinish` 允许内置 AI 在测量结果入档后继续，底栏手动测试仍可单独使用。
- AI 聊天、计划、回包记录、统计和摘要写入工程，统计与原始 DataTable 在数据中心关联。「AI 测量」菜单可查看、复制并继承摘要。MCP 使用 `dkts_context`、`dkts_checkpoint` 与 `dkts_inherit`。工程文件包含结果和上下文，授权与模型密钥由客户端单独管理。
- AI 可保存关联证据的 Git 补丁。通过「导出源码提案」得到 JSON，在对应提交的源码下运行 `node tools/stage-ai-patch.cjs <proposal.json>`，将通过检查的补丁应用到独立源码目录，供本地检查和测试。完整 MCP 和内置 AI 测量依赖本轮 DKTS 派生宿主。网页只供预览，实机、真实模型服务及桌面 MCP 网络监听尚待原生宿主验收。

## 平板与 4200A 台架调试流程（2026-12-01）

- 当前正式版本 V0.3.67（[DKTS-FINAL-BUILD] 提交，2026-12-04），内置插件 0.8.107。日常迭代不编译 APK：改 `integrations/dkds-native/` → 同步升级 plugin.json、plugin.js 清单、`tools/build-dkds-native-plugin.cjs` 与两个插件测试中的版本号 → `npm run plugin:native` → `node tools/dev-plugin-install.cjs --adb <平板ADB地址>`（经 MCP 安装、ADB 重启并校验激活版本；需 `DKTS_MCP_TOKEN`）。
- 台架直连：停止平板应用后，在平板上用 root busybox nc 把本地端口转发到 4200A KXCI 1225，再 `adb forward`，用 `node tools/bench-kxci.cjs --run <场景过滤>` 运行 `tools/bench-scenarios.cjs` 中的场景（全部场景用 `--run --all`；不带 `--run` 只列出计划，不向仪器发任何指令，R-20261211-006）；结束后停止转发再启动应用。地址、端口和令牌不写入仓库。
- 已验证的 KXCI 要点：SP 位 1=就绪、2=语法错误、16=忙；`:PMU:EXECUTE` 会锁存忙位，需用一次无输出 UL/EX/GN/DE 任务释放；系统模式只支持自动/有限自动量程，固定量程须用户模式；用户模式在 SMU1/SMU2 前先 `RP PMU1-x, 2`，结束恢复 `, 0`。接线 RPM1-1→SMU2、RPM1-2→SMU1，无 CVU，SMU1 带前置放大器。
- 测试条件：开路、≤1 V；读数精度未验证。下一步见 [开发计划](DEVELOPMENT_PLAN_2026-11-30.md) 末节。

## 本地 UI 预览与截图

离线预览真实 DKDS Core 和当前插件源码，不连接仪器，也不编译 EXE/APK。

1. **准备**：需要 Node.js 22 或更新版本、Git，以及 Chrome 或 Edge（截图用）。缺依赖时运行 `npm install --omit=dev --ignore-scripts --no-package-lock`。首次启动会自动下载固定版本的 DKDS 到 `.dkts-cache/`，只读，不得修改或提交。
2. **启动**：`node tools/dev-preview.cjs [端口]`，默认 4173，保持运行。默认放入标明「演示」的多循环数据，网址加 `?demo=0` 关闭。换端口时输出目录也分开，两个对话可同时预览。Claude Code 桌面版用 `.claude/launch.json` 中的 `dkts-dev-preview`。
3. **查看**：桌面 `http://127.0.0.1:4173/src/index.html`，建议 1440×900；平板 `http://127.0.0.1:4173/src/index.html?reactNative=1`，用 960×640。
4. **编辑**：保存 `integrations/dkds-native/ui-shell.css` 会原地更新；保存插件 JS、JSON 或 `integrations/dkds-native/ui-page.css` 会整页刷新。修改 `tools/stage-dkds-host.cjs` 等构建脚本后须重启预览。
5. **截图**：另开终端运行 `node tools/dev-preview-shots.cjs <标签> [页面名...]`。标签只用字母、数字、点、横线、下划线。例如 `node tools/dev-preview-shots.cjs before "DC 测试" 首页`。不写页面名则截全部 20 张，约 74 秒。输出在 `dist/dev-shots/<标签>/`，不提交。
6. **可用页面名**：首页、DC 测试、转移特性、输出特性、PUND、耐久性、保持特性、时间扫描、Pulse I–V、C–V 扫描；支持只写一部分，如 `Pulse`。
7. **省额度**：只截改到的页面，只看需要核对的图；先用 DOM 尺寸检查，最后才看图。不要每次小改都截全部页面。
8. **限制**：只截「扫描」首屏；其他标签、弹窗和滚动后的内容在浏览器中手动检查。没有安卓原生顶栏和系统键盘，不代替真机验收。派生主题在 App 内须重新编译才生效。
9. **其他**：端口被占用时先停旧预览。截图服务地址用 `DKTS_PREVIEW_URL` 指定，浏览器路径用 `CHROME_PATH` 指定。

## 整包更新的网页通道

仓库为私有，桌面端与平板端的整包更新改读 `https://davidkane0526.github.io/DK-Test-Studio/app/releases.json`。正式发布流程不变；`core-pages.yml` 自动把最新正式版 EXE、APK 放到网页。不要为更新而在 App 内放 GitHub 密钥。V0.3.63 a282 及更早版本须手动安装一次新版。细节见 [更新约定](RELEASE_UPDATE_CONTRACT.md)。
