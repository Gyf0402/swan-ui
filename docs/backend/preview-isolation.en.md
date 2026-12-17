[Swan UI](../../README.en.md)　/　[Contributing](../../CONTRIBUTING.en.md)　/　[简体中文](preview-isolation.md) · **English**

# Local preview isolation rehearsal

[Issue #180](https://github.com/ithtelab/swan-ui/issues/180) checks browser behavior with a fixed fixture. **A reviewer must explicitly start an unreviewed work even after it compiles.** Opening the review page creates no frame. Authors keep automatic preview while editing their own work. This public rehearsal runs independently of the [editor](../../liquid-glass/src/site/space/lab-frame.tsx) and [runtime](../../prototype/src/studio-runtime.mjs). The [Go service](../../backend/README.en.md) runs separately. [Transport](https://github.com/ithtelab/swan-ui/issues/177) has separate checks.

## Run and roll back

Use Python Playwright with its matching Chromium, Node.js 24 and the locked `prototype` dependencies. The machine must support sandboxed Chromium and both loopback addresses below. Run from the repository root.

```sh
python tools/pilot/preview-isolation/run.py
node --test prototype/tests/preview-security.test.mjs prototype/tests/compile-studio.test.mjs
```

The [runner](../../tools/pilot/preview-isolation/run.py) takes no arguments. Each run opens a fresh browser context and serves a [host fixture](../../tools/pilot/preview-isolation/host.html) on `127.0.0.1` and a [synthetic component](../../tools/pilot/preview-isolation/preview.html) on `127.0.0.2`, both on temporary ports. Only three fixed document paths on those two origins are allowed. The runner accepts no submissions, accounts, external URLs or projects from disk. Success prints `PASS Chromium` and the browser version. A failed assertion exits with a nonzero status.

On normal exit or exception, the runner closes the context, browser and both listeners and joins the server threads. Playwright cleans up its temporary profile. The runner writes no screenshots or project files. To roll back, stop running the script and revert the rehearsal directory and both guides. Site configuration stays unchanged.

## Browser checks

| Scenario | Passing result |
| --- | --- |
| Session and startup | The host receives a synthetic HttpOnly cookie. Review waits for a click. The author page starts automatically. Every preview request arrives without Cookie, Authorization or Referer. |
| Sandbox and resources | The frame grants only `allow-scripts` and uses `no-referrer`. Its document URL belongs to the preview origin and `self.origin` is `"null"`. The test checks the response CSP and per-document script nonce. The embedded data image decodes. Two loopback samples trigger `img-src` and `connect-src` violations before network routing. |
| Revisions and windows | The r1 frame becomes inert while r2 loads. Ordinary `postMessage` events exercise origin, window, channel, task, revision, token and message type checks. Even the current ready notification from the old window leaves r2 pending. After a valid message from the current frame, only r2 remains. |
| Failure and recovery | Advance the browser clock past the 12-second deadline. Also cancel a task, exceed the two-child limit on the sample button and deny permission. Each case shows a status, clears the frames and allows retrying the same revision. A retry while denied creates no frame. Restoring synthetic permission permits a retry. |
| Unmount | Unmount during a pending task. The timer and message listener counts each fall from one to zero. Advance through another deadline and verify that only the main document remains. |

The rehearsal and all six existing tests passed on Windows with Python 3.12.10, Playwright 1.60.0, Chromium 148.0.7778.96 and Node.js 24.16.0. Separate local checks used a dedicated temporary directory. It was empty after both normal completion and a deliberate exception.

## Release blockers

[Compiler threads](../pilot/54.md) schedule and transform source with shared process privileges. The [sandboxed frame](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe) and CSP restrict browser capabilities. [Message checks](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage) protect [editor revision state](../pilot/59.md). Page timers can run late and the element count simulates an application quota. **Keep real submissions out of this runner. Verify each requirement below in a separate execution environment before rollout.**

- **Credentials and authorization** Use a separate preview site outside the host cookie scope. Withhold login credentials, secrets and sessions. Recheck permissions on the server before execution and before delivering results. Use frame tokens only to correlate tasks.
- **Business database and filesystem** Run with a dedicated, low-privilege identity and no business database connection, credentials, host directories or control sockets. Mount only required task inputs read-only. Limit scratch space per task and remove it at completion.
- **Network egress** Deny outbound, internal and metadata access by default at the network layer. Deliver registered assets through a controlled channel. Browser routing checks cover only page requests in this run.
- **Hard resource limits** Set container or OS limits on [CPU and memory](https://docs.docker.com/engine/containers/resource_constraints/) and process count for the entire process tree. Enforce an external deadline. Verify that exceeding limits, cancelling and crashing each terminate descendants, release quotas and clear temporary files.
