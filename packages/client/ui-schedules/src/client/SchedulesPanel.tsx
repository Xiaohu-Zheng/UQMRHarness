/**
 * The schedules sidebar panel body: the Host's scheduled-automation task list
 * with per-task run/enable/delete controls and the create-task form. All
 * state is a plain task list refreshed after every mutation; persistence and
 * firing live on the Host behind the schedule domain.
 */

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type {
  RpcResponse, ScheduleSpec, ScheduleTask, ScheduleTaskInput,
} from '@deepseek-ai/dsh-host-apiproxy/api'
import { ScheduleForm } from './ScheduleForm.tsx'
import type { Translate } from './locales.ts'
import styles from './SchedulesPanel.module.css'

/** The schedule slice of the client API face (narrowed for stubbing). */
type SchedulesApi = ConnectionHandle['api']['schedule']

export interface SchedulesPanelProps {
  /** The schedule slice of the client connection API. */
  api: SchedulesApi
  /** Dictionary accessor bound to this plugin's namespace. */
  t: Translate
}

/** Compose a task's cadence into one line: "Every 15 min" / "Daily at 08:30". */
export function scheduleLabel(schedule: ScheduleSpec, t: Translate): string {
  return schedule.kind === 'interval'
    ? `${t('everyPrefix')} ${schedule.minutes} ${t('minutesUnit')}`
    : `${t('dailyPrefix')} ${schedule.time}`
}

const formatTime = (epochMs: number): string => new Date(epochMs).toLocaleString()

export function SchedulesPanel({ api, t }: SchedulesPanelProps): ReactNode {
  const [tasks, setTasks] = useState<readonly ScheduleTask[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [formBusy, setFormBusy] = useState(false)
  const [formFailed, setFormFailed] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const response = await api.list({})
      if (!response.result.ok) throw new Error(response.result.error.message)
      setTasks(response.result.value.tasks)
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    }
  }, [api])
  useEffect(() => { void refresh() }, [refresh])

  /** Run one task mutation, then re-read the list; rejections surface once. */
  const act = async (id: string, call: () => Promise<RpcResponse<unknown>>): Promise<void> => {
    setActionFailed(false)
    setBusyId(id)
    try {
      const response = await call()
      if (!response.result.ok) throw new Error(response.result.error.message)
      await refresh()
    } catch {
      setActionFailed(true)
    } finally {
      setBusyId(null)
    }
  }

  const create = async (input: ScheduleTaskInput): Promise<void> => {
    setFormFailed(false)
    setFormBusy(true)
    try {
      const response = await api.create({ ...input, enabled: true })
      if (!response.result.ok) throw new Error(response.result.error.message)
      setCreating(false)
      await refresh()
    } catch {
      setFormFailed(true)
    } finally {
      setFormBusy(false)
    }
  }

  return (
    <div className={styles.panel}>
      <p className={styles.intro}>{t('panelIntro')}</p>
      <div className={styles.body}>
        {loadFailed ? (
          <p className={styles.empty}>
            {t('loadFailed')}{' '}
            <button type="button" className={styles.button} onClick={() => void refresh()}>
              {t('retry')}
            </button>
          </p>
        ) : tasks !== null && tasks.length === 0 ? (
          <p className={styles.empty}>{t('panelEmpty')}</p>
        ) : (
          <ul className={styles.list}>
            {(tasks ?? []).map(task => (
              <li key={task.id} className={styles.row}>
                <div className={styles.rowHead}>
                  <span className={styles.name}>{task.name}</span>
                  <span className={task.enabled ? styles.badgeOn : styles.badgeOff}>
                    {task.enabled ? t('enabled') : t('disabled')}
                  </span>
                </div>
                <div className={styles.meta}>
                  <span>{scheduleLabel(task.schedule, t)}</span>
                  {task.enabled && task.nextDueAt !== undefined
                    ? <span>{t('nextRun')}: {formatTime(task.nextDueAt)}</span>
                    : null}
                  <span>{t('lastRun')}: {task.lastRun ? formatTime(task.lastRun.at) : t('neverRun')}</span>
                </div>
                {task.lastRun && !task.lastRun.ok
                  ? <p className={styles.runFail}>{task.lastRun.summary}</p>
                  : null}
                <div className={styles.rowActions}>
                  <button type="button" className={styles.button} disabled={busyId !== null}
                    onClick={() => void act(task.id, () => api.runNow({ id: task.id }))}>
                    {t('runNow')}
                  </button>
                  <button type="button" className={styles.button} disabled={busyId !== null}
                    onClick={() => void act(task.id, () => api.setEnabled({ id: task.id, enabled: !task.enabled }))}>
                    {task.enabled ? t('disable') : t('enable')}
                  </button>
                  <button type="button" className={styles.button} disabled={busyId !== null}
                    onClick={() => void act(task.id, () => api.remove({ id: task.id }))}>
                    {t('remove')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {actionFailed ? <p className={styles.error}>{t('actionFailed')}</p> : null}
      {creating ? (
        <ScheduleForm
          t={t}
          busy={formBusy}
          failed={formFailed}
          onSubmit={input => void create(input)}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => setCreating(true)}>
            {t('createTask')}
          </button>
        </div>
      )}
    </div>
  )
}
