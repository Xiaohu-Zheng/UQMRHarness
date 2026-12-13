// @vitest-environment jsdom
/** What the Schedules panel renders from the Host's task list, and what its actions request. */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type { RpcId, RpcResponse, ScheduleTask } from '@deepseek-ai/dsh-host-apiproxy/api'
import { SchedulesPanel, scheduleLabel } from '../src/client/SchedulesPanel.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en) => en[key]

type SchedulesApi = ConnectionHandle['api']['schedule']

const ok = <T,>(value: T): RpcResponse<T> => ({ rpcId: 'r1' as RpcId, result: { ok: true, value } })

const fail = (message: string): RpcResponse<never> => ({
  rpcId: 'r1' as RpcId,
  result: { ok: false, error: { code: 'internal', message, details: {} } },
})

const task = (overrides: Partial<ScheduleTask> = {}): ScheduleTask => ({
  id: 'task-1' as ScheduleTask['id'],
  name: 'Nightly digest',
  schedule: { kind: 'daily', time: '23:30' },
  prompt: 'Summarize the changelog.',
  enabled: true,
  createdAt: 0,
  ...overrides,
})

const fakeApi = (overrides: Record<string, unknown> = {}): SchedulesApi => ({
  list: vi.fn(async () => ok({ tasks: [] })),
  create: vi.fn(async () => ok({ task: task() })),
  update: vi.fn(async () => ok({ task: task() })),
  remove: vi.fn(async () => ok({ removed: true })),
  setEnabled: vi.fn(async () => ok({ task: task() })),
  runNow: vi.fn(async () => ok({ task: task() })),
  ...overrides,
} as unknown as SchedulesApi)

describe('scheduleLabel', () => {
  it('composes the cadence line for both firing models', () => {
    expect(scheduleLabel({ kind: 'interval', minutes: 15 }, t)).toBe('Every 15 min')
    expect(scheduleLabel({ kind: 'daily', time: '08:30' }, t)).toBe('Daily at 08:30')
  })
})

