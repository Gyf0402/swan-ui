[Swan UI](../../README.en.md)　/　[Backend](../../backend/README.en.md)　/　[简体中文](review.md) · **English**

# Review one backend behavior

Choose one endpoint, query or compiler scenario. **A review with no findings is useful.** Share enough evidence for someone else to repeat the check. You can complete a review without a code change.

## Check for overlap and claim the work

1. Find callers and tests on the [migration map](migration-map.en.md). Search [issues](https://github.com/ithtelab/swan-ui/issues) and [PRs](https://github.com/ithtelab/swan-ui/pulls) by path, method or function name. Coordinate in the original thread and extend existing code and tests where possible. See [migration #167](https://github.com/ithtelab/swan-ui/issues/167) and [source publication and review #190](https://github.com/ithtelab/swan-ui/issues/190) for context.
2. If needed, open a [review and optimization report](https://github.com/ithtelab/swan-ui/issues/new?template=review.yml) with the scope and expected result. Comment with just `/claim` or `认领` on the issue you plan to work on. Check that you appear under **Assignees** before starting. See the [claim guide](../actions.en.md).

## Run the checks locally

Run all commands from the repository root. Checking just the migration map requires only Node.js 24.16 or a later 24.x release.

```sh
node tools/pilot/migration-map/check.mjs
```

The full backend check includes the migration map. First follow the [backend instructions](../../backend/README.en.md) to set up Go 1.26, a C toolchain and the locked dependencies.

```sh
node backend/tools/check.mjs
```

For a small first check, try either command below.

```sh
go -C backend/apps/api test -mod=readonly -count=1 -v -run '^TestPreviewFailsClosed$' ./internal/pilot
node --test backend/tools/contracts.test.mjs
```

- The [Go preview delivery test](../../backend/apps/api/internal/pilot/pilot_test.go) uses a mock catalog and compiler. Approval returns 200 with the artifact. A revision change returns 404 and a compile timeout returns 503. Both failures must withhold the artifact.
- The [compiler contract tests](../../backend/tools/contracts.test.mjs) start a real Node subprocess with synthetic examples. They check successful builds, syntax errors, timeouts and unsupported snapshots. Neither command tests browser rendering.

| Question | Evidence to collect |
| --- | --- |
| Does it work? | Pick one row of the [acceptance matrix](trust-boundaries.en.md). Use the same fixtures to check status codes, visible fields and write effects on success, denial, failure and recovery. |
| Is it faster? | Repeat both versions on the same machine with the same load and warmup. Report data size, concurrency, runs, sample count, p50/p95 latency with units, error rate and variation. See the [roadmap comparison](../pilot/53.md) for an example. |
| Can it replace the current implementation? | Explain the existing gap. Run the same [HTTP](../../packages/contracts/http/README.en.md) or [compiler](../../packages/contracts/compiler/README.en.md) contract cases against both versions. Compare output, ordering, permissions, errors and retries. List differences, dependencies and maintenance costs. Keep the current implementation if there is no clear benefit. |

## Record the outcome on the original issue

- Include commit IDs, environment, synthetic fixtures or seed, commands, expected and observed results, and gaps. Link the relevant CI run if available. Append the new commit and outcome on each recheck so the original evidence stays visible.
- For ordinary bugs, add the smallest repeatable case to an existing suite. Show the failure before the fix and the pass afterward. For replacements or writes, record the rollback trigger, restore the original path in isolation and check behavior and data consistency. Mark any unverified steps.
- If you found no issues, state exactly what passed and what remains untested. If you submit a PR, link your assigned open issue per the [contribution guide](../../CONTRIBUTING.en.md).

**Use local synthetic data only.** Keep production disconnected. Share redacted summaries only. Omit accounts, credentials, real requests, drafts, raw logs and security details from issues and PRs. Send suspected security issues through the site's private feedback channel.
