# DKTS 模块索引

最后检查提交：`4c427d7`（V0.3.63，内置原生插件 0.8.95，2026-12-02 检查）。本表只记录已从文件内容、`package.json`、工作流和现有文档核实的事实；`main` 前进后先 `git diff --stat 4c427d7..HEAD` 再信任本表。规则以 [AGENTS.md](../AGENTS.md) 为准，交接见 [HANDOFF.md](HANDOFF.md)。

## 主线：DKDS 原生外部插件（活跃开发位置）

插件 ID `com.dkts.keithley-4200`，按 DKDS Plugin API 1.19 编写，不内置进 DKDS。清单与加载顺序见 `integrations/dkds-native/plugin.js` 顶部 `manifest.scripts`。

| 模块 | 文件 | 职责 / 备注 |
|---|---|---|
| 插件入口 | `integrations/dkds-native/plugin.js`（约 580 行）、`plugin.json` | 建立工作区、共享状态、启动与退出；按顺序装载下列界面文件 |
| 界面文件 | `panel-*.js`、`plugin-update.js` | 每个文件一项职责，见文件第 3 行说明。借用别的文件的函数写在开头 `late`／`app`，会变化的共享状态写作 `ws.名字`，说明在 `panel-context.js` |
| 框架 | DKDS `main`；提交记在 `tools/dkds-pin.json`，`node tools/dkds-source.cjs` 取得，加 `update` 换到最新 | DKTS 内没有框架代码；框架改动写到 DKDS |
| DKTS 产品设置 | `product.json`（读取：`tools/dkts-product.cjs`；套用：`tools/stage-dkds-host.cjs`、`tools/dkts-update.cjs`） | 名称、图标、包名、更新地址、默认工作区；改这里，不改脚本 |
| 仓库边界 | `tests/repo-boundary.test.cjs` | 拦下框架文件夹和从 DKDS 复制来的文件 |
| 界面接线检查 | `tests/workbench-wiring.test.cjs`、`tests/workbench-source.cjs` | 检查借用的名字都有来源；文字类测试一次读取全部界面文件 |
| 工程与测试模型 | `integrations/dkds-native/model.js`（约 1800 行） | 工程/测试/端口映射；时间扫描摘要 `timeSummary` |
| 硬件能力库 | `integrations/dkds-native/hardware-capabilities.js`；共享源 `src/shared/hardware-capabilities.js` | 端口识别、量程、能力门禁；导出与漂移审计见 `tools/export-hardware-capabilities.cjs`、`tools/audit-hardware-capability-drift.cjs` |
| 测量方案 | `integrations/dkds-native/measurement-plan.js`；共享源 `src/shared/measurement-plan.js` | 扫描计划与校验 |
| KXCI 协议与测量 | `integrations/dkds-native/kxci-protocol.js`、`kxci-measurement.js`；共享源 `src/shared/kxci-*.js` | 指令生成与响应解析，仪器安全逻辑所在 |
| 测量运行时 | `integrations/dkds-native/measurement-runtime.js` | 执行、停止、关断确认 |
| 数据发布 | `integrations/dkds-native/measurement-data.js`、`acquisition-journal.js`、`acquisition-chunks.js` | 原始数据发布到 DKDS 数据中心、采集日志与分块 |
| 身份核验 | `integrations/dkds-native/identity-core.js`；共享源 `src/shared/identity-core.js` | 4200A 身份与模块核验 |
| AI 工作流 | `integrations/dkds-native/ai-workflow.js`；宿主侧在 DKDS `src/core/host/ai-presence.js` | 内置 AI 测量授权、MCP 工具 |
| 工程恢复 | `integrations/dkds-native/workspace-recovery.js`；宿主侧在 DKDS `src/core/project/recovery-runtime.js` | 工作区恢复 |
| UI 外壳 | `integrations/dkds-native/ui-shell.js`、`ui-shell.css`；派生主题 `integrations/dkds-native/ui-page.css` | 与 DKDS Unit 主题配合；不得改变 FS-Pro 信息架构（AGENTS.md 第 13 条） |
| 仪器端用户模块 | `integrations/4200a-kult/Smupulse.c`、`Smupulselist.c`、`Smutimed.c`、`install-DKTSsmu.cmd`、`diag/` | 4200A KULT 的 SMU 脉冲与按段时长时间偏置模块；问题汇总与上机步骤见 `docs/SMU_TIME_BIAS_GUIDE.md`（完整 KULT 源文件）及一键安装脚本，见同目录 README |

