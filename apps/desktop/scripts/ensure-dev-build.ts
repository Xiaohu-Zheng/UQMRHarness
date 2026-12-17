import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../..')
// tsx can start the CLI from source while the Web profile still resolves
// plugin exports and the browser loads their compiled client bundles.
const required = [
  'apps/web/dist/index.html',
  'packages/host/schedule/lib/index.js',
  'packages/client/ui-directory-picker-native/lib/index.js',
  'packages/extensions/ui-plugin-market/lib/index.js',
  'packages/client/ui-workspace/lib/client.js',
]
const missing = () => required.find(file => !existsSync(resolve(root, file)))
const first = missing()
if (first) {
  console.log(`UQMR 缺少 ${first}，正在构建桌面运行时所需的文件…`)
  const build = spawnSync('corepack', ['pnpm', 'run', 'build'], {
    cwd: root,
    shell: process.platform === 'win32',
    windowsHide: true,
    stdio: 'inherit',
  })
  if (build.error) throw build.error
  if (build.status !== 0) process.exit(build.status ?? 1)
  const remaining = missing()
  if (remaining) throw new Error(`UQMR 构建后仍缺少 ${remaining}，请检查仓库根目录的构建输出。`)
}
