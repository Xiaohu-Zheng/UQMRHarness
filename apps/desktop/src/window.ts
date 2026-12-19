import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'

/** Background matched to the shell's dark theme so first paint is not white. */
const BACKGROUND_COLOR = '#141414'

/**
 * Resolve the window icon: the packaged install carries the dolphin asset in
 * the app resources directory (copied by the after-pack hook), dev resolves it
 * from the workspace. Explicit is required — without an icon, Windows falls
 * back to the loaded page's favicon (the served web app's), which is not the
 * desktop app's own brand.
 */
function resolveIconPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
}

/**
 * Create the single application window. The window stays hidden until first
 * paint so the boot latency never flashes an empty frame.
 * @returns The hidden window, shown by its `ready-to-show` event.
 */
export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    webPreferences: { preload: join(app.getAppPath(), 'src', 'institution-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'UQMR',
    icon: resolveIconPath(),
    autoHideMenuBar: true,
    show: false,
    backgroundColor: BACKGROUND_COLOR,
  })
  window.once('ready-to-show', () => {
    window.show()
  })
  // A target=_blank click (the plugin catalog's "open page" and any future
  // one) hands the URL to the system browser instead of spawning an
  // in-app child window. Non-web schemes are dropped; an openExternal
  // refusal (no default-browser association) is the user's environment,
  // not a shell failure worth reporting.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url).catch(() => {})
    }
    return { action: 'deny' }
  })
  return window
}

/**
 * Render a startup or runtime failure inside the window itself instead of
 * leaving a blank frame. The error text is shown so a misconfigured checkout
 * or a dead runtime is diagnosable without reopening the launching terminal.
 * @param window - The window to render into.
 * @param error - The failure, already carrying the runtime output tail when known.
 * @param heading - Page headline; defaults to the startup-failure wording.
 */
export async function showRuntimeFailure(window: BrowserWindow, error: unknown, heading = 'UQMR 桌面端启动失败'): Promise<void> {
  const message = error instanceof Error ? error.message : String(error)
  const html = [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>UQMR</title>',
    `<body style="font-family: system-ui, sans-serif; background: ${BACKGROUND_COLOR}; color: #e6e6e6; padding: 32px;">`,
    `<h2 style="color: #ff6b6b;">${escapeHtml(heading)}</h2>`,
    `<pre style="white-space: pre-wrap; line-height: 1.6;">${escapeHtml(message)}</pre>`,
    '</body></html>',
  ].join('')
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
