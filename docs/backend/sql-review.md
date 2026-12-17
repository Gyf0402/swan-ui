[天鹅 UI](../../README.md)　/　[共创指南](../../CONTRIBUTING.md)　/　**简体中文** · [English](sql-review.en.md)

# SQL 入库与审查

**公开仓库拒绝所有 `.sql` 文件。** 即使目录、编号和内容符合下方的私有规范，[入库检查](../../tools/repo-check.mjs)也会在读取文件内容前拒绝。扩展名不区分大小写，`.SQL`、`.sql.gz` 等同样被拦截。公开测试使用内存中的合成样例。

## 私有 Go 核心的审查范围

仅在私有仓库中，以下两类 UTF-8 文本可以提交审查。路径从仓库根目录算起，用 `/` 分隔，目录层级固定。模块名、描述和主题使用小写 `snake_case`。

| 用途 | 私有仓库相对路径 | 格式要求 |
| --- | --- | --- |
| Goose 迁移 | `apps/api/migrations/<编号>_<描述>.sql` | 六位编号从 `000001` 到 `999999`，不可重复。单独成行的 `-- +goose Up` 和 `-- +goose Down` 各出现一次，按此顺序排列，两段都要有语句。 |
| sqlc 查询 | `apps/api/internal/<模块>/queries/<主题>.sql` | 每条查询以命名注释开头，例如 `-- name: ListSamples :many`。名称使用 `PascalCase`，命令限 `:one`、`:many`、`:exec` 或 `:execrows`。 |

两边都禁止提交数据库、导出物、备份、凭证、私有目录和真实运营数据。路径和格式只能辅助审查。维护者还需逐项复核数据读写或删除的范围、新增权限及回退方案，并在隔离环境中用合成数据验证回退。

## 在公开仓库复查

在仓库根目录用 Node.js 24 运行以下命令。第一条运行[内存测试](../../tools/repo-check.test.mjs)，第二条检查 Git 索引，新增文件需要先暂存。

```sh
node --test tools/repo-check.test.mjs
node tools/repo-check.mjs
```

路径或 Git 模式被拒绝时，检查只报告 `Index entry N` 和原因。可在本地用 `git ls-files --stage` 查看第 N 条记录，从 1 开始计数。切勿把私有路径或内容贴到公开日志中。符号链接、子模块、被忽略的文件和超过 10 MiB 的文件仍会被拒绝。

[部署打包脚本](../../deploy/pack.py)和[构建白名单](../../.dockerignore)保持原有范围，未纳入 `apps/api/` 或 Go 部署物。交付范围变更需另行评审。
