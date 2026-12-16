/** The authoring-wizard templates, verbatim from the shipped first-plugin tutorial. */

/** Minimal plugin module (docs/user/develop/basic, "创建插件文件"). */
export const MODULE_TEMPLATE = `import type { Context } from '@deepseek-ai/cordis'

export const name = 'hello-plugin'

export function apply(ctx: Context) {
  // Register capabilities here; cleanup rides ctx.effect.
  console.log('[hello-plugin] plugin loaded!')
}
`

/** Web overlay registering the local module (docs/user/develop/basic, "注册到 cordis.yml"). */
export const OVERLAY_TEMPLATE = `- insert:
    - id: hello
      name: '/absolute/path/to/deepseek-harness/scratch-plugin/src/my-plugin.ts'
`

/** The launch command that loads the overlay. */
export const LAUNCH_COMMAND = 'pnpm uqmr web --patch ./scratch-plugin/cordis.yml'
