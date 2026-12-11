import { app, type BrowserWindow } from 'electron'
import { findFreePort, resolveRuntimeSpec, startRuntime, stopRuntime, type RunningRuntime } from './runtime.ts'
import { createWindow, showRuntimeFailure } from './window.ts'

let window: BrowserWindow | undefined
let runtime: RunningRuntime | undefined

/**
 * Boot sequence: pick a free port, launch the `dsh web` runtime behind it, and
 * load the served UI once it answers. A runtime that dies or never serves
 * renders its output in the window instead of a silent blank frame. Every
 * failure is caught here; `boot` itself never rejects.
 */
async function boot(): Promise<void> {
  const appWindow = createWindow()
  window = appWindow
  try {
    const port = await findFreePort()
    runtime = startRuntime(resolveRuntimeSpec({
      isPackaged: app.isPackaged,
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
      port,
    }), port)
    await runtime.ready
    await appWindow.loadURL(`http://127.0.0.1:${port}/`)
  } catch (error: unknown) {
    runtime = undefined
    await showRuntimeFailure(appWindow, error)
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
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    if (runtime !== undefined) stopRuntime(runtime.child)
  })
}
