# 日志安全合成样例与断言

所属 [#167](https://github.com/ithtelab/swan-ui/issues/167) 的后端迁移试点，任务 [#183](https://github.com/ithtelab/swan-ui/issues/183)。

这里只放**离线测试素材和纯检查函数**，不新建日志平台，不读取、扫描或上传现有服务日志，也不修改 `apps/api` 或其他生产代码。后续接线前先用这些样例复核公开字段和拒绝语义。

## 文件

| 文件 | 用途 |
| --- | --- |
| `fixtures.json` | 跨语言读取的唯一数据来源：允许字段、5 个合成占位标识、4 个正常场景、7 个拒绝样例 |
| `log-safety.mjs` | `sanitizeLogEvent`（只投影允许字段）、`assertPublicLog`（校验拟公开输出）、`LogSafetyError` |
| `log-safety.test.mjs` | Node 内置测试库回归，覆盖正常事件、占位泄漏、未知字段、异常信息和失败提示不回显值 |

复查命令（仓库根目录）：

```sh
node --test "tools/pilot/log-safety/*.test.mjs"
```

## 允许字段（固定列表）

| 字段 | 要求 | 示例 |
| --- | --- | --- |
| `action` | 小写点分操作名 | `gallery.list`、`order.process` |
| `route` | 路由模板，不含查询串、空格或 `@` | `/api/orders/:orderId/process` |
| `status` | 整数 100–599 | `200`、`403` |
| `durationMs` | 整数毫秒，0–3,600,000 | `38` |
| `correlationId` | 小写字母/数字/连字符，8–64 位，无业务含义 | `log-normal-0001` |
| `errorCode` | 可选，小写 snake_case 失败类别 | `permission_denied`、`compile_failed` |

未知字段、嵌套对象、数组、`Error` 对象和异常消息默认排除，不会进入 `sanitizeLogEvent` 的返回值。允许字段的值若包含占位标识或不符合格式，也会被清理函数省略；`assertPublicLog` 会把这类拟公开输出判为失败。

## 合成事件与占位标识

`fixtures.json` 的四个场景分别对应：正常请求（`normal-request`）、权限拒绝（`permission-denied`）、编译失败（`compile-failed`）、订单处理（`order-processed`）。每个原始事件都故意混入下列自创占位值（全部是假数据）：

| 类别 | 占位值 |
| --- | --- |
| 凭证 | `SYNTHETIC_CREDENTIAL_6f2a1c9d` |
| 用户邮箱 | `SYNTHETIC_EMAIL_8b3d@example.invalid` |
| 查询内容 | `SYNTHETIC_QUERY_4e7a2b` |
| 私稿 | `SYNTHETIC_DRAFT_9c2b7e` |
| 订单备注 | `SYNTHETIC_ORDER_NOTE_5d1e8a` |

测试会检查这些占位值出现在**顶层字段、嵌套对象、异常消息、允许字段**时，拟公开输出都会失败；正常事件只输出 `expected` 中的允许字段。失败提示固定为：

```text
case "<caseId>": field "<field>" failed [<category>]
```

只包含用例标识、字段名和检查类别（`invalid-event`、`unknown-field`、`missing-field`、`invalid-type`、`invalid-format`、`sensitive-value`），**不回显字段值**；非法用例名显示为 `<case>`，非法字段名显示为 `<unknown>`。

## Go 与 Node 复用同一套样例

| 共享内容 | Node 端（本目录） | Go 端（后续测试或编译服务契约测试） |
| --- | --- | --- |
| 允许字段与必填字段 | `log-safety.mjs` 导出 `PUBLIC_LOG_FIELDS` / `REQUIRED_LOG_FIELDS`；测试断言与 `fixtures.json` 一致 | `encoding/json` 读取同一 `fixtures.json` 的 `allowedFields` / `requiredFields`，用 `map[string]any` 或带 JSON tag 的扁平结构投影；不要增加嵌套输出字段 |
| 正常/失败场景 | 逐个读取 `cases[].event`，调用 `sanitizeLogEvent` 后与 `cases[].expected` 深比较 | 读取同一 `cases`，用相同字段规则投影，再与 `expected` 逐字段比较；四个场景 ID 不重复维护 |
| 占位标识 | 把 `sentinels` 传给 `assertPublicLog`；大小写不敏感扫描字符串值 | 把同一个 `sentinels` 对象的值作为只读样本；扫描拟公开输出中的标量字符串，命中即失败且日志只输出用例/字段/类别 |
| 拒绝样例 | 遍历 `rejections[]`，断言 `LogSafetyError` 的 `field` 与 `category` | 遍历同一 `rejections[]`，断言错误码/字段/类别一致；不要把 `output` 的敏感值格式化到失败文本 |
| 失败输出形状 | `case "<caseId>": field "<field>" failed [<category>]` | 使用同一文本模板；只保留合成用例名、字段名和类别 |

Go 端只需在测试中按仓库路径读取 `tools/pilot/log-safety/fixtures.json`（例如从模块测试目录解析仓库根），用 `encoding/json` 解析，不需要复制一份样例或调用 Node 进程。JSON 字段名和值都是跨语言可读的普通标量；`version: 1` 用于以后显式演进格式。

## 范围与未测项

- 不接入 `prototype/src/service-status.mjs` / `health-center.mjs` 或 Go API，不实现日志平台。
- 不验证真实日志轮转、压缩、上传、脱敏后的持久化；这些在样例复核和实际接线时另测。
- 只使用合成数据与本地测试，不连生产、不发起网络请求。
