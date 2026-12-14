# 4200 只读发现命令（R-20261214-003，阶段 6 的独立离线增量）

本次只增加查询。沿用 `studio.workflow` 和 DKTS 的领域命令注册；不新增 Core 服务、权限、事件重试或执行入口。每条命令都声明 `readOnly:true`、`destructive:false`、`replayable:false`，不扣运行次数、不写入工程、不会授权、创建计划或连接仪器。现有 `dkts.plan` 会写日志，不能当作只读接口。`dkts.start` 不接受这里的返回值作为运行凭证。

| 命令 | 请求例 | 实际范围 |
|---|---|---|
| `dkts.test_types` | `{}` | 与“新建测试”共用的 17 个内置模板、分组和仅编辑标记。不将旧项目可读取的 `iv` 误列为新模板，不据此断言设备支持。 |
| `dkts.page_schema` | `{"templateId":"time","offset":0,"limit":48}` | 或用 `pageId` 替代 `templateId`。当前存储结构（含休眠分支）及已知量纲，默认 48 条，单次 1–128 条。按 `nextOffset` 翻页；更改测试后从头读取。模板默认值来自临时 `model.add(model.initial(),...)`；现有页不返回保存的数值、名称或备注。 |
| `dkts.preview` | `{"templateId":"retention"}` | 或 `{"pageId":"page-1"}`。仅检查模板默认值或本工程保存值，不读取编辑器未提交草稿。复用 `dcSummary`、`stressCheck`、`timedSummary`、旧 `summary`。不调用持有会话、可能分配真实运行 token 的 `prepare` 或 `prepareRoutine`。 |
| `dkts.hardware_capabilities` | `{}` | 仅汇总当前会话缓存，复用既有 4200 槽位类型与 `portCatalog`。不触发扫描或连接。断连、核验中、库存更新中或读取失败时不返回旧模块。剔除序列号、会话令牌、地址、原始报文及测量行。 |

### 必须遵守的边界

- `storageType` 是存储类型，例如 `sampleStepS` 可能是字符串；不自动将显示值转成数值。未知或依赖模式的单位为 `null`。默认值不是硬件额定值或用户器件限值。当前 **不是** 完整编辑 schema：`completeValidationSchema:false`，未列出全部合法范围、依赖和可编辑白名单。不要把所有路径原样传给编辑命令。
- `preview` 始终 `canExecute:false`、`hardwareVerified:false`、`estimatedRunTimeS:null`。模型摘要通过不表示端口、接线、实装档位、补偿、硬件许可、器件限制或现场状态通过。由模型抛出的错误返回字段路径（未知为 `null`）、原因和建议；C–V 返回 `PLAN_ONLY`。未知目标或互斥参数错误拒绝请求。
- 计划时长不是实测机时。保持特性默认模板有 **10** 个读窗、**20** 个计划样本；PUND 的分段数、精确时钟、预计记录数也是不同量。DC 仅返回模型已核对的轴、预设和 Outputs；不从扫描段数倒推实际采集点数。未提供的量保持未知。
- `hardware_capabilities` 只报告此前已解析的槽位类别、型号、固件、端口和核验标记，不获取新数据。逻辑档位识别与实物核验分开；`wiringVerified:null`、`deviceLimits:null`，不承诺实际连接可达。缓存缺少关断确认时不能解释为已关断。
- 当前不包括写操作、撤销及流程编排、自动运行、质量结论、云端传输或提供商兼容性验收。不能把本页标成 I1–I5 或真机通过，也不从电流突变推断击穿。既有授权、运行、停止和恢复路径未调整。

### 验证和回退

在 DKTS 根目录运行 `node --test tests/dkts-offline-discovery.test.cjs`。使用真实插件模型、命令描述和协议解析函数，模拟工程与缓存。运行时仅允许查询本地状态；任何其他运行时调用、工程写入或传输调用立即令测试失败。未发往实际 AI/MCP 客户端或仪器。独立回退本增量，恢复 `integrations/dkds-native/{ai-workflow,plugin}.js` 的原始注册并移除本页与该测试；无需工程迁移或重置。
