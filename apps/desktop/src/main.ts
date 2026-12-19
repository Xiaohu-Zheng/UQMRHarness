import { app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { bindInstitutionAccess } from './institution.ts'
import { writeCrashLog } from './crash-log.ts'
import { findFreePort, resolveRuntimeSpec, startRuntime, stopRuntime, type RunningRuntime } from './runtime.ts'
import { createWindow, showRuntimeFailure } from './window.ts'

let window: BrowserWindow | undefined
let runtime: RunningRuntime | undefined
// True from `before-quit` on: a child exit seen afterwards is the intentional
// teardown, not a runtime crash worth reporting.
let stopping = false
// Flips once boot() has resolved; unhandled failures before it are `booting`.
let booted = false

/**
 * Persist one unhandled main-process failure as a crash log beside the app
 * data and surface it in the window. The upstream desktop once exited on an
 * unhandled boot-time `fetch failed` (ECONNRESET); this handler is the shell's
 * promise that a transport-level failure degrades to an error page instead of
 * a dead process.
 * @param error - The uncaught exception or unhandled rejection reason.
 */
function reportUnhandled(error: unknown): void {
  writeCrashLog({
    dir: join(app.getPath('userData'), 'logs'),
    phase: booted ? 'running' : 'booting',
    appLabel: `@uqmr/desktop ${app.getVersion()}`,
    locale: resolveLocale(),
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    pid: process.pid,
    error,
  })
  const target = window
  if (target !== undefined && !target.isDestroyed()) {
    showRuntimeFailure(target, error, 'UQMR 遇到未处理的错误').catch(() => {
      // The error page itself failed to render (window mid-close, GPU gone);
      // the crash log written above is the remaining record.
    })
  }
}

function resolveLocale(): string {
  try {
    return app.getLocale()
  } catch {
    // `getLocale` is documented for the ready phase; a pre-ready crash still logs.
    return 'unknown'
  }
}

// Node turns an unhandled rejection into an exit and Electron turns an
// uncaught exception into its error dialog; both must land here instead.
process.on('uncaughtException', reportUnhandled)
process.on('unhandledRejection', reportUnhandled)

/**
 * Boot sequence: pick a free port, launch the `uqmr web` runtime behind it, and
 * load the served UI once it answers. A runtime that dies or never serves
 * renders its output in the window instead of a silent blank frame. Every
 * failure is caught here; `boot` itself never rejects.
 */
async function boot(): Promise<void> {
  const appWindow = createWindow()
  window = appWindow
  try {
    const port = await findFreePort()
    const running = startRuntime(resolveRuntimeSpec({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
      port,
    }), port)
    runtime = running
    await running.ready
    if (stopping || appWindow.isDestroyed()) return
    let reported = false
    const reportExit = (): void => {
      if (reported || runtime !== running || stopping || appWindow.isDestroyed()) return
      reported = true
      runtime = undefined
      const { exitCode, signalCode } = running.child
      const detail = `UQMR 运行时已退出 (code: ${exitCode}, signal: ${signalCode})\n--- uqmr web output ---\n${running.outputTail()}`
      void showRuntimeFailure(appWindow, new Error(detail), 'UQMR 桌面端运行时已停止').catch(() => {
        // The window may close while the diagnostic page loads.
      })
    }
    running.child.once('close', reportExit)
    try {
      bindInstitutionAccess(appWindow, `http://127.0.0.1:${port}`)
      await appWindow.loadURL(`http://127.0.0.1:${port}/`)
      booted = true
    } catch (error: unknown) {
      // A child exit interrupts navigation. Its close handler owns the one
      // diagnostic page, even if loadURL rejects first with ERR_ABORTED.
      if (reported || running.child.exitCode !== null || running.child.signalCode !== null) return
      throw error
    }
  } catch (error: unknown) {
    if (runtime) {
      stopRuntime(runtime.child)
    }
    runtime = undefined
    if (!stopping && !appWindow.isDestroyed()) await showRuntimeFailure(appWindow, error)
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  // A second launch must not boot a competing runtime; the first instance is
  // focused instead through the `second-instance` event.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window === undefined) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  void app.whenReady().then(() => boot())
  app.on('window-all-closed', () => {
    app.quit()
  })
  app.on('before-quit', () => {
    // Mark the intentional teardown before killing so the runtime's exit
    // event is not reported as a crash.
    stopping = true
    if (runtime !== undefined) stopRuntime(runtime.child)
  })
}
