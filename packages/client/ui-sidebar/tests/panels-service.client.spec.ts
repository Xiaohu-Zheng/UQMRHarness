/**
 * PanelsService placement account: the overlay and dock surfaces share one
 * open/close toggle through openPanel/closePanel, the surfaces are mutually
 * exclusive, and a disposed panel releases whichever surface it held open.
 */
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { PanelsService } from '@deepseek-ai/dsh-client-ui-sidebar/src/client/panels-service.ts'
import type { PanelEntry } from '@deepseek-ai/dsh-client-ui-sidebar/src/client/panels-service.ts'

function entry(id: string, placement?: PanelEntry['placement']): PanelEntry {
  return {
    id,
    order: 10,
    label: () => id,
    icon: () => null,
    content: () => null,
    nav: true,
    ...(placement === undefined ? {} : { placement }),
  }
}

function service(): PanelsService {
  const ctx = new Context()
  return new PanelsService(ctx)
}

describe('PanelsService placement', () => {
  it('the snapshot starts with both surfaces closed', () => {
    const panels = service()
    expect(panels.getSnapshot().activePanelId).toBeNull()
    expect(panels.getSnapshot().activeDockId).toBeNull()
  })

  it('openPanel routes an overlay entry to activePanelId', () => {
    const panels = service()
    panels.register(entry('overlay-one'))
    panels.openPanel('overlay-one')
    expect(panels.getSnapshot().activePanelId).toBe('overlay-one')
    expect(panels.getSnapshot().activeDockId).toBeNull()
  })

  it('openPanel routes a dock entry to activeDockId, closing the overlay', () => {
    const panels = service()
    panels.register(entry('overlay-one'))
    panels.register(entry('dock-one', 'dock'))
    panels.openPanel('overlay-one')
    panels.openPanel('dock-one')
    expect(panels.getSnapshot().activeDockId).toBe('dock-one')
    expect(panels.getSnapshot().activePanelId).toBeNull()
  })

  it('opening an overlay panel closes the dock (mutual exclusion)', () => {
    const panels = service()
    panels.register(entry('overlay-one'))
    panels.register(entry('dock-one', 'dock'))
    panels.openPanel('dock-one')
    panels.openPanel('overlay-one')
    expect(panels.getSnapshot().activePanelId).toBe('overlay-one')
    expect(panels.getSnapshot().activeDockId).toBeNull()
  })

  it('re-opening the active panel is a no-op (nav-row second click)', () => {
    const panels = service()
    const listener = vi.fn()
    panels.register(entry('dock-one', 'dock'))
    panels.subscribe(listener)
    panels.openPanel('dock-one')
    listener.mockClear()
    panels.openPanel('dock-one')
    expect(listener).not.toHaveBeenCalled()
    expect(panels.getSnapshot().activeDockId).toBe('dock-one')
  })

  it('closePanel clears whichever surface held a panel', () => {
    const panels = service()
    panels.register(entry('dock-one', 'dock'))
    panels.openPanel('dock-one')
    panels.closePanel()
    expect(panels.getSnapshot().activeDockId).toBeNull()
    expect(panels.getSnapshot().activePanelId).toBeNull()
  })

  it('disposing a panel closes its dock surface', () => {
    const panels = service()
    const dispose = panels.register(entry('dock-one', 'dock'))
    panels.openPanel('dock-one')
    dispose()
    expect(panels.getSnapshot().activeDockId).toBeNull()
  })
})
