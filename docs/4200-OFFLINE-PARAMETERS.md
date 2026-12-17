# 4200 离线参数编辑：从页面找字段，按同一笔事务修改

适用于 [离线创建](4200-OFFLINE-CREATION.md) 后的 17 类测试。以下是 Domain Command 名；通过 MCP 调用时把点换成下划线，例如 `dkts_offline_page_get`。**修改测试设置不是上机执行，也不改写既有测量数据。** 仪器、端子接线、实际量程与输出能力没有因离线校验而得到确认。

## 用法

1. 调 `dkts.device_list({})` 取得当前工程的 `tabId`、`revision` 和已保存测试的 `pageId`。检查正在操作的是正确页面。
2. 以这三个值调用 `dkts.offline_page_get`。每次 1–128 个字段，从 `offset:0` 开始；按返回的 `nextOffset` 读到 `null`。模板初始形状见 `dkts.page_schema`；那是存储结构，不是把所有键原样写回的许可。
3. 只发要改的字段。数值使用 JSON 数字，整数、布尔值、字符串按字段类型传；有单位就精确附上 `unit`，无单位则省略。可选的 `auto`、空串和表达式仅在字段允许时使用。数组下标从 0 起。每个路径只出现一次。
4. 模式、开关、增行和依赖项可同批提交，按切换后的类型和单位验证。模式切换后建议重读。有效的一批只保存一次、工程版本加一，原页面与历史记录不移动。失败不部分保存；按返回的 `issue.path`、`code` 和原因修正。工程版本过期、处于非空闲状态、有待提交的界面草稿等情况，先回到正确的已保存页面重读。
5. 先查 `edited`，再查 `validation.compiled`。合法参数可能超出离线回放预算或暂没有该组合的合成模型。此时可以保存设置，但**不能**把它当成已通过回放。继续用 [离线流程](4200-OFFLINE-ROUTINE.md) 的估算、模拟、分析和归档命令，不需要实机 `start`。

下面将默认 DC 页改为从 0 到 0.8 V 的 9 点扫描。示例的 `call` 是宿主已有的可写调用通道，`pageId` 来自选中的已保存 DC 页。

```js
const { tabId, revision } = await call('dkts.device_list', {});
const cursor = { tabId, revision, pageId };
let offset = 0;
const fields = [];
do {
  const block = await call('dkts.offline_page_get', { ...cursor, offset, limit: 128 });
  fields.push(...block.fields);
  offset = block.nextOffset;
} while (offset !== null);
const result = await call('dkts.offline_page_edit', {
  ...cursor,
  edits: [
    { path: 'dc.terminals.D.segments.0.method', value: 'points' },
    { path: 'dc.terminals.D.segments.0.stop', value: 0.8, unit: 'V' },
    { path: 'dc.terminals.D.segments.0.points', value: 9, unit: 'count' }
  ]
});
if (!result.edited) throw Error(JSON.stringify(result.issue));
const after = await call('dkts.offline_page_get', { ...cursor, revision: result.revision });
```

## 路径速查

以下是入口，不是静态总表。实际可写路径由当前模式、端子、段数、方法、副通道及旧项目形状决定。以页面返回的 `active`、`dependency`、`enum`、`allow`、`min/max`、开区间标记、`rule` 为准；跨字段约束仍由原生模型统一检查。

