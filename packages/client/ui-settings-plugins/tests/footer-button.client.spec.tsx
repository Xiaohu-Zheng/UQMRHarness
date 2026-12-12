// @vitest-environment jsdom
/** What the sidebar-foot Plugins entry renders and what a click requests. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PluginsFooterButton } from '../src/client/PluginsFooterButton.tsx'
import type { PluginsFooterButtonProps } from '../src/client/PluginsFooterButton.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en) => en[key]

function renderButton(wide: boolean, onOpen = vi.fn()) {
  const props = { wide, onOpen, t } as unknown as PluginsFooterButtonProps
  render(<PluginsFooterButton {...props} />)
  return onOpen
}

describe('PluginsFooterButton', () => {
  it('renders the wide labeled row and requests the Plugins section on click', () => {
    const onOpen = renderButton(true)
    const button = screen.getByRole('button', { name: 'Open plugin settings' })
    expect(button.textContent).toContain('Plugins')
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith('plugins')
  })

  it('renders the rail control as an icon-only button', () => {
    renderButton(false)
    const button = screen.getByRole('button', { name: 'Open plugin settings' })
    expect(button.textContent).not.toContain('Plugins')
    expect(button.querySelector('svg')).not.toBeNull()
  })
})
