# DKTS Agent Working Contract — 2026-11-10

**Authoritative project:** `davidkane0526/DK-Test-Studio`.
**Upstream framework only:** `davidkane0526/DK-Data-Studio`.

## 改哪里：DKDS 还是 DKTS（2026-12-04，R-20261204-005）

DKTS = DKDS 的一次提交 + 4200A 插件 + `product.json`。框架只有一份，在 DKDS。

| 要改的东西 | 去哪里 |
|---|---|
| 界面框架、部件、主题、绘图、数据中心、工程文件、插件管理、通信、AI、更新器、Electron 和安卓外壳 | DKDS `main`（`davidkane0526/DK-Data-Studio`），再用 `node tools/dkds-source.cjs update` 让 DKTS 换到新提交 |
| 4200A 测试界面、KXCI 通信、测量计划、仪器安全限值 | `integrations/dkds-native/`（插件） |
| 实验室版的名称、图标、包名、更新地址、默认工作区 | `product.json` |

- `.dkts-cache/` 里的 DKDS 是只读副本，改了也不会进安装包。
- `tests/repo-boundary.test.cjs` 拦下框架文件夹和从 DKDS 复制来的文件；DKDS 的 `tests/test-dkds-no-product-code.js` 拦下进入 DKDS 的仪器和 DKTS 代码。
- 实验室版需要框架新能力时，在 DKDS 做成通用功能，不写死实验室版的名字。
- 跟随 DKDS（R-20261204-006）：`follow-dkds.yml` 每小时查一次 DKDS 正式版（`vX.Y.Z` 且有 EXE 和 APK）。有新版就自动换过去、DKTS 版本号加一、跑测试、推送 `main`、编译，然后开 Issue 等用户确认；用户确认后由 `publish-held-build.yml` 发布。这条路线不用 `[DKTS-FINAL-BUILD]`，也绝不自动发布。用户在对话里说「发布」时，AI 运行 `publish-held-build.yml` 并填 Issue 里的编译编号。

## Non-negotiable ownership
1. Framework fixes go to DKDS `main` (see "改哪里" below); never patch the framework inside DKTS. Publishing a DKDS release (pushing `dev`, which builds and releases) still needs the user's yes. Superseded 2026-12-04 by R-20261204-005; the old rule required a new user instruction for every DKDS change.
2. DKDS must remain a generic framework with generic communications, UI hot updates, and local full-package updater. No bundled, auto-installed, or instrument-specific 4200/Keithley/DKTS plugin. Do not confuse an already installed external plugin with a built-in.
3. All 4200A UI, measurement, KXCI domain logic, capability models, tests and releases belong to DKTS. DKTS must be based on the full DKDS host, not a visually similar independent shell. Retain all upstream non-analysis plugins, including Data Center, theme, memory, SMB, AI, history and LAN web services.
4. Target FS-Pro/LabExpress hierarchy and parameter organization. References: `docs/ARCHITECTURE_TARGET.md`, `docs/USER_REQUIREMENTS.md`. Treat screenshots/manual hierarchy as acceptance specifications, not styling inspiration.
5. No default locked parameter inspector, no click shadows, no closed port panel causing the parameters panel to reopen. Hide None ports in parameters. Responsive wrapping does not change parameter ownership.
6. Every non-continue user instruction must be appended to `docs/USER_REQUIREMENTS.md` with date, original wording when available, an ID, and acceptance criteria **before coding**. Messages containing only `继续` do not need recording. Corrections supersede but never erase previous user instructions.
7. Every development turn must append to `docs/DEVELOPMENT_LOG.md`: requirements addressed, files/commits, tests and real artifacts, regressions, unverified areas, and why any requested detail was deferred. Never present CI success as physical 4200A acceptance.
8. **Use only the GitHub `main` branch for DKTS.** Never create, push, or use a feature, development, temporary, backup, archive, or PR branch unless the user explicitly authorizes that specific branch. Do not use PR branches as a normal development workflow. Start from synchronized `main` or a verified newer source ZIP. Commit and push each tested round directly to `main`. The repository must contain exactly one branch: `main`.
9. Preserve true raw instrument data and hardware safety. Do not synthesize readings as real, silently downgrade scan plans, permit concurrent control of the same device, or send unvalidated outputs.
10. Maintain program `Vx.y.z` and development `aNNN` as separate identities. Deliver a clean, complete **source ZIP** for each successful cloud development round. Build and publish EXE/APK **only at final sign-off** with the explicit `[DKTS-FINAL-BUILD]` main commit marker. Never compile native packages after each interim change; offer UI hot update when possible. See `docs/RELEASE_VERSIONING.md`.
11. For continuation after a verified GitHub handoff, use the synchronized GitHub `main` and follow [docs/HANDOFF.md](docs/HANDOFF.md). If a newer unpushed, verified DKTS source ZIP exists, use that ZIP inside the same InstaBox. Deliver a clean, complete DKTS source ZIP after each development round. After each tested round, push to GitHub `main`, verify the same-commit GitHub Pages Core preview, and share its fixed `/core/` link for annotations. Reserve the final-build marker for explicit release sign-off. The separately exported pinned DKDS ZIP is a read-only dependency and must never be edited.

