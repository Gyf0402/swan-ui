# 推荐来源 · Suggest a resource

每个 JSON 文件推荐一个公开链接。先检查 [Issues](https://github.com/ithtelab/swan-ui/issues) 并从仓库根目录运行下方第一条命令查重。按[贡献指南](../../CONTRIBUTING.md)在已有 Issue 下评论认领。没有就新建 Issue，写清范围和验收步骤，再评论认领。等你的账号列入 **Assignees** 后，参考[字段说明](../../docs/content.md#推荐外部链接)和[现有提案](wai-slider-pattern.json)，新建 `<slug>.json`，再运行第二条命令校验。

只提交链接、署名和自写摘要等信息。合并不会抓取或打包外部资源，站点编辑审核后再决定是否发布。

Each JSON file proposes one public link. Check [open issues](https://github.com/ithtelab/swan-ui/issues) and run the first command below from the repository root to find duplicates. [Claim the task](../../CONTRIBUTING.en.md) by commenting on the existing issue. If none exists, open one with the scope and acceptance criteria, then comment to claim it. Once listed under **Assignees**, follow the [field guide](../../docs/content.en.md#suggest-an-external-link) and [existing example](wai-slider-pattern.json), save `<slug>.json`, then run the second command to validate it.

Include the link, credit and your own summary. Merging a proposal never fetches or bundles the external work. Each site's editors decide whether to publish it.

```sh
node tools/community.mjs find "slider"
node tools/community.mjs check
```
