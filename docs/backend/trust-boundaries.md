[天鹅 UI](../../README.md)　/　[架构](../architecture.md)　/　**简体中文** · [English](trust-boundaries.en.md)

# 后端迁移的信任边界与验收矩阵

作品上线后，作者把新版存为草稿，并取消了新版的 AI 授权。此时作者能预览新稿，访客只能看到已审核的旧版，AI 能否读取仍取决于旧版的许可。新版通过审核后，AI 再次请求时就应拿不到源码，即使上次请求命中了缓存。这个过程可用[工作台测试](../../prototype/tests/studio.test.mjs#L399)复查。

**当前基线**　[Node 演示](../../prototype/server.mjs)与 SQLite 仍负责全部演示业务写入。[权限对照](../pilot/58.md)只替换两项读取，[预览编译](../pilot/54.md)默认在进程内运行，可选工作线程。[整站许可](../../LICENSE)适用于公开的 [Go 服务与 Node 编译器源码](../../backend/README.md)。默认的 `swan-api` 只提供健康检查，`swan-pilot` 用于本地合成演练。

**生产隔离**　下图是[迁移评审](https://github.com/ithtelab/swan-ui/issues/170)的目标架构，目标主库为 PostgreSQL。源码公开和本地测试通过都不能证明已完成生产隔离或切流。外部 PR 按不可信输入处理。测试只用隔离环境与合成数据，禁用生产连接、真实凭证、私有请求镜像、邮件发送和真实交易。

从[迁移清单](migration-map.md)选一个接口，按[审查流程](review.md)复查下表中的相关行。进度见[迁移总任务 #167](https://github.com/ithtelab/swan-ui/issues/167)和[源码公开与审查 #190](https://github.com/ithtelab/swan-ui/issues/190)。

## 一次请求经过哪些边界

箭头表示数据流。虚线表示演练中关闭的外部调用。队列和对象存储按需引入。

```mermaid
flowchart LR
  Web["网页与分享访客"] <-->|请求与可见字段| Core["核心服务<br/>验证身份与授权<br/>独占业务写入"]
  Staff["运营后台"] <-->|按角色操作| Core
  AI["AI 客户端"] <-->|只读 HTTP 与 MCP| Core
  Core <-->|读写授权范围内的数据| Store["主库与私有对象存储"]
  Core -->|追加脱敏事件| Audit["审计记录"]
  Core -->|任务引用与版本，不含源码| Queue["异步队列"]
  Queue -->|限时任务| Worker["Node 编译器"]
  Worker <-->|获准的输入与产物| Core
  Core -->|复核后交付| Preview["独立预览源<br/>无主站凭证"]
  Core -.->|仅用本地模拟器| External["第三方服务"]
```

- **身份与写入**　核心服务核验会话、账号状态和操作权限。浏览器写请求还要核对来源和账号绑定。客户端提交的账号、角色或对象编号不能授予权限。每组业务数据同时只允许一个写入方，后台也须经过同一授权流程。
- **读取与交付**　按当前请求者、对象、动作、许可范围和版本筛选字段。公开分享不继承板主的购买权益。AI 来源须在网页公开范围内，社区作品还须明确允许 AI。登录名、内部账号编号、私稿和付费源码不得进入公开分享或 AI 结果。公开封面与私有源码分开存储。
- **编译与执行**　队列只传任务引用、版本、幂等键和期限。核心服务在取件和交付时复查原请求者的权限。编译器只取本次获准的虚拟文件和依赖，只转换文本。独立预览源在沙盒中执行产物。两者都不接收主站 Cookie、数据库凭证或业务写权限。
- **审计与外部调用**　审计只追加必要的时间、操作者代号、对象代号、动作与结果，按权限读取。日志、公开报告和第三方请求都排除会话、分享凭证、源码和支付明细。第三方返回值须先校验，不能直接改变授权或账本。

## 每个迁移 PR 要证明什么

按改动选取相关行。前三个行为列是验收要求。最后一列链接现有测试或独立演练，**缺口**标明这些证据尚未覆盖的目标场景。

| 控制项与责任模块 | 允许 | 拒绝 | 失败处理 | 现有证据与缺口 |
| --- | --- | --- | --- | --- |
| **会话撤销**<br>账号 | 有效会话读取本人资料 | 退出、过期、停用或角色变更后的旧会话 | `/api/me` 返回 200 和 `user: null`，受保护请求返回 401 | [身份对照](../../prototype/tests/access-migration.test.mjs) · [撤权](../../prototype/tests/ops-roles.test.mjs#L154)<br>**缺口**　跨实例即时撤销 |
| **后台与审计**<br>运营权限 | 审核员处理投稿，审计员只读 | 自审、越权写入、账号不符 | 越权返回 403，账号冲突返回 409。角色审计失败时回滚变更 | [角色矩阵](../../prototype/tests/security-role-matrix.test.mjs) · [审计回滚](../../prototype/tests/ops-roles.test.mjs#L256)<br>**缺口**　独立审计存储故障 |
| **跨账号项目板**<br>项目板 | 板主按修订号写入，有效分享只读公开字段 | 他人读写私板、已撤销的分享、导出源码 | 私板越权或分享失效返回 404。修订冲突返回 409，保留原板 | [账号隔离](../../prototype/tests/project-boards.test.mjs#L186) · [分享与导出](../../prototype/tests/boards-audit.test.mjs#L79)<br>**缺口**　迁移后分区与封面归属 |
| **未发布草稿**<br>工作台与审核 | 作者编辑，授权审核人查看送审版 | 新稿标题、封面或源码提前公开 | 过期写入返回 409。撤回送审后仍显示上次获批版本 | [版本隔离](../../prototype/tests/studio.test.mjs#L399) · [撤回](../../tools/pilot/access/scenarios.mjs#L174)<br>**缺口**　并发审核与保存 |
| **付费源码**<br>权益与交付 | 公开摘要。作者或有对应权益者按许可访问 | 仅凭后台角色、分享或 AI 请求取得源码 | 权益不明时隐藏源码，拒绝预览和下载。全退后重算其他权益 | [演示商品](../../prototype/tests/platform.test.mjs#L276) · [版本模型](../../prototype/tests/entitlement-pilot.test.mjs#L155)<br>**缺口**　成交版留存规则与实际下载 |
| **AI 读取**<br>目录与 MCP | 获准来源内允许 AI 的免费公开版 | 私稿、付费版、未获准的来源或文件 | 搜索移除条目，详情和工具结果均不含受限字段 | [HTTP 来源](../../prototype/tests/ai-api.test.mjs#L77) · [MCP 工具](../../prototype/tests/ai-mcp.test.mjs)<br>**缺口**　同一次撤权后的跨端对照 |
| **下架后的缓存**<br>发布与目录 | 按授权范围和发布版本复用结果 | 用旧缓存继续展示下架作品 | 预热后下架，列表、分享板和推荐移除条目，详情返回 404。版本不明时停止交付 | [预热场景](../../tools/pilot/access/scenarios.mjs#L95) · [HTTP 对照](../../prototype/tests/access-migration.test.mjs)<br>**缺口**　多实例缓存失效 |
| **编译产物**<br>任务调度与编译 | 按作者隔离私稿，按版本隔离公开产物 | 跨账号复用私稿产物、撤权后交付或采纳迟到结果 | 队满返回 429，工作台超时返回 503。丢弃失败结果，限制重试次数 | [调度](../../prototype/tests/compile-service.test.mjs) · [交付复查](../../prototype/tests/compile-studio.test.mjs#L68) · [Go 演练](../../backend/apps/api/internal/pilot/pilot_test.go) · [编译器协议](../../backend/services/compiler/compiler.test.mjs)<br>**缺口**　持久队列重放与撤权 |
| **独立预览**<br>预览运行时 | 沙盒只执行获准产物，限制资源用量 | 主站凭证、任意外联、在主站执行投稿 | 超限即终止，显示通用错误，保持隔离 | [预览策略](../../prototype/tests/preview-security.test.mjs) · [失败页面](../../prototype/tests/compile-studio.test.mjs#L87)<br>**缺口**　独立来源与进程限额 |
| **模拟结算**<br>演示账本 | 合成事件按业务编号去重，逐单核对退款与余额 | 重复入账、超额结算、真实收付或导入正式账本 | 事件缺失或冲突时拒绝整批，修复后重放对账 | [演示交易](../../prototype/tests/demo-commerce.test.mjs) · [内存重放](../../prototype/tests/entitlement-pilot.test.mjs#L30)<br>**缺口**　持久账本的并发逐单对账 |
| **备份恢复**<br>备份与迁移 | 停写后成对签名备份，恢复到新目录并重新登录 | 混批、签名无效、旧会话或覆盖原库 | 摘要、关联或增量不符时维持停写，保全两侧副本 | [恢复测试](../../prototype/tests/platform.test.mjs#L554) · [单笔回放](../../tools/pilot/postgres/drill.mjs)<br>**缺口**　跨表增删改回放与恢复耗时 |
| **第三方服务**<br>外部适配器 | 本地模拟器处理合成输入 | 真实调用、未经许可的数据外发 | 超时或输出无效时丢弃结果，原稿不变 | [模拟生成](../../prototype/tests/generation.test.mjs#L145) · [默认关闭](../../prototype/tests/generation-http.test.mjs)<br>**缺口**　独立环境的外联限制 |
| **外部 PR**<br>仓库与 CI | 只读权限、合成样本，使用基准分支脚本核验认领 | 部署凭证、正式服务连接、未经复核的发布 | 必需检查失败或无法核实时阻止合并，由维护者复核 | [协作测试](../../tools/pull-request.test.mjs) · [工作流](../../.github/workflows/contributions.yml)<br>**缺口**　外部贡献实际运行权限复核 |

## 何时必须停止切流

1. **责任模块维护者**在 PR 中列明受影响的行、合成样本、测试命令和结果。逐项比较允许、拒绝、故障和恢复后的状态码、字段与副作用。写入还要证明原子性、重试幂等和单一写入方。[分账试点](../pilot/61.md)的候选规则仍须单独确认。
2. **安全复查人**核对权限、缓存、异步交付和脱敏结果。相关缺口未补齐、授权扩大、受限字段外泄、数据不一致或无法回退时，**禁止切流**。公开讨论只记录未通过的范围，敏感细节走私密渠道。
3. **数据与发布负责人**按[恢复演练](../pilot/56.md)验证回退。读路径异常时停用候选读取。若已发生新写入，先停写、排空任务、保全增量，验签恢复并按序回放。核对摘要、关联、逐单余额、旧会话失效和重新登录后，才能恢复唯一写入方。生产切换另行审批。

在仓库根目录用 Node.js 24 复查文档。检查只读取 Git 索引，新文件需已暂存。通过此项只说明仓库文件和相对链接符合检查规则。

```sh
node tools/repo-check.mjs
```

## 评审依据

[OWASP ASVS 5.0.0](https://asvs.owasp.org/) 的[会话管理](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md)涵盖服务端验证与会话终止（`v5.0.0-7.2.1`、`v5.0.0-7.4.1`、`v5.0.0-7.4.2`）。[授权](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md)区分功能、对象和字段（`v5.0.0-8.2.1` 至 `v5.0.0-8.2.3`）。[日志与错误处理](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md)用于核对敏感数据记录和失败时的保护（`v5.0.0-16.2.5`、`v5.0.0-16.5.3`）。

[OWASP API Security Top 10 · 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) 用于分类复查对象权限（API1）、身份验证（API2）、字段权限（API3）、资源消耗（API4）、功能权限（API5）和第三方 API 返回值（API10）。以上映射仅供设计评审，不代表通过认证。
