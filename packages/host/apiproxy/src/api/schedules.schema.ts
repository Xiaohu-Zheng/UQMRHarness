/**
 * schedules domain zod schemas. Task views validate the whole wire shape (the
 * client renders whatever it receives), while mutations validate their own
 * request bodies — the daily time is accepted here as `HH:MM` shape only; the
 * clock-face bounds are the capability's domain concern.
 */

import { z } from 'zod'
import type { Wire } from './rpc.schema.ts'
import type { RequestPayload, ResponseValue, ScheduleRun, ScheduleSpec, ScheduleTask } from './index.ts'

/** ScheduleSpec schema: the two firing models, interval bounded below by 5 minutes. */
export const scheduleSpecSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('interval'), minutes: z.number().int().min(5) }),
  z.object({ kind: z.literal('daily'), time: z.string().regex(/^\d{2}:\d{2}$/) }),
]) as unknown as z.ZodType<Wire<ScheduleSpec>>

/** ScheduleRun schema. */
export const scheduleRunSchema = z.object({
  at: z.number(),
  ok: z.boolean(),
  summary: z.string(),
  sessionId: z.string().optional(),
}) as unknown as z.ZodType<Wire<ScheduleRun>>

/** ScheduleTask schema (whole wire view). */
export const scheduleTaskSchema = z.object({
  id: z.string(),
  name: z.string(),
  schedule: scheduleSpecSchema,
  prompt: z.string(),
  enabled: z.boolean(),
  createdAt: z.number(),
  nextDueAt: z.number().optional(),
  lastRun: scheduleRunSchema.optional(),
}) as unknown as z.ZodType<Wire<ScheduleTask>>

/** schedule.list request payload. */
export const scheduleListRequestSchema = z.object({}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.list'>>>

/** schedule.list response value. */
export const scheduleListValueSchema = z.object({
  tasks: z.array(scheduleTaskSchema),
}) as unknown as z.ZodType<Wire<ResponseValue<'schedule.list'>>>

/** schedule.create request payload. */
export const scheduleCreateRequestSchema = z.object({
  name: z.string().min(1),
  schedule: scheduleSpecSchema,
  prompt: z.string().min(1),
  enabled: z.boolean().optional(),
}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.create'>>>

/** schedule.create response value. */
export const scheduleCreateValueSchema = z.object({
  task: scheduleTaskSchema,
}) as unknown as z.ZodType<Wire<ResponseValue<'schedule.create'>>>

/** schedule.update request payload. */
export const scheduleUpdateRequestSchema = z.object({
  id: z.string(),
  name: z.string().min(1).optional(),
  schedule: scheduleSpecSchema.optional(),
  prompt: z.string().min(1).optional(),
}).refine(value => value.name !== undefined || value.schedule !== undefined || value.prompt !== undefined, {
  message: 'schedule.update requires name, schedule, or prompt',
}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.update'>>>

/** schedule.update response value. */
export const scheduleUpdateValueSchema = scheduleCreateValueSchema as unknown as z.ZodType<Wire<ResponseValue<'schedule.update'>>>

/** schedule.remove request payload. */
export const scheduleRemoveRequestSchema = z.object({
  id: z.string(),
}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.remove'>>>

/** schedule.remove response value. */
export const scheduleRemoveValueSchema = z.object({
  removed: z.literal(true),
}) as unknown as z.ZodType<Wire<ResponseValue<'schedule.remove'>>>

/** schedule.setEnabled request payload. */
export const scheduleSetEnabledRequestSchema = z.object({
  id: z.string(),
  enabled: z.boolean(),
}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.setEnabled'>>>

/** schedule.setEnabled response value. */
export const scheduleSetEnabledValueSchema = scheduleCreateValueSchema as unknown as z.ZodType<Wire<ResponseValue<'schedule.setEnabled'>>>

/** schedule.runNow request payload. */
export const scheduleRunNowRequestSchema = z.object({
  id: z.string(),
}) as unknown as z.ZodType<Wire<RequestPayload<'schedule.runNow'>>>

/** schedule.runNow response value. */
export const scheduleRunNowValueSchema = scheduleCreateValueSchema as unknown as z.ZodType<Wire<ResponseValue<'schedule.runNow'>>>
