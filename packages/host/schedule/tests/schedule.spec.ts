/**
 * Schedule engine arithmetic, gateway trigger outcomes, and the service's
 * CRUD, persistence, and scan behavior over a temp persistence file. The
 * gateway is a scripted double mounted through ctx.provide — the same
 * optional-capability seam the real composition uses.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ApiProxy, RpcRequest, RpcResponse, ScheduleCapability, ScheduleTask, ScheduleTaskId } from '@deepseek-ai/dsh-host-apiproxy'
import { computeNextDue, fireTask, isDue, parseDailyTime, runJobPrompt, validateInput } from '../src/engine.ts'
import { ScheduleService } from '../src/index.ts'

/** Scripted gateway double plus its call record. */
interface GatewaySpy {
  creates: number
  prompts: string[]
}

function errResponse(request: RpcRequest<unknown>, message: string): RpcResponse<never> {
  return { rpcId: request.rpcId, result: { ok: false, error: { code: 'internal', message, details: {} } } }
}

function fakeGateway(behavior: { createOk?: boolean; promptOk?: boolean } = {}): ApiProxy & GatewaySpy {
  const createOk = behavior.createOk ?? true
  const promptOk = behavior.promptOk ?? true
  const gateway = {
    creates: 0,
    prompts: [],
    sessions: {
      create: (request: RpcRequest<{ }>) => {
        gateway.creates++
        if (!createOk) return Promise.resolve(errResponse(request, 'session creation refused'))
        return Promise.resolve({
          rpcId: request.rpcId,
          result: { ok: true as const, value: { sessionId: `session-${gateway.creates}` as never } },
        })
      },
      prompt: (request: RpcRequest<{ content: { type: string; text?: string }[] }>) => {
        const text = request.payload.content.find(part => part.type === 'text')?.text ?? ''
        gateway.prompts.push(text)
        if (!promptOk) return Promise.resolve(errResponse(request, 'prompt rejected'))
        return Promise.resolve({
          rpcId: request.rpcId,
          result: { ok: true as const, value: { accepted: true as const } },
        })
      },
      // fireTask drives create+prompt only; the remaining SessionsApi members are asserted away.
    } as unknown as ApiProxy['sessions'],
  } as unknown as ApiProxy & GatewaySpy
  return gateway
}

/** Service mounted over a temp file, with the gateway optionally pre-provided. */
async function mountedService(dir: string, gateway?: ApiProxy): Promise<{ ctx: Context; service: ScheduleCapability; path: string }> {
  const ctx = new Context()
  if (gateway !== undefined) ctx.provide('apiProxy', gateway)
  const path = join(dir, 'schedule.yaml')
  await ctx.plugin(ScheduleService, { path })
  // The capability face lives on the context under the service's own name;
  // ctx.plugin returns the plugin fiber, not the mounted service.
  return { ctx, service: ctx.schedule, path }
}

const dirs: string[] = []

afterEach(async () => {
  vi.useRealTimers()
  // The capability persists fire-and-forget; let a queued write land before
  // removing the temp tree (Windows keeps the file locked mid-rename).
  await new Promise(resolve => setTimeout(resolve, 50))
  await Promise.all(
    dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })),
  )
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-schedule-'))
  dirs.push(dir)
  return dir
}

const idOf = (task: { id: string }): ScheduleTaskId => task.id as ScheduleTaskId

describe('daily time parsing and validation', () => {
  it('accepts every on-dial clock face and rejects the rest', () => {
    expect(parseDailyTime('00:00')).toEqual({ hour: 0, minute: 0 })
    expect(parseDailyTime('23:59')).toEqual({ hour: 23, minute: 59 })
    expect(parseDailyTime('24:00')).toBeUndefined()
    expect(parseDailyTime('12:60')).toBeUndefined()
    expect(parseDailyTime('9:30')).toBeUndefined()
    expect(parseDailyTime('')).toBeUndefined()
  })

  it('rejects empty names and prompts and malformed specs', () => {
    const good = { kind: 'interval', minutes: 30 } as const
    expect(() => validateInput({ name: ' ', schedule: good, prompt: 'x' })).toThrow('name must not be empty')
    expect(() => validateInput({ name: 'n', schedule: good, prompt: '  ' })).toThrow('prompt must not be empty')
    expect(() => validateInput({ name: 'n', schedule: { kind: 'interval', minutes: 4 }, prompt: 'x' }))
      .toThrow('integer >= 5')
    expect(() => validateInput({ name: 'n', schedule: { kind: 'interval', minutes: 5.5 }, prompt: 'x' }))
      .toThrow('integer >= 5')
    expect(() => validateInput({ name: 'n', schedule: { kind: 'daily', time: '25:00' }, prompt: 'x' }))
      .toThrow('HH:MM')
    expect(() => validateInput({ name: 'n', schedule: { kind: 'daily', time: '07:05' }, prompt: 'x' })).not.toThrow()
  })
})

