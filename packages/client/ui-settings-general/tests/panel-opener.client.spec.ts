/** The panel-opener service contract: bind, deliver, release, and no-op states. */

import { describe, expect, it, vi } from 'vitest'
import { SettingsPanelOpener } from '../src/client/panel-opener.ts'

function service(): SettingsPanelOpener {
  // The service registers itself on a context at construction; these specs
  // exercise the binding contract only, so a context-shaped stub suffices.
  return new SettingsPanelOpener({ reflect: { provide: vi.fn() } } as never)
}

describe('SettingsPanelOpener', () => {
  it('delivers an open request to the bound shell callback', () => {
    const panel = service()
    const opener = vi.fn()
    panel.bind(opener)

    panel.open('plugins')

    expect(opener).toHaveBeenCalledWith('plugins')
  })

  it('replaces the binding when the shell re-binds, and only the newest callback runs', () => {
    const panel = service()
    const first = vi.fn()
    const second = vi.fn()
    panel.bind(first)
    const release = panel.bind(second)

    panel.open('models')

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith('models')
    release()
  })

  it('is a no-op before any shell has bound and after the disposer runs', () => {
    const panel = service()

    expect(() => panel.open('general')).not.toThrow()

    const opener = vi.fn()
    const release = panel.bind(opener)
    release()
    release()

    panel.open('general')
    expect(opener).not.toHaveBeenCalled()
  })
})
