// @vitest-environment jsdom
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { SshUpload } from '../src/client/SshUpload.tsx'
import { zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function mount(world: string | undefined, sessionId = 'chat') {
  const workspace = { workspaceId: 'work', executionWorld: world, sessionIds: ['chat'], title: 'Lab', path: '/lab' }
  const props = {
    sessionId, t: makeTranslate(zh, commonZh),
    useWorkspaces: (select: (state: { items: typeof workspace[] }) => unknown) => select({ items: [workspace] }),
  }
  return render(<SshUpload {...props as unknown as ComponentProps<typeof SshUpload>} />)
}

it('does not offer SSH uploads in a local or unrelated conversation', () => {
  mount(undefined)
  mount('ssh:test', 'different')
  expect(screen.queryByRole('button')).toBeNull()
})

it('sends selected files in order, preserves names and retries failed entries only', async () => {
  const requests: Request[] = []
  class Request {
    status = 200
    upload = {}
    headers: Record<string, string> = {}
    response: unknown
    file?: File
    onloadend = () => {}
    open(method: string, url: string) {
      expect([method, url]).toEqual(['POST', '/ssh-world'])
    }
    setRequestHeader(name: string, value: string) { this.headers[name] = value }
    send(file: File) { this.file = file; requests.push(this) }
    abort() { this.onloadend() }
    finish(status: string) { this.response = { value: { status } }; this.onloadend() }
  }
  vi.stubGlobal('XMLHttpRequest', Request)
  mount('ssh:test')
  fireEvent.click(screen.getByRole('button', { name: zh['upload.open'] }))
  const picker = document.querySelector<HTMLInputElement>('input[type="file"]')!
  expect(picker.multiple).toBe(true)
  expect(picker.accept).toBe('')
  const files = [new File(['a'], '测量.xlsx'), new File(['b'], 'run.py')]
  fireEvent.change(picker, { target: { files } })
  expect(requests).toHaveLength(0)
  const dest = screen.getByPlaceholderText(zh['upload.root'])
  fireEvent.change(dest, { target: { value: '../outside' } })
  const send = screen.getByRole('button', { name: '上传 2 个文件' })
  expect((send as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(dest, { target: { value: 'data' } })
  fireEvent.click(send)
  expect(requests).toHaveLength(1)
  expect(requests[0]!.file).toBe(files[0])
  expect(JSON.parse(decodeURIComponent(requests[0]!.headers['X-UQMR-File']!))).toEqual({
    sessionId: 'chat', workspaceId: 'work', executionWorld: 'ssh:test', directory: 'data', name: '测量.xlsx',
  })
  await act(async () => { requests[0]!.finish('saved') })
  await waitFor(() => expect(requests).toHaveLength(2))
  await act(async () => { requests[1]!.finish('failed') })
  fireEvent.click(screen.getByRole('button', { name: '上传 1 个文件' }))
  expect(requests[2]!.file).toBe(files[1])
  fireEvent.click(screen.getByRole('button', { name: zh['upload.stop'] }))
  await screen.findByText(zh['upload.cancelled'])
  fireEvent.click(screen.getByRole('button', { name: '上传 1 个文件' }))
  await act(async () => {
    requests[3]!.status = 400
    requests[3]!.response = { error: 'FS_PERMISSION_DENIED' }
    requests[3]!.onloadend()
  })
  await screen.findByText(zh['upload.permission'])
})
