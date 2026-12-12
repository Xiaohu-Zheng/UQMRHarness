# Agent Note: Desktop shell survives unhandled failures with a local crash log

Status: implemented

English | [中文](2026-12-12-desktop-shell-crash-fallback.zh.md)

## Problem

The upstream DeepSeek Harness desktop app went down on 2026-12-12 while its server-side WAF was blocking the client's network: one `fetch` to an auth/update endpoint died with `read ECONNRESET`, the rejection reached the Electron main process unhandled, and Node's default (exit on unhandled rejection) killed the app behind a native crash dialog — four consecutive crashes on relaunch, with no in-app record beyond the dialog. `apps/desktop` shares the same failure class: any unhandled rejection or uncaught exception in the main process, today or after future shell features add their own network calls, would exit the app and leave nothing on disk to diagnose.

## Decision

The desktop shell contains every unhandled main-process failure instead of dying with it:

- The main process registers `process.on('uncaughtException')` and `process.on('unhandledRejection')` handlers at module load, before `app.whenReady()`. Each failure is written as a crash log under `<userData>/logs/` (`crash-<dashed-ISO>-main.log`, the same header-plus-error-block format the upstream desktop ships) and rendered as an in-window error page; the process stays alive. The log's `phase` field records `booting` before `boot()` resolves and `running` after.
- After the `dsh web` runtime answers, the shell listens for the child's `exit` and renders a runtime-stopped error page, carrying the runtime output tail, instead of leaving a dead page. The `before-quit` handler sets a `stopping` flag before killing, so the intentional teardown is never reported as a crash; exit code and signal are reported as independent fields.
- `showRuntimeFailure` takes a `heading` parameter, so the boot-failure, runtime-stopped, and unhandled-failure pages share one renderer.

Crash-log serialization lives in `src/crash-log.ts` with no Electron imports (all app identity arrives as injected fields), so it is unit-testable under plain vitest.

## Alternatives considered

- **Let it crash; users restart.** The crash repeats for as long as the server-side condition lasts, and a native dialog leaves no local record to diagnose after the fact. Rejected: a desktop shell that dies on one dropped connection fails its no-terminal-required delivery promise.
- **Log only, no window fallback.** Writing the log without rendering anything leaves the window on a dead page the user cannot interpret. Rejected: the in-window error page is already the shell's failure idiom; the log and the page serve different readers.
- **Guard only the boot path.** `boot()`'s try/catch already renders boot failures, but the upstream incident happened after boot, and any future unhandled rejection would stay fatal. Rejected: the process-level handlers are one registration that covers every current and future failure path.

## Consequences

- A transport-level failure can no longer exit the shell, but the process also stays alive carrying whatever state the failure interrupted. Accepted: the shell owns little state beyond the child process and the window, and the child is killed on quit regardless.
- Crash logs accumulate under `<userData>/logs/` without rotation. Accepted: the frequency is incident-scale, not per-request, and the upstream-compatible format lets existing diagnostic habits apply.
- `main.ts` itself runs only inside an Electron process, so the handlers are exercised by manual runs; the vitest coverage pins the crash-log format, the cause-chain serialization, and the best-effort write contract in `crash-log.spec.ts`.
