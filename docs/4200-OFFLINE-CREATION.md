# 4200 离线创建：从新工程到可撤销的测试

R-20261214-003 §11.2。使用现有 `studio.workflow` 和 Domain Command。MCP 工具名将点换为下划线，例如 `dkts_device_list`。不需要手动预建目标，**不表示新工程是零对象**：默认有一个器件、一个流程、DC 与时间两项测试。手动新建器件或流程仍使用原默认组合。

| 命令 | 权限与参数 | 结果 |
| --- | --- | --- |
| `dkts.device_list` | 只读，`{}` | 返回当前 `tabId`、`revision`、器件、流程、测试的 ID/名称/从属关系、流程循环次数字符串和共享软件端口。不会探测接线。 |
| `dkts.device_create` | 写，公共参数 + `name` | 新器件、其中一个新流程、一项指定测试。 |
| `dkts.routine_create` | 写，公共参数 + `deviceId`、`name`，可选整数 `loops`（1–10000，默认 1） | 在指定器件下追加含一项指定测试的流程。 |
| `dkts.page_create` | 写，公共参数 + `routineId`，可选 `name` | 在指定流程下追加一项测试。 |
| `dkts.page_clone` | 写，仅 `tabId`、`revision`、已保存的 `pageId` | 在相同器件与流程中、紧随来源复制一项测试。自动命名，返回 `sourcePageId` 及新 `pageId`。 |
| `dkts.page_rename` | 写，仅 `tabId`、`revision`、`pageId`、`name` | 改已保存测试的显示名，返回 `renamed:true`、原 ID、实际名称和新版本。不会选中该测试或改写已有测量。 |
| `dkts.routine_edit` | 写，仅 `tabId`、`revision`、`routineId`、整数 `loops`（1–10000） | 只改已保存流程的循环次数；返回 `previousLoops`、`loops`、新版本、`futureRunsOnly:true` 和 `started:false`。 |
| `dkts.routine_reorder` | 写，仅 `tabId`、`revision`、`routineId`、`pageId`、`anchorPageId`、`position`（`before` 或 `after`） | 在同流程内移动一项测试。返回该流程保存后的 `pageIds`、新版本、`futureRunsOnly:true` 和 `started:false`。 |

三个 `*_create` 的公共参数：当前 `tabId`、`revision`（非负整数）和 [`dkts.test_types` 列出的模板](4200-OFFLINE-DISCOVERY.md)的 `templateId`。名称单行、非空、最多 64 个 UTF-16 代码单元，同层不得重名。创建结果包含 `executionId`、更新后的版本、实际 `deviceId/routineId/pageId`、模板和保存类型；`canExecute:false`、`hardwareVerified:false`。它不是运行票据。

### 调用顺序（伪代码，仅需既有可写工具通道）

```js
const cursor = ({ tabId, revision }) => ({ tabId, revision });
const initial = await call('dkts.device_list', {});
const d = await call('dkts.device_create', { ...cursor(initial), name: '样品 A', templateId: 'transfer' });
const r = await call('dkts.routine_create', { ...cursor(d), deviceId: d.deviceId, name: '流程 B', templateId: 'pund', loops: 3 });
const p = await call('dkts.page_create', { ...cursor(r), routineId: r.routineId, name: '保持测试', templateId: 'retention' });
const copy = await call('dkts.page_clone', { ...cursor(p), pageId: p.pageId });
const renamed = await call('dkts.page_rename', { ...cursor(copy), pageId: copy.pageId, name: '保持测试 B' });
const moved = await call('dkts.routine_reorder', {
  ...cursor(renamed), routineId: renamed.routineId, pageId: renamed.pageId, anchorPageId: p.pageId, position: 'before'
});
const edited = await call('dkts.routine_edit', { ...cursor(moved), routineId: moved.routineId, loops: 5 });
const preview = await call('dkts.preview', { pageId: moved.pageId }); // 仍是单页模型摘要，不是五轮结果
```

每次操作在当前工作区独立占一条撤销记录。例中可依序撤销循环次数、排序、改名、副本、测试、第二个流程、器件（包括随其创建的首流程和首测试）；对应重做顺序相反。切换或重载工程会按原宿主规则重置工作区撤销栈。结果不明时**先重读核对，不盲重试**；普通撤销也会改变版本。此游标不是权限、跨会话标识或持久锁。

### 边界与复核

