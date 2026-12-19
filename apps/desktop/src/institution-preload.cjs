// The portal never receives this preload. Only the local shell can request these operations.
const { contextBridge, ipcRenderer } = require('electron')
if (process.isMainFrame && location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  const call = (...args) => ipcRenderer.invoke('uqmr:institution', ...args)
  contextBridge.exposeInMainWorld('uqmrInstitution', {
    status: () => call('status'),
    login: name => call('login', name),
    clear: name => call('clear', name),
    async save(id, link, pdf) {
      try {
        const bytes = await call('pdf', '', link || '', pdf || '')
        if (!bytes?.length) return false
        const response = await fetch('/paper-management/pdf?automatic=1&paper=' + encodeURIComponent(id), {
          method: 'POST', headers: { 'content-type': 'application/pdf' }, body: bytes, redirect: 'error',
        })
        return response.ok
      } catch {
        return false
      }
    },
  })
}
