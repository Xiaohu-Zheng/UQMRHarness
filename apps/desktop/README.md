# UQMR Desktop (@uqmr/desktop)

English | [中文](README.zh.md)

The Windows desktop shell of UQMR Harness: an Electron window embedding the complete `uqmr web` runtime (with its own Node and every dependency), ready to use right after installation — no terminal, Node installation, or repository checkout required.

The shape decision (why a home-grown shell instead of syncing the upstream desktop app) is recorded in the Agent Note: [Desktop delivery is a thin Electron host over the uqmr web runtime](../../.agents/notes/implemented/architecture/2026-12-10-desktop-electron-host-over-web-runtime.md).

## Shape

- The main process starts one `uqmr web` child on a free port. It waits up to 60 seconds (180 seconds in a source checkout) for the runtime to announce its URL after plugin loading and return HTTP 200 before loading the page in a 1280×800 window.
- Closing the window stops the runtime process tree with `taskkill /T /F`. If startup times out or the runtime exits unexpectedly, the error page includes recent output and preserves missing module errors from earlier in the log.
- The main process installs a global fallback for uncaught exceptions and rejected Promises (the upstream desktop app once exited wholesale because startup-phase `fetch failed`/ECONNRESET went uncaught): it writes a crash log to `%APPDATA%\UQMR\logs\crash-*.log` (same format as the upstream diagnostics) and renders an error page in the window; the process does not exit.
- The UI is identical to `uqmr web`: the same frontend bundle, served by `dsh-host-frontend-static`.

## Development

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm run build
corepack pnpm run dev:web      # Terminal A
corepack pnpm run desktop:dev  # Terminal B
```

`desktop:dev` runs the root build automatically if required Web or plugin output is missing. Run the build explicitly after pulling changes to refresh existing output.

Two long-running processes form the loop; neither builds an installer. `dev:web` watch-builds every `dsh.client` plugin package to its `lib/client.js`, and the dev runtime stat-polls those files and broadcasts a `rebuilt` frame — saving a client source change (ui-sidebar, ui-conversation, external panels, …) rebuilds and reloads the UI automatically, no window restart. `desktop:dev` runs the checkout's `apps/cli/src/bin.ts web` directly with tsx (workspace root = repository root), so runtime source changes need only closing and reopening the window; the Electron shell itself is rebuilt by the script's tsdown step (`src/`: `main.ts` lifecycle, `runtime.ts` runtime launch, `window.ts` window). The one exception is the web shell itself (`apps/web` and the packages aliased in its `vite.config.ts`): vite compiles them, so rerun `pnpm run build:web` and reload the page. `desktop:package` is the delivery path — run it only when an installer is actually needed.

## Packaging (Windows NSIS installer)

```powershell
# 仓库根执行
corepack pnpm run desktop:package
```

The flow is carried out by `scripts/prepare-runtime.ts` and `scripts/fixup-closure.ts`:

1. `pnpm --filter … deploy --legacy --prod` twice (cli, web bundle); robocopy materializes the merged result into `.build/uqmr-runtime/app`;
2. fixup-closure completes the dependency closure breadth-first (pnpm deploy does not materialize a workspace package's own `workspace:^` dependencies);
3. Node v24 LTS's `node.exe` is placed into `.build/uqmr-runtime/` (the mirror falls back to the official dist);
4. **staging smoke test (the only acceptance gate)**: the staged `node.exe` runs `app/lib/bin.js web`; a random port must return HTTP 200 with content containing UQMR;
5. `electron-builder --win --x64` produces `release/UQMR-Setup-<version>.exe` (`uqmr-runtime` sits outside the asar via extraResources; native modules and `node.exe` must be real files).

Binary downloads all go through mainland-China mirrors: electron dist is cached by postinstall and `electron-builder.yml`'s `electronDist` points straight at the local dist; the NSIS/winCodeSign tooling is fetched via `ELECTRON_BUILDER_BINARIES_MIRROR` (the Huawei Cloud mirror by default).

## System requirements

- Development: Windows + corepack pnpm + a full workspace install (including the `apps/desktop` dependency tree).
- End users: only `UQMR-Setup-<version>.exe` — install it with a double-click and launch UQMR from the Start menu.

## Known limits

- Only Windows x64 is packaged; macOS/Linux are electron-builder configuration extensions.
- No desktop-specific surfaces yet (native menus, tray, auto-update); the UI is the Web UI.
- Credentials and configuration use the UQMR-specific home directory (`~/.uqmr`), fully isolated from a co-installed DeepSeek Harness (`~/.dsh`).
