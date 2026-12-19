import { BrowserWindow, ipcMain, session, type Session } from 'electron'
import { publishers, resolveTarget, type Publisher } from './publishers.ts'

/** Set up a distinct authenticated browser profile for each publisher, with no preload or Node privileges. */
function isolatedSession(provider: Publisher): Session {
  const profile = session.fromPartition('persist:uqmr-library-' + provider)
  profile.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  profile.setPermissionCheckHandler(() => false)
  profile.webRequest.onBeforeRequest((details, done) => {
    done({ cancel: !/^(https:|data:|blob:|about:blank$)/.test(details.url) })
  })
  return profile
}

async function fetchPaper(profile: Session, url: string): Promise<Buffer | null> {
  const limit = 64 * 1024 * 1024
  const response = await profile.fetch(url, {
    credentials: 'include', signal: AbortSignal.timeout(35000), headers: { accept: 'application/pdf' },
  })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel()
    return null
  }
  const chunks: Uint8Array[] = []
  const reader = response.body.getReader()
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) return null
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const bytes = Buffer.concat(chunks)
  return bytes.subarray(0, 5).toString() === '%PDF-' && bytes.subarray(-1024).includes('%%EOF') ? bytes : null
}

/** Bind the private IPC channel to the first-party top frame of this runtime only. */
export function bindInstitutionAccess(owner: BrowserWindow, origin: string): void {
  const profiles = new Map<Publisher, Session>()
  const windows = new Map<Publisher, BrowserWindow>()
  const channel = 'uqmr:institution'
  ipcMain.handle(channel, async (event, action: string, name: Publisher, link: string, pdf: string) => {
    if (event.sender !== owner.webContents || event.senderFrame !== owner.webContents.mainFrame
      || new URL(event.senderFrame.url).origin !== origin) return null
    try {
      if (action === 'status') return [...profiles.keys()]
      if (action === 'pdf') {
        if (!profiles.size || typeof link !== 'string' || typeof pdf !== 'string') return null
        const target = await resolveTarget(link, pdf)
        if (!target) return null
        const profile = profiles.get(target.publisher)
        if (!profile) return null
        const bytes = await fetchPaper(profile, target.url)
        return profiles.has(target.publisher) ? bytes : null
      }
      if (!Object.hasOwn(publishers, name)) return false
      const profile = profiles.get(name) ?? isolatedSession(name)
      if (action === 'clear') {
        profiles.delete(name)
        windows.get(name)?.destroy()
        await profile.clearData()
        await profile.clearAuthCache()
        await profile.closeAllConnections()
        return true
      }
      if (action !== 'login') return false
      const current = windows.get(name)
      if (current) { current.focus(); return true }
      const portal = new BrowserWindow({
        parent: owner, width: 1080, height: 800, autoHideMenuBar: true,
        webPreferences: { session: profile, sandbox: true, nodeIntegration: false, contextIsolation: true, webviewTag: false },
      })
      windows.set(name, portal)
      portal.on('closed', () => windows.delete(name))
      portal.webContents.on('page-title-updated', event => event.preventDefault())
      portal.webContents.on('did-navigate', (_event, url) => portal.setTitle('UQMR · ' + new URL(url).origin))
      portal.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('https://')) void portal.loadURL(url).catch(() => {})
        return { action: 'deny' }
      })
      try {
        await portal.loadURL(publishers[name])
        profiles.set(name, profile)
        return true
      } catch {
        if (!portal.isDestroyed()) portal.destroy()
        return false
      }
    } catch {
      // Never forward network errors containing authentication redirects to the UI or crash log.
      return null
    }
  })
  owner.once('closed', () => {
    ipcMain.removeHandler(channel)
    for (const portal of windows.values()) portal.destroy()
    profiles.clear()
  })
}
