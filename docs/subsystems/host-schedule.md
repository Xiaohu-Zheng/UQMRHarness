# Scheduled Automation (Host)

English | [中文](host-schedule.zh.md)

[dsh-host-schedule](../../packages/host/schedule) is the host's scheduled-automation capability: user-authored tasks pair a prompt with a cadence — every N minutes or daily at a local `HH:MM` — and the host fires each due task into a fresh headless session through the API gateway. The package owns persistence (`~/.uqmr/schedule.yaml`), the 30-second due scan, and the trigger path; the [gateway schedule domain](../../packages/host/apiproxy/src/api/schedules.ts) serves the `schedule.*` RPC surface against the `ScheduleCapability` face, and the [Schedules panel](../../packages/client/ui-schedules) is the browser surface over the same tasks. This page records the service shape; the [package README](../../packages/host/schedule/README.md) owns composition, persistence, and trigger semantics.

Source: [`packages/host/schedule/src/index.ts`](../../packages/host/schedule/src/index.ts)

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — this section is byte-identical in both language sides of the page. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxschedule--schedulecapability"></a>

### `ctx.schedule` — `ScheduleCapability`

Host capability face the gateway's schedule domain serves through. Verbs throw ScheduleDomainError for rejections and never return error unions, mirroring the GoalService discipline; `runNow` resolves the gateway itself, so it is the one async verb.

```ts cordis-catalog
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
```

Source: [`packages/host/apiproxy/src/api/schedules.ts:71`](../../packages/host/apiproxy/src/api/schedules.ts)
<!-- END GENERATED cordis-surface -->
