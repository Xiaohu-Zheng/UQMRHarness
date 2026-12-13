/** Registers the sidebar shell into the layout-owned slot, with the panel registry. */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Value: this package provides the panel registry (ctx.panels).
import { PanelsService } from './panels-service.ts'
import type { SidebarRootInjected } from './contract/slots.ts'
import { SidebarRoot } from './SidebarRoot.tsx'
import { DockPane } from './DockPane.tsx'
import { en, zh, type SidebarKey } from './locales.ts'

export type {
  SidebarFooterActionOwnerProps, SidebarPanelBodyOwnerProps, SidebarRootComponentProps,
  SidebarRootInjected, SidebarSectionOwnerProps, SidebarSettingsOwnerProps,
} from './contract/slots.ts'
export type { SidebarKey } from './locales.ts'
export type {
  PanelEntry, PanelListAction, PanelBodyRender, PanelsSnapshot,
} from './panels-service.ts'
export { PanelsService } from './panels-service.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Sidebar shell controls copy. */
    sidebar: SidebarKey
  }
}

/** Dictionary namespace owned by this plugin (shell controls copy). */
const NS = 'sidebar'

/** Services required by the sidebar plugin (panels is this package's own provide). */
export const inject = ['slots', 'layout', 'sessions', 'workspaces', 'locale']

/** Registers the sidebar shell and its service callbacks.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-sidebar: dictionaries')

  // The panel registry: this package provides ctx.panels; sibling client
  // packages register panels and More rows through it (service, never a value
  // import — client bundle purity gate).
  const panels = new PanelsService(ctx)

  const injectProps = (): SidebarRootInjected => ({
    // The shell's New Session button rides the runtime's shared action
    // (current Session Workspace, then recent Workspace).
    startSession: (workspaceId) => { ctx.workspaces.startSession(workspaceId) },
    toggleSidebar: () => { ctx.layout.toggleSidebar() },
    panels,
  })
  ctx.effect(
    () => ctx.slots.register({
      name: 'sidebar',
      locale: NS,
      // The shell owns geometry; ui-workspace registers the whole browsing
      // region (header, search, session list, workspace dialogs), ui-settings
      // registers the foot trigger + settings panel.
      children: {
        'sidebar.workspaces': { kind: 'single', scope: 'root' },
        'sidebar.settings': { kind: 'single', scope: 'root' },
        'sidebar.footer.action': { kind: 'list', scope: 'root' },
        // The overlay bodies: keyed by panel id; the overlay renders the
        // active panel's key through its authorized renderSlot face.
        'sidebar.panel.body': { kind: 'keyed', scope: 'root' },
      },
      inject: injectProps,
    }, SidebarRoot),
    'ui-sidebar: slot registration',
  )

  // The dock pane: ui-layout's right dock column occupant. Dock-placement
  // panels render beside the conversation there; the pane itself drives the
  // column's open state through the layout service (see DockPane).
  ctx.effect(
    () => ctx.slots.register({
      name: 'dock',
      locale: NS,
      inject: () => ({ panels, layout: ctx.layout }),
    }, DockPane),
    'ui-sidebar: dock pane registration',
  )
}
