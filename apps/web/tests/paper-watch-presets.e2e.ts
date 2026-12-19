import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold } from './scaffold.ts'

it('selects research presets and preserves existing sources', async ({ onTestFinished }) => {
  const app = await launchWebScaffold()
  onTestFinished(async () => app.close())
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  let saved: Array<{ id: string; kind: string; url: string; title: string }> | undefined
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
  await page.route('**/paper-watch/catalog*', async (route) => {
    const entry = (id: string, title: string, kind: string, url: string) => ({ id, title, kind, url, keywords: [] })
    await route.fulfill({ json: { errors: [], presets: [
      { group: 'pmlrCatalog', label: 'UAI', provider: 'PMLR',
        entry: { ...entry('pmlr-uai', 'UAI', 'pmlr', 'https://proceedings.mlr.press/'), seriesKey: 'uai', recentVolumes: -1 } },
      { group: 'reviewCatalog', label: 'ICLR', provider: 'OpenReview',
        entry: entry('openreview-iclr', 'OpenReview · ICLR', 'conference', 'https://openreview.net/group?id=ICLR.cc') },
      { group: 'reviewCatalog', label: 'KDD', provider: 'OpenReview',
        entry: { ...entry('or-kdd', 'KDD', 'conference', 'https://openreview.net/group?id=KDD.org%2F%7Byear%7D%2FResearch_Track'),
          venueTemplate: 'KDD.org/{year}/Research_Track' } },
      { group: 'cvfCatalog', label: 'CVPR', provider: 'CVF Open Access', category: 'main',
        entry: { ...entry('cvf-cvpr', 'CVPR', 'cvf', 'https://openaccess.thecvf.com/'), cvfSeries: 'CVPR:main' } },
      { group: 'cvfCatalog', label: 'CVPR · Graphs', provider: 'CVF Open Access', category: 'workshop',
        entry: { ...entry('cvf-graphs', 'CVPR · Graphs', 'cvf', 'https://openaccess.thecvf.com/'), cvfSeries: 'CVPR:workshop:graphs' } },
    ] } })
  })
  await page.goto(app.baseUrl)
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await page.getByText('论文监测', { exact: true }).first().click()
  await page.getByRole('button', { name: '管理来源' }).click()
  const presets = page.getByRole('region', { name: '常用来源预设' })
  await presets.getByText('统计与不确定性').waitFor()
  await presets.getByText('会议目录', { exact: true }).waitFor()
  const headings = await presets.locator('.pw-preset-heading').allTextContents()
  expect(headings.indexOf('会议论文集')).toBeGreaterThanOrEqual(0)
  expect(headings.indexOf('会议目录')).toBe(headings.indexOf('会议论文集') + 1)
  expect(await presets.getByRole('checkbox', { name: /PMLR proceedings/ }).isDisabled()).toBe(true)
  await presets.getByRole('checkbox', { name: 'OpenReview', exact: true }).waitFor()
  await presets.getByRole('checkbox', { name: 'CVF Open Access', exact: true }).waitFor()
  await presets.getByRole('checkbox', { name: /Machine Learning$/ }).check()
  await presets.getByRole('button', { name: 'PMLR', exact: true }).click()
  await presets.getByRole('checkbox', { name: 'UAI' }).check()
  await presets.getByRole('button', { name: 'OpenReview', exact: true }).click()
  await presets.getByRole('checkbox', { name: 'OpenReview · ICLR' }).check()
  await presets.getByRole('searchbox', { name: '搜索会议、赛道或研讨会' }).fill('KDD')
  await presets.getByRole('checkbox', { name: 'KDD', exact: true }).check()
  await presets.getByRole('button', { name: 'CVF Open Access', exact: true }).click()
  await presets.getByText('主会 · 1').waitFor()
  await presets.getByText('研讨会 · 1').waitFor()
  await presets.getByRole('checkbox', { name: 'CVPR', exact: true }).check()
  await presets.getByRole('checkbox', { name: /Reliability Engineering & System Safety/ }).check()
  expect(await presets.getByRole('link', { name: '机构访问' }).count()).toBe(3)
  await presets.getByText('已选 6 个来源').waitFor()
  for (const width of [340, 560, 720]) {
    const style = await page.addStyleTag({ content: '.pw-page { max-width: ' + width + 'px !important; }' })
    const fits = await presets.evaluate((region) => {
      const scroll = region.querySelector('.pw-source-scroll')!
      return scroll.scrollWidth <= scroll.clientWidth &&
        [...region.querySelectorAll('input[type=checkbox]')].every((input) => {
          const box = input.getBoundingClientRect()
          const copy = input.nextElementSibling!.getBoundingClientRect()
          return box.width <= 20 && box.height <= 20 && copy.width >= 100 &&
            copy.right <= input.parentElement!.getBoundingClientRect().right
        })
    })
    expect(fits).toBe(true)
    await style.evaluate((el) => { el.parentNode?.removeChild(el) })
  }
  await page.getByRole('button', { name: '自定义添加' }).click()
  await page.getByText('智能添加来源', { exact: true }).waitFor()
  await page.getByRole('button', { name: '常用预设' }).click()
  await presets.getByText('已选 6 个来源').waitFor()
  await presets.getByRole('button', { name: '添加所选来源' }).click()
  await page.getByText('已保存所选来源。').waitFor()
  expect(saved?.map(s => s.id)).toEqual(['pmlr', 'arxiv-cs.LG', 'ress-sciencedirect', 'pmlr-uai', 'openreview-iclr', 'or-kdd', 'cvf-cvpr'])
  expect(saved?.filter(s => s.kind === 'conference')).toHaveLength(2)
  expect(await presets.getByRole('checkbox', { name: 'CVPR', exact: true }).isDisabled()).toBe(true)
  await page.getByRole('button', { name: /已配置.*7/ }).click()
  const cvpr = page.locator('.pw-src-card').filter({ hasText: 'CVPR' })
  await cvpr.getByRole('button', { name: '编辑' }).click()
  expect(await page.locator('.pw-form input[type=url]').inputValue()).toBe('https://openaccess.thecvf.com/')
  expect(await page.locator('.pw-form input[type=url]').isEditable()).toBe(false)
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await cvpr.waitFor()
})
