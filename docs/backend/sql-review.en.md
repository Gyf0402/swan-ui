[Swan UI](../../README.en.md)　/　[Contributing](../../CONTRIBUTING.en.md)　/　[简体中文](sql-review.md) · **English**

# SQL submission and review

**SQL files are blocked by default.** The [repository check](../../tools/repo-check.mjs) admits only the two kinds of backend source below. Use paths relative to the repository root and lowercase `snake_case` for modules, descriptions and topics. The check rejects other directories, extra nesting, case variants and compound extensions such as `.sql.gz` before reading a file.

| Purpose | Repository-relative path | Review requirements |
| --- | --- | --- |
| Goose schema migration | `backend/apps/api/migrations/<number>_<description>.sql` | Use increasing, unique six-digit numbers from `000001` to `999999`. Put `-- +goose Up` and `-- +goose Down` on separate lines, exactly once each, in that order. Both sections require semicolon-terminated schema changes. |
| Named sqlc query | `backend/apps/api/internal/<module>/queries/<topic>.sql` | Give each statement its own name annotation. Use a `PascalCase` name unique within its module and one of `:one`, `:many`, `:exec` or `:execrows`. Each query needs actual parameters and a terminating semicolon. |

Start queries with `SELECT`, `INSERT INTO`, `UPDATE` or `DELETE FROM`. Number parameters consecutively from `$1`. You can reuse a parameter. Placeholders inside comments, strings and quoted identifiers do not count. Pass strings and numbers in write statements as parameters and avoid multi-row inserts. This example uses a synthetic table.

```sql
-- name: FindSample :one
SELECT id FROM samples WHERE id = $1;
```

Keep migrations limited to schema changes. Exclude imports, exports, seed data, operational accounts and ad hoc scripts. Wrap dollar-quoted trigger function definitions in paired `-- +goose StatementBegin` and `-- +goose StatementEnd` directives. The check looks for writes and dynamic SQL inside the function body separately.

## Before submitting

1. Stage only reviewed source files. Run both commands at the repository root with Node.js 24. The first runs synthetic [backend tests](../../tools/backend-intake.test.mjs) and [repository tests](../../tools/repo-check.test.mjs). The second checks objects in the Git index. Unstaged edits do not change the result.

   ```sh
   node --test tools/backend-intake.test.mjs tools/repo-check.test.mjs
   node tools/repo-check.mjs
   ```

2. For `Index entry N`, run `git ls-files --stage` locally and count from 1. Backend diagnostics include only the position and reason. Keep paths, connection strings, index listings and file contents out of public logs.
3. Review `git diff --cached` for read and write scope, privilege changes, function logic and rollback. Test migrations, queries and rollback with synthetic data in isolation. The [backend check](../../tools/backend-intake.mjs) performs static checks only. It does not run SQL or verify data provenance or business permissions.

## Backend file scope

`backend/` accepts reviewed READMEs, Go source and module files, the two types of SQL above, compiler and synthetic fixture scripts with locked Node manifests, and designated check scripts. Each file must be UTF-8 text no larger than 1 MiB. Symlinks, submodules, ignored files, binaries and Git LFS pointers are rejected.

Keep live data, databases, exports, backups, production configuration, credentials, private keys, dependency directories and build artifacts out of the repository. Admitting source leaves the [release package](../../deploy/pack.py) and [image build scope](../../.dockerignore) unchanged. Backend deployment requires separate review.
