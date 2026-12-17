[Swan UI](../../README.en.md)　/　[简体中文](static-release.md) · **English**

# Offline Static-Release Update and Rollback Drill

This drill verifies independent frontend updates and rollbacks without restarting the core API server, by uploading content-hashed assets first and atomically switching the HTML entry pointer. Everything runs offline in a temporary directory and a `127.0.0.1` ephemeral loopback port without touching live services, Caddy config, or DNS.

## Files

- [release-store.mjs](../../tools/pilot/static-release/release-store.mjs): Builds synthetic A / B releases (HTML + content-hashed CSS, entry JS, and lazy chunk JS), enforces manifest/SHA-256 validation, atomic pointer switching, rollback retention, and a loopback HTTP server.
- [static-release.test.mjs](../../tools/pilot/static-release/static-release.test.mjs): Single-command `node:test` suite with guaranteed server shutdown and temp-directory cleanup on both success and failure.

## Publish & Rollback Order

1. **Validate before switching**: Verify every declared asset exists, matches its byte length and SHA-256 checksum, and covers every `/assets/*` reference in HTML and JS; reject the switch on any mismatch.
2. **Immutable hashed assets**: Upload B's hashed files into the shared `assets/` store first without overwriting existing hashed files with different content, preserving A's files for already-open tabs.
3. **Atomic pointer switch**: Write the release HTML and manifest, then atomically rename `current.json` while retaining previous versions in `history`.
4. **Restart-free rollback**: Re-verify the target release's checksums before switching `current.json` back; both A and B open tabs continue loading their respective hashed chunks.

## Routing & Cache Boundaries

| Route | Handler | `Cache-Control` | Notes |
| --- | --- | --- | --- |
| `/assets/*` | Static asset store | `public, max-age=31536000, immutable` | Immutable hashed files with plain and `gzip` parity and `Vary: Accept-Encoding` |
| `/`, `/index.html` | Active release entry | `no-cache, must-revalidate` | Served from atomic pointer; supports `gzip` |
| `/api/*`, `/mcp`, `/downloads/private/*`, `/dashboard`, `/admin` | Core service passthrough | `private, no-store` | Never shared-cached by CDN; unaffected by static updates/rollbacks |

## Single-Command Verification

The drill uses one publisher and synthetic files. It checks the expected HTML digest before publication, rejects reused version names and limits rollback to retained releases. Signed-in tabs still load public hashed files from the static store. The tests follow the HTML entry and deferred chunk references before and after each switch. A local stub represents the core service.

Run from the repository root:

```sh
node --test "tools/pilot/static-release/*.test.mjs"
```
