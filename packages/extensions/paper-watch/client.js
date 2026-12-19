/**
 * Paper watch — browser half.
 *
 * Registers a right-Sidebar page type ("论文监测") with a guide entry, and its
 * body: a keyword search over the papers the Host has indexed, the list of
 * updates it recorded, and the reader's own list of monitored sites.
 *
 * A fixed navigation bar sits above a scrolling body:
 *  - updates: what the watch recorded for the monitored sources;
 *  - search: keyword matches over everything indexed;
 *  - pending: papers queued for archiving and their reproduction plans;
 *  - sources: add and remove monitored sites, stored by the Host.
 *
 * Everything is read from the Host over document-relative JSON routes served by
 * the same web server, so the panel works in the served Web page and in the
 * Desktop window (whose protocol handler forwards unknown paths to its Host).
 *
 * React and the shared Markdown renderer come from the browser module table.
 */

window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-paper-watch',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** This plugin's identity: package name, panel id, and locale namespace. */
    const ID = '@deepseek-ai/dsh-paper-watch'
    const NS = 'paperWatch'

    /** Copy for the two shipped languages; the locale service falls back to English. */
    const zh = {
      'dock.collapse': '收起侧栏', 'dock.expand': '展开侧栏',
      'tab.history': '历史记录',
      'feed.allCount': '全部', 'feed.new': '未入库', 'feed.saved': '已入库', 'feed.ignored': '已忽略',
      'feed.ignore': '忽略这篇论文', 'feed.restore': '恢复', 'feed.open': '查看文献',
      'feed.retry': '重试 PDF', 'feed.missing': '已入库 · PDF 缺失',
      'feed.recent': '近 {count} 天', 'feed.window': '按发表日期筛选', 'feed.order': '按发表时间排序',
      'feed.newest': '最新优先', 'feed.oldest': '最早优先', 'feed.today': '今天', 'feed.yesterday': '昨天',
      'feed.week': '近 7 天', 'feed.before': '{date} 之前的监测记录',
      'feed.find': '搜索标题、作者或来源', 'feed.from': '发表起始日期', 'feed.to': '发表截止日期',
      'feed.prev': '上一页', 'feed.next': '下一页', 'feed.none': '没有符合条件的监测记录',
      'feed.reset': '清除筛选', 'feed.more': '展开本页全部分组', 'feed.less': '收起本页全部分组',
      'feed.count': '{count} 篇', 'feed.pageCount': '本页 {count} 篇', 'feed.page': '第 {page} 页，共 {pages} 页',
      'type.title': '论文监测',
      'status.loading': '正在读取监测状态…',
      'status.error': '读取失败',
      'status.lastCheck': '上次扫描',
      'status.nextCheck': '下次扫描',
      'status.never': '暂无',
      'status.indexed': '已索引',
      'status.updates': '条更新',
      'status.papers': '篇',
      'status.sources': '监测来源',
      'status.scanning': '{done}/{total} 卷',
      'status.sourceStep': '来源 {sourceNumber}/{sourceCount}',
      'status.fetching': '正在读取',
      'status.papers': '已读取 {done}/{total} 篇',
      'status.indexing': '正在更新索引',
      'status.program': '正在读取会议日程',
      'status.saving': '正在保存索引和监测记录…',
      'status.scanningStart': '正在扫描…',
      'status.volumesTotal': '站点共 {total} 个卷',
      'action.check': '立即扫描',
      'action.checking': '扫描中…',
      'action.search': '检索',
      'action.searching': '检索中…',
      'action.reload': '重试',
      'action.clear': '清空',
      'action.pdf': 'PDF',
      'pdf.preview': '在新标签页查看论文 PDF',
      'action.abstract': '摘要',
      'action.less': '收起',
      'action.manage': '管理来源',
      'action.back': '返回',
      'action.add': '添加',
      'action.adding': '添加中…',
      'action.remove': '移除',
      'action.reset': '恢复默认来源',
      'action.edit': '编辑',
      'action.cancel': '取消',
      'action.save': '保存',
      'action.saving': '保存中…',
      'search.placeholder': '关键词，例如 fairness LLM',
      'search.venuePlaceholder': '限定会议名称（可选），例如 ICML',
      'search.venueLabel': '会议筛选',
      'search.mode': '匹配方式',
      'search.smart': '智能匹配', 'search.all': '全部词', 'search.any': '任一词', 'search.phrase': '精确短语',
      'search.hint': '检索全部 {count} 篇的标题、作者和摘要片段。',
      'search.hint.smart': '优先直接命中，扩展常见词形和部分中英文术语。',
      'search.hint.all': '所有实词均需出现，顺序不限。',
      'search.hint.any': '命中一个实词即可，匹配词更多的排在前面。',
      'search.hint.phrase': '完整短语需在同一字段连续出现。',
      'search.expanded': '扩展匹配',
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
      'library.adding': '入库并下载 PDF…',
      'library.saved': '已加入文献库',
      'library.cached': '已加入文献库，PDF 已保存到本地',
      'library.uncached': '已入库，PDF 来源无法访问。请在文献库点击“下载 PDF”重试。',
      'library.noSource': '已入库，来源未提供 PDF 下载地址。可在详情中上传。',
      'library.invalid': '已入库，下载内容不完整或不是 PDF。请重试或在详情中上传。',
      'library.storage': '已入库，PDF 保存失败。请检查 PDF 存储根目录、写入权限或同名文件。',
      'library.tooLarge': '已入库，PDF 超过 64 MiB 的存储上限，未保存。',
      'library.local': '先用 paper_library 的 get 查询 PDF。远程会话请用 export_pdf 传输缓存，无法读取时再使用论文链接。',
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
      'pending.planBack': '返回待归档',
      'pending.planSource': '源码',
      'pending.planPreview': '预览',
      'pending.planReload': '重新读取',
      'pending.planReloaded': '已读取最新方案',
      'pending.planDirty': '未保存',
      'pending.planDiscard': '方案有未保存的编辑或未发送的修改要求，确定放弃吗？',
      'pending.planConflict': '方案文件已变化。请先复制需要保留的内容，再重新读取。',
      'pending.planSwitched': '会话或工作区已切换。请回到原会话，或返回待归档重新打开方案。',
      'pending.planEmpty': '方案内容为空，可切换到源码编辑。',
      'pending.planSaveFirst': '请先保存方案，再发给对话修改',
      'pending.planRevision': '修改方案',
      'pending.planScope': '修改范围',
      'pending.planWhole': '全文',
      'pending.planSelection': '选中内容',
      'pending.planTip': '划选段落，可让对话只修改选中内容',
      'pending.planPlaceholder': '希望如何修改？例如，补充表 2 的复现实验，注明随机种子和评价指标。',
      'pending.planSteps': '细化复现步骤',
      'pending.planStepsText': '将复现步骤拆成可执行的任务，逐项列出输入、操作和预期输出。',
      'pending.planData': '补充数据来源',
      'pending.planDataText': '补充数据集的获取方式、预处理流程和训练集与测试集的划分依据。',
      'pending.planCriteria': '完善验收标准',
      'pending.planCriteriaText': '对照论文中的实验结果，列出评价指标、参考值和可接受的误差范围。',
      'pending.planReview': '预览消息',
      'pending.planSend': '发送到当前对话',
      'pending.planEdit': '返回编辑',
      'pending.planClose': '关闭修改面板',
      'pending.planRequest': '修改要求',
      'pending.planEditLead': '请读取下列复现归档方案，按指定范围和要求修改原文件，保留无关内容。完成后概述改动。只修改方案，不执行复现或归档。',
      'pending.planRefreshHint': '智能体完成后，点击「重新读取」查看修改。',
      'pending.planSection': '章节「{title}」',
      'pending.planLong': '选中内容超过 4,000 字符，请缩短选区或选择章节。',
      'pending.planCloseDraft': '放弃未发送的修改要求？',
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
      'search.range': '第 {start}–{end} 篇',
      'search.jump': '跳转到指定页',
      'search.go': '跳转',
      'search.noneIndexed': '索引还是空的，等第一次扫描完成。',
      'updates.empty': '还没有检测到新论文',
      'updates.emptyBody': '当前时段内没有新发表的论文。可在检索中查看全部 {count} 篇已索引论文，包括缺少发表日期的记录。',
      'updates.emptyBeforeBaseline': '首次扫描会建立完整索引，并显示近 30 天发表的论文。',
      'check.baseline': '已建立索引，近 30 天没有符合条件的新论文。',
      'check.done': '扫描完成：新增 {papers} 篇。',
      'check.none': '扫描完成，没有新增。',
      'check.failed': '扫描失败',
      'check.partial': '扫描未全部成功，已发现新增 {papers} 篇。',
      'sources.title': '监测来源',
      'sources.addTitle': '添加来源',
      'sources.hint': '最常见的做法：选「订阅源」，把网站提供的 RSS 地址粘贴进来；没有订阅源的网站选「列表页」。来源可随时删除或重置。',
      'sources.kindFeed': '订阅源 — RSS / Atom 地址（最常用）',
      'sources.kindListing': '列表页 — 抓取网页上的论文链接',
      'sources.kindPmlr': 'PMLR 论文集 — proceedings.mlr.press',
      'sources.kindFeedHint': '把期刊、会议或博客提供的 RSS / Atom 订阅地址粘贴到「地址」里，例如 https://example.org/feed.xml。订阅地址通常在网页底部的 RSS 链接上。',
      'sources.kindListingHint': '把论文列表页的网址填到「地址」；再用「链接正则」说明哪些链接算论文——按链接地址匹配，输入框里的示例即可匹配 /papers/ 下以 .html 结尾的链接。',
      'sources.kindPmlrHint': 'PMLR（ICML、AISTATS 等的论文集平台）已在默认来源中监测；只有要单独关注某个卷时才需要添加。',
      'sources.editTitle': '编辑来源',
      'sources.editDone': '来源已保存。',
      'sources.smartTitle': '智能添加来源',
      'sources.smartHint': '描述要监测的站点、粘贴地址或写关键词，交给助手配置',
      'sources.smartSend': '发送给助手',
      'sources.smartSending': '发送中…',
      'sources.smartSent': '已发送到左侧对话，助手将开始配置。',
      'sources.smartLead': '请把下面的信息配置为论文监测来源（调用 paper_sources 工具）。若缺少地址，先向用户确认；若地址是网站主页而不是 RSS 订阅链接，先访问该地址寻找 RSS/Atom 链接；列表页类型需要链接正则。完成后报告结果。用户信息：\n',
      'catalog.title': '会议目录',
      'catalog.refresh': '刷新目录',
      'catalog.search': '搜索会议、赛道或研讨会',
      'catalog.count': '匹配 {count} 个条目',
      'catalog.more': '显示更多',
      'catalog.fallback': '部分目录刷新失败，当前使用缓存，可稍后重试。',
      'catalog.pmlrAll': '若已配置全量来源，仍会扫描全部卷次。只想监测所选会议时，可在已配置中移除全量来源。',
      'catalog.hint': '所选会议和研讨会将监测全部公开卷次，并跟踪后续更新。OpenReview 仅收录公开录用记录。',
      'catalog.main': '主会', 'catalog.other': '其他赛道', 'catalog.workshop': '研讨会',
      'catalog.allHint': '勾选后将监测OpenReview、PMLR、CVF Open Access所有会议、研讨会的全部卷次。可在会议目录中单独选择。',
      'presets.background': '来源已保存，正在后台扫描。可在监测页面查看进度。',
      'presets.title': '常用来源预设',
      'presets.openreview': 'OpenReview · 主会录用论文',
      'sources.kindConference': '会议系列 · 自动跟踪新一届',
      'sources.annualHint': 'CVPR 和 NeurIPS 从最新公开论文集开始，后续自动跟踪新一届。没有明确发表日期的论文仅收录到检索索引。',
      'sources.reviewHint': '按会议选择，自动跟踪新一届。检索保留各来源记录，监测按发表日期筛选并跨来源去重。',
      'sources.kindConferenceHint': '系统根据官方目录自动切换届次，可修改名称和提醒关键词。',
      'presets.hint': '按研究方向选择来源，订阅地址和解析规则将自动填写。',
      'sources.presets': '常用预设', 'sources.active': '已配置', 'sources.custom': '自定义添加',
      'presets.selected': '已选 {count} 个来源',
      'presets.learning': '机器学习与人工智能', 'presets.statistics': '统计与不确定性',
      'presets.engineering': '信号、控制与机器人', 'presets.applications': '视觉与语言',
      'presets.journals': '工业与可靠性期刊', 'presets.conferences': '会议论文集', 'presets.configured': '已配置',
      'presets.add': '添加所选来源', 'presets.saved': '已保存所选来源。',
      'presets.errors': '部分来源扫描失败，可稍后重试。',
      'sources.journal': '期刊与 DBLP',
      'dblp.tab': 'DBLP', 'dblp.title': 'DBLP 会议与期刊', 'dblp.placeholder': '输入会议或期刊名称，如 KDD、TPAMI',
      'dblp.hint': '持续跟进新一届会议和期刊更新，使用 OpenAlex 补充发表日。', 'dblp.guide': '先索引监测时间段覆盖年份的论文。只有年份的记录可检索，不触发新论文提醒。',
      'dblp.invalid': '请输入 1 至 120 个字符。', 'dblp.empty': '未找到会议或期刊，请尝试英文简称。', 'dblp.matches': '找到 {count} 个会议或期刊。',

      'journal.title': '查找期刊',
      'journal.hint': '通过 Crossref 和 OpenAlex 监测新论文，无需机构登录。',
      'journal.placeholder': '输入期刊名称或 ISSN',
      'journal.find': '查找',
      'journal.looking': '查找中',
      'journal.guide': '支持纸质版和电子版 ISSN，例如 0888-3270。添加后会自动扫描近 30 天的论文。',
      'journal.invalid': '请检查 ISSN 校验位，或输入至少两个字符的刊名。',
      'journal.failed': '暂时无法连接期刊目录，请稍后重试。',
      'journal.empty': '没有匹配的期刊，请尝试完整刊名或 ISSN。',
      'journal.matches': '显示 {count} 本期刊，请核对刊名、出版商和 ISSN。',
      'journal.add': '添加监测',
      'journal.wait': '等待首次扫描',
      'journal.retry': '下次重试',
      'journal.indexed': '已索引 {count} 篇',
      'journal.read': '读取 {count} 条',
      'journal.noData': '本次未取得记录，请检查渠道状态或稍后重新扫描。',
      'sources.kindJournal': '期刊',
      'journal.edit': '期刊按 ISSN 监测。更换期刊请重新添加。',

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
      'sources.keywordsHint': '可选，逗号分隔；任一命中即提醒新增',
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
      'dock.collapse': 'Collapse panel', 'dock.expand': 'Expand panel',
      'tab.history': 'History',
      'feed.allCount': 'All', 'feed.new': 'Unsaved', 'feed.saved': 'Saved', 'feed.ignored': 'Ignored',
      'feed.ignore': 'Ignore paper', 'feed.restore': 'Restore', 'feed.open': 'View paper',
      'feed.retry': 'Retry PDF', 'feed.missing': 'Saved · PDF missing',
      'feed.recent': 'Last {count} days', 'feed.window': 'Publication window', 'feed.order': 'Sort by publication date',
      'feed.newest': 'Newest first', 'feed.oldest': 'Oldest first', 'feed.today': 'Today', 'feed.yesterday': 'Yesterday',
      'feed.week': 'Last 7 days', 'feed.before': 'Updates before {date}',
      'feed.find': 'Search titles, authors or sources', 'feed.from': 'Published from', 'feed.to': 'Published through',
      'feed.prev': 'Previous', 'feed.next': 'Next', 'feed.none': 'No matching updates',
      'feed.reset': 'Clear filters', 'feed.more': 'Expand all groups on this page', 'feed.less': 'Collapse all groups on this page',
      'feed.count': '{count} papers', 'feed.pageCount': '{count} on this page', 'feed.page': 'Page {page} of {pages}',
      'type.title': 'Paper watch',
      'status.loading': 'Reading watch state…',
      'status.error': 'Read failed',
      'status.lastCheck': 'Last scan',
      'status.nextCheck': 'Next',
      'status.never': 'never',
      'status.indexed': 'Indexed',
      'status.updates': 'updates',
      'status.papers': 'papers',
      'status.sources': 'Sources',
      'status.scanning': '{done}/{total} volumes',
      'status.sourceStep': 'Source {sourceNumber}/{sourceCount}',
      'status.fetching': 'Reading',
      'status.papers': 'Read {done}/{total} papers',
      'status.indexing': 'Updating index',
      'status.program': 'Reading conference program',
      'status.saving': 'Saving index and updates…',
      'status.scanningStart': 'Scanning…',
      'status.volumesTotal': '{total} volumes on the site',
      'action.check': 'Scan now',
      'action.checking': 'Scanning…',
      'action.search': 'Search',
      'action.searching': 'Searching…',
      'action.reload': 'Retry',
      'action.clear': 'Clear',
      'action.pdf': 'PDF',
      'pdf.preview': 'View paper PDF in a new tab',
      'action.abstract': 'Abstract',
      'action.less': 'Less',
      'action.manage': 'Sources',
      'action.back': 'Back',
      'action.add': 'Add',
      'action.adding': 'Adding…',
      'action.remove': 'Remove',
      'action.reset': 'Reset to configured',
      'action.edit': 'Edit',
      'action.cancel': 'Cancel',
      'action.save': 'Save',
      'action.saving': 'Saving…',
      'search.placeholder': 'Keywords, e.g. fairness LLM',
      'search.venuePlaceholder': 'Venue name (optional), e.g. ICML',
      'search.venueLabel': 'Venue filter',
      'search.mode': 'Match mode',
      'search.smart': 'Smart', 'search.all': 'All words', 'search.any': 'Any word', 'search.phrase': 'Exact phrase',
      'search.hint': 'Search titles, authors and abstract excerpts across all {count} papers. ',
      'search.hint.smart': 'Direct hits first, then word forms and selected bilingual terms.',
      'search.hint.all': 'All content words must appear in any order.',
      'search.hint.any': 'At least one content word must appear. More matches rank higher.',
      'search.hint.phrase': 'The complete phrase must appear in a single field.',
      'search.expanded': 'Expanded match',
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
      'library.adding': 'Saving paper and PDF…',
      'library.saved': 'Added to the library',
      'library.cached': 'Added to the library and saved the PDF locally.',
      'library.uncached': 'Paper added. The PDF source was unavailable. Click Download PDF in the library to retry.',
      'library.noSource': 'Paper added without a PDF URL. Upload a copy in paper details.',
      'library.invalid': 'Paper added. The file was incomplete or was not a PDF. Retry or upload a copy.',
      'library.storage': 'Paper added. Could not save the PDF. Check the folder, permissions or an existing file with the same name.',
      'library.tooLarge': 'Paper added. The PDF exceeds the 64 MiB storage limit.',
      'library.local': 'Use paper_library get first. For SSH use export_pdf to copy the cached PDF. Use the link only if unavailable.',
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
      'pending.planBack': 'Back to archive',
      'pending.planSource': 'Source',
      'pending.planPreview': 'Preview',
      'pending.planReload': 'Reload file',
      'pending.planReloaded': 'Latest plan loaded',
      'pending.planDirty': 'Unsaved',
      'pending.planDiscard': 'Discard unsaved edits or unsent revision instructions?',
      'pending.planConflict': 'The file has changed. Copy any edits you want to keep, then reload it.',
      'pending.planSwitched': 'The session or workspace changed. Return to the original chat or reopen the plan from the archive.',
      'pending.planEmpty': 'This plan is empty. Switch to Source to edit it.',
      'pending.planSaveFirst': 'Save the plan before requesting edits',
      'pending.planRevision': 'Revise plan',
      'pending.planScope': 'Scope',
      'pending.planWhole': 'Whole plan',
      'pending.planSelection': 'Selection',
      'pending.planTip': 'Highlight a passage to revise just that part.',
      'pending.planPlaceholder': 'Describe your changes, e.g. add a reproduction of Table 2 with seeds and evaluation metrics.',
      'pending.planSteps': 'Expand steps',
      'pending.planStepsText': 'Break down the reproduction into tasks with inputs, actions and expected outputs.',
      'pending.planData': 'Data sources',
      'pending.planDataText': 'Specify dataset access, preprocessing, and how training and test sets are split.',
      'pending.planCriteria': 'Acceptance criteria',
      'pending.planCriteriaText': 'List evaluation metrics, reference values from the paper and acceptable error ranges.',
      'pending.planReview': 'Preview message',
      'pending.planSend': 'Send to current chat',
      'pending.planEdit': 'Edit instructions',
      'pending.planClose': 'Close revision panel',
      'pending.planRequest': 'Instructions',
      'pending.planEditLead': 'Read the following plan and edit the original file within the requested scope. Preserve unrelated content and summarise the changes. Do not run the reproduction or archive the paper.',
      'pending.planRefreshHint': 'Reload the file after the agent finishes.',
      'pending.planSection': 'Section “{title}”',
      'pending.planLong': 'Select up to 4,000 characters or choose a section.',
      'pending.planCloseDraft': 'Discard the unsent instructions?',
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
      'search.range': 'Showing {start}–{end}',
      'search.jump': 'Go to page',
      'search.go': 'Go',
      'search.noneIndexed': 'The index is empty; wait for the first scan.',
      'updates.empty': 'No new papers detected yet',
      'updates.emptyBody': 'No new publications in this window. Search includes all {count} indexed papers, including undated entries.',
      'updates.emptyBeforeBaseline': 'The first scan builds the full index and shows papers published in the last 30 days.',
      'check.baseline': 'Index built. No matching new publications in the last 30 days.',
      'check.done': 'Scan finished: {papers} new paper(s).',
      'check.none': 'Scan finished; nothing new.',
      'check.failed': 'Scan failed',
      'check.partial': 'Scan incomplete. Found {papers} new paper(s).',
      'sources.title': 'Monitored sources',
      'sources.addTitle': 'Add a source',
      'sources.hint': 'The common path: pick the first kind and paste the RSS address a site offers; sites without feeds work through Listing. Sources can be removed or reset here at any time.',
      'sources.kindFeed': 'Feed — RSS / Atom address (most common)',
      'sources.kindListing': 'Listing — scrape paper links from a page',
      'sources.kindPmlr': 'PMLR proceedings — proceedings.mlr.press',
      'sources.kindFeedHint': 'Paste the RSS / Atom address a journal, conference, or blog offers into URL, e.g. https://example.org/feed.xml. Feed addresses usually sit behind an RSS link near the page footer.',
      'sources.kindListingHint': 'Put the listing page into URL, then describe in Link pattern which links count as papers — a regex over the link address; the placeholder example matches links under /papers/ ending in .html.',
      'sources.kindPmlrHint': 'PMLR (the proceedings platform for ICML, AISTATS, …) is already watched by the default source; add one only to follow a specific volume.',
      'sources.editTitle': 'Edit a source',
      'sources.editDone': 'Source saved.',
      'sources.smartTitle': 'Add with the assistant',
      'sources.smartHint': 'Describe the site, paste an address, or list keywords; the assistant configures it.',
      'sources.smartSend': 'Send to the assistant',
      'sources.smartSending': 'Sending…',
      'sources.smartSent': 'Sent to the conversation; the assistant will configure it.',
      'sources.smartLead': 'Configure the following as a monitored paper source (use the paper_sources tool). If the address is missing, ask the user first; if it is a site homepage rather than an RSS/Atom feed, fetch the address and look for the feed link; a listing source needs a link pattern. Report the outcome when done. User text:\n',
      'catalog.title': 'Conference catalogs',
      'catalog.refresh': 'Refresh catalogs',
      'catalog.search': 'Search conferences, tracks or workshops',
      'catalog.count': '{count} matching entries',
      'catalog.more': 'Show more',
      'catalog.fallback': 'Some catalogs could not be refreshed. Cached entries remain available.',
      'catalog.pmlrAll': 'Full-platform sources scan all volumes. Remove them from Configured to monitor only selected series.',
      'catalog.hint': 'Selected series include all public editions and follow future updates. OpenReview includes public accepted papers only.',
      'catalog.main': 'Main conferences', 'catalog.other': 'Other tracks', 'catalog.workshop': 'Workshops',
      'catalog.allHint': 'Selecting a platform monitors all conferences, workshops and volumes on OpenReview, PMLR or CVF Open Access. Use the catalog to select individual series.',
      'presets.background': 'Source saved. The initial scan runs in the background; see the watch page for progress.',
      'presets.title': 'Common source presets',
      'presets.openreview': 'OpenReview · Accepted papers',
      'sources.kindConference': 'Conference series · automatic updates',
      'sources.annualHint': 'CVPR and NeurIPS start with the latest public edition and follow new ones. Undated papers are indexed for search only.',
      'sources.reviewHint': 'Choose conferences to follow across years. Search keeps all sources. Watch shows dated publications and deduplicates across sources.',
      'sources.kindConferenceHint': 'The official catalog determines the edition. You can edit the label and alert keywords.',
      'presets.hint': 'Select sources by research area. Feed addresses and parsing rules are filled in automatically.',
      'sources.presets': 'Presets', 'sources.active': 'Configured', 'sources.custom': 'Custom',
      'presets.selected': '{count} selected',
      'presets.learning': 'Machine learning and AI', 'presets.statistics': 'Statistics and uncertainty',
      'presets.engineering': 'Signals, control and robotics', 'presets.applications': 'Vision and language',
      'presets.journals': 'Industry and reliability journals', 'presets.conferences': 'Conference proceedings', 'presets.configured': 'Configured',
      'presets.add': 'Add selected sources', 'presets.saved': 'Selected sources saved.',
      'presets.errors': 'Some sources could not be scanned. Retry later.',
      'sources.journal': 'Journals & DBLP',
      'dblp.tab': 'DBLP', 'dblp.title': 'DBLP venues', 'dblp.placeholder': 'Conference or journal, e.g. KDD, TPAMI',
      'dblp.hint': 'Follow a series across years. OpenAlex supplies publication dates.', 'dblp.guide': 'Index the years in the watch window. Year-only records are searchable without alerts.',
      'dblp.invalid': 'Enter 1–120 characters.', 'dblp.empty': 'No venues found. Try an acronym.', 'dblp.matches': '{count} venues found.',

      'journal.title': 'Find a journal',
      'journal.hint': 'Monitor publications via Crossref and OpenAlex without institutional sign-in.',
      'journal.placeholder': 'Journal title or ISSN',
      'journal.find': 'Search',
      'journal.looking': 'Searching',
      'journal.guide': 'Print and electronic ISSNs are supported, e.g. 0888-3270. Adding a journal starts a 30-day scan.',
      'journal.invalid': 'Check the ISSN or enter at least two characters of the journal title.',
      'journal.failed': 'Journal directories unavailable. Try again later.',
      'journal.empty': 'No matches. Try the full title or ISSN.',
      'journal.matches': 'Showing {count} journals. Check the title, publisher and ISSN.',
      'journal.add': 'Monitor',
      'journal.wait': 'Awaiting initial scan',
      'journal.retry': 'Retry next scan',
      'journal.indexed': '{count} indexed',
      'journal.read': '{count} read',
      'journal.noData': 'No records retrieved. Check provider status or scan again later.',
      'sources.kindJournal': 'Journal',
      'journal.edit': 'Monitoring uses the ISSN. Add a new source to change journals.',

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
      'sources.keywordsHint': 'Optional, comma separated; any hit reports an update',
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

    /** Scope layout to the resizable dock. Both clients can load independently. */
    const CSS = `
.pw-page {
  --pw-surface: var(--dsw-alias-bg-layer-2);
  --pw-ink: var(--dsw-alias-label-primary);
  --pw-muted: var(--dsw-alias-label-secondary);
  --pw-accent: var(--dsw-alias-brand-text);
  --pw-line: color-mix(in srgb, var(--pw-ink) 9%, transparent);
  --pw-soft: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, var(--pw-surface));
  --pw-edge: color-mix(in srgb, var(--dsw-alias-state-business-primary) 32%, var(--pw-line));
  --pw-shadow: 0 2px 5px rgb(31 24 61 / 4%), 0 1px 2px rgb(31 24 61 / 2%);
  container: pw-panel / inline-size;
  display: flex; flex-direction: column; height: 100%; min-width: 0; min-height: 0;
  color: var(--pw-ink); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 94%, var(--dsw-alias-state-business-primary) 6%);
  border-radius: 14px; overflow: hidden;
}
.pw-page, .pw-page * { box-sizing: border-box; }
.pw-page :is(button, a, input, select, textarea):focus-visible { outline: 2px solid var(--pw-accent); outline-offset: 2px; }
.pw-page :is(button, select):disabled { opacity: .55; cursor: default; }
.pw-page :is(button, a, label.pw-btn) { transition: background-color .16s, color .16s, box-shadow .16s, border-color .16s, transform .16s; }
.pw-head { flex: none; display: flex; flex-direction: column; gap: 10px; max-height: 55%; overflow: auto; padding: 0 14px; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--pw-line); }
.pw-head:has(> :last-child:not(.pw-nav)) { padding-bottom: 12px; }
.pw-nav, .pw-tabs { display: flex; align-items: stretch; gap: clamp(6px, 2.5cqi, 24px); }
.pw-nav { flex: none; justify-content: space-between; }
.pw-tabs { flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
.pw-tab, .pw-manage { position: relative; display: inline-flex; flex: none; justify-content: center; align-items: center; gap: 6px; padding: 0 5px; min-height: 43px; color: var(--pw-muted); background: transparent; border: 0; font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; }
.pw-tab[aria-selected="true"] { color: var(--pw-accent); font-weight: 600; }
.pw-tab::after { content: ""; position: absolute; inset: auto 1px 0; height: 3px; background: currentColor; border-radius: 4px 4px 0 0; transform: scaleX(0); transition: transform .18s ease; }
.pw-tab[aria-selected="true"]::after { transform: scaleX(1); }
.pw-tab-count { padding: 0 6px; min-width: 19px; border-radius: 7px; background: var(--dsw-alias-interactive-bg-hover); font-size: 11px; font-weight: 600; line-height: 18px; font-variant-numeric: tabular-nums; }
.pw-tab[aria-selected="true"] .pw-tab-count { background: var(--pw-soft); }
.pw-page .pw-tab:focus-visible { outline-offset: -3px; border-radius: 8px; }
.pw-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 14px 14px 20px; scrollbar-width: thin; }
.pw-btn, .pw-icon-btn, .pw-link-btn { display: inline-flex; flex: none; justify-content: center; align-items: center; gap: 6px; padding: 0 12px; min-height: 32px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l3); background: var(--pw-surface); color: var(--pw-muted); font: inherit; font-size: 12px; font-weight: 500; line-height: 1.4; text-decoration: none; cursor: pointer; }
.pw-icon-btn, .pw-link-btn { padding: 0 8px; min-height: 29px; border: 0; background: transparent; }
.pw-icon-btn { width: 29px; padding: 0; }
.pw-btn-primary { min-height: 35px; border-color: transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); font-weight: 600; box-shadow: 0 3px 7px rgb(78 52 147 / 16%); }
.pw-page :is(button, .pw-btn, .pw-field) svg { width: 16px; height: 16px; flex: none; }
.pw-field, .pw-select, .pw-form :is(input, select, textarea) { min-width: 0; max-width: 100%; min-height: 36px; padding: 6px 10px; color: var(--pw-ink); border: 1px solid var(--dsw-alias-border-l3); border-radius: 10px; background: var(--pw-surface); font: inherit; transition: border-color .16s, box-shadow .16s; }
.pw-field { display: flex; align-items: center; gap: 7px; padding: 0 9px; color: var(--pw-muted); }
.pw-input { flex: 1; min-width: 0; padding: 0; border: none; background: transparent; color: var(--pw-ink); font: inherit; }
.pw-page .pw-field .pw-input:focus-visible { outline: 0; }
.pw-field:focus-within, .pw-form :is(input, select, textarea):focus { border-color: var(--pw-accent); box-shadow: 0 0 0 3px var(--pw-soft); }
.pw-page :is(input, textarea)::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.pw-select { font-size: 12px; cursor: pointer; }
.pw-form, .pw-card, .pw-src-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 15px 16px; background: var(--pw-surface); border: 1px solid var(--pw-line); border-radius: 15px; box-shadow: var(--pw-shadow); }
.pw-card { transition: border-color .18s, box-shadow .18s, transform .18s; }
.pw-card:focus-within { border-color: var(--pw-edge); }
.pw-form { gap: 14px; }
.pw-body:has(> .pw-source-manager) { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.pw-source-manager, .pw-presets { display: flex; flex-direction: column; min-height: 0; flex: 1; }
.pw-source-manager [hidden] { display: none; }
.pw-source-switch { display: flex; flex: none; margin: 12px 14px 4px; padding: 3px; gap: 3px; background: var(--pw-surface); border: 1px solid var(--pw-line); border-radius: 12px; }
.pw-source-switch button { display: flex; align-items: center; justify-content: center; gap: 5px; flex: 1; min-width: 0; padding: 6px 3px; font: inherit; font-size: 12px; border-radius: 9px; border: 0; background: transparent; color: var(--pw-muted); cursor: pointer; }
.pw-source-switch button[aria-pressed=true] { background: var(--pw-soft); color: var(--pw-accent); font-weight: 600; }
.pw-source-switch .pw-tab-count { color: var(--pw-accent); background: var(--pw-soft); }
.pw-source-manager > .pw-notice { flex: none; margin: 6px 14px 0; max-height: 20%; overflow: auto; }
.pw-source-scroll { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 10px 15px 16px; }
.pw-preset-group { margin-top: 17px; }
.pw-preset-heading { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 13px; font-weight: 600; }
.pw-preset-heading::before { content: ""; width: 3px; height: 13px; background: var(--pw-accent); border-radius: 2px; }
.pw-catalog-controls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 8px 0; }
.pw-catalog-controls [aria-pressed="true"] { color: var(--pw-accent); border-color: var(--pw-accent); }
.pw-catalog-search { width: 100%; border: 1px solid var(--pw-line); border-radius: 8px; padding: 8px 10px; }
.pw-catalog-section { margin: 12px 0; }
.pw-catalog-heading { margin: 0 0 7px; font-size: 12px; font-weight: 600; color: var(--pw-muted); }
.pw-preset-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pw-preset-pairs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pw-preset-group > .pw-hint { margin-top: 8px; }
.pw-preset-item { display: flex; flex-direction: column; min-width: 0; border: 1px solid var(--pw-line); border-radius: 12px; background: var(--pw-surface); box-shadow: var(--pw-shadow); transition: background-color .15s, border-color .15s; }
.pw-preset-option { display: flex; flex: 1; align-items: center; gap: 10px; min-width: 0; padding: 10px 12px; cursor: pointer; }
.pw-preset-option input[type=checkbox] { flex: 0 0 16px; width: 16px; height: 16px; padding: 0; margin: 0; cursor: inherit; accent-color: var(--pw-accent); }
.pw-preset-copy { min-width: 0; flex: 1; font-size: 13px; line-height: 1.4; font-weight: 500; overflow-wrap: anywhere; }
.pw-preset-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 3px; font-size: 11px; color: var(--pw-muted); }
.pw-preset-status { font-weight: 600; color: var(--pw-accent); }
.pw-preset-item:has(input:enabled):hover, .pw-preset-item:focus-within { border-color: var(--pw-edge); }
.pw-preset-item:has(input:enabled:checked) { border-color: var(--pw-accent); background: var(--pw-soft); }
.pw-preset-option:has(input:disabled) { color: var(--pw-muted); cursor: default; }
.pw-journals { gap: 12px; }
.pw-journals > * { flex: none; }
.pw-journal-search { display: grid; gap: 14px; padding: 16px; border-radius: 16px; border: 1px solid var(--pw-edge); background: linear-gradient(115deg,var(--pw-soft),var(--pw-surface) 78%); }
.pw-journal-heading, .pw-journal-search form, .pw-journal-row { display: flex; gap: 10px; align-items: center; }
.pw-journal-heading strong { font-size: 15px; }
.pw-journal-heading .pw-tile { background: var(--pw-surface); box-shadow: var(--pw-shadow); width: 40px; height: 40px; border-radius: 13px; }
.pw-journal-search .pw-field { flex: 1; }
.pw-journal-row { flex-direction: row; flex-wrap: wrap; transition: border-color .16s, box-shadow .16s; }
.pw-journal-row:hover { border-color: var(--pw-edge); box-shadow: 0 4px 14px rgb(50 36 112 / 7%); }
.pw-journal-row .pw-btn:enabled { color: var(--pw-accent); background: var(--pw-soft); border-color: transparent; }
.pw-journal-row .pw-journal-copy { flex: 1 1 190px; }
.pw-journal-copy { min-width: 0; display: grid; gap: 5px; overflow-wrap: anywhere; }
.pw-journal-badges { display: flex; gap: 6px; flex-wrap: wrap; }
.pw-journal-badges span { font-size: 11px; font-weight: 500; color: var(--pw-accent); padding: 3px 8px; background: var(--pw-soft); border-radius: 7px; font-variant-numeric: tabular-nums; }
.pw-journal-badges .pw-journal-warning { color: var(--pw-muted); background: var(--dsw-alias-interactive-bg-hover); }
.pw-preset-heading .pw-link-btn { margin-inline-start: auto; color: var(--pw-accent); }
@container pw-panel (max-width: 390px) {
  .pw-source-switch { display: grid; grid-template-columns: 1fr 1fr; }
  .pw-journal-search { padding: 12px; }
  .pw-journal-row .pw-btn { margin-inline-start: auto; }
}
.pw-preset-footer { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 10px 15px; background: var(--pw-surface); border-top: 1px solid var(--pw-line); font-size: 12px; color: var(--pw-muted); }
.pw-preset-footer .pw-btn { margin-inline-start: auto; }
.pw-source-scroll .pw-src-head { flex-wrap: wrap; }
.pw-source-scroll .pw-src-name { flex: 1 1 100px; min-width: 0; }
@container pw-panel (max-width: 680px) {
  .pw-preset-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container pw-panel (max-width: 460px) {
  .pw-source-switch button > svg { display: none; }
  .pw-source-switch { margin-inline: 10px; }
  .pw-preset-options, .pw-preset-pairs { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .pw-source-scroll, .pw-preset-footer { padding-inline: 10px; }
  .pw-preset-option { padding-block: 8px; }
}
.pw-form-title { color: var(--pw-ink); font-size: 15px; font-weight: 600; }
.pw-form-row { display: flex; flex-direction: column; gap: 5px; }
.pw-label { font-size: 12px; font-weight: 500; }
.pw-hint { font-size: 12px; line-height: 1.5; color: var(--pw-muted); overflow-wrap: anywhere; }
.pw-form :is(input, select, textarea) { width: 100%; background: var(--dsw-alias-bg-layer-1); }
.pw-smart-input { resize: vertical; min-height: 64px; }
.pw-form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pw-list-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--pw-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pw-list-head strong { color: var(--pw-ink); font-weight: 600; }
.pw-notice, .pw-status, .pw-error { font-size: 12px; line-height: 1.55; color: var(--pw-muted); overflow-wrap: anywhere; }
.pw-notice { padding: 9px 12px; border-radius: 10px; background: var(--pw-soft); }
.pw-error, .pw-notice-error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); }
.pw-empty { display: flex; flex-direction: column; align-items: center; gap: 9px; margin: 10% auto; padding: 0 16px; max-width: 350px; text-align: center; font-size: 13px; line-height: 1.65; color: var(--pw-muted); overflow-wrap: anywhere; }
.pw-empty-title { font-size: 15px; font-weight: 600; color: var(--pw-ink); }
.pw-stack { display: flex; flex-direction: column; gap: 10px; }
@media (hover: hover) {
  .pw-tab:hover, .pw-manage:hover { color: var(--pw-accent); }
  .pw-page :is(.pw-btn, .pw-icon-btn, .pw-link-btn):hover:not(:disabled) { background: var(--pw-soft); color: var(--pw-accent); }
  .pw-page .pw-btn.pw-btn-primary:hover:not(:disabled) { color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-static-deepseek-600, var(--dsw-alias-button-primary-fill)); box-shadow: 0 4px 10px rgb(78 52 147 / 22%); }
  .pw-card:hover { border-color: var(--pw-edge); box-shadow: 0 5px 16px rgb(44 32 84 / 9%); }
}
@media (prefers-reduced-motion: no-preference) {
  .pw-page button:active:not(:disabled), .pw-btn:active { transform: scale(.975); }
  @media (hover: hover) { .pw-card:hover { transform: translateY(-2px); } }
}
@media (prefers-reduced-motion: reduce) {
  .pw-page *, .pw-page *::after { transition: none !important; animation: none !important; }
}
@media (pointer: coarse) {
  .pw-input, .pw-form :is(input, select, textarea) { font-size: 16px; }
  .pw-icon-btn, .pw-link-btn { min-height: 35px; }
}
@container pw-panel (max-width: 520px) {
  .pw-head, .pw-body { padding-inline: 10px; }
  .pw-nav, .pw-tabs { gap: 6px; }
  .pw-tab, .pw-manage { font-size: 12px; padding-inline: 4px; gap: 4px; }
  .pw-card, .pw-form { padding: 12px; }
}

.pw-title-row { display: flex; align-items: center; gap: 8px; }
.pw-title { font-size: 14px; font-weight: 600; }
.pw-manage { font-size: 12px; }
.pw-page > .pw-status { padding: 6px 12px; background: var(--pw-soft); }
.pw-head > .pw-nav:not(:last-child) { border-bottom: 1px solid var(--pw-line); }
.pw-scanbar {
  display: flex; align-items: center; gap: 12px; border-radius: 15px;
  border: 1px solid color-mix(in srgb, var(--pw-accent) 14%, transparent);
  padding: 15px 17px; box-shadow: var(--pw-shadow); margin-bottom: 14px;
  background: linear-gradient(115deg, var(--pw-soft), var(--pw-surface) 78%);
  font-variant-numeric: tabular-nums;
}
.pw-radar { width: 58px; height: 58px; flex: none; color: var(--pw-accent); }
.pw-ray { transform-origin: center; }
.pw-scanbar[aria-busy="true"] .pw-ray { animation: pw-spin 2.2s linear infinite; }
.pw-metrics { display: flex; gap: clamp(12px, 3cqi, 32px); align-items: center; }
.pw-metric { display: flex; flex-direction: column; gap: 1px; color: var(--pw-muted); font-size: 12px; white-space: nowrap; }
.pw-metric strong { color: var(--pw-ink); font-weight: 650; font-size: 21px; line-height: 1.25; letter-spacing: -.025em; }
.pw-times { flex: 1; display: grid; grid-template-columns: auto 1fr; gap: 5px 10px; margin-inline-start: 2cqi; padding-inline-start: 4cqi; border-inline-start: 1px solid var(--pw-line); font-size: 12px; color: var(--pw-muted); }
.pw-times span { white-space: nowrap; }
.pw-times time { color: var(--pw-ink); }
.pw-scanbar .pw-btn { margin-inline-start: auto; }
.pw-scan { padding: 8px 10px; font-size: 12px; background: var(--pw-soft); border-radius: 9px; display: grid; align-items: center; grid-template-columns: auto minmax(0, 1fr) auto; gap: 7px 10px; font-variant-numeric: tabular-nums; }
.pw-scan strong { color: var(--pw-accent); white-space: nowrap; }
.pw-scan-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pw-scan-step { color: var(--pw-muted); }
.pw-scan-bar { grid-column: 1 / -1; height: 4px; overflow: hidden; background: var(--pw-line); border-radius: 4px; }
.pw-scan-fill { height: 100%; background: var(--pw-accent); border-radius: inherit; transition: width .24s; }
.pw-search { display: flex; flex-wrap: wrap; gap: 8px; padding: 2px 0; }
.pw-search .pw-field { flex: 1 1 220px; min-height: 39px; }
.pw-search .pw-field:first-child { flex-basis: 100%; padding-right: 3px; }
.pw-search .pw-btn { min-height: 30px; border-radius: 7px; }
.pw-search .pw-status { flex-basis: 100%; }
.pw-search .pw-segments { gap: 2px; flex-wrap: wrap; max-width: 100%; }
.pw-search .pw-segments button { transition: background-color .15s, color .15s; }
.pw-chip-row .pw-match { background: var(--pw-soft); color: var(--pw-accent); padding: 2px 7px; border-radius: 7px; overflow-wrap: anywhere; }
.pw-input::-webkit-search-cancel-button { display: none; }
.pw-list { display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 0; list-style: none; }
.pw-chip-row { display: flex; flex-wrap: wrap; gap: 5px 9px; align-items: center; min-width: 0; color: var(--pw-muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.pw-chip-row:empty { display: none; }
.pw-chip, .pw-source { max-width: 100%; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.pw-chip { padding: 2px 7px; line-height: 17px; border-radius: 6px; color: var(--pw-accent); background: var(--pw-soft); font-weight: 600; }
.pw-source { color: var(--pw-accent); font-size: 12px; font-weight: 600; }
.pw-source svg { width: 16px; height: 16px; margin-right: 5px; vertical-align: -3px; }
.pw-date { margin-inline-start: auto; }
.pw-title-link, .pw-title-text { color: var(--pw-ink); font-size: 15px; font-weight: 600; line-height: 1.43; overflow-wrap: anywhere; text-decoration: none; }
.pw-title-link svg { width: 14px; height: 14px; margin-left: 4px; vertical-align: -1px; color: var(--pw-muted); }
.pw-authors, .pw-note { color: var(--pw-muted); font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; }
.pw-abstract, .pw-archive { border-radius: 10px; padding: 11px 13px; background: color-mix(in srgb, var(--pw-soft) 50%, var(--pw-surface)); overflow-wrap: anywhere; font-size: 13px; line-height: 1.7; }
.pw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding-top: 8px; margin-top: 2px; border-top: 1px solid var(--pw-line); }
.pw-card { padding-bottom: 10px; gap: 7px; }
.pw-actions-flush { border: none; padding: 0; }
.pw-link-btn { gap: 5px; padding: 0 7px; }
.pw-link-btn[aria-expanded="true"], .pw-save { color: var(--pw-accent); background: var(--pw-soft); }
.pw-link-btn[aria-expanded="true"] svg { transform: rotate(180deg); }
.pw-link-btn[aria-expanded] svg { transition: transform .18s; }
.pw-save { margin-inline-start: auto; padding: 0 11px; font-weight: 600; }
.pw-analyse svg { color: var(--pw-accent); }
.pw-pdf svg { color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) {
  .pw-title-link:hover { color: var(--pw-accent); }
  .pw-page .pw-link-btn.pw-save:hover:not(:disabled) { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
}
.pw-empty-glyph, .pw-tile { display: grid; place-items: center; flex: none; width: 52px; height: 52px; border-radius: 17px; background: var(--pw-soft); color: var(--pw-accent); }
.pw-empty-glyph svg { width: 26px; height: 26px; }
.pw-tile { width: 32px; height: 32px; border-radius: 10px; }
.pw-tile svg { width: 18px; height: 18px; }
.pw-src-head { display: flex; align-items: center; gap: 8px; }
.pw-src-name { flex: 1; font-weight: 600; overflow-wrap: anywhere; }
.pw-src-url { flex: 1; font-size: 12px; overflow-wrap: anywhere; color: var(--pw-muted); }
.pw-archive { display: flex; flex-direction: column; gap: 8px; }
.pw-body:has(> .pw-reader) { padding: 0; overflow: hidden; }
.pw-page:has(.pw-reader) .pw-head > .pw-notice { display: none; }
.pw-page:has(.pw-reader) .pw-head { padding-bottom: 0; }
.pw-reader { display: flex; flex-direction: column; height: 100%; background: var(--pw-surface); color: var(--pw-ink); }
.pw-reader-top, .pw-reader-file, .pw-reader-foot, .pw-revise-head, .pw-revise-actions {
  display: flex; flex: none; align-items: center; gap: 9px; min-width: 0;
}
.pw-reader-top { padding: 10px 18px 10px 9px; border-bottom: 1px solid var(--pw-line); }
.pw-reader-top > button { color: var(--pw-accent); font-weight: 600; }
.pw-reader-modes { display: flex; flex: none; padding: 3px; gap: 2px; background: var(--dsw-alias-interactive-bg-hover); border-radius: 11px; }
.pw-reader-modes button { min-width: 72px; }
.pw-reader-modes button[aria-pressed=true] { background: var(--pw-surface); color: var(--pw-accent); font-weight: 600; box-shadow: 0 1px 4px rgb(34 23 76 / 13%); }
.pw-reader-file { flex: 1; gap: 6px; color: var(--pw-muted); font-size: 12px; }
.pw-doc-icon svg, .pw-revise-head > svg, .pw-reader .pw-empty > svg { flex: none; width: 17px; height: 17px; }
.pw-doc-icon { display: grid; place-items: center; color: var(--pw-accent); }
.pw-file-text { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pw-unsaved { flex: none; color: var(--pw-accent); font-weight: 600; }
.pw-unsaved::before { display: inline-block; content: ""; width: 6px; height: 6px; margin: 0 5px 2px 0; border-radius: 50%; background: currentColor; }
.pw-reader-preview, .pw-plan-editor {
  width: 100%; min-height: 0; flex: 1; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin;
  padding: clamp(18px, 4cqi, 36px) clamp(16px, 4.8cqi, 52px) 48px; outline-offset: -3px;
}
.pw-reader-preview > div { max-width: 820px; margin: 0 auto; font-size: 15px; line-height: 1.85; }
.pw-reader-preview :is(h1,h2,h3,h4) { line-height: 1.45; letter-spacing: -.01em; text-wrap: pretty; }
.pw-reader-preview h1 { font-size: clamp(20px, 3.4cqi, 26px); font-weight: 670; }
.pw-reader-preview h2 { font-size: 19px; font-weight: 650; }
.pw-reader-preview h3 { font-size: 16px; }
.pw-reader-preview > div > :first-child { margin-top: 0; }
.pw-reader-preview blockquote, .pw-quote { padding: 10px 16px; margin-inline: 0; color: var(--pw-muted); background: color-mix(in srgb, var(--pw-soft) 65%, var(--pw-surface)); border-left: 3px solid var(--pw-edge); border-radius: 0 10px 10px 0; }
.pw-reader-preview blockquote p { margin-block: 4px; }
.pw-page .pw-plan-editor { resize: none; outline-offset: -3px; font: 14px/1.8 ui-monospace, Consolas, monospace; tab-size: 2; border-radius: 0; }
.pw-reader-foot, .pw-revise { border-top: 1px solid var(--pw-line); background: var(--pw-surface); box-shadow: 0 -4px 18px rgb(30 22 76 / 3%); }
.pw-reader-foot { justify-content: flex-end; flex-wrap: wrap; padding: 12px 18px; }
.pw-reader-foot .pw-hint { margin-right: auto; }
.pw-reader-foot .pw-hint { flex: 1; min-width: 130px; }
.pw-reader-foot .pw-btn { min-height: 35px; }
.pw-reader-foot .pw-hint:empty { display: none; }
.pw-reader > .pw-notice { flex: none; margin: 6px 14px; max-height: 18%; overflow: auto; }
.pw-revise { flex: none; display: flex; flex-direction: column; gap: 11px; max-height: 72%; overflow: auto; padding: 13px 18px 16px; }
.pw-revise-head > svg { color: var(--pw-accent); }
.pw-revise-head strong { white-space: nowrap; }
.pw-revise-head .pw-select { min-height: 30px; max-width: 55%; padding-block: 4px; text-overflow: ellipsis; }
.pw-revise-head .pw-icon-btn, .pw-revise-actions .pw-btn-primary { margin-left: auto; }
.pw-revise .pw-quote { flex: none; margin: 0; max-height: 72px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.pw-instructions, .pw-message { flex: none; padding: 11px 13px; border-radius: 11px; background: var(--dsw-alias-bg-layer-1); color: var(--pw-ink); font: inherit; line-height: 1.7; }
.pw-instructions { resize: vertical; min-height: 76px; border: 1px solid var(--dsw-alias-border-l3); }
.pw-message { margin: 0; max-height: 32vh; white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; user-select: text; }
.pw-revise-actions { flex-wrap: wrap; gap: 6px; }
.pw-revise-actions .pw-suggest { background: var(--pw-soft); color: var(--pw-accent); border-radius: 14px; }
.pw-revise-actions .pw-suggest svg { width: 13px; height: 13px; }
@media (prefers-reduced-motion: no-preference) {
  .pw-revise { animation: pw-reveal .18s ease-out; }
  @keyframes pw-reveal { from { opacity: 0; transform: translateY(6px); } }
}
@container pw-panel (max-width: 480px) {
  .pw-reader-top { padding: 8px 8px 8px 2px; gap: 4px; }
  .pw-reader-modes button { min-width: 0; padding-inline: 6px; }
  .pw-reader-file { gap: 2px; }
  .pw-doc-icon, .pw-reader-modes button svg { display: none; }
  .pw-unsaved { font-size: 0; }
  .pw-unsaved::before { margin: 0; }
  .pw-reader-foot, .pw-revise { padding-inline: 12px; }
  .pw-reader-foot .pw-hint { flex-basis: 100%; }
  .pw-reader-foot .pw-selection-hint { display: none; }
  .pw-revise-head { gap: 5px; }
  .pw-reader-preview > div { font-size: 14px; }
}

.pw-verdict-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.pw-verdict { font-size: 12px; line-height: 18px; font-weight: 500; }
.pw-verdict-worth { color: var(--dsw-alias-state-business-primary); }
.pw-verdict-pass { color: var(--pw-muted); }
.pw-verdict-meta { color: var(--pw-muted); font-size: 12px; line-height: 16px; }
.pw-verdict-target { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.pw-verdict-target code { padding: 1px 5px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.pw-reasons { display: flex; flex-direction: column; gap: 2px; margin: 0; padding-left: 16px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
.pw-reasons li { overflow-wrap: anywhere; }

.pw-spin { width: 13px; height: 13px; border: 1.5px solid color-mix(in srgb, currentColor 24%, transparent); border-top-color: currentColor; border-radius: 50%; animation: pw-spin .7s linear infinite; }
@keyframes pw-spin { to { transform: rotate(360deg); } }
.pw-skeleton { background: var(--dsw-alias-bg-skeleton); border-radius: 9px; animation: pw-pulse 1.4s ease-in-out infinite; }
.pw-skeleton-title { width: 40%; height: 16px; }
.pw-skeleton-line { height: 12px; width: 66%; }
.pw-skeleton-card { height: 130px; border-radius: 15px; }
@keyframes pw-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
@container pw-panel (max-width: 610px) {
  .pw-scanbar { flex-wrap: wrap; padding: 12px; gap: 10px; }
  .pw-radar { width: 46px; height: 46px; }
  .pw-metric strong { font-size: 18px; }
  .pw-times { flex: 1 0 100%; order: 1; margin: 0; padding: 9px 0 0; border: none; border-top: 1px solid var(--pw-line); grid-template-columns: auto 1fr auto 1fr; font-size: 11px; gap: 3px 6px; }
  .pw-actions { gap: 4px; }
  .pw-link-btn { padding-inline: 5px; }
}
@container pw-panel (max-width: 490px) {
  .pw-quick-actions .pw-link-btn { gap: 3px; padding-inline: 4px; }
  .pw-page .pw-quick-actions .pw-link-btn svg { width: 14px; height: 14px; }
  .pw-quick-actions:lang(en) .pw-link-btn[aria-expanded] svg,
  .pw-quick-actions:lang(en) .pw-analyse svg { display: none; }
}
@container pw-panel (max-width: 440px) {
  .pw-manage span { display: none; }
  .pw-actions { gap: 3px; }
}
@container pw-panel (max-width: 385px) {
  .pw-times { grid-template-columns: auto 1fr; }
  .pw-page .pw-quick-actions .pw-link-btn:not(.pw-save) svg { display: none; }
  .pw-quick-actions .pw-link-btn { font-size: 11px; }
}
@container pw-panel (max-width: 310px) {
  .pw-quick-actions .pw-link-btn { padding-inline: 3px; }
  .pw-page .pw-quick-actions .pw-save svg { display: none; }
  .pw-chip-row { gap: 3px 6px; }
  .pw-date { margin-inline-start: 0; }
}
@container pw-panel (max-width: 355px) {
  .pw-radar, .pw-page .pw-tab svg { display: none; }
  .pw-scanbar .pw-btn { padding-inline: 8px; }
}
.pw-tools, .pw-history-search, .pw-filters, .pw-sort, .pw-dates, .pw-segments, .pw-group, .pw-pagination, .pw-saved-actions {
  display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--pw-muted); font-variant-numeric: tabular-nums;
}
.pw-tools { flex-direction: column; align-items: stretch; gap: 12px; }
.pw-filters, .pw-history-search { flex-wrap: wrap; justify-content: space-between; }
.pw-history-search .pw-field { flex: 1 1 190px; }
.pw-dates { flex: 1 1 245px; }
.pw-dates input, .pw-sort select { min-width: 0; padding: 0 7px; min-height: 33px; border: 1px solid var(--pw-line); border-radius: 10px; background: var(--pw-surface); color: inherit; font: inherit; cursor: pointer; }
.pw-dates input { width: 48%; flex: 1; height: 36px; }
.pw-sort { gap: 5px; }
.pw-sort svg { margin-inline-start: 6px; }
.pw-sort select:last-child { padding-inline: 0; background: transparent; border-color: transparent; }
.pw-cutoff { font-size: 11px; margin-inline-end: auto; }
.pw-segments { background: var(--pw-surface); border-radius: 12px; padding: 3px; box-shadow: var(--pw-shadow); border: 1px solid var(--pw-line); gap: 2px; }
.pw-group button, .pw-segments button, .pw-ignore {
  border: 0; background: transparent; outline-offset: 2px; color: inherit; font: inherit; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 9px; min-height: 29px;
}
.pw-segments button { padding: 0 clamp(5px, 1.3cqi, 12px); white-space: nowrap; flex: auto; }
.pw-segments button[aria-pressed="true"] { background: var(--pw-soft); color: var(--pw-accent); font-weight: 600; }
.pw-segments span, .pw-group span { font-size: 11px; }
.pw-group { margin-bottom: 5px; }
.pw-group button:first-child { flex: 1; padding: 0; color: var(--pw-ink); font-size: 13px; font-weight: 600; }
.pw-group button:first-child::after { content: ''; flex: 1; height: 1px; margin-inline-start: 6px; background: var(--pw-line); }
.pw-group span, .pw-group time { color: var(--pw-muted); font-weight: 450; font-size: 11px; }
.pw-group svg { color: var(--pw-accent); transition: transform .2s; }
.pw-group [aria-expanded="false"] svg { transform: rotate(-90deg); }
.pw-group button:first-child:hover { color: var(--pw-accent); }
.pw-pagination { justify-content: center; gap: 12px; padding-block: 10px; }
.pw-search-pager { padding: 0; flex-wrap: wrap; gap: 6px; font-variant-numeric: tabular-nums; }
.pw-search-pager .pw-btn { padding-inline: 9px; min-height: 30px; }
.pw-search-pager input { width: 5.5em; height: 30px; border-radius: 8px; border: 1px solid var(--pw-line); color: var(--pw-ink); background: var(--pw-surface); font: inherit; text-align: center; }
.pw-search-pager .pw-jump { background: var(--pw-soft); color: var(--pw-accent); border-color: transparent; }
.pw-search-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.pw-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 7px; background: var(--pw-line); }
.pw-saved { color: color-mix(in srgb, #04a779 67%, var(--pw-ink)); background: color-mix(in srgb, #11bc83 12%, var(--pw-surface)); }
.pw-missing, .pw-retry { color: color-mix(in srgb, #d88609 70%, var(--pw-ink)); background: color-mix(in srgb, #f3ac2e 15%, var(--pw-surface)); }
.pw-queued { background: var(--pw-soft); color: var(--pw-accent); }
.pw-saved-actions { margin-inline-start: auto; flex-wrap: wrap; gap: 5px; }
.pw-ignored { background: color-mix(in srgb, var(--pw-surface) 48%, transparent); box-shadow: none; }
.pw-ignored :is(.pw-title-text, .pw-title-link) { color: var(--pw-muted); }
.pw-ignore { min-width: 24px; min-height: 24px; padding: 0 4px; background: var(--pw-line); font-weight: 500; }
.pw-ignore:hover, .pw-group button:last-child:not(:first-child):hover, .pw-segments button:hover { color: var(--pw-accent); background: var(--pw-soft); }
.pw-reveal { animation: pw-show .22s ease-out; }
@keyframes pw-show { from { opacity: .45; transform: translateY(-4px); } }
@container pw-panel (max-width: 620px) {
  .pw-manage span { display: none; }
  .pw-tabs, .pw-nav { gap: 5px; }
  .pw-segments, .pw-sort { width: 100%; }
  .pw-sort > :first-child { margin-inline-end: auto; }
  .pw-sort select { min-height: 26px; }
  .pw-filters { gap: 7px; }
}
@container pw-panel (max-width: 410px) {
  .pw-page .pw-tab svg { display: none; }
  .pw-tabs { justify-content: space-between; }
  .pw-segments { font-size: 11.5px; }
  .pw-segments button { gap: 3px; padding-inline: 3px; }
  .pw-group time { display: none; }
}
@container pw-panel (max-width: 330px) {
  .pw-segments { flex-wrap: wrap; }
  .pw-segments button { flex: 1 0 45%; }
  .pw-tab-count { display: none; }
  .pw-sort { flex-wrap: wrap; }
}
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

    /** Inline glyphs, drawn at 15/12 px from `currentColor`. */
    function IconRefresh() {
      return h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }),
        h('path', { d: 'M13.2 2.4v2.9H10.3', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
    }
    /** Only rotate the radar sweep while a scan is in progress. */
    function ScanRadar() {
      return h('svg', { className: 'pw-radar', viewBox: '0 0 64 64', 'aria-hidden': true, fill: 'none' },
        h('circle', { cx: 32, cy: 32, r: 30, fill: 'currentColor', opacity: 0.06 }),
        h('g', { stroke: 'currentColor', opacity: 0.32 },
          [10, 20, 30].map((r) => h('circle', { key: r, cx: 32, cy: 32, r })),
          h('path', { d: 'M32 2v60M2 32h60', strokeDasharray: '2 3' })),
        h('g', { className: 'pw-ray' },
          h('path', { d: 'M32 32V2a30 30 0 0 1 24 12Z', fill: 'currentColor', opacity: 0.16 }),
          h('path', { d: 'M32 32l24-18', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' })),
        h('g', { fill: 'currentColor' },
          h('circle', { cx: 32, cy: 32, r: 3 }),
          h('circle', { cx: 14, cy: 23, r: 2.5 }),
          h('circle', { cx: 40, cy: 48, r: 2.5 })),
        h('circle', { cx: 48, cy: 20, r: 6, fill: 'var(--dsw-alias-state-success-primary)', opacity: 0.18 }),
        h('circle', { cx: 48, cy: 20, r: 3, fill: 'var(--dsw-alias-state-success-primary)' }))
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
    const checkNow = signal => requestJson(routeUrl('refresh'), { method: 'POST', signal })

    /**
     * Run one keyword search on the Host.
     * @param query - keywords.
     * @param filters - filters and page size captured when this search was submitted.
     * @param page - one-based page number.
     */
    const runSearch = (query, filters, page) => {
      const params = new URLSearchParams({ q: query, limit: String(filters.limit), page: String(page) })
      if (filters.mode) params.set('mode', filters.mode)
      const { sourceId, container, volume, since } = filters
      if (sourceId) params.set('source', sourceId)
      if (container) params.set('container', container)
      if (volume) params.set('volume', volume)
      if (since) params.set('since', since)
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

    // Each source occupies one segment. Volume and paper counts describe only
    // the current source. Reserve the last portion for the durable write.
    function ScanProgress({ scan, t }) {
      const { phase, sourceNumber, sourceCount, sourceTitle, total, done, year } = scan
      const saving = phase === 'saving'
      const reading = Boolean(sourceNumber && sourceCount)
      const step = saving ? t('status.saving') : reading ? fill(t('status.sourceStep'), scan) : t('status.scanningStart')
      const label = [sourceTitle || scan.source, year].filter(Boolean).join(' · ')
      const detail = total > 0 ? fill(t(phase === 'papers' ? 'status.papers' : 'status.scanning'), scan)
        : t(phase === 'indexing' ? 'status.indexing' : phase === 'program' ? 'status.program' : 'status.fetching')
      const fraction = phase === 'indexing' ? 1 : total > 0 ? Math.min(1, done / total) : 0
      const percent = saving ? 98 : reading ? Math.floor(96 * (sourceNumber - 1 + fraction) / sourceCount) : 0
      return h('div', { className: 'pw-scan', role: 'status' },
        h('strong', null, step),
        reading && h('span', { className: 'pw-scan-name', title: label }, label),
        reading && h('span', { className: 'pw-scan-step' }, detail),
        h('div', { className: 'pw-scan-bar', 'aria-hidden': true },
          h('div', { className: 'pw-scan-fill', style: { width: percent + '%' } })))
    }

    // Open synchronously while the browser still has the user's click.
    // The Host resolves the stored key and serves verified PDF bytes inline.
    function PdfButton({ t, paperKey, pending = false }) {
      const params = new URLSearchParams({ key: paperKey, loading: '1' })
      if (pending) params.set('pending', '1')
      return h('button', {
        type: 'button', className: 'pw-link-btn pw-pdf', title: t('pdf.preview'),
        onClick: () => window.open(routeUrl('pdf?' + params), '_blank', 'noopener'),
      }, h(IconDownload), t('action.pdf'))
    }

    function Glyph({ name }) {
      const paths = {
        source: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
        preview: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
        save: 'M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h8V3M8 21v-7h8v7',
        close: 'M6 6l12 12M18 6 6 18',
        send: 'M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3',
        history: 'M3 8a9 9 0 1 1 0 8M3 3v5h5m4-1v5l3 2',
        check: 'M5 12l4 4L19 6', ignore: 'M5 12h14',
        down: 'M6 9l6 6 6-6', open: 'M7 17 17 7M7 7h10v10',
        sort: 'M3 6h12M3 12h8M3 18h5M18 5v14m-4-4 4 4 4-4',
        collapse: 'M7 4l5 5 5-5M7 20l5-5 5 5', expand: 'M7 9l5-5 5 5M7 15l5 5 5-5',
      }
      return h('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: paths[name] }))
    }

    const IconHistory = () => h(Glyph, { name: 'history' })

    function LibraryBadge({ t, saved }) {
      return saved ? h('span', { className: 'pw-badge ' + (saved.local ? 'pw-saved' : 'pw-missing') },
        h(Glyph, { name: 'check' }), t(saved.local ? 'feed.saved' : 'feed.missing')) : null
    }

    function LibraryAction({ saved, t, busy, onAdd, actions, paperKey }) {
      if (!saved) {
        return h('button', { type: 'button', className: 'pw-link-btn pw-save', disabled: busy, onClick: onAdd,
          title: t('library.add') }, busy ? h('span', { className: 'pw-spin', 'aria-hidden': true }) : h(IconPlus),
        t(busy ? 'library.adding' : 'library.add'))
      }
      return h('div', { className: 'pw-saved-actions' },
        saved.local ? null : h('button', { type: 'button', className: 'pw-link-btn pw-retry', disabled: busy,
          onClick: () => actions.retry(saved.id, paperKey) }, busy ? h('span', { className: 'pw-spin' }) : h(IconRefresh), t('feed.retry')),
        h('button', { type: 'button', className: 'pw-link-btn pw-save', onClick: () => actions.open(saved.id) },
          t('feed.open'), h(Glyph, { name: 'open' })))
    }

    /**
     * One paper card, shared by the update list and the search results.
     * @param props - the record, copy, expansion state, and the archive controls.
     * @returns the card element.
     */
    function PaperCard({ actions, paper, t, expanded, onToggle, archive, onAnalyse, onAddArchive, sending, onSend, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const href = typeof paper.url === 'string' && paper.url.length > 0 ? paper.url : null
      const pdf = typeof paper.pdf === 'string' && paper.pdf.length > 0 ? paper.pdf : null
      const container = typeof paper.container === 'string' && paper.container.length > 0 ? paper.container : null
      const date = paper.publishedAt ?? when(paper.at, '')
      const pages = typeof paper.pages === 'string' && paper.pages.length > 0 ? paper.pages : null
      const abstract = typeof paper.abstract === 'string' ? paper.abstract : ''
      const key = paperCardKey(paper)
      const dupEntry = libDup === undefined || libDup === null ? null : libDup[key]
      const saved = paper.library === undefined ? actions.statuses[key] : paper.library
      const queued = actions.queued.get(key)
      const ignored = paper.ignored === true
      return h('li', { className: 'pw-card' + (ignored ? ' pw-ignored' : '') },
        h('div', { className: 'pw-chip-row' },
          ignored ? h('span', { className: 'pw-badge' }, t('feed.ignored')) : null,
          h(LibraryBadge, { t, saved }),
          paper.expansions?.length ? h('span', { className: 'pw-match' },
            t('search.expanded') + ' · ' + paper.expansions.join(' / ')) : null,
          queued ? h('span', { className: 'pw-badge pw-queued' }, t('tab.pending')) : null,
          paper.sourceTitle ? h('span', { className: 'pw-source', title: paper.sourceTitle },
            h(IconLibrary), paper.sourceTitle) : null,
          container === null ? null : h('span', { className: 'pw-chip pw-chip-venue', title: container }, container),
          pages === null ? null : h('span', null, `pp. ${pages}`),
          date ? h('span', { className: 'pw-date' }, date) : null,
          typeof paper.ignored !== 'boolean' ? null : h('button', {
            type: 'button', className: 'pw-ignore', title: t(ignored ? 'feed.restore' : 'feed.ignore'),
            'aria-label': t(ignored ? 'feed.restore' : 'feed.ignore'),
            onClick: () => actions.changeHistory({ key, ignored: !ignored }),
          }, ignored ? t('feed.restore') : h(Glyph, { name: 'ignore' }))),
        href === null
          ? h('span', { className: 'pw-title-text' }, paper.title)
          : h('a', { className: 'pw-title-link', href, target: '_blank', rel: 'noreferrer' }, paper.title, h(IconExternal)),
        typeof paper.authors === 'string' && paper.authors.length > 0
          ? h('div', { className: 'pw-authors' }, paper.authors)
          : null,
        expanded && abstract.length > 0 ? h('div', { className: 'pw-abstract' }, abstract) : null,
        (pdf !== null || abstract.length > 0 || onSend !== undefined || onSaveLibrary !== undefined)
          ? h('div', { className: 'pw-actions pw-quick-actions' },
            pdf === null ? null : h(PdfButton, { t, paperKey: key }),
            abstract.length === 0
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn',
                'aria-expanded': expanded ? 'true' : 'false',
                onClick: () => onToggle(key),
              }, expanded ? t('action.less') : t('action.abstract'),
              h('svg', { viewBox: '0 0 16 16', 'aria-hidden': true },
                h('path', { d: 'M4 6l4 4 4-4', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', fill: 'none' }))),
            queued ? h('button', { type: 'button', className: 'pw-link-btn pw-analyse',
              onClick: () => actions.showPlan(queued) }, h(IconArchive), t('pending.viewPlan'))
              : onAnalyse === undefined
              ? null
              : h('button', {
                type: 'button',
                className: 'pw-link-btn pw-analyse',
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
            onSaveLibrary === undefined ? null : h(LibraryAction, {
              t, saved, actions, paperKey: key, busy: savingLib === true, onAdd: () => onSaveLibrary(paper, key),
            }))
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
          filters: { ...event.filters, limit: event.limit },
          payload: { total: event.total, indexed: event.indexed, page: event.page, pages: event.pages,
            limit: event.limit, items: Array.isArray(event.items) ? event.items : [] },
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
      /** Per-paper library-save in-flight flag, keyed by paper key. */
      const [savingLib, setSavingLib] = React.useState({})
      /** Per-paper duplicate marker from the library service, keyed by paper key. */
      const [libDup, setLibDup] = React.useState({})
      /** The pending-archive queue: `{ phase, data }`. */
      const [pending, setPending] = React.useState({ phase: 'idle' })
      /** Tool name currently running in an agent call, or null. */
      const [agentBusy, setAgentBusy] = React.useState(null)
      // Brief success notices should not cover the next tab or a later status change.
      React.useEffect(() => {
        if (typeof notice !== 'string') return
        const timer = setTimeout(() => setNotice(null), 5500)
        return () => clearTimeout(timer)
      }, [notice])
      const [feed, setFeed] = React.useState(null)
      const [options, setOptions] = React.useState({})
      const [revision, setRevision] = React.useState(0)
      const [statuses, setStatuses] = React.useState({})
      const [planTarget, setPlanTarget] = React.useState(null)
      const [mode, setMode] = React.useState('smart')
      const bodyRef = React.useRef(null)
      const planGuard = React.useRef(null)
      const refreshFeed = () => setRevision(n => n + 1)
      const current = options[view] ?? { filter: 'allCount', page: 1, sort: 'newest' }
      const change = patch => {
        setOptions(prev => ({ ...prev, [view]: { ...current, page: 1, ...patch } }))
        bodyRef.current?.scrollTo(0, 0)
      }
      const sendHistory = value => requestJson(routeUrl('history'), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
      })
      const changeHistory = async value => {
        try {
          await sendHistory(value)
          if (value.days) setOptions({})
          refreshFeed()
        } catch (error) {
          setNotice({ tone: 'error', text: String(error.message) })
        }
      }
      const browsing = view === 'watch' || view === 'history'
      const feedQuery = browsing ? new URLSearchParams({ ...current, view }).toString() : ''
      // The existing status poll triggers a render after local midnight.
      const today = new Date().toDateString()
      React.useEffect(() => {
        if (!state.data?.historyAvailable || !feedQuery) return
        let active = true
        const timer = setTimeout(async () => {
          try {
            const result = await requestJson(routeUrl('history?' + feedQuery))
            if (active) setFeed({ ...result, view })
          } catch (error) {
            if (active) setFeed(previous => ({ view, watchTotal: previous?.watchTotal, error: String(error.message) }))
          }
        }, current.q ? 180 : 0)
        return () => { active = false; clearTimeout(timer) }
      }, [feedQuery, state.data?.historyAvailable, state.data?.lastCheckAt, revision, today])

      const results = view === 'search' ? search?.payload?.items : view === 'pending' ? pending.data?.entries : null
      React.useEffect(() => {
        if (!results?.length) return
        let active = true
        const lookup = results.map(item => ({ key: paperCardKey(item), title: item.title, url: item.url }))
        sendHistory({ lookup }).then(({ statuses }) => {
          if (active) setStatuses(Object.fromEntries(lookup.map(({ key }, i) => [key, statuses[i]])))
        }).catch(() => { if (active) setStatuses({}) })
        return () => { active = false }
      }, [results, revision])

      React.useEffect(() => {
        const stream = new EventSource('paper-management/events')
        stream.onmessage = message => {
          try {
            if (['papers', 'settings'].includes(JSON.parse(message.data).kind)) refreshFeed()
          } catch { /* heartbeat */ }
        }
        window.addEventListener('focus', refreshFeed)
        return () => { stream.close(); window.removeEventListener('focus', refreshFeed) }
      }, [])

      const actions = {
        statuses, open: props.onLibrary, changeHistory,
        queued: new Map((pending.data?.entries ?? []).map(entry => [entry.key, entry])),
        showPlan(entry) { setPlanTarget(entry); setView('pending') },
        async retry(id, key) {
          setSavingLib(prev => ({ ...prev, [key]: true }))
          try {
            const result = await requestJson('paper-management/actions', {
              method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'pdf', id }),
            })
            const reason = ['storage', 'invalid', 'noSource', 'tooLarge'].includes(result.pdfError) ? result.pdfError : 'uncached'
            const local = result.local || await window.uqmrInstitution?.save(id, result.link, result.remote)
            setNotice(t(local ? 'library.cached' : 'library.' + reason))
          } catch (error) {
            setNotice({ tone: 'error', text: String(error.message) })
          } finally {
            setSavingLib(prev => ({ ...prev, [key]: false }))
            refreshFeed()
          }
        },
      }
      const alive = React.useRef(true)
      const ticket = React.useRef(0)

      const stateRequest = React.useRef(0)
      const manualScan = React.useRef(null)
      const load = React.useCallback(async () => {
        const request = ++stateRequest.current
        try {
          const data = await readState()
          if (!alive.current || request !== stateRequest.current) return
          const pendingScan = manualScan.current
          if (pendingScan && !data.scan && data.lastSweep && data.lastCheckAt && data.lastCheckAt !== pendingScan.previous) {
            // A completed poll can arrive before a long-lived POST returns.
            pendingScan.resolve({ ...data, sweep: data.lastSweep })
          } else {
            setState({ phase: 'ready', data })
          }
        } catch (error) {
          if (alive.current && request === stateRequest.current) {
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

      const scanning = state.phase === 'ready' && Boolean(state.data.scan) && state.data.scan.running !== false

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
          if (event?.kind === 'history') refreshFeed()
          handleStreamEvent(event, {
            load, loadPending, setAgentBusy,
            setSearch(next) {
              ticket.current += 1
              setSearch(next)
              setMode(next.filters.mode ?? 'smart')
              setQuery(next.query)
              setSourceId(next.filters.sourceId ?? '')
              setVenue(next.filters.container ?? '')
              if (!planGuard.current) bodyRef.current?.scrollTo(0, 0)
            },
            setView: id => { if (!planGuard.current) setView(id) },
          })
        }
        return () => { stream.close() }
      }, [])

      React.useEffect(() => {
        void load()
        void loadPending()
      }, [load, loadPending])

      // Start polling on click, even while the first scan response is pending.
      // Schedule from completion to avoid piling up requests on a slow Host.
      const checking = busy || scanning
      React.useEffect(() => {
        let stopped = false
        const interval = checking ? 1_000 : 60_000
        const poll = async () => {
          await load()
          if (!stopped) timer = setTimeout(poll, interval)
        }
        let timer = setTimeout(poll, interval)
        return () => { stopped = true; clearTimeout(timer) }
      }, [load, checking])
      const onCheck = React.useCallback(async () => {
        if (checking || manualScan.current) return
        const controller = new AbortController()
        const polled = new Promise(resolve => {
          manualScan.current = { previous: state.data?.lastCheckAt, resolve }
        })
        stateRequest.current += 1
        setBusy(true)
        setNotice(null)
        try {
          const data = await Promise.race([checkNow(controller.signal), polled])
          if (!alive.current) return
          // Ignore scan-in-progress responses still in transit.
          stateRequest.current += 1
          setState({ phase: 'ready', data })
          const papers = Number(data.sweep?.newPapers ?? 0)
          const established = Array.isArray(data.sweep?.sources)
            && data.sweep.sources.some((entry) => entry.baseline === true)
          if (data.sweep?.errors?.length) {
            setNotice({ tone: 'error', text: fill(t('check.partial'), { papers }) })
          } else {
            setNotice(papers ? fill(t('check.done'), { papers }) : t(established ? 'check.baseline' : 'check.none'))
          }
        } catch (error) {
          if (!alive.current) return
          void load()
          setNotice({
            tone: 'error',
            text: Number(error?.status ?? 0) === 401
              ? t('error.auth')
              : `${t('check.failed')}: ${String(error?.message ?? error)}`,
          })
        } finally {
          manualScan.current = null
          controller.abort()
          if (alive.current) setBusy(false)
        }
      }, [checking, load, state.data?.lastCheckAt, t])

      // Page turns and retries use the submitted filters, even if the inputs
      // have been edited since then. A new search always starts on page one.
      const fetchPage = React.useCallback(async (query, filters, page) => {
        const current = ++ticket.current
        const request = { query, filters, page }
        bodyRef.current?.scrollTo(0, 0)
        setSearch({ phase: 'loading', ...request })
        try {
          const payload = await runSearch(query, filters, page)
          if (!alive.current || ticket.current !== current) return
          setSearch({ phase: 'ready', ...request, payload })
        } catch (error) {
          if (!alive.current || ticket.current !== current) return
          setSearch({
            phase: 'error', ...request,
            message: String(error?.message ?? error), status: Number(error?.status ?? 0),
          })
        }
      }, [])

      const submitSearch = (text, source = sourceId, matchMode = mode) => {
        const trimmed = text.trim()
        if (trimmed) return fetchPage(trimmed, { sourceId: source, container: venue.trim(), mode: matchMode, limit: 50 }, 1)
      }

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
          // Older events may have only an event id. Queue the canonical
          // index key the Host resolved for that paper.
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
      const withLibraryPdf = async (lines, paper, key) => {
        try {
          const { local, id } = await requestJson('paper-management/actions', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'source', sourceRef: 'watch:' + key, link: paper.url || paper.pdf }),
          })
          if (local && id) lines.splice(1, 0, t('library.local') + ' · id=' + id)
        } catch { /* The library is optional. Retain the original paper links. */ }
        return lines.join('\n')
      }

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
          await conversation.send(await withLibraryPdf(lines, paper, key))
          if (alive.current) setNotice(t('send.done'))
        } catch (error) {
          if (alive.current) setNotice(`${t('send.failed')}：${String(error?.message ?? error)}`)
        } finally {
          if (alive.current) setSending((previous) => ({ ...previous, [key]: false }))
        }
      }, [t, sending])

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
              force, pdfUrl: paper.pdf,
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
          refreshFeed()
          if (result.status === 'duplicated') {
            setLibDup((previous) => ({ ...previous, [key]: { result, paper, extras } }))
            return
          }
          setLibDup((previous) => ({ ...previous, [key]: null }))
          if (result.pdfStatus === 'unavailable' && result.paper?.id
            && await window.uqmrInstitution?.save(result.paper.id, link, paper.pdf)) {
            result.pdfStatus = 'saved'
            refreshFeed()
          }
          const failure = ['storage', 'invalid', 'noSource', 'tooLarge'].includes(result.pdfError) ? result.pdfError : 'uncached'
          setNotice(t(result.pdfStatus === 'saved' ? 'library.cached'
            : result.pdfStatus === 'unavailable' ? 'library.' + failure : 'library.saved'))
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
       * ArchReproPlan path. Drafting writes the file and execution reads it.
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
          await chat.conversation.send(await withLibraryPdf(buildLines(fileName), entry, entry.key))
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

      // Freeze the exact text for review, including any available library reference.
      const buildRevision = (plan, scope, instructions) => withLibraryPdf([
        t('pending.planEditLead'),
        `${t('send.fieldTitle')}：${plan.entry.title}`,
        `${t('pending.planFile')}：ArchReproPlan/${plan.fileName}`,
        `${t('pending.planScope')}：${scope}`,
        `${t('pending.planRequest')}：\n${instructions}`,
      ], plan.entry, plan.entry.key)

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
      const scan = scanning ? data.scan : busy ? { phase: 'starting' } : null
      const sweep = data.lastSweep
      const partial = !checking && Array.isArray(sweep?.errors) && sweep.errors.length > 0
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

      const scanBar = view === 'watch'
        ? h('div', { className: 'pw-scanbar', 'aria-busy': busy || scanning },
          h(ScanRadar),
          h('div', { className: 'pw-metrics' },
            h('div', { className: 'pw-metric' }, t('status.indexed'), h('strong', null, indexed.toLocaleString())),
            h('div', { className: 'pw-metric' }, t('status.sources'), h('strong', null, configured.length))),
          h('div', { className: 'pw-times' },
            h('span', null, t('status.lastCheck')), h('time', null, when(data.lastCheckAt, t('status.never'))),
            h('span', null, t('status.nextCheck')), h('time', null, when(data.nextCheckAt, t('status.never')))),
          h('button', {
            type: 'button', className: 'pw-btn pw-btn-primary', disabled: busy || scanning,
            onClick: () => { void onCheck() },
            'aria-busy': busy || scanning,
          }, busy || scanning ? h('span', { className: 'pw-spin', 'aria-hidden': true }) : h(IconRefresh),
          busy || scanning ? t('action.checking') : t('action.check')))
        : null

      const header = h('div', { className: 'pw-head' },
        view === 'sources'
          ? h('div', { className: 'pw-title-row' },
            h('button', { type: 'button', className: 'pw-icon-btn', onClick: () => setView('watch'), 'aria-label': t('action.back'), title: t('action.back') }, h(IconBack)),
            h('span', { className: 'pw-title' }, t('sources.title')))
          : h('div', { className: 'pw-nav' },
            h('div', { className: 'pw-tabs', role: 'tablist', 'aria-label': t('a11y.tabs') },
              [
                { id: 'watch', icon: IconBell, count: Number(feed?.watchTotal ?? data.totalUpdates ?? 0) },
                { id: 'search', icon: IconSearch },
                { id: 'pending', icon: IconArchive, count: pending.phase === 'ready' ? pending.data.count : 0 },
                { id: 'history', icon: IconHistory },
              ].map(({ id, icon, count }) => h('button', {
                key: id, type: 'button', className: 'pw-tab', role: 'tab', 'aria-selected': view === id,
                onClick: () => {
                  if (id !== view && planGuard.current && !planGuard.current()) return
                  setView(id)
                  if (id === 'pending') void loadPending()
                },
              }, h(icon), t(`tab.${id}`),
              count > 0 ? h('span', { className: 'pw-tab-count' }, String(count)) : null))),
            h('button', { type: 'button', className: 'pw-manage', onClick: () => { if (!planGuard.current || planGuard.current()) openSources() }, 'aria-label': t('action.manage'), title: t('action.manage') },
              h(IconSliders), h('span', null, t('action.manage')))),
        scan && h(ScanProgress, { scan, t }),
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
              h(IconSearch),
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
              h('button', { type: 'button', className: 'pw-btn pw-btn-primary', onClick: () => { void submitSearch(query) }, disabled: query.trim().length === 0 },
                search?.phase === 'loading' ? t('action.searching') : t('action.search')),
            ),
            h('div', { className: 'pw-segments', role: 'group', 'aria-label': t('search.mode') },
              ['smart', 'all', 'any', 'phrase'].map(value => h('button', {
                key: value, type: 'button', 'aria-pressed': mode === value, title: t('search.hint.' + value),
                onClick: () => {
                  if (mode === value) return
                  setMode(value)
                  void submitSearch(query, sourceId, value)
                },
              }, value === 'smart' && h(IconSpark), t('search.' + value)))),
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
            h('div', { className: 'pw-status' }, fill(t('search.hint'), { count: indexed }), t('search.hint.' + mode)),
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
      // The library control every card can reach: the save goes through the
      // paper-watch bridge route, the source label follows the view, and the
      // panel stays functional whether or not paper-management is assembled.
      const libProps = (source) => ({
        actions,
        savingLib,
        onSaveLibrary: (paper, key) => { void saveToLibrary(paper, key, { source }) },
        libDup,
        onDismissDup: dismissLibDup,
        onForceSave: forceSave,
      })

      const body = view === 'sources'
        ? h(SourceManager, { t, sources, records: state.data?.sources, onReload: async () => { await Promise.all([loadSources(), load()]) }, onReset: resetSources, writeSources, sessions: props.sessions })
        : view === 'pending'
          ? h(PendingArchive, {
            t,
            pending,
            onReload: loadPending, actions, planTarget, onPlanOpened: () => setPlanTarget(null),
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
            buildRevision, planGuard, bodyRef,
            sessions: props.sessions,
            savingLib,
            onSaveLibrary: (entry) => {
              void saveToLibrary(entry, entry.key, {
                source: 'pending',
                // The archive verdict pre-fills the library columns: the
                // taxonomy path is the B-track ref, the reasons become notes.
                fields: {
                  archiveStatus: 'pending',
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
                onRetry: () => { void fetchPage(search.query, search.filters, search.page) },
                onPage: page => { void fetchPage(search.query, search.filters, page) },
                ...archiveProps, ...sendProps, ...libProps('search'),
              })
            : h(UpdateList, { t, data, indexed, current, change, reload: refreshFeed,
              feed: feed?.view === view ? feed : null, history: view === 'history', expanded, onToggle: toggleAbstract, ...archiveProps, ...sendProps, ...libProps('monitor') })

      return h('div', { className: 'pw-page' },
        agentBusy === null
          ? null
          : h('div', { className: 'pw-status', role: 'status' }, fill(t('agent.busy'), { tool: agentBusy })),
        header, h('div', { className: 'pw-body', key: view, ref: bodyRef }, scanBar, body))
    }

    /** Card actions and their visible state must use the same paper identity. */
    function paperCardKey(paper) {
      return String(paper.key ?? paper.id ?? paper.title)
    }

    /** Local calendar date, independent of the publication date. */
    const dateText = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-')

    function publicationTime(item) {
      return new Date(item.publishedAt ? item.publishedAt + 'T00:00:00' : item.at)
    }

    function groupByPublication(events, t, history) {
      const groups = new Map()
      const now = new Date()
      const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
      for (const event of events) {
        const at = publicationTime(event)
        const age = day(now) - day(at)
        const recent = age < 7
        const monday = new Date(at)
        monday.setDate(at.getDate() - (at.getDay() + 6) % 7)
        const key = recent ? age < 1 ? 'today' : age === 1 ? 'yesterday' : 'week' : dateText(monday)
        if (!groups.has(key)) {
          groups.set(key, { key, label: recent ? t('feed.' + key) : '', recent, items: [] })
        }
        groups.get(key).items.push(event)
      }
      return [...groups.values()].map(group => {
        const dates = group.items.map(item => dateText(publicationTime(item))).sort()
        const range = dates[0] === dates.at(-1) ? dates[0] : dates[0] + ' – ' + dates.at(-1)
        return { ...group, range, label: group.label || range, defaultOpen: !history }
      })
    }

    function FeedTools({ t, feed, history, current, change, changeHistory }) {
      const select = (label, value, values, onChange, text) => h('select', {
        'aria-label': t(label), title: t(label), value, onChange: e => onChange(e.target.value),
      }, values.map(n => h('option', { key: n, value: n }, text(n))))
      return h('div', { className: 'pw-tools' },
        history ? h('div', { className: 'pw-history-search' },
          h('div', { className: 'pw-field' }, h(IconSearch), h('input', {
            type: 'search', className: 'pw-input', value: current.q ?? '', placeholder: t('feed.find'),
            'aria-label': t('feed.find'), onChange: e => change({ q: e.target.value }),
          })),
          h('div', { className: 'pw-dates' }, ...['from', 'to'].map(field => h('input', {
            key: field, type: 'date', value: current[field] ?? '', title: t('feed.' + field),
            'aria-label': t('feed.' + field), onChange: e => change({ [field]: e.target.value }),
          }))),
          current.q || current.from || current.to ? h('button', { className: 'pw-link-btn', type: 'button',
            onClick: () => change({ q: '', from: '', to: '' }) }, t('feed.reset')) : null) : null,
        h('div', { className: 'pw-filters' },
          h('div', { className: 'pw-segments' }, ['allCount', 'new', 'saved', 'ignored'].map(key =>
            h('button', { key, type: 'button', 'aria-pressed': current.filter === key,
              onClick: () => change({ filter: key }) }, t('feed.' + key), h('span', null, feed.counts[key])))),
          h('div', { className: 'pw-sort' },
            history ? h('span', { className: 'pw-cutoff' }, fill(t('feed.before'), { date: dateText(new Date(feed.cutoff)) }))
              : select('feed.window', feed.days, feed.windows, days => changeHistory({ days: Number(days) }),
                count => fill(t('feed.recent'), { count })),
            h(Glyph, { name: 'sort' }),
            select('feed.order', current.sort, ['newest', 'oldest'], sort => change({ sort }), key => t('feed.' + key)))))
    }

    function UpdateList({ t, data, feed, history, current, change, reload, actions, indexed, expanded,
      onToggle, archive, onAnalyse, onAddArchive, sending, onSend, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const [opened, setOpened] = React.useState({})
      if (feed?.error) return h('div', { className: 'pw-notice pw-notice-error', role: 'alert' },
        feed.error, h('button', { className: 'pw-btn', onClick: reload }, t('action.reload')))
      if (data.historyAvailable && !feed) return h('div', { className: 'pw-skeleton pw-skeleton-card', role: 'status' }, t('status.loading'))
      const events = feed?.events ?? data.events ?? []
      const groups = groupByPublication(events, t, history)
      const filtered = current.q || current.from || current.to || current.filter !== 'allCount'
      const isOpen = group => opened[group.key] ?? (group.defaultOpen || !feed || Boolean(filtered))
      const allOpen = groups.every(isOpen)
      const toggle = allOpen ? 'feed.less' : 'feed.more'
      const card = event => {
        const key = paperCardKey(event)
        return h(PaperCard, {
          key, paper: event, t, actions, expanded: expanded[key] === true, onToggle,
          archive: archive[key], onAnalyse, onAddArchive, sending: sending[key] === true,
          onSend, savingLib: savingLib[key] === true, onSaveLibrary, libDup, onDismissDup, onForceSave,
        })
      }
      const beforeBaseline = (data.sources ?? []).every(source => source.baselineAt === null)
      return h('div', { className: 'pw-stack' },
        feed ? h(FeedTools, { t, feed, history, current, change, changeHistory: actions.changeHistory }) : null,
        !events.length ? h('div', { className: 'pw-empty' },
          h('div', { className: 'pw-empty-glyph', 'aria-hidden': true }, h(history ? IconHistory : IconBell)),
          h('div', { className: 'pw-empty-title' }, t(history || filtered ? 'feed.none' : 'updates.empty')),
          history || filtered ? null : h('div', null, beforeBaseline
            ? t('updates.emptyBeforeBaseline') : fill(t('updates.emptyBody'), { count: indexed }))) : null,
        groups.map((group, i) => h('section', { key: group.key },
          h('div', { className: 'pw-group' },
            h('button', { type: 'button', 'aria-expanded': isOpen(group),
              onClick: () => setOpened(prev => ({ ...prev, [group.key]: !isOpen(group) })) },
            h(Glyph, { name: 'down' }), group.label,
            group.recent ? h('time', null, group.range) : null,
            h('span', null, fill(t(feed?.pages > 1 ? 'feed.pageCount' : 'feed.count'), { count: group.items.length }))),
            i === 0 && groups.length > 1 ? h('button', { type: 'button', title: t(toggle), 'aria-label': t(toggle),
              onClick: () => setOpened(Object.fromEntries(groups.map(g => [g.key, !allOpen]))) },
            h(Glyph, { name: allOpen ? 'collapse' : 'expand' })) : null),
          isOpen(group) ? h('ul', { className: 'pw-list pw-reveal', 'aria-label': t('a11y.list') }, group.items.map(card)) : null)),
        feed?.pages > 1 ? h('div', { className: 'pw-pagination' },
          h('button', { type: 'button', className: 'pw-btn', disabled: feed.page === 1,
            onClick: () => change({ page: feed.page - 1 }) }, t('feed.prev')),
          h('span', null, fill(t('feed.page'), feed)),
          h('button', { type: 'button', className: 'pw-btn', disabled: feed.page === feed.pages,
            onClick: () => change({ page: feed.page + 1 }) }, t('feed.next'))) : null)
    }

    /**
     * The keyword-result view.
     * @param props - copy, search state, and expansion state.
     * @returns the results element, or a status line.
     */
    function SearchResults({ actions, t, search, indexed, sourceTitle, expanded, onToggle, onRetry, onPage, archive, onAnalyse, onAddArchive, sending, onSend, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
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
      const { page, pages, limit } = payload
      const start = (page - 1) * limit + 1
      const pager = pages > 1 ? h(SearchPager, { page, pages, t, onPage }) : null
      return h('div', { className: 'pw-stack' },
        h('div', { className: 'pw-search-summary' },
          h('div', { className: 'pw-list-head', role: 'status' },
            h('strong', null, fill(t('search.resultCount'), { total: payload.total ?? items.length })),
            pages > 1 && h('span', null, fill(t('search.range'), { start, end: start + items.length - 1 })),
            search.query && h('span', null, `「${search.query}」`)),
          pager),
        h('ul', { className: 'pw-list', 'aria-label': t('a11y.list') },
          items.map((paper) => {
            const key = paperCardKey(paper)
            return h(PaperCard, {
              key,
              actions, paper: { ...paper, sourceTitle: sourceTitle(paper.sourceId) },
              t,
              expanded: expanded[key] === true,
              onToggle,
              archive: archive[key],
              onAnalyse,
              onAddArchive,
              sending: sending[key] === true,
              onSend,
              savingLib: savingLib[key] === true,
              onSaveLibrary,
              libDup,
              onDismissDup,
              onForceSave,
            })
          })),
        pager)
    }

    function SearchPager({ t, page, pages, onPage }) {
      return h('form', {
        className: 'pw-pagination pw-search-pager',
        onSubmit: event => {
          event.preventDefault()
          const target = event.currentTarget.elements.namedItem('page').valueAsNumber
          if (Number.isInteger(target) && target >= 1 && target <= pages && target !== page) onPage(target)
        },
      },
      h('button', { type: 'button', className: 'pw-btn', disabled: page === 1,
        onClick: () => onPage(page - 1) }, t('feed.prev')),
      h('input', { key: page, type: 'number', name: 'page', min: 1, max: pages, required: true, defaultValue: page,
        'aria-label': t('search.jump'), onFocus: event => event.currentTarget.select() }),
      h('span', { title: fill(t('feed.page'), { page, pages }) }, '/ ' + pages),
      h('button', { type: 'submit', className: 'pw-btn pw-jump' }, t('search.go')),
      h('button', { type: 'button', className: 'pw-btn', disabled: page === pages,
        onClick: () => onPage(page + 1) }, t('feed.next')))
    }

    /** Review a single file in the workspace and session that opened it. */
    function PlanReader({ t, plan, sessions, buildRevision, planGuard, onReload, onBack }) {
      const [file, setFile] = React.useState(plan)
      const [content, setContent] = React.useState(plan.content)
      const [source, setSource] = React.useState(false)
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const preview = React.useRef(null)
      const editor = React.useRef(null)
      const selection = React.useRef('')
      const dirty = content !== file.content
      // Avoid re-rendering hidden math and code blocks on every keystroke.
      const markdown = source ? file.content : content
      const path = 'ArchReproPlan/' + file.fileName
      const copy = key => t('pending.plan' + key)
      const leave = () => !busy && ((!dirty && !draft?.text.trim()) || window.confirm(copy('Discard')))
      React.useEffect(() => {
        planGuard.current = leave
        return () => { planGuard.current = null }
      })

      const checkSession = () => {
        const { current, byId } = sessions.list.getSnapshot()
        if (current !== plan.sessionId || byId[current]?.cwd !== plan.cwd) throw new Error(copy('Switched'))
      }
      const run = async (name, action) => {
        if (busy) return
        setBusy(name)
        setNotice(null)
        try {
          checkSession()
          await action()
        } catch (error) {
          setNotice({ error: true, text: String(error?.message ?? error) })
        } finally {
          setBusy('')
        }
      }
      const checkFile = async () => {
        const latest = await readPlan(plan.cwd, plan.entry.key)
        checkSession()
        if (!latest.exists || latest.fileName !== file.fileName || latest.content !== file.content) {
          throw new Error(copy('Conflict'))
        }
      }
      const save = () => run('save', async () => {
        await checkFile()
        await savePlan(plan.cwd, plan.entry.key, content)
        setFile({ ...file, content })
        setNotice({ text: copy('Saved') })
        void onReload()
      })
      const reload = () => {
        if (!leave()) return
        void run('reload', async () => {
          const latest = await readPlan(plan.cwd, plan.entry.key)
          checkSession()
          setFile({ ...latest, content: latest.content ?? '' })
          setContent(latest.content ?? '')
          setDraft(null)
          selection.current = ''
          setNotice({ text: copy('Reloaded') })
          void onReload()
        })
      }
      const capture = () => {
        const range = window.getSelection()
        selection.current = range && preview.current.contains(range.anchorNode)
          && preview.current.contains(range.focusNode) ? range.toString().trim() : ''
      }
      const revise = () => {
        const input = editor.current
        const quote = source ? input.value.slice(input.selectionStart, input.selectionEnd).trim() : selection.current
        const headings = Array.from(preview.current.querySelectorAll('h1,h2,h3,h4,h5,h6'), node => node.textContent.trim()).filter(Boolean)
        const scopes = [{ label: copy('Whole'), value: copy('Whole') }]
        const excerpt = quote.length <= 4000 ? quote : ''
        if (excerpt) scopes.push({ label: copy('Selection'), value: copy('Selection') + '\n' + excerpt, excerpt })
        const counts = new Map()
        for (const title of headings) {
          const n = (counts.get(title) ?? 0) + 1
          counts.set(title, n)
          const label = n === 1 ? title : title + ' (' + n + ')'
          scopes.push({ label, value: fill(copy('Section'), { title: label }) })
        }
        setNotice(quote.length > 4000 ? { error: true, text: copy('Long') } : null)
        setDraft({ scopes, index: excerpt ? 1 : 0, text: '', message: '' })
      }
      const review = () => run('review', async () => {
        const message = await buildRevision({ ...plan, fileName: file.fileName }, draft.scopes[draft.index].value, draft.text.trim())
        setDraft({ ...draft, message })
      })
      const send = () => run('send', async () => {
        await checkFile()
        const conversation = sessions.scope(plan.sessionId)?.get('conversation')
        if (!conversation) throw new Error(t('send.noSession'))
        await conversation.send(draft.message)
        setDraft(null)
        setNotice({ text: copy('EditSent') + ' · ' + copy('RefreshHint') })
      })
      const button = (label, onClick, icon, options = {}) => h('button', {
        type: 'button', className: 'pw-btn', onClick, disabled: !!busy, ...options,
      }, icon, label)
      const mode = (isSource, key) => button(copy(key), () => {
        selection.current = ''
        setSource(isSource)
      }, h(Glyph, { name: key.toLowerCase() }), { className: 'pw-link-btn', 'aria-pressed': source === isSource })
      const spin = h('span', { className: 'pw-spin', 'aria-hidden': true })
      return h('section', { className: 'pw-reader', 'aria-label': copy('Title') },
        h('div', { className: 'pw-reader-top' },
          button(copy('Back'), () => { if (leave()) onBack() }, h(IconBack), { className: 'pw-link-btn' }),
          h('div', { className: 'pw-reader-file' },
            h('span', { className: 'pw-doc-icon' }, h(IconArchive)),
            h('span', { className: 'pw-file-text', title: path }, path),
            dirty ? h('span', { className: 'pw-unsaved' }, copy('Dirty')) : null,
            button(null, reload, busy === 'reload' ? spin : h(IconRefresh), {
              className: 'pw-icon-btn', title: copy('Reload'), 'aria-label': copy('Reload'),
            })),
          h('div', { className: 'pw-reader-modes', role: 'group', 'aria-label': copy('Title') },
            mode(true, 'Source'), mode(false, 'Preview'))),
        !file.exists ? h('div', { className: 'pw-empty' }, h(IconArchive), copy('Missing')) : h(React.Fragment, null,
          h('article', { className: 'pw-reader-preview', ref: preview, hidden: source, tabIndex: 0,
            onMouseUp: capture, onKeyUp: capture, 'aria-label': copy('Preview') },
          markdown.trim() ? h(MarkdownText, { text: markdown }) : h('div', { className: 'pw-empty' }, copy('Empty'))),
          h('textarea', {
            className: 'pw-input pw-plan-editor', hidden: !source, ref: editor, value: content,
            'aria-label': copy('Title'), readOnly: !!busy || !!draft, spellCheck: false,
            onChange: event => { setContent(event.target.value); setNotice(null) },
          })),
        notice && h('div', { className: 'pw-notice' + (notice.error ? ' pw-notice-error' : ''),
          role: notice.error ? 'alert' : 'status' }, notice.text),
        !file.exists ? null : draft
          ? h(RevisionPanel, { copy, draft, setDraft, busy, review, send, button, spin })
          : h('div', { className: 'pw-reader-foot' },
            h('span', { className: dirty ? 'pw-hint' : 'pw-hint pw-selection-hint' }, copy(dirty ? 'SaveFirst' : 'Tip')),
            button(copy('Save'), save, busy === 'save' ? spin : h(Glyph, { name: 'save' }),
              { disabled: !dirty || !!busy, className: dirty ? 'pw-btn pw-btn-primary' : 'pw-btn' }),
            button(copy('EditButton'), revise, h(IconChat), {
              className: dirty ? 'pw-btn' : 'pw-btn pw-btn-primary', disabled: dirty || !!busy,
              title: dirty ? copy('SaveFirst') : copy('EditButton'),
            })))
    }

    /** The second step displays exactly the string that will be sent. */
    function RevisionPanel({ copy, draft, setDraft, busy, review, send, button, spin }) {
      const patch = fields => setDraft({ ...draft, ...fields })
      const close = () => {
        if (!draft.text.trim() || window.confirm(copy('CloseDraft'))) setDraft(null)
      }
      return h('div', { className: 'pw-revise', role: 'region', 'aria-label': copy('Revision') },
        h('div', { className: 'pw-revise-head' },
          h(IconSpark), h('strong', null, copy(draft.message ? 'Review' : 'Revision')),
          !draft.message && h('select', { className: 'pw-select', 'aria-label': copy('Scope'), disabled: !!busy,
            value: draft.index, onChange: event => patch({ index: Number(event.target.value) }) },
          draft.scopes.map(({ label }, i) => h('option', { key: i, value: i }, label))),
          button(null, close, h(Glyph, { name: 'close' }), {
            className: 'pw-icon-btn', 'aria-label': copy('Close'), title: copy('Close'),
          })),
        draft.message
          ? h('pre', { className: 'pw-message', tabIndex: 0 }, draft.message)
          : h(React.Fragment, null,
            draft.scopes[draft.index].excerpt && h('blockquote', { className: 'pw-quote' }, draft.scopes[draft.index].excerpt),
            h('textarea', { autoFocus: true, className: 'pw-instructions', rows: 3, value: draft.text,
              disabled: !!busy, placeholder: copy('Placeholder'), 'aria-label': copy('Request'),
              onChange: event => patch({ text: event.target.value }) })),
        h('div', { className: 'pw-revise-actions' },
          draft.message
            ? button(copy('Edit'), () => patch({ message: '' }), h(IconBack), { className: 'pw-link-btn' })
            : ['Steps', 'Data', 'Criteria'].map(key => button(copy(key), () => {
              const hint = copy(key + 'Text')
              if (!draft.text.includes(hint)) patch({ text: [draft.text.trimEnd(), hint].filter(Boolean).join('\n') })
            }, h(IconPlus), { key, className: 'pw-link-btn pw-suggest' })),
          button(copy(draft.message ? 'Send' : 'Review'), draft.message ? send : review,
            busy ? spin : h(Glyph, { name: draft.message ? 'send' : 'preview' }), {
              className: 'pw-btn pw-btn-primary', disabled: !!busy || !draft.text.trim(),
            })))
    }

    /**
     * The pending-archive view: what is queued for the UQMRLab library.
     * @param props - copy, the queue, and the remove/export handlers.
     * @returns the view element.
     */
    function PendingArchive({ actions, planTarget, onPlanOpened, t, pending, onReload, onRemove, onExport, onSend, onExecute, buildRevision, planGuard, bodyRef, sessions, savingLib, onSaveLibrary, libDup, onDismissDup, onForceSave }) {
      const [busy, setBusy] = React.useState('')
      const [sendBusy, setSendBusy] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      const listPosition = React.useRef(0)
      const [planView, setPlanView] = React.useState(null)
      // The entry key whose plan file is being read or approved.
      const [planBusy, setPlanBusy] = React.useState('')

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

      /** Open the plan in the session that owns its workspace. */
      const openPlan = async (entry) => {
        if (planBusy !== '') return
        const cwd = workspaceCwd()
        if (cwd === null) {
          setNotice({ tone: 'error', text: t('pending.noWorkspace') })
          return
        }
        const sessionId = sessions.list.getSnapshot().current
        setPlanBusy(entry.key)
        setNotice(null)
        try {
          const plan = await readPlan(cwd, entry.key)
          listPosition.current = bodyRef.current?.scrollTop ?? 0
          setPlanView({
            entry, cwd, sessionId,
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

      React.useEffect(() => {
        if (!planView && bodyRef.current) bodyRef.current.scrollTop = listPosition.current
      }, [planView])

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

      const targetRef = React.useRef(null)
      React.useEffect(() => {
        if (!planTarget) return
        targetRef.current?.scrollIntoView({ block: 'start' })
        void openPlan(planTarget)
        onPlanOpened()
      }, [planTarget])

      if (planView) {
        return h(PlanReader, {
          t, plan: planView, sessions, buildRevision, planGuard, onReload,
          onBack: () => setPlanView(null),
        })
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
          entries.map((entry) => h('li', { key: entry.key, className: 'pw-card',
            ref: entry.key === planTarget?.key ? targetRef : undefined },
            h('div', { className: 'pw-chip-row' },
              h(LibraryBadge, { t, saved: actions.statuses[entry.key] }),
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
              entry.pdf ? h(PdfButton, { t, paperKey: entry.key, pending: true }) : null,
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
              onSaveLibrary === undefined ? null : h(LibraryAction, {
                t, actions, saved: actions.statuses[entry.key], paperKey: entry.key,
                busy: savingLib?.[entry.key] === true, onAdd: () => onSaveLibrary(entry),
              }),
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
              }))))))
    }

    function JournalFinder({ t, pending, isConfigured, onAdd }) {
      const [dblp, setDblp] = React.useState(false)
      const label = key => t((dblp ? 'dblp.' : 'journal.') + key)
      const [query, setQuery] = React.useState('')
      const [result, setResult] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const search = async event => {
        event.preventDefault()
        if (busy || !query.trim()) return
        setBusy(true)
        setResult(null)
        try {
          setResult(await requestJson(routeUrl('journals?q=' + encodeURIComponent(query.trim()) + (dblp ? '&db=dblp' : ''))))
        } catch {
          setResult({ items: [], failed: true })
        } finally {
          setBusy(false)
        }
      }
      const message = !result ? '' : result.invalid ? 'journal.invalid'
        : result.failed || result.errors?.length === 2 ? 'journal.failed'
        : !result.items.length ? 'journal.empty' : 'journal.matches'
      return h('section', { className: 'pw-source-scroll pw-stack pw-journals' },
        h('div', { className: 'pw-catalog-controls' },
          [false, true].map(value => h('button', { key: String(value), type: 'button', disabled: busy,
            className: 'pw-btn', 'aria-pressed': value === dblp,
            onClick: () => { setDblp(value); setResult(null); setQuery('') },
          }, value ? t('dblp.tab') : 'Crossref · OpenAlex'))),
        h('div', { className: 'pw-journal-search' },
          h('div', { className: 'pw-journal-heading' },
            h('span', { className: 'pw-tile', 'aria-hidden': true }, h(IconLibrary)),
            h('div', null, h('strong', null, label('title')), h('div', { className: 'pw-hint' }, label('hint')))),
          h('form', { onSubmit: search },
            h('div', { className: 'pw-field' }, h(IconSearch),
              h('input', { type: 'search', className: 'pw-input', autoFocus: true, maxLength: 160,
                disabled: busy, value: query, placeholder: label('placeholder'), 'aria-label': label('placeholder'),
                onChange: e => { setQuery(e.target.value); setResult(null) } })),
            h('button', { type: 'submit', className: 'pw-btn pw-btn-primary', disabled: !query.trim() || busy },
              busy && h('span', { className: 'pw-spin' }), t(busy ? 'journal.looking' : 'journal.find')))),
        h('div', { className: 'pw-hint', role: 'status' },
          result ? fill(dblp && ['journal.invalid','journal.empty','journal.matches'].includes(message) ? label(message.slice(8)) : t(message), { count: result.items.length }) : busy ? t('journal.looking') : label('guide'),
          result?.errors?.length ? ' · ' + result.errors.join(' · ') : ''),
        result?.items.map(({ entry, publisher, providers = ['DBLP'] }) => {
          const configured = isConfigured(entry)
          return h('article', { key: entry.id, className: 'pw-src-card pw-journal-row' },
            h('div', { className: 'pw-journal-copy' },
              h('strong', null, entry.title),
              h('div', { className: 'pw-hint' }, entry.stream ? entry.stream : [publisher, 'ISSN ' + entry.issns.join(' / ')].filter(Boolean).join(' · ')),
              h('div', { className: 'pw-journal-badges' }, providers.map(name => h('span', { key: name }, name)))),
            h('button', { type: 'button', className: 'pw-btn', disabled: configured || pending, onClick: () => onAdd(entry) },
              !configured && h(IconPlus), t(configured ? 'presets.configured' : 'journal.add')))
        }))
    }

    function JournalStatus({ t, source, record }) {
      if (source.kind === 'dblp') return h('div', { className: 'pw-journal-copy' },
        h('div', { className: 'pw-hint' }, 'DBLP · ' + source.stream + ' · ',
          record?.lastCheckAt ? fill(t('journal.indexed'), { count: record.items }) : t('journal.wait')),
        record?.lastError && h('div', { className: 'pw-hint', role: 'status' }, t('journal.retry') + ' · ' + record.lastError))

      return h('div', { className: 'pw-journal-copy' },
        h('div', { className: 'pw-hint' }, 'ISSN ' + source.issns.join(' / '),
          record?.statuses ? ' · ' + fill(t('journal.indexed'), { count: record.items }) : ' · ' + t('journal.wait')),
        record?.statuses && h('div', { className: 'pw-journal-badges' },
          record.statuses.map(p => h('span', { key: p.name, className: p.error ? 'pw-journal-warning' : '' },
            p.name + ' · ' + (p.error ? t('journal.retry') + ' (' + p.error + ')' : fill(t('journal.read'), { count: p.count }))))),
        record?.statuses?.every(p => p.error || !p.count) && h('div', { className: 'pw-hint' }, t('journal.noData')))
    }

    /**
     * The source-management view: the current list, a form to add or edit one
     * site, and an assistant box that hands a free-text request to the
     * conversation, where the model configures the source through its tool.
     * @param props - copy, loaded sources, the write paths, and the sessions service.
     * @returns the view element.
     */
    function SourceManager({ t, sources, records, onReload, onReset, writeSources, sessions }) {
      const emptyDraft = { kind: 'feed', url: '', id: '', title: '', hrefPattern: '', keywords: '' }
      const [draft, setDraft] = React.useState(emptyDraft)
      const [editing, setEditing] = React.useState(null)
      const [pending, setPending] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [smartText, setSmartText] = React.useState('')
      const [smartBusy, setSmartBusy] = React.useState(false)
      const [selectedPresets, setSelectedPresets] = React.useState([])
      const [section, setSection] = React.useState('presets')
      const [catalog, setCatalog] = React.useState(null)
      const [catalogProvider, setCatalogProvider] = React.useState('reviewCatalog')
      const [catalogQuery, setCatalogQuery] = React.useState('')
      const [catalogLimit, setCatalogLimit] = React.useState(36)
      const [catalogBusy, setCatalogBusy] = React.useState(false)
      const [catalogError, setCatalogError] = React.useState(false)

      const loadCatalog = async (refresh = false, force = false) => {
        if (refresh) setCatalogBusy(true)
        try {
          const result = await requestJson(routeUrl('catalog' + (force ? '?refresh=force' : refresh ? '?refresh=1' : '')))
          setCatalog(result)
          setCatalogError(Boolean(result.errors?.length))
        } catch {
          setCatalogError(true)
        } finally {
          if (refresh) setCatalogBusy(false)
        }
      }
      React.useEffect(() => { void loadCatalog().then(() => loadCatalog(true)) }, [])

      const set = (field) => (event) => {
        const value = event.target.value
        setDraft((previous) => ({ ...previous, [field]: value }))
      }

      /** Fill the form from a listed source; the id stays fixed while editing. */
      const startEdit = (source) => {
        setEditing(source)
        setSection('custom')
        setDraft({
          kind: source.kind,
          url: source.url,
          id: source.id,
          title: typeof source.title === 'string' ? source.title : '',
          hrefPattern: typeof source.hrefPattern === 'string' ? source.hrefPattern : '',
          keywords: Array.isArray(source.keywords) ? source.keywords.join(', ') : '',
          maxItems: source.maxItems, titlePattern: source.titlePattern,
        })
        setNotice(null)
      }

      const cancelEdit = () => {
        setSection('active')
        setEditing(null)
        setDraft(emptyDraft)
      }

      /** One raw entry composed from the draft, keeping PMLR window fields. */
      const draftEntry = () => ({
        kind: draft.kind,
        ...(draft.kind === 'dblp' ? { stream: editing.stream } : {}),
        ...(draft.kind === 'journal' ? { issn: editing.issn, issns: editing.issns } : {}),
        url: draft.url.trim(),
        ...draft.id.trim().length > 0 ? { id: draft.id.trim() } : {},
        ...draft.title.trim().length > 0 ? { title: draft.title.trim() } : {},
        ...draft.kind === 'listing' ? { hrefPattern: draft.hrefPattern.trim() } : {},
        ...editing?.kind === draft.kind && editing?.seriesKey ? { seriesKey: editing.seriesKey } : {},
        ...editing?.kind === draft.kind && editing?.venueTemplate ? { venueTemplate: editing.venueTemplate } : {},
        ...editing?.kind === draft.kind && editing?.cvfSeries ? { cvfSeries: editing.cvfSeries } : {},
        ...editing?.kind === draft.kind && editing?.allVolumes ? { allVolumes: true } : {},
        ...editing !== null && editing.kind === draft.kind && Number.isFinite(editing.maxItems)
          ? { maxItems: editing.maxItems } : {},
        ...draft.kind === 'listing' && editing?.kind === 'listing' && editing.titlePattern
          ? { titlePattern: editing.titlePattern } : {},
        ...draft.keywords.trim().length > 0
          ? { keywords: draft.keywords.split(/[,，\s]+/).map((word) => word.trim()).filter((word) => word.length > 0) }
          : {},
        ...draft.kind === 'pmlr' && editing !== null && editing.kind === 'pmlr' && editing.recentVolumes !== undefined
          ? { recentVolumes: editing.recentVolumes }
          : {},
        ...draft.kind === 'pmlr' && editing !== null && editing.kind === 'pmlr' && Array.isArray(editing.volumes) && editing.volumes.length > 0
          ? { volumes: editing.volumes }
          : {},
      })

      const onAdd = React.useCallback(async () => {
        if (pending) return
        const url = draft.url.trim()
        if (url.length === 0) {
          setNotice({ tone: 'error', text: t('sources.addFailed') })
          return
        }
        setPending(true)
        setNotice(null)
        const isEdit = editing !== null
        try {
          const current = sources.phase === 'ready' ? sources.data.raw : []
          let next
          if (isEdit) {
            // Replace the edited entry in place; the id is fixed while editing.
            const position = current.findIndex((entry) => entry.id === editing.id)
            if (position === -1) throw new Error(t('sources.editTitle'))
            next = current.slice()
            next[position] = draftEntry()
          } else {
            next = [...current, draftEntry()]
          }
          const result = await writeSources(next)
          setEditing(null)
          setSection('active')
          setDraft(emptyDraft)
          setNotice(isEdit
            ? { tone: 'note', text: t('sources.editDone') }
            : { tone: 'note', text: fill(t('sources.added'), { ids: (result.added ?? []).join(', ') || '—' }) })
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('sources.addFailed')}: ${String(error?.message ?? error)}` })
        } finally {
          setPending(false)
        }
      }, [draft, editing, onReload, pending, sources, t, writeSources])

      const isConfigured = entry => sources.data.raw.some(source =>
        source.id === entry.id || source.issns?.some(n => entry.issns?.includes(n)) || (!['cvf', 'review-catalog'].includes(entry.kind) && !['cvf', 'review-catalog'].includes(source.kind)
          && !entry.seriesKey && !source.seriesKey && !entry.venueTemplate && !source.venueTemplate
          && source.url.replace(/\/+$/, '') === entry.url.replace(/\/+$/, '')))

      const addPresets = async (journal) => {
        if (pending || sources.phase !== 'ready') return
        const current = sources.data.raw
        const entries = journal ? [journal] : chosen.map(({ entry }) => entry)
        if (!entries.length) return
        setPending(true)
        setNotice(null)
        try {
          // Scan a newly added journal before potentially long conference catalogs.
          const result = await writeSources(journal ? [journal, ...current] : [...current, ...entries])
          if (journal) setSection('active')
          else setSelectedPresets([])
          setNotice(result.sweep?.pending && !journal
            ? { tone: 'note', text: t('presets.background') }
            : result.sweep?.errors?.length
            ? { tone: 'error', text: t('presets.saved') + ' ' + t('presets.errors') + ' ' + result.sweep.errors.join(' · ') }
            : { tone: 'note', text: t('presets.saved') })
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: t('sources.addFailed') + ' · ' + String(error?.message ?? error) })
        } finally {
          setPending(false)
        }
      }

      const onRemove = React.useCallback(async (id) => {
        if (pending) return
        setPending(true)
        setNotice(null)
        try {
          const current = sources.phase === 'ready' ? sources.data.raw : []
          await writeSources(current.filter((entry) => entry.id !== id))
          // Removing the source under edit leaves a form pointing at nothing.
          if (editing !== null && editing.id === id) cancelEdit()
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('sources.removeFailed')}: ${String(error?.message ?? error)}` })
        } finally {
          setPending(false)
        }
      }, [editing, onReload, pending, sources, t, writeSources])

      const onResetSources = React.useCallback(async () => {
        if (pending) return
        setPending(true)
        setNotice(null)
        try {
          await onReset()
          cancelEdit()
          setNotice({ tone: 'note', text: t('sources.resetDone') })
          await onReload()
        } catch (error) {
          setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          setPending(false)
        }
      }, [onReload, onReset, pending, t])

      /**
       * Hand the smart-add text to the current conversation as a prompt; the
       * model configures the source through its paper_sources tool.
       */
      const sendSmart = React.useCallback(async () => {
        const text = smartText.trim()
        if (text.length === 0 || smartBusy) return
        if (sessions === undefined || sessions === null) {
          setNotice({ tone: 'error', text: t('send.noSession') })
          return
        }
        const current = sessions.list.getSnapshot().current
        const actx = typeof current === 'string' && current.length > 0 ? sessions.scope(current) : undefined
        const conversation = actx === undefined || actx === null ? undefined : actx.get('conversation')
        if (conversation === undefined || conversation === null) {
          setNotice({ tone: 'error', text: t('send.noSession') })
          return
        }
        setSmartBusy(true)
        setNotice(null)
        try {
          await conversation.send(t('sources.smartLead') + text)
          setSmartText('')
          setNotice({ tone: 'note', text: t('sources.smartSent') })
        } catch (error) {
          setNotice({ tone: 'error', text: `${t('sources.smartSend')}: ${String(error?.message ?? error)}` })
        } finally {
          setSmartBusy(false)
        }
      }, [smartText, smartBusy, sessions, t])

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
      const editingTitle = editing !== null
      const staticPresets = data.presets ?? []
      const presets = catalog
        ? [...staticPresets.filter(p => p.group !== 'openreview'), ...catalog.presets]
        : staticPresets
      const catalogItems = presets.filter(p => p.group === catalogProvider
        && (p.label + ' ' + p.entry.title).toLowerCase().includes(catalogQuery.trim().toLowerCase()))
      const catalogCategory = p => p.category ?? (/workshop|研讨会/i.test(p.label) ? 'workshop' : 'main')
      const catalogGroups = ['main', 'other', 'workshop'].map(category => ({
        category, items: catalogItems.filter(p => catalogCategory(p) === category),
      })).filter(group => group.items.length)
      const chosen = presets.filter(({ entry }) => selectedPresets.includes(entry.id) && !isConfigured(entry))
      const presetCard = ({ entry, label = entry.title, provider = 'RSS' }) => {
        const configured = isConfigured(entry)
        return h('div', { key: entry.id, className: 'pw-preset-item' },
          h('label', { className: 'pw-preset-option', title: entry.url },
            h('input', {
              type: 'checkbox', 'aria-label': entry.title, checked: configured || selectedPresets.includes(entry.id),
              disabled: configured || pending,
              onChange: event => {
                const checked = event.target.checked
                setSelectedPresets(previous => checked ? [...previous, entry.id] : previous.filter(id => id !== entry.id))
              },
            }),
            h('span', { className: 'pw-preset-copy' },
              h('span', { className: 'pw-preset-meta' }, provider,
                configured && h('span', { className: 'pw-preset-status' }, t('presets.configured'))),
              label)))
      }

      return h('div', { className: 'pw-source-manager' },
        h('div', { className: 'pw-source-switch', role: 'group', 'aria-label': t('sources.title') },
          [['presets', IconLibrary], ['journal', IconSearch], ['active', IconSliders], ['custom', IconPlus]].map(([key, Icon]) =>
            h('button', {
              key, type: 'button', 'aria-pressed': section === key, disabled: pending,
              onClick: () => { setSection(key); setNotice(null) },
            }, h(Icon), t(key === 'custom' && editingTitle ? 'sources.editTitle' : 'sources.' + key),
            key === 'active' && h('span', { className: 'pw-tab-count' }, list.length)))),
        notice && h('div', {
          className: notice.tone === 'error' ? 'pw-notice pw-notice-error' : 'pw-notice',
          role: notice.tone === 'error' ? 'alert' : 'status',
        }, notice.text),
        section === 'journal' && h(JournalFinder, { t, pending, isConfigured, onAdd: addPresets }),
        h('section', { className: 'pw-presets', hidden: section !== 'presets', 'aria-label': t('presets.title') },
          h('div', { className: 'pw-source-scroll' },
            h('div', { className: 'pw-hint' }, t('presets.hint')),
            ['learning', 'statistics', 'engineering', 'journals', 'applications', 'conferences', ...catalog ? [] : ['openreview']].map(group => {
              const items = presets.filter(p => p.group === group)
              return items.length > 0 && h('div', { key: group, className: 'pw-preset-group' },
                h('h3', { className: 'pw-preset-heading' }, t('presets.' + group),
                  group === 'journals' && h('button', { type: 'button', className: 'pw-link-btn', onClick: () => { setSection('journal'); setNotice(null) } }, h(IconPlus), t('sources.journal'))),
                h('div', { className: items.length % 3 === 0 ? 'pw-preset-options' : 'pw-preset-options pw-preset-pairs' }, items.map(presetCard)),
                group === 'conferences' && h('div', { className: 'pw-hint' }, t('catalog.allHint')),
                group === 'openreview' && h('div', { className: 'pw-hint' }, t('sources.reviewHint')))
            }),
            catalog && h('div', { className: 'pw-preset-group' },
              h('h3', { className: 'pw-preset-heading' }, t('catalog.title')),
              h('div', { className: 'pw-catalog-controls' },
                ...[['reviewCatalog', 'OpenReview'], ['cvfCatalog', 'CVF Open Access'], ['pmlrCatalog', 'PMLR']].map(([group, label]) => h('button', {
                  key: group, type: 'button', className: 'pw-btn', 'aria-pressed': catalogProvider === group,
                  onClick: () => { setCatalogProvider(group); setCatalogQuery(''); setCatalogLimit(36) },
                }, label)),
                h('button', { type: 'button', className: 'pw-link-btn', disabled: catalogBusy,
                  onClick: () => { void loadCatalog(true, true) } }, t('catalog.refresh'))),
              h('input', { className: 'pw-input pw-catalog-search', type: 'search', value: catalogQuery,
                placeholder: t('catalog.search'), 'aria-label': t('catalog.search'),
                onChange: event => { setCatalogQuery(event.target.value); setCatalogLimit(36) } }),
              h('div', { className: 'pw-hint' }, fill(t('catalog.count'), { count: catalogItems.length })),
              catalogError && h('div', { className: 'pw-hint', role: 'status' }, t('catalog.fallback')),
              catalogGroups.map(({ category, items }) => h('div', { key: category, className: 'pw-catalog-section' },
                h('h4', { className: 'pw-catalog-heading' }, t('catalog.' + category) + ' · ' + items.length),
                h('div', { className: 'pw-preset-options' }, items.slice(0, catalogLimit).map(presetCard)))),
              catalogGroups.some(group => group.items.length > catalogLimit) && h('button', { type: 'button', className: 'pw-btn',
                onClick: () => setCatalogLimit(n => n + 36) }, t('catalog.more')),
              h('div', { className: 'pw-hint' }, t('catalog.hint')),
              catalogProvider === 'pmlrCatalog' && h('div', { className: 'pw-hint' }, t('catalog.pmlrAll')))),
          h('div', { className: 'pw-preset-footer' },
            h('span', { 'aria-live': 'polite' }, fill(t('presets.selected'), { count: chosen.length })),
            chosen.length > 0 && h('button', {
              type: 'button', className: 'pw-link-btn', disabled: pending, onClick: () => setSelectedPresets([]),
            }, t('action.clear')),
            h('button', { type: 'button', className: 'pw-btn pw-btn-primary', disabled: pending || !chosen.length,
              onClick: () => { void addPresets() } }, h(IconPlus), pending ? t('action.saving') : t('presets.add')))),
        h('div', { className: 'pw-source-scroll pw-stack', hidden: section !== 'active' },
          h('div', { className: 'pw-list-head' },
            h('span', null, data.managed ? t('sources.managed') : t('sources.configured')),
            h('button', { type: 'button', className: 'pw-btn', disabled: pending || !data.managed, onClick: () => { void onResetSources() } }, t('action.reset'))),
          list.length === 0
            ? h('div', { className: 'pw-note' }, t('sources.empty'))
            : h('div', { className: 'pw-list' },
              list.map((source) => h('div', { key: source.id, className: 'pw-src-card' },
                h('div', { className: 'pw-src-head' },
                  h('span', { className: 'pw-tile', 'aria-hidden': true }, h(source.issn || source.stream ? IconLibrary : IconSliders)),
                  h('div', { className: 'pw-src-name' }, source.title),
                  h('button', { type: 'button', className: 'pw-btn', disabled: pending, onClick: () => startEdit(source) }, t('action.edit')),
                  h('button', { type: 'button', className: 'pw-btn', disabled: pending, onClick: () => { void onRemove(source.id) } }, t('action.remove'))),
                source.issn || source.stream ? h(JournalStatus, { t, source, record: records?.find(r => r.id === source.id) })
                  : h('div', { className: 'pw-src-url' }, `${source.kind} · ${source.id} · ${source.url}`),
                Array.isArray(source.keywords) && source.keywords.length > 0
                  ? h('div', { className: 'pw-src-url' }, `${t('sources.keywords')}: ${source.keywords.join(', ')}`)
                  : null)))),
        h('div', { className: 'pw-source-scroll pw-stack', hidden: section !== 'custom' },
          h('div', { className: 'pw-form' },
            h('div', { className: 'pw-form-title' }, t(editingTitle ? 'sources.editTitle' : 'sources.addTitle')),
            h('div', { className: 'pw-form-row' },
              h('label', { className: 'pw-label' }, t('sources.kind')),
              h('select', { value: draft.kind, onChange: set('kind'), disabled: ['dblp', 'journal', 'conference', 'cvf', 'review-catalog'].includes(draft.kind) },
                draft.kind === 'dblp' && h('option', { value: 'dblp' }, 'DBLP'),
                draft.kind === 'journal' && h('option', { value: 'journal' }, t('sources.kindJournal')),
                ['conference', 'cvf', 'review-catalog'].includes(draft.kind) && h('option', { value: draft.kind }, t('sources.kindConference')),
                h('option', { value: 'feed' }, t('sources.kindFeed')),
                h('option', { value: 'listing' }, t('sources.kindListing')),
                h('option', { value: 'pmlr' }, t('sources.kindPmlr'))),
              h('div', { className: 'pw-hint' }, t({
                dblp: 'dblp.hint', journal: 'journal.edit', feed: 'sources.kindFeedHint',
                conference: 'sources.kindConferenceHint',
                listing: 'sources.kindListingHint',
                pmlr: 'sources.kindPmlrHint', cvf: 'sources.kindConferenceHint', 'review-catalog': 'sources.kindConferenceHint',
              }[draft.kind]))),
            h('div', { className: 'pw-form-row' },
              h('label', { className: 'pw-label' }, draft.kind === 'journal' ? 'ISSN' : t('sources.url')),
              draft.kind === 'journal' ? h('input', { readOnly: true, value: editing.issns.join(' / ') })
                : h('input', { type: 'url', value: draft.url, readOnly: ['dblp', 'conference', 'cvf', 'review-catalog'].includes(draft.kind), placeholder: t('sources.urlHint'), onChange: set('url') })),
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
              h('input', { type: 'text', value: draft.id, placeholder: t('sources.idHint'), disabled: editingTitle, onChange: set('id') })),
            h('div', { className: 'pw-form-row' },
              h('label', { className: 'pw-label' }, t('sources.keywords')),
              h('input', { type: 'text', value: draft.keywords, placeholder: t('sources.keywordsHint'), onChange: set('keywords') })),
            h('div', { className: 'pw-form-actions' },
              h('button', { type: 'button', className: 'pw-btn pw-btn-primary', disabled: pending || draft.url.trim().length === 0, onClick: () => { void onAdd() } },
                pending ? (editingTitle ? t('action.saving') : t('action.adding')) : (editingTitle ? t('action.save') : t('action.add'))),
              editingTitle && h('button', { type: 'button', className: 'pw-btn', disabled: pending, onClick: cancelEdit }, t('action.cancel')))),
          h('div', { className: 'pw-form' },
            h('div', { className: 'pw-form-title' }, t('sources.smartTitle')),
            h('div', { className: 'pw-form-row' },
              h('textarea', {
                className: 'pw-smart-input', rows: 3,
                value: smartText,
                placeholder: t('sources.smartHint'),
                onChange: (event) => setSmartText(event.target.value),
              })),
            h('div', { className: 'pw-form-actions' },
              h('button', { type: 'button', className: 'pw-btn pw-btn-primary', disabled: smartBusy || smartText.trim().length === 0, onClick: () => { void sendSmart() } },
                smartBusy ? t('sources.smartSending') : t('sources.smartSend'))))))
    }

    /** Chat-bubble glyph for the send-to-conversation card action. */
    function IconChat() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
      },
      h('path', {
        d: 'M2.5 3.5h11v7h-5.6l-3.2 2.6V10.5H2.5z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round',
      }))
    }

    /** Open book beside a publication name and the save action. */
    function IconLibrary() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, focusable: 'false',
      },
      h('path', {
        d: 'M8 4Q5.5 2 1.5 3v9Q5.5 11 8 13q2.5-2 6.5-1V3Q10.5 2 8 4v9',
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
          dockToggle: () => ({ collapse: t('dock.collapse'), expand: t('dock.expand') }),
          content: () => h(PaperWatchBody, { t, sessions: ctx.sessions, onLibrary(id) {
            window.sessionStorage.setItem('uqmr.openLibraryPaper', id)
            ctx.panels.openPanel('@deepseek-ai/dsh-paper-management')
          } }),
        }), 'paper-watch: dock panel')
      },
    }
  },
})
