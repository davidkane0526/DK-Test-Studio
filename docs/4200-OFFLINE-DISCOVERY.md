# 4200 离线发现与合成回放（R-20261214-003，阶段 6 的独立离线增量）

下表均为只读查询；异步回放的开始和取消另见后文，需可写工具通道。沿用 `studio.workflow` 和 DKTS 的领域命令注册；不新增 Core 服务、权限、事件重试或设备执行入口。表内命令都声明 `readOnly:true`、`destructive:false`、`replayable:false`，不扣运行次数、不写入工程、不会授权、创建计划或连接仪器。现有 `dkts.plan` 会写日志，不能当作只读接口。`dkts.start` 不接受这里的返回值作为运行凭证。

| 命令 | 请求例 | 实际范围 |
|---|---|---|
| `dkts.test_types` | `{}` | 与“新建测试”共用的 17 个内置模板、分组、仅编辑标记和按模式区分的候选硬件类别。不将旧项目可读取的 `iv` 误列为新模板，不据此断言设备支持。 |
| `dkts.page_schema` | `{"templateId":"time","offset":0,"limit":48}` | 或用 `pageId` 替代 `templateId`。当前存储结构（含休眠分支）及已知量纲，默认 48 条，单次 1–128 条。按 `nextOffset` 翻页；更改测试后从头读取。模板默认值来自临时 `model.add(model.initial(),...)`；现有页不返回保存的数值、名称或备注。 |
| `dkts.validate` | `{"pageId":"page-1","compareHardware":true}` | 先检查保存的模型；可选按当前缓存和 RPM 接线记录比对模块。不比较硬件时也可只传 `templateId`。模块匹配不是执行许可。 |
| `dkts.preview` | `{"templateId":"retention"}` | 或 `{"pageId":"page-1"}`。仅检查模板默认值或本工程保存值，不读取编辑器未提交草稿。复用 `dcSummary`、`stressCheck`、`timedSummary`、旧 `summary`。不调用持有会话、可能分配真实运行 token 的 `prepare` 或 `prepareRoutine`。 |
| `dkts.offline_compile` | `{"tabId":"<当前标签>","revision":3,"pageId":"page-3"}` | 使用 `dkts.device_list` 的最新游标和目标页 ID。在未核验的合成拓扑上，只读编译单页计划并返回点数和电压轴。不能提交任意程序、仪器信息、采样或票据。 |
| `dkts.offline_routine_compile` | `{"tabId":"<当前标签>","revision":3,"routineId":"routine-2"}` | 按已保存的顺序与循环次数预编译整个流程；可选 `diagnoseAll:true` 一次定位所有有问题的测试页。不会执行。 |
| `dkts.offline_simulate` | `{"tabId":"<当前标签>","revision":3,"pageId":"page-3","scenario":"cancel","cancelAfter":2}` | 重做相同的只读编译，在内存中生成带来源的合成样本。只检验点位、缺样和取消场景，不模拟器件物理或操作仪器。 |
| `dkts.hardware_capabilities` | `{}` | 仅汇总当前会话缓存，复用既有 4200 槽位类型与 `portCatalog`。不触发扫描或连接。断连、核验中、库存更新中或读取失败时不返回旧模块。剔除序列号、会话令牌、地址、原始报文及测量行。 |

### 必须遵守的边界

- `storageType` 是存储类型，例如 `sampleStepS` 可能是字符串；不自动将显示值转成数值。未知或依赖模式的单位为 `null`。默认值不是硬件额定值或用户器件限值。当前 **不是** 完整编辑 schema：`completeValidationSchema:false`，未列出全部合法范围、依赖和可编辑白名单。只有 `offlineEditor` 标注的子集支持批量带单位编辑。读取模板用 `templateId` 获取默认值；不要把所有路径原样传给编辑命令。
- `preview` 始终 `canExecute:false`、`hardwareVerified:false`、`estimatedRunTimeS:null`。模型摘要通过不表示端口、接线、实装档位、补偿、硬件许可、器件限制或现场状态通过。由模型抛出的错误返回字段路径（未知为 `null`）、原因和建议；启用流程回放的工作区对 C–V 和虚拟背栅返回 `fixtureOnly:true`、`hardwareMatch:unavailable`，可核对模型但不表示有相应硬件。未知目标或互斥参数错误拒绝请求。
- 计划时长不是实测机时。保持特性默认模板有 **10** 个读窗、**20** 个计划样本；PUND 的分段数、精确时钟、预计记录数也是不同量。`preview` 对 DC 仅返回模型已核对的轴、预设和 Outputs；不从扫描段数倒推实际采集点数。未提供的量保持未知。
- `hardware_capabilities` 只用此前缓存的槽位类别、型号、固件、端口与接线记录，不获取新数据。仅实装标识及额定类别经既有数据库匹配时返回额定值、出处；多个额定上限不可视为同时可用。逻辑档位识别与实物核验分开；`wiringVerified:null`、`deviceLimits:null`，不承诺实际连接可达。缓存缺少关断确认时不能解释为已关断。
- 表内命令不包括写操作、撤销及流程编排、自动运行、质量结论、云端传输或提供商兼容性验收。不能把本页标成 I1–I5 或真机通过，也不从电流突变推断击穿。后续新增的器件批注、混合流程、运行授权、归档读取和诊断见[设备操作](4200-OPERATIONS.md)。

