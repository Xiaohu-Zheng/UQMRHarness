import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { dial, install, RemoteError } from './transport.js'
import { bind } from './services.js'

export const name = 'ssh-world'

function profile(input) {
  const { host, port, user, method } = input
  if (typeof host !== 'string' || !/^[a-z0-9.:_-]{1,253}$/i.test(host)
      || !Number.isInteger(port) || port < 1 || port > 65535
      || typeof user !== 'string' || !/^[^\s\x00-\x1f@]{1,128}$/.test(user)
      || !['agent', 'key', 'password'].includes(method)) throw new RemoteError('SSH_INVALID_TARGET')
  return { host, port, user, method }
}

export class Worlds {
  connections = new Map()
  scopes = new Map()
  pending = new Set()
  closed = false

  constructor(file) {
    this.file = file
    try { this.targets = JSON.parse(readFileSync(file, 'utf8')) }
    catch (error) {
      if (error.code !== 'ENOENT') throw new RemoteError('SSH_PROFILE_STORE')
      this.targets = []
    }
  }

  save(targets) {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = this.file + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify(targets), { mode: 0o600, flag: 'wx' })
    renameSync(tmp, this.file)
    this.targets = targets
  }

  connection(id) {
    const connection = this.connections.get(id)
    if (!connection) throw new RemoteError('SSH_DISCONNECTED')
    return connection
  }

  async directory(id, path, signal) {
    return this.connection(id).rpc({ op: 'directory', path }, signal)
  }

  scope(ctx, session) {
    const connection = this.connection(session.header.executionWorld)
    const mode = ctx.get('sandboxPolicy').resolve({ session }).mode
    let scope = this.scopes.get(session)
    if (scope && scope.mode !== mode) this.release(session)
    scope = this.scopes.get(session)
    if (!scope) {
      scope = { connection, mode, controller: new AbortController(), contexts: new WeakMap() }
      this.scopes.set(session, scope)
    }
    if (!scope.contexts.has(ctx)) scope.contexts.set(ctx, bind(ctx, session, connection, scope.controller.signal))
    return scope.contexts.get(ctx)
  }

  release(session) {
    this.scopes.get(session)?.controller.abort()
    this.scopes.delete(session)
  }

  disconnect(id) {
    const connection = this.connections.get(id)
    this.connections.delete(id)
    for (const [session, scope] of this.scopes) if (scope.connection === connection) this.release(session)
    connection?.client.end()
  }

  dispose() {
    this.closed = true
    for (const id of this.connections.keys()) this.disconnect(id)
  }

  async control(action, input) {
    if (action === 'list') return this.targets.map(t => ({ ...t, connected: this.connections.has(t.id) }))
    if (action === 'probe') return dial(profile(input), {}, true)
    const saved = this.targets.find(t => t.id === input.id)
    if (input.id && !saved) throw new RemoteError('SSH_UNKNOWN_TARGET')
    if (action === 'connect') {
      const target = saved ?? { ...profile(input), id: 'ssh:' + randomUUID(), fingerprint: input.fingerprint }
      if (typeof target.fingerprint !== 'string' || !/^SHA256:[a-zA-Z0-9+/]{43}$/.test(target.fingerprint)) throw new RemoteError('SSH_VERIFY_HOST')
      if (this.pending.has(target.id)) throw new RemoteError('SSH_BUSY')
      this.pending.add(target.id)
      let client
      try {
        client = await dial(target, input)
        const connection = await install(client)
        if (this.closed || (saved && !this.targets.includes(saved))) throw new RemoteError('SSH_DISCONNECTED')
        if (!saved) this.save([...this.targets, target])
        this.disconnect(target.id)
        this.connections.set(target.id, connection)
        client.once('close', () => {
          if (this.connections.get(target.id) === connection) this.disconnect(target.id)
        })
        return { id: target.id, home: connection.home }
      } catch (error) {
        client?.end()
        throw error
      } finally { this.pending.delete(target.id) }
    }
    if (!saved) throw new RemoteError('SSH_UNKNOWN_TARGET')
    if (action === 'browse') {
      const connection = this.connection(saved.id)
      return connection.rpc({ op: 'browse', path: input.path || connection.home })
    }
    if (action === 'forget' || action === 'disconnect') {
      this.disconnect(saved.id)
      if (action === 'forget') this.save(this.targets.filter(t => t !== saved))
      return {}
    }
    throw new RemoteError('SSH_INVALID_TARGET')
  }
}

