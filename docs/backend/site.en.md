[Swan UI](../../README.en.md) / [Backend](../../backend/README.en.md) / [简体中文](site.md) · **English**

# Review the integrated site locally

Run from the repository root. Each session creates a fresh loopback site, test accounts, SQLite files and a disposable PostgreSQL cluster. Use a separate guest window, and never enter personal information. Closing the guest window clears the local browser state.

## Start

Complete the [backend setup](../../backend/README.en.md#first-run) first. Install pnpm 10.8.1. On Windows PowerShell use `npm.cmd` and `pnpm.cmd`. Skip installation if your dependencies already match the lock files. Rebuild after changing the web app.

```sh
pnpm --dir liquid-glass install --frozen-lockfile --ignore-scripts
npm --prefix prototype ci --ignore-scripts --no-audit --no-fund
pnpm --dir liquid-glass build
node backend/tools/fixture/run.mjs --check-site
node backend/tools/fixture/run.mjs --site
```

The fourth command exits after verification. The last command prints `SWAN_SITE_URL`. Open the address after the equals sign. Check your tool versions, web build and [CI results](https://github.com/ithtelab/swan-ui/actions/workflows/contributions.yml) if startup fails. Neither site mode accepts an upstream URL or runs with `NODE_ENV=production`.

1. Browse and sort components. Inspect `X-Swan-Handler` on `GET /api/gallery` in the network panel. Expect `go`. Go also serves `GET /api/roadmap` from the checked-in roadmap loaded at startup.
2. Open `/dashboard` and try the creator demo. Save a component, reload, then unsave it. Changes reach the demo Node service once with a `node` response marker. Signing out invalidates that session.
3. Open `/admin` in a separate browser context. Sign in as the demo operator. Under 资源管理 unpublish 开关. Check the visitor gallery, AI search and a direct visit to `/components/switch`. Expect a localized 404. Publish again and reload the same address to confirm recovery.
4. Run the two printed curl commands in a second terminal. `/pilot/catalog` lists the approved synthetic PostgreSQL sample. `/pilot/preview/alpha` uses a separate Node compiler and a final authorization check in Go. Inspect the returned text without executing it.
5. Press Enter to shut down and remove temporary data. The exercise expires after ten minutes. Restarting creates a fresh address and fresh accounts. Your regular development commands and any running site keep their own routes.

## Coverage

| Exercise | Verified | Separate follow-up |
| --- | --- | --- |
| [HTTP](../../tools/pilot/site/routes.mjs) | 82 templates and 119 method pairs. 81 GET/HEAD, 36 anonymous empty request denials, read-only MCP and a synthetic sign-out. Also 82 OPTIONS checks and CLI search and files | Actions counted separately. No production replay or writer handoff |
| [Actions](../../tools/pilot/site/actions.mjs) | 146 distinct actions across 23 paths. Each must pass one success and one denial check | Every role, state, fault, cross-database recovery case and real delivery |
| [Pages](../../tools/pilot/site/pages.mjs) | GET and HEAD on 14 samples across four families. Prerendered pages, machine-readable files, share metadata and file routing | All content, real browsers and CDN behavior |
| [Dispatch](../../backend/apps/api/internal/sitebridge/bridge_test.go) | Header and cookie isolation, ranges, redirects, concurrent writes and no replay on broken connections | Real traffic, TLS, production identities and external proxies |
| [Gallery](../../backend/apps/api/internal/sitegallery/handler_test.go) | Public reviewed fields, ordering, conflicting revisions, compression and revocation before delivery | Production imports, load and service objectives |
| [Background work](../../tools/pilot/migration-map/inventory.mjs) | Seven tasks remain under Node, five are disabled and eight are offline in the interactive demo. The automated test additionally enables mock job expiry. Missing and duplicated assignments fail validation | Actual deliveries, imports, restores and scheduled jobs |

Run `node tools/pilot/migration-map/check.mjs --path /api/gallery` for the default handler and each method's rehearsal owner. The JSON report includes `site.tasks`. Refer to the [migration map](migration-map.en.md) for cutover requirements.

## Action coverage

`--site` is the interactive site. `--check-site` starts its own temporary fixture and exits after the exercise. It accepts no target address or personal data. The migration report lists these modes separately under `site.tasks` and `site.checkTasks`.

1. The [request plan](../../tools/pilot/site/actions.mjs) identifies actions by path, method and name. 141 member and staff actions return 401 without a session. Five recovery actions return 400 for missing inputs. The separate success cases supply the identity and inputs required by each operation.
2. [Publication](../../tools/pilot/site/publication-actions.mjs) checks drafts, review and withdrawal against the Go gallery, author profile and public details. [Boards](../../tools/pilot/site/board-actions.mjs) exercise access, stale updates and sharing revocation. [Support](../../tools/pilot/site/feedback-actions.mjs) covers ownership and notifications. [Account checks](../../tools/pilot/site/account-actions.mjs) cover recovery, password changes and invalidated sessions.
3. [Commerce](../../tools/pilot/site/commerce-actions.mjs) uses new demo orders, coupons, refunds and payouts. [Generation](../../tools/pilot/site/generation-actions.mjs) uses fixed local transformations. [Operations](../../tools/pilot/site/operations-actions.mjs) uses simulated mail, disabled SMTP and a fixed in-memory directory. No external email, model calls, directory downloads or payments occur. Neither site mode syncs with external directories.
4. Each action needs at least one success and one refusal. Those checks cover the stated cases only. Node and SQLite remain the sole business writer. The exercise discards its accounts and works on shutdown and leaves other sites alone.

## Browser checks

Install Python and Playwright with Chromium. The check runs locally and manages its own disposable server. It does not use your manual session.

```sh
python -B -X utf8 -u tools/pilot/site/verify-browser.py
python -B -X utf8 -u tools/pilot/site/verify-studio.py
```

The check covers Chinese in a light desktop window and English, Korean, Japanese and Turkish in dark mobile windows. It exercises two gallery pages, sign-in and sign-out, saves, AI retries, withdrawal and recovery. The optional `--screenshots` flag keeps six signed-out public views in a temporary directory next to the script. Do not commit the directory or account screenshots.

## PostgreSQL gallery exercise

When a visitor requests the gallery, the publisher prepares an allowlisted snapshot of reviewed works, hidden IDs, picks, rankings and revision. Built-in entries still come from the checked-in manifest. Only changed payloads require a database update, including changes under the same revision. The countdown travels separately. The fixture retains a single current snapshot limited to 4,096 synthetic works, 64 KiB each and 2 MiB including the countdown. It exercises consistency. A large searchable library needs its own benchmarks.

1. The [migration](../../backend/apps/api/migrations/000002_gallery_release.sql) defines storage and a view. The launcher applies and reverses the migration and prepares temporary roles. The publisher can read control columns only. It cannot retrieve payloads, digests or compiler samples. The [conditional write](../../backend/apps/api/internal/galleryread/queries/publish.sql) binds the permitted fields explicitly. See [PostgreSQL INSERT privileges](https://www.postgresql.org/docs/17/sql-insert.html).
2. The [Go reader](../../backend/apps/api/internal/galleryread/store.go) receives a generation, revision, digest and countdown over a dedicated local channel. It queries the read-only view by the first three values, validates the digest and revision and reads again before delivery. Mismatches or lost access stop delivery.
3. The [failure exercise](../../backend/tools/fixture/gallery.mjs) runs in the same temporary cluster during `--check-site`. It revokes view access, changes a generation, then denies the publisher permission to update during an operator withdrawal. All three cases must return 503 without entries. After recovery the withdrawal is visible, republication works and concurrent refreshes leave the generation unchanged.

Shutdown discards this projection. Production cutover still needs durable replay, restart tests, row-level indexing and realistic load measurements. Never use this script as a production migration tool.

## Boundaries and rollback

- In this exercise Go computes two GET responses directly. It dispatches all other site requests once to the same run's Node service. Node and SQLite still own all business writes.
- The publisher supplies a static manifest and an allowlisted projection of published fields. Go checks the revision and digest again before delivery. A changed permission or unavailable projection stops delivery. Never substitute an older result. Retry after the publisher recovers.
- PostgreSQL serves the synthetic gallery projection and separate approved samples. The editor compiles multi-file projects in a [dedicated Node process](../../backend/services/compiler/README.en.md#exercise-the-multi-file-editor). Accounts, permissions and cache stay in the application. The second browser script imports three in-memory files and checks interaction, error recovery, late results and a mobile viewport. Passive HTML skips compilation. The exercise disables real email, payments, automatic collection and private imports.
- Stop the exercise on failure. Record the commit, reproducible steps, status and sanitized differences using the [review guide](review.en.md). Keep cookies, authorization headers, control frames, raw logs, source payloads and business data private.
