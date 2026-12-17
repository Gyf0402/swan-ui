# Studio compiler worker

[简体中文](README.md)

This Node.js process bundles a virtual project into a browser module and styles. It communicates over stdin and stdout and opens no listening port. The default `swan-api` command serves health probes only. The local `swan-pilot` exercise starts the worker to test previews with synthetic data.

## Install and test

Run these commands from the repository root with Node.js 24. Keep the optional esbuild dependency for your platform.

```sh
npm --prefix backend/services/compiler ci --ignore-scripts --no-audit --no-fund
npm --prefix backend/services/compiler test
```

Running `node backend/services/compiler/main.mjs` directly starts a worker that reads stdin until EOF. Launch Node.js directly to keep npm script messages out of the protocol stream. Pass only the system environment needed to start the process. Keep application credentials out of it. esbuild starts a native executable on demand. Compilation needs no package installation, network access or application files at runtime.

## Exercise the multi-file editor

The standalone command above tests the v1 sample without installing the site. The editor uses a separate [project adapter](studio-child.mjs) to preserve diagnostics, runtime libraries and the existing execution budget. Follow the [site guide](../../../docs/backend/site.en.md), including the application dependencies and build, then run from the repository root.

```sh
node --test backend/services/compiler/studio-protocol.test.mjs backend/tools/fixture/studio-process.test.mjs tools/pilot/site/studio.test.mjs
node backend/tools/fixture/run.mjs --check-site
python -B -X utf8 -u tools/pilot/site/verify-studio.py
```

The [scheduler](../../tools/fixture/studio-process.mjs) starts a fixed program. Its dedicated pipe carries a version, a random job ID and a virtual project. The response carries the same ID and either a result or a failure. Requests and results are capped at 384 KiB and 8 MiB respectively. Existing project limits still apply. Never include accounts, cookies, permissions or database settings. Two active jobs and two waiters share a 15 second budget per request, including queue time. Caller cancellation only stops that wait. Shared work may finish for another caller. Expired jobs and malformed replies retire their process. There is no in-process fallback.

Go forwards editor HTTP requests to the current application. It checks session or edition eligibility at submission and delivery. The compiler emits text only. The browser exercise runs a fixed synthetic component inside the existing sandbox. V8 heap settings are only process-level guardrails. Production still needs dedicated identities, filesystem and egress restrictions, and hard quotas. See [preview isolation](../../../docs/backend/preview-isolation.en.md).

## Protocol and limits

- Protocol v1 uses one UTF-8 JSON object per line, terminated by LF. Use a fresh `requestId` and a positive integer `revision` for each request. Stdout carries only `result` frames in completion order. Keep both streams out of logs. The [protocol tests](compiler.test.mjs) show sample requests and responses.
- The `studio` kind accepts `compile` and `cancel`. Cancellation matches an active job by kind, ID and revision. It sends no acknowledgement and suppresses that job’s result. The worker ignores exact duplicates of active requests. Snapshot compilations and invalid compile requests with valid identifiers return `unavailable`. The reader drops unidentifiable requests, unsupported versions, malformed lines and oversized lines.
- The worker admits two jobs at a time and returns `busy` when full. The absolute Unix timestamp `deadlineMs` is in milliseconds. Reaching that deadline or the local 30-second limit yields `timeout`. A timeout or cancellation asks the native build to stop and suppresses late results. Synchronous parsing may delay timers, so the caller must enforce its own deadline and reap unresponsive workers.
- Each input line is limited to 2 MiB and each output line to 4 MiB, excluding LF. A request can contain up to 128 virtual files with 1 MiB of UTF-8 content in total. Each transformed script can contain up to 100,000 tokens. Use valid relative paths that remain unique after lowercasing. The entry must match a filename exactly. Send an empty `dependencies` array.

The [Go client](../../apps/api/internal/compiler/client.go) sends a single `Main.tsx` file per request. It runs one compilation at a time with room for two queued calls. The five-second deadline includes queue time.

## Output and isolation

The worker accepts TSX, TS, JSX and JS entry points. Static relative imports resolve within the submitted files, including local JSON and CSS. esbuild transforms each script. Acorn checks the transformed JavaScript before bundling to prevent dynamic imports and `require` from triggering filesystem glob searches. A virtual module plugin bundles the result in memory. The resolver rejects remote resources and CSS `url()` imports.

`artifact.code` contains a single browser ESM module. `artifact.styles` contains imported styles. The only external runtime references are `react`, `react/jsx-runtime`, `react-dom` and `react-dom/client`. Diagnostics contain a category, virtual path, one-based line and column, and a fixed hint.

The worker executes neither submissions nor artifacts. Treat compiled text as untrusted. A preview host must provide its own runtime, browser isolation and network controls. Snapshots, HTML entry points, type checking and a preview UI are outside this worker’s scope.