describe('computeNextDue', () => {
  it('advances intervals one full period from the anchor', () => {
    const after = Date.parse('2026-01-15T10:00:00')
    expect(computeNextDue({ kind: 'interval', minutes: 5 }, after)).toBe(after + 5 * 60_000)
    expect(computeNextDue({ kind: 'interval', minutes: 90 }, after)).toBe(after + 90 * 60_000)
  })

  it('fires a daily task at today\'s clock face when still ahead, otherwise tomorrow', () => {
    // Local-time anchors: the spec promises the host's local zone.
    const morning = new Date(2026, 0, 15, 10, 0).getTime()
    const todayAt = (hour: number, minute: number, day = 15): number =>
      new Date(2026, 0, day, hour, minute).getTime()
    expect(computeNextDue({ kind: 'daily', time: '09:30' }, morning)).toBe(todayAt(9, 30, 16))
    expect(computeNextDue({ kind: 'daily', time: '10:00' }, morning)).toBe(todayAt(10, 0, 16))
    expect(computeNextDue({ kind: 'daily', time: '10:01' }, morning)).toBe(todayAt(10, 1))
    expect(computeNextDue({ kind: 'daily', time: '23:59' }, morning)).toBe(todayAt(23, 59))
  })

  it('rolls month boundaries through platform date arithmetic', () => {
    // Past today's clock face on the 31st, the next occurrence lands in February.
    const lateJanuary = new Date(2026, 0, 31, 23, 50).getTime()
    expect(computeNextDue({ kind: 'daily', time: '23:45' }, lateJanuary))
      .toBe(new Date(2026, 1, 1, 23, 45).getTime())
  })
})

describe('runJobPrompt outcomes', () => {
  it('creates a session and submits the verbatim prompt', async () => {
    const gateway = fakeGateway()
    const outcome = await runJobPrompt(gateway, 'run the nightly check')
    expect(outcome).toEqual({ ok: true, sessionId: 'session-1' })
    expect(gateway.creates).toBe(1)
    expect(gateway.prompts).toEqual(['run the nightly check'])
  })

  it('reports session-creation and prompt failures distinctly', async () => {
    const createFailed = await runJobPrompt(fakeGateway({ createOk: false }), 'x')
    expect(createFailed).toMatchObject({ ok: false, message: expect.stringContaining('session creation failed') })

    const promptFailed = await runJobPrompt(fakeGateway({ promptOk: false }), 'x')
    expect(promptFailed).toMatchObject({
      ok: false,
      message: expect.stringContaining('prompt submission failed'),
      sessionId: 'session-1',
    })
  })

  it('fails closed when no gateway is mounted', async () => {
    const outcome = await runJobPrompt(undefined, 'x')
    expect(outcome).toMatchObject({ ok: false, message: expect.stringContaining('no API gateway') })
  })
})

