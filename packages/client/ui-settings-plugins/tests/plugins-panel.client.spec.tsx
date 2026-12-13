// @vitest-environment jsdom
/** What the Plugins panel frame renders and what its shortcut requests. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { PluginsPanel } from '../src/client/PluginsPanel.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en) => en[key]

describe('PluginsPanel', () => {
  it('renders the orientation line and the contributed body', () => {
    const renderBody = vi.fn((_fallback: ReactNode) => (
      <ul>
        <li>contributed</li>
      </ul>
    ))
    render(
      <PluginsPanel renderBody={renderBody} onOpenSettings={vi.fn()} t={t} />,
    )

    expect(screen.getByText(en.panelIntro)).toBeDefined()
    // The fallback is handed over untouched; whether it renders is the
    // body dispatcher's decision, not the frame's.
    expect(renderBody).toHaveBeenCalledTimes(1)
    expect(renderBody.mock.calls[0]![0]).toBeDefined()
    expect(screen.getByText('contributed')).toBeDefined()
    expect(screen.queryByText(en.panelEmpty)).toBeNull()
  })

  it('shows the empty copy through the handed-over fallback', () => {
    render(
      <PluginsPanel
        renderBody={fallback => fallback}
        onOpenSettings={vi.fn()}
        t={t}
      />,
    )

    expect(screen.getByText(en.panelEmpty)).toBeDefined()
  })

  it('requests the Plugins settings section on shortcut click', () => {
    const onOpenSettings = vi.fn()
    render(
      <PluginsPanel
        renderBody={fallback => fallback}
        onOpenSettings={onOpenSettings}
        t={t}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: en.openSettings }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })
})
