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

## 17 类模板与参数编辑

`test_types.offlineRoutine.templates` 列出 17 个新建入口。旧工程里的 `iv` 仍可读，不是第 18 个模板。建页用[创建命令](4200-OFFLINE-CREATION.md)；双栅未分配 B 时在创建命令传 `virtualBody:true`，只在回放副本中模拟背栅，不写共享端口。C–V 和虚拟背栅的 `validate` 返回 `fixtureOnly:true`、`hardwareMatch:unavailable`。

| 模板 ID | 默认每轮合成位置 | 改参示例（`path`、`value`、`unit`） |
| --- | ---: | --- |
| `dc`、`transfer`、`output` | 11、11、33 | `dc.terminals.D.segments.0.stop`，0.8，V；转移改 G |
| `dualgate`、`dualgate-sync` | 405、81 | `dc.terminals.G.segments.0.stop`，1.5，V |
| `time`、`retention`、`pulse` | 10、20、10 | `timing.cycles`，2，count；`timing.points`，5，count；`timing.stop`，0.8，V |
| `pund`、`pe-loop` | 17、12 | `timing.pund.vp`，2，V；`timing.peLoop.vMax`，4，V |
| `endurance`、`prog-erase` | 14、2 | `timing.endurance.vPlus`，1.5，V |
| `arb` | 1 | `timing.arb.blocks.0.loops`，2，count |
| `cv` | 21 | `sweep.xSegments.0.stop`，1，V |
| `stress`、`bti`、`hci` | 各 228 | `stress.points`，5，count |

- 表中各取一次共 1,332 个合成位置，并非实际采样数。以 `offline_routine_estimate` 返回的当前计划为准。旧 `offline_compile`、`offline_routine_compile` 仍是受限的直流预编译器，不能用它们判断整段回放能力。
- `page_schema` 首批的 `offlineEditor` 是字段说明，不含保存值。用 `offline_page_get({tabId,revision,pageId,offset:0,limit:128})` 查看当前字段并按 `nextOffset` 读到 `null`。参考 [参数编辑约定](4200-OFFLINE-PARAMETERS.md)。按 `inputValue` 类型填写 `value`，仅在有单位时原样传 `unit`。改变模式、行数或从属关系后重读。一次请求以最终状态校验，依赖、单位、范围等有错整组不落盘。编辑可撤销、重做；每次修改后使用新的 `revision`。
- `device_edit` 可重命名器件，`page_delete` 仅从设置移除测试，不删除历史数据，不能移除工程最后一项。仪器身份、物理接线、工程共享端口、执行许可和派生结果都不是可写测试参数。
- 定时读取按计划区分读窗与窗内样本。任意波形和铁电预设按模型的窗口或脉冲排程，`windowStartTicks` 和 `windowStopTicks` 是十纳秒计数字符串。窗口位置、周期数、估计 ADC 记录数、实测结果是不同量。无采集的波形仅记录轨迹，不填入合成读数。
- C–V 的 X 轴必须是电压。可直接在“扫描”页编辑 X/P 段、延迟、重复和固定偏压；需要回扫时添加反向段，保留两段各自的端点。模式名不是隐式回扫。只返回偏压网格和合成 `fixtureCapacitanceF`，不虚构 CVU、激励频率、交流振幅或仪器回执。
- `offline_routine_estimate` 按保存顺序与循环组合投影。一次 1–32 页，最多 65,536 个位置。不能核对的组合或超限方案返回原因，不截断、不代替用户改参数。等待时长来自模型或设置，不能预测实际机时。旧版原生时序仍保留原时钟，不作为新建模板自动转换。

## 结果、质量、取消与来源

