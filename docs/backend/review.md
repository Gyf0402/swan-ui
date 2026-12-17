[天鹅 UI](../../README.md)　/　[后端](../../backend/README.md)　/　**简体中文** · [English](review.en.md)

# 复查一个后端行为

一次选一个接口、一条查询或一个编译场景。**复查后未发现问题也值得记录。** 留下别人能重跑的证据即可，无需为了交付审查而改代码。

## 先查重，再认领

1. 在[迁移清单](migration-map.md)找到调用方和现有测试。用路径、方法或函数名搜索 [Issue](https://github.com/ithtelab/swan-ui/issues) 和 [PR](https://github.com/ithtelab/swan-ui/pulls)。已有任务就回原帖协调，优先扩展现有实现和用例。背景见[迁移 #167](https://github.com/ithtelab/swan-ui/issues/167) 和[源码公开与审查 #190](https://github.com/ithtelab/swan-ui/issues/190)。
2. 没有对应任务就开[审查与优化报告](https://github.com/ithtelab/swan-ui/issues/new?template=review.yml)，先写范围和预期。在要负责的 Issue 下单独评论 `/claim` 或 `认领`，确认 **Assignees** 里有自己再开始。详见[认领规则](../actions.md)。

## 本地复验

所有命令都从仓库根目录运行。只想核对迁移清单时，用 Node.js 24.16 或更新的 24.x 版本即可。

```sh
node tools/pilot/migration-map/check.mjs
```

完整后端检查已包含清单校验。请先按[后端说明](../../backend/README.md)准备 Go 1.26、C 工具链和锁定依赖。

```sh
node backend/tools/check.mjs
```

想先看一个小例子，可从下面两条命令中任选一条。

```sh
go -C backend/apps/api test -mod=readonly -count=1 -v -run '^TestPreviewFailsClosed$' ./internal/pilot
node --test backend/tools/contracts.test.mjs
```

- [Go 预览交付测试](../../backend/apps/api/internal/pilot/pilot_test.go)模拟目录服务和编译器。获准时返回 200 和产物，版本变化时返回 404，编译超时返回 503。后两种响应都不应包含产物。
- [编译器契约测试](../../backend/tools/contracts.test.mjs)用合成样例启动真实 Node 子进程，核对编译成功、语法错误、超时和暂不支持的快照。两条命令均不测试浏览器渲染。

| 想核对什么 | 留下哪些证据 |
| --- | --- |
| 功能 | 选[验收矩阵](trust-boundaries.md)中的一行。用相同合成输入核对成功、拒绝、故障与恢复时的状态码、可见字段和写入副作用。 |
| 性能 | 同机、同负载、同预热条件下重复对比基线和候选。记录数据量、并发、轮次、样本数、p50/p95 延迟与单位、错误率和波动。可参考[进展查询对照](../pilot/53.md)。 |
| 等价替代 | 先说明现有实现为何不足。让两版运行同一组 [HTTP](../../packages/contracts/http/README.md) 或[编译器](../../packages/contracts/compiler/README.md)契约用例，对照输出、顺序、权限、错误和重试效果。列出差异、依赖与维护成本。若没有明确收益，保留原实现。 |

## 把结论留在原 Issue

- 写出提交号、运行环境、合成样本或种子、命令、预期、实测值和未测项。如有对应的 CI 运行，附上链接。复查时追加新提交号和重跑结论，保留原记录。
- 发现普通缺陷时，优先在现有测试中补一个最小稳定用例，保留修复前失败、修复后通过的证据。涉及替换或写入时，在隔离环境中恢复原路径，复验结果和数据一致性，写明回退触发条件与结果。无法验证时标为未验证。
- 未发现问题时写明验证通过的范围和限制。需要提交改动时，按[共创指南](../../CONTRIBUTING.md)在 PR 中关联自己已认领的开放任务。

**只用本地合成数据。** 不连接生产服务。公开内容仅保留脱敏摘要。账号、凭证、真实请求、私稿、原始日志和安全问题细节请勿贴到 Issue 或 PR。疑似安全问题走站内私密反馈。
