// @vitest-environment jsdom
/** What the catalog and wizard panels render, and what their actions request. */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MarketPanel } from '../src/client/MarketPanel.tsx'
import { CreatePanel } from '../src/client/CreatePanel.tsx'
import { CATALOG } from '../src/client/catalog.ts'
import { LAUNCH_COMMAND, MODULE_TEMPLATE, OVERLAY_TEMPLATE } from '../src/client/templates.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en) => en[key]

describe('MarketPanel', () => {
  it('renders one card per curated entry with its page action', () => {
    const onOpen = vi.fn()
    render(<MarketPanel onOpen={onOpen} t={t} />)

    for (const entry of CATALOG) {
      expect(screen.getByText(entry.name)).toBeDefined()
      expect(screen.getByText(en[entry.descriptionKey])).toBeDefined()
    }
    expect(document.querySelectorAll('[data-catalog-entry]')).toHaveLength(CATALOG.length)

    // Every entry ships the page action; the first one opens the first entry.
    const visit = screen.getAllByText(en['market.visit'])[0]!.closest('button')!
    fireEvent.click(visit)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith(CATALOG[0]!.url)
  })

  it('copies the composable entry patch snippet', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    render(<MarketPanel onOpen={vi.fn()} t={t} />)

    fireEvent.click(screen.getByText(en['market.copyPatch']))
    await waitFor(() => { expect(writeText).toHaveBeenCalledOnce() })
    expect(writeText).toHaveBeenCalledWith(CATALOG.find(entry => entry.patch !== undefined)!.patch)

    // The accepted write flips the row to its copied label.
    await waitFor(() => { expect(screen.getByText(en['market.copied'])).toBeDefined() })
  })
})

describe('CreatePanel', () => {
  it('renders the three wizard steps with their copy actions', () => {
    render(<CreatePanel t={t} />)

    expect(screen.getByText(en['create.step1.title'])).toBeDefined()
    expect(screen.getByText(en['create.step2.title'])).toBeDefined()
    expect(screen.getByText(en['create.step3.title'])).toBeDefined()
    expect(document.querySelectorAll('[data-wizard-step]')).toHaveLength(3)
    expect(screen.getByText(en['create.copyModule'])).toBeDefined()
    expect(screen.getByText(en['create.copyOverlay'])).toBeDefined()
    expect(screen.getByText(en['create.copyLaunch'])).toBeDefined()
  })

  it('copies the verbatim templates from the first-plugin tutorial', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    render(<CreatePanel t={t} />)

    fireEvent.click(screen.getByText(en['create.copyModule']))
    await waitFor(() => { expect(writeText).toHaveBeenCalledWith(MODULE_TEMPLATE) })
    fireEvent.click(screen.getByText(en['create.copyOverlay']))
    await waitFor(() => { expect(writeText).toHaveBeenCalledWith(OVERLAY_TEMPLATE) })
    fireEvent.click(screen.getByText(en['create.copyLaunch']))
    await waitFor(() => { expect(writeText).toHaveBeenCalledWith(LAUNCH_COMMAND) })
    expect(writeText).toHaveBeenCalledTimes(3)
  })
})
