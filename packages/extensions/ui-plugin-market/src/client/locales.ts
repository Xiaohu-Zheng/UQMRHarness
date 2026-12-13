/** Plugin catalog and authoring wizard copy. */

export const NS = 'plugin-market'

/** Simplified Chinese copy. */
export const zh = {
  'action.browse': '浏览更多插件',
  'action.browseAria': '打开插件目录',
  'action.create': '创建你的插件',
  'action.createAria': '打开插件创建向导',
  'market.title': '插件目录',
  'market.intro': '从官方仓库开始探索 Harness 插件；动态插件也可以直接在会话中让 agent 定义。',
  'market.visit': '打开页面',
  'market.visitAria': '在浏览器中打开',
  'market.copyPatch': '复制 patch 片段',
  'market.copied': '已复制',
  'market.copyFailed': '复制失败，请手动选择文本',
  'market.harness.desc': '框架源码、插件开发文档与全部官方示例的所在地。',
  'market.examples.desc': '可运行的插件与会话示例：从工具定义到完整 agent 编排。',
  'market.hmr.desc': '插件热更新：修改插件源文件后浏览器与宿主即时生效，无需重启。',
  'market.docs.desc': '从零创建第一个插件的官方教程：apply、注入依赖、cordis.yml 覆盖层。',
  'create.title': '创建你的插件',
  'create.intro': '三步把一个 TypeScript 模块变成 Harness 插件。',
  'create.step1.title': '1 · 写插件模块',
  'create.step1.body': '插件是导出 apply 函数的 TypeScript 模块；框架加载时调用它并把 ctx 交给你，通过 ctx 注册的能力在卸载时自动清理。',
  'create.step2.title': '2 · 注册到 cordis.yml',
  'create.step2.body': '创建一个 cordis.yml 覆盖层，把本地插件文件插入 Web 组合；路径必须是绝对路径。',
  'create.step3.title': '3 · 启动并迭代',
  'create.step3.body': '用覆盖层启动 Web UI；配合 HMR 插件可以在不重启的情况下迭代插件源码。',
  'create.copyModule': '复制插件模板',
  'create.copyOverlay': '复制覆盖层模板',
  'create.copyLaunch': '复制启动命令',
} satisfies Record<string, string>

/** Translation keys owned by the plugin-market namespace. */
export type PluginMarketKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Plugin catalog and authoring wizard copy. */
    'plugin-market': PluginMarketKey
  }
}

/** English copy. */
export const en = {
  'action.browse': 'Browse more plugins',
  'action.browseAria': 'Open the plugin catalog',
  'action.create': 'Create your own plugin',
  'action.createAria': 'Open the plugin authoring wizard',
  'market.title': 'Plugin catalog',
  'market.intro': 'Start from the official repositories to explore Harness plugins; dynamic plugins can also be defined by the agent right inside a session.',
  'market.visit': 'Open page',
  'market.visitAria': 'Open in the browser',
  'market.copyPatch': 'Copy patch snippet',
  'market.copied': 'Copied',
  'market.copyFailed': 'Copy failed; please select the text manually',
  'market.harness.desc': 'The framework source, plugin development docs, and every official example live here.',
  'market.examples.desc': 'Runnable plugin and session examples: from tool definitions to full agent orchestration.',
  'market.hmr.desc': 'Hot plugin reload: edits to plugin source reach the browser and host immediately, no restart.',
  'market.docs.desc': 'The official tutorial for your first plugin: apply, injected dependencies, and the cordis.yml overlay.',
  'create.title': 'Create your own plugin',
  'create.intro': 'Three steps turn a TypeScript module into a Harness plugin.',
  'create.step1.title': '1 · Write the module',
  'create.step1.body': 'A plugin is a TypeScript module exporting apply; the framework calls it on load and hands you ctx, and everything registered through ctx is cleaned up automatically on unload.',
  'create.step2.title': '2 · Register in cordis.yml',
  'create.step2.body': 'Create a cordis.yml overlay that inserts the local plugin file into the Web composition; the path must be absolute.',
  'create.step3.title': '3 · Launch and iterate',
  'create.step3.body': 'Launch the Web UI with the overlay; pair it with the HMR plugin to iterate on plugin source without restarting.',
  'create.copyModule': 'Copy module template',
  'create.copyOverlay': 'Copy overlay template',
  'create.copyLaunch': 'Copy launch command',
} satisfies Record<PluginMarketKey, string>
