**简体中文** · [English](README.en.md)

# 编译协议 v1 与本机模拟器

[JSON Schema 2020-12](v1.schema.json) 定义单帧结构。[八个合成示例](v1.examples.json) 供不同语言实现复用。示例中的成功、诊断和调度失败是独立场景。

在仓库根目录使用 Node.js 24.16 或更新的 24.x 版本。演示和协议测试只用 Node 内置模块与仓库源码。最后一条回归命令需要已按锁文件安装的 `prototype` 依赖。

```sh
node tools/pilot/worker/protocol-simulator.mjs --demo
node --test "tools/pilot/worker/protocol*.mjs"
node --test prototype/tests/compile-service.test.mjs prototype/tests/compile-studio.test.mjs
```

演示先收到快照成功，再收到工作台诊断。输出仅含任务类型、结果分类、模拟耗时和源码 UTF-8 字节数。日志不含 ID、路径、正文、依赖、产物、原始诊断或异常。

## 交互约定

- 每帧是 UTF-8 JSON，严格区分大小写，拒绝未知字段和版本。`version` 固定为 `1`。`kind` 为 `studio` 或 `snapshot`。消息类型由 `message.type` 指定。整数限制在 JSON 安全整数范围。
- 核心分配一次性 `requestId`。同一编辑流中，`revision` 随每次编辑递增，重试沿用原版本和输入并分配新 ID。所有回包、查询与取消均匹配任务类型、ID 和版本。`deadlineMs` 是绝对 Unix 毫秒时间，含排队和执行，到点即超时。模拟器时钟默认从 0 开始。
- `compile` 只传虚拟文件和授权引用。`entry` 必须精确匹配文件路径，路径忽略大小写后唯一。路径使用相对正斜线形式。拒绝业务会话、数据库路径、站点密钥、主机路径和远端地址参数。正文与产物始终作为不可信文本处理，文本中的地址没有访问权限。
- 工作台的 `dependencies` 为空。快照的每个 `ref` 和 `name` 在本任务中唯一，指向公开别名 `alias`（`@/…`）或同作者模块 `creator`（短名）。`sha256` 为授权源码 UTF-8 字节的 SHA-256 小写十六进制摘要。核心维护本地授权表，逐次复查分组、名称和摘要。
- 只有运行中的快照能发 `dependency` 查询。`queryId` 在本任务中唯一。`dependencyResult` 原样带回查询 ID 和引用。未授权或不匹配时 `source` 为 `null`。过期、已取消或重复查询直接丢弃。查询不接受任意路径、网址或业务标识。
- `result` 的 `ok` 带模拟文本产物 `code` 和 `styles`。`issue` 带虚拟文件、从 1 起算的行列、分类和至多 240 个字符的提示，文件必须属于该任务。`busy`、`timeout`、`unavailable` 只带错误分类。

## 用模拟时钟复现竞态

[模拟器](../../../tools/pilot/worker/protocol-simulator.mjs) 的 `open` 为单个编辑器、作品版本或目录项建立隔离范围。核心在提交前授权，交付前复核会话、账号、版本、可见性与权益，缓存命中也要复核。`authorize` 回调和依赖表留在核心侧。编译器只转换文本，预览代码仅在浏览器隔离帧中执行，令牌和 CSP nonce 由核心按次生成。

1. `submit` 提交任务。相同 ID 的相同在途请求只登记一次。同一范围、版本、输入与截止时间的不同请求共享任务。`cancel` 仅移除对应等待者，最后一个等待者离开时释放槽位。
2. 两类任务独立限流，使用有界内存 FIFO。模拟默认工作台两槽、无排队，快照一槽、一个等候位。可分别设置 `limit` 和 `queueSize`。`running` 查看当前任务，`lookup` 模拟依赖读取，`advance` 推进毫秒数，`complete` 注入合成结果，`exit` 模拟编译器退出。
3. `take` 单独进行交付检查。尚未完成、已取消或已消费时返回 `undefined`，旧版本或授权失效时返回 `null`。只有交付时仍有效的成功产物进入该范围的单项缓存。新版本使旧产物失效，即使新版未获准运行。

## 现有入口的错误映射

| 入口 | 情况 | 对外行为 |
| --- | --- | --- |
| `POST /api/studio/preview` 和 `GET /api/community?item=…&preview=1` | 队满 | HTTP 429，`{error}`，`Retry-After: 1` |
| 同上 | 执行或排队超时、编译器退出或不可用 | HTTP 503，`{error}`，`Retry-After: 1` |
| 同上 | 定位诊断 | HTTP 200，`{issue}`，不附调度重试头 |
| `GET /api/21st/{id}/preview` | 快照编译失败、队满、超时或退出 | 内部返回 `null`。仍有访问权时返回 HTTP 200 隔离 HTML，由页面发送 `{type:"swan:unavailable",reason:"compile"}` |

授权失败由核心原入口处理。工作台会话失效或切换账号分别为 401 或 409，已发布作品失效或快照下架、目录版本变化为 404。此时不交付预览或降级页。参见[服务入口](../../../prototype/server.mjs)、[工作台](../../../prototype/src/studio.mjs)、[调度错误](../../../prototype/src/compile-pool.mjs)、[快照隔离帧](../../../prototype/src/preview-frame.mjs)和[现行编译模式](../../../docs/pilot/54.md)。

本实验不启动网络、线程或真实编译器，不替换站点产物或默认服务。模拟容量只用于复现测试。回退时移除本目录和新增的 `tools/pilot/worker/protocol*.mjs` 即可，现有编译模式、网络权限与 CSP 均保持原样。