// Accept bytes selected in the local UI. Only the registry and the session
// determine the server and workspace root. No Host path is accepted.
export async function uploadSelected(ctx, worlds, req, res) {
  const meta = JSON.parse(decodeURIComponent(req.headers['x-uqmr-file']))
  const { sessionId, workspaceId, executionWorld, directory, name } = meta
  const workspace = ctx.get('workspaceRegistry')?.get(workspaceId)
  if (!workspace?.executionWorld?.startsWith('ssh:') || workspace.executionWorld !== executionWorld
      || !workspace.sessionIds.includes(sessionId)) throw new RemoteError('SSH_UPLOAD_SESSION')

  const sessions = ctx.get('sessions')
  const live = () => sessions.get(sessionId)
  let session = live()
  let temporary = false
  if (!session) {
    const stored = await ctx.get('sessionPersistence')?.inspect(sessionId)
    session = live()
    if (!session && stored) {
      temporary = true
      session = { header: stored.meta, id: stored.meta.id, events: stored.events }
    }
  }
  if (!session || session.header.executionWorld !== executionWorld || session.header.cwd !== workspace.path
      || session.id !== sessionId) throw new RemoteError('SSH_UPLOAD_SESSION')
  const cancel = new AbortController()
  const stop = () => cancel.abort()
  res.once('close', stop)
  try {
    if (res.destroyed) throw new RemoteError('REMOTE_ABORTED')
    const scope = worlds.scope(ctx, session)
    const signal = AbortSignal.any([cancel.signal, scope.executionLifetime])
    const status = await scope.uploads.send({
      directory, name, source: req, size: Number(req.headers['content-length']), signal,
    })
    return { status }
  } finally {
    res.off('close', stop)
    if (temporary) worlds.release(session)
  }
}

// This route is strictly a local, same-origin user interface. It exposes no
// arbitrary exec, file contents or private-key path and is not a model tool.
export function apply(ctx) {
  const worlds = new Worlds(dshHomePath('ssh', 'targets.json'))
  ctx.provide('executionWorld', worlds)
  ctx.effect(() => () => worlds.dispose(), 'ssh-world.close')
  ctx.on('session/disposed', session => worlds.release(session), { global: true })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'sandbox/mode') {
      for (const owner of worlds.scopes.keys()) {
        if (owner.id === session.id) worlds.release(owner)
      }
    }
  }, { global: true })
  ctx.inject(['systemPrompt'], scoped => {
    scoped.systemPrompt.context({
      name: 'ssh:upload', order: 111,
      text: context => context.agent?.session.header.executionWorld
        ? 'For local files of any format, ask the user to select Upload files in the SSH conversation toolbar. Use the resulting remote paths. For library PDFs use paper_library export_pdf directly. Both transfers create directories and work independently of the Bash sandbox, even if bwrap fails. Never disable sandboxing or change system settings for an upload.'
        : '',
    })
  })
  ctx.inject(['webServer'], scoped => {
    scoped.effect(() => scoped.webServer.register({
      kind: 'exact', path: '/ssh-world',
      async handler(req, res) {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        try {
          const binary = req.headers['content-type'] === 'application/octet-stream'
          const host = req.headers.host
          const origin = req.headers.origin
          if (req.method !== 'POST' || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
            || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
            || !['http://' + host, 'https://' + host].includes(origin)
            || (!binary && req.headers['content-type'] !== 'application/json') || req.headers['x-uqmr-ssh'] !== '1') {
            throw new RemoteError('SSH_LOCAL_ONLY')
          }
          if (binary) {
            const value = await uploadSelected(scoped, worlds, req, res)
            res.end(JSON.stringify({ value }))
            return
          }
          const chunks = []
          let size = 0
          for await (const chunk of req) {
            if ((size += chunk.length) > 131072) throw new RemoteError('SSH_REQUEST_LIMIT')
            chunks.push(chunk)
          }
          const input = JSON.parse(Buffer.concat(chunks).toString())
          const value = await worlds.control(input.action, input)
          res.end(JSON.stringify({ value }))
        } catch (error) {
          res.statusCode = 400
          res.end(JSON.stringify({ error: error instanceof RemoteError ? error.code : 'SSH_REQUEST_FAILED' }))
        }
      },
    }), 'ssh-world.control')
  })
}
