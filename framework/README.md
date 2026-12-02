# 准备移到 DKDS 的框架代码

这里放通用代码，不含任何 4200A 或 KXCI 的测量逻辑。构建 DKTS 时装进 DKDS 的副本，DKDS 上游不会被改动。

- `files/`：新文件，文件夹与 DKDS 相同，原样复制。DKDS 已有同名文件时构建会停止。
- `hooks.cjs`：对 DKDS 已有文件的少量接线。找不到原文时构建会停止。

| 能力 | 文件 | 接到哪里 |
|---|---|---|
| 按结束符收完整回复 | `desktop/main-modules/tcp-frame.js` | `tcp-runtime.js`；Android 在 `DkdsLanTcp.template` 内 |
| 共用一条 TCP 连接 | `connectivity-center/interactive-tcp.js`、`interactive-tcp-panel.js` | 通信面板；能力名 `network.tcp.interactive` |
| 退出前询问 | `desktop/main-modules/close-guard.js` | 桌面退出流程；事件名 `dkds:prepare-to-close` |

## 插件怎样使用

- 完整回复：`network.tcp` 的 `exchange` 加 `responseTerminator:'nul'`。
- 共用连接：能力 `network.tcp.interactive` 的 `current/open/claim/release/exchange/close`；连接变化看事件 `communication:interactive-tcp`。
- 退出前询问：监听 `dkds:prepare-to-close`，调用 `event.detail.waitUntil(承诺)`。结果是 `true` 才会退出。

## 移到 DKDS 时

1. 复制 `files/`。
2. 把 `hooks.cjs` 的接线写进 DKDS 对应文件。
3. 删除 DKTS 里对应的文件和接线。

错误提示里的 KXCI 字样暂时保留，让行为与现有版本一致，移到 DKDS 时改成通用说法。