describe('fireTask stamping', () => {
  it('records the run without moving a runNow cadence', async () => {
    const task: ScheduleTask = {
      id: 't1' as ScheduleTaskId,
      name: 'n',
      schedule: { kind: 'interval', minutes: 30 } as const,
      prompt: 'p',
      enabled: true,
      createdAt: 1_000,
      nextDueAt: 5_000,
    }
    const at = 2_000
    const run = await fireTask(fakeGateway(), task, at, false)
    expect(task.lastRun).toEqual({ at, ok: true, summary: 'session session-1 accepted', sessionId: 'session-1' })
    expect(run).toBe(task.lastRun)
    expect(task.nextDueAt).toBe(5_000)
  })

  it('advances the cadence only for scheduled fires', async () => {
    const task: ScheduleTask = {
      id: 't2' as ScheduleTaskId,
      name: 'n',
      schedule: { kind: 'daily', time: '04:30' } as const,
      prompt: 'p',
      enabled: true,
      createdAt: 0,
      nextDueAt: 1_000,
    }
    const at = new Date(2026, 2, 10, 4, 30).getTime()
    await fireTask(fakeGateway(), task, at, true)
    expect(task.nextDueAt).toBe(new Date(2026, 2, 11, 4, 30).getTime())
  })

  it('stamps failures onto the run record', async () => {
    const task: ScheduleTask = {
      id: 't3' as ScheduleTaskId,
      name: 'n',
      schedule: { kind: 'interval', minutes: 30 } as const,
      prompt: 'p',
      enabled: true,
      createdAt: 0,
    }
    await fireTask(fakeGateway({ createOk: false }), task, 123, false)
    expect(task.lastRun).toMatchObject({ at: 123, ok: false, summary: expect.stringContaining('session creation failed') })
  })
})

describe('ScheduleService CRUD and persistence', () => {
  it('creates with a computed next due time and serves the list copy', async () => {
    const { service } = await mountedService(await tempDir())
    const task = service.create({
      name: 'nightly',
      schedule: { kind: 'interval', minutes: 5 },
      prompt: 'check the reports',
    })
    expect(task.enabled).toBe(true)
    expect(task.nextDueAt).toBe(task.createdAt + 5 * 60_000)
    const listed = service.list()
    expect(listed).toHaveLength(1)
    expect(listed[0]).not.toBe(task)
    expect(listed[0]).toEqual(task)
  })

  it('creates disabled tasks without a pending fire', async () => {
    const { service } = await mountedService(await tempDir())
    const task = service.create({
      name: 'paused from birth',
      schedule: { kind: 'daily', time: '08:00' },
      prompt: 'p',
      enabled: false,
    })
    expect(task.enabled).toBe(false)
    expect(task.nextDueAt).toBeUndefined()
  })

  it('updates fields and re-arms only on schedule edits', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const { service } = await mountedService(await tempDir())
    const task = service.create({ name: 'a', schedule: { kind: 'interval', minutes: 10 }, prompt: 'p1' })
    vi.setSystemTime(60_000)
    const renamed = service.update(idOf(task), { name: 'b' })
    expect(renamed.name).toBe('b')
    expect(renamed.nextDueAt).toBe(601_000)
    const rescheduled = service.update(idOf(task), { schedule: { kind: 'interval', minutes: 15 } })
    expect(rescheduled.nextDueAt).toBe(60_000 + 15 * 60_000)
    expect(() => service.update(idOf(task), { prompt: ' ' })).toThrow('prompt must not be empty')
  })

  it('toggles enablement and re-arms from now', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(2_000)
    const { service } = await mountedService(await tempDir())
    const task = service.create({ name: 'a', schedule: { kind: 'interval', minutes: 5 }, prompt: 'p' })
    const disabled = service.setEnabled(idOf(task), false)
    expect(disabled.enabled).toBe(false)
    expect(disabled.nextDueAt).toBeUndefined()
    expect(isDue(disabled, 3_000)).toBe(false)
    vi.setSystemTime(90_000)
    const enabled = service.setEnabled(idOf(task), true)
    expect(enabled.nextDueAt).toBe(90_000 + 5 * 60_000)
  })

  it('throws schedule-not-found for unknown ids', async () => {
    const { service } = await mountedService(await tempDir())
    const ghost = 'no-such-task' as ScheduleTaskId
    expect(() => service.update(ghost, { name: 'x' })).toThrow('not found')
    expect(() => service.remove(ghost)).toThrow('not found')
    expect(() => service.setEnabled(ghost, true)).toThrow('not found')
    await expect(service.runNow(ghost)).rejects.toThrow('not found')
  })

  it('persists mutations and reloads them into a fresh service', async () => {
    const dir = await tempDir()
    const first = await mountedService(dir)
    const task = first.service.create({
      name: 'durable',
      schedule: { kind: 'daily', time: '06:30' },
      prompt: 'morning digest',
    })
    first.service.setEnabled(idOf(task), false)
    first.service.remove(idOf(task))
    const kept = first.service.create({ name: 'kept', schedule: { kind: 'interval', minutes: 30 }, prompt: 'p' })

    // Persistence is queued fire-and-forget; poll until the last mutation's
    // write lands (queued writes contend on the writer lock over real ticks).
    await expect.poll(() => readFile(join(dir, 'schedule.yaml'), 'utf8').catch(() => ''))
      .toContain('name: kept')
    const second = await mountedService(dir)
    const reloaded = second.service.list()
    expect(reloaded).toHaveLength(1)
    expect(reloaded[0]).toEqual(kept)
  })

  it('fails the mount loudly on a corrupt document and starts clean on absence', async () => {
    const corrupt = await tempDir()
    // Well-formed YAML with a future version: the version gate rejects it.
    await writeFile(join(corrupt, 'schedule.yaml'), '{ version: 3, nonsense: true }', 'utf8')
    const ctx = new Context()
    await expect(ctx.plugin(ScheduleService, { path: join(corrupt, 'schedule.yaml') })).rejects.toThrow('version-1')

    const fresh = await tempDir()
    const { service } = await mountedService(fresh)
    expect(service.list()).toEqual([])
  })
})

