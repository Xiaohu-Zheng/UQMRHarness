// Build both static Linux targets from the same locked source, including on Windows.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('./helper', import.meta.url)))
mkdirSync('../bin', { recursive: true })
for (const arch of ['x86_64', 'aarch64']) {
  const target = arch + '-unknown-linux-musl'
  const key = 'CARGO_TARGET_' + target.toUpperCase().replaceAll('-', '_') + '_LINKER'
  execFileSync('cargo', ['build', '--locked', '--release', '--target', target], {
    stdio: 'inherit', env: { ...process.env, [key]: process.env[key] ?? 'rust-lld' },
  })
  writeFileSync('../bin/' + arch + '.gz', gzipSync(readFileSync('target/' + target + '/release/uqmr-worker'), { level: 9 }))
}