## Required proof for a development report
A progress report must state an actual GitHub SHA, what changed, validation outcome, released package URL if published, and what remains unverified. Never claim DKDS changes were completed by editing DKTS documents.

12. When asked to preview native Windows UI without compiling, stage the **exact pinned DKDS Core and DKTS native plugin** and publish those same frontend assets to the fixed GitHub Pages Core preview. Do not call a separate FS-Pro imitation a 1:1 native preview. Show the real layout and transparently distinguish unsupported Electron IPC, native dialogs and instrument control. Deliver the same-source Pages link and clean source ZIP. Build EXE/APK only at explicit final sign-off.


## 2026-11-17 UI 阶段开发规则
12. 以用户指定的 LabExpress 2022.01 原厂手册及其工程归档为结构依据。扫描／目标／策略为主标签，限值、变量与关联规格归于扫描下方。见 R-20261117-004。
13. 若 DKDS Unit 组件/API 不满足 FS-Pro 的结构、控件事件或布局要求，先在插件里扩展自有 Unit adapter/Unit variant；需要框架支持时在 DKDS 里做成通用功能（2026-12-04 起不再在 DKTS 派生构建中修补 Unit）。严禁通过改变 FS-Pro 信息架构来迁就现有 Unit。
14. UI 采用统一共享实现，Web/Windows/Android 不得分别维护两套视觉结构。宿主适配不得改变页面层级、字段顺序、控件尺寸和交互语义。
15. 开发按完整阶段推进：集中完成一组功能后再运行全量测试、构建一次同源预览并统一截图验收。每轮通过验证后提交至 main，由 Actions 同步网页预览和源码归档。EXE/APK 只在最终签收阶段构建。

## 2026-12-02 多工具入口与索引
16. 本文件是 Codex、Claude Code 等所有 AI 工具共用的唯一规则来源；`CLAUDE.md` 只引用本文件，不另写规则。模块、入口、测试与构建命令的索引见 [docs/MODULE_MAP.md](docs/MODULE_MAP.md)。会话交接沿用 [docs/HANDOFF.md](docs/HANDOFF.md) 与 `docs/DEVELOPMENT_LOG.md`，不另建状态文件。模块索引的「最后检查提交」落后于 `main` 时，先用 `git diff --stat <该提交>..HEAD` 核对再使用。

## 2026-12-02 本地 UI 预览工具
17. 改 UI 时先用本地预览，不要为了看效果反复推送。启动：`node tools/dev-preview.cjs`；预览开着时截图：`node tools/dev-preview-shots.cjs <标签> [页面名]`。具体用法和限制见 [docs/HANDOFF.md](docs/HANDOFF.md)「本地 UI 预览与截图」。一批改完并通过测试后才推送 `main`，再核对网页预览。
