/** What the browser half registers into the panel service, and that it leaves with the fiber. */

import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { usePinnedBrowserLanguages } from '@deepseek-ai/dsh-client-test-runtime'
import { PanelsService } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { apply, inject } from '../src/client/index.ts'

// The label thunk reads the locale at render time; these specs assert the
// shipped Chinese copy, so they state the browser they assume.
usePinnedBrowserLanguages('zh-CN')

async function bench() {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  ctx.provide('locale', new LocaleRuntime(ctx))
  // The apply body only reads the handle; the panel body calls through it,
  // which the component suite covers with its own fake.
  ctx.provide('connection', { api: {} })
  const panels = new PanelsService(ctx)
  return { ctx, panels }
}

describe('ui-schedules apply', () => {
  it('declares the services it uses', () => {
    expect(inject).toEqual(['locale', 'connection', 'panels'])
  })

  it('registers the schedules nav panel', async () => {
    const { ctx, panels } = await bench()
    await ctx.plugin({ inject: [...inject], apply }).await()

    const snapshot = panels.getSnapshot()
    expect(snapshot.actions).toHaveLength(0)
    expect(snapshot.entries.map(entry => entry.id)).toEqual(['schedules'])
    const entry = snapshot.entries[0]!
    expect(entry.nav).toBe(true)
    expect(entry.order).toBe(1)
    expect(entry.label()).toBe('自动化任务')
    expect(entry.icon(false, false)).toBeDefined()
    expect(entry.icon(true, true)).toBeDefined()
    expect(entry.content({ renderBody: () => null })).toBeDefined()
  })

  it('collapses the registration on teardown', async () => {
    const { ctx, panels } = await bench()
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(panels.getSnapshot().entries).toHaveLength(1)

    await fiber.dispose()

    expect(panels.getSnapshot().entries).toHaveLength(0)
  })
})
