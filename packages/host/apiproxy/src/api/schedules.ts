/**
 * schedules domain contract. Method signatures are the source of truth:
 * unary methods take the RpcRequest<P> narrow form and the impl echoes rpcId.
 *
 * Browser-safe on purpose: the task views, the host capability face, and the
 * domain error all travel to the client unchanged. Two firing models only —
 * every-N-minutes and daily-at-HH:MM; no cron grammar, so the client form and
 * the host scheduler agree by construction.
 */

import type { Branded } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RpcRequest, RpcResponse } from './rpc.ts'

/** Identifies one scheduled task across restarts. */
export type ScheduleTaskId = Branded<'ScheduleTaskId'>

/** One task's firing cadence. `interval.minutes` is bounded below by 5; `daily.time` is a local-time `HH:MM`. */
export type ScheduleSpec =
  | { kind: 'interval'; minutes: number }
  | { kind: 'daily'; time: string }

/** One firing record: whether the gateway accepted the prompt submission and where it went. */
export interface ScheduleRun {
  /** Epoch ms when the trigger fired. */
  at: number
  /** Whether the gateway accepted both the session creation and the prompt. */
  ok: boolean
  /** One-line human summary: the accepted session id, or the failure message. */
  summary: string
  /** Session that received the prompt, present once the gateway created one. */
  sessionId?: SessionId
}

/** One scheduled task as every surface sees it; the persistence shape is exactly this. */
export interface ScheduleTask {
  id: ScheduleTaskId
  /** User-facing label; unique-enough is fine, ids are the identity. */
  name: string
  schedule: ScheduleSpec
  /** Prompt submitted verbatim to the headless session. */
  prompt: string
  /** Disabled tasks keep their row but never fire. */
  enabled: boolean
  /** Epoch ms of task creation. */
  createdAt: number
  /**
   * Epoch ms of the next scheduled fire while enabled; absent while disabled.
   * The capability recomputes it on create, enable, schedule edit, and after
   * every trigger. Missed fires never replay: on load, an overdue value is
   * recomputed from now instead of firing.
   */
  nextDueAt?: number
  /** Latest firing record; absent until the first trigger. */
  lastRun?: ScheduleRun
}

/** Shared mutation body of schedule.create; schedule.update takes it partially. */
export interface ScheduleTaskInput {
  name: string
  schedule: ScheduleSpec
  prompt: string
}

/**
 * Host capability face the gateway's schedule domain serves through. Verbs
 * throw {@link ScheduleDomainError} for rejections and never return error
 * unions, mirroring the GoalService discipline; `runNow` resolves the gateway
 * itself, so it is the one async verb.
 */
export interface ScheduleCapability {
  /**
   * All persisted tasks in creation order.
   * @returns a fresh copy of the task roster, oldest first.
   */
  list(): ScheduleTask[]
  /**
   * Create and persist one task.
   * @param input - the name, cadence, prompt, and optional enabled flag as received.
   * @returns the stored task, with its computed `nextDueAt`.
   * @throws {@link ScheduleDomainError} `schedule-invalid` when the input violates a bound.
   */
  create(input: ScheduleTaskInput & { enabled?: boolean }): ScheduleTask
  /**
   * Patch the mutable fields of one task.
   * @param id - the task to patch.
   * @param patch - the subset of the mutation body to apply.
   * @returns the updated task.
   * @throws {@link ScheduleDomainError} `schedule-not-found` for an unknown id, `schedule-invalid` for a bad patch.
   */
  update(id: ScheduleTaskId, patch: Partial<ScheduleTaskInput>): ScheduleTask
  /**
   * Delete one task.
   * @param id - the task to delete.
   * @throws {@link ScheduleDomainError} `schedule-not-found` for an unknown id.
   */
  remove(id: ScheduleTaskId): void
  /**
   * Enable or disable one task; enabling recomputes its due time from now.
   * @param id - the task to flip.
   * @param enabled - the new enabled state.
   * @returns the updated task.
   * @throws {@link ScheduleDomainError} `schedule-not-found` for an unknown id.
   */
  setEnabled(id: ScheduleTaskId, enabled: boolean): ScheduleTask
  /**
   * Fire one task immediately, recorded like a scheduled trigger but without
   * advancing its cadence.
   * @param id - the task to fire.
   * @returns the updated task carrying the new `lastRun`.
   * @throws {@link ScheduleDomainError} `schedule-not-found` for an unknown id.
   */
  runNow(id: ScheduleTaskId): Promise<ScheduleTask>
}

/**
 * Domain rejection of a schedule verb. `code` mirrors the wire error code
 * one-to-one and `details` is that code's RpcErrorDetailsMap payload, so the
 * gateway folds this with a switch on `code` and no re-shaping.
 */
export class ScheduleDomainError extends Error {
  constructor(
    readonly code: 'schedule-invalid' | 'schedule-not-found',
    readonly details: { reason: string } | { id: string },
    message: string,
  ) {
    super(message)
    this.name = 'ScheduleDomainError'
  }
}

/** Schedule-domain unary methods (the map keys schedule.* of RpcMethodMap). */
export interface ScheduleApi {
  /** Lists every persisted task. */
  list(request: RpcRequest<{ }>): Promise<RpcResponse<{ tasks: ScheduleTask[] }>>

  /** Creates one task (enabled defaults to true). */
  create(request: RpcRequest<ScheduleTaskInput & { enabled?: boolean }>):
  Promise<RpcResponse<{ task: ScheduleTask }>>

  /** Patches name, schedule, and/or prompt of one task. */
  update(request: RpcRequest<{ id: string } & Partial<ScheduleTaskInput>>):
  Promise<RpcResponse<{ task: ScheduleTask }>>

  /** Removes one task. */
  remove(request: RpcRequest<{ id: string }>): Promise<RpcResponse<{ removed: true }>>

  /** Enables or disables one task. */
  setEnabled(request: RpcRequest<{ id: string; enabled: boolean }>):
  Promise<RpcResponse<{ task: ScheduleTask }>>

  /**
   * Fires one task immediately. The trigger submits a fresh headless session's
   * prompt synchronously; the model keeps running after acceptance, so the
   * returned task's `lastRun` records trigger acceptance (or failure), not
   * model completion — the run's output lives in the named session's history.
   */
  runNow(request: RpcRequest<{ id: string }>): Promise<RpcResponse<{ task: ScheduleTask }>>
}
