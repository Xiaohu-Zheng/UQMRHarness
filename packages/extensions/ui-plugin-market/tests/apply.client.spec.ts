/** What the browser half registers into the panel service, and that it leaves with the fiber. */

import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { PanelsService } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { apply, inject } from '../src/client/index.ts'

// The service reads its initial locale from the browser; these specs assert
// the shipped Chinese copy, so they state the browser they assume.
usePinnedBrowserLanguages('zh-CN')

async function bench() {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  ctx.provide('locale', new LocaleRuntime(ctx))
  const panels = new PanelsService(ctx)
  return { ctx, panels }
}

describe('ui-plugin-market apply', () => {
  it('declares the services it uses', () => {
    expect(inject).toEqual(['panels', 'locale'])
  })

  it('registers the two More rows and their nav:false panels', async () => {
    const { ctx, panels } = await bench()
    await ctx.plugin({ inject: [...inject], apply }).await()

    const snapshot = panels.getSnapshot()
    expect(snapshot.actions.map(action => action.label())).toEqual(['浏览更多插件', '创建你的插件'])
    expect(snapshot.entries.map(entry => entry.id)).toEqual(['plugin-market', 'plugin-create'])
    for (const entry of snapshot.entries) {
      expect(entry.nav).toBe(false)
    }
  })

  it('opens its nav:false panels from the More rows', async () => {
    const { ctx, panels } = await bench()
    await ctx.plugin({ inject: [...inject], apply }).await()

    const snapshot = panels.getSnapshot()
    snapshot.actions.find(action => action.id === 'browse-plugins')!.onSelect()
    expect(panels.getSnapshot().activePanelId).toBe('plugin-market')
    panels.closePanel()
    snapshot.actions.find(action => action.id === 'create-plugin')!.onSelect()
    expect(panels.getSnapshot().activePanelId).toBe('plugin-create')
  })

  it('collapses every registration on teardown', async () => {
    const { ctx, panels } = await bench()
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(panels.getSnapshot().actions).toHaveLength(2)

    await fiber.dispose()

    expect(panels.getSnapshot().actions).toHaveLength(0)
    expect(panels.getSnapshot().entries).toHaveLength(0)
  })
})
