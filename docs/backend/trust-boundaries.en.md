[Swan UI](../../README.en.md)　/　[Architecture](../architecture.en.md)　/　[简体中文](trust-boundaries.md) · **English**

# Trust boundaries and acceptance criteria for backend changes

An author saves a new draft of a published work and disables AI access for that draft. The author can preview the draft. Visitors still see the last approved edition, whose license still governs AI access. Once a reviewer approves the new edition, the next AI request must return no source code, even after a cache hit. The [studio test](../../prototype/tests/studio.test.mjs#L399) walks through the change of editions.

**Current baseline**　The [Node demo](../../prototype/server.mjs) and SQLite still handle all demo writes. The [access pilot](../pilot/58.md) replaces two reads only. [Preview compilation](../pilot/54.md) runs in process by default, with optional worker threads. The [site license](../../LICENSE) covers the public [source for the Go service and Node compiler](../../backend/README.en.md). The default `swan-api` serves health checks only. Use `swan-pilot` for local drills with synthetic data.

**Production isolation**　The diagram shows the target architecture for [migration reviews](https://github.com/ithtelab/swan-ui/issues/170), with PostgreSQL as the intended primary database. Publishing source and passing local tests establish neither production isolation nor a cutover. Treat external PRs as untrusted input. Run isolated tests with synthetic data only. Keep production connections, real credentials, mirrored private requests, email delivery and real transactions out of these checks.

Pick one endpoint from the [migration map](migration-map.en.md) and use the [review guide](review.en.md) to check the relevant rows below. Follow the [migration in #167](https://github.com/ithtelab/swan-ui/issues/167) and [source publication and review in #190](https://github.com/ithtelab/swan-ui/issues/190).

## Where requests cross boundaries

Arrows show data flow. The dashed line marks an external call disabled during drills. Queues and object storage are optional.

```mermaid
flowchart LR
  Web["Web and shares"] <-->|Visible fields| Core["Core service<br/>Checks identity and rights<br/>Sole business writer"]
  Staff["Admin console"] <-->|Role-based actions| Core
  AI["AI clients"] <-->|Read-only HTTP and MCP| Core
  Core <-->|Authorized data| Store["Database and private objects"]
  Core -->|Append redacted events| Audit["Audit log"]
  Core -->|Job ID and version, no code| Queue["Async queue"]
  Queue -->|Time-limited job| Worker["Node compiler"]
  Worker <-->|Scoped inputs and results| Core
  Core -->|Recheck before delivery| Preview["Separate preview origin<br/>No site credentials"]
  Core -.->|Local mocks only| External["Third-party services"]
```

- **Identity and writes.** The core verifies the session, account status and permission for the action. Browser writes also require origin and account binding checks. Client-supplied accounts, roles and object IDs confer no rights. Each set of business records has one writer at a time. Admin actions go through the same checks.
- **Reads and delivery.** Filter fields by the current requester, object, action, license scope and version. A shared board conveys none of its owner's purchase rights. AI sources must be public on the web, and community works need explicit AI permission. Keep login names, internal account IDs, drafts and paid source out of public shares and AI results. Store public covers separately from private source.
- **Compilation and execution.** Queue only a job reference, version, idempotency key and deadline. The core checks the original requester's rights at pickup and delivery. The compiler receives only approved virtual files and dependencies for that job and transforms text only. A sandbox on a separate preview origin runs the result. Neither environment receives site cookies, database credentials or business write access.
- **Audit and external calls.** Append only the time, pseudonymous actor and object references, action and outcome. Restrict audit reads by permission. Exclude sessions, share tokens, source code and payment details from logs, public reports and third-party requests. Validate third-party responses before use. They cannot directly change permissions or ledger entries.

## What each migration PR must demonstrate

Select the rows affected by the change. The three behavior columns state the acceptance criteria. The last column links existing tests or standalone drills. A **gap** identifies a target scenario those checks leave unverified.

| Control and owner | Allow | Deny | On failure | Evidence and gaps |
| --- | --- | --- | --- | --- |
| **Session revocation**<br>Accounts | Read own profile with an active session | Old sessions after logout, expiry, suspension or role change | Return 200 with `user: null` for `/api/me` and 401 for protected requests | [Identity comparison](../../prototype/tests/access-migration.test.mjs) · [Revocation](../../prototype/tests/ops-roles.test.mjs#L154)<br>**Gap**　Immediate revocation across instances |
| **Admin and audit**<br>Staff permissions | Reviewers handle submissions. Auditors have read access only | Self-review, unauthorized writes or mismatched accounts | Return 403 for denied actions and 409 for account conflicts. Roll back a role change if its audit write fails | [Role matrix](../../prototype/tests/security-role-matrix.test.mjs) · [Audit rollback](../../prototype/tests/ops-roles.test.mjs#L256)<br>**Gap**　Separate audit store outage |
| **Cross-account access**<br>Project boards | Owners write against a revision. Valid shares expose public fields only | Access to another user's private board, revoked links or source in exports | Return 404 for inaccessible boards or invalid links. Preserve the board and return 409 on revision conflicts | [Isolation](../../prototype/tests/project-boards.test.mjs#L186) · [Sharing and exports](../../prototype/tests/boards-audit.test.mjs#L79)<br>**Gap**　Section and cover ownership after migration |
| **Unpublished drafts**<br>Studio and review | Authors edit. Authorized reviewers see the submitted version | Early publication of a draft title, cover or source | Return 409 on stale writes. Keep the last approved edition visible after withdrawal from review | [Edition isolation](../../prototype/tests/studio.test.mjs#L399) · [Withdrawal](../../tools/pilot/access/scenarios.mjs#L174)<br>**Gap**　Concurrent approval and save |
| **Paid source**<br>Entitlements and delivery | Public summary. Licensed access for authors and entitled users | Source via staff status alone, shares or AI | Withhold source, preview and download if rights are unclear. Recheck other grants after a full refund | [Demo purchases](../../prototype/tests/platform.test.mjs#L276) · [Edition model](../../prototype/tests/entitlement-pilot.test.mjs#L155)<br>**Gap**　Retention policy for purchased editions and actual file delivery |
| **AI reads**<br>Catalog and MCP | Free public editions with AI permission from approved sources | Drafts, paid works, unapproved sources or files | Omit the item from search and restricted fields from details and tool results | [HTTP sources](../../prototype/tests/ai-api.test.mjs#L77) · [MCP tools](../../prototype/tests/ai-mcp.test.mjs)<br>**Gap**　Same revocation across all clients |
| **Caches after removal**<br>Publication and catalog | Reuse within an access scope and published edition | Serving removed works from stale caches | After a cache hit and removal, omit the work from lists, shared boards and recommendations. Return 404 for details. Withhold unverified versions | [Warm caches](../../tools/pilot/access/scenarios.mjs#L95) · [HTTP comparison](../../prototype/tests/access-migration.test.mjs)<br>**Gap**　Invalidation across instances |
| **Build artifacts**<br>Scheduler and compiler | Scope draft results by author and public results by edition | Cross-account reuse of private builds, delivery after revocation or late results | Return 429 for a full queue and 503 on studio timeout. Discard failures and cap retries | [Scheduling](../../prototype/tests/compile-service.test.mjs) · [Delivery checks](../../prototype/tests/compile-studio.test.mjs#L68) · [Go pilot](../../backend/apps/api/internal/pilot/pilot_test.go) · [Compiler protocol](../../backend/services/compiler/compiler.test.mjs)<br>**Gap**　Durable queue replay after revocation |
| **Isolated preview**<br>Preview runtime | Run approved artifacts in a sandbox with resource limits | Site credentials, unrestricted outbound access or execution on the main site | Terminate over-budget work and show a generic error inside the sandbox | [Preview policy](../../prototype/tests/preview-security.test.mjs) · [Failure page](../../prototype/tests/compile-studio.test.mjs#L87)<br>**Gap**　Separate origin and process limits |
| **Simulated settlement**<br>Demo ledger | Deduplicate synthetic events by business ID. Reconcile refunds and balances per order | Duplicate entries, excess payouts, real transfers or imports into a live ledger | Reject the entire batch on a missing or conflicting event. Correct, replay and reconcile | [Demo transactions](../../prototype/tests/demo-commerce.test.mjs) · [In-memory replay](../../prototype/tests/entitlement-pilot.test.mjs#L30)<br>**Gap**　Concurrent reconciliation on a durable ledger |
| **Backup and restore**<br>Data migration | Pause writes, sign paired snapshots, restore into a fresh directory and sign in again | Mixed batches, invalid signatures, old sessions or overwriting the source | Keep writes paused and preserve both copies if hashes, relationships or changes disagree | [Restore tests](../../prototype/tests/platform.test.mjs#L554) · [Single-change replay](../../tools/pilot/postgres/drill.mjs)<br>**Gap**　Cross-table insert, update and delete replay and recovery time |
| **Third parties**<br>External adapters | Local mocks process synthetic inputs | Real calls or unauthorized data transfers | Discard invalid or late results and preserve the draft | [Mock generation](../../prototype/tests/generation.test.mjs#L145) · [Off by default](../../prototype/tests/generation-http.test.mjs)<br>**Gap**　Outbound restrictions in an isolated deployment |
| **External PRs**<br>Repository and CI | Read-only permissions, synthetic fixtures and base-branch scripts to check assignment | Deployment credentials, production connections or unreviewed releases | Block merging when required checks fail or cannot be verified. Request maintainer review | [PR tests](../../tools/pull-request.test.mjs) · [Workflow](../../.github/workflows/contributions.yml)<br>**Gap**　Effective permissions in an external contributor's run |

## When to block a cutover

1. **Module maintainers** list affected rows, synthetic fixtures, commands and results in the PR. Compare status codes, fields and side effects for allowed and denied requests, failures and recovery. Writes also require evidence of atomicity, idempotent retries and a single writer. The [settlement pilot](../pilot/61.md) still requires a separate decision on the proposed rules.
2. **Security reviewers** check authorization, caches, asynchronous delivery and redaction. **Block the cutover** if a relevant gap remains, access expands, restricted fields escape, data diverges or rollback is unproven. Report only the affected scope in public. Discuss sensitive details privately.
3. **Data and release owners** verify rollback with the [recovery drill](../pilot/56.md). Disable candidate reads if they diverge. If the new writer has committed changes, pause writes, drain jobs and preserve the changes. Verify signatures, restore and replay in order. Check hashes, relationships, per-order balances, rejection of old sessions and fresh sign-in before resuming with a single writer. Production cutover requires separate approval.

Run this documentation check at the repository root with Node.js 24. It reads the Git index, so stage new files first. A pass covers the repository file rules and relative links only.

```sh
node tools/repo-check.mjs
```

## Review references

[OWASP ASVS 5.0.0](https://asvs.owasp.org/) covers backend session verification and termination in [Session Management](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md) (`v5.0.0-7.2.1`, `v5.0.0-7.4.1`, `v5.0.0-7.4.2`). [Authorization](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md) separates function, object and field permissions (`v5.0.0-8.2.1` through `v5.0.0-8.2.3`). [Security Logging and Error Handling](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x25-V16-Security-Logging-and-Error-Handling.md) informs sensitive data logging and secure failure handling (`v5.0.0-16.2.5`, `v5.0.0-16.5.3`).

The [OWASP API Security Top 10 · 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) groups the relevant risks by object access (API1), authentication (API2), property access (API3), resource consumption (API4), function access (API5) and consumption of third-party APIs (API10). These references guide design review and imply no certification.
