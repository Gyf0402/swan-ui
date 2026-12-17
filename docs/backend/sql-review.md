[天鹅 UI](../../README.md)　/　[共创指南](../../CONTRIBUTING.md)　/　**简体中文** · [English](sql-review.en.md)

# SQL 入库与审查

**默认拒绝 SQL 文件。** [仓库检查](../../tools/repo-check.mjs)只接受下表两类后端源码。按仓库根目录填写路径，模块名、描述和主题用小写 `snake_case`。其他目录、嵌套子目录、大小写变体和 `.sql.gz` 等复合后缀都会在读取正文前被拒绝。

| 用途 | 仓库相对路径 | 审查要求 |
| --- | --- | --- |
| Goose 结构迁移 | `backend/apps/api/migrations/<编号>_<描述>.sql` | 六位编号从 `000001` 到 `999999`，递增且不重复。先写 `-- +goose Up`，再写 `-- +goose Down`，各自单独成行且仅出现一次。两段都需包含以分号结束的结构变更。 |
| sqlc 命名查询 | `backend/apps/api/internal/<模块>/queries/<主题>.sql` | 每条语句使用独立的命名注释。名称在模块内唯一，采用 `PascalCase`。命令限 `:one`、`:many`、`:exec` 或 `:execrows`。每条查询都要有实际参数，并以分号结束。 |

查询以 `SELECT`、`INSERT INTO`、`UPDATE` 或 `DELETE FROM` 开头。参数从 `$1` 开始连续编号，可重复使用。注释、字符串和带引号的标识符里的占位符不计入参数。写入语句中的字符串和数字须通过参数传入，禁止批量插入多行。下面的例子只使用合成表名。

```sql
-- name: FindSample :one
SELECT id FROM samples WHERE id = $1;
```

迁移只描述结构变化。禁止导入或导出数据、填充业务记录、创建运营账号和执行临时脚本。触发器函数的美元引号函数体应放在配对的 `-- +goose StatementBegin` 与 `-- +goose StatementEnd` 中。检查会单独查找函数体中的写入和动态 SQL。

## 提交前复查

1. 只暂存已逐项审阅的源码。在仓库根目录用 Node.js 24 运行以下两条命令。第一条运行[后端](../../tools/backend-intake.test.mjs)和[仓库](../../tools/repo-check.test.mjs)的合成回归，第二条检查 Git 索引中的对象。未暂存的修改不会改变检查结果。

   ```sh
   node --test tools/backend-intake.test.mjs tools/repo-check.test.mjs
   node tools/repo-check.mjs
   ```

2. 若出现 `Index entry N`，在本地用 `git ls-files --stage` 从 1 开始数到第 N 条记录。后端报错只包含序号和原因。不要向公开日志粘贴文件路径、连接串、索引清单或正文。
3. 用 `git diff --cached` 逐项复核读写范围、权限变化、函数逻辑和回退方案。在隔离环境中用合成数据验证迁移、查询和回退。[后端检查](../../tools/backend-intake.mjs)只做静态筛查，不执行 SQL，也无法证明数据来源或业务权限正确。

## 后端文件边界

`backend/` 只接收受审的说明文件、Go 源码与模块清单、上表两类 SQL、编译器和合成演练脚本及其锁定的 Node 依赖清单，以及指定的检查脚本。单个文件须为不超过 1 MiB 的 UTF-8 文本。符号链接、子模块、被忽略的文件、二进制文件和 Git LFS 指针均被拒绝。

严禁提交真实业务数据、数据库、导出物、备份、生产配置、凭证、私钥、依赖目录和构建产物。源码获准入库不改变[发布包](../../deploy/pack.py)或[镜像构建范围](../../.dockerignore)，后端部署需另行评审。
