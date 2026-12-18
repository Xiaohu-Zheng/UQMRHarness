import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { exportPdfs } from '../src/remote-pdf.js'

test('approved library export supplies only cached PDF bytes to the session upload service', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'uqmr-pdf-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const cwd = '/work'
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
    uploads: {
      destination: dir => cwd + '/' + dir,
      async send({ directory, name, source, size }) {
        calls++
        assert.equal(directory, '/work/UQMRHernessTest/Group $1')
        assert.ok(['试验 A B - pm_one.pdf', 'Missing - pm_two.pdf'].includes(name))
        assert.equal(size, bytes.length)
        assert.deepEqual(Buffer.concat(source), bytes)
        return 'saved'
      },
    },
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
  assert.match(await run({ directory: args.directory, id: 'pm_two', downloadMissing: true }), /已上传 1/)
  const before = calls
  const normalGet = library.ctx.get
  library.ctx.get = () => ({ overrideOf: () => 'never' })
  assert.match(await run(), /Workspace Write/)
  library.ctx.get = normalGet
  const original = scope.uploads.send
  scope.uploads.send = async () => { throw Object.assign(new Error('sensitive details'), { code: 'FS_PERMISSION_DENIED' }) }
  const denied = await run()
  assert.match(denied, /无写入权限/)
  assert.doesNotMatch(denied, /sensitive/)
  scope.uploads.send = original
  decision = 'rejected'
  assert.match(await run(), /未获上传授权/)
  scope.fs.sandboxMode = 'read-only'
  assert.match(await run(), /不可写/)
  session.executionContext = () => { throw new Error('private details') }
  assert.match(await run(), /^SSH 连接不可用/)
  assert.equal(calls, before)
})
