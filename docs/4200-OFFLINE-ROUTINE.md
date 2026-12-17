# 第 11 项：4200 离线流程闭环

本页只描述合成回放。沿用原生工作区、编辑器模型、生产编译器、`studio.workflow`、Domain Command 和工程归档。不连接仪器，不申请出源许可，不把合成数据放进实测历史。单页 33 点示例见[旧版单页说明](4200-OFFLINE-DISCOVERY.md)，不受此增量影响。

## 在工具里试一次

向启用工程编辑的 Agent 描述下面的操作。MCP 客户端把命令名中的点换成下划线，例如 `dkts.offline_routine_begin` 对应 `dkts_offline_routine_begin`。

> 只做 4200 离线模拟，不要调用真实测量、授权或连接工具。在新工程里建器件和含输出、转移测试的两轮流程，先核对计划，再用 quality 场景、种子 17 模拟。分析第二阶段第一轮；把转移测试 G 扫描终点从 1 V 改成 2 V，同种子再模拟。按相同 D/G 设定值对照两次结果，保留缺失、异常和原始记录，再把第二次模拟及对照归档为独立合成分析结果。

以下是等价调用顺序。`call` 是既有 MCP 或 Agent 调度（使用同一通道）；`wait` 是调用方延时。请从一个新工程开始，默认工程已有 DC 和时间测试，示例不借用或改变它们。实际 AI 提供商的可用工具数、轮数和长任务限制独立于本地验证。

```js
const cursor = ({tabId, revision}) => ({tabId, revision});
const ask = (name, args = {}) => call('dkts.' + name, args);
const routine = (op, args) => ask('offline_routine_' + op, args);
const layout = await ask('device_list');
const dev = await ask('device_create', {...cursor(layout), name: '合成 A', templateId: 'dc'});
const r = await ask('routine_create', {...cursor(dev), deviceId: dev.deviceId,
  name: '离线两轮', templateId: 'output', loops: 2});
const p = await ask('page_create', {...cursor(r), routineId: r.routineId, templateId: 'transfer'});
const pageId = p.pageId;
async function simulate(current, requestId) {
  const target = {...cursor(current), routineId: r.routineId};
  const preview = await routine('estimate', target);
  if (!preview.compiled || !preview.withinFixtureCapacity) throw Error(JSON.stringify(preview));
  const start = await routine('begin', {...target, requestId, seed: 17, scenario: 'quality'});
  if (!start.simulationId) throw Error(JSON.stringify(start.issue));
  const ref = {tabId: target.tabId, simulationId: start.simulationId};
  let result = start;
  while (result.state === 'running') {
    await wait(200);
    result = await routine('status', ref);
  }
  if (result.state !== 'completed') throw Error(JSON.stringify(result));
  return ref;
}
const first = await simulate(p, 'A1');
const original = await routine('analyze', {...first, stageIndex: 2});
const fields = await ask('offline_page_get', {...cursor(p), pageId});
const edit = await ask('offline_page_edit', {...cursor(p), pageId,
  edits: [{path: 'dc.terminals.G.segments.0.stop', value: 2, unit: 'V'}]});
if (!edit.edited) throw Error(JSON.stringify(edit.issue));
const second = await simulate(edit, 'A2');
const comparison = {stageIndex: 2, compareWith: first.simulationId};
const analysis = await routine('analyze', {...second, ...comparison});
const saved = await routine('archive', {...second, comparison});
```

预计第一轮方案共 (33 + 11) × 2 = **88** 个计划点，第二轮方案 (33 + 21) × 2 = **108** 点。例中第二阶段每圈有 11 个共同设定值，9 对有可比较的数值，另两对有缺样或解析失败。对比只在完全相同的 D、G 设置上做差，不插值，不把不同步长的两列按下标相减。

## 发现、编辑与预检

- `test_types.offlineRoutine` 是发现结果，列出离线能力、模板、命令名和边界；`page_schema` 第一批中的 `offlineEditor` 提供受支持子集的类型、单位、默认值、范围、枚举与条件，不泄露当前保存值。原有 17 个模板的存储结构仍可读取，不等于都能进行离线闭环。
- `offline_page_get` 需 `tabId,revision,pageId`，返回当前值、依赖是否满足和未授权编译结果。编辑器存储数字原文为字符串，`offline_page_edit.edits` 传数值和明确的 `V`、`A`、`s`、`ms`、`Hz`、`count` 单位（逐字段按返回值传，不隐式换算）；枚举不传单位。一次编辑的所有字段按最终状态共同校验。错误示例：缺少单位、步长不可达、点数越界、错误的局部延迟依赖；不写入半份修改。范围仅是规划和编译限制，不是实装能力或器件限值。
- 在已有[创建、复制、排序、循环](4200-OFFLINE-CREATION.md)之外，新增 `device_edit`（游标、deviceId、name）和 `page_delete`（游标、pageId）。删除仅从设置中移除，不动历史数据，不允许删除工程最后一个测试。三种新编辑各占独立的撤销步骤，均使用现有工作区提交和回滚路径。操作后使用新的 revision。
- 直流部分（`dc`、`transfer`、`output`）限 Optimized、单周期、单段单向电压扫描、仅 Id 的 DC / 转移 / 输出特性。D、G 映射至两个虚拟 SMU，S 为 GNDU，B 为 None。结构化编辑按模板默认 D/G 角色，支持恒压、步长或点数、限流、保持、局部延迟和积分预设等，不改接线。同一流程还可以串接下列三类 SMU 时序。仅 `offline_routine_estimate` 和 `offline_routine_begin` 使用混合时钟，不把它冒充硬件编译。原有单页 `offline_compile` 和纯直流 `offline_routine_compile` 的边界不变。
  - `time`：SMU 电压偏置、D 端单电流事件，区分要求与实际排程的步长（`requestedStepMs` 和 `effectiveStepMs`），按保存段、周次和首次读数排出时间点。
  - `retention`：D 端 SMU 电压、计划读窗。每窗的多次读取逐行保留，不把读窗数当成点数。
  - `pulse`：单段 SMU 幅度扫描。取当前生效的 SMU 参数，不套用未激活的 PMU 支路；计划时间为脉冲起点，不是仪器采样时间。
