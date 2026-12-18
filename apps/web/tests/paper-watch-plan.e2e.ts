import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import type { ReplayEntry } from '@deepseek-ai/dsh-llm-replay'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspaceZh } from './support.ts'

// Only the model responses are scripted. The Host reads and saves a real
// workspace file and the second user message goes through the live composer.
it.skipIf(webSnapshotMode() === 'record')('reviews the exact message before sending a plan revision', async ({ onTestFinished }) => {
  const root = await mkdtemp(join(tmpdir(), 'uqmr-plan-'))
  onTestFinished(async () => rm(root, { recursive: true, force: true }))
  const replayOverride = join(root, 'replay.json')
  const replies = ['准备就绪', '收到修改要求'].map((text): ReplayEntry => ({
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
    entries: [{ key: 'pmlr', title: 'Study', category: 'uncertainty_analysis' }],
  }))
  const path = join(folder, 'pmlr - Study.md')
  const markdown = '# 复现归档方案\n\n## 实验设计\n\n|模型|误差|\n|---|---|\n|基线|0.1|\n'
  await writeFile(path, markdown)
  await page.getByText('论文监测', { exact: true }).first().click()
  await page.getByRole('tab', { name: /待归档/ }).click()
  await button('查看方案').click()
  const reader = page.getByRole('region', { name: '复现归档方案' })
  await reader.getByRole('table').waitFor()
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
})
