/**
 * @deepseek-ai/dsh-host-schedule — scheduled automation for the harness host:
 * user-authored tasks fired on an every-N-minutes or daily-HH:MM cadence into
 * fresh headless sessions through the API gateway. Tasks persist to one YAML
 * document under the harness home; the schedule arithmetic and the trigger
 * live in ./engine.ts as pure functions.
 *
 * The context merge for `ctx.schedule` is owned by the API gateway (the
 * consumer that serves the schedule domain), so the dependency arrow stays
 * one-way: this package types its trigger against `ctx.apiProxy`, and the
 * gateway serves `schedule.*` through the capability face declared on
 * `@deepseek-ai/dsh-host-apiproxy` — never the reverse.
 * @module @deepseek-ai/dsh-host-schedule
 */

import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
// Type-only: the schedule contract and the `ctx.apiProxy` merge for the trigger.
import type {} from '@deepseek-ai/dsh-host-apiproxy'
import { ScheduleDomainError } from '@deepseek-ai/dsh-host-apiproxy'
import type { ScheduleCapability, ScheduleTask, ScheduleTaskId, ScheduleTaskInput } from '@deepseek-ai/dsh-host-apiproxy'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { computeNextDue, fireTask, isDue, SCAN_INTERVAL_MS, validateInput } from './engine.ts'

/** Persisted document shape; versioned so a future migration can refuse politely. */
interface ScheduleFile {
  version: 1
  tasks: ScheduleTask[]
}

const FILE_VERSION = 1
/** User-authored automation plans: owner-private on disk. */
const FILE_MODE = 0o600

/** Narrow an unknown YAML parse result to the v1 document (or reject it). */
function isScheduleFile(value: unknown): value is ScheduleFile {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { version?: unknown; tasks?: unknown }
  return candidate.version === FILE_VERSION && Array.isArray(candidate.tasks)
}

/** Plugin config: `path` overrides the persistence file under the harness home. */
export interface Config {
  /**
   * Persistence file override; the default lives under the harness home
   * (`~/.uqmr/schedule.yaml`). Tests point this at a temp directory.
   */
  path?: string
}

/**
 * The scheduled-automation capability. Mutation verbs mutate memory and
 * queue an async persist (a failed write is logged, never thrown into the
 * RPC path — the in-memory state is already committed and a restart falls
 * back to the last good file); loading a corrupt file fails the service
 * loudly instead of silently running on a stale roster.
 */
export class ScheduleService extends Service implements ScheduleCapability {
  static Config: z<Config> = z.object({
    path: z.string(),
  })

  private readonly filePath: string
  private tasks: ScheduleTask[] = []
  private timer: ReturnType<typeof setInterval> | undefined
  /** Whether a scan pass is mid-flight; ticks never overlap or parallel-fire. */
  private scanning = false

  constructor(ctx: Context, config: Config) {
    super(ctx, 'schedule')
    this.filePath = config.path ?? dshHomePath('schedule.yaml')
  }

  /** Load the persisted roster, then start the unref'd scan interval. */
  async [Service.init](): Promise<void> {
    this.tasks = await this.load()
    this.timer = setInterval(() => { void this.scan() }, SCAN_INTERVAL_MS)
    this.timer.unref()
    this.ctx.effect(() => async () => {
      if (this.timer !== undefined) clearInterval(this.timer)
      this.timer = undefined
    }, 'schedule.timer')
  }

  list(): ScheduleTask[] {
    // Element copies too: a caller mutating a listed task must not bend the roster.
    return this.tasks.map(task => ({ ...task }))
  }

  create(input: ScheduleTaskInput & { enabled?: boolean }): ScheduleTask {
    validateInput(input)
    const now = Date.now()
    const enabled = input.enabled ?? true
    const task: ScheduleTask = {
      id: randomUUID() as ScheduleTaskId,
      name: input.name,
      schedule: input.schedule,
      prompt: input.prompt,
      enabled,
      createdAt: now,
      ...(enabled ? { nextDueAt: computeNextDue(input.schedule, now) } : {}),
    }
    this.tasks.push(task)
    this.queuePersist()
    return task
  }

