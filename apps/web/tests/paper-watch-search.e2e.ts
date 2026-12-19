import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold } from './scaffold.ts'

it('pages through every matching paper and resets pagination for a new search', async ({ onTestFinished }) => {
  const app = await launchWebScaffold()
  onTestFinished(async () => app.close())
  const folder = join(app.harnessHome, 'plugin-data', 'uqmr-paper-watch')
  await mkdir(folder, { recursive: true })
  const papers = Array.from({ length: 187 }, (_, i) => ({
    key: 'pmlr\u0000' + i, sourceId: 'pmlr', title: 'Anomaly detection ' + String(i).padStart(3, '0'),
    container: i === 186 ? 'Other' : 'ICML',
  }))
  await writeFile(join(folder, 'index.json'), JSON.stringify(papers))
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  await page.goto(app.baseUrl)
  await page.getByRole('button', { name: '继续', exact: true }).click()
  await page.getByText('论文监测', { exact: true }).first().click()
  await page.getByRole('tab', { name: '检索' }).click()
  const query = page.getByRole('searchbox', { name: '关键词检索' })
  await page.getByRole('searchbox', { name: '会议筛选' }).fill('ICML')
  await query.fill('anomaly detection')
  await query.press('Enter')
  const cards = page.locator('.pw-card .pw-title-text')
  const next = page.getByRole('button', { name: '下一页' })
  const titles: string[] = []
  for (let i = 0; i < 4; i++) {
    const end = Math.min((i + 1) * 50, 186)
    await page.getByText(`第 ${i * 50 + 1}–${end} 篇`, { exact: true }).waitFor()
    titles.push(...await cards.allTextContents())
    if (i < 3) await next.last().click()
  }
  expect(titles).toEqual(papers.slice(0, 186).map(paper => paper.title))
  expect(await next.first().isDisabled()).toBe(true)
  const jump = page.getByRole('spinbutton', { name: '跳转到指定页' }).first()
  await jump.fill('2')
  await jump.press('Enter')
  await page.getByText('第 51–100 篇', { exact: true }).waitFor()
  await page.getByRole('button', { name: '上一页' }).first().click()
  await page.getByText('第 1–50 篇', { exact: true }).waitFor()
  await jump.fill('3')
  await page.getByRole('button', { name: '跳转', exact: true }).first().click()
  await page.getByText('第 101–150 篇', { exact: true }).waitFor()
  await query.fill('detection 012')
  await query.press('Enter')
  await page.getByText('匹配 1 篇', { exact: true }).waitFor()
  expect(await cards.allTextContents()).toEqual(['Anomaly detection 012'])
  expect(await next.count()).toBe(0)

  await query.fill('异常检测')
  await query.press('Enter')
  await page.getByText('匹配 186 篇', { exact: true }).waitFor()
  await page.locator('.pw-match').first().waitFor()
  await next.first().click()
  await page.getByText('第 51–100 篇', { exact: true }).waitFor()
  expect(await page.locator('.pw-match').count()).toBe(50)
  const mode = (name: string) => page.getByRole('button', { name, exact: true })
  await mode('全部词').click()
  await page.locator('.pw-body .pw-empty').waitFor()
  await query.fill('012 anomaly')
  await mode('任一词').click()
  await page.getByText('第 1–50 篇', { exact: true }).waitFor()
  expect(await cards.first().textContent()).toBe('Anomaly detection 012')
  await mode('精确短语').click()
  await page.locator('.pw-body .pw-empty').waitFor()
  await mode('全部词').click()
  await page.getByText('匹配 1 篇', { exact: true }).waitFor()
  expect(await cards.allTextContents()).toEqual(['Anomaly detection 012'])
})
