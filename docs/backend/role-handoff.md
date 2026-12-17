# 团队改权与回退演练

中文 · [English](role-handoff.en.md) · [迁移清单](migration-map.md#evidence) · [验收任务 #235](https://github.com/ithtelab/swan-ui/issues/235)

在一次性环境验证一件事。Go 修改了两名成员的权限，若随后需要退回原站，能否保住全部变更、撤销旧会话，并让新权限立即生效？

现站写入仍由 Node 和 SQLite 负责。本命令只操作自建合成库，没有 HTTP 写入入口，不接受数据库地址、账号或备份文件。

## 本地复查

使用普通账号，准备 Go 1.26.x、Node.js 24.16 或更新的 24.x。支持 Windows x64 与 Linux x64、arm64。在仓库根目录运行，Windows PowerShell 可用 `npm.cmd`。首次安装需联网。请将本命令与 `drill.mjs`、`board-check.mjs` 串行运行，它们共用本机回环端口 4556。

```sh
npm --prefix prototype ci --ignore-scripts --no-audit --no-fund
npm --prefix tools/pilot/postgres ci --ignore-scripts --no-audit --no-fund
go -C backend/apps/api mod download
go -C backend/apps/api mod tidy -diff
go -C backend/apps/api test -count=1 ./internal/rolewrite
node --test tools/pilot/postgres/role-replay.test.mjs
node tools/pilot/postgres/role-check.mjs
```

最后一行应包含 `tables=62`、`fullReplayDigest=true`、`events=4`、`members=2`、`revoked=3`、`concurrentWinners=1`、三种回滚均为真、`retryApplied=0` 与 `relogin=true`，以 JSON 输出。耗时只描述本次小样本。提交反馈时可附系统、工具版本、退出码和该行计数，失败时只贴阶段名。不要上传整个临时目录或日志。

主检查退出后再运行 `node tools/pilot/postgres/role-reopen.mjs`。两项检查共用本机端口，须依次执行。补充检查会重新打开隔离恢复的 SQLite 数据库，验证锁冲突和审计写入中断均完整回滚、成功后重试无新增写入、重新登录后审计员仍为只读。成功时末行以 `PASS paired database lock` 开头。

## 怎样判定回退成立

| 阶段 | 必须满足的条件 |
| --- | --- |
| 冻结和导入 | 从合成站生成签名的双库备份，关闭原写入方，冻结源副本。导入 62 表，核对摘要和关联。 |
| [Go 事务](../../backend/apps/api/internal/rolewrite/change.go) | 以[临时受限身份](../../tools/pilot/postgres/role-writer.mjs)执行。站长会话、目标状态与预期版本都要有效。两笔同版本并发提交只成功一笔。相同权限再次提交不产生新审计。 |
| 故障 | 写审计、写变更日志分别报错，或写入在等审计表时撤销操作会话。三次都必须撤回本次事务内的权限、会话、版本及日志变动。 |
| [回放](../../tools/pilot/postgres/role-replay.mjs) | 停止 PostgreSQL 后从原备份恢复到新目录。用独立的一次性 HMAC 密钥校验增量与来源批次。篡改或第二条审计中断时，恢复库保持原样。正常回放四条，再执行一次新增零条。 |
| [复核](../../tools/pilot/postgres/role-check.mjs) | 先核对恢复前后的 62 表，再从原始行和签名事件独立推导应有结果，比较回放后的全表摘要。保留重复行与二进制内容。首次恢复时仍有名额的邀请批次会被撤销，撤销时间允许不同。 |
| 重新登录 | 旧会话失效。通过原站重新登录后只能查看审计，实际修改角色请求返回 403。 |

## 适用边界

[行锁](https://www.postgresql.org/docs/17/explicit-locking.html)用于串行化演练写入。使用[读已提交](https://www.postgresql.org/docs/17/transaction-iso.html)在等待后重新检查会话。所有真实写入方都需要统一的锁顺序。绕过这套协议的管理操作仍可能在最后一次校验与提交之间改变权限。没有对外开放此写入口。

签名只校验完整性。增量中包含合成身份与审计内容，禁止公开。真实切换前还需独立密钥管理、静态加密、实际规模下的恢复时间测量、全量写入冻结和单独的切换审批。演练失败时保留现有服务，检查报告的阶段，重新创建临时库，禁止将演练输出导回站点。
