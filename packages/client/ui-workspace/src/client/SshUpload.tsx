import { useEffect, useRef, useState } from 'react'
import { Button, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkspaceView } from '@deepseek-ai/dsh-client-runtime/client'
import css from './SshUpload.module.css'

type Props = PropsRuntime<'conversation.input.left'> & PropsLocale<'workspace'>
type Status = 'pending' | 'sending' | 'verify' | 'cancelled' | 'saved' | 'same' | 'failed'
  | 'unsafe' | 'conflict' | 'readonly' | 'disconnected' | 'session'
  | 'permission' | 'storage' | 'digest' | 'incomplete' | 'timeout'
type Item = { file: File; status: Status; progress: number }
type Target = { workspaceId: string; executionWorld: string; sessionId: string; directory: string }

function complete(item: Item) {
  return item.status === 'saved' || item.status === 'same'
}

function upload(file: File, target: Target, signal: AbortSignal, progress: (value: number) => void): Promise<Status> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest()
    const abort = () => { request.abort() }
    request.open('POST', '/ssh-world')
    request.responseType = 'json'
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    request.setRequestHeader('X-UQMR-SSH', '1')
    request.setRequestHeader('X-UQMR-File', encodeURIComponent(JSON.stringify({ ...target, name: file.name })))
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total) progress(Math.floor(event.loaded * 100 / event.total))
    }
    request.onloadend = () => {
      signal.removeEventListener('abort', abort)
      if (signal.aborted) return resolve('cancelled')
      const result = request.response as { error?: string; value?: { status?: string } } | null
      switch (result?.error) {
        case 'SSH_DISCONNECTED': return resolve('disconnected')
        case 'SSH_UPLOAD_SESSION': return resolve('session')
        case 'FS_SANDBOX_DENIED': return resolve('readonly')
        case 'FS_PERMISSION_DENIED': return resolve('permission')
        case 'FS_IO_ERROR': return resolve('storage')
        case 'SSH_UPLOAD_DIGEST': return resolve('digest')
        case 'SSH_UPLOAD_SIZE': return resolve('incomplete')
        case 'SSH_TIMEOUT': return resolve('timeout')
        case 'REMOTE_ROOT_CHANGED':
        case 'SSH_UPLOAD_PATH': return resolve('unsafe')
      }
      const status = result?.value?.status
      if (request.status === 200 && (status === 'saved' || status === 'same' || status === 'conflict' || status === 'unsafe')) {
        resolve(status)
      } else resolve('failed')
    }
    signal.addEventListener('abort', abort, { once: true })
    request.send(file)
  })
}

function UploadIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" aria-hidden>
    <path d="M12 15V3m-5 5 5-5 5 5M4 14v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4" />
  </svg>
}

