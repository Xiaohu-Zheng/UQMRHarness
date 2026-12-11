# Agent Note: Desktop delivery is a thin Electron host over the dsh web runtime

Status: implemented

English | [中文](2026-12-10-desktop-electron-host-over-web-runtime.zh.md)

## Problem

UQMR Harness needs a Windows desktop application: an installer a non-developer can double-click, delivering the same interface as `dsh web` without a terminal, a Node installation, or a repository checkout. Upstream DeepSeek Harness ships an Electron desktop client, but current upstream master depends on package structures that do not exist in this fork's 0.1.0-rc.7 baseline, so that client cannot be adopted; the fork needs its own desktop shape.

## Decision

`apps/desktop` (`@uqmr/desktop`, private) is a thin self-built Electron shell: the main process owns one `dsh web` runtime lifecycle, and the window renders the ordinary web UI — the desktop client is the web client, served by the same frontend bundle the [profile plugin bundles decision](2026-08-05-profile-plugin-bundles.md) gives the web profile. The shell:

- probes a free loopback port and hands it to the runtime via `dsh web --port`, leaving the webserver's default port untouched;
- spawns the runtime as a child process — development runs the checkout entry through tsx (`node --import tsx/esm apps/cli/src/bin.ts web`) with the repository as workspace root, and the packaged build runs the bundled compiled CLI (`<resources>/dsh-runtime/node.exe <resources>/dsh-runtime/app/lib/bin.js web`) with the user's home as workspace root;
- polls the served root for HTTP 200 (60 s budget) before opening a 1280×800 window onto the loopback URL;
- kills the whole runtime process tree (`taskkill /T /F`) when the window closes, and renders an in-window error page when the runtime exits before serving or misses the readiness deadline.

Packaging (`scripts/prepare-runtime.ts`) assembles `apps/desktop/.build/dsh-runtime/`: two pnpm legacy deploys (`apps/cli`, the web bundle) materialized into one app tree with `robocopy`, peer packages copied in, and a closure fixer (`scripts/fixup-closure.ts`) that breadth-first copies every missing workspace package and installed third-party entry until the tree boots; a Node v24 LTS `node.exe` ships inside the runtime directory. The staging smoke — the staged `node.exe` serving `dsh web` on a random port with HTTP 200 — is the sole acceptance gate before `electron-builder` produces the NSIS installer, with the runtime directory in `extraResources` outside the asar because native modules and `node.exe` must be real files.

## Alternatives considered

- **Adopt the upstream desktop client.** Upstream master's Electron app imports packages and workspace layouts absent from this fork's baseline; adopting it would drag in upstream's front-end and package-rename wave wholesale, which this fork has deliberately not taken. Rejected: the desktop client is a window over the same web app, so a thin local shell reuses everything the fork already ships.
- **Ship the runtime without bundling Node.** A system Node prerequisite reintroduces exactly the setup burden the desktop form exists to remove for non-developers. Rejected: the bundled `node.exe` keeps the installer self-contained.
- **A browser shortcut instead of an app.** `dsh web` already serves the UI and a pinned tab needs no Electron at all, but it lacks single-window lifecycle, taskbar identity, and install-and-run delivery. Rejected as the delivery form; the browser remains the zero-install fallback for the same interface.

## Consequences

- The installer is large (Electron plus the staged runtime in one NSIS executable); self-containment, not size, is the optimization target.
- `prepare-runtime.ts` and `fixup-closure.ts` are fork-specific build machinery pinned to pnpm legacy-deploy behavior (a deployed workspace package keeps its `workspace:^` specifiers unmaterialized) and to the repository layout; any deploy-behavior or layout change must re-run the staging smoke, which pins the deliverable.
- The desktop client has no desktop-specific surface (native menus, tray, auto-update) and Windows is the only packaged target; both are additive when needed since the shell already owns the runtime lifecycle.
- Development stays plain Electron: `pnpm run desktop:dev` builds the shell and opens the window against the in-repo runtime.
