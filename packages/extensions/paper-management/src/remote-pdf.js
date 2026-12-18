import { randomUUID } from 'node:crypto'
import { constants, promises as fs } from 'node:fs'
import { posix } from 'node:path'
function filename(doc) {
  const title = Array.from(doc.title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 44).join('')
  return (title ? title + ' - ' : '') + doc.id + '.pdf'
}

// Recheck the managed entry on an opened handle. No model-supplied source
// path, symbolic link, or unbounded read can become an upload.
async function readPdf(library, doc, download) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(doc.id)) return
  const file = download ? (await library.ensurePdf(doc)).local : await library.localPdf(doc)
  if (!file) return
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.size < 5 || stat.size > library.pdfMaxBytes) return
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size) return
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) return
      offset += bytesRead
    }
    if (bytes.subarray(0, 5).toString() === '%PDF-') return bytes
  } finally {
    await handle.close()
  }
}

// Full Access disables ordinary approval prompts. Bind a separate decision to
// the live root agent and this transfer only. Free text never grants consent.
async function confirmTransfer(ctx, agent, reason, signal) {
  const id = randomUUID()
  const allow = '仅本次上传'
  try {
    const reply = await ctx.get('userQuestions')?.ask({
      agent, signal,
      questions: [{
        id, header: '文献库 · SSH 文件传输', question: reason,
        options: [{ label: '取消上传' }, { label: allow }],
      }],
    })
    const answer = reply?.answers?.[0]
    if (!answer) return 'unavailable'
    return reply.answers.length === 1 && answer.id === id && answer.custom === undefined
      && Array.isArray(answer.selected) && answer.selected.length === 1 && answer.selected[0] === allow
      ? 'allowed-once' : 'rejected'
  } catch (error) {
    return error?.code === 'ASK_CANCELLED' ? 'rejected' : 'unavailable'
  }
}

/** Export a snapshot of library IDs only to the invoking SSH session. */
export async function exportPdfs(library, args, exec) {
  const session = exec?.agent?.session
  const { cwd, executionWorld } = session?.header ?? {}
  if (!executionWorld?.startsWith('ssh:') || !cwd || !posix.isAbsolute(cwd)) return '请在 SSH 远程工作区中导出 PDF。'
  const id = typeof args.id === 'string' ? args.id.trim() : ''
  if (Boolean(id) === (args.all === true)) return '请指定单篇论文 id 或明确使用 all=true 导出整库。'
  const papers = id ? [library.getPaper(id)].filter(Boolean) : library.paperDocs()
  if (!papers.length) return id ? '没有找到这篇论文。' : '文献库是空的。'
  let scope
  try { scope = session.executionContext(library.ctx) }
  catch { return 'SSH 连接不可用，请重新连接。' }
  if (!['workspace-write', 'danger-full-access'].includes(scope.fs?.sandboxMode) || !scope.executionLifetime) {
    return '远程工作区不可写，无法传输 PDF。'
  }
  const directory = scope.uploads.destination(args.directory)
  if (!directory) return '请指定当前远程工作区内的目录 directory，不能包含 ..。'
  const signal = AbortSignal.any([scope.executionLifetime, exec.signal].filter(Boolean))
  const download = args.downloadMissing === true
  const reason = `将文献库中${id ? '的论文 ' + id : '全部 ' + papers.length + ' 篇论文'}的 PDF 上传至 SSH 工作区 ${executionWorld.slice(-8)} 的 ${directory}。已有文件不会被覆盖。`
    + (download ? '缺失的 PDF 将先由本机尝试联网下载。' : '仅传输已缓存的 PDF。')
  const approval = library.ctx.get('approval')
  if (signal.aborted) return '上传已取消。'
  const noPrompts = (approval?.overrideOf?.(session) ?? approval?.config?.policy) === 'never'
  if (noPrompts && scope.fs.sandboxMode !== 'danger-full-access') {
    return '会话关闭了审批提示，无法批准本机文件上传。请切换到 Workspace Write 并启用 ask 后重试。'
  }
  const decision = noPrompts
    ? await confirmTransfer(library.ctx, exec.agent, reason, signal)
    : await approval?.request({
      agent: exec.agent, callId: exec.callId, toolName: 'paper_library', reason, signal,
    })
  if (signal.aborted) return '上传已取消。'
  if (decision === 'unavailable') {
    return '无法获取上传确认。请在桌面端的主会话中重试，或使用 Workspace Write 并启用 ask。请勿改用其他方式传输。'
  }
  if (decision !== 'allowed-once') return '未获上传授权或操作已取消。请勿改用其他方式传输。'

  let saved = 0
  let same = 0
  let failed = 0
  const details = []
  for (const doc of papers) {
    if (signal.aborted) break
    const name = filename(doc)
    const bytes = await readPdf(library, doc, download).catch(() => undefined)
    if (signal.aborted) break
    const status = bytes ? await scope.uploads.send({
      directory, name, source: [bytes], size: bytes.length,
      signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]),
    }).catch(error => {
      switch (error?.code) {
        case 'FS_PERMISSION_DENIED':
        case 'FS_SANDBOX_DENIED': return 'permission'
        case 'SSH_UPLOAD_PATH':
        case 'REMOTE_ROOT_CHANGED': return 'unsafe'
        case 'FS_IO_ERROR': return 'storage'
        case 'SSH_UPLOAD_DIGEST': return 'digest'
        case 'SSH_UPLOAD_SIZE': return 'incomplete'
        case 'SSH_TIMEOUT': return 'timeout'
        case 'SSH_DISCONNECTED':
        case 'REMOTE_ABORTED': return 'disconnected'
        default: return 'failed'
      }
    }) : 'missing'
    if (status === 'saved') saved++
    else if (status === 'same') same++
    else failed++
    const label = { saved: '已上传', same: '已存在且校验一致', conflict: '同名冲突，未覆盖',
      missing: '无可用 PDF', unsafe: '远程路径不可用或包含符号链接', failed: '传输失败', disconnected: '传输中断',
      storage: '远程写入失败，请检查剩余空间和文件系统', permission: '远程目录无写入权限',
      incomplete: '文件传输不完整', digest: 'SHA-256 校验失败', timeout: '传输超时' }[status]
    if (id || (status !== 'saved' && status !== 'same' && details.length < 30)) details.push(label + ' · ' + name)
    if (['unsafe', 'disconnected', 'permission', 'storage'].includes(status)) break
  }
  return [`远程目录 ${directory}，共 ${papers.length} 篇，已上传 ${saved}，相同跳过 ${same}，失败 ${failed}，未处理 ${papers.length - saved - same - failed}。`, ...details].join('\n')
}