- 例：新建含 `time`、`retention`、`pulse` 的流程，按保存顺序调用下列命令。发现明确支持的时序字段后，再用同一单位编辑并重取 revision。未覆盖的模式（含 PMU 分段、C–V、应力、自定义目标）整段返回问题，不会悄悄跳过。
- `offline_routine_estimate` 复用流程的保存顺序与批量诊断。纯直流返回编译器投影，等待分量为 `Σ(holdS + delayS × points) × loops`；混合日程在每圈中加上模型给出的时序长度（`mode:mixed-model-schedule`、`instrumentCompiled:false`）。都不是保证机时。积分、稳定、读回等未知，`estimatedRunTimeS` 仍为 null。一次回放 1–32 项、总计不超过 65,536 点；超出时整段拒绝，不截断。

## 结果、质量、取消与来源

- `offline_routine_begin` 的 `requestId` 用于同一打开工程、同一通道内的幂等重试；原参数重试返回原任务，不重新生成，不同参数换新 ID。无论运行还是中断，`offline_routine_list({tabId})` 可查询本会话任务。用 `{tabId,simulationId}` 调 `status`、`read` 或 `cancel`。取消仅作用于此模拟。修改工程、切换标签会中断活动任务，切回原标签仍可查看前缀；重复取消和迟到的计时回调不追加数据。计时器失效或超过 120 秒不再生成，窗口冻结期间不保证准时响应。不重启模拟或真实测量。
- `read` 可加 `offset,limit`（单批最多 128 行）、`settingsStage`（从 1 开始）读取原始合成样本及保存的端口、策略与参数快照。轮数、阶段和 X/P 点号从 1 起。时序的 `plannedTimeS` 是模型排程，`fixtureTimeS` 是另一个合成序号时钟；设定不是电压回读；未读取固件、真实时间或仪器回执。数据按编译器给出的数组取值，不从格式化文本回算。
- 版本 `seeded-grid-v1` 的合成数值用于校验链路，不模拟真实器件：`1e-7 × Vd + 2e-8 × Vg + 1e-9` A 加固定种子的扰动。默认 `clean`，另有 `quality`：每个阶段每轮按可用长度将第 2–5 个位置依次标为限流、unknown、缺样、解析失败；后两者保留行，值为 null。另加显式漂移、偏移跳变和合成时钟间隔变化。`processed` 是已生成位置数，`received` 为有数值的位置数；`completed` 不保证没有缺样，另看 `complete` 和 `quality`。绝不自动判断击穿。
- `analyze` 需 `stageIndex`，可选 `loop,pIndex`（默认均为 1）和 `compareWith`。仅分析一条曲线，不混合 P 轴偏置。两种线性候选保留所有有数值的点，包括限流和 unknown，电压轴输出 `slopeAperV`（A/V），时间轴以 `plannedTimeS` 拟合并输出 `slopeAperS`（A/s），截距和 RMSE 均为 A；数值不足或奇异时不强行拟合，不据此推断物理机制。种子和场景不同会给出 `sameFixture:false`。
- `archive` 只在显式调用后生成独立的 `[合成 / Synthetic]` 分析 Artifact，明示 `synthetic:true,rawInstrumentResponse:false`。保存所有已生成行、设置和质量，附可用阶段首轮首条曲线的候选预测与残差；`comparison` 可选其他阶段、循环和 P 索引的对照摘要。重复调用不创建副本，不改原表。请按原工程流程保存文件。重新打开文件后可读已归档结果，不恢复临时任务；若要保留两次完整原始样本，两个模拟都要分别归档。
- `offline_literature_check` 接收游标、`pageId` 和 `conditions:[{path,value,unit,source}]`。逐项给出出处（文献和页码/图号），未知项省略，输出 `known,missing`。依赖项不全、单位不符、模板不支持时不能当作已匹配。完整后可按返回的 `edits` 审阅应用；在 `begin` 里附 `literature:{pageId,conditions}` 必须与该流程保存值一致。此入口只支持外部整理的结构化条件，不解析论文、不验证文献真实性或实机匹配。未提供的接线、器件限制、固件仍为未知。

## 复核

在装好项目已声明的 D3 7.9.0 和测试所用 Playwright 的临时工作区，`DKTS_DKDS_SOURCE` 指向原始固定 Core；`DKTS_CHROMIUM` 可指向本机 Chromium。

```sh
node --test tests/dkts-offline-routine.test.cjs
node tools/build-same-source-preview.cjs "$DKTS_DKDS_SOURCE" ../preview
node tests/dkts-offline-routine-browser.cjs ../preview
```

桌面形态用真实本地 MCP JSON-RPC 分派，触屏形态用 Agent Kernel；本机静态资源由测试路由提供，拦截外部请求及 WebSocket。脚本化 Agent 对话使用内存应答模拟断线，与在线模型、真实 Windows/Android、硬件验收分开。混合流程测试与 DC 示例分别检查改参前后 51 → 66 和 88 → 108 个合成记录，并读回器件批注及工程归档。实测数据、运行许可和未覆盖范围见[设备操作](4200-OPERATIONS.md)。
