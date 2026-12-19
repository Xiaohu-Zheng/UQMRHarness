import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold } from './scaffold.ts'

it('selects research presets and preserves existing sources', async ({ onTestFinished }) => {
  const app = await launchWebScaffold()
  onTestFinished(async () => app.close())
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  let saved: Array<{ id: string; kind: string; url: string; title: string; hrefPattern?: string }> | undefined
  // Avoid contacting external publishers during the UI test. The initial list
  // and catalog come from the running application.
  await page.route('**/paper-watch/sources', async (route) => {
    if (route.request().method() === 'POST') {
      saved = route.request().postDataJSON().sources
      await route.fulfill({ json: { ok: true, added: saved!.slice(1).map(s => s.id), sweep: { errors: [] } } })
    } else {
      const response = await route.fetch()
      const data = await response.json()
      if (saved) {
        data.raw = saved
        data.sources = saved
        data.managed = true
      }
      await route.fulfill({ response, json: data })
    }
  })
  await page.goto(app.baseUrl)
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await page.getByText('论文监测', { exact: true }).first().click()
  await page.getByRole('button', { name: '管理来源' }).click()
  const presets = page.getByRole('region', { name: '常用来源预设' })
  await presets.getByText('统计与不确定性').waitFor()
  expect(await presets.getByRole('checkbox', { name: /PMLR proceedings/ }).isDisabled()).toBe(true)
  await presets.getByRole('checkbox', { name: /Machine Learning$/ }).check()
  await presets.getByRole('checkbox', { name: /CVPR 2026/ }).check()
  await presets.getByRole('checkbox', { name: /Reliability Engineering & System Safety/ }).check()
  expect(await presets.getByRole('link', { name: '机构访问' }).count()).toBe(3)
  await presets.getByRole('button', { name: '添加所选来源' }).click()
  await page.getByText('已保存所选来源。').waitFor()
  expect(saved?.map(s => s.id)).toEqual(['pmlr', 'arxiv-cs.LG', 'ress-sciencedirect', 'cvpr-2026'])
  expect(saved?.find(s => s.id === 'cvpr-2026')?.hrefPattern).toContain('_paper')
  expect(await presets.getByRole('checkbox', { name: /CVPR 2026/ }).isDisabled()).toBe(true)
})
