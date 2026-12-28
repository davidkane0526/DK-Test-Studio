# 在 Keithley 4200A 安装 DKTS SMU 脉冲用户模块

## 当前桌面版（推荐）

在装有 Keithley KULT 的 4200A 本机运行 DKTS（Electron 或 Tauri），打开「插件管理器 → Keithley 4200A」看状态，不需要单独下载 CMD。后台优先使用 4200A 插件 ZIP 中的固定版本资源，安装 `DKTSsmu` 的 `Smupulse`、`Smupulselist`、`Smutimed` 和 `DKTSCoRunCompile` 的 `PmusmuCorun`。

- 「资源等待空闲」：先结束测试，再退出 KXCI/Clarius；主机会重试，不要在测量中关闭它们。「资源已就绪」后重新启动 KXCI，再执行测试。
- 「需在设备上安装」：确认是在 4200A 本机运行 Windows 桌面版，且已装原厂 KULT；不会从远程电脑往仪器静默复制。
- 「资源安装失败」：核对 KULT 本机工具链、是否有同名但不同内容的自定义库。不删除原用户库；旧宿主纠正原因后可重启桌面版再尝试。单凭该徽章不能确认硬件返回或测量精度。

## 旧版或单独源码包：手工安装

1. 把本文件夹的 `install-DKTSsmu.cmd`、`install-DKTSsmu.ps1`、`Smupulse.c`、`Smupulselist.c`、`Smutimed.c` 五个文件拷到 4200A 上的同一个文件夹。
2. 关闭 Clarius 和 KXCI，双击 `install-DKTSsmu.cmd`。
3. 看到 `OK. DKTSsmu ... is installed.` 后重新打开 KXCI。失败时把同目录的 `install-DKTSsmu-*.log` 发回来。

脚本用 KULT 命令行（`kult new_lib`、`kult bld_lib`）建库并构建，不打开 KULT 界面，不驱动任何输出。它只写 `C:\s4200\kiuser\usrlib\DKTSsmu`；已有同名库先备份到 `C:\s4200\kiuser\DKTSsmu-backup-<时间>`。两个 `.c` 文件已是完整的 KULT 模块源文件，参数表和描述都写在文件头注释里。`kult.exe` 构建失败时也返回 0，脚本以是否生成新的 `DKTSsmu.dll` 判断成败。PATH 里有 Git／MSYS 的 `sh.exe` 时 KULT 的 CMake 会拒绝构建，脚本会先把这些目录移出 PATH。

## 手动安装

「时间扫描 → 时间偏置 · SMU」调用 `DKTSsmu/Smutimed`：按段时长由仪器计时切换输出（边沿优先），电流固定档（按限流选），读数排在每段末尾；被下一个边沿挤掉的读数记为空，不补数。Pulse I–V 的两个模块收到电流档 0 时自动换档。

Windows DKTS 的「类型 → Pulse I–V」匹配直连 SMU 时，单段调用 `DKTSsmu/Smupulse`，分段调用 `DKTSsmu/Smupulselist`。仪器端两个模块可装在同一个 `DKTSsmu` 用户库。已有 `Smupulse` 的仪器只需为多段添加 `Smupulselist`。

1. 在 4200A 上，用与实装 Clarius 配套的 KULT 打开或创建用户库 `DKTSsmu`。新建所需模块，返回类型为 `int`。使用以下顺序添加参数。
2. 保留 KULT 自动生成的函数声明和 `keithley.h`。按模块名把 [Smupulse.c](Smupulse.c) 或 [Smupulselist.c](Smupulselist.c) 中 `USRLIB MODULE CODE` 与 `USRLIB MODULE END` 之间的代码复制到代码区。`Smupulse` 的 Description 写 `DKTS_SMU_PULSE_ABI_1`，`Smupulselist` 写 `DKTS_SMU_PULSE_LIST_ABI_1`。
3. 保存后执行 KULT 的「Build Library」，确认无构建错误。重新启动仪器上的 KXCI。在 Windows DKTS 装入 0.8.53 插件并重启。核验 4200A 型号及接线后打开对应测试，单项运行前由 DKTS 查询模块描述。
4. 实机验收时记录漏极和栅极的物理波形、实际保持时间、不同量程下的读数、正常结束和停止后的关断。初次验收用已知负载。记录 `GD`、`EX`、`SP`、`GN`、`AB` 和关断的实际响应，方便核对该固件的 KXCI 行为。

| 名称 | 类型 | 方向 | 说明 |
|---|---|---|---|
| drain | long | Input | SMU 编号 1–8 |
| gate | long | Input | 0 表示关闭，或 SMU 编号 1–8 |
| start | double | Input | 仅 `Smupulse`，起始电压 |
| stop | double | Input | 仅 `Smupulse`，结束电压 |
| levels | D_ARRAY_T | Input | 仅 `Smupulselist`，按运行顺序传入漏极设定电压 |
| points | long（单段）／int（分段） | Input | 总点数 1–256。`Smupulselist` 用 KULT 为 levels 生成的长度参数，改名为 points |
| onms | long | Input | 导通时间，整毫秒 |
| offms | long | Input | 关断等待，整毫秒 |
| gatev | double | Input | 固定栅压 |
| dlim | double | Input | 漏极限流 |
| dvr | double | Input | 漏极固定电压档 |
| dir | double | Input | 漏极固定电流档 |
| glim | double | Input | 栅极限流，关闭时传 0 |
| gvr | double | Input | 栅极固定电压档，关闭时传 0 |
| gir | double | Input | 栅极固定电流档，关闭时传 0 |
| token | long | Input | 本次任务标识 |
| vd | D_ARRAY_T | Output | 脉冲结束前的漏极实测电压 |
| vdsize | int | Input | KULT 为 vd 自动生成的长度参数，改名为 vdsize |
| id | D_ARRAY_T | Output | 与电压同时测得的漏极电流 |
| idsize | int | Input | KULT 为 id 自动生成的长度参数，改名为 idsize |
| elapsed | D_ARRAY_T | Output | 该点 mpulse 返回后读取的仪器计时器 |
| elapsedsize | int | Input | KULT 为 elapsed 自动生成的长度参数，改名为 elapsedsize |
| receipt | long* | Output | 模块完成采集且复位输出后回传的本次任务标识 |

两个模块均使用 0 V 的漏极关断基线、可选独立 SMU 固定栅压，以及 GNDU 源极。分段在一次仪器执行中按顺序完成，栅压保持至整次执行结束，仪器计时器连续。电压档和固定电流档由已核验的 SMU 及限流值决定。最多 16 段、总计 256 点，导通及关断等待分别为 5–20,000 整毫秒，设定等待合计最多 120 s。硬件极限、实际波形、停机以及长电压表在实装固件上的 KXCI 传输需现场验收。栅压列是设定值，仪器计时器在每次采样后读取。

原厂资料见 [KULT Rev D](https://download.tek.com/manual/4200A-KULT-907-01D_Programming_May_2024.pdf)、[LPT Rev D 的 mpulse、delay、meast 和 devint](https://download.tek.com/manual/4200A-LPT-907-01D_LPT_May_2024.pdf) 与 [KXCI Rev E 第 4 节的 EX 数组示例](https://download.tek.com/manual/4200A-KXCI-907-01E_March2025.pdf)。