### 单页离线预编译

- MCP 名 `dkts_offline_compile`。仅接受当前工程的 `tabId`、整数 `revision`、`pageId`，编译前后都核对游标。用的是已提交的工程模型，不含编辑草稿，也不表示工程已写盘。配置更新、撤销、切换标签后重新读取目录。缺字段、多余字段、过期版本或页不存在均拒绝请求。
- 首版限 DC、转移特性和输出特性的 Optimized 模式。单页、单周期、所在流程循环一次；单段单向线性电压扫描（步长或点数）或常量，Outputs 只选 Id，无自定义目标。D/G 对应 SMU1、SMU2，可对调；S 为 GNDU，B 为 None。仅提供两个合成通道号，未读取实际设备、接线、额定能力或授权状态。
- 成功：`schema:dkts.offline-compile.v1`、`compiled:true`，`points` 为该单页的计划点数，`x`、可选 `p` 给出端子、软件端口、单位、起止、步长和点数。另一端固定时 `fixed` 给出其设定值。默认转移、DC、输出页分别为 11、11、33 点。这些是规划值，**不是测量值或硬件保证**。
- 不支持的范围、模型错误、编译拒绝或编译结果不一致，返回 `compiled:false` 和 `issue:{code,path,reason,suggestion}`，不捏造点数。两种结果均为 `syntheticTopology:true`、`canExecute:false`、`hardwareVerified:false`、`estimatedRunTimeS:null`。不返回原始指令或运行票据，不入实测表，不降级为上机尝试。

### 流程离线预编译

要先确认「这段流程一共会计划多少个点」，用 MCP `dkts_offline_routine_compile`。调用 `dkts_device_list` 找到最新的 `tabId`、`revision` 和目标 `routineId`，常规调用只需这三项；可额外传布尔值 `diagnoseAll`（默认 `false`）。流程顺序、循环次数和参数只取已提交的工作区快照，不使用未确认的输入。修改、撤销或切换工程后重读游标。不能在请求里另给测试列表、循环次数、端口、能力或执行权限。

- 范围：同一流程 1–32 项，每项限上述单周期基础直流类型；流程整体可循环 1–10000 次。32 项是本离线工具的边界，不是仪器规格。直接使用生产流程编译器和未核验的合成双 SMU 拓扑，核对顺序、归属及点数；不按循环次数展开每一轮，不分配测量表。
- 例：先输出特性 33 点、再 DC 11 点，流程 3 轮。成功时 `compiled:true`，`stages` 按保存顺序列出 `index`（从 1 起）、`savedPageId`、`templateId`、`points`；`pointsPerLoop:44`、`loops:3`、`totalPoints:132`。这些都是计划值，实际到达的点数和时间未知。单页编译及合成回放仍不接受重复流程。
- 任一项不支持、配置错误、编译拒绝或结果不一致时，`compiled:false`，不返回局部点数或跳过失败项。可定位时 `issue.stageIndex`、`issue.savedPageId` 和 `issue.path` 标出出错项与字段。例如默认工程含时间页，不能只把 DC 页当成整段结果。先检查设置，不改为上机试跑。
- 想一次核查哪里有错，可传 `{"tabId":"<当前标签>","revision":3,"routineId":"routine-2","diagnoseAll":true}`。失败时按保存顺序给 `issues`（每个异常页最多一项），包含 `stageIndex`、`savedPageId`、`templateId`、`code`、`path`、`reason`、`suggestion`，兼容字段 `issue` 等于第一项。整段顺序或点数无法核对时只报告一个流程级问题，不猜是哪个页。仍不返回可用页点数、局部总数或时间。成功时与常规调用完全相同。
- 两种结果均为 `schema:dkts.offline-routine-compile.v1`、`canExecute:false`、`hardwareVerified:false`、`estimatedRunTimeS:null`，不会输出原生指令、原始测量行或运行票据。

### 合成样本回放（不是测量）

MCP 名 `dkts_offline_simulate`。使用与预编译相同的三个必填字段，另选一个明确的 `scenario`。每次重编译，不接受调用方提交的计划、记录、仪器状态或身份。单页计划最多 33 点，超出时拒绝整个场景，不截断。编译或范围不符合时返回 `simulated:false` 和 `issue`，没有样本；无效请求或过期版本直接拒绝。

| 场景 | 合成结果 |
|---|---|
| `full` | `fixture-full`：覆盖全部计划点，不表示实验完成。 |
| `short-read` | `fixture-partial`：只生成最前面的 `min(3, 计划点数−1)` 点，其余计为缺失，不补零。 |
| `cancel` | `fixture-cancelled`：仅此场景必须传整数 `cancelAfter`，范围从 0 到计划点数减 1，生成指定点数后不再生成后续样本。这是预设的取消边界，不是异步任务、真实停机或关断确认。 |

