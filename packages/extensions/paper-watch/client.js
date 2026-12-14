/**
 * Paper watch — browser half.
 *
 * Registers a right-Sidebar page type ("论文监测") with a guide entry, and its
 * body: a keyword search over the papers the Host has indexed, the list of
 * updates it recorded, and the reader's own list of monitored sites.
 *
 * Three views share one panel, in a fixed header / scrolling body layout:
 *  - updates: what the watch recorded for the monitored sources;
 *  - results: keyword matches over everything indexed;
 *  - sources: add and remove monitored sites, stored by the Host.
 *
 * Everything is read from the Host over document-relative JSON routes served by
 * the same web server, so the panel works in the served Web page and in the
 * Desktop window (whose protocol handler forwards unknown paths to its Host).
 *
 * No Harness Client package is imported as a module; React comes from the browser
 * module table.
 */

window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-paper-watch',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** This plugin's identity: package name, panel id, and locale namespace. */
    const ID = '@deepseek-ai/dsh-paper-watch'
    const NS = 'paperWatch'

    /** Copy for the two shipped languages; the locale service falls back to English. */
    const zh = {
      'type.title': '论文监测',
      'status.loading': '正在读取监测状态…',
      'status.error': '读取失败',
      'status.lastCheck': '上次扫描',
      'status.nextCheck': '下次',
      'status.never': '暂无',
      'status.indexed': '已索引',
      'status.updates': '条更新',
      'status.papers': '篇',
      'status.sources': '个来源',
      'status.scanning': '正在扫描 {done}/{total} 个卷…',
      'status.scanningStart': '正在扫描…',
      'status.volumesTotal': '站点共 {total} 个卷',
      'action.check': '立即扫描',
      'action.checking': '扫描中…',
      'action.search': '检索',
      'action.searching': '检索中…',
      'action.reload': '重试',
      'action.clear': '清空',
      'action.pdf': 'PDF',
      'pdf.mirror': '官方 PDF 地址无响应，已改用 jsDelivr 镜像打开。',
      'pdf.unreachable': 'PDF 的官方地址与镜像都无法连接，请检查网络后重试。',
      'action.abstract': '摘要',
      'action.less': '收起',
      'action.manage': '管理来源',
      'action.back': '返回',
      'action.add': '添加',
      'action.adding': '添加中…',
      'action.remove': '移除',
      'action.reset': '恢复默认来源',
      'search.placeholder': '关键词，例如 fairness LLM',
      'search.venuePlaceholder': '限定会议名称（可选），例如 ICML',
      'search.venueLabel': '会议筛选',
      'search.hint': '在全部 {count} 篇已索引论文中检索；每个词都要出现在标题、作者或摘要中。',
      'search.idleTitle': '输入关键词开始检索',
      'search.idleBody': '可以只填关键词，也可以用下面的会议筛选限定到某个 proceedings。',
      'tab.watch': '监测',
      'tab.search': '检索',
      'tab.pending': '待归档',
      'archive.analyse': '归档分析',
      'archive.analysing': '分析中…',
      'archive.worth': '值得归档',
      'archive.notWorth': '不建议归档',
      'archive.maybe': '待定',
      'archive.confidence': '置信度',
      'archive.target': '建议子类',
      'archive.reasons': '理由',
      'archive.add': '加入待归档',
      'archive.added': '已在待归档',
      'archive.adding': '加入中…',
      'archive.remove': '移除',
      'archive.title': '待归档论文',
      'archive.empty': '待归档区还是空的。在监测或检索结果里点「归档分析」，值得归档的论文可以加入这里。',
      'archive.count': '{count} 条待归档',
      'archive.export': '导出 Markdown',
      'archive.exported': '已复制到剪贴板',
      'archive.offlineNote': '未配置模型，使用主题词打分',
      'archive.modelNote': '由 {model} 分析',
      'archive.failed': '分析失败',
      'action.send': '发给对话',
      'action.sending': '发送中…',
      'send.done': '已发送到当前会话',
      'send.noSession': '左侧没有打开的会话，请先选择一个对话。',
      'send.failed': '发送失败',
      'send.promptLead': '请分析这篇论文：概括核心贡献、方法与可借鉴之处。',
      'send.fieldTitle': '标题',
      'send.fieldAuthors': '作者',
      'send.fieldAbstract': '摘要',
      'send.fieldLink': '链接',
      'library.add': '加入文献库',
      'library.adding': '加入中…',
      'library.saved': '已加入文献库',
      'library.unavailable': '文献库服务不可用：paper-management 插件未装配。',
      'library.dupTitle': '文献库中已有同名论文',
      'library.dupSourceRef': '文献库中已有同来源记录',
      'library.existing': '已有',
      'library.stillAdd': '仍要添加',
      'library.dismiss': '忽略',
      'library.failed': '加入文献库失败',
      'pending.lead': '请为这篇论文制定复现归档方案。第一步（不可跳过）：全面查看并分析论文 PDF 原文，弄清算法原理、算例数据集与实验设置。第二步：制作详细的 Markdown 复现归档方案，内容包括算法分析、复现步骤、数据集获取或模拟方式、复现结果与论文（或原代码）结果的对比标准、目标归档子类别、计划产出的文件清单。第三步：把方案保存到当前工作区根目录 ArchReproPlan 文件夹（不存在则创建）下的指定方案文件。方案经审定后才会执行五步归档流程，本任务只产出方案文件，不要开始复现或归档。',
      'pending.fieldCategory': '归档子类别',
      'pending.fieldVerdict': '归档结论',
      'pending.planFile': '方案文件',
      'pending.planButton': '制定方案',
      'pending.viewPlan': '查看方案',
      'pending.planTitle': '复现归档方案',
      'pending.planMissing': '方案尚未生成。先点「制定方案」把任务发到对话，智能体分析 PDF 后会写入方案文件，再点「查看方案」读取。',
      'pending.planSave': '保存方案',
      'pending.planSaved': '方案已保存。内容有改动，之前的审定已撤销，需重新审定。',
      'pending.planClose': '收起',
      'pending.planEditLead': '请读取并修改当前工作区根目录 ArchReproPlan 文件夹下的指定方案文件，改完概述修改内容。我会在后续消息里说明具体修改要求。',
      'pending.planEditButton': '发给对话修改',
      'pending.planEditSent': '方案修改任务已发送到当前会话',
      'pending.approve': '审定通过',
      'pending.approved': '已审定',
      'pending.approveDone': '方案已审定，可以发送执行。',
      'pending.executeLead': '复现归档方案已审定。请严格按方案文件执行以下五步归档流程：',
      'pending.executeButton': '发送执行',
      'pending.executeSent': '执行任务已发送到当前会话',
      'pending.noWorkspace': '未找到当前会话的工作区路径，无法定位 ArchReproPlan 文件夹。',
      'pending.stepReproduce': '第一步：使用 algorithm-reproducibility-test 技能，按论文中的算例数据集复现算法，对比复现结果与论文（或原代码）的结果是否一致。',
      'pending.stepDevelop': '第二步：使用 uqmlib-developer 技能，把复现算法整理为 uqmrlib 标准结构——算法实现、测试文件、使用示例、算法说明文档。',
      'pending.stepHeaders': '第三步：使用 uqmrlib-auto-header-docs 技能，为新增的 Python 文件添加或更新版权头注释。',
      'pending.stepReview': '第四步：使用 uqmlib-codereview 技能，按 uqmrlib 开发规范审查算法实现、测试文件、使用示例与算法说明文档，并修正发现的问题。',
      'pending.stepArchive': '第五步：使用 uqmlib-code-archiver 技能，按上面的归档子类别路径，把代码归档进当前工作区打开的 uqmrlib 项目。',
      'pending.sent': '方案制定任务已发送到当前会话',
      'search.empty': '在 {count} 篇论文里没有匹配「{query}」的结果。',
      'search.resultCount': '匹配 {total} 篇',
      'search.shown': '显示 {shown} 篇',
      'search.noneIndexed': '索引还是空的，等第一次扫描完成。',
      'updates.empty': '还没有检测到新论文',
      'updates.emptyBody': '检索覆盖全部 {count} 篇已索引论文；这里只显示基线之后新增的论文，目前还没有新增。',
      'updates.emptyBeforeBaseline': '第一次扫描后会开始记录更新。',
      'check.baseline': '已建立基线，之后只报告新增。',
      'check.done': '扫描完成：新增 {papers} 篇。',
      'check.none': '扫描完成，没有新增。',
      'check.failed': '扫描失败',
      'sources.title': '监测来源',
      'sources.addTitle': '添加来源',
      'sources.hint': '添加 RSS/Atom 订阅源（kind=feed），或按链接列表抓取任意页面（kind=listing，需填写链接匹配正则）；PMLR 版式用 kind=pmlr。',
      'sources.empty': '还没有任何来源。',
      'sources.managed': '当前使用面板里自定义的来源列表。',
      'sources.configured': '当前使用插件配置里的来源。',
      'sources.kind': '类型',
      'sources.id': '标识',
      'sources.idHint': '留空自动生成',
      'sources.url': '地址',
      'sources.urlHint': 'https://example.org/feed.xml',
      'sources.titleField': '名称',
      'sources.titleHint': '可选，便于识别',
      'sources.hrefPattern': '链接正则',
      'sources.hrefPatternHint': '/papers/[^/]+\\.html$',
      'sources.keywords': '关键词',
      'sources.keywordsHint': '可选，逗号分隔；只影响新增提醒',
      'sources.added': '已添加：{ids}',
      'sources.addFailed': '添加失败',
      'sources.removeFailed': '移除失败',
      'sources.resetDone': '已恢复默认来源。',
      'sources.items': '{count} 条',
      'error.auth': '浏览器会话未通过 Host 校验，请刷新页面后重试。',
      'error.partial': '部分请求失败：',
      'agent.busy': '智能体正在使用论文监测（{tool}）…',
      'a11y.list': '论文列表',
      'a11y.search': '关键词检索',
      'a11y.tabs': '监测与检索',
    }
    const en = {
      'type.title': 'Paper watch',
      'status.loading': 'Reading watch state…',
      'status.error': 'Read failed',
      'status.lastCheck': 'Last scan',
      'status.nextCheck': 'Next',
      'status.never': 'never',
      'status.indexed': 'Indexed',
      'status.updates': 'updates',
      'status.papers': 'papers',
      'status.sources': 'sources',
      'status.scanning': 'Scanning volume {done}/{total}…',
      'status.scanningStart': 'Scanning…',
      'status.volumesTotal': '{total} volumes on the site',
      'action.check': 'Scan now',
      'action.checking': 'Scanning…',
      'action.search': 'Search',
      'action.searching': 'Searching…',
      'action.reload': 'Retry',
      'action.clear': 'Clear',
      'action.pdf': 'PDF',
      'pdf.mirror': 'The official PDF address did not respond; opened the jsDelivr mirror instead.',
      'pdf.unreachable': 'Neither the official PDF address nor its mirror answered; check the network and retry.',
      'action.abstract': 'Abstract',
      'action.less': 'Less',
      'action.manage': 'Sources',
      'action.back': 'Back',
      'action.add': 'Add',
      'action.adding': 'Adding…',
      'action.remove': 'Remove',
      'action.reset': 'Reset to configured',
      'search.placeholder': 'Keywords, e.g. fairness LLM',
      'search.venuePlaceholder': 'Venue name (optional), e.g. ICML',
      'search.venueLabel': 'Venue filter',
      'search.hint': 'Searches all {count} indexed papers; every word must appear in the title, authors, or abstract.',
      'search.idleTitle': 'Type keywords to search',
      'search.idleBody': 'Keywords alone work, and the venue filter below narrows to one proceedings.',
      'tab.watch': 'Watch',
      'tab.search': 'Search',
      'tab.pending': 'Archive',
      'archive.analyse': 'Analyse',
      'archive.analysing': 'Analysing…',
      'archive.worth': 'Worth archiving',
      'archive.notWorth': 'Not recommended',
      'archive.maybe': 'Undecided',
      'archive.confidence': 'Confidence',
      'archive.target': 'Suggested category',
      'archive.reasons': 'Reasons',
      'archive.add': 'Add to pending',
      'archive.added': 'Already pending',
      'archive.adding': 'Adding…',
      'archive.remove': 'Remove',
      'archive.title': 'Pending archive',
      'archive.empty': 'Nothing pending yet. Use "Analyse" on a paper in the watch or search list; papers worth archiving can be queued here.',
      'archive.count': '{count} pending',
      'archive.export': 'Export Markdown',
      'archive.exported': 'Copied to clipboard',
      'archive.offlineNote': 'no model configured; scored by topic keywords',
      'archive.modelNote': 'analysed by {model}',
      'archive.failed': 'Analysis failed',
      'action.send': 'Send to chat',
      'action.sending': 'Sending…',
      'send.done': 'Sent to the current conversation',
      'send.noSession': 'No open conversation on the left — select a session first.',
      'send.failed': 'Send failed',
      'send.promptLead': 'Analyse this paper: summarise its core contribution, methods, and what is worth borrowing.',
      'send.fieldTitle': 'Title',
      'send.fieldAuthors': 'Authors',
      'send.fieldAbstract': 'Abstract',
      'send.fieldLink': 'Link',
      'library.add': 'Add to library',
      'library.adding': 'Adding…',
      'library.saved': 'Added to the library',
      'library.unavailable': 'The library service is unavailable: the paper-management plugin is not assembled.',
      'library.dupTitle': 'A paper with the same title is already in the library',
      'library.dupSourceRef': 'A record from the same source is already in the library',
      'library.existing': 'Existing:',
      'library.stillAdd': 'Add anyway',
      'library.dismiss': 'Dismiss',
      'library.failed': 'Failed to add to the library',
      'pending.lead': 'Draft a reproduction-and-archive plan for this paper. Step 1 (must not be skipped): read and analyse the paper PDF in full — the algorithm, its evaluation datasets, and the experimental setup. Step 2: write a detailed Markdown plan covering the algorithm analysis, the reproduction steps, how to obtain or simulate the datasets, the comparison standard against the paper (or the original code) results, the target archive sub-category, and the files to produce. Step 3: save the plan as the named file under the ArchReproPlan folder at the workspace root (create the folder when absent). The five-step archive flow runs only after the plan is approved; this task only produces the plan file, so do not start reproducing or archiving.',
      'pending.fieldCategory': 'Archive sub-category',
      'pending.fieldVerdict': 'Archive verdict',
      'pending.planFile': 'Plan file',
      'pending.planButton': 'Draft plan',
      'pending.viewPlan': 'View plan',
      'pending.planTitle': 'Reproduction and archive plan',
      'pending.planMissing': 'No plan yet. Press "Draft plan" to send the task into the conversation; the agent writes the plan file after analysing the PDF, then press "View plan" to read it.',
      'pending.planSave': 'Save plan',
      'pending.planSaved': 'Plan saved. The content changed, so a previous approval was cleared — approve again before executing.',
      'pending.planClose': 'Collapse',
      'pending.planEditLead': 'Read and revise the named plan file under the ArchReproPlan folder at the workspace root, then summarise what you changed. I will state the concrete revision requests in follow-up messages.',
      'pending.planEditButton': 'Send to chat for edits',
      'pending.planEditSent': 'Plan revision task sent to the current conversation',
      'pending.approve': 'Approve plan',
      'pending.approved': 'Approved',
      'pending.approveDone': 'Plan approved — ready to send the execution task.',
      'pending.executeLead': 'The reproduction-and-archive plan is approved. Follow the plan file strictly through these five steps:',
      'pending.executeButton': 'Send execution',
      'pending.executeSent': 'Execution task sent to the current conversation',
      'pending.noWorkspace': 'No workspace path on the current session — cannot locate the ArchReproPlan folder.',
      'pending.stepReproduce': 'Step 1 — use the algorithm-reproducibility-test skill: reproduce the algorithm on the paper datasets and check whether the reproduced results match the paper (or the original code).',
      'pending.stepDevelop': 'Step 2 — use the uqmlib-developer skill: shape the reproduction into the uqmrlib standard layout — implementation, tests, usage example, and algorithm documentation.',
      'pending.stepHeaders': 'Step 3 — use the uqmrlib-auto-header-docs skill: add or update the copyright header comment on every new Python file.',
      'pending.stepReview': 'Step 4 — use the uqmrlib-codereview skill: review the implementation, tests, usage example, and algorithm documentation against the uqmrlib standards, and fix what it flags.',
      'pending.stepArchive': 'Step 5 — use the uqmlib-code-archiver skill: file the code into the uqmrlib project open as the current workspace, under the archive sub-category path above.',
      'pending.sent': 'Plan task sent to the current conversation',
      'search.empty': 'No paper matches "{query}" among {count}.',
      'search.resultCount': '{total} match',
      'search.shown': 'showing {shown}',
      'search.noneIndexed': 'The index is empty; wait for the first scan.',
      'updates.empty': 'No new papers detected yet',
      'updates.emptyBody': 'Search covers all {count} indexed papers; this list shows only papers added since the baseline, and there are none yet.',
      'updates.emptyBeforeBaseline': 'Updates start being recorded after the first scan.',
      'check.baseline': 'Baseline recorded; only new papers are reported from now on.',
      'check.done': 'Scan finished: {papers} new paper(s).',
      'check.none': 'Scan finished; nothing new.',
      'check.failed': 'Scan failed',
      'sources.title': 'Monitored sources',
      'sources.addTitle': 'Add a source',
      'sources.hint': 'Add an RSS/Atom feed (kind=feed), or scrape any link listing (kind=listing, needs a link pattern); use kind=pmlr for the PMLR layout.',
      'sources.empty': 'No sources yet.',
      'sources.managed': 'Using the source list managed here.',
      'sources.configured': 'Using the sources from the plugin configuration.',
      'sources.kind': 'Kind',
      'sources.id': 'Id',
      'sources.idHint': 'Blank generates one',
      'sources.url': 'URL',
      'sources.urlHint': 'https://example.org/feed.xml',
      'sources.titleField': 'Name',
      'sources.titleHint': 'Optional label',
      'sources.hrefPattern': 'Link pattern',
      'sources.hrefPatternHint': '/papers/[^/]+\\.html$',
      'sources.keywords': 'Keywords',
      'sources.keywordsHint': 'Optional, comma separated; affects alerts only',
      'sources.added': 'Added: {ids}',
      'sources.addFailed': 'Add failed',
      'sources.removeFailed': 'Remove failed',
      'sources.resetDone': 'Restored the configured sources.',
      'sources.items': '{count} items',
      'error.auth': 'The browser session did not pass the Host check; reload the page and try again.',
      'error.partial': 'Some requests failed: ',
      'agent.busy': 'An agent is using paper watch ({tool})…',
      'a11y.list': 'Papers',
      'a11y.search': 'Keyword search',
      'a11y.tabs': 'Watch and search',
    }

    /**
     * Page styles, in two layers.
     *
     * The base rules set structure and theme-token colours only, so the panel
     * inherits light and dark themes without a second stylesheet. The block marked
     * POLISH adds the visual finish borrowed from shipped pages: card tiles for
     * leading glyphs, a small-caps metadata line, layered surfaces for the tab bar,
     * numbered chips, and the file-card radius progression (`docs/ui-radius.md`
     * in the theme package: cards `lg`, controls `md`, chips `xl`).
     */
    const CSS = `
/* ---------- structure ---------- */
.pw-page { display: flex; flex-direction: column; height: 100%; min-height: 0; box-sizing: border-box; color: var(--dsw-alias-label-primary); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5; }
.pw-head { flex: 0 0 auto; display: flex; flex-direction: column; gap: 10px; padding: 12px 14px 10px; }
.pw-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pw-title { flex: 1 1 auto; min-width: 0; font-size: 15px; line-height: 22px; font-weight: 600; letter-spacing: -0.01em; }
.pw-tabs { display: flex; gap: 2px; padding: 3px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); }
.pw-tab { flex: 1 1 0; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 5px 8px; font: inherit; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: var(--dsw-radius-md); cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pw-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pw-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); box-shadow: var(--dsw-elevation-soft, 0 1px 2px rgba(0, 0, 0, 0.08)); font-weight: 500; }
.pw-tab svg { width: 13px; height: 13px; flex: none; }
.pw-tab-count { color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; font-weight: 400; }
.pw-tab[aria-selected='true'] .pw-tab-count { color: var(--dsw-alias-label-secondary); }
.pw-scanbar { display: flex; align-items: center; gap: 10px; }
.pw-icon-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 6px; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: var(--dsw-radius-md); cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
.pw-icon-btn svg { width: 15px; height: 15px; }
@media (hover: hover) { .pw-icon-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pw-icon-btn:disabled { opacity: .45; cursor: default; }
.pw-btn { flex: none; display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 12px; line-height: 24px; padding: 0 11px; color: var(--dsw-alias-label-primary); background: transparent; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); cursor: pointer; white-space: nowrap; transition: background-color 120ms ease; }
@media (hover: hover) { .pw-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.pw-btn:disabled { opacity: .45; cursor: default; }
.pw-btn svg { width: 13px; height: 13px; flex: none; }
.pw-btn-primary { color: var(--dsw-alias-label-on-color); background: var(--dsw-alias-button-primary-fill); border-color: transparent; font-weight: 500; }
@media (hover: hover) { .pw-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-button-primary-fill)); } }
.pw-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.pw-status { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.pw-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.pw-note { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pw-scan { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pw-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 4px 14px 16px; scrollbar-gutter: stable; overscroll-behavior: contain; }
.pw-search { display: flex; flex-direction: column; gap: 7px; }
.pw-field { display: flex; align-items: center; gap: 4px; box-sizing: border-box; height: 32px; padding: 0 4px 0 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); transition: border-color 120ms ease; }
.pw-field:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.pw-input { flex: 1 1 auto; min-width: 0; padding: 0; color: var(--dsw-alias-label-primary); font: inherit; background: transparent; border: none; outline: none; }
.pw-input::placeholder { color: var(--dsw-alias-label-dimmed); }
.pw-input::-webkit-search-cancel-button { display: none; }
.pw-select { box-sizing: border-box; height: 32px; padding: 0 6px; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; background: transparent; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); }
.pw-list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.pw-card { box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; padding: 10px; background: var(--dsw-alias-card-fill); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); transition: background-color 120ms ease, border-color 120ms ease; }
@media (hover: hover) { .pw-card:hover { background: var(--dsw-alias-card-fill-hover); border-color: var(--dsw-alias-border-l2); } }
.pw-chip-row { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 6px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.pw-chip { padding: 0 6px; line-height: 16px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xl); font-variant-numeric: tabular-nums; }
.pw-chip-new { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-state-business-tertiary); }
.pw-title-link { color: var(--dsw-alias-link); font-weight: 500; text-decoration: none; overflow-wrap: anywhere; }
@media (hover: hover) { .pw-title-link:hover { text-decoration: underline; } }
.pw-title-text { color: var(--dsw-alias-label-primary); font-weight: 500; overflow-wrap: anywhere; }
.pw-authors { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; }
.pw-abstract { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.pw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 2px; }
.pw-link-btn { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px 2px 7px; font: inherit; font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-secondary); background: transparent; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); cursor: pointer; text-decoration: none; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pw-link-btn:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pw-link-btn svg { width: 12px; height: 12px; flex: none; }
.pw-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 40px 12px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pw-empty-title { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; }
.pw-empty-glyph { display: grid; place-items: center; width: 44px; height: 44px; margin-bottom: 2px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-card-tile-fill); color: var(--dsw-alias-label-tertiary); }
.pw-empty-glyph svg { width: 20px; height: 20px; }
.pw-src-card { box-sizing: border-box; display: flex; flex-direction: column; gap: 5px; padding: 10px; background: var(--dsw-alias-card-fill); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); }
.pw-src-head { display: flex; align-items: flex-start; gap: 8px; }
.pw-src-name { flex: 1 1 auto; min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.pw-src-url { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
.pw-form { display: flex; flex-direction: column; gap: 9px; padding: 12px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); }
.pw-form-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 500; }
.pw-form-row { display: flex; flex-direction: column; gap: 4px; }
.pw-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.pw-form input, .pw-form select { box-sizing: border-box; height: 30px; padding: 0 8px; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); }
.pw-form input::placeholder { color: var(--dsw-alias-label-dimmed); }
.pw-form-actions { display: flex; align-items: center; gap: 8px; }
.pw-spin { display: inline-block; width: 12px; height: 12px; border: 1.5px solid var(--dsw-alias-border-l2); border-top-color: currentColor; border-radius: 50%; animation: pw-spin .7s linear infinite; }
@keyframes pw-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pw-spin { animation-duration: 2.4s; } }
@media (pointer: coarse) { .pw-input, .pw-form input, .pw-form select { font-size: 16px; } }

/* ---------- polish ---------- */
/* A leading tile, as the shipped schedule card and file rows draw their glyph. */
.pw-tile { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-card-tile-fill); color: var(--dsw-alias-label-secondary); }
.pw-tile svg { width: 15px; height: 15px; }
/* Metadata reads as a quiet single line with dot separators, not a row of labels. */
.pw-meta > span + span::before { content: '·'; margin: 0 7px; color: var(--dsw-alias-label-dimmed); }
/* Progress gets its own inset strip so it never looks like a subtitle. */
.pw-scan { box-sizing: border-box; padding: 6px 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); }
.pw-scan-bar { position: relative; flex: 1 1 auto; height: 4px; overflow: hidden; background: var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xl); }
.pw-scan-fill { position: absolute; inset: 0 auto 0 0; background: var(--dsw-alias-state-business-primary); border-radius: inherit; transition: width 240ms ease; }
/* Notices carry a colour rail so a warning is distinguishable at a glance. */
.pw-notice { box-sizing: border-box; padding: 6px 9px; font-size: 12px; line-height: 18px; border-radius: var(--dsw-radius-md); border: 0.5px solid transparent; }
.pw-notice-note { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); }
.pw-notice-error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); border-color: var(--dsw-alias-state-error-secondary); }
/* The result count is a header for the list below it. */
.pw-list-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 2px 0 8px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.pw-list-head strong { color: var(--dsw-alias-label-primary); font-weight: 500; font-variant-numeric: tabular-nums; }
/* A card's venue chip is its anchor: brand terrier ink, no pill outline. */
.pw-chip-venue { color: var(--dsw-alias-label-secondary); border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Divisor between the card body and its controls. */
.pw-actions { padding-top: 6px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.pw-actions-flush { border-top: none; padding-top: 0; }
/* The archive verdict: a labelled block under the card, not another metadata row. */
.pw-archive { display: flex; flex-direction: column; gap: 6px; margin-top: 2px; padding: 8px 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); }
.pw-verdict-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.pw-verdict { font-size: 12px; line-height: 18px; font-weight: 500; }
.pw-verdict-worth { color: var(--dsw-alias-state-business-primary); }
.pw-verdict-pass { color: var(--dsw-alias-label-tertiary); }
.pw-verdict-meta { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.pw-verdict-target { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
.pw-verdict-target code { padding: 1px 5px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
.pw-reasons { display: flex; flex-direction: column; gap: 2px; margin: 0; padding-left: 16px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.pw-reasons li { overflow-wrap: anywhere; }
.pw-stack { display: flex; flex-direction: column; gap: 8px; }
/* Loading placeholders: blocks in the skeleton token, so both themes read them. */
.pw-skeleton { background: var(--dsw-alias-bg-skeleton); border-radius: var(--dsw-radius-md); animation: pw-pulse 1.4s ease-in-out infinite; }
.pw-skeleton-title { display: block; width: 40%; height: 16px; }
.pw-skeleton-line { height: 12px; width: 66%; }
.pw-skeleton-card { height: 74px; border-radius: var(--dsw-radius-lg); }
@keyframes pw-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
@media (prefers-reduced-motion: reduce) { .pw-skeleton { animation: none; } }
`

    /** Insert the style element once per page. */
    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.querySelector(`style[data-plugin-css="${ID}"]`) !== null) return
      const tag = document.createElement('style')
      tag.dataset.plugin = ID
      tag.dataset.pluginCss = ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /** Insert the style element once per page. */
    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.querySelector(`style[data-plugin-css="${ID}"]`) !== null) return
      const tag = document.createElement('style')
      tag.dataset.plugin = ID
      tag.dataset.pluginCss = ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /** Inline glyphs, drawn at 15/12 px from `currentColor`. */
    function IconRefresh() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }),
        h('path', { d: 'M13.2 2.4v2.9H10.3', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
    }
    function IconSliders() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M2.5 5h3.2M8.6 5h4.9M2.5 11h4.4M9.8 11h3.7', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
        h('circle', { cx: 7.1, cy: 5, r: 1.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
        h('circle', { cx: 8.3, cy: 11, r: 1.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }))
    }
    function IconBack() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M9.8 3.4 5.2 8l4.6 4.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
    }
    function IconDownload() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M8 2.6v7.2M5.2 7.2 8 10l2.8-2.8', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M3.4 11.6v1.2a.8.8 0 0 0 .8.8h7.6a.8.8 0 0 0 .8-.8v-1.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))
    }
    function IconExternal() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M9.6 3.2h3.2v3.2M12.8 3.2 7.9 8.1', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M11.6 9.4v2.6a.8.8 0 0 1-.8.8H4a.8.8 0 0 1-.8-.8V5.2a.8.8 0 0 1 .8-.8h2.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))
    }
    function IconPlus() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M8 3.4v9.2M3.4 8h9.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }))
    }
    function IconBell() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', {
          d: 'M8 2.2a3.6 3.6 0 0 0-3.6 3.6v2.5L3.2 11.2h9.6l-1.2-2.9V5.8A3.6 3.6 0 0 0 8 2.2Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round',
        }),
        h('path', { d: 'M6.5 12.9a1.6 1.6 0 0 0 3 0', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))
    }
    function IconSearch() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('circle', { cx: 7.1, cy: 7.1, r: 3.6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }),
        h('path', { d: 'M9.8 9.8 13.4 13.4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))
    }
    function IconArchive() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', {
          d: 'M2.2 5.2h11.6v7.4a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1V5.2Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round',
        }),
        h('path', { d: 'M2.8 2.2h10.4v3H2.8z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.2 8.4h3.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }))
    }
    function IconSpark() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M8 2.4l1.3 3.3 3.3 1.3-3.3 1.3L8 11.6 6.7 8.3 3.4 7l3.3-1.3L8 2.4Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
        h('path', { d: 'M12.2 11.2l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6.6-1.5Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linejoin': 'round' }))
    }

    /**
     * The document-relative route for one suffix.
     *
     * Relative, not absolute: the served Web page may be mounted under a path
     * prefix, and the Desktop window runs on `dsh-app://app/`, whose protocol
     * handler forwards unknown paths to its owned Host together with the
     * authentication cookie.
     * @param suffix - route suffix such as 'state.json'.
     * @returns the URL to fetch.
     */
    function routeUrl(suffix) {
      return `paper-watch/${suffix}`
    }

    /**
     * One request, with its HTTP status attached to a failure.
     * @param url - route.
     * @param init - fetch options.
     * @returns the parsed JSON body.
     */
    async function requestJson(url, init = {}) {
      const response = await fetch(url, { cache: 'no-store', headers: { accept: 'application/json', ...init.headers }, ...init })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        const error = new Error(typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`)
        error.status = response.status
        throw error
      }
      return payload
    }

    /** Read the Host's recorded state. */
    const readState = () => requestJson(routeUrl('state.json'))

    /** Ask the Host to sweep every source now. */
    const checkNow = () => requestJson(routeUrl('refresh'), { method: 'POST' })

    /**
     * Run one keyword search on the Host.
     * @param query - keywords.
     * @param sourceId - optional source filter.
     * @param venue - optional container-label substring, such as "ICML".
     * @returns `{ total, indexed, items }`.
     */
    const runSearch = (query, sourceId, venue) => {
      const params = new URLSearchParams({ q: query, limit: '50' })
      if (typeof sourceId === 'string' && sourceId.length > 0) params.set('source', sourceId)
      if (typeof venue === 'string' && venue.trim().length > 0) params.set('container', venue.trim())
      return requestJson(`${routeUrl('search')}?${params.toString()}`)
    }

    /** Read the effective source list and the raw entries behind it. */
    const readSources = () => requestJson(routeUrl('sources'))

    /** Read the library taxonomy the archive analysis files papers under. */
    const readTaxonomy = () => requestJson(routeUrl('archive/taxonomy'))

    /**
     * Ask the Host to judge one paper for archiving.
     * @param key - indexed paper key.
     * @returns `{ key, title, verdict, note, route }`.
     */
    const analyseArchive = (key) => requestJson(routeUrl('archive/analyse'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    })

    /** Read the pending-archive queue. */
    const readPending = () => requestJson(routeUrl('archive/pending'))

    /**
     * Queue one paper; the Host re-runs the analysis, so the stored reason matches
     * the stored category.
     * @param key - indexed paper key.
     * @param category - optional category override.
     */
    /**
     * Queue one paper.
     *
     * The verdict is sent back so the Host stores exactly what the reader approved:
     * without it the Host would call the model again, which takes seconds and could
     * reach a different conclusion than the one on screen.
     * @param key - the canonical index key.
     * @param category - the category being filed under.
     * @param verdict - the verdict the panel displayed.
     * @param note - the analysis note, if any.
     */
    const addPending = (key, category, verdict, note) => requestJson(routeUrl('archive/pending'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        key,
        ...category === undefined ? {} : { category },
        ...verdict === undefined ? {} : { verdict },
        ...typeof note === 'string' ? { note } : {},
      }),
    })

    /** Drop one entry from the queue. */
    const dropPending = (key) => requestJson(routeUrl('archive/pending'), {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    })

    /**
     * Read one pending entry's ArchReproPlan file.
     * @param cwd - the current session's workspace root.
     * @param key - the pending entry key.
     * @returns `{ exists, fileName, content, approvedAt }`.
     */
    const readPlan = (cwd, key) => {
      const params = new URLSearchParams({ cwd, key })
      return requestJson(`${routeUrl('archive/plan')}?${params.toString()}`)
    }

    /**
     * Save the user's edited plan text; the Host clears a stale approval.
     * @param cwd - the current session's workspace root.
     * @param key - the pending entry key.
     * @param content - the plan Markdown.
     * @returns `{ ok, fileName, approved }`.
     */
    const savePlan = (cwd, key, content) => requestJson(routeUrl('archive/plan'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cwd, key, content }),
    })

    /**
     * Stamp or clear one entry's plan approval.
     * @param key - the pending entry key.
     * @param approved - true to stamp, false to clear.
     * @returns `{ ok, planApprovedAt }`.
     */
    const approvePlan = (key, approved) => requestJson(routeUrl('archive/pending/approve'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, approved }),
    })

    /** Read the queue rendered as Markdown. */
    const exportPending = () => requestJson(`${routeUrl('archive/export')}?format=json`)

    /**
     * Replace the source list.
     * @param entries - raw entries.
     * @returns the Host's answer.
     */
    const writeSources = (entries) => requestJson(routeUrl('sources'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: entries }),
    })

    /** Drop the panel-managed list and fall back to the configured sources. */
    const resetSources = () => requestJson(routeUrl('sources'), { method: 'DELETE' })

    /**
     * Format a timestamp for the panel.
     * @param value - ISO string or null.
     * @param never - text used for a missing value.
     * @returns display text.
     */
    function when(value, never) {
      if (typeof value !== 'string' || value.length === 0) return never
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return never
      return date.toLocaleString(undefined, {
        year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
      })
    }

    /**
     * Fill a copy template.
     * @param template - text with `{name}` placeholders.
     * @param params - values by name.
     * @returns the filled text.
     */
    function fill(template, params) {
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /**
     * The CDN counterpart of a raw.githubusercontent.com address. PMLR's
     * 2026-generation volumes point their PDF control at that host, which some
     * networks cannot reach; jsDelivr serves the same repository file, so the
     * reader gets a working second route. Other address forms (older volumes
     * serve proceedings.mlr.press directly) have no transform.
     * @param url - the paper's PDF address from the index.
     * @returns the jsDelivr URL, or null when the address is not raw-style.
     */
    function mirrorPdfUrl(url) {
      const match = /^https:\/\/raw\.githubusercontent\.com\/([^/\s]+)\/([^/\s]+)\/([^/\s]+)\/(\S+)$/.exec(url)
      return match === null ? null : `https://cdn.jsdelivr.net/gh/${match[1]}/${match[2]}@${match[3]}/${match[4]}`
    }

    /**
     * A reachability check, not a download: HEAD with a short timeout so a
     * blocked or poisoned route fails fast instead of stranding the reader on
     * an error page.
     * @param url - the address to probe.
     * @returns whether the host answered successfully.
     */
    async function probePdf(url) {
      const controller = new AbortController()
      const timer = setTimeout(() => { controller.abort() }, 3000)
      try {
        const response = await fetch(url, { method: 'HEAD', signal: controller.signal })
        return response.ok
      } catch {
        return false
      } finally {
        clearTimeout(timer)
      }
    }

    /**
     * Open a paper PDF in a new tab: the official address first, and when it
     * does not answer, the jsDelivr mirror of a raw-style address.
     * @param url - the paper's PDF address from the index.
     * @param t - the locale dictionary.
     * @param report - receives the fallback explanation when one fires.
     */
    async function openPdfWithMirror(url, t, report) {
      const mirror = mirrorPdfUrl(url)
      if (await probePdf(url)) {
        window.open(url, '_blank', 'noopener')
        return
      }
      if (mirror !== null && await probePdf(mirror)) {
        report(t('pdf.mirror'))
        window.open(mirror, '_blank', 'noopener')
        return
      }
      report(t('pdf.unreachable'))
    }

    /**
     * One paper card, shared by the update list and the search results.
     * @param props - the record, copy, expansion state, and the archive controls.
     * @returns the card element.
     */
    function PaperCard({ paper, t, expanded, onToggle, archive, onAnalyse, onAddArchive, sending, onSend, pdfBusy, onOpenPdf, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const href = typeof paper.url === 'string' && paper.url.length > 0 ? paper.url : null
      const pdf = typeof paper.pdf === 'string' && paper.pdf.length > 0 ? paper.pdf : null
      const container = typeof paper.container === 'string' && paper.container.length > 0 ? paper.container : null
      const date = paper.publishedAt ?? when(paper.at, '')
      const pages = typeof paper.pages === 'string' && paper.pages.length > 0 ? paper.pages : null
      const abstract = typeof paper.abstract === 'string' ? paper.abstract : ''
      const key = String(paper.key ?? paper.id ?? paper.title)
      const dupEntry = libDup === undefined || libDup === null ? null : libDup[key]
      return h('li', { className: 'pw-card' },
        h('div', { className: 'pw-chip-row' },
          container === null ? null : h('span', { className: 'pw-chip pw-chip-venue', title: container }, container),
          typeof date === 'string' && date.length > 0 ? h('span', null, date) : null,
          pages === null ? null : h('span', null, `pp. ${pages}`),
          typeof paper.sourceTitle === 'string' && paper.sourceTitle.length > 0
            ? h('span', null, paper.sourceTitle)
            : null,
        ),
        href === null
          ? h('span', { className: 'pw-title-text' }, paper.title)
          : h('a', { className: 'pw-title-link', href, target: '_blank', rel: 'noreferrer' }, paper.title),
        typeof paper.authors === 'string' && paper.authors.length > 0
          ? h('div', { className: 'pw-authors' }, paper.authors)
          : null,
        expanded && abstract.length > 0 ? h('div', { className: 'pw-abstract' }, abstract) : null,
        (pdf !== null || abstract.length > 0 || onSend !== undefined || onSaveLibrary !== undefined)
          ? h('div', { className: 'pw-actions' },
            pdf === null ? null : h('button', {
              type: 'button',
              className: 'pw-link-btn',
              disabled: pdfBusy === true,
              title: t('action.pdf'),
              onClick: () => onOpenPdf(paper, key),
            }, pdfBusy === true
              ? h('span', { className: 'pw-spin', 'aria-hidden': true })
              : h(IconDownload),
              t('action.pdf')),
            abstract.length === 0
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                'aria-expanded': expanded ? 'true' : 'false',
                onClick: () => onToggle(key),
              }, expanded ? t('action.less') : t('action.abstract')),
            onAnalyse === undefined
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: archive?.phase === 'loading',
                onClick: () => onAnalyse(key),
              }, archive?.phase === 'loading'
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : h(IconSpark),
              archive?.phase === 'loading' ? t('archive.analysing') : t('archive.analyse')),
            onSend === undefined
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: sending === true,
                onClick: () => onSend(paper, key),
                title: t('action.send'),
              }, sending === true
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : h(IconChat),
              sending === true ? t('action.sending') : t('action.send')),
            onSaveLibrary === undefined
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: savingLib === true,
                onClick: () => onSaveLibrary(paper, key),
                title: t('library.add'),
              }, savingLib === true
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : h(IconLibrary),
              savingLib === true ? t('library.adding') : t('library.add')))
          : null,
        dupEntry === undefined || dupEntry === null
          ? null
          : h(LibraryDuplicate, {
            t, dup: dupEntry,
            onDismiss: () => onDismissDup(key),
            onForce: () => onForceSave(key),
          }),
        archive === undefined || archive === null ? null : h(ArchiveVerdict, {
          // `key` is React's own reserved prop and never reaches the component, so the
          // paper identity travels as `paperKey`. Passing it as `key` made every click
          // report an undefined paper, which the Host read as "not indexed".
          t, state: archive, paperKey: key, onAdd: onAddArchive,
        }))
    }

    /**
     * The verdict panel under one card.
     *
     * It shows the reasons first and the action second: the point of the feature is
     * that a human decides, so the button only appears once a verdict says the paper
     * is worth archiving.
     * @param props - copy, the per-paper archive state, and the add handler.
     * @returns the verdict element, or null while nothing has been asked for.
     */
    function ArchiveVerdict({ t, state, paperKey, onAdd }) {
      if (state.phase === 'idle') return null
      if (state.phase === 'loading') return null
      if (state.phase === 'error') {
        return h('div', { className: 'pw-archive' },
          h('div', { className: 'pw-notice pw-notice-error' }, `${t('archive.failed')}：${state.message}`))
      }
      const verdict = state.data.verdict
      const category = verdict.primary
      const tone = verdict.worthArchiving ? 'pw-verdict-worth' : 'pw-verdict-pass'
      const label = verdict.worthArchiving
        ? t('archive.worth')
        : (verdict.confidence >= 0.3 ? t('archive.maybe') : t('archive.notWorth'))
      return h('div', { className: 'pw-archive' },
        h('div', { className: 'pw-verdict-row' },
          h('span', { className: `pw-verdict ${tone}` }, label),
          h('span', { className: 'pw-verdict-meta' },
            `${t('archive.confidence')} ${verdict.confidence.toFixed(2)} · `,
            verdict.method === 'model' && state.data.route !== null
              ? fill(t('archive.modelNote'), { model: state.data.route.model })
              : t('archive.offlineNote'))),
        category === null
          ? null
          : h('div', { className: 'pw-verdict-target' },
            `${t('archive.target')}：`, h('code', null, category)),
        verdict.reasons.length === 0
          ? null
          : h('ul', { className: 'pw-reasons' },
            verdict.reasons.map((reason, index) => h('li', { key: index }, reason))),
        state.note === null
          ? null
          : h('div', { className: 'pw-status' }, state.note),
        verdict.worthArchiving && category !== null
          ? h('div', { className: 'pw-actions pw-actions-flush' },
            state.added === true
              ? h('span', { className: 'pw-status' }, t('archive.added'))
              : h('button', {
                type: 'button',
                className: 'pw-btn pw-btn-primary',
                disabled: state.adding === true,
                onClick: () => onAdd(paperKey, category, verdict, state.note, state.canonicalKey),
              }, state.adding === true
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : h(IconArchive),
              state.adding === true ? t('archive.adding') : t('archive.add')))
          : null)
    }

    /**
     * The duplicate notice under one card: the service's structured marker
     * rendered with an explicit still-add escape, so a repeat is a decision,
     * never a silent drop.
     * @param props - copy, the saved duplicate entry, and the two actions.
     * @returns the notice element.
     */
    function LibraryDuplicate({ t, dup, onDismiss, onForce }) {
      const result = dup.result ?? {}
      const reason = result.field === 'sourceRef' ? t('library.dupSourceRef') : t('library.dupTitle')
      const existing = result.existing ?? {}
      const existingTitle = typeof existing.title === 'string' ? existing.title : ''
      return h('div', { className: 'pw-archive' },
        h('div', { className: 'pw-notice pw-notice-note' },
          existingTitle.length > 0
            ? `${reason}：${t('library.existing')}《${existingTitle}》（id: ${String(existing.id ?? '')}）`
            : reason),
        h('div', { className: 'pw-actions pw-actions-flush' },
          h('button', { type: 'button', className: 'pw-btn', onClick: onForce },
            h(IconLibrary), t('library.stillAdd')),
          h('button', { type: 'button', className: 'pw-link-btn', onClick: onDismiss }, t('library.dismiss'))))
    }

    /**
     * Apply one Server-Sent-Events notice to the panel.
     *
     * The Host pushes small notices when agent tools run or when mutations
     * happen outside this panel. A notice names what to refetch; a search
     * notice carries the agent's results so the search tab can show them
     * without a refetch, and an agent notice toggles the activity line.
     * @param event - the parsed notice, or unparseable garbage.
     * @param actions - the panel's refetchers and setters.
     */
    function handleStreamEvent(event, actions) {
      if (event === null || typeof event !== 'object') return
      if (event.kind === 'state') actions.load()
      else if (event.kind === 'pending') actions.loadPending()
      else if (event.kind === 'search') {
        actions.setSearch({
          phase: 'ready', query: String(event.query ?? ''),
          payload: { total: event.total, indexed: event.indexed, items: Array.isArray(event.items) ? event.items : [] },
        })
        actions.setView('search')
      } else if (event.kind === 'agent') {
        actions.setAgentBusy(event.phase === 'start' ? String(event.tool ?? '') : null)
      }
    }

    /**
     * The panel body: status header, search, and the current view.
     * @param props - composed slot props; `t` is the locale-bound translate and
     *   `sessions` the sessions service.
     * @returns the page element.
     */
    function PaperWatchBody(props) {
      const t = props.t
      const [state, setState] = React.useState({ phase: 'loading' })
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [sourceId, setSourceId] = React.useState('')
      /** Venue substring filter, applied to each paper's container label. */
      const [venue, setVenue] = React.useState('')
      const [search, setSearch] = React.useState(null)
      const [view, setView] = React.useState('watch')
      const [sources, setSources] = React.useState({ phase: 'idle' })
      const [expanded, setExpanded] = React.useState({})
      /** Per-paper archive analysis, keyed by paper key. */
      const [archive, setArchive] = React.useState({})
      /** Per-paper send-to-chat in-flight flag, keyed by paper key. */
      const [sending, setSending] = React.useState({})
      /** Per-paper PDF open in-flight flag, keyed by paper key. */
      const [pdfBusy, setPdfBusy] = React.useState({})
      /** Per-paper library-save in-flight flag, keyed by paper key. */
      const [savingLib, setSavingLib] = React.useState({})
      /** Per-paper duplicate marker from the library service, keyed by paper key. */
      const [libDup, setLibDup] = React.useState({})
      /** The pending-archive queue: `{ phase, data }`. */
      const [pending, setPending] = React.useState({ phase: 'idle' })
      /** Tool name currently running in an agent call, or null. */
      const [agentBusy, setAgentBusy] = React.useState(null)
      const alive = React.useRef(true)
      const ticket = React.useRef(0)

      const load = React.useCallback(async () => {
        try {
          const data = await readState()
          if (alive.current) setState({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) {
            setState({ phase: 'error', message: String(error?.message ?? error), status: Number(error?.status ?? 0) })
          }
        }
      }, [])

      const loadSources = React.useCallback(async () => {
        setSources({ phase: 'loading' })
        try {
          const data = await readSources()
          if (alive.current) setSources({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) {
            setSources({ phase: 'error', message: String(error?.message ?? error), status: Number(error?.status ?? 0) })
          }
        }
      }, [])

      /** Read the pending-archive queue. */
      const loadPending = React.useCallback(async () => {
        setPending((previous) => (previous.phase === 'ready' ? previous : { phase: 'loading' }))
        try {
          const data = await readPending()
          if (alive.current) setPending({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) {
            setPending({ phase: 'error', message: String(error?.message ?? error), status: Number(error?.status ?? 0) })
          }
        }
      }, [])

      const scanning = state.phase === 'ready'
        && state.data.scan !== null && state.data.scan !== undefined

      // Mount effects, run once: install the stylesheet and mark this panel alive
      // for as long as it is mounted.
      React.useEffect(() => {
        ensureStyle()
        alive.current = true
        return () => { alive.current = false }
      }, [])

      // The Host pushes notices over Server-Sent Events: agent tool runs and
      // mutations made outside this panel. Heartbeats and reconnection are the
      // browser's EventSource behaviour; closing on unmount is ours.
      React.useEffect(() => {
        const stream = new EventSource(routeUrl('events'))
        stream.onmessage = (message) => {
          let event = null
          try { event = JSON.parse(message.data) } catch { return }
          handleStreamEvent(event, { load, loadPending, setSearch, setView, setAgentBusy })
        }
        return () => { stream.close() }
      }, [])

      // Polling, restarted when the cadence changes: a full PMLR sweep reads every
      // volume and runs for minutes, so it polls fast while one is in flight and
      // slowly when idle. Keeping it apart from the mount effect means a cadence
      // change never clears the liveness flag.
      React.useEffect(() => {
        void load()
        // The pending queue drives the Archive tab badge, so it is read on mount too.
        void loadPending()
        const timer = setInterval(() => { void load() }, scanning ? 2_000 : 60_000)
        return () => { clearInterval(timer) }
      }, [load, loadPending, scanning])
      const onCheck = React.useCallback(async () => {
        if (busy) return
        setBusy(true)
        setNotice(null)
        try {
          const data = await checkNow()
          if (!alive.current) return
          setState({ phase: 'ready', data })
          const papers = Number(data.sweep?.newPapers ?? 0)
          const established = Array.isArray(data.sweep?.sources)
            && data.sweep.sources.some((entry) => entry.baseline === true)
          setNotice(papers === 0 && established
            ? { tone: 'note', text: t('check.baseline') }
            : papers === 0
              ? { tone: 'note', text: t('check.none') }
              : { tone: 'note', text: fill(t('check.done'), { papers }) })
          void load()
        } catch (error) {
          if (!alive.current) return
          setNotice({
            tone: 'error',
            text: Number(error?.status ?? 0) === 401
              ? t('error.auth')
              : `${t('check.failed')}: ${String(error?.message ?? error)}`,
          })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [busy, load, t])

      const submitSearch = React.useCallback(async (text, filters) => {
        const trimmed = String(text ?? '').trim()
        if (trimmed.length === 0) {
          setSearch(null)
          return
        }
        const current = ticket.current + 1
        ticket.current = current
        setSearch({ phase: 'loading', query: trimmed })
        try {
          const payload = await runSearch(trimmed, filters ?? sourceId, venue)
          if (!alive.current || ticket.current !== current) return
          setSearch({ phase: 'ready', query: trimmed, payload })
        } catch (error) {
          if (!alive.current || ticket.current !== current) return
          setSearch({
            phase: 'error', query: trimmed,
            message: String(error?.message ?? error), status: Number(error?.status ?? 0),
          })
        }
      }, [sourceId, venue])

      const onClear = React.useCallback(() => {
        ticket.current += 1
        setQuery('')
        setVenue('')
        setSearch(null)
      }, [])

      const toggleAbstract = React.useCallback((key) => {
        setExpanded((previous) => ({ ...previous, [key]: previous[key] !== true }))
      }, [])

      const openSources = React.useCallback(() => {
        setView('sources')
        void loadSources()
      }, [loadSources])

      /**
       * Ask the Host to judge one paper.
       *
       * The verdict is kept per paper key, so analysing one card never clears
       * another's result.
       */
      const analysePaperNow = React.useCallback(async (key) => {
        setArchive((previous) => ({ ...previous, [key]: { phase: 'loading' } }))
        try {
          const data = await analyseArchive(key)
          if (!alive.current) return
          // Store the verdict under the card's key, but remember the canonical index
          // key the Host resolved: the update list names papers by event id, and only
          // the canonical key can be queued.
          setArchive((previous) => ({
            ...previous,
            [key]: { phase: 'ready', data, note: data.note ?? null, added: false, canonicalKey: data.key },
          }))
        } catch (error) {
          if (!alive.current) return
          setArchive((previous) => ({
            ...previous,
            [key]: { phase: 'error', message: String(error?.message ?? error) },
          }))
        }
      }, [])

      /** Queue the analysed paper, then refresh the pending count. */
      const addPaperToArchive = React.useCallback(async (key, category, verdict, note, canonicalKey) => {
        setArchive((previous) => ({ ...previous, [key]: { ...previous[key], adding: true } }))
        try {
          // The verdict and the canonical key arrive from the card that displayed them,
          // so this never depends on a state snapshot that a stale closure could hold.
          const canonical = canonicalKey ?? key
          await addPending(canonical, category, verdict, note)
          if (!alive.current) return
          setArchive((previous) => ({ ...previous, [key]: { ...previous[key], adding: false, added: true } }))
          void loadPending()
        } catch (error) {
          if (!alive.current) return
          setArchive((previous) => ({
            ...previous,
            [key]: { ...previous[key], adding: false, phase: 'error', message: String(error?.message ?? error) },
          }))
        }
      }, [loadPending])

      /**
       * Send one paper into the current conversation as a queued prompt.
       *
       * The sessions service arrives through props, so the click resolves the
       * active session at click time, not at mount time.
       * @param paper - the card record.
       * @param key - the card key.
       */
      const sendToConversation = React.useCallback(async (paper, key) => {
        if (sending[key] === true || props.sessions === undefined) return
        const lines = [t('send.promptLead'), `${t('send.fieldTitle')}：${paper.title}`]
        if (typeof paper.authors === 'string' && paper.authors.length > 0) lines.push(`${t('send.fieldAuthors')}：${paper.authors}`)
        if (typeof paper.abstract === 'string' && paper.abstract.length > 0) lines.push(`${t('send.fieldAbstract')}：${paper.abstract}`)
        const link = typeof paper.pdf === 'string' && paper.pdf.length > 0
          ? paper.pdf
          : (typeof paper.url === 'string' && paper.url.length > 0 ? paper.url : null)
        if (link !== null) lines.push(`${t('send.fieldLink')}：${link}`)
        const current = props.sessions.list.getSnapshot().current
        const actx = typeof current === 'string' && current.length > 0 ? props.sessions.scope(current) : undefined
        const conversation = actx === undefined || actx === null ? undefined : actx.get('conversation')
        if (conversation === undefined || conversation === null) {
          setNotice(t('send.noSession'))
          return
        }
        setSending((previous) => ({ ...previous, [key]: true }))
        try {
          await conversation.send(lines.join('\n'))
          if (alive.current) setNotice(t('send.done'))
        } catch (error) {
          if (alive.current) setNotice(`${t('send.failed')}：${String(error?.message ?? error)}`)
        } finally {
          if (alive.current) setSending((previous) => ({ ...previous, [key]: false }))
        }
      }, [t, sending])

      // The PDF control every card can reach: probe the official address, and
      // fall back to the CDN mirror when this network cannot reach it.
      const openPdf = React.useCallback(async (paper, key) => {
        const url = typeof paper.pdf === 'string' && paper.pdf.length > 0 ? paper.pdf : null
        if (url === null || pdfBusy[key] === true) return
        setPdfBusy((previous) => ({ ...previous, [key]: true }))
        try {
          await openPdfWithMirror(url, t, (text) => { if (alive.current) setNotice(text) })
        } finally {
          if (alive.current) setPdfBusy((previous) => ({ ...previous, [key]: false }))
        }
      }, [t, pdfBusy])

      /** Clear one card's duplicate notice without saving. */
      const dismissLibDup = React.useCallback((key) => {
        setLibDup((previous) => ({ ...previous, [key]: null }))
      }, [])

      /**
       * Save one paper into the paper-management library through the consumer
       * bridge. The three outcomes get distinct treatment: a success notice,
       * the service's structured duplicate marker (held on the card with an
       * explicit still-add escape), and a semantic line when the library
       * plugin is not assembled at all.
       * @param paper - the card or entry record.
       * @param key - the card or entry key; it also feeds the sourceRef, so a
       *   repeat click on the same card meets its own earlier save.
       * @param extras - `{ source, fields }` describing where the request came
       *   from; `fields` pre-fills library columns, as the pending tab does.
       * @param force - set by the still-add escape to skip the duplicate check.
       */
      const saveToLibrary = React.useCallback(async (paper, key, extras = {}, force = false) => {
        if (savingLib[key] === true) return
        const authors = typeof paper.authors === 'string' && paper.authors.length > 0
          ? paper.authors.split(/[,;，；]/).map((name) => name.trim()).filter((name) => name.length > 0)
          : []
        const link = typeof paper.url === 'string' && paper.url.length > 0
          ? paper.url
          : (typeof paper.pdf === 'string' ? paper.pdf : '')
        setSavingLib((previous) => ({ ...previous, [key]: true }))
        try {
          const result = await requestJson(routeUrl('library/save'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              force,
              paper: {
                title: typeof paper.title === 'string' ? paper.title : '',
                link,
                abstract: typeof paper.abstract === 'string' ? paper.abstract : '',
                authors,
                source: typeof extras.source === 'string' && extras.source.length > 0 ? extras.source : 'monitor',
                sourceRef: `watch:${key}`,
                ...(extras.fields ?? {}),
              },
            }),
          })
          if (!alive.current) return
          if (result.status === 'duplicated') {
            setLibDup((previous) => ({ ...previous, [key]: { result, paper, extras } }))
            return
          }
          setLibDup((previous) => ({ ...previous, [key]: null }))
          setNotice(t('library.saved'))
        } catch (error) {
          if (!alive.current) return
          if (Number(error?.status) === 503 || error?.message === 'library-unavailable') {
            setNotice(t('library.unavailable'))
            return
          }
          setNotice(`${t('library.failed')}：${String(error?.message ?? error)}`)
        } finally {
          if (alive.current) setSavingLib((previous) => ({ ...previous, [key]: false }))
        }
      }, [t, savingLib])

      /** The still-add escape: replay the held request with the force flag. */
      const forceSave = React.useCallback((key) => {
        const entry = libDup[key]
        if (entry === undefined || entry === null) return
        setLibDup((previous) => ({ ...previous, [key]: null }))
        void saveToLibrary(entry.paper, key, entry.extras, true)
      }, [libDup, saveToLibrary])

      /** The current session's conversation and workspace root, or the reason one is unavailable. */
      const openPendingChat = () => {
        const snapshot = props.sessions.list.getSnapshot()
        const current = snapshot.current
        const actx = typeof current === 'string' && current.length > 0 ? props.sessions.scope(current) : undefined
        const conversation = actx === undefined || actx === null ? undefined : actx.get('conversation')
        if (conversation === undefined || conversation === null) return { ok: false, message: t('send.noSession') }
        const byId = snapshot.byId
        const rawCwd = typeof current === 'string' && byId !== null && typeof byId === 'object'
          ? byId[current]?.cwd
          : undefined
        return {
          ok: true,
          conversation,
          cwd: typeof rawCwd === 'string' && rawCwd.length > 0 ? rawCwd : null,
        }
      }

      /** The plan file name the Host derives for one entry, or null when the answer lacks one. */
      const planFileOf = async (entry, cwd) => {
        const plan = await readPlan(cwd, entry.key)
        return typeof plan.fileName === 'string' && plan.fileName.length > 0 ? plan.fileName : null
      }

      /**
       * Resolve the conversation, workspace, and plan file name, then send the
       * lines the task builder returns. Every pending-entry task carries the
       * ArchReproPlan path: the plan-first task writes it, the revision and
       * execution tasks read it.
       * @param entry - the pending-archive entry.
       * @param buildLines - `(fileName) => string[]` for the task text.
       * @param sentMessage - copy for a successful send.
       * @returns `{ ok, message }` for the pending tab's inline notice.
       */
      const sendPendingTask = async (entry, buildLines, sentMessage) => {
        const chat = openPendingChat()
        if (chat.ok === false) return chat
        if (chat.cwd === null) return { ok: false, message: t('pending.noWorkspace') }
        let fileName
        try {
          fileName = await planFileOf(entry, chat.cwd)
        } catch (error) {
          return { ok: false, message: `${t('send.failed')}：${String(error?.message ?? error)}` }
        }
        if (fileName === null) return { ok: false, message: t('send.failed') }
        try {
          await chat.conversation.send(buildLines(fileName).join('\n'))
          return { ok: true, message: sentMessage }
        } catch (error) {
          return { ok: false, message: `${t('send.failed')}：${String(error?.message ?? error)}` }
        }
      }

      /** The paper facts every plan task repeats: title, authors, abstract, link, category, verdict. */
      const paperFacts = (entry) => {
        const lines = [`${t('send.fieldTitle')}：${entry.title}`]
        if (typeof entry.authors === 'string' && entry.authors.length > 0) lines.push(`${t('send.fieldAuthors')}：${entry.authors}`)
        if (typeof entry.abstract === 'string' && entry.abstract.length > 0) lines.push(`${t('send.fieldAbstract')}：${entry.abstract}`)
        const link = typeof entry.pdf === 'string' && entry.pdf.length > 0
          ? entry.pdf
          : (typeof entry.url === 'string' && entry.url.length > 0 ? entry.url : null)
        if (link !== null) lines.push(`${t('send.fieldLink')}：${link}`)
        if (typeof entry.category === 'string' && entry.category.length > 0) lines.push(`${t('pending.fieldCategory')}：${entry.category}`)
        const reasons = Array.isArray(entry.verdict?.reasons) ? entry.verdict.reasons : []
        if (reasons.length > 0) lines.push(`${t('pending.fieldVerdict')}：${reasons.join(' ')}`)
        return lines
      }

      /**
       * Send one pending entry as the plan-first task: read and analyse the
       * paper PDF in full, then write the Markdown plan into the workspace's
       * ArchReproPlan folder. The five-step flow is a separate task that the
       * panel only offers after the user approves the plan file.
       * @param entry - the pending-archive entry.
       * @returns `{ ok, message }`.
       */
      const sendPendingEntry = React.useCallback(async (entry) => {
        if (props.sessions === undefined) return { ok: false, message: t('send.noSession') }
        return sendPendingTask(entry, (fileName) => [
          t('pending.lead'),
          ...paperFacts(entry),
          `${t('pending.planFile')}：ArchReproPlan/${fileName}`,
        ], t('pending.sent'))
      }, [t, props.sessions])

      /**
       * Send the plan-revision task: the agent reads and revises the plan
       * file in the workspace; the user states the concrete requests in the
       * follow-up messages.
       * @param entry - the pending-archive entry.
       * @returns `{ ok, message }`.
       */
      const sendPlanEditTask = React.useCallback(async (entry) => {
        if (props.sessions === undefined) return { ok: false, message: t('send.noSession') }
        return sendPendingTask(entry, (fileName) => [
          t('pending.planEditLead'),
          `${t('send.fieldTitle')}：${entry.title}`,
          `${t('pending.planFile')}：ArchReproPlan/${fileName}`,
        ], t('pending.planEditSent'))
      }, [t, props.sessions])

      /**
       * Send the approved plan's five-step execution task. The panel offers
       * this only while the entry carries a plan approval.
       * @param entry - the pending-archive entry.
       * @returns `{ ok, message }`.
       */
      const sendExecuteTask = React.useCallback(async (entry) => {
        if (props.sessions === undefined) return { ok: false, message: t('send.noSession') }
        return sendPendingTask(entry, (fileName) => [
          t('pending.executeLead'),
          `${t('send.fieldTitle')}：${entry.title}`,
          ...(typeof entry.category === 'string' && entry.category.length > 0
            ? [`${t('pending.fieldCategory')}：${entry.category}`]
            : []),
          `${t('pending.planFile')}：ArchReproPlan/${fileName}`,
          t('pending.stepReproduce'), t('pending.stepDevelop'), t('pending.stepHeaders'), t('pending.stepReview'), t('pending.stepArchive'),
        ], t('pending.executeSent'))
      }, [t, props.sessions])

      // The two branches below return before the render body, and only after
      // every hook above has run: a return placed before the trailing hooks made
      // the ready render hang more hooks than the loading render did, which
      // React rejects as "rendered more hooks than during the previous render".
      if (state.phase === 'loading') {
        // Skeleton blocks read as "content is coming" instead of a bare sentence.
        return h('div', { className: 'pw-page' },
          h('div', { className: 'pw-head' },
            h('div', { className: 'pw-title-row' }, h('span', { className: 'pw-skeleton pw-skeleton-title' })),
            h('div', { className: 'pw-skeleton pw-skeleton-line' })),
          h('div', { className: 'pw-body' },
            h('div', { className: 'pw-stack' },
              ...[0, 1, 2].map((index) => h('div', { key: index, className: 'pw-skeleton pw-skeleton-card' }))),
            h('div', { className: 'pw-status', role: 'status', style: { marginTop: '10px' } }, t('status.loading'))))
      }
      if (state.phase === 'error') {
        return h('div', { className: 'pw-page' },
          h('div', { className: 'pw-head' },
            h('div', { className: 'pw-error', role: 'alert' },
              state.status === 401 ? t('error.auth') : `${t('status.error')}: ${state.message}`),
            h('div', null, h('button', { type: 'button', className: 'pw-btn', onClick: () => { void load() } }, t('action.reload')))))
      }

      const data = state.data
      const configured = Array.isArray(data.sources) ? data.sources : []
      const indexed = Number(data.indexedPapers ?? 0)
      /** The Host's in-flight scan progress, when one is running. */
      const scan = data.scan === null || data.scan === undefined ? null : data.scan
      const sweep = data.lastSweep
      const partial = Array.isArray(sweep?.errors) && sweep.errors.length > 0
        ? `${t('error.partial')}${sweep.errors.join('; ')}`
        : null
      const errorText = sweep === null || sweep === undefined
        ? (typeof data.lastError === 'string' && data.lastError.length > 0 ? data.lastError : null)
        : null
      const sourceTitle = (id) => configured.find((source) => source.id === id)?.title ?? id
      // The notice state carries both shapes: plain strings set by the click
      // handlers and `{ tone, text }` objects set by the pending tab. Normalise
      // once here so every outcome renders with the right tone and text.
      const shownNotice = typeof notice === 'string' ? { tone: 'note', text: notice } : notice

      const header = h('div', { className: 'pw-head' },
        h('div', { className: 'pw-title-row' },
          view === 'sources'
            ? h('button', { type: 'button', className: 'pw-icon-btn', onClick: () => { setView('watch') }, 'aria-label': t('action.back'), title: t('action.back') }, h(IconBack))
            : null,
          h('span', { className: 'pw-title' }, view === 'sources' ? t('sources.title') : t('type.title')),
          view === 'sources'
            ? null
            : h('button', { type: 'button', className: 'pw-icon-btn', onClick: openSources, 'aria-label': t('action.manage'), title: t('action.manage') }, h(IconSliders)),
        ),
        // Two tabs: the watch view (updates plus its own scan control) and the
        // search view. Splitting them keeps the scan action visible instead of
        // hiding it behind an icon in a header that also carried a search box.
        view === 'sources'
          ? null
          : h('div', { className: 'pw-tabs', role: 'tablist', 'aria-label': t('a11y.tabs') },
            h('button', {
              type: 'button',
              className: 'pw-tab',
              role: 'tab',
              'aria-selected': view === 'watch' ? 'true' : 'false',
              onClick: () => setView('watch'),
            }, h(IconBell), h('span', null, t('tab.watch')),
            h('span', { className: 'pw-tab-count' }, String(Number(data.totalUpdates ?? 0)))),
            h('button', {
              type: 'button',
              className: 'pw-tab',
              role: 'tab',
              'aria-selected': view === 'search' ? 'true' : 'false',
              onClick: () => setView('search'),
            }, h(IconSearch), h('span', null, t('tab.search'))),
            h('button', {
              type: 'button',
              className: 'pw-tab',
              role: 'tab',
              'aria-selected': view === 'pending' ? 'true' : 'false',
              onClick: () => { setView('pending'); void loadPending() },
            }, h(IconArchive), h('span', null, t('tab.pending')),
            pending.phase === 'ready' && pending.data.count > 0
              ? h('span', { className: 'pw-tab-count' }, String(pending.data.count))
              : null)),
        view === 'sources'
          ? null
          : h('div', { className: 'pw-meta' },
            h('span', null, `${t('status.sources')}: ${configured.length}`),
            h('span', null, `${t('status.indexed')}: ${indexed}`),
            h('span', null, `${t('status.lastCheck')}: ${when(data.lastCheckAt, t('status.never'))}`)),
        // The scan control belongs to the watch view and is a labelled button, so
        // it cannot be mistaken for a decorative icon.
        view === 'watch'
          ? h('div', { className: 'pw-scanbar' },
            h('button', {
              type: 'button',
              className: 'pw-btn pw-btn-primary',
              disabled: busy,
              onClick: () => { void onCheck() },
              'aria-busy': busy ? 'true' : 'false',
            }, busy ? h('span', { className: 'pw-spin', 'aria-hidden': true }) : h(IconRefresh), h('span', null, busy ? t('action.checking') : t('action.check'))),
            h('span', { className: 'pw-status' }, `${t('status.nextCheck')}: ${when(data.nextCheckAt, t('status.never'))}`))
          : null,
        // A full sweep runs for minutes: a labelled strip with a real progress bar
        // rather than an indeterminate spinner that never seems to move.
        scan === null
          ? null
          : h('div', { className: 'pw-scan', role: 'status' },
            h('span', null, scan.total > 0
              ? fill(t('status.scanning'), { done: scan.done, total: scan.total })
              : t('status.scanningStart')),
            h('div', { className: 'pw-scan-bar', 'aria-hidden': true },
              h('div', {
                className: 'pw-scan-fill',
                style: { width: scan.total > 0 ? `${Math.min(100, Math.round((scan.done / scan.total) * 100))}%` : '15%' },
              }))),
        notice === null
          ? null
          : h('div', {
            className: `pw-notice ${shownNotice.tone === 'error' ? 'pw-notice-error' : 'pw-notice-note'}`,
            ...(shownNotice.tone === 'error' ? { role: 'alert' } : { role: 'status' }),
          }, shownNotice.text),
        partial === null ? null : h('div', { className: 'pw-notice pw-notice-error', role: 'alert' }, partial),
        errorText === null ? null : h('div', { className: 'pw-notice pw-notice-error' }, `${t('status.error')}: ${errorText}`),
        view === 'search'
          ? h('div', { className: 'pw-search' },
            h('div', { className: 'pw-field' },
              h('input', {
                className: 'pw-input',
                type: 'search',
                value: query,
                placeholder: t('search.placeholder'),
                'aria-label': t('a11y.search'),
                onChange: (event) => {
                  const next = event.target.value
                  setQuery(next)
                  if (next.trim().length === 0) onClear()
                },
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void submitSearch(query)
                  }
                },
              }),
              query.trim().length === 0
                ? null
                : h('button', { type: 'button', className: 'pw-icon-btn', onClick: onClear, 'aria-label': t('action.clear'), title: t('action.clear') },
                  h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
                    h('path', { d: 'M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }))),
              h('button', { type: 'button', className: 'pw-btn', onClick: () => { void submitSearch(query) }, disabled: query.trim().length === 0 },
                search?.phase === 'loading' ? t('action.searching') : t('action.search')),
            ),
            configured.length > 1
              ? h('select', {
                className: 'pw-select',
                value: sourceId,
                'aria-label': t('status.sources'),
                onChange: (event) => {
                  const next = event.target.value
                  setSourceId(next)
                  if (query.trim().length > 0) void submitSearch(query, next)
                },
              },
              h('option', { value: '' }, `${t('status.sources')}: ${configured.length}`),
              ...configured.map((source) => h('option', { key: source.id, value: source.id }, source.title)))
              : null,
            // A venue label narrows a keyword search to one proceedings, which is
            // how a reader reaches "the ICML volume" without knowing its number.
            h('div', { className: 'pw-field' },
              h('input', {
                className: 'pw-input',
                type: 'search',
                value: venue,
                placeholder: t('search.venuePlaceholder'),
                'aria-label': t('search.venueLabel'),
                onChange: (event) => setVenue(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void submitSearch(query)
                  }
                },
              })),
            // State the search scope explicitly: the results come from the whole
            // index, not from the update list shown below.
            h('div', { className: 'pw-status' }, fill(t('search.hint'), { count: indexed })),
          )
          : null,
      )

      // The archive controls every card can reach: the per-paper verdict map, and
      // the two operations that produce or consume it.
      const archiveProps = {
        archive,
        onAnalyse: (key) => { void analysePaperNow(key) },
        onAddArchive: (key, category, verdict, note, canonicalKey) => { void addPaperToArchive(key, category, verdict, note, canonicalKey) },
      }

      // The chat control every card can reach: one click queues the paper as a
      // prompt in the session the composer is showing.
      const sendProps = {
        sending,
        onSend: (paper, key) => { void sendToConversation(paper, key) },
      }
      const pdfProps = {
        pdfBusy,
        onOpenPdf: openPdf,
      }
      // The library control every card can reach: the save goes through the
      // paper-watch bridge route, the source label follows the view, and the
      // panel stays functional whether or not paper-management is assembled.
      const libProps = (source) => ({
        savingLib,
        onSaveLibrary: (paper, key) => { void saveToLibrary(paper, key, { source }) },
        libDup,
        onDismissDup: dismissLibDup,
        onForceSave: forceSave,
      })

      const body = view === 'sources'
        ? h(SourceManager, { t, sources, onReload: loadSources, onReset: resetSources, writeSources })
        : view === 'pending'
          ? h(PendingArchive, {
            t,
            pending,
            onReload: loadPending,
            onRemove: async (key) => {
              try {
                await dropPending(key)
                void loadPending()
              } catch (error) {
                setPending({ phase: 'error', message: String(error?.message ?? error) })
              }
            },
            onExport: exportPending,
            onSend: sendPendingEntry,
            onExecute: sendExecuteTask,
            onEditPlan: sendPlanEditTask,
            sessions: props.sessions,
            savingLib,
            onSaveLibrary: (entry) => {
              void saveToLibrary(entry, entry.key, {
                source: 'pending',
                // The archive verdict pre-fills the library columns: the
                // taxonomy path is the B-track ref, the reasons become notes.
                fields: {
                  taxonomyRef: typeof entry.category === 'string' ? entry.category : '',
                  notes: Array.isArray(entry.verdict?.reasons) ? entry.verdict.reasons.join(' ') : '',
                },
              })
            },
            libDup,
            onDismissDup: dismissLibDup,
            onForceSave: forceSave,
          })
          : view === 'search'
            ? search === null
              // The search tab before anything is typed: the scope is already stated
              // in the header, so this only invites the first query.
              ? h('div', { className: 'pw-empty' },
                h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(IconSearch)),
                h('div', { className: 'pw-empty-title' }, t('search.idleTitle')),
                h('div', null, t('search.idleBody')))
              : h(SearchResults, {
                t, search, indexed, sourceTitle, expanded, onToggle: toggleAbstract,
                onRetry: () => { void submitSearch(search.query) },
                ...archiveProps, ...sendProps, ...pdfProps, ...libProps('search'),
              })
            : h(UpdateList, { t, data, indexed, expanded, onToggle: toggleAbstract, ...archiveProps, ...sendProps, ...pdfProps, ...libProps('monitor') })

      return h('div', { className: 'pw-page' },
        agentBusy === null
          ? null
          : h('div', { className: 'pw-status', role: 'status' }, fill(t('agent.busy'), { tool: agentBusy })),
        header, h('div', { className: 'pw-body' }, body))
    }

    /**
     * The recorded-update view.
     * @param props - copy, panel state, and expansion state.
     * @returns the list element.
     */
    function UpdateList({ t, data, indexed, expanded, onToggle, archive, onAnalyse, onAddArchive, sending, onSend, pdfBusy, onOpenPdf, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const events = Array.isArray(data.events) ? data.events : []
      if (events.length === 0) {
        const sources = Array.isArray(data.sources) ? data.sources : []
        const beforeBaseline = sources.every((source) => source.baselineAt === null)
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(IconBell)),
          h('div', { className: 'pw-empty-title' }, t('updates.empty')),
          h('div', null, beforeBaseline
            ? t('updates.emptyBeforeBaseline')
            : fill(t('updates.emptyBody'), { count: indexed })))
      }
      return h('div', { className: 'pw-stack' },
        h('div', { className: 'pw-list-head' },
          h('span', null, h('strong', null, String(events.length)), ` ${t('status.updates')}`),
          h('span', null, `${t('status.indexed')} ${indexed}`)),
        h('ul', { className: 'pw-list', 'aria-label': t('a11y.list') },
          events.map((event) => {
            // A recorded event carries both an event id and the index key. The card is
            // keyed by its event id, because that is what an analysis started from this
            // card is stored under; the index key travels on the event for the Host.
            const key = String(event.id ?? event.key ?? event.title)
            return h(PaperCard, {
              key,
              paper: event,
              t,
              expanded: expanded[key] === true,
              onToggle,
              archive: archive[key],
              onAnalyse,
              onAddArchive,
              sending: sending[key] === true,
              onSend,
              pdfBusy: pdfBusy[key] === true,
              onOpenPdf,
              savingLib: savingLib[key] === true,
              onSaveLibrary,
              libDup,
              onDismissDup,
              onForceSave,
            })
          })))
    }

    /**
     * The keyword-result view.
     * @param props - copy, search state, and expansion state.
     * @returns the results element, or a status line.
     */
    function SearchResults({ t, search, indexed, sourceTitle, expanded, onToggle, onRetry, archive, onAnalyse, onAddArchive, sending, onSend, pdfBusy, onOpenPdf, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      if (search.phase === 'loading') {
        return h('div', { className: 'pw-status', role: 'status' }, t('action.searching'))
      }
      if (search.phase === 'error') {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-notice pw-notice-error', role: 'alert' },
            Number(search.status) === 401 ? t('error.auth') : `${t('status.error')}: ${search.message}`),
          h('div', null, h('button', { type: 'button', className: 'pw-btn', onClick: onRetry }, t('action.reload'))))
      }
      if (indexed === 0) {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(IconSearch)),
          h('div', null, t('search.noneIndexed')))
      }
      const payload = search.payload ?? {}
      const items = Array.isArray(payload.items) ? payload.items : []
      if (items.length === 0) {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(IconSearch)),
          h('div', null, fill(t('search.empty'), { count: indexed, query: search.query })))
      }
      return h('div', { className: 'pw-stack' },
        h('div', { className: 'pw-list-head' },
          h('span', null,
            h('strong', null, fill(t('search.resultCount'), { total: payload.total ?? items.length })),
            ` · ${fill(t('search.shown'), { shown: items.length })}`),
          h('span', null, `「${search.query}」`)),
        h('ul', { className: 'pw-list', 'aria-label': t('a11y.list') },
          items.map((paper) => {
            const key = String(paper.key ?? paper.title)
            return h(PaperCard, {
              key,
              paper: { ...paper, sourceTitle: sourceTitle(paper.sourceId) },
              t,
              expanded: expanded[key] === true,
              onToggle,
              archive: archive[key],
              onAnalyse,
              onAddArchive,
              sending: sending[key] === true,
              onSend,
              pdfBusy: pdfBusy[key] === true,
              onOpenPdf,
              savingLib: savingLib[key] === true,
              onSaveLibrary,
              libDup,
              onDismissDup,
              onForceSave,
            })
          })))
    }

    /**
     * The pending-archive view: what is queued for the UQMRLab library.
     * @param props - copy, the queue, and the remove/export handlers.
     * @returns the view element.
     */
    function PendingArchive({ t, pending, onReload, onRemove, onExport, onSend, onExecute, onEditPlan, sessions, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const [busy, setBusy] = React.useState('')
      const [pdfBusy, setPdfBusy] = React.useState('')
      const [sendBusy, setSendBusy] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      // The inline plan view: one entry's ArchReproPlan text being read or edited.
      const [planView, setPlanView] = React.useState(null)
      // The entry key whose plan file is being read, saved, or approved.
      const [planBusy, setPlanBusy] = React.useState('')

      const openEntryPdf = async (entry) => {
        if (pdfBusy === entry.key) return
        setPdfBusy(entry.key)
        try {
          await openPdfWithMirror(entry.pdf, t, (text) => setNotice({ tone: 'note', text }))
        } finally {
          setPdfBusy('')
        }
      }

      /** Run one conversation-task prop and surface its outcome as the inline notice. */
      const runTask = async (task, entry) => {
        if (sendBusy !== '') return
        setSendBusy(entry.key)
        setNotice(null)
        try {
          const result = await task(entry)
          setNotice({ tone: result.ok ? 'note' : 'error', text: result.message })
        } finally {
          setSendBusy('')
        }
      }

      /** The current session's workspace root, or null when it carries no cwd. */
      const workspaceCwd = () => {
        if (sessions === undefined) return null
        const snapshot = sessions.list.getSnapshot()
        const current = snapshot.current
        const byId = snapshot.byId
        if (typeof current !== 'string' || byId === null || typeof byId !== 'object') return null
        const cwd = byId[current]?.cwd
        return typeof cwd === 'string' && cwd.length > 0 ? cwd : null
      }

      /** Read one entry's plan file and open the inline editor. */
      const openPlan = async (entry) => {
        if (planBusy !== '') return
        const cwd = workspaceCwd()
        if (cwd === null) {
          setNotice({ tone: 'error', text: t('pending.noWorkspace') })
          return
        }
        setPlanBusy(entry.key)
        setNotice(null)
        try {
          const plan = await readPlan(cwd, entry.key)
          setPlanView({
            entry,
            fileName: typeof plan.fileName === 'string' ? plan.fileName : '',
            content: typeof plan.content === 'string' ? plan.content : '',
            exists: plan.exists === true,
          })
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('status.error')}: ${String(error?.message ?? error)}` })
        } finally {
          setPlanBusy('')
        }
      }

      /** Save the edited plan text back; the Host clears a stale approval. */
      const writePlanBack = async () => {
        const view = planView
        if (view === null || planBusy !== '') return
        const cwd = workspaceCwd()
        if (cwd === null) {
          setNotice({ tone: 'error', text: t('pending.noWorkspace') })
          return
        }
        setPlanBusy(view.entry.key)
        try {
          await savePlan(cwd, view.entry.key, view.content)
          // The saved text no longer equals the approved text, so the re-approval
          // must be explicit before the execution task may run.
          setNotice({ tone: 'note', text: t('pending.planSaved') })
          void onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('status.error')}: ${String(error?.message ?? error)}` })
        } finally {
          setPlanBusy('')
        }
      }

      /** Stamp one entry's plan approval; execution stays hidden until it exists. */
      const grantApproval = async (entry) => {
        if (planBusy !== '') return
        setPlanBusy(entry.key)
        try {
          await approvePlan(entry.key, true)
          setNotice({ tone: 'note', text: t('pending.approveDone') })
          void onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('status.error')}: ${String(error?.message ?? error)}` })
        } finally {
          setPlanBusy('')
        }
      }

      const exportMarkdown = async () => {
        setBusy('export')
        try {
          const data = await onExport()
          if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) {
            await navigator.clipboard.writeText(data.markdown)
            setNotice({ tone: 'note', text: t('archive.exported') })
          } else {
            setNotice({ tone: 'error', text: data.markdown.slice(0, 400) })
          }
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('status.error')}: ${String(error?.message ?? error)}` })
        } finally {
          setBusy('')
        }
      }

      if (pending.phase === 'loading') {
        return h('div', { className: 'pw-stack' },
          ...[0, 1].map((index) => h('div', { key: index, className: 'pw-skeleton pw-skeleton-card' })))
      }
      if (pending.phase === 'error') {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-notice pw-notice-error', role: 'alert' },
            Number(pending.status) === 401 ? t('error.auth') : `${t('status.error')}: ${pending.message}`),
          h('div', null, h('button', { type: 'button', className: 'pw-btn', onClick: () => { void onReload() } }, t('action.reload'))))
      }
      const data = pending.data ?? {}
      const entries = Array.isArray(data.entries) ? data.entries : []
      if (entries.length === 0) {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(IconArchive)),
          h('div', { className: 'pw-empty-title' }, t('archive.title')),
          h('div', null, t('archive.empty')))
      }

      return h('div', { className: 'pw-stack' },
        h('div', { className: 'pw-list-head' },
          h('span', null,
            h('strong', null, String(entries.length)),
            ` ${t('archive.count').replace('{count}', '').trim()}`),
          h('span', null,
            h('button', { type: 'button', className: 'pw-btn', disabled: busy === 'export', onClick: () => { void exportMarkdown() } },
              h(IconDownload), t('archive.export')))),
        notice === null
          ? null
          : h('div', { className: notice.tone === 'error' ? 'pw-notice pw-notice-error' : 'pw-notice pw-notice-note' }, notice.text),
        h('ul', { className: 'pw-list', 'aria-label': t('archive.title') },
          entries.map((entry) => h('li', { key: entry.key, className: 'pw-card' },
            h('div', { className: 'pw-chip-row' },
              entry.category === null ? null : h('span', { className: 'pw-chip pw-chip-venue', title: entry.category }, entry.category),
              entry.publishedAt === null ? null : h('span', null, entry.publishedAt),
              h('span', null, `${t('archive.confidence')} ${entry.verdict.confidence.toFixed(2)}`),
              entry.planApprovedAt == null ? null : h('span', { className: 'pw-chip pw-chip-venue', title: entry.planApprovedAt }, t('pending.approved'))),
            entry.url === null
              ? h('span', { className: 'pw-title-text' }, entry.title)
              : h('a', { className: 'pw-title-link', href: entry.url, target: '_blank', rel: 'noreferrer' }, entry.title),
            entry.verdict.reasons.length === 0
              ? null
              : h('ul', { className: 'pw-reasons' },
                entry.verdict.reasons.map((reason, index) => h('li', { key: index }, reason))),
            h('div', { className: 'pw-actions' },
              entry.pdf === null ? null : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: pdfBusy === entry.key,
                title: t('action.pdf'),
                onClick: () => openEntryPdf(entry),
              }, pdfBusy === entry.key
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : h(IconDownload),
                t('action.pdf')),
              onSend === undefined
                ? null
                : h('button', {
                  type: 'button',
                  className: 'pw-link-btn',
                  disabled: sendBusy !== '',
                  onClick: () => { void runTask(onSend, entry) },
                  title: t('pending.planButton'),
                }, sendBusy === entry.key
                  ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                  : h(IconChat),
                t('pending.planButton')),
              h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: planBusy !== '',
                title: t('pending.viewPlan'),
                onClick: () => { void openPlan(entry) },
              }, planBusy === entry.key
                ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                : t('pending.viewPlan')),
              onExecute === undefined
                ? null
                : entry.planApprovedAt == null
                  ? h('button', {
                    type: 'button',
                    className: 'pw-link-btn',
                    disabled: planBusy !== '',
                    title: t('pending.approve'),
                    onClick: () => { void grantApproval(entry) },
                  }, planBusy === entry.key
                    ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                    : t('pending.approve'))
                  : h('button', {
                    type: 'button',
                    className: 'pw-link-btn',
                    disabled: sendBusy !== '',
                    title: t('pending.executeButton'),
                    onClick: () => { void runTask(onExecute, entry) },
                  }, sendBusy === entry.key
                    ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                    : h(IconChat),
                  t('pending.executeButton')),
              onSaveLibrary === undefined
                ? null
                : h('button', {
                  type: 'button',
                  className: 'pw-link-btn',
                  disabled: savingLib?.[entry.key] === true,
                  title: t('library.add'),
                  onClick: () => { void onSaveLibrary(entry) },
                }, savingLib?.[entry.key] === true
                  ? h('span', { className: 'pw-spin', 'aria-hidden': true })
                  : h(IconLibrary),
                savingLib?.[entry.key] === true ? t('library.adding') : t('library.add')),
              h('button', {
                type: 'button',
                className: 'pw-link-btn',
                disabled: busy === entry.key,
                onClick: () => {
                  setBusy(entry.key)
                  void Promise.resolve(onRemove(entry.key)).finally(() => setBusy(''))
                },
              }, t('archive.remove')),
            libDup?.[entry.key] == null
              ? null
              : h(LibraryDuplicate, {
                t, dup: libDup[entry.key],
                onDismiss: () => onDismissDup(entry.key),
                onForce: () => onForceSave(entry.key),
              }),
            planView !== null && planView.entry.key === entry.key
              ? h('div', { className: 'pw-plan' },
                h('div', { className: 'pw-actions' },
                  h('span', { className: 'pw-plan-file', title: `ArchReproPlan/${planView.fileName}` }, `ArchReproPlan/${planView.fileName}`),
                  h('button', { type: 'button', className: 'pw-link-btn', onClick: () => setPlanView(null) }, t('pending.planClose'))),
                planView.exists === false
                  ? h('div', { className: 'pw-empty' }, t('pending.planMissing'))
                  : h('textarea', {
                    className: 'pw-input pw-plan-editor',
                    value: planView.content,
                    rows: 14,
                    'aria-label': t('pending.planTitle'),
                    onChange: (event) => setPlanView({ ...planView, content: event.target.value }),
                  }),
                planView.exists === false
                  ? null
                  : h('div', { className: 'pw-actions' },
                    h('button', { type: 'button', className: 'pw-btn pw-btn-primary', disabled: planBusy !== '', onClick: () => { void writePlanBack() } }, t('pending.planSave')),
                    onEditPlan === undefined
                      ? null
                      : h('button', { type: 'button', className: 'pw-link-btn', disabled: sendBusy !== '', onClick: () => { void runTask(onEditPlan, entry) } }, t('pending.planEditButton'))))
              : null)))))
    }

    /**
     * The source-management view: the current list, and a form to add one site.
     * @param props - copy, loaded sources, and the write paths.
     * @returns the view element.
     */
    function SourceManager({ t, sources, onReload, onReset, writeSources }) {
      const [draft, setDraft] = React.useState({ kind: 'feed', url: '', id: '', title: '', hrefPattern: '', keywords: '' })
      const [pending, setPending] = React.useState(false)
      const [notice, setNotice] = React.useState(null)

      const set = (field) => (event) => {
        const value = event.target.value
        setDraft((previous) => ({ ...previous, [field]: value }))
      }

      const onAdd = React.useCallback(async () => {
        if (pending) return
        const url = draft.url.trim()
        if (url.length === 0) {
          setNotice({ tone: 'error', text: t('sources.addFailed') })
          return
        }
        setPending(true)
        setNotice(null)
        try {
          const current = sources.phase === 'ready' ? sources.data.raw : []
          const entry = {
            kind: draft.kind,
            url,
            ...draft.id.trim().length > 0 ? { id: draft.id.trim() } : {},
            ...draft.title.trim().length > 0 ? { title: draft.title.trim() } : {},
            ...draft.kind === 'listing' ? { hrefPattern: draft.hrefPattern.trim() } : {},
            ...draft.keywords.trim().length > 0
              ? { keywords: draft.keywords.split(/[,，\s]+/).map((word) => word.trim()).filter((word) => word.length > 0) }
              : {},
          }
          const result = await writeSources([...current, entry])
          setDraft({ kind: 'pmlr', url: '', id: '', title: '', hrefPattern: '', keywords: '' })
          setNotice({ tone: 'note', text: fill(t('sources.added'), { ids: (result.added ?? []).join(', ') || '—' }) })
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('sources.addFailed')}: ${String(error?.message ?? error)}` })
        } finally {
          setPending(false)
        }
      }, [draft, onReload, pending, sources, t, writeSources])

      const onRemove = React.useCallback(async (id) => {
        if (pending) return
        setPending(true)
        setNotice(null)
        try {
          const current = sources.phase === 'ready' ? sources.data.raw : []
          await writeSources(current.filter((entry) => entry.id !== id))
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('sources.removeFailed')}: ${String(error?.message ?? error)}` })
        } finally {
          setPending(false)
        }
      }, [onReload, pending, sources, t, writeSources])

      const onResetSources = React.useCallback(async () => {
        if (pending) return
        setPending(true)
        setNotice(null)
        try {
          await onReset()
          setNotice({ tone: 'note', text: t('sources.resetDone') })
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          setPending(false)
        }
      }, [onReload, onReset, pending, t])

      if (sources.phase === 'loading' || sources.phase === 'idle') {
        return h('div', { className: 'pw-status', role: 'status' }, t('status.loading'))
      }
      if (sources.phase === 'error') {
        return h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-error', role: 'alert' }, `${t('status.error')}: ${sources.message}`),
          h('div', null, h('button', { type: 'button', className: 'pw-btn', onClick: () => { void onReload() } }, t('action.reload'))))
      }

      const data = sources.data
      const list = Array.isArray(data.sources) ? data.sources : []
      return h('div', { className: 'pw-stack' },
        h('div', { className: 'pw-note' }, data.managed ? t('sources.managed') : t('sources.configured')),
        h('div', { className: 'pw-note' }, t('sources.hint')),
        list.length === 0
          ? h('div', { className: 'pw-note' }, t('sources.empty'))
          : h('div', { className: 'pw-list' },
            list.map((source) => h('div', { key: source.id, className: 'pw-src-card' },
              h('div', { className: 'pw-src-head' },
                h('span', { className: 'pw-tile', 'aria-hidden': true }, h(IconSliders)),
                h('div', { className: 'pw-src-name' }, source.title),
                h('button', { type: 'button', className: 'pw-btn', disabled: pending, onClick: () => { void onRemove(source.id) } }, t('action.remove'))),
              h('div', { className: 'pw-src-url' }, `${source.kind} · ${source.id} · ${source.url}`),
              Array.isArray(source.keywords) && source.keywords.length > 0
                ? h('div', { className: 'pw-src-url' }, `${t('sources.keywords')}: ${source.keywords.join(', ')}`)
                : null))),
        h('div', { className: 'pw-form' },
          h('div', { className: 'pw-form-title' }, t('sources.addTitle')),
          h('div', { className: 'pw-form-row' },
            h('label', { className: 'pw-label' }, t('sources.kind')),
            h('select', { value: draft.kind, onChange: set('kind') },
              h('option', { value: 'feed' }, 'feed — RSS / Atom'),
              h('option', { value: 'listing' }, 'listing — link page'),
              h('option', { value: 'pmlr' }, 'pmlr — proceedings'))),
          h('div', { className: 'pw-form-row' },
            h('label', { className: 'pw-label' }, t('sources.url')),
            h('input', { type: 'url', value: draft.url, placeholder: t('sources.urlHint'), onChange: set('url') })),
          draft.kind === 'listing'
            ? h('div', { className: 'pw-form-row' },
              h('label', { className: 'pw-label' }, t('sources.hrefPattern')),
              h('input', { type: 'text', value: draft.hrefPattern, placeholder: t('sources.hrefPatternHint'), onChange: set('hrefPattern') }))
            : null,
          h('div', { className: 'pw-form-row' },
            h('label', { className: 'pw-label' }, t('sources.titleField')),
            h('input', { type: 'text', value: draft.title, placeholder: t('sources.titleHint'), onChange: set('title') })),
          h('div', { className: 'pw-form-row' },
            h('label', { className: 'pw-label' }, t('sources.id')),
            h('input', { type: 'text', value: draft.id, placeholder: t('sources.idHint'), onChange: set('id') })),
          h('div', { className: 'pw-form-row' },
            h('label', { className: 'pw-label' }, t('sources.keywords')),
            h('input', { type: 'text', value: draft.keywords, placeholder: t('sources.keywordsHint'), onChange: set('keywords') })),
          h('div', { className: 'pw-form-actions' },
            h('button', { type: 'button', className: 'pw-btn pw-btn-primary', disabled: pending || draft.url.trim().length === 0, onClick: () => { void onAdd() } },
              pending ? t('action.adding') : t('action.add')),
            h('button', { type: 'button', className: 'pw-btn', disabled: pending || !data.managed, onClick: () => { void onResetSources() } }, t('action.reset')))),
        notice === null
          ? null
          : h('div', { className: notice.tone === 'error' ? 'pw-error' : 'pw-note', role: notice.tone === 'error' ? 'alert' : 'status' }, notice.text),
      )
    }

    /** Nav glyph: a page with a magnifier, matching the plugin's roster treatment. */
    /** Chat-bubble glyph for the send-to-conversation card action. */
    function IconChat() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
        style: { display: 'block' },
      },
      h('path', {
        d: 'M2.5 3.5h11v7h-5.6l-3.2 2.6V10.5H2.5z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round',
      }))
    }

    /** Open-book glyph for the add-to-library card action. */
    function IconLibrary() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
        style: { display: 'block' },
      },
      h('path', {
        d: 'M2.75 2.5h5.75v11H3.75a1 1 0 0 1-1-1zM8.5 2.5h5.75v10a1 1 0 0 1-1 1H8.5z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round',
      }))
    }

    function NavGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: 'false',
        style: { display: 'block' },
      },
      h('path', {
        d: 'M3.4 1.75h5.1L11.4 4.6V12a1.25 1.25 0 0 1-1.25 1.25h-6.5A1.25 1.25 0 0 1 2.4 12V3A1.25 1.25 0 0 1 3.65 1.75Z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round',
      }),
      h('path', { d: 'M8.4 1.9v2.9h2.9', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
      h('circle', { cx: 7.2, cy: 9, r: 1.9, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3 }),
      h('path', { d: 'M8.7 10.5 10.6 12.4', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round' }))
    }

    return {
      inject: ['locale', 'panels', 'sessions'],
      // Exposed for the tests only: the verdict block's own states are what a
      // browser exercises, and rendering it in isolation proves the confirmation and
      // the refusal notice without reproducing the panel's hook lifecycle.
      // handleStreamEvent is the SSE notice dispatcher the event tests drive
      // directly, because the React shim here runs no effects.
      components: { ArchiveVerdict, PaperCard },
      handleStreamEvent,
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'paper-watch: dictionaries')
        const t = ctx.locale.bind(NS)
        // One dock-placement panel: its nav row opens the paper monitor in the
        // frame's right dock column, so it stays visible while chatting. The
        // content closes over the bound translate; no slot machinery involved.
        ctx.effect(() => ctx.panels.register({
          id: ID,
          order: 50,
          nav: true,
          label: () => t('type.title'),
          icon: () => h(NavGlyph),
          placement: 'dock',
          content: () => h(PaperWatchBody, { t, sessions: ctx.sessions }),
        }), 'paper-watch: dock panel')
      },
    }
  },
})
