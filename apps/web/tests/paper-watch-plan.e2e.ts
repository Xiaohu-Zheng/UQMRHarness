import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import type { ReplayEntry } from '@deepseek-ai/dsh-llm-replay'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspaceZh } from './support.ts'

// Model responses are scripted. The Host reads and saves a real
// workspace file and the user messages go through the live composer.
it.skipIf(webSnapshotMode() === 'record')('reviews plan revisions and preserves paper context across Watch and the library', async ({ onTestFinished }) => {
  const root = await mkdtemp(join(tmpdir(), 'uqmr-plan-'))
  onTestFinished(async () => rm(root, { recursive: true, force: true }))
  const replayOverride = join(root, 'replay.json')
  const replies = ['准备就绪', '收到修改要求', '收到论文', '收到文献修改'].map((text): ReplayEntry => ({
    kind: 'chunks',
    chunks: [
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text },
      { type: 'block-end', index: 0, block: { type: 'text', text } },
      { type: 'finish', reason: { kind: 'stop' } },
    ],
  }))
  await writeFile(replayOverride, JSON.stringify(replies))
  const app = await launchWebScaffold({ replayFixture: join(root, 'override-only.jsonl'), replayOverride })
  onTestFinished(async () => app.close())
  const messages: string[] = []
  app.ctx.on('session/event', (_session, event: SessionEvent) => {
    if (event.type === 'user/message' && event.data.source.kind === 'user') {
      messages.push(event.data.content.filter(block => block.type === 'text').map(block => block.text).join(''))
    }
  })
  const browser = await chromium.launch()
  onTestFinished(async () => browser.close())
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1680, height: 960 } })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto(app.baseUrl)
  await button('继续').click()
  await Promise.all([
    page.getByText('添加工作区…', { exact: true }).click(),
    connectFreshWorkspaceZh(page, app.workspaceCwd),
  ])
  const input = page.locator('textarea:enabled').first()
  const ready = app.whenTurnSettled()
  await input.fill('准备查看方案')
  await input.press('Enter')
  await ready

  const store = join(app.harnessHome, 'plugin-data', 'uqmr-paper-watch')
  const folder = join(app.workspaceCwd, 'workspace', 'ArchReproPlan')
  await mkdir(store, { recursive: true })
  await mkdir(folder, { recursive: true })
  await writeFile(join(store, 'pending-archive.json'), JSON.stringify({
    entries: [{ key: 'pmlr', title: 'Study', abstract: 'Quantifying model uncertainty.', category: 'uncertainty_analysis' }],
  }))
  const path = join(folder, 'pmlr - Study.md')
  const markdown = '# 复现归档方案\n\n## 实验设计\n\n|模型|误差|\n|---|---|\n|基线|0.1|\n'
  await writeFile(path, markdown)
  await page.getByText('论文监测', { exact: true }).first().click()
  await page.getByRole('tab', { name: /待归档/ }).click()
  await button('查看方案').click()
  const reader = page.getByRole('region', { name: '复现归档方案' })
  const checkToolbar = async () => {
    const bar = reader.locator('.pw-reader-top, .pm-reader-top')
    const file = bar.getByTitle('ArchReproPlan/pmlr - Study.md', { exact: true })
    await file.waitFor()
    const centers = await Promise.all([bar.getByRole('button', { name: /^返回/ }), file, button('预览')]
      .map(item => item.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        return rect.y + rect.height / 2
      })))
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2)
    const narrow = await page.addStyleTag({ content: '.pw-page, .pm-page { max-width: 340px !important; }' })
    expect(await bar.evaluate(element => element.scrollWidth <= element.clientWidth && element.clientWidth <= 340)).toBe(true)
    expect(await file.evaluate(element => element.clientWidth > 0 && element.scrollWidth > element.clientWidth)).toBe(true)
    await narrow.evaluate((element) => { element.parentNode?.removeChild(element) })
  }
  await reader.getByRole('table').waitFor()
  await checkToolbar()
  expect(await button('预览').getAttribute('aria-pressed')).toBe('true')
  expect(await button('导出 Markdown').count()).toBe(0)
  await button('源码').click()
  const editor = reader.getByRole('textbox', { name: '复现归档方案' })
  expect(await editor.inputValue()).toBe(markdown)
  await editor.fill(markdown + '\n## 新增章节')
  await button('预览').click()
  await reader.getByRole('heading', { name: '新增章节' }).waitFor()
  expect(await button('发给对话修改').isDisabled()).toBe(true)
  await button('保存方案').click()
  await reader.getByRole('status').waitFor()
  expect(await readFile(path, 'utf8')).toContain('新增章节')

  await button('发给对话修改').click()
  expect(await button('预览消息').isDisabled()).toBe(true)
  await reader.getByRole('combobox').selectOption({ label: '实验设计' })
  await button('细化复现步骤').click()
  await button('预览消息').click()
  await button('返回编辑').click()
  await reader.getByRole('textbox', { name: '修改要求' }).fill('补充三个随机种子。')
  await button('预览消息').click()
  const preview = await reader.locator('pre.pw-message').innerText()
  expect(preview).toMatchInlineSnapshot(`
    "请读取下列复现归档方案，按指定范围和要求修改原文件，保留无关内容。完成后概述改动。只修改方案，不执行复现或归档。
    标题：Study
    方案文件：ArchReproPlan/pmlr - Study.md
    修改范围：章节「实验设计」
    修改要求：
    补充三个随机种子。"
  `)
  expect(messages).toEqual(['准备查看方案'])
  const sent = app.whenTurnSettled()
  await button('发送到当前对话').click()
  await sent
  expect(messages).toEqual(['准备查看方案', preview])

  await button('源码').click()
  await editor.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 8))
  await button('发给对话修改').click()
  expect(await reader.locator('blockquote.pw-quote').innerText()).toBe('复现归档方案')
  await button('关闭修改面板').click()
  await editor.fill('手动修改')
  await writeFile(path, '# 智能体已修改')
  await button('保存方案').click()
  await reader.getByRole('alert').waitFor()
  expect(await readFile(path, 'utf8')).toBe('# 智能体已修改')
  page.once('dialog', (dialog) => { void dialog.accept() })
  await button('重新读取').click()
  await expect.poll(() => editor.inputValue()).toBe('# 智能体已修改')
  await button('返回待归档').click()
  await button('查看方案').waitFor()

  // Open the same file from the library and both category views.
  await writeFile(path, markdown)
  await button('审定通过').click()
  await page.getByText('已审定', { exact: true }).waitFor()
  await button('加入文献库').click()
  await page.getByText(/已入库，|已加入文献库/).first().waitFor()
  await page.getByText('论文管理', { exact: true }).first().click()
  const viewPlan = page.locator('.pm-body [data-action="view"]')
  const badge = page.locator('.pm-archive')
  expect(await badge.innerText()).toBe('待归档')
  expect(await page.locator('.pm-card').innerText()).not.toContain('归档队列')
  await button('摘要').click()
  expect(await page.locator('.pm-tool-panel').innerText()).toBe('Quantifying model uncertainty.')
  await page.route('**/paper-watch/archive/analyse', route => route.continue({
    postData: JSON.stringify({ ...route.request().postDataJSON(), mode: 'offline' }),
  }))
  await button('归档分析').click()
  await page.locator('.pm-assessment').waitFor()
  expect(await page.locator('.pm-assessment').innerText()).toContain('置信度')
  await button('归档分析').click()
  const discussed = app.whenTurnSettled()
  await button('发送给对话').click()
  await discussed
  expect(messages.at(-1)).toContain('Quantifying model uncertainty.')
  expect(messages.at(-1)).toContain('paper_library get · id=')
  await viewPlan.click()
  await reader.getByRole('table').waitFor()
  await checkToolbar()
  await button('源码').click()
  expect(await editor.inputValue()).toBe(markdown)
  await editor.fill(markdown + '\n## 文献库修改')
  await button('预览').click()
  await reader.getByRole('heading', { name: '文献库修改' }).waitFor()
  await button('保存方案').click()
  await reader.getByRole('status').waitFor()
  expect(await readFile(path, 'utf8')).toContain('文献库修改')
  expect(JSON.parse(await readFile(join(store, 'pending-archive.json'), 'utf8'))).toMatchObject({
    entries: [{ key: 'pmlr', planApprovedAt: null }],
  })
  await button('发给对话修改').click()
  await reader.getByRole('combobox').selectOption({ label: '实验设计' })
  await reader.getByRole('textbox', { name: '修改要求' }).fill('请补充实验环境。')
  await button('预览消息').click()
  const revision = await reader.locator('pre.pm-message').innerText()
  expect(revision).toContain('章节「实验设计」')
  expect(revision).toContain('请补充实验环境。')
  expect(revision).toContain('ArchReproPlan/pmlr - Study.md')
  const revised = app.whenTurnSettled()
  await button('发送到当前对话').click()
  await revised
  expect(messages.at(-1)).toBe(revision)
  await button('返回文献库').click()
  await page.locator('.pm-card-title').click()
  await viewPlan.click()
  await reader.getByRole('table').waitFor()
  await checkToolbar()
  await button('返回论文详情').click()
  await button('返回').click()
  await page.locator('.pm-card').getByRole('button', { name: '编辑', exact: true }).click()
  const status = page.getByRole('combobox', { name: '归档状态' })
  expect(await status.inputValue()).toBe('pending')
  await status.selectOption({ label: '已归档' })
  await button('保存').click()
  await expect.poll(() => badge.innerText()).toBe('已归档')

  for (const name of ['我的文献', 'UQMR文献']) {
    const tab = page.getByRole('tab', { name, exact: true })
    await tab.click()
    const category = page.locator('.pm-tree-item').filter({ hasText: name === '我的文献' ? '未分类' : '不确定性分析' })
    await category.click()
    const search = page.locator('.pm-body').getByRole('searchbox')
    await search.fill('Study')
    await viewPlan.waitFor()
    expect(await badge.innerText()).toBe('已归档')
    expect(await page.locator('.pm-list-card').innerText()).not.toMatch(/待归档|归档队列/)
    await viewPlan.click()
    await reader.getByRole('heading', { name: '文献库修改' }).waitFor()
    await button(`返回${name}`).click()
    expect(await search.inputValue()).toBe('Study')
    expect(await tab.getAttribute('aria-selected')).toBe('true')
    expect(await category.getAttribute('aria-selected')).toBe('true')
    await viewPlan.waitFor()
  }
})