结果和每个样本都标明 `source:offline-fixture`、`synthetic:true`。样本序号从 1 起，X 先变，无 P 轴时 `pIndex:null`。夹具时间为序号除以 100 秒，夹具电流为序号乘以 10⁻⁸ 安；第二点为 C、第三点为 unknown、其余为 N。**这些量与器件、电压响应和真实采样时间无关。** `fixtureStatusCounts` 仅统计上述标签。`expected/received/missing` 分别表示计划、合成、缺失点数。

不生成仪器原始行，不经仪器准备、启动或停止，不创建运行或归档。插件不保存样本，可按同一工程版本和场景重算。宿主原有命令历史可记录请求及调用成功与否，不等于实测完成。独立的[协议解析对照](4200-OFFLINE-CREATION.md)仍只在测试中。单独核验：`node --test --test-name-pattern=offline_simulate tests/dkts-offline-compile.test.cjs`。

### 异步回放（只占用当前插件会话）

适用于先看到合成进度、再决定是否取消。不传场景或取消点，不调用仪器。工具名如下，MCP 将点替换为下划线。

| 命令 | 权限与必填字段 | 结果 |
|---|---|---|
| `dkts.offline_simulation_begin` | 写；`tabId, revision, pageId` | 按当前已提交页重新执行上述离线预编译。仅接受 1–33 点。正常返回 `running`、`received:0`、`simulationId`；编译或点数不满足时返回 `rejected` 和 `issue`，不分配 ID。 |
| `dkts.offline_simulation_status` | 只读；`tabId, revision, simulationId` | 查询当前状态、点数和已生成前缀的副本，不触发新样本。 |
| `dkts.offline_simulation_cancel` | 写；`tabId, revision, simulationId` | 仅取消这个合成回放，保留收到请求时已经生成的样本。对终态再次取消原样返回。不能停止测量或确认关断。 |

- 三条命令都不可重放。使用与开始时相同的工程、版本和调用通道。沿用现有 Agent / MCP 权限，**不**新增仪器许可。当前宿主只传工具来源和命令执行 ID，不区分同一通道的多个已认证客户端；`simulationId` 是关联标识，不是密码、授权或运行票据。
- 同时只保留一个回放。已有任务进行时拒绝重复开始。完成、取消或失败后可显式新开；旧 ID 随之失效。编辑、撤销、重做、工程重载或切换、插件停用均使当前回放失效，切回也不恢复。不会保存到工程、生成测量表、后台续跑或自动重试。宿主现有命令历史仍可包含请求字段和执行记录。
- 返回 `dkts.offline-simulation-task.v1`，样本、计数及来源同上。回调每次最多生成一个样本，按宿主时钟申请 250 ms 间隔，不是采集时间。全部生成则为 `completed`，未完成而取消为 `cancelled`。宿主计时器拒绝调度、时间回退到起点之前、或开始后达到 15 秒仍未完成，返回 `failed`、`issue` 及已生成前缀。超时在下一次回调或有效查询、控制时判定；页面挂起期间不保证准时回调。完成仅表示合成点齐全。
- 复核：`node --test tests/dkts-offline-compile.test.cjs tests/dkts-offline-create.test.cjs`；按[离线创建说明](4200-OFFLINE-CREATION.md)生成同源预览，再用 `node tests/dkts-offline-async-browser.cjs <预览目录>` 验证本地 JSON-RPC 与 Agent 来源 Kernel。仅回退此增量时恢复 `ai-workflow.js`、`plugin.js` 及配套测试、说明，保留原同步夹具。

### 验证和回退

在 DKTS 根目录运行 `node --test tests/dkts-offline-discovery.test.cjs`。使用真实插件模型、命令描述和协议解析函数，模拟工程与缓存。运行时仅允许查询本地状态；任何其他运行时调用、工程写入或传输调用立即令测试失败。未发往实际 AI/MCP 客户端或仪器。独立回退本增量，恢复 `integrations/dkds-native/{ai-workflow,plugin}.js` 的原始注册并移除本页与该测试；无需工程迁移或重置。

预编译增量可单独运行 `node --test tests/dkts-offline-compile.test.cjs`，再按[离线创建说明](4200-OFFLINE-CREATION.md)做隔离浏览器对照。测试不提供运行时、数据写入或通信接口。仅回退该增量时，恢复 `ai-workflow.js`、相关测试和说明即可，旧 `preview` 不变。

### 新增：第 11 项整段流程

[整段离线闭环](4200-OFFLINE-ROUTINE.md) 在同一工作流中另有 `offline_routine_begin` 等命令。这里原有的单页回放仍为 33 点；整段支持分批读取、改参对照和明确标记的合成分析归档。`test_types` 增加离线操作目录，`page_schema` 首批附 `offlineEditor`。17 类模板的当前参数请从 [offline_page_get](4200-OFFLINE-PARAMETERS.md) 分页读取。整段模拟用 `offline_routine_estimate`，不要把旧 `offline_routine_compile` 直流编译器的范围当作模拟清单。