- `offline_routine_begin` 的 `requestId` 用于同一打开工程、同一通道内的幂等重试；原参数重试返回原任务，不重新生成，不同参数换新 ID。无论运行还是中断，`offline_routine_list({tabId})` 可查询本会话任务。用 `{tabId,simulationId}` 调 `status`、`read` 或 `cancel`。取消仅作用于此模拟。修改工程、切换标签会中断活动任务，切回原标签仍可查看前缀；重复取消和迟到的计时回调不追加数据。计时器失效或超过 120 秒不再生成，窗口冻结期间不保证准时响应。不重启模拟或真实测量。
- `read` 可加 `offset,limit`（单批最多 128 行）、`settingsStage`（从 1 开始）读取原始合成样本及保存的端口、策略与参数快照。轮数、阶段和 X/P 点号从 1 起。时序的 `plannedTimeS` 是模型排程，`fixtureTimeS` 是另一个合成序号时钟；设定不是电压回读；未读取固件、真实时间或仪器回执。数据按编译器给出的数组取值，不从格式化文本回算。
- `seeded-grid-v2` 只验证链路，不代表真实器件。每行 `observations` 说明实际生成了哪些信号；只按相应列和 `units` 取值。`quality` 会在每个阶段、每一轮的第 2–5 个可用位置标示限流、unknown、缺样、解析失败，后两者保留行且读数为 null；不采集的位置是 `not-acquired`。`completed` 不保证有效样本齐全，应同时核对 `quality`、`complete` 和各行状态。
- `analyze` 需 `stageIndex`；可选 `loop,pIndex`（默认 1）、`signal` 和 `compareWith`。例如 `{stageIndex:1,stageKey:'s1',signal:'Ig'}` 选取配置了栅电流监视的首个应力阶段。`m0` 是初始测量（若启用），`m1` 是第一次应力后的读出；即使同为 Id，也不合并应力监视和读出拟合。C–V 用 `signal:'C'`，单位 F。`xUnit`、`yUnit`、拟合系数、残差均对应所选信号；点数不足或网格奇异时不强行拟合。
- `compareWith` 限同一流程、测试、信号和横轴。按端子设定、排程、时窗和阶段逐次配对，不插值，不重复消费同一个旧点。`matched` 为条件相同的位置，`paired` 只计双方都有数值者；零对时没有可比较的差值。种子或场景不同会返回 `sameFixture:false`。
- `archive` 只在显式调用后生成独立的 `[合成 / Synthetic]` 分析 Artifact，明示 `synthetic:true,rawInstrumentResponse:false`。保存所有已生成行、设置和质量，附可用阶段首轮、首个外轴档和首信号的候选预测与残差（应力按子阶段分开）；`comparison` 可选其他阶段、循环和 P 索引的对照摘要。重复调用不创建副本，不改原表。请按原工程流程保存文件。重新打开文件后可读已归档结果，不恢复临时任务；若要保留两次完整原始样本，两个模拟都要分别归档。
- `offline_literature_check` 接收游标、`pageId` 和 `conditions:[{path,value,unit,source}]`。逐项给出出处（文献和页码/图号），未知项省略，输出 `known,missing`。依赖项不全、单位不符、模板不支持时不能当作已匹配。完整后可按返回的 `edits` 审阅应用；在 `begin` 里附 `literature:{pageId,conditions}` 必须与该流程保存值一致。此入口只支持外部整理的结构化条件，不解析论文、不验证文献真实性或实机匹配。未提供的接线、器件限制、固件仍为未知。

## 复核

在装好项目已声明的 D3 7.9.0 和测试所用 Playwright 的临时工作区，`DKTS_DKDS_SOURCE` 指向原始固定 Core；`DKTS_CHROMIUM` 可指向本机 Chromium。

```sh
node --test tests/dkts-offline-*.test.cjs
node tools/build-same-source-preview.cjs "$DKTS_DKDS_SOURCE" ../preview
node tests/dkts-offline-routine-browser.cjs ../preview
node tests/dkts-17-offline-browser.cjs ../preview
```

桌面形态用真实本地 MCP JSON-RPC 分派，触屏形态用 Agent Kernel；本机静态资源由测试路由提供，拦截外部请求及 WebSocket。新脚本逐模板核对可见字段、失败不落盘、撤销重做、参数生效、旧结果不变、Core CSV 编解码、合成归档与工程重新打开，并在 C–V 界面操作双轴和反向段。这是两种浏览器形态的本地工具验收，不是在线模型、原生 Windows/Android 或实机验收。混合流程测试与 DC 示例分别检查改参前后 51 → 66 和 88 → 108 个合成记录，并读回器件批注及工程归档。实测数据、运行许可和未覆盖范围见[设备操作](4200-OPERATIONS.md)。
