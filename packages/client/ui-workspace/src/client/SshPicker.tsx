import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button, IconFolderClose16, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspacePickerProps } from './contract/slots.ts'
import css from './SshPicker.module.css'

interface Target {
  id: string
  host: string
  port: number
  user: string
  method: string
  fingerprint: string
  connected: boolean
}
interface Directory { path: string; entries: { name: string; path: string }[] }
interface Props {
  t: WorkspacePickerProps['t']
  close: () => void
  adopt: (id: string, path: string) => Promise<void>
}

async function request<T>(action: string, input: object = {}): Promise<T> {
  const response = await fetch('/ssh-world', {
    method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-UQMR-SSH': '1' },
    body: JSON.stringify({ action, ...input }),
  })
  const result = await response.json() as { value: T; error?: string }
  if (!response.ok || !('value' in result)) throw new Error(result.error ?? 'SSH_REQUEST_FAILED')
  return result.value
}

export const listConnections = () => request<Target[]>('list')

/** Only target id and canonical path leave this dialog via the workspace RPC. */
export function SshPicker({ t, close, adopt }: Props) {
  const formRef = useRef<HTMLFormElement>(null)
  const [targets, setTargets] = useState<Target[]>([])
  const [target, setTarget] = useState<Target>()
  const [method, setMethod] = useState('agent')
  const [directory, setDirectory] = useState<Directory>()
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { void listConnections().then(setTargets, () => { setError(t('ssh.failure')) }) }, [t])
  const run = (work: () => Promise<void>) => {
    if (busy) return
    setError('')
    setBusy(true)
    void work().catch((e: unknown) => {
      const code = e instanceof Error && /^(SSH|REMOTE|FS)_[A-Z_]+$/.test(e.message) ? e.message : ''
      const message = code === 'SSH_CLIENT_UNAVAILABLE' ? t('ssh.unavailable')
        : code === 'SSH_HOST_KEY_CHANGED' ? t('ssh.changed')
          : ['SSH_AUTH_FAILED', 'SSH_CREDENTIAL_REQUIRED'].includes(code) ? t('ssh.auth') : t('ssh.failure')
      setError([message, code].filter(Boolean).join(' · '))
    }).finally(() => { setBusy(false) })
  }
  const back = () => {
    setTarget(undefined)
    setDirectory(undefined)
    setError('')
    run(async () => { setTargets(await listConnections()) })
  }
  const browse = async (id: string, path?: string) => {
    const next = await request<Directory>('browse', { id, path })
    setDirectory(next)
    setPath(next.path)
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    run(async () => {
      if (!target) {
        const input = { host: String(fields.get('host')).trim(), port: Number(fields.get('port')), user: String(fields.get('user')).trim(), method }
        const { fingerprint } = await request<{ fingerprint: string }>('probe', input)
        setTarget({ ...input, id: '', fingerprint, connected: false })
      } else if (!directory) {
        const key = fields.get('key')
        const credentials = target.method === 'key' && key instanceof File
          ? { key: await key.text(), passphrase: fields.get('passphrase') }
          : target.method === 'password' ? { password: fields.get('password') } : {}
        form.reset()
        const { id } = await request<{ id: string }>('connect', { ...target, ...credentials })
        setTarget({ ...target, id, connected: true })
        await browse(id)
      } else await browse(target.id, path)
    })
  }
  return (
    <Modal open onClose={busy ? () => {} : close} title={t('ssh.title')} closeLabel={t('close')}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={target ? back : close}>{target ? t('ssh.back') : t('cancel')}</Button>
        {directory && target
          ? <Button variant="primary" disabled={busy || path !== directory.path} onClick={() => { run(() => adopt(target.id, directory.path)) }}>{t('ssh.choose')}</Button>
          : <Button variant="primary" disabled={busy} onClick={() => { formRef.current?.requestSubmit() }}>
            {target ? target.id ? t('ssh.reconnect') : t('ssh.connect') : t('ssh.verify')}
          </Button>}
      </>}>
      <form ref={formRef} className={css.body} autoComplete="off" onSubmit={submit}>
        <fieldset disabled={busy}>
          {!target && <>
            {targets.length > 0 && <>
              <strong>{t('ssh.saved')}</strong>
              <div className={css.saved}>
                {targets.map(item => <div className={css.row} key={item.id}>
                  <button type="button" className={css.server} onClick={() => {
                    setTarget(item)
                    if (item.connected) run(() => browse(item.id))
                  }}>
                    <span>{item.user}@{item.host}:{item.port}</span>
                    <small className={item.connected ? css.online : undefined}>{item.connected ? t('ssh.online') : t('ssh.offline')} · {item.id.slice(4, 10)}</small>
                  </button>
                  <button type="button" onClick={() => {
                    if (!item.connected && !window.confirm(t('ssh.confirm'))) return
                    run(async () => {
                      await request(item.connected ? 'disconnect' : 'forget', { id: item.id })
                      setTargets(await listConnections())
                    })
                  }}>{item.connected ? t('ssh.disconnect') : t('ssh.forget')}</button>
                </div>)}
              </div>
            </>}
            <strong>{t('ssh.new')}</strong>
            <div className={css.row}>
              <label>{t('ssh.host')}<input name="host" required placeholder="server.example.org" /></label>
              <label className={css.port}>{t('ssh.port')}<input name="port" type="number" required defaultValue={22} min={1} max={65535} /></label>
            </div>
            <div className={css.row}>
              <label>{t('ssh.user')}<input name="user" required /></label>
              <label>{t('ssh.method')}<select value={method} onChange={(e) => { setMethod(e.target.value) }}>
                <option value="agent">SSH Agent</option>
                <option value="key">{t('ssh.key')}</option>
                <option value="password">{t('ssh.password')}</option>
              </select></label>
            </div>
            <small>{t('ssh.note')}</small>
          </>}
          {target && <strong>SSH · {target.user}@{target.host}:{target.port}</strong>}
          {target && !directory && <>
            <code>{target.fingerprint}</code>
            <small>{t('ssh.trust')}</small>
            {target.method === 'password' && <label>{t('ssh.password')}<input autoComplete="new-password" name="password" type="password" required /></label>}
            {target.method === 'key' && <>
              <label>{t('ssh.key')}<input type="file" name="key" required /></label>
              <label>{t('ssh.passphrase')}<input name="passphrase" type="password" autoComplete="new-password" /></label>
            </>}
          </>}
          {target && directory && <>
            <div className={css.row}>
              <button type="button" disabled={directory.path === '/'} onClick={() => { run(() => browse(target.id, directory.path + '/..')) }}>{t('ssh.up')}</button>
              <input aria-label={t('ssh.path')} value={path} onChange={(e) => { setPath(e.target.value) }} required />
              <button type="submit">{t('ssh.go')}</button>
            </div>
            <div key={directory.path} className={css.folders}>
              {directory.entries.length === 0 && <small>{t('ssh.empty')}</small>}
              {[...directory.entries].sort((a, b) => a.name.localeCompare(b.name)).map(entry =>
                <button type="button" key={entry.path} onClick={() => { run(() => browse(target.id, entry.path)) }}>
                  <IconFolderClose16 size={16} />{entry.name}
                </button>)}
            </div>
          </>}
          {!directory && <button type="submit" hidden />}
        </fieldset>
        {busy && <small role="status">{t('ssh.busy')}</small>}
        {error && <span role="alert" className={css.error}>{error}</span>}
      </form>
    </Modal>
  )
}
