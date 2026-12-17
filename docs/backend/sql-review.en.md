[Swan UI](../../README.en.md)　/　[Contributing](../../CONTRIBUTING.en.md)　/　[简体中文](sql-review.md) · **English**

# SQL submission and review

**The public repository rejects every `.sql` file.** The [repository check](../../tools/repo-check.mjs) rejects these files before reading them, even when they meet the private repository’s naming and format rules. The extension check ignores case and also catches names ending in `.SQL` or `.sql.gz`. Public tests use synthetic examples in memory.

## Review scope for the private Go core

Only the private repository accepts the following two types of UTF-8 text for review. Paths are relative to its root, use `/` separators and follow the exact directory structure below. Use lowercase `snake_case` for module names, descriptions and topics.

| Purpose | Relative path in the private repository | Format |
| --- | --- | --- |
| Goose migration | `apps/api/migrations/<number>_<description>.sql` | Use a unique six-digit number from `000001` to `999999`. Put `-- +goose Up` and `-- +goose Down` on separate lines, once each, in that order. Both sections must contain statements. |
| sqlc query | `apps/api/internal/<module>/queries/<topic>.sql` | Start each query with a name annotation such as `-- name: ListSamples :many`. Use `PascalCase` for the name and one of `:one`, `:many`, `:exec` or `:execrows` for the command. |

Both repositories prohibit databases, dumps, backups, credentials, private directories and live operational data. Path and format checks assist review. Maintainers must still review which data each change reads, writes or deletes, what permissions it adds and how to roll it back. Verify rollback with synthetic data in isolation.

## Check the public repository

Run these commands at the repository root with Node.js 24. The first runs the [in-memory tests](../../tools/repo-check.test.mjs). The second checks the Git index, so stage new files first.

```sh
node --test tools/repo-check.test.mjs
node tools/repo-check.mjs
```

For a rejected path or Git mode, the check reports only `Index entry N` and the reason. Run `git ls-files --stage` locally and count from 1 to locate that record. Keep private paths and contents out of public logs. The check still rejects symlinks, submodules, ignored files and files over 10 MiB.

The [packaging script](../../deploy/pack.py) and [build allowlist](../../.dockerignore) retain their existing scope. They exclude `apps/api/` and Go deployment artifacts. Changes to release contents require separate review.