  update(id: ScheduleTaskId, patch: Partial<ScheduleTaskInput>): ScheduleTask {
    const task = this.require(id)
    const merged = {
      name: patch.name ?? task.name,
      schedule: patch.schedule ?? task.schedule,
      prompt: patch.prompt ?? task.prompt,
    }
    validateInput(merged)
    task.name = merged.name
    task.schedule = merged.schedule
    task.prompt = merged.prompt
    // A schedule edit re-arms the cadence from now; an unchanged schedule
    // keeps its pending fire.
    if (patch.schedule !== undefined && task.enabled) {
      task.nextDueAt = computeNextDue(task.schedule, Date.now())
    }
    this.queuePersist()
    return task
  }

  remove(id: ScheduleTaskId): void {
    const at = this.tasks.findIndex(task => task.id === id)
    if (at === -1) throw notFound(id)
    this.tasks.splice(at, 1)
    this.queuePersist()
  }

  setEnabled(id: ScheduleTaskId, enabled: boolean): ScheduleTask {
    const task = this.require(id)
    task.enabled = enabled
    // Disabled tasks carry no pending fire; re-enabling re-arms from now so
    // a long-disabled task never fires for time that passed while off.
    if (enabled) task.nextDueAt = computeNextDue(task.schedule, Date.now())
    else delete task.nextDueAt
    this.queuePersist()
    return task
  }

  async runNow(id: ScheduleTaskId): Promise<ScheduleTask> {
    const task = this.require(id)
    // Out of band: the trigger outcome lands on lastRun, the regular cadence
    // keeps its own next due time.
    await fireTask(this.gateway(), task, Date.now(), false)
    this.queuePersist()
    return task
  }

  /** Fire every due task, one pass at a time, in due order. */
  private async scan(): Promise<void> {
    if (this.scanning) return
    this.scanning = true
    try {
      const now = Date.now()
      const due = this.tasks
        .filter(task => isDue(task, now))
        .sort((left, right) => (left.nextDueAt ?? 0) - (right.nextDueAt ?? 0))
      for (const task of due) await fireTask(this.gateway(), task, Date.now(), true)
      if (due.length > 0) this.queuePersist()
    } finally {
      this.scanning = false
    }
  }

  /** The gateway is resolved at trigger time: the schedule row composes fine beside or after the gateway. */
  private gateway(): Context['apiProxy'] | undefined {
    return this.ctx.get('apiProxy')
  }

  private require(id: ScheduleTaskId): ScheduleTask {
    const task = this.tasks.find(candidate => candidate.id === id)
    if (task === undefined) throw notFound(id)
    return task
  }

  /** Async persist, failures logged (never thrown into the mutation path). */
  private queuePersist(): void {
    void this.persist().catch((error: unknown) => {
      this.ctx.logger.error(error instanceof Error ? error : new Error(String(error)))
    })
  }

  private async persist(): Promise<void> {
    const doc: ScheduleFile = { version: FILE_VERSION, tasks: this.tasks }
    const content = stringifyYaml(doc)
    await withFileLock(this.filePath, () => writeFileAtomic(this.filePath, content, { mode: FILE_MODE }))
  }

  /** ENOENT is a fresh install; anything else — including a corrupt document — fails the mount loudly. */
  private async load(): Promise<ScheduleTask[]> {
    let text: string
    try {
      text = await readFile(this.filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    const parsed: unknown = parseYaml(text)
    if (parsed === undefined || parsed === null) return []
    if (!isScheduleFile(parsed)) {
      throw new Error(`schedule: ${this.filePath} is not a version-1 schedule document`)
    }
    // Reload discipline for overdue fires: enabled tasks whose due time
    // passed while the host was down re-arm from now instead of replaying.
    const now = Date.now()
    for (const task of parsed.tasks) {
      if (task.enabled && task.nextDueAt !== undefined && task.nextDueAt <= now) {
        task.nextDueAt = computeNextDue(task.schedule, now)
      }
    }
    return parsed.tasks
  }
}

/** `schedule-not-found` rejection carrying the unknown id. */
function notFound(id: ScheduleTaskId): ScheduleDomainError {
  return new ScheduleDomainError('schedule-not-found', { id }, `schedule task "${id}" not found`)
}

export default ScheduleService
