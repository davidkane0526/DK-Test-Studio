# 4200 插件手动更新交接复检

R-20261214-003 · 阶段 6 / §11.4 局部检查点，非发布或实机验收。

- 基线：DKTS `59e00a81ffaa527d5896dc2a465383f05b107ce2`，DKDS `da9902456adfa3716981fb8929c9f991a086bb0d`。
- 复现：原手动更新在下载前取得安装函数，下载和 SHA-256 校验后仍使用旧引用。离线暂停下载再切至忙碌、暂停摘要计算再切至关断不明、等待中撤销宿主安装能力，三种情况旧代码均进入了内存中的模拟安装入口。6 项新增回归原先通过 2 项，另 1 项失败是未在进入宿主前复查的时序断言。
- 调整：保留原有预检，校验完毕后再次调用同一 `assertPluginInstallAllowed()`，仅使用它即时返回的函数。复检拒绝不写待重启版本，不自动重试。恢复空闲后用户可重新触发。与自动化通道已有复检一致，没有修改下载、摘要、版本政策、测量、停止或关断流程。
- 能证明的边界：在真实插件处理器和固定 Core 的 `package-check-runtime.js` 包装器中，最后一次模拟状态读取与进入模拟宿主函数之间没有 `await`，入口早于该次状态读取排队的微任务。五次独立 Node 合成观测为 9,791 至 14,926 ns，中位数 10,531 ns；另一次并发组合测试观测为 152,782 ns。起点在状态回调内，终点为内存宿主入口，不是生产延时上限或关断响应时间，测试不设耗时阈值。
- 仍未覆盖：宿主 `src/core/plugins/kernel/modules/package-runtime.js` 的 `installGeneratedPluginPackage` 进入后仍有异步校验与写入；这不是互斥租约，不能保证直至写盘完成都不启动测量。未调用安装服务、真实网络或仪器，未测试安装、重启生效或硬件保护结果。

将 DKTS 的 `DKTS_DKDS_SOURCE` 指向固定的 DKDS 源码目录后运行：

```sh
node --test tests/dkts-manual-update-guard.test.cjs tests/dkts-plugin-install-tool.test.cjs tests/plugin-update-pending.test.cjs tests/plugin-sdk-contract.test.cjs tests/dkts-instrument-protection.test.cjs
```

本次离线结果：上述 17 项全部通过；另取 5 轮新增 6 项均通过。合成元数据与包字节使用内存桩，哈希使用 Node WebCrypto；不连接仪器、不发命令、不改变用户安装或设置。
