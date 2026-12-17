# Team role changes and rollback

[中文](role-handoff.md) · English · [Migration map](migration-map.en.md#evidence) · [Acceptance issue #235](https://github.com/ithtelab/swan-ui/issues/235)

After Go changes two members’ permissions, can the previous server resume with the changes intact, old sessions revoked and new permissions enforced?

Node and SQLite remain the site’s only writer. This exercise creates its own synthetic databases and exposes no HTTP write route. It takes no database address, account or backup file as input.

## Reproduce locally

Use an ordinary user account, Go 1.26.x and Node.js 24.16 or a later 24.x release on Windows x64 or Linux x64 or arm64. Run from the repository root. Use `npm.cmd` in Windows PowerShell. The first install needs network access. Run this exercise separately from `drill.mjs` and `board-check.mjs`, which share loopback port 4556.

```sh
npm --prefix prototype ci --ignore-scripts --no-audit --no-fund
npm --prefix tools/pilot/postgres ci --ignore-scripts --no-audit --no-fund
go -C backend/apps/api mod download
go -C backend/apps/api mod tidy -diff
go -C backend/apps/api test -count=1 ./internal/rolewrite
node --test tools/pilot/postgres/role-replay.test.mjs
node tools/pilot/postgres/role-check.mjs
```

Expect a final JSON line with `tables=62`, `fullReplayDigest=true`, `events=4`, `members=2`, `revoked=3`, `concurrentWinners=1`, three successful rollbacks, `retryApplied=0` and `relogin=true`. Timings describe only this small run. Report OS, tool versions, exit status and those counts, or the failing stage. Keep temporary files and raw logs private.

After the main check exits, run `node tools/pilot/postgres/role-reopen.mjs`. Both checks use the same loopback port. The second reopens the isolated SQLite pair and verifies rollback on lock contention and interrupted audit writes, zero writes on retry after success, and read-only audit access after a fresh login. Its last line should begin with `PASS paired database lock`.

## Acceptance criteria

| Stage | Expected behavior |
| --- | --- |
| Freeze and import | Sign a paired backup of synthetic data, stop the original writer and freeze its source. Import all 62 tables, verify digests and check references. |
| [Go transaction](../../backend/apps/api/internal/rolewrite/change.go) | Use a [restricted temporary identity](../../tools/pilot/postgres/role-writer.mjs). Require a valid owner session, eligible target and matching revision. Only one of two concurrent submissions at the same revision may win. A no-op adds no audit row. |
| Failures | Fail the audit and journal insert separately, then revoke the acting session while the writer waits to insert an audit. Each attempt must undo its changes to permissions, sessions, revisions and logs. |
| [Replay](../../tools/pilot/postgres/role-replay.mjs) | Stop PostgreSQL, then restore the original pair into a new directory. An independent, ephemeral HMAC key authenticates the events and source batch. Tampering or failure on the second audit leaves the restored state intact. Apply four events, then zero on retry. |
| [Reconciliation](../../tools/pilot/postgres/role-check.mjs) | Verify all 62 tables on restore, independently project the signed events onto the original rows and compare a digest of the full database after replay. Preserve duplicates and binary data. Restores revoke invitations with unused capacity and may assign different revocation times. |
| Fresh login | The prior session is invalid. A new session on the original server has audit access. An actual role update returns 403. |

## Limits

The trial serializes its writers with a [row lock](https://www.postgresql.org/docs/17/explicit-locking.html) and checks the session after waiting under [Read Committed](https://www.postgresql.org/docs/17/transaction-iso.html). Every writer needs to follow the same lock order. An administrator outside that protocol may change permissions between the final check and commit. The site does not expose this write path.

A signature protects integrity only. Keep synthetic identities and audits private. A live change requires separate key management, encryption at rest, representative recovery measurements, a full write freeze and separate approval. On failure keep the existing service, investigate the reported stage and rerun with a fresh cluster. Never import trial output into the site.