function Dialog({ workspace, sessionId, t, close }: Pick<Props, 'sessionId' | 't'> & {
  workspace: WorkspaceView
  close: () => void
}) {
  const [items, setItems] = useState<Item[]>([])
  const [folder, setFolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => () => { controller.current?.abort() }, [])
  const ready = items.filter(item => !complete(item))
  const finished = items.filter(complete)
  const parts = folder.split('/').filter(part => part && part !== '.')
  const invalid = folder.startsWith('/') || folder.includes('\\') || parts.includes('..') || /^[a-z]:/i.test(folder)
  const directory = parts.join('/') || '.'
  const path = [workspace.path.replace(/\/$/, ''), ...parts].join('/') || '/'
  function add(files: FileList | null) {
    if (!files || busy) return
    const additions: Item[] = Array.from(files, file => ({ file, status: 'pending', progress: 0 }))
    setItems(old => [...old, ...additions])
    setCopied(false)
  }
  async function send() {
    if (controller.current || invalid || !workspace.executionWorld) return
    const run = new AbortController()
    controller.current = run
    setBusy(true)
    setCopied(false)
    const target = { sessionId, workspaceId: workspace.workspaceId, executionWorld: workspace.executionWorld, directory }
    try {
      for (const item of ready) {
        if (run.signal.aborted) break
        const index = items.indexOf(item)
        const update = (status: Status, progress = 0) => {
          setItems(old => old.map((entry, i) => i === index ? { ...entry, status, progress } : entry))
        }
        update('sending')
        const status = await upload(item.file, target, run.signal, (value) => {
          update(value === 100 ? 'verify' : 'sending', value)
        }).catch(() => 'failed' as const)
        update(status)
        if (['disconnected', 'readonly', 'session', 'permission', 'storage'].includes(status)) break
      }
    } finally {
      controller.current = null
      setBusy(false)
    }
  }
  const copy = async () => {
    const paths = finished.map(({ file }) => path.replace(/\/$/, '') + '/' + file.name)
    await navigator.clipboard.writeText(paths.join('\n'))
    setCopied(true)
  }
  return <Modal open title={t('upload.open')} closeLabel={t('close')} onClose={busy ? () => {} : close}
    footer={<>
      {finished.length > 0 && <Button variant="outline" onClick={() => { void copy().catch(() => setCopied(false)) }}>
        {t(copied ? 'upload.copied' : 'upload.copy')}
      </Button>}
      {busy ? <Button variant="outline" onClick={() => controller.current?.abort()}>{t('upload.stop')}</Button>
        : <>
          <Button variant="outline" onClick={close}>{t('close')}</Button>
          {ready.length > 0 && <Button variant="primary" disabled={invalid} onClick={() => { void send() }}>
            {t('upload.send', { n: ready.length })}
          </Button>}
        </>}
    </>}>
    <div className={css.body}>
      <div className={css.target}><span>SSH · {workspace.executionWorld?.slice(4, 10)}</span> {workspace.title}</div>
      <label>{t('upload.folder')}
        <input value={folder} placeholder={t('upload.root')} disabled={busy || finished.length > 0}
          aria-invalid={invalid} onChange={e => setFolder(e.target.value)} />
      </label>
      <code className={invalid ? css.error : undefined}>{invalid ? t('upload.unsafe') : path}</code>
      <input hidden ref={picker} type="file" multiple onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      <button type="button" disabled={busy} className={css.drop} data-active={dragging}
        onClick={() => picker.current?.click()}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDragging(false); add(e.dataTransfer.files) }}>
        <UploadIcon /><strong>{t('upload.select')}</strong><small>{t('upload.hint')}</small>
      </button>
      {items.length > 0 && <>
        <div className={css.summary}>
          <span>{finished.length} / {items.length} · {t('upload.saved')}</span>
          <button type="button" disabled={busy} onClick={() => setItems([])}>{t('upload.clear')}</button>
        </div>
        <div className={css.files} aria-live="polite">
          {items.map((item, i) => <div className={css.row} key={i}>
            <span className={css.file} title={item.file.name}>{item.file.name}</span>
            <span className={complete(item) ? css.success : ['pending', 'sending', 'verify'].includes(item.status) ? undefined : css.error}>
              {t(`upload.${item.status}`)}{item.status === 'sending' && ' ' + item.progress + '%'}
            </span>
            {!busy && <button type="button" aria-label={t('upload.remove') + ' ' + item.file.name}
              onClick={() => { setItems(old => old.filter(entry => entry !== item)); setCopied(false) }}>×</button>}
          </div>)}
        </div>
      </>}
    </div>
  </Modal>
}

/** Show file transfer only for the registered SSH workspace owning this conversation. */
export function SshUpload({ useWorkspaces, sessionId, t }: Props) {
  const workspace = useWorkspaces(state => state.items.find(item => item.executionWorld && item.sessionIds.includes(sessionId)))
  const [open, setOpen] = useState(false)
  if (!workspace) return null
  return <>
    <Tooltip label={t('upload.open')} side="top" delayMs={300}>
      <button className={css.trigger} type="button" aria-label={t('upload.open')} onClick={() => setOpen(true)}>
        <UploadIcon />
      </button>
    </Tooltip>
    {open && <Dialog key={sessionId} sessionId={sessionId} workspace={workspace} t={t} close={() => setOpen(false)} />}
  </>
}