`integrations/dkds/` 是更早的 DKDS 集成（`plugin.js`、`frame-bridge.js`、`presentation.js`），非当前主线。

## 其他目录

| 目录 | 内容 |
|---|---|
| `src/` | 早期独立版运行时：`server.cjs`、`transport/tcp-runtime.cjs`、`shared/*`（插件共享源）、`controller/*.cjs`（转发到 `shared`） |
| `web/`、`desktop/` | 独立版网页与 Electron 外壳（`npm run start:legacy` 使用）；`web/fspro-workbench/` 为 FS-Pro 网页参照 |
| `android/` | Android 外壳（Gradle），签名证书指纹 `signing-certificate.sha256`，细节见 `android/README.md` |
| `tools/` | 构建与台架脚本，如 `build-dkds-native-plugin.cjs`、`build-same-source-preview.cjs`、`dev-plugin-install.cjs`、`bench-kxci.cjs`、`bench-scenarios.cjs` |
| `.github/workflows/` | `ci.yml`、`core-pages.yml`、`source-zip.yml`、`dkts-framework-contract.yml`（仅带 `[DKTS-FINAL-BUILD]` 的 main 提交才进入发布）等 |
| `docs/` | 规则与记录：`USER_REQUIREMENTS.md`、`DEVELOPMENT_LOG.md`、`HANDOFF.md`、`RELEASE_VERSIONING.md`、`ARCHITECTURE_TARGET.md`、`reference/` |

## 已核实的构建与测试命令

来源：`package.json` 与 [HANDOFF.md](HANDOFF.md)，要求 Node.js 22。

- 安装预览依赖：`npm install --omit=dev --ignore-scripts --no-package-lock`
- 全量测试：`npm test`（先 `tools/build-ui-system.cjs`，再 `node --test tests/*.test.cjs`）
- 插件专项：`node tests/test-dkds-native-plugin.cjs`、`node tests/test-dkds-native-host.cjs`
- 构建原生插件：`npm run plugin:native`
- 平板热装（日常迭代，不编译 APK）：`node tools/dev-plugin-install.cjs --adb <地址>`，流程与台架约束见 HANDOFF.md「平板与 4200A 台架调试流程」
- 本地自动刷新预览：`node tools/dev-preview.cjs`；两端截图（预览运行时）：`node tools/dev-preview-shots.cjs <标签> [页面名]`，输出 `dist/dev-shots/`
- 同源预览：`node tools/build-same-source-preview.cjs`（需只读 DKDS 同 SHA 目录，见 HANDOFF.md 第 4 条）
- EXE/APK：仅最终签收，由 `[DKTS-FINAL-BUILD]` 提交触发 Actions，**不在本地编译**

## 测试分布

`tests/` 约 80 个文件：`*.test.cjs` 由 `npm test` 统一运行；`test-dkds-native-host.cjs`、`test-dkds-native-plugin.cjs`、`test-staged-core-updater.cjs` 需单独运行；另有少量 `.py`（浏览器与视觉校验）。按主题命名，如 `dkts-pmu-*`、`dkts-sarb-*`（Segment Arb）、`dkts-rpm-*`、`dkts-kxci-*`、`hardware-capabilities.test.cjs`、`requirements-governance.test.cjs`。

## 未核实

- `plugin.js`、`model.js` 内部的函数级调用关系未逐个核对；改动前用 `rg` 定位符号。
- 各 `.github/workflows` 的完整触发条件只核对了 `dkts-framework-contract.yml`。
- 用户界面偏好：改 UI 前读 [UI_PREFERENCES.md](UI_PREFERENCES.md)
