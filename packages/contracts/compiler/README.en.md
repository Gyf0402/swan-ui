[简体中文](README.md) · **English**

# Compiler protocol v1 and local simulator

The [JSON Schema 2020-12 contract](v1.schema.json) describes one frame. Implementations in any language can use the [eight synthetic examples](v1.examples.json). The success, diagnostic and scheduling failure examples represent separate outcomes.

Run these commands from the repository root with Node.js 24.16 or a later 24.x release. The demo and protocol tests use only Node built-ins and repository sources. The final regression command requires the locked `prototype` dependencies.

```sh
node tools/pilot/worker/protocol-simulator.mjs --demo
node --test "tools/pilot/worker/protocol*.mjs"
node --test prototype/tests/compile-service.test.mjs prototype/tests/compile-studio.test.mjs
```

The demo delivers a successful snapshot followed by a studio diagnostic. It logs only task kind, outcome, elapsed simulated milliseconds and UTF-8 source byte count. Logs exclude IDs, paths, source, dependencies, artifacts, raw diagnostics and exceptions.

## Frame semantics

- Use case-sensitive UTF-8 JSON. Reject unknown fields and versions. Set `version` to `1` and `kind` to `studio` or `snapshot`. Dispatch by `message.type`. Integers stay within the safe JSON integer range.
- The core assigns a single-use `requestId`. Increase `revision` with each edit in a stream. Retry the same revision and input with a fresh ID. Match kind, ID and revision on responses, dependency queries and cancellation. `deadlineMs` is an absolute Unix timestamp in milliseconds covering queue and execution time. Work expires at the deadline. The simulated clock starts at 0 by default.
- `compile` carries virtual files and approved references. The `entry` must exactly match a file. Paths must be unique under case-insensitive comparison and use relative forward-slash syntax. Reject business sessions, database paths, site keys, host paths and remote address parameters. Source and artifacts are untrusted text. Embedded addresses grant no access.
- Studio sends an empty `dependencies` array. A snapshot uses a unique `ref` and `name` per dependency. The group selects a published `alias` (`@/…`) or a same-author `creator` module (short name). `sha256` is the lowercase hexadecimal SHA-256 digest of the approved UTF-8 source bytes. The core keeps a local allowlist and rechecks group, name and digest.
- Only running snapshots can issue a `dependency` query. Each `queryId` is unique within its task. The `dependencyResult` echoes that ID and reference. Unauthorized or mismatched references yield a `null` source. Drop late, cancelled and duplicate queries. Queries take no arbitrary paths, URLs or business identifiers.
- A `result` with status `ok` carries synthetic `code` and `styles` text. An `issue` identifies a submitted file, a one-based line and column, a category and a message of at most 240 characters. Scheduling failures carry only the category `busy`, `timeout` or `unavailable`.

## Reproducing races

Call `open` on the [simulator](../../../tools/pilot/worker/protocol-simulator.mjs) to isolate an editor, published edition or catalog item. The core authorizes submission and rechecks session, account, revision, visibility and entitlement before delivery, including cache hits. The `authorize` callback and dependency table remain with the core. The compiler transforms text only. Preview code runs solely in an isolated browser frame. The core generates a fresh token and CSP nonce for each response.

1. Call `submit`. Repeating an identical pending request ID registers a single waiter. Different IDs share work when stream, revision, input and deadline match. `cancel` detaches one waiter. The last cancellation frees the slot.
2. Each kind has its own bounded in-memory FIFO. Simulator defaults give studio two slots and zero queue positions, and snapshots one slot and one queue position. Set `limit` and `queueSize` independently. Inspect tasks with `running`, query references with `lookup`, move the clock by milliseconds with `advance`, supply a synthetic result with `complete` or simulate compiler loss with `exit`.
3. Call `take` separately to check delivery. It returns `undefined` for pending, cancelled or consumed requests and `null` for stale or unauthorized results. Only successful artifacts still valid at delivery enter the stream's single-entry cache. A newer edit invalidates the previous artifact even if the new edit cannot run.

## Current error mappings

| Entry point | Condition | Public behavior |
| --- | --- | --- |
| `POST /api/studio/preview` and `GET /api/community?item=…&preview=1` | Queue full | HTTP 429, `{error}`, `Retry-After: 1` |
| Same | Queue or execution timeout, compiler exit or unavailability | HTTP 503, `{error}`, `Retry-After: 1` |
| Same | Located diagnostic | HTTP 200, `{issue}`, no scheduling retry header |
| `GET /api/21st/{id}/preview` | Snapshot failure, saturation, timeout or exit | Internal `null`. If still authorized, HTTP 200 isolated HTML that sends `{type:"swan:unavailable",reason:"compile"}` |

The core handles authorization failures. A lost studio session returns 401 and an account switch returns 409. An invalid published edition, removed snapshot or changed catalog revision returns 404. These responses contain neither preview nor fallback page. See the [server](../../../prototype/server.mjs), [studio checks](../../../prototype/src/studio.mjs), [scheduling errors](../../../prototype/src/compile-pool.mjs), [snapshot frame](../../../prototype/src/preview-frame.mjs) and [current compile modes](../../../docs/pilot/54.md).

The simulator starts no network, threads or real compiler. Its synthetic artifacts and capacities apply only to this experiment. To roll back, remove this directory and the added `tools/pilot/worker/protocol*.mjs` files. Default services, compile modes, network access and CSP stay unchanged.