| 测试模板 | 编辑入口与联动 |
| --- | --- |
| `dc`、`transfer`、`output`、`dualgate`、`dualgate-sync` | `dc.preset` 交换优化/逐点配置；`dc.terminals.D/G/S/B` 下按实际可用端子，设角色、源模式、参考、限流/限压、量程、`segments.i` 的方法、常量/步进/点数/对数/列表/表达式。`dc.strategy` 控制扫描方向、积分、等待、限流点；`dc.outputs`、`dc.target` 控制输出与目标公式。`sweep.loops` 是单页循环。双栅虚拟 B 只供回放，不回写接线。 |
| `stress`、`bti`、`hci` | 上述 DC 读出设置，加 `stress.bias.<端子>`、`limitA`、`firstS/lastS`、`spacing`、`points`、`initial`、`monitor`、`monitorPoints`。 |
| `cv` | `terminals.i` 的源、角色、偏置、保护和量程；`sweep` 下 X/P 轴分段、重复、循环、延迟、速度；`targets.i` 的信号与量程。第二段起点跟随上一段终点。设置 `sweep.mode` 不自动追加回扫；要回扫，显式新增反向段。此页不提供不存在于模型内的 CVU 频率、交流驱动或实测电容。 |
| `time` | `timing.mode` 切换 SMU 定时、分段计划、PMU 偏置。`sourceModes`、`biasRelations`、`segments.i`、`events.i`、采样周期、积分、循环；PMU 走 `timing.pmu.biasSteps`、`biasPartner`。旧版 `native-fixed` 独立等待与点数，共享 `events.0.averageS`；`native-list` 用每段 `listPoints` 和 `listDelayS`。只有单段、各信号时序相同的旧计划可直接互切。 |
| `retention` | `timing.readType`、`instrument`、`sourceMode`、读出偏置与保护、SMU/PMU 量程与采样率、定时分布或 `timeline.i` 阶段、平均窗口和输出。读出端固定 D，旧保持偏置只能用 `timing.legacyBiasCleared:true` 清除。 |
| `pulse` | `timing.testMode`、`timing.smu` 或 PMU 主/副通道、波形与采集设置、`xSegments`、`secondary.segments`、`outputs`。首脉冲延迟用 `delayUs`，旧 `holdUs/baseDelayUs` 仅支持清零。 |
| `pund`、`pe-loop` | `timing.pund` 的电压、宽度、间隔、面积等；`timing.peLoop` 按 DHM、三角或写读方法编辑幅度、频率、唤醒、面积、厚度或阶梯/写读窗口。改预设会重建段表；高级 `timing.arb` 允许手工覆盖，不和预设混在一批。波形不再匹配后，不能继续按预设阶段解释。 |
| `endurance`、`prog-erase` | `timing.endurance` 的正负幅值、脉宽、间隔、次数、读取方式与时序、`extraStages.i`、伴随偏压。编程擦除的线性检查点跟随循环次数；自动生成的循环段表不是独立副本。 |
| `arb` | `timing.arb.blocks.i.loops` 与 `segments.j` 的起止电压、持续时间、采集开关和窗口。相邻边界联动；副通道 `timing.arbPartner` 可用独立电压或关系公式，时序和采集窗口与主通道共用。 |

- `variables.length`、`variables.i.name/unit/value` 编辑页面变量。清单行数通过各自的 `.length` 增减，缩短会移除末尾行；`.enabled` 切换伴随通道。它们是编辑操作，不是往工程中写入一个同名数组属性。
- 器件改名用 `dkts.device_edit`，测试改名用 `dkts.page_rename`，流程循环用 `dkts.routine_edit`，顺序用 `dkts.routine_reorder`。普通 I–V 跨测试族切换是原界面“类型”或既有 `dkts.page_edit` 的 `type`，备注仍走 `note`。名称、ID、工程归属、规格关联、备用配置、曲线结果、真实记录均不是离线参数路径。
- 共享端口以 `dkts.device_list` 的 `ports` 为准。更改工程级映射在端口界面做，不用单测试的 `terminals.i.resource` 或 `dc.bodyResource` 覆盖。界面显示的换算速率、实际边沿、总点数、生成阶段与有效时间由模型计算，不是互相独立的输入。
- 来源不完整的文献条件走 `dkts.offline_literature_check`，每条另带 `source`。未报告不等于零或默认值。此命令仅检查，不修改页面。

## 看精度时区分三层

- **存储**：`value` 反映模型保存的值，`inputValue` 是提交所需类型。已有十进制文本不会因图表格式化而改写；新 JSON 数值按 JavaScript 可表示精度保存，不承诺任意精度十进制。用例把 `1.2345678901234567` 写入终点和面积，再序列化并重新验证。
- **编程**：例如 PMU 偏置的 `edgeRequest` 请求 0.1%，默认示例经边沿约束得到 0.2%。切换到手工模式时，10 µs 的整段可分解为 9.96 µs 平台和两条 0.02 µs 边沿。ARB 例中原平台为 99.8 µs，不是 100 µs；拉长至 200 µs，20–90 µs 窗口依原比例与时钟变为 40.08–180.36 µs。硬件身份和实测时钟仍须另行核验。
- **显示**：科学计数、有效位数、刻度文本只用于展示。判断差异先看保存后的原字段，再看编译网格和窗口，不能从短标签推断存储截断。离线曲线是合成数据，不是实测。

回归：在仓库根目录运行 `node --test tests/dkts-offline-parameters.test.cjs tests/dkts-offline-routine.test.cjs`。
