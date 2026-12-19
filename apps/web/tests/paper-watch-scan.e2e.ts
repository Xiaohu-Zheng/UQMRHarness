import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold } from './scaffold.ts'

it('tracks all sources after the last PMLR volume and ignores late polling responses', async ({ onTestFinished }) => {
  const app = await launchWebScaffold()
  onTestFinished(async () => app.close())
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  const sources = [{ id: 'pmlr', title: 'PMLR' }, { id: 'cvpr', title: 'CVPR' }]
  const state = { sources, events: [], indexedPapers: 4, lastCheckAt: null }
  let scan: Record<string, unknown> | null = null
  let finish!: () => void
  const released = new Promise<void>((resolve) => { finish = resolve })
  let resume!: () => void
  const late = new Promise<void>((resolve) => { resume = resolve })
  let second = false
  let hold = false
  let polling!: () => void
  const pending = new Promise<void>((resolve) => { polling = resolve })
  await page.route('**/paper-watch/state.json', async (route) => {
    const json = second
      ? { ...state, scan: null, lastCheckAt: new Date().toISOString(), lastSweep: { newPapers: 1, errors: [] } }
      : { ...state, scan }
    if (hold) {
      polling()
      await late
    }
    await route.fulfill({ json })
  })
  let releasePost!: () => void
  const delayed = new Promise<void>((resolve) => { releasePost = resolve })
  await page.route('**/paper-watch/refresh', async (route) => {
    if (second) {
      await delayed
      await route.abort().catch(() => {})
      return
    }
    scan = { phase: 'volumes', sourceNumber: 1, sourceCount: 2, sourceTitle: 'PMLR', done: 351, total: 351 }
    await released
    scan = null
    const sweep = { sources, errors: ['cvpr: HTTP 503'], newPapers: 0 }
    await route.fulfill({ json: { ...state, scan, lastSweep: sweep, sweep } })
  })

  await page.goto(app.baseUrl)
  const welcome = page.getByRole('button', { name: '继续', exact: true })
  await welcome.click()
  await welcome.waitFor({ state: 'hidden' })
  await page.getByText('论文监测', { exact: true }).first().click()
  const button = page.getByRole('button', { name: '立即扫描' })
  await button.click()
  const bar = page.locator('.pw-scan')
  await bar.getByText('351/351 卷').waitFor({ timeout: 5000 })
  expect(await bar.textContent()).toContain('来源 1/2')
  expect(await bar.locator('.pw-scan-fill').evaluate(el => parseFloat(el.style.width))).toBeLessThan(100)
  scan = { phase: 'edition', sourceTitle: 'CVPR', year: '2027', sourceNumber: 2, sourceCount: 2 }
  await bar.getByText('CVPR · 2027').waitFor({ timeout: 5000 })
  scan = { phase: 'saving', sourceCount: 2 }
  await bar.getByText(/正在保存索引/).waitFor({ timeout: 5000 })
  hold = true
  await pending
  finish()
  await button.waitFor()
  const reply = page.waitForResponse('**/paper-watch/state.json')
  resume()
  await (await reply).finished()
  await page.getByText(/扫描未全部成功/).waitFor()
  expect(await button.isEnabled()).toBe(true)
  expect(await bar.count()).toBe(0)
  expect(await page.getByText(/扫描完成，没有新增/).count()).toBe(0)
  second = true
  hold = false
  await button.click()
  await page.getByText('扫描完成：新增 1 篇。').waitFor({ timeout: 5000 })
  releasePost()
  expect(await button.isEnabled()).toBe(true)
})

it('indexes complete feeds on first scan and shows only recent, distinct publications', async ({ onTestFinished }) => {
  const app = await launchWebScaffold()
  onTestFinished(async () => app.close())
  const today = new Date()
  const day = (offset: number) => new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset))
    .toISOString().slice(0, 10)
  const server = createServer((req, res) => {
    const item = (title: string, date: string, slug: string) =>
      '<item><title>' + title + '</title><link>https://example.org/' + slug + '</link>'
      + '<dc:creator>Ada</dc:creator><pubDate>' + date + '</pubDate></item>'
    res.end('<rss><channel>' + (req.url === '/one'
      ? item('Earlier research', day(-30), 'old') + item('New findings', day(0), 'new')
      : item('New findings', day(0), 'other') + item('Monthly survey', day(-29), 'survey'))
      + '</channel></rss>')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => new Promise<void>(resolve => server.close(() => resolve())))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture address')
  const folder = join(app.harnessHome, 'plugin-data', 'uqmr-paper-watch')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'sources.json'), JSON.stringify(['one', 'two'].map(id =>
    ({ kind: 'feed', id, url: 'http://127.0.0.1:' + address.port + '/' + id }))))
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  await page.goto(app.baseUrl)
  const welcome = page.getByRole('button', { name: '继续', exact: true })
  await welcome.click()
  await welcome.waitFor({ state: 'hidden' })
  await page.getByText('论文监测', { exact: true }).first().click()
  const scan = page.getByRole('button', { name: '立即扫描' })
  await scan.click()
  await page.getByText('扫描完成：新增 2 篇。').waitFor({ timeout: 6000 })
  await page.getByText('Monthly survey', { exact: true }).waitFor({ timeout: 6000 })
  expect(await page.locator('.pw-metric strong').first().textContent()).toBe('4')
  expect(await page.getByText('New findings', { exact: true }).count()).toBe(1)
  expect(await page.getByText('Earlier research', { exact: true }).count()).toBe(0)
  await scan.click()
  await page.getByText('扫描完成，没有新增。').waitFor({ timeout: 6000 })
  await page.getByRole('tab', { name: '检索' }).click()
  const query = page.getByRole('searchbox', { name: '关键词检索' })
  await query.fill('Earlier research')
  await query.press('Enter')
  await page.getByText('Earlier research', { exact: true }).waitFor({ timeout: 6000 })
})