- 只接受原生 Studio 的 Agent/MCP 写调度；七条写操作均非只读、不可重放。只读 Agent 由 Core 拦截，MCP 沿用既有全内核认证模型，无新角色或权限。资源读取不是写入口。Domain Command 在调用前捕获参数与编辑版本并分配执行 ID，完成或失败后才写入命令历史；不是预写磁盘日志。
- 当前工作区必须离线、空闲、恢复就绪且不存在待确认关断。新入口不连接、扫描、预备执行、申请测量授权或启动；也不允许将运行、循环接力、修改共享端口等参数夹带进创建。`dualgate` 和 `dualgate-sync` 在 B 未分配时，可在创建器件、流程或页面时明确传 `virtualBody:true`。离线模拟在临时副本里代入背栅，保存的共享端口不变。省略时不自动改线。复制仅处理单项测试，不受理外部配置、替换目标、批量、删除、重排、仿真执行或真实设备运行。
- 与菜单复制共用配置白名单，保留已保存的测试模板及其应力设置。副本及来源互不共享可变对象，历史测量仍属于原测试；运行状态、任务句柄和授权都不会复制。流程的菜单复制也保留测试预设，原模板导入语义不变。
- 改名前必须已有该页。同流程去首尾空白后不得重名，大小写有别；空名、未变化、超过 64 个 UTF-16 代码单元、控制字符、换行或不完整的 Unicode 均拒写。不同流程允许重名。提交时除指定页名称外，工程配置、端口、顺序及当前选择必须完全相同。采集时的名称和原始表归属不回填、不复制。
- 排序将 `pageId` 放在同流程的 `anchorPageId` 之前或之后；移至末尾用最后一项作锚点并指定 `after`。拒绝相同 ID、无变化、跨流程、全量顺序数组、夹带修改、存在活动测量授权或打开手动排序草稿时的请求。保存结果决定以后另行启动该流程的测试顺序；本次不运行、不授权，不跳过启动时的硬件预检。循环、其他流程的槽位、所有测试参数、选择、已有数据及其归属保持不变。
- 改循环次数复用流程菜单的设置模型；只接受整数，不把字符串 `"3"` 当作数字。例中从 3 改为 5，读回 `dkts.device_list` 的流程字段为字符串 `"5"`。不接受改名、重排、原值重写、夹带参数、已授权或手动编辑中的请求。菜单的循环次数对话框关闭前，七个写入口都不能覆盖草稿。重复流程仍不能用 `dkts.offline_compile` 冒充单次测试。若各项均为支持的基础直流测试，可用[流程离线预编译](4200-OFFLINE-DISCOVERY.md#流程离线预编译)核对总计划点数。
- 单次复制、改名、排序或修改循环次数只记一条工作区编辑。固定 Core `3bc77815` 的全局撤销按毫秒排序：若另一项独立的数据工程编辑与本次工作区编辑时间完全相同，宿主优先撤销前者。混合编辑时先核对 `history.state` 的 `undoSource` 和标签；此处不修改宿主排序。
- 主机异步交接后，在写入前重查工程与版本。同步调用现有保存路径；在同一工程且无插入更新时，捕获或渲染异常恢复原状态与撤销/重做栈。工程已换或无法确定结果则要求复核，不覆写其他工程。恢复副本仍沿用原有异步机制，工作区提交不代表工程文件已写盘。
- 有未完成的输入时拒写。新建和复制还要检查新 ID 与可见旧测量是否冲突，重命名、排序和修改循环次数则不产生新 ID。这些护栏只覆盖上述七个自动化写入口，不是旧数据修复或全局 ID 迁移。
- 在装好仓库既有开发依赖、`DKTS_DKDS_SOURCE` 指向固定 Core 后运行：

```sh
node --test tests/dkts-offline-create.test.cjs tests/dkts-offline-discovery.test.cjs
node tools/build-same-source-preview.cjs "$DKTS_DKDS_SOURCE" /path/to/new-preview
node tests/dkts-offline-create-browser.cjs /path/to/new-preview
node tests/dkts-offline-rename-browser.cjs /path/to/new-preview
```

最后两项使用隔离 Chromium，可通过 `DKTS_CHROMIUM` 指定程序。仅回放内存中的 Agent 对话、同源浏览器 Kernel 和本地 MCP 消息分派，不接通远端服务、账户、仪器或真实文件选择器。重命名、排序和修改循环次数用仅存在于浏览器内存的文件句柄走原 Web 工程保存与打开流程，同时复核合成历史表、撤销/重做、改名渲染异常回滚、手动排序与循环次数的草稿保护、取消和应用。

### 从离线预览到编译和解析（仅测试）

```sh
node --test tests/dkts-offline-replay.test.cjs
node tests/dkts-offline-replay.cjs /path/to/new-preview
```

- 第二条命令复用上面生成的预览目录。新建工程、追加 transfer / DC / output 三页、逐页调用 `dkts.preview`，再用宿主工程格式序列化并解析 4200 设置切片。校验编辑版本、器件、流程、测试和模板归属，**不是**重开完整工程或读取现有实验记录。
- `dkts.preview` 仍只返回保存模型的摘要。测试对照[只读产品命令 `dkts.offline_compile`](4200-OFFLINE-DISCOVERY.md)与隔离环境中的生产 `pageToSweepProgram`、`compileSweep`，核对 X、P、Outputs 和计划点数。只覆盖优化模式、单页单周期、仅 Id；缺少槽位会拒绝，合成拓扑不含设备身份、额定值或验证标志，编译结果不可执行。
- 同一浏览器用 `dkts.offline_routine_compile` 复核工程内 DC、输出两项（一轮 44 点），再用工作区命令调换次序、改为三轮（132 点）。同时验证含不支持项的初始流程不返回局部点数，旧游标和夹带参数会被拒绝。
- 生产解析器处理任意构造的时间和电流测试向量。测试只保留带 `offline-fixture`、`synthetic:true` 的投影，输出点数、缺口和保护检查，不提供指令、实测来源标签、运行票据或仪器原始记录。全长只指测试向量覆盖预期点数，不表示实验完成；3 点前缀不是中断恢复。合成投影不能作为测量行归档。
- 此测试脚本不是产品的调用入口。另见[只读合成样本命令](4200-OFFLINE-DISCOVERY.md)，它不会将合成向量送进原始测量管线。两者都不是物理器件模型、耗时估算或真机验证，不调用测量准备或启动，未覆盖整段流程的采集回放、时序测量、PMU 或重试。