describe('SchedulesPanel', () => {
  it('renders the task rows the Host returned', async () => {
    const api = fakeApi({
      list: vi.fn(async () => ok({
        tasks: [
          task(),
          task({
            id: 'task-2' as ScheduleTask['id'],
            name: 'Scan sweep',
            schedule: { kind: 'interval', minutes: 15 },
            enabled: false,
          }),
        ],
      })),
    })
    render(<SchedulesPanel api={api} t={t} />)

    expect(await screen.findByText('Nightly digest')).toBeDefined()
    expect(screen.getByText('Scan sweep')).toBeDefined()
    expect(screen.getByText('Daily at 23:30')).toBeDefined()
    expect(screen.getByText('Every 15 min')).toBeDefined()
    expect(screen.getByText(en.enabled)).toBeDefined()
    expect(screen.getByText(en.disabled)).toBeDefined()
    // A disabled task hides its next-run line and offers the enable action.
    expect(screen.queryByText(`${en.nextRun}:`)).toBeNull()
    expect(screen.getByRole('button', { name: en.enable })).toBeDefined()
    expect(screen.getByRole('button', { name: en.disable })).toBeDefined()
    expect(screen.getAllByRole('button', { name: en.runNow }).length).toBe(2)
    expect(screen.getAllByRole('button', { name: en.remove }).length).toBe(2)
    expect(screen.getAllByText(`${en.lastRun}: ${en.neverRun}`)).toHaveLength(2)
  })

  it('shows the empty copy when the Host has no tasks', async () => {
    const api = fakeApi()
    render(<SchedulesPanel api={api} t={t} />)

    expect(await screen.findByText(en.panelEmpty)).toBeDefined()
    expect(api.list).toHaveBeenCalledTimes(1)
  })

  it('offers retry after a failed load', async () => {
    const api = fakeApi({ list: vi.fn(async () => fail('gateway down')) })
    render(<SchedulesPanel api={api} t={t} />)

    expect(await screen.findByText(en.loadFailed)).toBeDefined()
    expect(screen.queryByText(en.panelEmpty)).toBeNull()
  })

  it('recovers through retry after a failed load', async () => {
    let calls = 0
    const api = fakeApi({
      list: vi.fn(async () => {
        calls += 1
        return calls === 1 ? fail('gateway down') : ok({ tasks: [task()] })
      }),
    })
    render(<SchedulesPanel api={api} t={t} />)

    expect(await screen.findByText(en.loadFailed)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: en.retry }))

    expect(await screen.findByText('Nightly digest')).toBeDefined()
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('requests runNow for the named task and re-reads the list', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [task()] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.runNow }))

    await waitFor(() => expect(api.runNow).toHaveBeenCalledTimes(1))
    expect(api.runNow).toHaveBeenCalledWith({ id: 'task-1' })
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(en.actionFailed)).toBeNull()
  })

  it('re-enables a disabled task through setEnabled', async () => {
    const api = fakeApi({
      list: vi.fn(async () => ok({ tasks: [task({ enabled: false })] })),
    })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.enable }))

    await waitFor(() => expect(api.setEnabled).toHaveBeenCalledTimes(1))
    expect(api.setEnabled).toHaveBeenCalledWith({ id: 'task-1', enabled: true })
  })

  it('requests removal for the named task', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [task()] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.remove }))

    await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1))
    expect(api.remove).toHaveBeenCalledWith({ id: 'task-1' })
  })

  it('surfaces a rejected mutation once', async () => {
    const api = fakeApi({
      list: vi.fn(async () => ok({ tasks: [task()] })),
      runNow: vi.fn(async () => fail('session refused')),
    })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.runNow }))

    expect(await screen.findByText(en.actionFailed)).toBeDefined()
  })

  it('opens the form and submits a validated interval task', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))

    expect(screen.getByText(en.formTitle)).toBeDefined()
    expect(screen.getByText(en.quotaHint)).toBeDefined()
    fireEvent.change(screen.getByPlaceholderText(en.namePlaceholder), { target: { value: 'Digest job' } })
    fireEvent.change(screen.getByLabelText(en.promptLabel), { target: { value: 'Do the thing.' } })
    fireEvent.click(screen.getByRole('button', { name: en.submit }))

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
    expect(api.create).toHaveBeenCalledWith({
      name: 'Digest job',
      schedule: { kind: 'interval', minutes: 15 },
      prompt: 'Do the thing.',
      enabled: true,
    })
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(en.formTitle)).toBeNull()
  })

  it('gates submit until name, prompt, and cadence are valid', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))

    const submit = screen.getByRole('button', { name: en.submit }) as HTMLButtonElement
    // Empty name and prompt.
    expect(submit.disabled).toBe(true)

    fireEvent.change(screen.getByPlaceholderText(en.namePlaceholder), { target: { value: 'Digest job' } })
    fireEvent.change(screen.getByLabelText(en.promptLabel), { target: { value: 'Do the thing.' } })
    expect(submit.disabled).toBe(false)

    // Below the 5-minute floor.
    fireEvent.change(screen.getByLabelText(en.minutesLabel), { target: { value: '3' } })
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(en.minutesLabel), { target: { value: '5' } })
    expect(submit.disabled).toBe(false)

    // The daily branch gates on the HH:MM grammar: the carried-over default
    // time stays valid, so the case drives it invalid and back.
    fireEvent.change(screen.getByLabelText(en.kindLabel), { target: { value: 'daily' } })
    expect(submit.disabled).toBe(false)
    fireEvent.change(screen.getByLabelText(en.timeLabel), { target: { value: '9:00' } })
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(en.timeLabel), { target: { value: '07:05' } })
    expect(submit.disabled).toBe(false)
    expect(api.create).not.toHaveBeenCalled()
  })

  it('discards the draft on cancel', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))

    expect(screen.queryByText(en.formTitle)).toBeNull()
    expect(api.create).not.toHaveBeenCalled()
  })

  it('renders the run lines for a fired task, including a refused run', async () => {
    const nextDue = Date.parse('2026-02-01T23:30:00')
    const lastOk = Date.parse('2026-01-31T23:30:00')
    const lastRefused = Date.parse('2026-01-31T12:00:00')
    const api = fakeApi({
      list: vi.fn(async () => ok({
        tasks: [
          task({
            nextDueAt: nextDue,
            lastRun: { at: lastOk, ok: true, summary: 'session session-1 accepted' },
          }),
          task({
            id: 'task-2' as ScheduleTask['id'],
            name: 'Refused run',
            lastRun: { at: lastRefused, ok: false, summary: 'gateway refused the prompt' },
          }),
        ],
      })),
    })
    render(<SchedulesPanel api={api} t={t} />)

    expect(await screen.findByText('Nightly digest')).toBeDefined()
    expect(screen.getByText(`${en.nextRun}: ${new Date(nextDue).toLocaleString()}`)).toBeDefined()
    expect(screen.getByText(`${en.lastRun}: ${new Date(lastOk).toLocaleString()}`)).toBeDefined()
    expect(screen.getByText('gateway refused the prompt')).toBeDefined()
  })

  it('reports a refused create on the form and keeps it open', async () => {
    const api = fakeApi({
      list: vi.fn(async () => ok({ tasks: [] })),
      create: vi.fn(async () => fail('invalid cadence')),
    })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))
    fireEvent.change(screen.getByPlaceholderText(en.namePlaceholder), { target: { value: 'Digest job' } })
    fireEvent.change(screen.getByLabelText(en.promptLabel), { target: { value: 'Do the thing.' } })
    fireEvent.click(screen.getByRole('button', { name: en.submit }))

    expect(await screen.findByText(en.actionFailed)).toBeDefined()
    expect(screen.getByText(en.formTitle)).toBeDefined()
    // A refused create never re-reads the list.
    expect(api.list).toHaveBeenCalledTimes(1)
  })

  it('ignores a submission routed around the disabled button while busy', async () => {
    let resolveCreate: (response: RpcResponse<{ task: ScheduleTask }>) => void = () => {}
    const api = fakeApi({
      list: vi.fn(async () => ok({ tasks: [] })),
      create: vi.fn(() => new Promise<RpcResponse<{ task: ScheduleTask }>>((resolve) => { resolveCreate = resolve })),
    })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))
    fireEvent.change(screen.getByPlaceholderText(en.namePlaceholder), { target: { value: 'Digest job' } })
    fireEvent.change(screen.getByLabelText(en.promptLabel), { target: { value: 'Do the thing.' } })
    fireEvent.click(screen.getByRole('button', { name: en.submit }))

    expect(await screen.findByText(en.submitting)).toBeDefined()
    fireEvent.submit(screen.getByText(en.formTitle).closest('form')!)
    expect(api.create).toHaveBeenCalledTimes(1)

    resolveCreate(ok({ task: task() }))
    await waitFor(() => expect(screen.queryByText(en.submitting)).toBeNull())
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('drops an invalid submission routed around the disabled button', async () => {
    const api = fakeApi({ list: vi.fn(async () => ok({ tasks: [] })) })
    render(<SchedulesPanel api={api} t={t} />)

    fireEvent.click(await screen.findByRole('button', { name: en.createTask }))
    // Nothing filled: the draft is invalid.
    fireEvent.submit(screen.getByText(en.formTitle).closest('form')!)

    expect(api.create).not.toHaveBeenCalled()
  })
})
