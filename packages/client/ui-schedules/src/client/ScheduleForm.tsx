/**
 * Create-task form for the schedules panel: name, one of the two cadence
 * models the Host contract serves (every-N-minutes / daily-at-HH:MM), and
 * the verbatim prompt. Validation mirrors the host's domain bounds so a
 * rejected submission is a server fault, not a form typo.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import type { ScheduleTaskInput } from '@deepseek-ai/dsh-host-apiproxy/api'
import type { Translate } from './locales.ts'
import styles from './SchedulesPanel.module.css'

export interface ScheduleFormProps {
  /** Dictionary accessor bound to this plugin's namespace. */
  t: Translate
  /** True while the create call is in flight; disables submit. */
  busy: boolean
  /** True when the create call was rejected; shows the failure line. */
  failed: boolean
  /** Submit a validated task input. */
  onSubmit: (input: ScheduleTaskInput) => void
  /** Discard the draft. */
  onCancel: () => void
}

/** The wire time grammar: local-time HH:MM. */
const TIME_PATTERN = /^\d{2}:\d{2}$/

export function ScheduleForm({ t, busy, failed, onSubmit, onCancel }: ScheduleFormProps): ReactNode {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'interval' | 'daily'>('interval')
  const [minutes, setMinutes] = useState('15')
  const [time, setTime] = useState('09:00')
  const [prompt, setPrompt] = useState('')

  const minuteValue = Number(minutes)
  const valid = name.trim() !== ''
    && prompt.trim() !== ''
    && (kind === 'interval'
      ? Number.isInteger(minuteValue) && minuteValue >= 5
      : TIME_PATTERN.test(time.trim()))

  const submit = (): void => {
    if (!valid || busy) return
    onSubmit({
      name: name.trim(),
      schedule: kind === 'interval'
        ? { kind: 'interval', minutes: minuteValue }
        : { kind: 'daily', time: time.trim() },
      prompt: prompt.trim(),
    })
  }

  return (
    <form className={styles.form} onSubmit={(event) => { event.preventDefault(); submit() }}>
      <p className={styles.formTitle}>{t('formTitle')}</p>
      <label className={styles.field}>
        <span className={styles.label}>{t('nameLabel')}</span>
        <input
          className={styles.input}
          value={name}
          placeholder={t('namePlaceholder')}
          onChange={event => setName(event.target.value)}
        />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('kindLabel')}</span>
        <select
          className={styles.input}
          value={kind}
          onChange={event => setKind(event.target.value === 'daily' ? 'daily' : 'interval')}
        >
          <option value="interval">{t('kindInterval')}</option>
          <option value="daily">{t('kindDaily')}</option>
        </select>
      </label>
      {kind === 'interval' ? (
        <>
          <label className={styles.field}>
            <span className={styles.label}>{t('minutesLabel')}</span>
            <input
              className={styles.input}
              type="number"
              min={5}
              value={minutes}
              onChange={event => setMinutes(event.target.value)}
            />
          </label>
          <span className={styles.hint}>{t('minutesHint')}</span>
        </>
      ) : (
        <>
          <label className={styles.field}>
            <span className={styles.label}>{t('timeLabel')}</span>
            <input
              className={styles.input}
              value={time}
              onChange={event => setTime(event.target.value)}
            />
          </label>
          <span className={styles.hint}>{t('timeHint')}</span>
        </>
      )}
      <label className={styles.field}>
        <span className={styles.label}>{t('promptLabel')}</span>
        <textarea
          className={styles.input}
          rows={4}
          value={prompt}
          placeholder={t('promptPlaceholder')}
          onChange={event => setPrompt(event.target.value)}
        />
      </label>
      <p className={styles.hint}>{t('quotaHint')}</p>
      {failed ? <p className={styles.error}>{t('actionFailed')}</p> : null}
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className={styles.button} disabled={busy || !valid}>
          {busy ? t('submitting') : t('submit')}
        </button>
      </div>
    </form>
  )
}