describe('the scan pass', () => {
  it('fires due tasks in order, stamps runs, and advances the cadence', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const gateway = fakeGateway()
    const { service } = await mountedService(await tempDir(), gateway)
    const first = service.create({ name: 'first', schedule: { kind: 'interval', minutes: 5 }, prompt: 'p-first' })
    const second = service.create({ name: 'second', schedule: { kind: 'interval', minutes: 5 }, prompt: 'p-second' })
    // Make the second task due first so the pass proves the due-order sort.
    service.update(idOf(second), { name: 'second' })
    second.nextDueAt = (first.nextDueAt ?? 0) - 1

    await vi.advanceTimersByTimeAsync(5 * 60_000 + 30_000)

    expect(gateway.creates).toBe(2)
    expect(gateway.prompts).toEqual(['p-second', 'p-first'])
    const fired = service.list()
    for (const task of fired) {
      expect(task.lastRun?.ok).toBe(true)
      expect(task.nextDueAt!).toBeGreaterThan(Date.now())
    }
  })

  it('never fires disabled tasks or tasks that are not yet due', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const gateway = fakeGateway()
    const { service } = await mountedService(await tempDir(), gateway)
    const task = service.create({ name: 'later', schedule: { kind: 'interval', minutes: 30 }, prompt: 'p' })
    const off = service.create({ name: 'off', schedule: { kind: 'interval', minutes: 5 }, prompt: 'p', enabled: false })

    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(gateway.creates).toBe(0)

    await vi.advanceTimersByTimeAsync(25 * 60_000 + 30_000)
    expect(gateway.creates).toBe(1)
    expect(gateway.prompts).toEqual(['p'])
    expect(task.lastRun?.ok).toBe(true)
    expect(off.lastRun).toBeUndefined()
  })

  it('runNow fires immediately without moving the regular cadence', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const gateway = fakeGateway()
    const { service } = await mountedService(await tempDir(), gateway)
    const task = service.create({ name: 'on demand', schedule: { kind: 'interval', minutes: 30 }, prompt: 'p-now' })
    const cadence = task.nextDueAt

    await service.runNow(idOf(task))
    expect(gateway.creates).toBe(1)
    expect(gateway.prompts).toEqual(['p-now'])
    expect(task.lastRun?.ok).toBe(true)
    expect(task.nextDueAt).toBe(cadence)
  })

  it('records a gateway-less trigger as a failed run', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000)
    const { service } = await mountedService(await tempDir())
    const task = service.create({ name: 'no gateway', schedule: { kind: 'interval', minutes: 5 }, prompt: 'p' })

    await service.runNow(idOf(task))
    expect(task.lastRun).toMatchObject({ ok: false, summary: expect.stringContaining('no API gateway') })
  })
})
