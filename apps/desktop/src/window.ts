import { BrowserWindow } from 'electron'

/** Background matched to the shell's dark theme so first paint is not white. */
const BACKGROUND_COLOR = '#141414'

/**
 * Create the single application window. The window stays hidden until first
 * paint so the boot latency never flashes an empty frame.
 * @returns The hidden window, shown by its `ready-to-show` event.
 */
export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'UQMR',
    autoHideMenuBar: true,
    show: false,
    backgroundColor: BACKGROUND_COLOR,
  })
  window.once('ready-to-show', () => window.show())
  return window
}

/**
 * Render a startup failure inside the window itself instead of leaving a blank
 * frame. The runtime output tail is shown so a misconfigured checkout is
 * diagnosable without reopening the launching terminal.
 * @param window - The window to render into.
 * @param error - The boot failure, already carrying the runtime output tail.
 */
export async function showRuntimeFailure(window: BrowserWindow, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error)
  const html = [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>UQMR</title>',
    `<body style="font-family: system-ui, sans-serif; background: ${BACKGROUND_COLOR}; color: #e6e6e6; padding: 32px;">`,
    '<h2 style="color: #ff6b6b;">UQMR 桌面端启动失败</h2>',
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
