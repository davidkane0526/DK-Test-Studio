# 4200 设备操作、运行记录与验证边界

## 从哪里开始

在支持操作发现的 Core 上，调用 `core.capabilities.list({"operationProvider":true})`，在 4200 的 `studio.workflow` 查看 `metadata.operationProvider.operations`。每条记录指向原有领域命令；角色不代表授权。旧 Core 仍可直接用命令。MCP 名把点换成下划线，例如 `dkts_run_data`。没有第二套执行器。

1. 调 `dkts.device_list` 读取当前工程、器件、端口和编辑游标。调 `dkts.test_types` 读 17 个内置模板及候选模块类别；`dkts.page_schema` 传 `templateId` 查默认值，传 `pageId` 查已有结构。它不是所有合法参数的完整修改契约。仅对标明的编辑字段使用对应单位、范围与依赖。
2. `dkts.device_annotate` 示例：`{"tabId":"<当前标签>","revision":3,"deviceId":"<器件 ID>","fields":{"structure":"双端读出","references":"图 2b"}}`。可选文本字段为 material、structure、geometry、wiring、limitsNote、references、notes，各最多 2048 字符，空值清除。操作可撤销。用 `dkts.device_context({"deviceId":"<器件 ID>"})` 回读版本、批注、软件端口与同一器件的历史引用。批注不是物理接线证明或提高输出限值的方式。
3. 调 `dkts.preview` 做模型预览；`dkts.validate({"pageId":"<已存测试 ID>","compareHardware":true})` 不扫描、不申请令牌。缓存不足时 hardwareMatch 为 unknown，缺模块或路径时为 unavailable，匹配也仅是 module-candidates-only。模块额定值来自现有资料库；用户登记的 KCon/RPM 映射不等于探针实接。不能把仪器额定当作样品上限。
4. 只做模拟时按[流程教程](4200-OFFLINE-ROUTINE.md)使用 `offline_routine_estimate` 和 `offline_routine_begin`。17 个模板均有离线模型和[参数编辑](4200-OFFLINE-PARAMETERS.md)。C–V 仅回放偏压与合成电容，双栅可显式使用虚拟背栅。脉冲窗口不是 ADC 记录，这些结果均不代表实测、接线或上机验收。

## 实测许可与状态

- 实测前必须在客户端检查所选器件、保存的流程及每页参数、接线、允许电压、电流、功率、脉冲和累积应力。客户端单独确认，默认 1 次、10 分钟。授权绑定工程、仪器与会话、当前保护配置、器件、流程及端口。改变条件后重新检查并授权。只允许缩减已同意的保持采样时刻，或在不改变偏置段的情况下不缩短 SMU 时间采样间隔。仍需原有运行前校验。这里没有自动推断器件限值。
- `dkts.plan` 有日志写入，不是只读预览。核对计划后，`dkts.start` 建议为每次预期启动传独立的 `requestId`（1–96 字符）。同工程、来源、目标和请求号可取回既有回执，不重复启动。遇到状态不确定时先查 `dkts.status`、`dkts.run_record`；不承诺断电跨进程恰好执行一次，不自动重跑。旧会话的计划需重建。
- `dkts.trace`、`dkts.wait` 查询活动运行。可用 `dkts.stop` 停止。授权取消、过期、切换工程等不等待模型回复。查 `dkts.run_diagnostics({"runId":"<运行 ID>"})` 核对异常与归档。`shutdownEvidence` 为 confirmed、failed、unknown 或 not-started；只有已在仪器侧核查的记录是 confirmed，发过命令不是物理确认。失败或未知时应现场检查，不自动续跑。

## 读原始数据，不从图上反推

先由 `dkts.run_record` 取该次运行的 artifactIds，再取首批：

```json
{"runId":"<运行 ID>","artifactId":"<该运行的原始表 ID>","offset":0,"limit":32,"includeSettings":true}
```

调用 `dkts.run_data`，下一批带回返回的 revision，以 nextOffset 作为 offset，直到 nextOffset 为 null。每次 1–128 行。版本变化重新从头读。只接受当前工程中属于该运行的原生采集表，不接受合成分析结果。区分时间来源、设定与回读、状态与缺值；null 不是零。采集到的非显示列单独分块保留，原始响应是否存在见 rawResponseIncluded。旧工程无法补回当时未记录的信息。导出普通数值保留可无损往返的参考样式，否则输出足以还原存储值的有效数字。软件数值往返不证明仪器精度。

质量计数是收到的记录及其状态，不将限流、跳变、未知或不完整记录自动判为击穿。估计点数、计划时长、模拟、实际回执和最终精度必须分别核对。
