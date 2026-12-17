import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { exportPdfs } from '../src/remote-pdf.js'

const shell = process.env.UQMR_TEST_SH || (process.platform === 'win32' ? undefined : '/bin/sh')

// Exercise the exact receiver over a binary subprocess pipe in a disposable
// workspace. On Windows, UQMR_TEST_SH may point to Git's usr/bin/sh.exe.
test('approved library export uses the session cwd, verifies bytes and never clobbers existing files', {
  skip: !shell,
}, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-pdf-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const env = { ...process.env, PATH: path.dirname(shell) + path.delimiter + process.env.PATH }
  const cwd = execFileSync(shell, ['-c', 'pwd -P'], { cwd: root, env, encoding: 'utf8' }).trim()
  const cache = path.join(root, 'pm_one.pdf')
  const bytes = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024 * 1024, 0xff), Buffer.from('\0%%EOF')])
  await writeFile(cache, bytes)
  const papers = [{ id: 'pm_one', title: '试验 / A & B' }, { id: 'pm_two', title: 'Missing' }]
  let approvals = 0
  let calls = 0
  let decision = 'allowed-once'
  const library = {
    ctx: { get: key => key === 'approval' && { request: async request => {
      approvals++
      assert.ok(request.reason.includes('UQMRHernessTest'))
      return decision
    } } },
    pdfMaxBytes: 64 * 1024 * 1024,
    paperDocs: () => papers,
    getPaper: id => papers.find(p => p.id === id),
    localPdf: async doc => doc.id === 'pm_one' ? cache : null,
    ensurePdf: async () => ({ local: cache }),
  }
  const scope = {
    fs: { sandboxMode: 'workspace-write' },
    executionLifetime: new AbortController().signal,
    subprocess: { spawn(spec) {
      calls++
      assert.equal(spec.cwd, cwd)
      assert.equal(spec.argv[0], '/bin/sh')
      assert.ok(!JSON.stringify(spec.argv).includes(cache))
      const child = spawn(shell, spec.argv.slice(1), { cwd: root, env, signal: spec.signal, windowsHide: true })
      child.stdout.resume()
      child.stderr.resume()
      return { stdin: child.stdin, done: once(child, 'close').then(([exitCode]) => ({ exitCode })) }
    } },
  }
  const session = { header: { executionWorld: 'ssh:abc', cwd }, executionContext: () => scope }
  const exec = { agent: { session }, signal: new AbortController().signal }
  const args = { directory: 'UQMRHernessTest/Group $1', all: true }
  const run = input => exportPdfs(library, input ?? args, exec)
  const report = await run()
  assert.match(report, /已上传 1，相同跳过 0，失败 1/)
  assert.match(report, /pm_two.pdf/)
  assert.equal(approvals, 1)
  assert.equal(calls, 1)
  const dir = path.join(root, args.directory)
  const file = path.join(dir, '试验 A B - pm_one.pdf')
  assert.deepEqual(await readFile(file), bytes)
  assert.match(await run(), /相同跳过 1/)
  await writeFile(file, 'earlier copy')
  assert.match(await run(), /同名冲突/)
  assert.equal(await readFile(file, 'utf8'), 'earlier copy')
  assert.equal((await readdir(dir)).length, 1)
  assert.match(await run({ directory: args.directory, id: 'pm_two', downloadMissing: true }), /已上传 1/)
  await symlink(root, path.join(root, 'UQMRHernessTest', 'link'), 'junction')
  assert.match(await run({ ...args, directory: 'UQMRHernessTest/link/out' }), /不安全/)
  const before = calls
  decision = 'rejected'
  assert.match(await run(), /未获上传授权/)
  scope.fs.sandboxMode = 'read-only'
  assert.match(await run(), /不可写/)
  session.executionContext = () => { throw new Error('private details') }
  assert.match(await run(), /^SSH 连接不可用/)
  assert.equal(calls, before)
})
