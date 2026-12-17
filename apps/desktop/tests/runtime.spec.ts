import { describe, expect, it } from 'vitest'
import { findFreePort, startRuntime, stopRuntime } from '../src/runtime.ts'

async function serve(onListen: string) {
  const port = await findFreePort()
  const script = `
    const http = require('node:http')
    const port = ${port}
    const server = http.createServer((_, response) => response.end('ok'))
    server.listen(port, '127.0.0.1', () => { ${onListen} })
  `
  return startRuntime({ command: process.execPath, args: ['-e', script], cwd: process.cwd() }, port)
}

describe('desktop runtime startup', () => {
  it('keeps the missing module error when a plugin fails after HTTP starts serving', async () => {
    const runtime = await serve(`
      console.log('uqmr web: http://127.0.0.1:' + port + '0')
      setTimeout(() => {
        console.error("Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'missing-test'")
        console.error('    at moduleResolve\\n'.repeat(55))
        console.error("  code: 'ERR_MODULE_NOT_FOUND'")
        server.close()
        process.exitCode = 1
      }, 1100)
    `)
    try {
      await expect(runtime.ready).rejects.toThrow(/Cannot find package 'missing-test'/)
    } finally {
      stopRuntime(runtime.child)
    }
  })

  it('accepts a split URL announcement with a LAN address and CRLF', async () => {
    const runtime = await serve(`
      process.stdout.write('uqmr we')
      setTimeout(() => process.stdout.write('b: http://127.0.0.1:' + port + ' (LAN: http://192.0.2.1:' + port + ')\\r\\n'), 50)
    `)
    try {
      await runtime.ready
      expect(runtime.child.exitCode).toBeNull()
    } finally {
      stopRuntime(runtime.child)
    }
  })

  it('rejects immediately if the runtime executable is missing', async () => {
    const runtime = startRuntime({ command: 'uqmr-nonexistent-executable', args: [], cwd: process.cwd() }, 1)
    await expect(runtime.ready).rejects.toThrow(/ENOENT/)
  })
})
