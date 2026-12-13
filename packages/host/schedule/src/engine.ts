/**
 * Schedule arithmetic and the gateway trigger: pure, host-independent, and
 * directly unit-testable. The service owns state and persistence; this module
 * owns "when does a task fire next", "is it due now", "what firing does", and
 * the input validation both directions agree on.
 * @module @deepseek-ai/dsh-host-schedule/engine
 */

import { RpcId } from '@deepseek-ai/dsh-host-apiproxy'
import { ScheduleDomainError } from '@deepseek-ai/dsh-host-apiproxy'
import type { ApiProxy, ScheduleRun, ScheduleSpec, ScheduleTask } from '@deepseek-ai/dsh-host-apiproxy'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Interval floor: a scheduler able to fire every minute is a footgun against API quota. */
export const MIN_INTERVAL_MINUTES = 5

/** Host-side scan cadence: each tick fires every task whose due time has passed. */
export const SCAN_INTERVAL_MS = 30_000

/**
 * Parse a local clock-face `HH:MM`.
 * @param time - the candidate string.
 * @returns the parsed hour/minute, or `undefined` for anything off the 24h dial.
 */
export function parseDailyTime(time: string): { hour: number; minute: number } | undefined {
  const match = /^(\d{2}):(\d{2})$/.exec(time)
  if (match === null) return undefined
  const hour = Number(match[1])
  const minute = Number(match[2])
  return hour <= 23 && minute <= 59 ? { hour, minute } : undefined
}

/** `schedule-invalid` rejection carrying the reason the wire error reports. */
function invalid(reason: string): ScheduleDomainError {
  return new ScheduleDomainError('schedule-invalid', { reason }, `invalid schedule: ${reason}`)
}

/**
 * Validate the shared mutation body against the wire contract's bounds.
 * @param input - the name, schedule spec, and prompt as received.
 * @throws {@link ScheduleDomainError} `schedule-invalid` naming the first violated bound.
 */
export function validateInput(input: { name: string; schedule: ScheduleSpec; prompt: string }): void {
  if (input.name.trim().length === 0) throw invalid('name must not be empty')
  if (input.prompt.trim().length === 0) throw invalid('prompt must not be empty')
  if (input.schedule.kind === 'interval') {
    if (!Number.isSafeInteger(input.schedule.minutes) || input.schedule.minutes < MIN_INTERVAL_MINUTES) {
      throw invalid(`interval minutes must be an integer >= ${MIN_INTERVAL_MINUTES}`)
    }
    return
  }
  if (parseDailyTime(input.schedule.time) === undefined) {
    throw invalid('daily time must be a valid local HH:MM (00:00-23:59)')
  }
}

/**
 * Next due time strictly after `after`. Interval advances one full period;
 * daily advances to the next local clock face (Date day arithmetic, so
 * month/year rollover and DST offsets come from the platform).
 * @param spec - the cadence to advance.
 * @param after - the anchor instant (epoch ms).
 * @returns the next due instant (epoch ms); `Number.POSITIVE_INFINITY` for an unparsable daily time.
 */
export function computeNextDue(spec: ScheduleSpec, after: number): number {
  if (spec.kind === 'interval') return after + spec.minutes * 60_000
  const clock = parseDailyTime(spec.time)
  if (clock === undefined) return Number.POSITIVE_INFINITY
  const base = new Date(after)
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate(), clock.hour, clock.minute).getTime()
  if (today > after) return today
  const tomorrow = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, clock.hour, clock.minute)
  return tomorrow.getTime()
}

/**
 * Whether one task should fire on this scan pass.
 * @param task - the candidate task.
 * @param now - the scan instant (epoch ms).
 * @returns true when enabled and its due time has passed.
 */
export function isDue(task: ScheduleTask, now: number): boolean {
  return task.enabled && task.nextDueAt !== undefined && task.nextDueAt <= now
}

/**
 * Fold a trigger outcome into the run record persisted on the task.
 * @param outcome - what the gateway trigger produced.
 * @param at - the firing instant (epoch ms).
 * @returns the record to stamp onto the task.
 */
export function runRecord(outcome: TriggerOutcome, at: number): ScheduleRun {
  return outcome.ok
    ? { at, ok: true, summary: `session ${outcome.sessionId} accepted`, sessionId: outcome.sessionId }
    : {
      at,
      ok: false,
      summary: outcome.message,
      ...(outcome.sessionId !== undefined ? { sessionId: outcome.sessionId } : {}),
    }
}

/** What one firing produced: the accepting session, or why nothing ran. */
export type TriggerOutcome =
  | { ok: true; sessionId: SessionId }
  | { ok: false; message: string; sessionId?: SessionId }

/**
 * Fire one prompt into a fresh headless session through the gateway: create
 * the session (host cwd, deployment default preset), submit the prompt in
 * queue mode. The model keeps running after acceptance — this resolves at the
 * gateway's own acknowledgement, never at model completion; the run's output
 * lives in the returned session's history.
 * @param gateway - the mounted API gateway, or `undefined` when the deployment composes none.
 * @param prompt - the task's verbatim prompt.
 * @returns the accepting session id, or the failure message (with the created session when one exists).
 */
export async function runJobPrompt(gateway: ApiProxy | undefined, prompt: string): Promise<TriggerOutcome> {
  if (gateway === undefined) {
    return { ok: false, message: 'no API gateway is mounted; this deployment cannot start sessions' }
  }
  const created = await gateway.sessions.create({ rpcId: RpcId(`schedule-${crypto.randomUUID()}`), payload: {} })
  if (!created.result.ok) {
    return { ok: false, message: `session creation failed: ${created.result.error.message}` }
  }
  const sessionId = created.result.value.sessionId
  const prompted = await gateway.sessions.prompt({
    rpcId: RpcId(`schedule-${crypto.randomUUID()}`),
    payload: { sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] },
  })
  if (!prompted.result.ok) {
    return { ok: false, message: `prompt submission failed: ${prompted.result.error.message}`, sessionId }
  }
  return { ok: true, sessionId }
}

/**
 * One complete firing: submit through the gateway and stamp the outcome on
 * the task (lastRun plus the recomputed next due time — runNow fires out of
 * band and keeps the regular cadence untouched, a scheduled fire advances it).
 * @param gateway - the mounted API gateway, or `undefined` when the deployment composes none.
 * @param task - the task to fire; mutated in place with the run stamp.
 * @param at - the firing instant (epoch ms).
 * @param scheduled - whether this fire advances the task's cadence.
 * @returns the stamp that was applied.
 */
export async function fireTask(gateway: ApiProxy | undefined, task: ScheduleTask, at: number, scheduled: boolean): Promise<ScheduleRun> {
  const outcome = await runJobPrompt(gateway, task.prompt)
  task.lastRun = runRecord(outcome, at)
  if (scheduled) task.nextDueAt = computeNextDue(task.schedule, at)
  return task.lastRun
}
