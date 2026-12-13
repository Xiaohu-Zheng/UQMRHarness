/**
 * Schedules surface, browser half — the sidebar panel that lists, edits, and
 * creates the Host's scheduled-automation tasks. The panel talks to the Host
 * through the connection's schedule domain; it never touches the sidebar
 * shell or the panel overlay directly.
 */

import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls ui-sidebar's Context merge (ctx.panels) and the panel
// entry face the registration below conforms to.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: the LocaleNamespaceMap merge these dictionaries publish.
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { createElement } from 'react'
import { IconClockOutline16 } from '@deepseek-ai/dsh-client-ui-primitives'
import { SchedulesPanel } from './SchedulesPanel.tsx'
import { en, zh } from './locales.ts'

export type { SchedulesPanelProps } from './SchedulesPanel.tsx'
export type { ScheduleFormProps } from './ScheduleForm.tsx'
export type { SchedulesLocaleKey, Translate } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'schedules.panel'

/** Required services (cordis fiber inject). */
export const inject = ['locale', 'connection', 'panels']

/**
 * Mount the schedules sidebar panel.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  const { api } = ctx.get('connection') as ConnectionHandle
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-schedules: panel dictionaries')

  ctx.effect(
    () => ctx.panels.register({
      id: 'schedules',
      order: 1,
      nav: true,
      label: () => t('nav'),
      // createElement: this entry point is plain .ts (no JSX).
      icon: wide => createElement(IconClockOutline16, { size: wide ? 16 : 18 }),
      content: () => createElement(SchedulesPanel, { api: api.schedule, t }),
    }),
    'ui-schedules: schedules panel',
  )
}
