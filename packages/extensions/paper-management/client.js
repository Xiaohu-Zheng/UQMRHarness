/**
 * Paper management — browser half.
 *
 * Registers a right-Sidebar page type ("论文管理") with a guide entry, and its
 * body: the library (search, filters, grid/list views, paging), one paper's
 * detail and edit form, the two hierarchical category trees ("我的文献" and
 * "UQMR文献": a tree sidebar beside the papers attached to the selected
 * node), and the PDF-root settings.
 *
 * Everything is read from the Host over document-relative JSON routes served
 * by the same web server, so the panel works in the served Web page and in
 * the Desktop window (whose protocol handler forwards unknown paths to its
 * Host). Library/tree/settings changes made elsewhere — including by
 * the paper-watch panel and the `paper_library` tool — arrive over the
 * plugin's event stream and refresh the visible view.
 *
 * React and the shared Markdown renderer come from the browser module table.
 */

window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-paper-management',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** This plugin's identity: package name, panel id, and locale namespace. */
    const ID = '@deepseek-ai/dsh-paper-management'
    const NS = 'paperManagement'

    /** Papers per page, in either view mode. */
    const PAGE_SIZE = 30

    /** Copy for the two shipped languages; the locale service falls back to English. */
    const zh = {
      'access.title': "机构访问与全文授权",
      'access.hint': "选择平台后，在出版商页面选择学校并登录。启用后，公开下载失败时会尝试机构访问。实际权限由学校订阅决定。",
      'access.web': "机构会话仅限桌面端。浏览器登录后可手动下载并上传 PDF。",
      'access.login': "打开登录",
      'access.reopen': "重新登录",
      'access.clear': "清除会话",
      'access.on': "已启用",
      'access.problem': "无法完成操作，请重试或使用外部浏览器。",
      'access.expired': "未获取全文，请检查机构登录及订阅权限，或手动上传 PDF。",
      'access.email': "Unpaywall 联系邮箱",
      'access.emailHint': "启用后，本机会保存邮箱，向 Unpaywall 发送邮箱和 DOI 查找开放 PDF。停用将删除邮箱。",
      'access.enable': "启用",
      'access.disable': "停用",
      'access.change': "更新邮箱",
      'access.open': "在浏览器打开",
      'access.restart': "各平台会话独立保存。重启后需重新打开平台以启用下载。",
      'graph.title': "引用与相关论文",
      'graph.go': "查看图谱",
      'graph.again': "刷新",
      'graph.hint': "按需向 OpenAlex 查询 DOI，缺少 DOI 时使用标题。",
      'graph.references': "参考文献",
      'graph.citing': "引用本文",
      'graph.related': "相关推荐",
      'graph.loading': "正在加载文献关系…",
      'graph.missing': "没有唯一匹配，请在编辑页填写 DOI 链接。",
      'graph.error': "OpenAlex 暂时不可用，请稍后重试。",
      'graph.partial': "部分关系未能加载，可稍后刷新。",
      'graph.empty': "暂无可展示的论文。",
      'graph.cites': "被引",
      'graph.year': "年度被引",
      'graph.save': "加入文献库",
      'graph.added': "已入库",
      'graph.failed': "保存失败，重试",
      'graph.focus': "本文",
      'graph.note': "箭头指向被引用论文，虚线表示相关性。每组最多列出 20 篇。",
      'graph.previous': "上一篇",
      'graph.next': "下一篇",
      'dock.collapse': '收起侧栏', 'dock.expand': '展开侧栏',
      'paperTool.abstract': '摘要',
      'paperTool.noAbstract': '暂无摘要。可在编辑论文中补充。',
      'paperTool.send': '发送给对话',
      'paperTool.sendLead': '请分析这篇论文，概括核心问题、方法、实验结论和局限。请区分论文原文和你的判断，标明可核对的依据。',
      'paperTool.analyse': '归档分析',
      'paperTool.analysing': '正在评估归档价值…',
      'paperTool.again': '重新分析',
      'paperTool.worth': '值得归档',
      'paperTool.maybe': '待定',
      'paperTool.pass': '不建议归档',
      'paperTool.confidence': '置信度',
      'paperTool.keywords': '主题词评分',
      'paperTool.target': '建议分类',
      'paperTool.failed': '归档分析失败，请确认已启用论文监测后重试。',
      'paperTool.titleOnly': '缺少摘要，仅根据标题分析。',
      'plan.make': '制定方案',
      'plan.view': '查看方案',
      'plan.approve': '审定通过',
      'plan.run': '发送执行',
      'reader.Title': '复现归档方案',
      'reader.Save': '保存方案',
      'reader.Saved': '方案已保存。内容有改动，之前的审定已撤销，需重新审定。',
      'reader.Back': '返回{origin}',
      'reader.Source': '源码',
      'reader.Preview': '预览',
      'reader.Reload': '重新读取',
      'reader.Reloaded': '已读取最新方案',
      'reader.Dirty': '未保存',
      'reader.Discard': '方案有未保存的编辑或未发送的修改要求，确定放弃吗？',
      'reader.Conflict': '方案文件已变化。请先复制需要保留的内容，再重新读取。',
      'reader.Switched': '会话或工作区已切换。请回到原会话，或返回列表重新打开方案。',
      'reader.Empty': '方案内容为空，可切换到源码编辑。',
      'reader.SaveFirst': '请先保存方案，再发给对话修改',
      'reader.Revision': '修改方案',
      'reader.Scope': '修改范围',
      'reader.Whole': '全文',
      'reader.Selection': '选中内容',
      'reader.Tip': '划选段落，可让对话只修改选中内容',
      'reader.Placeholder': '希望如何修改？例如，补充表 2 的复现实验，注明随机种子和评价指标。',
      'reader.Steps': '细化复现步骤',
      'reader.StepsText': '将复现步骤拆成可执行的任务，逐项列出输入、操作和预期输出。',
      'reader.Data': '补充数据来源',
      'reader.DataText': '补充数据集的获取方式、预处理流程和训练集与测试集的划分依据。',
      'reader.Criteria': '完善验收标准',
      'reader.CriteriaText': '对照论文中的实验结果，列出评价指标、参考值和可接受的误差范围。',
      'reader.Review': '预览消息',
      'reader.Send': '发送到当前对话',
      'reader.Edit': '返回编辑',
      'reader.Close': '关闭修改面板',
      'reader.Request': '修改要求',
      'reader.EditLead': '请读取下列复现归档方案，按指定范围和要求修改原文件，保留无关内容。完成后概述改动。只修改方案，不执行复现或归档。',
      'reader.RefreshHint': '智能体完成后，点击「重新读取」查看修改。',
      'reader.Section': '章节「{title}」',
      'reader.Long': '选中内容超过 4,000 字符，请缩短选区或选择章节。',
      'reader.CloseDraft': '放弃未发送的修改要求？',
      'reader.EditButton': '发给对话修改',
      'reader.EditSent': '方案修改任务已发送到当前会话',
      'reader.Detail': '论文详情',
      'reader.Size': '方案内容不能为空，且须小于 1 MB。',
      'reader.File': '方案文件',
      'reader.Paper': '论文',
      'plan.missing': '尚无方案，请先制定方案，待智能体写入后再查看。',
      'plan.changed': '方案或工作区已变化，请重新查看并审定。',
      'plan.review': '请阅读方案，确认后点击“审定通过”。',
      'plan.approved': '已审定。点击“发送执行”后才会开始执行。',
      'plan.sent': '任务已发送到当前会话。',
      'plan.workspace': '请先打开工作区中的会话。',
      'plan.error': '操作失败，请检查工作区或稍后重试。',
      'pdf.noSource': '没有可用的 PDF 下载地址，请在详情中补充 PDF 链接或上传文件。',
      'pdf.storage': '无法保存 PDF，请检查 PDF 存储根目录、写入权限或同名文件。',
      'pdf.network': 'PDF 下载失败，来源连接中断或拒绝访问。请稍后重试，或在详情中上传。',
      'pdf.invalid': '来源返回的文件不完整或不是 PDF，未保存。请重试或手动上传。',
      'pdf.tooLarge': 'PDF 超过 64 MiB 的存储上限，未保存。',
      'pdf.downloading': '正在下载并校验 PDF…',
      'pdf.saved': 'PDF 已保存到本地。',
      'plan.fallback': '打开原文',
      'plan.local': '先用 paper_library 的 get 查询 PDF。远程会话请用 export_pdf 将缓存传到工作区后读取。没有本地文件或无法读取时再尝试备用链接，仍不可用请提示我上传文件，切勿推测论文内容。',
      'plan.lead': '请先通读论文 PDF，分析算法、数据集和实验设置，再把复现与归档方案写入当前工作区下指定的 Markdown 文件（必要时创建目录）。包括复现步骤、数据获取或模拟方法、结果对比标准、目标归档分类和交付文件。只制定方案，等待我审定后再执行。',
      'plan.execute': '请按已审定的方案依次执行算法复现验证、标准化开发、版权头更新、代码审查和归档。按顺序使用以下技能。',
      'plan.loading': '处理中…',
      'type.title': '论文管理',
      'status.loading': '正在读取文献库…',
      'status.error': '读取失败',
      'status.problem': '提示',
      'tab.library': '文献库',
      'tab.dicts': '我的文献',
      'tab.taxonomy': 'UQMR文献',
      'tab.settings': '设置',
      'action.add': '添加论文',
      'action.adding': '添加中…',
      'action.edit': '编辑',
      'action.save': '保存',
      'action.saving': '保存中…',
      'action.delete': '删除',
      'action.deleting': '删除中…',
      'action.back': '返回',
      'action.retry': '重试',
      'action.stillAdd': '仍要添加',
      'action.confirmDelete': '确定删除这篇论文吗？',
      'search.placeholder': '搜索标题、摘要、作者、关键词…',
      'filter.direction': '全部方向',
      'filter.source': '全部来源',
      'source.manual': '手动',
      'source.monitor': '监测',
      'source.search': '检索',
      'source.pending': '归档队列',
      'archive.none': '未归档',
      'archive.status': '归档状态',
      'archive.pending': '待归档',
      'archive.archived': '已归档',
      'view.grid': '网格',
      'view.list': '列表',
      'paper.count': '共 {total} 篇',
      'paper.empty': '文献库还是空的。点「添加论文」手动录入，或到论文监测面板把感兴趣的论文一键保存进来。',
      'empty.title': '文献库还没有论文',
      'paper.searchEmpty': '没有匹配「{query}」的论文。',
      'paper.sourceEmpty': '还没有来自「{source}」的论文。',
      'paper.authors': '作者',
      'paper.link': '链接',
      'paper.codeLink': '代码',
      'paper.keywords': '关键词',
      'paper.publicationDate': '发表日期',
      'paper.source': '来源',
      'paper.createdAt': '录入时间',
      'paper.updatedAt': '更新时间',
      'form.addTitle': '添加论文',
      'form.editTitle': '编辑论文',
      'form.title': '标题',
      'form.titleRequired': '标题必填',
      'form.link': '论文链接',
      'form.codeLink': '代码链接',
      'form.direction': '我的文献',
      'form.directionHint': '选择分类或自由输入。保存时会关联同名分类。',
      'form.directionPlaceholder': '选择分类或输入方向',
      'form.previousDirections': '已用方向',
      'form.taxonomyRef': 'UQMR文献',
      'form.taxonomyRefHint': '选择 UQMR 预置分类，保存时自动关联。',
      'form.taxonomyNone': '未对齐',
      'form.abstract': '摘要',
      'form.keywords': '关键词',
      'form.keywordsHint': '逗号分隔',
      'form.authors': '作者',
      'form.authorsHint': '逗号分隔',
      'form.publicationDate': '发表日期',
      'form.notes': '备注',
      'dup.title': '发现重复论文',
      'dup.byTitle': '库中已有同标题论文',
      'dup.bySourceRef': '库中已有同来源论文',
      'dup.existing': '已有',
      'tree.all': '全部文献',
      'tree.uncategorized': '未分类',
      'tree.addRoot': '新建分类',
      'tree.addChild': '新建子分类',
      'tree.rename': '重命名',
      'tree.remove': '删除分类',
      'tree.promptName': '分类名称：',
      'tree.confirm': '确认',
      'tree.cancel': '取消',
      'tree.collapseSide': '收起分类栏',
      'tree.expandSide': '展开分类栏',
      'tree.drag': '按住论文卡片，拖到目标分类',
      'tree.moved': '已移至「{name}」',
      'tree.collapse': '折叠子分类',
      'tree.expand': '展开子分类',
      'tree.confirmRemove': '删除分类「{name}」？其子分类将一并删除，相关文献的此归属会被移除（论文本身保留）。',
      'tree.empty': '这里还没有文献。',
      'settings.title': '设置',
      'settings.pdfRoot': 'PDF 存储根目录',
      'settings.pdfRootHint': 'PDF 文件存放在此目录下（以 <论文ID>.pdf 命名）。留空使用默认位置；修改立即生效，已有记录的相对路径不变。',
      'settings.pdfRootSource.user': '用户自定义',
      'settings.pdfRootSource.config': '配置指定',
      'settings.pdfRootSource.default': '默认位置',
      'settings.placeholder': '例如 D:\\Papers 或 ~/Documents/papers',
      'settings.save': '保存',
      'settings.reset': '恢复默认',
      'settings.saved': '已保存，新的 PDF 根目录已生效。',
      'settings.resetDone': '已恢复默认 PDF 根目录。',
      'settings.current': '当前生效',
      'settings.migrate': '从原位置搬移 PDF',
      'settings.migrateHint': '把上一个根目录中仍被引用的 PDF 复制到当前生效根目录；原文件保留。',
      'settings.migrated': '搬移完成：{moved} 个已复制，{skipped} 个已存在，{missing} 个缺失。',
      'detail.categories': '分类归属',
      'detail.openPdf': '打开 PDF',
      'pdf.local': '查看本地 PDF',
      'pdf.download': '下载 PDF',
      'pdf.path': '本地文件',
      'detail.uploadPdf': '上传 PDF',
      'detail.uploading': '上传中…',
      'detail.section.abstract': '摘要',
      'detail.section.notes': '备注',
      'notice.pdfSaved': 'PDF 已保存。',
      'error.auth': '需要登录后才能访问。',
      'a11y.tabs': '论文管理视图',
      'a11y.list': '论文列表',
    }

    /** English copy for the same keys. */
    const en = {
      'access.title': "Institutional access",
      'access.hint': "Choose your institution on the publisher page. After public downloads fail, enabled profiles try your institution’s subscriptions.",
      'access.web': "Institutional sessions require the desktop app. In a browser, download and upload the PDF manually.",
      'access.login': "Sign in",
      'access.reopen': "Sign in again",
      'access.clear': "Clear session",
      'access.on': "Enabled",
      'access.problem': "Could not complete this action. Retry or use an external browser.",
      'access.expired': "Check institutional sign-in and access or upload the PDF manually.",
      'access.email': "Unpaywall contact email",
      'access.emailHint': "Your email is stored locally and sent with the DOI to find open PDFs. Disable to delete it.",
      'access.enable': "Enable",
      'access.disable': "Disable",
      'access.change': "Update email",
      'access.open': "Open in browser",
      'access.restart': "Profiles are isolated. Reopen each portal after restart to enable downloads.",
      'graph.title': "Citations and discovery",
      'graph.go': "Explore graph",
      'graph.again': "Refresh",
      'graph.hint': "Query OpenAlex by DOI or, when unavailable, title.",
      'graph.references': "References",
      'graph.citing': "Citing works",
      'graph.related': "Related",
      'graph.loading': "Loading connections…",
      'graph.missing': "No unique match. Add a DOI link to the paper.",
      'graph.error': "OpenAlex unavailable. Try again later.",
      'graph.partial': "Some connections are unavailable. Retry later.",
      'graph.empty': "No works to show.",
      'graph.cites': "Citations",
      'graph.year': "Citations by year",
      'graph.save': "Add to library",
      'graph.added': "In library",
      'graph.failed': "Retry save",
      'graph.focus': "This paper",
      'graph.note': "Arrows point to cited works. Dashes show similarity. Up to 20 works per group.",
      'graph.previous': "Previous",
      'graph.next': "Next",
      'dock.collapse': 'Collapse panel', 'dock.expand': 'Expand panel',
      'paperTool.abstract': 'Abstract',
      'paperTool.noAbstract': 'No abstract yet. Add one in Edit paper.',
      'paperTool.send': 'Send to chat',
      'paperTool.sendLead': 'Analyse this paper’s question, methods, experimental results and limitations. Cite evidence and distinguish findings from interpretation.',
      'paperTool.analyse': 'Assess',
      'paperTool.analysing': 'Assessing archive value…',
      'paperTool.again': 'Reassess',
      'paperTool.worth': 'Worth archiving',
      'paperTool.maybe': 'Undecided',
      'paperTool.pass': 'Skip archiving',
      'paperTool.confidence': 'Confidence',
      'paperTool.keywords': 'Keyword score',
      'paperTool.target': 'Suggested category',
      'paperTool.failed': 'Archive analysis failed. Check that Paper Watch is enabled and retry.',
      'paperTool.titleOnly': 'No abstract available. Based on the title only.',
      'plan.make': 'Draft plan',
      'plan.view': 'View plan',
      'plan.approve': 'Approve',
      'plan.run': 'Send for execution',
      'reader.Title': 'Reproduction and archive plan',
      'reader.Save': 'Save plan',
      'reader.Saved': 'Plan saved. The content changed, so a previous approval was cleared — approve again before executing.',
      'reader.Back': 'Back to {origin}',
      'reader.Source': 'Source',
      'reader.Preview': 'Preview',
      'reader.Reload': 'Reload file',
      'reader.Reloaded': 'Latest plan loaded',
      'reader.Dirty': 'Unsaved',
      'reader.Discard': 'Discard unsaved edits or unsent revision instructions?',
      'reader.Conflict': 'The file has changed. Copy any edits you want to keep, then reload it.',
      'reader.Switched': 'The session or workspace changed. Return to the original chat or reopen the plan from the library.',
      'reader.Empty': 'This plan is empty. Switch to Source to edit it.',
      'reader.SaveFirst': 'Save the plan before requesting edits',
      'reader.Revision': 'Revise plan',
      'reader.Scope': 'Scope',
      'reader.Whole': 'Whole plan',
      'reader.Selection': 'Selection',
      'reader.Tip': 'Highlight a passage to revise just that part.',
      'reader.Placeholder': 'Describe your changes, e.g. add a reproduction of Table 2 with seeds and evaluation metrics.',
      'reader.Steps': 'Expand steps',
      'reader.StepsText': 'Break down the reproduction into tasks with inputs, actions and expected outputs.',
      'reader.Data': 'Data sources',
      'reader.DataText': 'Specify dataset access, preprocessing, and how training and test sets are split.',
      'reader.Criteria': 'Acceptance criteria',
      'reader.CriteriaText': 'List evaluation metrics, reference values from the paper and acceptable error ranges.',
      'reader.Review': 'Preview message',
      'reader.Send': 'Send to current chat',
      'reader.Edit': 'Edit instructions',
      'reader.Close': 'Close revision panel',
      'reader.Request': 'Instructions',
      'reader.EditLead': 'Read the following plan and edit the original file within the requested scope. Preserve unrelated content and summarise the changes. Do not run the reproduction or archive the paper.',
      'reader.RefreshHint': 'Reload the file after the agent finishes.',
      'reader.Section': 'Section “{title}”',
      'reader.Long': 'Select up to 4,000 characters or choose a section.',
      'reader.CloseDraft': 'Discard the unsent instructions?',
      'reader.EditButton': 'Send to chat for edits',
      'reader.EditSent': 'Plan revision task sent to the current conversation',
      'reader.Detail': 'paper details',
      'reader.Size': 'Enter a non-empty plan smaller than 1 MB.',
      'reader.File': 'Plan file',
      'reader.Paper': 'Paper',
      'plan.missing': 'No plan yet. Draft one and check again after the assistant saves it.',
      'plan.changed': 'The plan or workspace changed. Review the current version again.',
      'plan.review': 'Review the plan before clicking Approve.',
      'plan.approved': 'Approved. Click Send for execution to start.',
      'plan.sent': 'Sent to the current conversation.',
      'plan.workspace': 'Open a conversation in a workspace first.',
      'plan.error': 'Check the workspace or try again later.',
      'pdf.noSource': 'No PDF download URL. Add a PDF link or upload a file in paper details.',
      'pdf.storage': 'Could not save the PDF. Check the PDF folder, permissions or an existing file with the same name.',
      'pdf.network': 'The PDF source was unreachable or denied access. Retry later or upload a copy in paper details.',
      'pdf.invalid': 'The file was incomplete or was not a PDF. Retry or upload a copy.',
      'pdf.tooLarge': 'The PDF exceeds the 64 MiB storage limit.',
      'pdf.downloading': 'Downloading and checking the PDF…',
      'pdf.saved': 'PDF saved locally.',
      'plan.fallback': 'Open original',
      'plan.local': 'Use paper_library get first. In SSH sessions use export_pdf to copy the cached PDF into the workspace. Use the fallback links only if needed. Ask for an upload if unavailable. Do not infer the contents.',
      'plan.lead': 'Read the full PDF and analyse the algorithm, datasets and experiments. Write the reproduction and archive plan to the specified workspace Markdown file. Create its directory if needed. Include steps, data acquisition or simulation, comparison criteria, target category and deliverables. Wait for approval before executing.',
      'plan.execute': 'Follow the approved plan to reproduce and verify the algorithm, develop the implementation, update headers, review and archive. Use these skills in order.',
      'plan.loading': 'Working…',
      'type.title': 'Papers',
      'status.loading': 'Loading the library…',
      'status.error': 'Failed to load',
      'status.problem': 'Notice',
      'tab.library': 'Library',
      'tab.dicts': 'My papers',
      'tab.taxonomy': 'UQMR papers',
      'tab.settings': 'Settings',
      'action.add': 'Add paper',
      'action.adding': 'Adding…',
      'action.edit': 'Edit',
      'action.save': 'Save',
      'action.saving': 'Saving…',
      'action.delete': 'Delete',
      'action.deleting': 'Deleting…',
      'action.back': 'Back',
      'action.retry': 'Retry',
      'action.stillAdd': 'Add anyway',
      'action.confirmDelete': 'Delete this paper?',
      'search.placeholder': 'Search titles, abstracts, authors, keywords…',
      'filter.direction': 'All directions',
      'filter.source': 'All sources',
      'source.manual': 'Manual',
      'source.monitor': 'Watch',
      'source.search': 'Search',
      'source.pending': 'Archive queue',
      'archive.status': 'Archive status',
      'archive.none': 'Unfiled',
      'archive.pending': 'Pending',
      'archive.archived': 'Archived',
      'view.grid': 'Grid',
      'view.list': 'List',
      'paper.count': '{total} papers',
      'paper.empty': 'The library is empty. Add a paper here, or save interesting ones from the paper watch panel.',
      'empty.title': 'No papers yet',
      'paper.searchEmpty': 'No papers match "{query}".',
      'paper.sourceEmpty': 'No papers from “{source}” yet.',
      'paper.authors': 'Authors',
      'paper.link': 'Link',
      'paper.codeLink': 'Code',
      'paper.keywords': 'Keywords',
      'paper.publicationDate': 'Published',
      'paper.source': 'Source',
      'paper.createdAt': 'Added',
      'paper.updatedAt': 'Updated',
      'form.addTitle': 'Add paper',
      'form.editTitle': 'Edit paper',
      'form.title': 'Title',
      'form.titleRequired': 'Title is required',
      'form.link': 'Paper link',
      'form.codeLink': 'Code link',
      'form.direction': 'My papers',
      'form.directionHint': 'Choose a category or enter a direction. Matching categories are linked on save.',
      'form.directionPlaceholder': 'Choose a category or enter a direction',
      'form.previousDirections': 'Saved directions',
      'form.taxonomyRef': 'UQMR papers',
      'form.taxonomyRefHint': 'Choose a preset UQMR category to link on save.',
      'form.taxonomyNone': 'Unaligned',
      'form.abstract': 'Abstract',
      'form.keywords': 'Keywords',
      'form.keywordsHint': 'comma separated',
      'form.authors': 'Authors',
      'form.authorsHint': 'comma separated',
      'form.publicationDate': 'Publication date',
      'form.notes': 'Notes',
      'dup.title': 'Duplicate found',
      'dup.byTitle': 'A paper with the same title is already in the library',
      'dup.bySourceRef': 'A paper from the same source is already in the library',
      'dup.existing': 'Existing',
      'tree.all': 'All papers',
      'tree.uncategorized': 'Uncategorized',
      'tree.addRoot': 'New category',
      'tree.addChild': 'New sub-category',
      'tree.rename': 'Rename',
      'tree.remove': 'Delete category',
      'tree.promptName': 'Category name:',
      'tree.confirm': 'Confirm',
      'tree.cancel': 'Cancel',
      'tree.collapseSide': 'Collapse the tree panel',
      'tree.expandSide': 'Expand the tree panel',
      'tree.drag': 'Drag a paper card to a category',
      'tree.moved': 'Moved to “{name}”',
      'tree.collapse': 'Collapse sub-categories',
      'tree.expand': 'Expand sub-categories',
      'tree.confirmRemove': 'Delete "{name}"? Its sub-categories are removed too, and papers lose this attachment (the papers stay).',
      'tree.empty': 'No papers here yet.',
      'settings.title': 'Settings',
      'settings.pdfRoot': 'PDF storage root',
      'settings.pdfRootHint': 'PDF files live under this directory (named <paper id>.pdf). Empty means the default location; changes take effect immediately and stored relative paths stay valid.',
      'settings.pdfRootSource.user': 'User-defined',
      'settings.pdfRootSource.config': 'From config',
      'settings.pdfRootSource.default': 'Default location',
      'settings.placeholder': 'e.g. D:\\Papers or ~/Documents/papers',
      'settings.save': 'Save',
      'settings.reset': 'Reset to default',
      'settings.saved': 'Saved. The new PDF root is in effect.',
      'settings.resetDone': 'Reset to the default PDF root.',
      'settings.current': 'In effect',
      'settings.migrate': 'Migrate PDFs from the previous root',
      'settings.migrateHint': 'Copy the PDFs still referenced from the previous root into the root now in effect; the old files are kept.',
      'settings.migrated': 'Migration done: {moved} copied, {skipped} already present, {missing} missing.',
      'detail.categories': 'Categories',
      'detail.openPdf': 'Open PDF',
      'pdf.local': 'View local PDF',
      'pdf.download': 'Download PDF',
      'pdf.path': 'Local file',
      'detail.uploadPdf': 'Upload PDF',
      'detail.uploading': 'Uploading…',
      'detail.section.abstract': 'Abstract',
      'detail.section.notes': 'Notes',
      'notice.pdfSaved': 'PDF saved.',
      'error.auth': 'Sign-in required.',
      'a11y.tabs': 'Paper management views',
      'a11y.list': 'Papers',
    }

    /** The plugin is served directly. Scope layout to the resizable dock. */
    const CSS = `
.pm-page {
  --pm-canvas: color-mix(in srgb, var(--dsw-alias-bg-base) 94%, var(--dsw-alias-state-business-primary) 6%);
  --pm-surface: var(--dsw-alias-bg-layer-2);
  --pm-ink: var(--dsw-alias-label-primary);
  --pm-muted: var(--dsw-alias-label-secondary);
  --pm-accent: var(--dsw-alias-brand-text);
  --pm-line: color-mix(in srgb, var(--pm-ink) 9%, transparent);
  --pm-soft: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, var(--pm-surface));
  --pm-edge: color-mix(in srgb, var(--dsw-alias-state-business-primary) 32%, var(--pm-line));
  --pm-shadow: 0 2px 5px rgb(31 24 61 / 4%), 0 1px 2px rgb(31 24 61 / 2%);
  container: pm-panel / inline-size;
  display: flex; flex-direction: column; height: 100%; min-width: 0; min-height: 0;
  color: var(--pm-ink); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5;
  background: var(--pm-canvas);
  border-radius: 14px; overflow: hidden;
}
.pm-page, .pm-page * { box-sizing: border-box; }
.pm-page :is(button, a, input, select, textarea):focus-visible { outline: 2px solid var(--pm-accent); outline-offset: 2px; }
.pm-page :is(button, select):disabled { opacity: .55; cursor: default; }
.pm-page :is(button, a, label.pm-btn) { transition: background-color .16s, color .16s, box-shadow .16s, border-color .16s, transform .16s; }
.pm-head { flex: none; display: flex; flex-direction: column; gap: 10px; max-height: 55%; overflow: auto; padding: 0 14px; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--pm-line); }
.pm-head:has(> :last-child:not(.pm-tabs)) { padding-bottom: 12px; }
.pm-tabs { display: flex; align-items: stretch; gap: clamp(6px, 2.5cqi, 24px); flex: none; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
.pm-tab:last-child { margin-inline-start: auto; }
.pm-tab { position: relative; display: inline-flex; flex: none; justify-content: center; align-items: center; gap: 6px; padding: 0 5px; min-height: 43px; color: var(--pm-muted); background: transparent; border: 0; font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; }
.pm-tab[aria-selected="true"] { color: var(--pm-accent); font-weight: 600; }
.pm-tab::after { content: ""; position: absolute; inset: auto 1px 0; height: 3px; background: currentColor; border-radius: 4px 4px 0 0; transform: scaleX(0); transition: transform .18s ease; }
.pm-tab[aria-selected="true"]::after { transform: scaleX(1); }
.pm-tab-count { padding: 0 6px; min-width: 19px; border-radius: 7px; background: var(--dsw-alias-interactive-bg-hover); font-size: 11px; font-weight: 600; line-height: 18px; font-variant-numeric: tabular-nums; }
.pm-tab[aria-selected="true"] .pm-tab-count { background: var(--pm-soft); }
.pm-page .pm-tab:focus-visible { outline-offset: -3px; border-radius: 8px; }
.pm-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 14px 14px 20px; scrollbar-width: thin; }
.pm-btn, .pm-icon-btn, .pm-link-btn { display: inline-flex; flex: none; justify-content: center; align-items: center; gap: 6px; padding: 0 12px; min-height: 32px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l3); background: var(--pm-surface); color: var(--pm-muted); font: inherit; font-size: 12px; font-weight: 500; line-height: 1.4; text-decoration: none; cursor: pointer; }
.pm-icon-btn, .pm-link-btn { padding: 0 8px; min-height: 29px; border: 0; background: transparent; }
.pm-icon-btn { width: 29px; padding: 0; }
.pm-btn-primary { min-height: 35px; border-color: transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); font-weight: 600; box-shadow: 0 3px 7px rgb(78 52 147 / 16%); }
.pm-page :is(button, .pm-btn, .pm-field) svg { width: 16px; height: 16px; flex: none; }
.pm-field, .pm-select, .pm-form :is(input, select, textarea) { min-width: 0; max-width: 100%; min-height: 36px; padding: 6px 10px; color: var(--pm-ink); border: 1px solid var(--dsw-alias-border-l3); border-radius: 10px; background: var(--pm-surface); font: inherit; transition: border-color .16s, box-shadow .16s; }
.pm-field { display: flex; align-items: center; gap: 7px; padding: 0 9px; color: var(--pm-muted); }
.pm-input { flex: 1; min-width: 0; padding: 0; border: none; background: transparent; color: var(--pm-ink); font: inherit; }
.pm-page .pm-field .pm-input:focus-visible { outline: 0; }
.pm-field:focus-within, .pm-form :is(input, select, textarea):focus { border-color: var(--pm-accent); box-shadow: 0 0 0 3px var(--pm-soft); }
.pm-page :is(input, textarea)::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.pm-select { font-size: 12px; cursor: pointer; }
.pm-form, .pm-card, .pm-detail { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 15px 16px; background: var(--pm-surface); border: 1px solid var(--pm-line); border-radius: 15px; box-shadow: var(--pm-shadow); }
.pm-card { transition: border-color .18s, box-shadow .18s, transform .18s; }
.pm-card:focus-within { border-color: var(--pm-edge); }
.pm-form { gap: 14px; }
.pm-form-title { color: var(--pm-ink); font-size: 15px; font-weight: 600; }
.pm-form-row { display: flex; flex-direction: column; gap: 5px; }
.pm-label { font-size: 12px; font-weight: 500; }
.pm-form :is(input, select, textarea) { width: 100%; background: var(--dsw-alias-bg-layer-1); }
.pm-form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pm-list-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--pm-muted); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.pm-list-head strong { color: var(--pm-ink); font-weight: 600; }
.pm-notice, .pm-status, .pm-error { font-size: 12px; line-height: 1.55; color: var(--pm-muted); overflow-wrap: anywhere; }
.pm-notice { padding: 9px 12px; border-radius: 10px; background: var(--pm-soft); }
.pm-error, .pm-notice-error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); }
.pm-empty { display: flex; flex-direction: column; align-items: center; gap: 9px; margin: 10% auto; padding: 0 16px; max-width: 350px; text-align: center; font-size: 13px; line-height: 1.65; color: var(--pm-muted); overflow-wrap: anywhere; }
.pm-empty-title { font-size: 15px; font-weight: 600; color: var(--pm-ink); }
.pm-stack { display: flex; flex-direction: column; gap: 10px; }
@media (hover: hover) {
  .pm-tab:hover { color: var(--pm-accent); }
  .pm-page :is(.pm-btn, .pm-icon-btn, .pm-link-btn):hover:not(:disabled) { background: var(--pm-soft); color: var(--pm-accent); }
  .pm-page .pm-btn.pm-btn-primary:hover:not(:disabled) { color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-static-deepseek-600); box-shadow: 0 4px 10px rgb(78 52 147 / 22%); }
  .pm-card:hover { border-color: var(--pm-edge); box-shadow: 0 5px 16px rgb(44 32 84 / 9%); }
}
@media (prefers-reduced-motion: no-preference) {
  .pm-page button:active:not(:disabled), .pm-btn:active { transform: scale(.975); }
  @media (hover: hover) { .pm-card:hover { transform: translateY(-2px); } }
}
@media (prefers-reduced-motion: reduce) {
  .pm-page *, .pm-page *::after { transition: none !important; animation: none !important; }
}
@media (pointer: coarse) {
  .pm-input, .pm-form :is(input, select, textarea) { font-size: 16px; }
  .pm-icon-btn, .pm-link-btn { min-height: 35px; }
}
@container pm-panel (max-width: 520px) {
  .pm-head, .pm-body { padding-inline: 10px; }
  .pm-tabs { gap: 6px; }
  .pm-tab { font-size: 12px; padding-inline: 4px; gap: 4px; }
  .pm-card, .pm-form { padding: 12px; }
}

/* The dock frame already displays the title. */
.pm-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.pm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 13px; }
.pm-upload { position: relative; }
.pm-upload input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.pm-upload:focus-within { outline: 2px solid var(--pm-accent); outline-offset: 2px; }
.pm-body:has(.pm-library-controls) { padding-top: 0; }
.pm-library-controls { position: sticky; top: 0; z-index: 1; margin: 0 -5px; padding: 14px 5px 13px; background: var(--pm-canvas); }
@media (max-height: 530px) { .pm-library-controls { position: static; } }
.pm-field { flex-basis: 170px; }
.pm-seg { display: inline-flex; padding: 3px; gap: 2px; border: 1px solid var(--pm-line); background: var(--pm-surface); border-radius: 10px; }
.pm-seg-btn { display: grid; place-items: center; width: 32px; height: 28px; padding: 0; color: var(--pm-muted); background: transparent; border: 0; border-radius: 7px; cursor: pointer; }
.pm-seg-btn[aria-pressed="true"] { color: var(--pm-accent); background: var(--pm-soft); }
.pm-spacer { flex-grow: 1; }
.pm-list-head { margin: 0 2px 10px; }
.pm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 12px; }
.pm-card { cursor: pointer; gap: 7px; }
.pm-card-top, .pm-card-foot, .pm-card-foot-actions, .pm-source, .pm-archive { display: flex; align-items: center; gap: 6px; min-width: 0; }
.pm-card-top { justify-content: space-between; gap: 10px; font-size: 11px; color: var(--pm-muted); font-variant-numeric: tabular-nums; }
.pm-card-date { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.pm-source { flex: none; color: var(--pm-accent); font-weight: 600; font-size: 12px; gap: 4px; }
.pm-source svg { width: 16px; height: 16px; }
.pm-source[data-source="manual"] { color: var(--pm-muted); }
.pm-source[data-source="search"] { color: var(--dsw-alias-state-business-primary); }
.pm-card-title { width: 100%; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; padding: 0; background: none; border: 0; color: var(--pm-ink); font: inherit; font-size: 14.5px; font-weight: 600; line-height: 1.45; text-align: left; cursor: pointer; }
.pm-card-meta { min-width: 0; color: var(--pm-muted); font-size: 12px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-card-chips, .pm-detail-chips, .pm-list-side { display: flex; align-items: center; gap: 5px; min-width: 0; }
.pm-chip { max-width: 100%; padding: 2px 8px; line-height: 17px; font-size: 11px; color: var(--pm-accent); background: var(--pm-soft); border-radius: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-chip-muted { color: var(--pm-muted); background: var(--dsw-alias-interactive-bg-hover); }
.pm-card-foot { margin-top: auto; padding-top: 6px; border-top: 1px solid var(--pm-line); }
.pm-grid .pm-card { padding-bottom: 9px; }
.pm-card-foot-actions { flex: none; gap: 1px; margin-inline-start: auto; }
.pm-archive { display: inline-flex; flex: none; gap: 4px; padding: 3px 8px; font-size: 11.5px; font-weight: 550; border-radius: 99px; color: var(--pm-muted); background: color-mix(in srgb, currentColor 8%, var(--pm-surface)); white-space: nowrap; }
.pm-archive svg { width: 13px; height: 13px; }
.pm-archive[data-state="archived"] { color: color-mix(in srgb, #00976e 72%, var(--pm-ink)); background: color-mix(in srgb, #12b886 13%, var(--pm-surface)); }
.pm-archive[data-state="pending"] { color: color-mix(in srgb, #cc8000 70%, var(--pm-ink)); background: color-mix(in srgb, #f5ac22 16%, var(--pm-surface)); }
.pm-card-foot .pm-card-date { color: var(--pm-muted); font-size: 11px; }
.pm-card-foot-actions .pm-archive { margin-inline-end: 5px; }
.pm-list-card .pm-card-foot-actions { max-width: 100%; flex-wrap: wrap; justify-content: end; }
.pm-list-card { flex-flow: row wrap; align-items: center; gap: 7px 10px; padding: 12px 13px 7px; }
.pm-paper-tools { container: pm-tools / inline-size; width: 100%; min-width: 0; grid-column: 1 / -1; padding-top: 5px; border-top: 1px solid var(--pm-line); cursor: default; }
.pm-tool-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 12px; }
.pm-reading, .pm-workflow { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; min-width: 0; }
.pm-workflow { padding: 3px; border-radius: 10px; background: color-mix(in srgb, var(--pm-soft) 46%, var(--pm-surface)); }
.pm-tool-row .pm-link-btn { padding: 0 6px; gap: 4px; min-height: 28px; font-weight: 500; border-radius: 7px; overflow-wrap: anywhere; }
.pm-tool-row [aria-expanded="true"], .pm-tool-row [data-action="analyse"] { color: var(--pm-accent); font-weight: 600; }
.pm-tool-row [aria-expanded="true"] { background: var(--pm-soft); box-shadow: inset 0 0 0 1px var(--pm-edge); }
.pm-page .pm-tool-row svg { width: 14px; height: 14px; }
.pm-page .pm-tool-row .pm-pdf-file { width: 18px; height: 18px; color: #dc343c; }
.pm-tool-row [data-local="false"] svg { color: var(--dsw-alias-state-error-primary); }
.pm-tool-row [data-local="true"] { padding-inline: 8px; background: var(--pm-soft); color: var(--pm-accent); font-weight: 600; }
.pm-page .pm-tool-row [data-local="true"]:hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--pm-accent); }
.pm-paper-tools .pm-row { margin-top: 6px; user-select: text; }
.pm-tool-panel { margin-block: 8px 4px; border-radius: 10px; padding: 10px 12px; font-size: 12px; line-height: 1.75; overflow-wrap: anywhere; background: var(--pm-canvas); user-select: text; }
.pm-assessment-head { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 9px; margin-bottom: 4px; color: var(--pm-muted); }
.pm-assessment-head strong { color: var(--pm-accent); }
.pm-assessment-head button { margin-inline-start: auto; }
.pm-assessment ul { margin: 4px 0 0; padding-inline-start: 17px; }
.pm-assessment li::marker { color: var(--pm-accent); }
@container pm-tools (max-width: 650px) {
  .pm-reading, .pm-workflow { width: 100%; }
  .pm-reading { gap: 5px; }
  .pm-workflow { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .pm-tool-row .pm-link-btn { padding-inline: 4px; }
}
@container pm-tools (max-width: 342px) {
  .pm-reading { justify-content: space-between; gap: 1px; }
  .pm-workflow .pm-link-btn { flex-direction: column; padding: 6px 1px; gap: 3px; }
  .pm-reading .pm-link-btn { padding-inline: 2px; }
}
@container pm-tools (max-width: 220px) {
  .pm-reading, .pm-workflow { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pm-reading .pm-link-btn:first-child { grid-column: 1 / -1; }
}
.pm-tool-row [data-action="run"] { color: var(--pm-accent); background: var(--pm-soft); }
.pm-tool-status { font-size: 12px; line-height: 1.6; color: var(--pm-muted); margin-block: 5px; overflow-wrap: anywhere; }
.pm-tool-status a { margin-inline: 5px; color: var(--pm-accent); }
.pm-body[hidden] { display: none; }
.pm-reader .pm-empty { margin: auto; }
.pm-spin { width: 13px; height: 13px; border: 1.5px solid color-mix(in srgb, currentColor 24%, transparent); border-top-color: currentColor; border-radius: 50%; animation: pm-spin .7s linear infinite; }
@keyframes pm-spin { to { transform: rotate(360deg); } }
.pm-reader { display: flex; flex-direction: column; min-height: 0; flex: 1; background: var(--pm-surface); color: var(--pm-ink); }
.pm-reader-top, .pm-reader-file, .pm-reader-foot, .pm-revise-head, .pm-revise-actions {
  display: flex; flex: none; align-items: center; gap: 9px; min-width: 0;
}
.pm-reader-top { padding: 10px 18px 10px 9px; border-bottom: 1px solid var(--pm-line); }
.pm-reader-top > button { color: var(--pm-accent); font-weight: 600; }
.pm-reader-modes { display: flex; flex: none; padding: 3px; gap: 2px; background: var(--dsw-alias-interactive-bg-hover); border-radius: 11px; }
.pm-reader-modes button { min-width: 72px; }
.pm-reader-modes button[aria-pressed=true] { background: var(--pm-surface); color: var(--pm-accent); font-weight: 600; box-shadow: 0 1px 4px rgb(34 23 76 / 13%); }
.pm-reader-file { flex: 1; gap: 6px; color: var(--pm-muted); font-size: 12px; }
.pm-doc-icon svg, .pm-revise-head > svg, .pm-reader .pm-empty > svg { flex: none; width: 17px; height: 17px; }
.pm-doc-icon { display: grid; place-items: center; color: var(--pm-accent); }
.pm-file-text { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-unsaved { flex: none; color: var(--pm-accent); font-weight: 600; }
.pm-unsaved::before { display: inline-block; content: ""; width: 6px; height: 6px; margin: 0 5px 2px 0; border-radius: 50%; background: currentColor; }
.pm-reader-preview, .pm-plan-editor {
  width: 100%; min-height: 0; flex: 1; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin;
  padding: clamp(18px, 4cqi, 36px) clamp(16px, 4.8cqi, 52px) 48px; outline-offset: -3px;
}
.pm-reader-preview > div { max-width: 820px; margin: 0 auto; font-size: 15px; line-height: 1.85; }
.pm-reader-preview :is(h1,h2,h3,h4) { line-height: 1.45; letter-spacing: -.01em; text-wrap: pretty; }
.pm-reader-preview h1 { font-size: clamp(20px, 3.4cqi, 26px); font-weight: 670; }
.pm-reader-preview h2 { font-size: 19px; font-weight: 650; }
.pm-reader-preview h3 { font-size: 16px; }
.pm-reader-preview > div > :first-child { margin-top: 0; }
.pm-reader-preview blockquote, .pm-quote { padding: 10px 16px; margin-inline: 0; color: var(--pm-muted); background: color-mix(in srgb, var(--pm-soft) 65%, var(--pm-surface)); border-left: 3px solid var(--pm-edge); border-radius: 0 10px 10px 0; }
.pm-reader-preview blockquote p { margin-block: 4px; }
.pm-page .pm-plan-editor { resize: none; outline-offset: -3px; font: 14px/1.8 ui-monospace, Consolas, monospace; tab-size: 2; border-radius: 0; }
.pm-reader-foot, .pm-revise { border-top: 1px solid var(--pm-line); background: var(--pm-surface); box-shadow: 0 -4px 18px rgb(30 22 76 / 3%); }
.pm-reader-foot { justify-content: flex-end; flex-wrap: wrap; padding: 12px 18px; }
.pm-reader-foot .pm-hint { margin-right: auto; }
.pm-reader-foot .pm-hint { flex: 1; min-width: 130px; }
.pm-reader-foot .pm-btn { min-height: 35px; }
.pm-reader-foot .pm-hint:empty { display: none; }
.pm-reader > .pm-notice { flex: none; margin: 6px 14px; max-height: 18%; overflow: auto; }
.pm-revise { flex: none; display: flex; flex-direction: column; gap: 11px; max-height: 72%; overflow: auto; padding: 13px 18px 16px; }
.pm-revise-head > svg { color: var(--pm-accent); }
.pm-revise-head strong { white-space: nowrap; }
.pm-revise-head .pm-select { min-height: 30px; max-width: 55%; padding-block: 4px; text-overflow: ellipsis; }
.pm-revise-head .pm-icon-btn, .pm-revise-actions .pm-btn-primary { margin-left: auto; }
.pm-revise .pm-quote { flex: none; margin: 0; max-height: 72px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.pm-instructions, .pm-message { flex: none; padding: 11px 13px; border-radius: 11px; background: var(--dsw-alias-bg-layer-1); color: var(--pm-ink); font: inherit; line-height: 1.7; }
.pm-instructions { resize: vertical; min-height: 76px; border: 1px solid var(--dsw-alias-border-l3); }
.pm-message { margin: 0; max-height: 32vh; white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; user-select: text; }
.pm-revise-actions { flex-wrap: wrap; gap: 6px; }
.pm-revise-actions .pm-suggest { background: var(--pm-soft); color: var(--pm-accent); border-radius: 14px; }
.pm-revise-actions .pm-suggest svg { width: 13px; height: 13px; }
@media (prefers-reduced-motion: no-preference) {
  .pm-revise { animation: pm-reveal .18s ease-out; }
  @keyframes pm-reveal { from { opacity: 0; transform: translateY(6px); } }
}
@container pm-panel (max-width: 480px) {
  .pm-reader-top { padding: 8px 8px 8px 2px; gap: 4px; }
  .pm-reader-modes button { min-width: 0; padding-inline: 6px; }
  .pm-reader-file { gap: 2px; }
  .pm-doc-icon, .pm-reader-modes button svg { display: none; }
  .pm-unsaved { font-size: 0; }
  .pm-unsaved::before { margin: 0; }
  .pm-reader-foot, .pm-revise { padding-inline: 12px; }
  .pm-reader-foot .pm-hint { flex-basis: 100%; }
  .pm-reader-foot .pm-selection-hint { display: none; }
  .pm-revise-head { gap: 5px; }
  .pm-reader-preview > div { font-size: 14px; }
}

.pm-grid .pm-card, .pm-list-card { scroll-margin-top: 68px; }
.pm-list-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.pm-list-title { -webkit-line-clamp: 2; }
.pm-list-side { max-width: 28%; }
.pm-stack { container: pm-results / inline-size; }
@container pm-results (max-width: 480px) {
  .pm-list-card { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; padding-bottom: 7px; }
  .pm-list-main { display: contents; }
  .pm-list-title, .pm-list-card:has(.pm-list-side) .pm-card-meta { grid-column: 1 / -1; }
  .pm-list-side { max-width: 100%; }
  .pm-card-foot-actions { grid-column: 2; }
  .pm-list-card:not(:has(.pm-list-side, .pm-card-meta)) .pm-card-foot-actions { grid-column: 1 / -1; }
}
@container pm-panel (max-width: 510px) {
  .pm-grid .pm-card, .pm-list-card { scroll-margin-top: 113px; }
  .pm-toolbar .pm-field { flex-basis: 100%; }
  .pm-select { flex: 1; }
  .pm-tab:last-child { margin-inline-start: 0; }
  .pm-tabs { justify-content: space-between; }
}
@container pm-panel (max-width: 390px) {
  .pm-page .pm-tab svg { display: none; }
  .pm-tabs { gap: 2px; }
  .pm-tab { padding-inline: 2px; }
}
@container pm-panel (max-width: 335px) {
  .pm-toolbar { gap: 5px; }
  .pm-toolbar .pm-btn-primary { padding-inline: 8px; }
  .pm-seg-btn { width: 28px; }
}
@media (hover: hover) {
  .pm-card-title:hover, .pm-seg-btn:hover { color: var(--pm-accent); }
  .pm-page .pm-card-foot-actions .pm-icon-btn:last-child:hover { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); }
}

.pm-empty-icon { color: var(--pm-accent); background: var(--pm-soft); width: 56px; height: 56px; padding: 10px; border-radius: 18px; }
.pm-pager { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 14px; color: var(--pm-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.pm-detail { gap: 14px; padding: 18px; }
.pm-detail-title { font-size: 17px; font-weight: 600; overflow-wrap: anywhere; }
.pm-detail-chips { flex-wrap: wrap; }
.pm-detail-section { display: flex; flex-direction: column; gap: 5px; padding-top: 12px; border-top: 1px solid var(--pm-line); }
.pm-section-label { font-size: 13px; font-weight: 600; color: var(--pm-accent); }
.pm-abstract[data-paper-abstract]:focus { outline: 2px solid var(--pm-edge); outline-offset: 4px; border-radius: 5px; }
.pm-abstract { font-size: 13px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }
.pm-row { display: flex; gap: 8px; padding: 3px 0; font-size: 12px; }
.pm-row-label { flex: 0 0 82px; color: var(--pm-muted); }
.pm-row-value { flex: 1; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.pm-row-value a { color: var(--pm-accent); }
.pm-hint { color: var(--pm-muted); font-size: 12px; }
.pm-access { display: grid; gap: 12px; margin-top: 12px; }
.pm-access-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.pm-access-row > strong { margin-inline-end: auto; }
.pm-form .pm-access-row input { flex: 1 1 170px; }
.pm-portal { padding: 10px 12px; border: 1px solid var(--pm-line); border-radius: 12px; }
.pm-portal a, .pm-picked a { color: var(--pm-accent); text-decoration: none; font-weight: 600; }
.pm-portal a { font-size: 17px; padding-inline: 5px; }
.pm-portal a:hover, .pm-picked a:hover { text-decoration: underline; }
.pm-network { display: grid; gap: 10px; min-width: 0; margin: 6px 0; }
.pm-metrics { justify-content: space-between; padding: 13px 16px; border: 1px solid var(--pm-edge); background: linear-gradient(115deg,var(--pm-soft),var(--pm-surface)); border-radius: 14px; }
.pm-metrics strong { font-size: 24px; font-variant-numeric: tabular-nums; }
.pm-spark { flex: 1 1 180px; display: flex; align-items: end; justify-content: space-evenly; max-width: 290px; }
.pm-spark span { display: flex; align-items: center; flex-direction: column; font-size: 10px; color: var(--pm-muted); gap: 2px; }
.pm-spark i { background: var(--pm-accent); opacity: .72; border-radius: 3px; width: 14px; }
.pm-network-tabs { display: flex; padding: 3px; border-radius: 11px; background: var(--pm-soft); flex-wrap: wrap; }
.pm-network-tabs button { background: transparent; color: var(--pm-muted); cursor: pointer; border: none; border-radius: 8px; padding: 7px; font: inherit; font-size: 12px; flex: 1 1 auto; }
.pm-network-tabs [aria-pressed=true] { color: var(--pm-accent); font-weight: 600; background: var(--pm-surface); box-shadow: var(--pm-shadow); }
.pm-map { color: var(--pm-accent); max-width: 520px; margin: 0 auto; }
.pm-map svg { width: 100%; height: auto; display: block; }
.pm-map g { cursor: pointer; }
.pm-map g:hover circle, .pm-map g:focus-visible circle { stroke-width: 3; }
.pm-picked { overflow-wrap: anywhere; display: grid; gap: 7px; padding: 12px; border: 1px solid var(--pm-edge); border-radius: 12px; margin: 6px 0; }
.pm-picked .pm-btn:last-child { margin-inline-start: auto; background: var(--pm-soft); color: var(--pm-accent); }
.pm-form textarea { resize: vertical; min-height: 72px; }
.pm-picker { position: relative; }
.pm-form .pm-picker input { padding-right: 36px; text-overflow: ellipsis; }
.pm-picker input[readonly] { cursor: pointer; }
.pm-picker input::placeholder { color: var(--pm-muted); }
.pm-picker input:focus-visible { outline: none; }
.pm-picker-chevron { position: absolute; right: 11px; top: 50%; transform: translateY(-50%); width: 16px; height: 16px; color: var(--pm-muted); pointer-events: none; }
.pm-picker input[aria-expanded="true"] + .pm-picker-chevron { transform: translateY(-50%) rotate(180deg); color: var(--pm-accent); }
.pm-picker-list { position: absolute; inset-inline: 0; top: calc(100% + 5px); z-index: 30; padding: 5px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--pm-edge); border-radius: 12px; box-shadow: 0 6px 24px rgb(35 24 66 / 14%), var(--pm-shadow); }
.pm-picker-list-above { top: auto; bottom: calc(100% + 5px); }
.pm-picker-row { display: flex; align-items: center; gap: 8px; padding: 6px 10px; min-height: 32px; scroll-margin-block: 5px; border-radius: 7px; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
.pm-picker-row[role="option"] { cursor: pointer; }
.pm-picker-root { font-weight: 600; }
.pm-picker-sub { padding-inline-start: min(calc(10px + var(--depth) * 16px), 35%); }
.pm-picker-sub::before { content: ""; flex: none; width: 6px; height: 6px; border-left: 1px solid var(--pm-edge); border-bottom: 1px solid var(--pm-edge); border-bottom-left-radius: 2px; margin-top: -4px; }
.pm-picker-label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 1px 8px; min-width: 0; }
.pm-picker-path, .pm-picker-clear { color: var(--pm-muted); font-weight: 400; font-size: 12px; }
.pm-picker-row[role="option"]:hover, .pm-picker-cursor { background: var(--dsw-alias-interactive-bg-hover); }
.pm-picker-row[aria-selected="true"] { background: var(--pm-soft); color: var(--pm-accent); font-weight: 600; }
.pm-picker-row[aria-selected="true"]::after { content: ""; flex: none; width: 5px; height: 10px; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); margin: -3px 4px 0 auto; }
.pm-dup { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-left: 2px solid var(--dsw-alias-state-business-primary); border-radius: 14px; }
.pm-dup-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.pm-dup-existing { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.pm-dup-actions { display: flex; justify-content: flex-end; gap: 8px; }
.pm-kv-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pm-kv-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; overflow-wrap: anywhere; }

.pm-body:has(> .pm-tree-layout) { overflow: hidden; padding-bottom: 14px; }
.pm-tree-layout { display: flex; gap: 12px; height: 100%; }
.pm-tree-side { flex: 0 0 clamp(184px, 30%, 245px); min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 7px; padding: 8px; background: var(--pm-surface); border: 1px solid var(--pm-line); border-radius: 14px; }
.pm-tree-list, .pm-tree-results { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.pm-tree-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.pm-tree-main .pm-toolbar { flex-wrap: nowrap; margin-bottom: 8px; }
.pm-tree-main .pm-toolbar .pm-field { flex: 1; }
.pm-tree-main .pm-tree-side-toggle { width: 36px; height: 36px; padding: 0; color: var(--pm-accent); background: var(--pm-surface); }
.pm-tree-results { padding: 3px 3px 12px; }
.pm-tree-feedback { flex: 1; min-width: 0; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--pm-accent); }
.pm-tree-main .pm-list-card[draggable="true"], .pm-tree-main .pm-list-card[draggable="true"] .pm-list-title { cursor: grab; user-select: none; }
.pm-tree-main .pm-list-card[draggable="true"]:active { cursor: grabbing; }
.pm-tree-dragging .pm-tree-item .pm-tree-item-actions { display: none; }
.pm-tree-dragging .pm-tree-item.pm-drop-target { color: var(--pm-accent); background: var(--pm-soft); box-shadow: inset 0 0 0 1.5px var(--pm-accent); }
.pm-tree-dragging .pm-tree-item.pm-drop-target::after { content: '＋'; font-weight: 600; }
.pm-tree-dragging .pm-tree-item > * { pointer-events: none; }
.pm-tree-dragging .pm-tree-item { min-height: 28px; }
.pm-tree-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; padding-inline-start: 6px; }
.pm-tree-head-actions { display: inline-flex; }
.pm-tree-head-label { color: var(--pm-ink); font-size: 13px; font-weight: 600; }
.pm-tree-list { display: flex; flex-direction: column; gap: 2px; }
.pm-tree-item { display: flex; align-items: center; gap: 2px; min-width: 0; padding: 3px 5px; border-radius: 8px; cursor: pointer; color: var(--pm-muted); transition: background-color 120ms, color 120ms; }
.pm-tree-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.pm-tree-item[aria-selected="true"] { color: var(--pm-accent); background: var(--pm-soft); font-weight: 600; }
.pm-tree-name { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 12px; line-height: 22px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; background: none; border: none; padding: 0; cursor: pointer; color: inherit; }
.pm-tree-count { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }
.pm-tree-item-actions { display: inline-flex; align-items: center; flex: none; }
.pm-tree-item-actions .pm-icon-btn { width: 24px; min-height: 25px; }
@media (hover: hover) {
  .pm-tree-item:not(:hover):not(:focus-within) .pm-tree-item-actions { display: none; }
}
@container pm-panel (max-width: 510px) {
  .pm-tree-layout { flex-direction: column; }
  .pm-tree-side { flex: 0 1 auto; max-height: 44%; }
}
.pm-tree-caret { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 22px; padding: 0; border: none; background: none; color: var(--dsw-alias-label-tertiary); cursor: pointer; font-size: 10px; }
.pm-tree-caret-spacer { flex: none; width: 16px; }
.pm-tree-editor { display: flex; align-items: center; gap: 4px; padding: 2px 4px 2px 0; }
.pm-tree-editor input { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 22px; padding: 2px 6px; background: var(--pm-surface); border: 1px solid var(--pm-edge); border-radius: 7px; color: var(--pm-ink); }
.pm-tree-editor .pm-icon-btn { flex: none; }
.pm-tree-children { margin-left: 10px; padding-left: 8px; border-left: 1px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; gap: 1px; }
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

    /**
     * The route prefix: document-relative, so the Desktop protocol handler
     * forwards it to the Host and the Web page resolves it against the
     * serving origin.
     * @param suffix - path below `/paper-management`.
     * @returns the URL to fetch.
     */
    function routeUrl(suffix) {
      return `paper-management/${suffix}`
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

    /**
     * Fill `{name}` slots in a locale string.
     * @param template - the string with slots.
     * @param params - the values.
     * @returns the filled text.
     */
    function fill(template, params) {
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /**
     * Render one epoch millisecond value as a plain date.
     * @param value - epoch ms.
     * @returns `YYYY-MM-DD`, or `''` for absent values.
     */
    function formatDate(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return ''
      const date = new Date(value)
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return `${date.getFullYear()}-${month}-${day}`
    }

    /** Nav glyph: a library box with a plus badge, matching the plugin icon. */
    function NavGlyph() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: 'false',
        style: { display: 'block' },
      },
      h('path', {
        d: 'M2.2 4.6a1 1 0 0 1 1-1h3l1.2 1.3h5.4a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1V4.6Z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
      }),
      h('circle', { cx: 11.8, cy: 11.2, r: 2.6, fill: 'var(--dsw-alias-state-business-primary, #2FB574)' }),
      h('path', {
        d: 'M11.8 10.1v2.2M10.7 11.2h2.2',
        stroke: '#fff', 'stroke-width': 1, 'stroke-linecap': 'round',
      }))
    }

    /** The source and view glyphs share a 20px canvas. */
    function PaperIcon({ name }) {
      const paths = {
        source: 'm6 6-4 4 4 4m8-8 4 4-4 4M12 3 8 17',
        preview: 'M10 5Q6 2 1 4v12q5-2 9 1 4-3 9-1V4q-5-2-9 1v12',
        save: 'M4 2h10l4 4v12H2V2zM6 2v6h8V2M6 18v-6h8v6',
        close: 'M5 5l10 10M15 5 5 15',
        send: 'M18 2 2 8l7 3 3 7 6-16ZM9 11 18 2',
        spark: 'M8 2l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM16 12v6m-3-3h6',
        reload: 'M17 8a7 7 0 1 0 0 5M17 3v5h-5',
        download: 'M10 2v10m-4-4 4 4 4-4M3 13v4h14v-4',
        clock: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 5v5l3 2',
        check: 'M17 10a7 7 0 1 1-3-5.75M7 9l3 3 8-9',
        draft: 'M10 3H3v14h14v-7M7 13l1-4 7-7 3 3-7 7z',
        chat: 'M2 3h16v11H9l-4 4v-4H2z',
        search: 'M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-2 4 4.5 4.5',
        grid: 'M3 3h5.5v5.5H3zM11.5 3H17v5.5h-5.5zM3 11.5h5.5V17H3zM11.5 11.5H17V17h-5.5z',
        collapse: 'M12.5 5 7.5 10l5 5',
        list: 'M3 4.5h1M3 10h1M3 15.5h1M7.5 4.5H17M7.5 10H17M7.5 15.5H17',
        monitor: 'M16.8 7A7.5 7.5 0 1 1 13 3.2M14 10a4 4 0 1 1-4-4M10 10l7-7M9 10a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z',
        pending: 'M3 3h14v4H3zM4 7v10h12V7M8 10h4',
        manual: 'M4 17V3h8l4 4v10zM11.5 3v5H16M7.5 11h5M7.5 14h3',
      }
      return h('svg', { viewBox: '0 0 20 20', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: paths[name] }))
    }

    function IconPdfFile() {
      return h('svg', { className: 'pm-pdf-file', viewBox: '0 0 20 20', 'aria-hidden': true },
        h('path', { fill: 'currentColor', d: 'M4 1h8l6 6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2Z' }),
        h('path', { fill: 'white', opacity: .65, d: 'M12 1v4a2 2 0 0 0 2 2h4Z' }),
        h('path', {
          fill: 'none', stroke: 'white', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
          d: 'M4.4 15v-5H6a1.4 1.4 0 0 1 0 2.8H4.4M9 10v5h1a2 2 0 0 0 2-2v-1a2 2 0 0 0-2-2ZM13.8 15v-5h2.5m-2.5 2.3h2',
        }))
    }

    function IconAdd() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('path', { d: 'M8 3v10M3 8h10', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round' }))
    }

    function IconUpload() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('path', {
          d: 'M8 10V3.4M5.4 5.6 8 3l2.6 2.6M3 10.5v1.7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.7',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        }))
    }

    function IconEdit() {
      return h('svg', { viewBox: '0 0 16 16', width: 12, height: 12, 'aria-hidden': true },
        h('path', {
          d: 'M11.3 2.6l2.1 2.1-8 8-2.8.7.7-2.8 8-8Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round',
        }))
    }

    function IconTrash() {
      return h('svg', { viewBox: '0 0 16 16', width: 12, height: 12, 'aria-hidden': true },
        h('path', {
          d: 'M3 4.5h10M6.5 4.5v-1h3v1M4.5 4.5l.6 8h5.8l.6-8',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        }))
    }

    function IconBack() {
      return h('svg', { viewBox: '0 0 16 16', width: 12, height: 12, 'aria-hidden': true },
        h('path', { d: 'M9.5 3.5 5 8l4.5 4.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
    }

    /** Category-tree glyph: one parent node branching into two children. */
    function IconTree() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('path', {
          d: 'M5.5 3.2h5a1 1 0 0 1 1 1v1.6a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
        }),
        h('path', {
          d: 'M3.5 9.2h4a1 1 0 0 1 1 1v1.6a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-1.6a1 1 0 0 1 1-1Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
        }),
        h('path', {
          d: 'M9.5 9.2h3a1 1 0 0 1 1 1v1.6a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-1.6a1 1 0 0 1 1-1Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
        }),
        h('path', { d: 'M8 7v2.2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linecap': 'round' }))
    }

    function IconSettings() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 2, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2 }),
        h('path', {
          d: 'M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round',
        }))
    }

    function IconBook() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('path', {
          d: 'M3 2.8h7.5a1 1 0 0 1 1 1v9.4a1 1 0 0 1-1 1H3a.8.8 0 0 1-.8-.8V3.6a.8.8 0 0 1 .8-.8Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
        }),
        h('path', { d: 'M4.6 5.4h4.4M4.6 7.6h4.4M4.6 9.8h2.6', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linecap': 'round' }))
    }

    /** The large glyph behind the empty-library state. */
    function IconEmptyLibrary({ className }) {
      return h('svg', { className, viewBox: '0 0 24 24', width: 44, height: 44, 'aria-hidden': true, focusable: 'false' },
        h('path', {
          d: 'M4.5 7.2a1.2 1.2 0 0 1 1.2-1.2h4l1.6 1.7h7a1.2 1.2 0 0 1 1.2 1.2v8.9a1.2 1.2 0 0 1-1.2 1.2H5.7a1.2 1.2 0 0 1-1.2-1.2V7.2Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linejoin': 'round',
        }),
        h('path', {
          d: 'M9.2 13.6h5.6M11 15.8h2',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linecap': 'round',
        }))
    }

    /** Keep user-defined category names as values, including selectable parents. */
    function personalRows(nodes, names, t) {
      const byParent = new Map()
      for (const node of nodes) {
        const list = byParent.get(node.parentId) ?? []
        list.push(node)
        byParent.set(node.parentId, list)
      }
      const rows = []
      function visit(parentId, depth) {
        for (const node of byParent.get(parentId) ?? []) {
          rows.push({ label: node.name, value: node.name, depth })
          visit(node.id, depth + 1)
        }
      }
      visit('', 0)
      const listed = new Set(nodes.map(node => node.name))
      const saved = names.filter(name => !listed.has(name))
      if (saved.length) {
        rows.push({ label: t('form.previousDirections'), heading: true })
        for (const name of saved) rows.push({ label: name, value: name, depth: 1 })
      }
      return rows
    }

    /** Only the taxonomy leaves carry valid UQMR paths. */
    function taxonomyRows(taxonomy) {
      return (taxonomy?.directions ?? []).flatMap(direction => [
        { label: direction.zh, detail: direction.en, heading: true },
        ...(taxonomy.categories ?? [])
          .filter(category => category.path.startsWith(`${direction.id}/`))
          .map(category => ({ label: category.zh, detail: category.path, value: category.path, depth: 1 })),
      ])
    }

    /** Shared listbox for editable personal directions and preset UQMR categories. */
    function CategoryPicker({ label, hint, rows, value, onChange, placeholder, clearLabel, editable = false }) {
      const id = React.useId()
      const [menu, setMenu] = React.useState(null)
      const cursor = React.useRef(null)
      const selected = rows.find(row => row.value === value)
      const display = selected?.detail ? `${selected.label} · ${selected.detail}` : value
      const options = menu?.query
        ? rows.filter(row => !row.heading && row.label.toLowerCase().includes(menu.query))
        : [{ label: clearLabel, value: '', clear: true }, ...rows]
      const expanded = menu !== null && options.length > 0
      const active = menu?.index ?? -1
      React.useEffect(() => {
        cursor.current?.scrollIntoView({ block: 'nearest' })
      }, [active])

      const open = (input, query = '') => {
        const bounds = input.closest('.pm-body').getBoundingClientRect()
        const field = input.getBoundingClientRect()
        const below = bounds.bottom - field.bottom
        const above = field.top - bounds.top
        const maxHeight = 300
        const up = below < maxHeight && above > below
        setMenu({
          query, up, height: Math.max(80, Math.min(maxHeight, (up ? above : below) - 12)),
          index: !query && selected ? rows.indexOf(selected) + 1 : -1,
        })
      }
      const choose = (row) => {
        onChange(row.value)
        setMenu(null)
      }
      const keyDown = (event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!expanded) return open(event.currentTarget)
          const step = event.key === 'ArrowDown' ? 1 : -1
          let index = active < 0 && step < 0 ? options.length - 1 : active + step
          while (options[index]?.heading) index += step
          if (options[index]) setMenu({ ...menu, index })
        } else if (menu && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setMenu(null)
        } else if (event.key === 'Enter' || (!editable && event.key === ' ')) {
          event.preventDefault()
          if (!menu) open(event.currentTarget)
          else if (options[active]) choose(options[active])
          else setMenu(null)
        }
      }
      return h('div', { className: 'pm-form-row' },
        h('label', { className: 'pm-label', htmlFor: id }, label),
        h('div', { className: 'pm-picker' },
          h('input', {
            id, role: 'combobox', type: 'text', autoComplete: 'off', readOnly: !editable,
            value: display, placeholder, 'aria-expanded': expanded,
            'aria-autocomplete': editable ? 'list' : 'none',
            'aria-controls': expanded ? `${id}-list` : undefined,
            'aria-activedescendant': active >= 0 ? `${id}-${active}` : undefined,
            onClick: event => expanded ? setMenu(null) : open(event.currentTarget),
            onBlur: () => setMenu(null), onKeyDown: keyDown,
            onChange: event => {
              const text = event.currentTarget.value
              onChange(text)
              open(event.currentTarget, text.trim().toLowerCase())
            },
          }),
          h('svg', { className: 'pm-picker-chevron', viewBox: '0 0 16 16', 'aria-hidden': true },
            h('path', { d: 'm4 6 4 4 4-4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' })),
          expanded ? h('div', {
            id: `${id}-list`, role: 'listbox', 'aria-label': label,
            className: `pm-picker-list${menu.up ? ' pm-picker-list-above' : ''}`,
            style: { maxHeight: menu.height }, onMouseDown: event => event.preventDefault(),
          }, options.map((row, index) => h('div', {
            key: index, id: `${id}-${index}`, ref: index === active ? cursor : null,
            role: row.heading ? 'presentation' : 'option',
            'aria-selected': row.heading ? undefined : row.value === value,
            className: `pm-picker-row ${row.clear ? 'pm-picker-clear' : row.depth ? 'pm-picker-sub' : 'pm-picker-root'}${index === active ? ' pm-picker-cursor' : ''}`,
            style: row.depth ? { '--depth': row.depth } : undefined,
            onClick: row.heading ? undefined : () => choose(row),
          }, h('span', { className: 'pm-picker-label' }, row.label,
            row.detail ? h('span', { className: 'pm-picker-path' }, row.detail) : null)))) : null),
        h('div', { className: 'pm-hint' }, hint))
    }

    /**
     * The add/edit form. Both uses share one component: `initial` carries the
     * stored document for an edit, absent for an add.
     */
    function PaperForm({ t, dictNames, taxonomy, treeNodes, initial, pending, error, onSubmit, onCancel }) {
      const isEdit = initial !== null && initial !== undefined
      const [draft, setDraft] = React.useState(() => ({
        title: initial?.title ?? '',
        link: initial?.link ?? '',
        codeLink: initial?.codeLink ?? '',
        direction: initial?.direction ?? '',
        taxonomyRef: initial?.taxonomyRef ?? '',
        archiveStatus: initial?.archiveStatus ?? 'none',
        abstract: initial?.abstract ?? '',
        keywords: Array.isArray(initial?.keywords) ? initial.keywords.join(', ') : '',
        authors: Array.isArray(initial?.authors) ? initial.authors.join(', ') : '',
        publicationDate: initial?.publicationDate ?? '',
        notes: initial?.notes ?? '',
      }))
      const set = (name) => (event) => {
        const value = event.target.value
        setDraft((previous) => ({ ...previous, [name]: value }))
      }
      const titleMissing = draft.title.trim().length === 0
      const submit = () => {
        if (titleMissing || pending) return
        const splitList = (text) => text.split(/[,，;；]/).map((item) => item.trim()).filter((item) => item !== '')
        const input = {
          title: draft.title.trim(),
          link: draft.link.trim(),
          codeLink: draft.codeLink.trim(),
          direction: draft.direction.trim(),
          taxonomyRef: draft.taxonomyRef,
          archiveStatus: draft.archiveStatus,
          abstract: draft.abstract.trim(),
          keywords: splitList(draft.keywords),
          authors: splitList(draft.authors),
          publicationDate: draft.publicationDate.trim(),
          notes: draft.notes,
        }
        // Omit categoryIds so an edit preserves the unchanged tree's exact nodes.
        onSubmit(input)
      }
      const mine = React.useMemo(() => personalRows(treeNodes?.mine ?? [], dictNames.direction ?? [], t), [treeNodes, dictNames, t])
      const presets = React.useMemo(() => taxonomyRows(taxonomy), [taxonomy])
      return h('form', { className: 'pm-form', onSubmit: (event) => { event.preventDefault(); submit() } },
        h('div', { className: 'pm-form-title' }, isEdit ? t('form.editTitle') : t('form.addTitle')),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.title')),
          h('input', { type: 'text', value: draft.title, onChange: set('title') }),
          titleMissing ? h('div', { className: 'pm-hint' }, t('form.titleRequired')) : null),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.link')),
          h('input', { type: 'text', value: draft.link, placeholder: 'https://', onChange: set('link') })),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.codeLink')),
          h('input', { type: 'text', value: draft.codeLink, placeholder: 'https://github.com/', onChange: set('codeLink') })),
        h(CategoryPicker, {
          label: t('form.direction'), hint: t('form.directionHint'), editable: true,
          placeholder: t('form.directionPlaceholder'), clearLabel: t('tree.uncategorized'),
          rows: mine, value: draft.direction, onChange: direction => setDraft(previous => ({ ...previous, direction })),
        }),
        h(CategoryPicker, {
          label: t('form.taxonomyRef'), hint: t('form.taxonomyRefHint'),
          placeholder: t('form.taxonomyNone'), clearLabel: t('form.taxonomyNone'),
          rows: presets, value: draft.taxonomyRef, onChange: taxonomyRef => setDraft(previous => ({ ...previous, taxonomyRef })),
        }),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label', htmlFor: 'pm-archive-status' }, t('archive.status')),
          h('select', { id: 'pm-archive-status', value: draft.archiveStatus, onChange: set('archiveStatus') },
            ['none', 'pending', 'archived'].map(value => h('option', { key: value, value }, t('archive.' + value))))),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.authors')),
          h('input', { type: 'text', value: draft.authors, placeholder: t('form.authorsHint'), onChange: set('authors') })),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.keywords')),
          h('input', { type: 'text', value: draft.keywords, placeholder: t('form.keywordsHint'), onChange: set('keywords') })),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.publicationDate')),
          h('input', { type: 'text', value: draft.publicationDate, placeholder: '2024-01-31', onChange: set('publicationDate') })),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.abstract')),
          h('textarea', { value: draft.abstract, onChange: set('abstract'), rows: 4 })),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.notes')),
          h('textarea', { value: draft.notes, onChange: set('notes'), rows: 2 })),
        error !== null
          ? h('div', { className: 'pm-notice pm-notice-error', role: 'alert' }, error)
          : null,
        h('div', { className: 'pm-form-actions' },
          h('button', { type: 'submit', className: 'pm-btn pm-btn-primary', disabled: pending || titleMissing },
            pending ? (isEdit ? t('action.saving') : t('action.adding')) : (isEdit ? t('action.save') : t('action.add'))),
          h('button', { type: 'button', className: 'pm-btn', disabled: pending, onClick: onCancel }, t('action.back'))))
    }

    /** Review a single file in the workspace and session that opened it. */
    function PlanReader({ t, plan, sessions, origin, planGuard, onBack }) {
      const [file, setFile] = React.useState(plan.initial)
      const [content, setContent] = React.useState(plan.initial.content)
      const [source, setSource] = React.useState(false)
      const [busy, setBusy] = React.useState('')
      const [notice, setNotice] = React.useState(plan.hint ? { text: plan.hint } : null)
      const [draft, setDraft] = React.useState(null)
      const preview = React.useRef(null)
      const editor = React.useRef(null)
      const selection = React.useRef('')
      const dirty = content !== file.content
      // Avoid re-rendering hidden math and code blocks on every keystroke.
      const markdown = source ? file.content : content
      const copy = key => t('reader.' + key)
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
          const text = error.status === 409 ? copy('Conflict') : error.status === 413 ? copy('Size')
            : error.status ? t('plan.error') : String(error?.message ?? error)
          setNotice({ error: true, text })
        } finally {
          setBusy('')
        }
      }
      const update = (next, text) => {
        plan.onPlan(next)
        setFile(next)
        setContent(next.content)
        setDraft(null)
        selection.current = ''
        setNotice({ text })
      }
      const approve = () => run('approve', async () => {
        const latest = await plan.request('approve', { cwd: plan.cwd, revision: file.revision })
        update(latest, t('plan.approved'))
      })
      const save = () => run('save', async () => {
        if (!content.trim()) throw new Error(copy('Size'))
        const latest = await plan.request('savePlan', { cwd: plan.cwd, revision: file.revision, content })
        update(latest, copy('Saved'))
      })
      const reload = () => {
        if (!leave()) return
        void run('reload', async () => {
          const latest = await plan.request('plan', { cwd: plan.cwd })
          checkSession()
          update(latest, copy('Reloaded'))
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
      const review = () => {
        const message = [
          copy('EditLead'),
          copy('Paper') + '：' + plan.doc.title,
          'paper_library get · id=' + plan.doc.id,
          copy('File') + '：' + file.file,
          copy('Scope') + '：' + draft.scopes[draft.index].value,
          copy('Request') + '：\n' + draft.text.trim(),
        ].join('\n')
        setDraft({ ...draft, message })
      }
      const send = () => run('send', async () => {
        const latest = await plan.request('plan', { cwd: plan.cwd })
        checkSession()
        if (latest.revision !== file.revision) throw new Error(copy('Conflict'))
        const conversation = sessions.scope(plan.sessionId)?.get('conversation')
        if (!conversation) throw new Error(t('plan.workspace'))
        await conversation.send(draft.message)
        setDraft(null)
        setNotice({ text: copy('EditSent') + ' · ' + copy('RefreshHint') })
      })
      const button = (label, onClick, icon, options = {}) => h('button', {
        type: 'button', className: 'pm-btn', onClick, disabled: !!busy, ...options,
      }, icon, label)
      const mode = (isSource, key) => button(copy(key), () => {
        selection.current = ''
        setSource(isSource)
      }, h(PaperIcon, { name: key.toLowerCase() }), { className: 'pm-link-btn', 'aria-pressed': source === isSource })
      const spin = h('span', { className: 'pm-spin', 'aria-hidden': true })
      return h('section', { className: 'pm-reader', 'aria-label': copy('Title') },
        h('div', { className: 'pm-reader-top' },
          button(fill(copy('Back'), { origin }), () => { if (leave()) onBack() }, h(IconBack), { className: 'pm-link-btn' }),
          h('div', { className: 'pm-reader-file' },
            h('span', { className: 'pm-doc-icon' }, h(PaperIcon, { name: 'manual' })),
            h('span', { className: 'pm-file-text', title: file.file }, file.file),
            dirty ? h('span', { className: 'pm-unsaved' }, copy('Dirty')) : null,
            button(null, reload, busy === 'reload' ? spin : h(PaperIcon, { name: 'reload' }), {
              className: 'pm-icon-btn', title: copy('Reload'), 'aria-label': copy('Reload'),
            })),
          h('div', { className: 'pm-reader-modes', role: 'group', 'aria-label': copy('Title') },
            mode(true, 'Source'), mode(false, 'Preview'))),
        !file.revision ? h('div', { className: 'pm-empty' }, h(PaperIcon, { name: 'manual' }), t('plan.missing')) : h(React.Fragment, null,
          h('article', { className: 'pm-reader-preview', ref: preview, hidden: source, tabIndex: 0,
            onMouseUp: capture, onKeyUp: capture, 'aria-label': copy('Preview') },
          markdown.trim() ? h(MarkdownText, { text: markdown }) : h('div', { className: 'pm-empty' }, copy('Empty'))),
          h('textarea', {
            className: 'pm-input pm-plan-editor', hidden: !source, ref: editor, value: content,
            'aria-label': copy('Title'), readOnly: !!busy || !!draft, spellCheck: false,
            onChange: event => { setContent(event.target.value); setNotice(null) },
          })),
        notice && h('div', { className: 'pm-notice' + (notice.error ? ' pm-notice-error' : ''),
          role: notice.error ? 'alert' : 'status' }, notice.text),
        !file.revision ? null : draft
          ? h(RevisionPanel, { copy, draft, setDraft, busy, review, send, button, spin })
          : h('div', { className: 'pm-reader-foot' },
            !dirty && !file.approved && button(t('plan.approve'), approve, busy === 'approve' ? spin : null),
            h('span', { className: dirty ? 'pm-hint' : 'pm-hint pm-selection-hint' }, copy(dirty ? 'SaveFirst' : 'Tip')),
            (dirty || source) && button(copy('Save'), save, busy === 'save' ? spin : h(PaperIcon, { name: 'save' }),
              { disabled: !dirty || !!busy, className: dirty ? 'pm-btn pm-btn-primary' : 'pm-btn' }),
            button(copy('EditButton'), revise, h(PaperIcon, { name: 'chat' }), {
              className: dirty ? 'pm-btn' : 'pm-btn pm-btn-primary', disabled: dirty || !!busy,
              title: dirty ? copy('SaveFirst') : copy('EditButton'),
            })))
    }

    /** The second step displays exactly the string that will be sent. */
    function RevisionPanel({ copy, draft, setDraft, busy, review, send, button, spin }) {
      const patch = fields => setDraft({ ...draft, ...fields })
      const close = () => {
        if (!draft.text.trim() || window.confirm(copy('CloseDraft'))) setDraft(null)
      }
      return h('div', { className: 'pm-revise', role: 'region', 'aria-label': copy('Revision') },
        h('div', { className: 'pm-revise-head' },
          h(PaperIcon, { name: 'spark' }), h('strong', null, copy(draft.message ? 'Review' : 'Revision')),
          !draft.message && h('select', { className: 'pm-select', 'aria-label': copy('Scope'), disabled: !!busy,
            value: draft.index, onChange: event => patch({ index: Number(event.target.value) }) },
          draft.scopes.map(({ label }, i) => h('option', { key: i, value: i }, label))),
          button(null, close, h(PaperIcon, { name: 'close' }), {
            className: 'pm-icon-btn', 'aria-label': copy('Close'), title: copy('Close'),
          })),
        draft.message
          ? h('pre', { className: 'pm-message', tabIndex: 0 }, draft.message)
          : h(React.Fragment, null,
            draft.scopes[draft.index].excerpt && h('blockquote', { className: 'pm-quote' }, draft.scopes[draft.index].excerpt),
            h('textarea', { autoFocus: true, className: 'pm-instructions', rows: 3, value: draft.text,
              disabled: !!busy, placeholder: copy('Placeholder'), 'aria-label': copy('Request'),
              onChange: event => patch({ text: event.target.value }) })),
        h('div', { className: 'pm-revise-actions' },
          draft.message
            ? button(copy('Edit'), () => patch({ message: '' }), h(IconBack), { className: 'pm-link-btn' })
            : ['Steps', 'Data', 'Criteria'].map(key => button(copy(key), () => {
              const hint = copy(key + 'Text')
              if (!draft.text.includes(hint)) patch({ text: [draft.text.trimEnd(), hint].filter(Boolean).join('\n') })
            }, h(IconAdd), { key, className: 'pm-link-btn pm-suggest' })),
          button(copy(draft.message ? 'Send' : 'Review'), draft.message ? send : review,
            busy ? spin : h(PaperIcon, { name: draft.message ? 'send' : 'preview' }), {
              className: 'pm-btn pm-btn-primary', disabled: !!busy || !draft.text.trim(),
            })))
    }

    /** Archive analysis is advisory. Only a separate approval can enable execution. */
    function AnalysisResult({ copy, result, onRetry, busy, titleOnly }) {
      const { verdict, route, note } = result
      const label = verdict.worthArchiving ? 'worth' : verdict.confidence >= 0.3 ? 'maybe' : 'pass'
      return h('div', { className: 'pm-assessment' },
        h('div', { className: 'pm-assessment-head' },
          h('strong', null, copy(label)),
          h('span', null, copy('confidence') + ' ' + verdict.confidence.toFixed(2)),
          h('span', null, verdict.method === 'model' && route ? route.model : copy('keywords')),
          h('button', { type: 'button', className: 'pm-link-btn', disabled: !!busy, onClick: onRetry },
            h(PaperIcon, { name: 'reload' }), copy('again'))),
        titleOnly && h('div', null, copy('titleOnly')),
        verdict.primary && h('div', null, copy('target') + ' · ' + verdict.primary),
        verdict.reasons.length > 0 && h('ul', null, verdict.reasons.map((reason, i) => h('li', { key: i }, reason))),
        note && h('div', null, note))
    }

    /** Shared actions for grid, list, tree and detail. Resolve the session on each click. */
    function PaperActions({ t, doc, sessions, detailRefresh, openReader }) {
      const [plan, setPlan] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [links, setLinks] = React.useState([])
      const [local, setLocal] = React.useState(doc.pdfPath)
      const [panel, setPanel] = React.useState('')
      const [analysis, setAnalysis] = React.useState(null)
      const copy = name => t('paperTool.' + name)
      const citation = JSON.stringify([doc.title, doc.authors, doc.abstract])
      const currentAnalysis = analysis?.citation === citation ? analysis.result : null
      const request = React.useCallback((action, extra = {}) => requestJson(routeUrl('actions'), {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id: doc.id, ...extra }),
      }), [doc.id])

      // Cards use the saved filename. Resolve the absolute path only for the
      // open detail, including when a Watch download finishes in the meantime.
      React.useEffect(() => {
        if (!detailRefresh) {
          setLocal(doc.pdfPath)
          return
        }
        let active = true
        request('source').then(source => {
          if (active) setLocal(source.local)
        }).catch(() => { /* Keep the stored filename if the host is unavailable. */ })
        return () => { active = false }
      }, [request, doc.pdfPath, detailRefresh])

      const act = async (action, retry = false) => {
        if (busy) return
        if (action === 'abstract' || action === 'analyse') {
          setMessage('')
          setLinks([])
          if (!retry && panel === action) return setPanel('')
          setPanel(action)
          if (action === 'abstract' || (currentAnalysis && !retry)) return
        }
        setBusy(action)
        setMessage('')
        setLinks([])
        try {
          if (action === 'analyse') {
            const result = await requestJson('paper-watch/archive/analyse', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ libraryId: doc.id }),
            })
            setAnalysis({ citation, result })
            return
          }
          if (action === 'pdf') {
            let source = await request('pdf')
            const bridge = window.uqmrInstitution
            if (!source.local && bridge && await bridge.save(doc.id, doc.link, doc.pdfUrl)) source = await request('source')
            setLocal(source.local)
            if (!source.local) {
              // Never navigate to a URL the downloader just rejected.
              const enabled = bridge && (await bridge.status())?.length
              setMessage(t(enabled ? 'access.expired' : 'pdf.' + (source.pdfError || 'network')))
              if (source.link) setLinks([source.link])
              return
            }
            if (!local) {
              setMessage(t('pdf.saved'))
              return
            }
            const url = routeUrl('pdf/' + encodeURIComponent(doc.id) + '?resolved=1')
            setLinks([url])
            window.open(url, '_blank', 'noopener')
            return
          }
          const snapshot = sessions?.list.getSnapshot()
          const current = snapshot?.current
          const cwd = snapshot?.byId?.[current]?.cwd
          if (action === 'send') {
            const conversation = current && sessions.scope(current)?.get('conversation')
            if (!conversation) return setMessage(t('plan.workspace'))
            const lines = [
              copy('sendLead'), doc.title, doc.authors.join(', '), doc.publicationDate, doc.abstract,
              t('plan.local'), 'paper_library get · id=' + doc.id, doc.pdfUrl, doc.link, doc.codeLink,
            ]
            await conversation.send([...new Set(lines.filter(Boolean))].join('\n'))
            return setMessage(t('plan.sent'))
          }
          if (!cwd) return setMessage(t('plan.workspace'))
          const execute = action === 'run'
          const source = execute || action === 'make' ? await request('source') : null
          const approving = action === 'approve' && !!plan?.revision && plan.sessionId === current && plan.cwd === cwd
          const latest = await request(approving ? 'approve' : 'plan', { cwd, revision: plan?.revision })
          const active = sessions.list.getSnapshot()
          if (active.current !== current || active.byId?.[current]?.cwd !== cwd) return setMessage(t('plan.changed'))
          const onPlan = ({ revision, approved }) => setPlan({ revision, approved, sessionId: current, cwd })
          if (action === 'view' || action === 'approve') {
            onPlan(latest)
            if (approving) return setMessage(t('plan.approved'))
            const hint = latest.approved ? t('plan.approved')
              : action === 'approve' && latest.revision ? t('plan.review') : ''
            openReader({ doc, initial: latest, request, cwd, sessionId: current, onPlan, hint })
            return
          }
          if (execute && (!latest.approved || latest.revision !== plan?.revision || plan.sessionId !== current)) {
            setPlan(null)
            return setMessage(t('plan.changed'))
          }
          const conversation = sessions.scope(current)?.get('conversation')
          if (!conversation) return setMessage(t('plan.workspace'))
          const lines = [
            t(execute ? 'plan.execute' : 'plan.lead'),
            execute && 'algorithm-reproducibility-test → uqmlib-developer → uqmrlib-auto-header-docs → uqmlib-codereview → uqmlib-code-archiver',
            latest.file, doc.title, doc.authors?.join(', '), doc.taxonomyRef, doc.direction, doc.codeLink,
            t('plan.local'), 'paper_library get · id=' + doc.id, source.remote, source.link, doc.abstract,
          ]
          await conversation.send([...new Set(lines.filter(Boolean))].join('\n'))
          if (!execute) setPlan(null)
          setMessage(t('plan.sent'))
        } catch (error) {
          if (action === 'analyse') {
            if (!currentAnalysis) setPanel('')
            return setMessage(copy('failed'))
          }
          if (error.status === 409) setPlan(null)
          setMessage(t(error.status === 409 ? 'plan.changed' : 'plan.error'))
        } finally {
          setBusy('')
        }
      }
      const button = (action, icon, label = t('plan.' + action)) => h('button', {
        'aria-expanded': action === 'analyse' || (action === 'abstract' && !(detailRefresh && doc.abstract)) ? panel === action : undefined,
        type: 'button', className: 'pm-link-btn', disabled: !!busy,
        onClick: event => {
          if (action === 'abstract' && detailRefresh && doc.abstract) {
            const section = event.currentTarget.closest('.pm-detail').querySelector('[data-paper-abstract]')
            section.focus()
            section.scrollIntoView({ block: 'nearest' })
            return
          }
          return act(action)
        }, 'data-action': action,
      }, icon && h(PaperIcon, { name: icon }), label)
      return h('div', { className: 'pm-paper-tools', onClick: event => event.stopPropagation() },
        h('div', { className: 'pm-tool-row' },
          h('div', { className: 'pm-reading' },
            h('button', {
              type: 'button', className: 'pm-link-btn', disabled: !!busy,
              'data-action': 'pdf', 'data-local': String(!!local), title: local || t('pdf.download'),
              onClick: () => act('pdf'),
            }, local ? h(IconPdfFile) : h(PaperIcon, { name: 'download' }), t(local ? 'pdf.local' : 'pdf.download')),
            button('abstract', 'list', copy('abstract')),
            button('send', 'chat', copy('send'))),
          h('div', { className: 'pm-workflow' },
            button('analyse', 'spark', copy('analyse')), button('make', 'draft'), button('view', 'preview'),
            plan?.approved ? button('run', 'send') : button('approve', 'check'))),
        panel === 'abstract' && h('div', { className: 'pm-tool-panel pm-abstract' }, doc.abstract || copy('noAbstract')),
        panel === 'analyse' && currentAnalysis && h('div', { className: 'pm-tool-panel' },
          h(AnalysisResult, { result: currentAnalysis, copy, busy, onRetry: () => act('analyse', true), titleOnly: !doc.abstract })),
        detailRefresh && local ? h(DetailRow, { label: t('pdf.path') }, local) : null,
        busy || message || links.length ? h('div', { className: 'pm-tool-status', role: 'status' },
          busy === 'analyse' ? copy('analysing') : busy ? t(busy === 'pdf' && !local ? 'pdf.downloading' : 'plan.loading') : message,
          links.map(href => h('a', { key: href, href, target: '_blank', rel: 'noopener noreferrer' },
            href === doc.link ? t('plan.fallback') : t('detail.openPdf')))) : null)
    }

    /** A reviewed plan is not proof that archival finished. Use the stored status only. */
    function ArchiveBadge({ t, status }) {
      const state = status === 'archived' || status === 'pending' ? status : 'none'
      return h('span', { className: 'pm-archive', 'data-state': state, title: t('archive.status') },
        h(PaperIcon, { name: state === 'archived' ? 'check' : state === 'pending' ? 'clock' : 'pending' }),
        t('archive.' + state))
    }

    /**
     * Grid cards separate provenance and archive status from the citation.
     * List cards condense these details for browsing alongside a category tree.
     * The title is the keyboard entry point for the clickable card.
     */
    function PaperCard({ t, doc, onOpen, onEdit, onDelete, compact = false, categoryNames = [], dragProps, tools }) {
      const labels = [...new Set([doc.direction, ...categoryNames].filter(Boolean))]
      const chips = labels.slice(0, 2).map((name) => h('span', { key: `label:${name}`, className: 'pm-chip', title: name }, name))
      if (labels.length > 2) chips.push(h('span', { key: 'more', className: 'pm-chip pm-chip-muted', title: labels.slice(2).join(' · ') }, `+${labels.length - 2}`))
      const authors = doc.authors.join('、')
      const date = doc.publicationDate || formatDate(doc.createdAt)
      const dateLabel = t(doc.publicationDate ? 'paper.publicationDate' : 'paper.createdAt')
      // The queue is an import source, not a second archive status.
      const source = doc.source === 'pending' ? '' : t(`source.${doc.source}`)
      const meta = compact ? [authors, source, doc.publicationDate].filter(Boolean).join(' · ') : authors
      const stop = (fn) => (event) => { event.stopPropagation(); fn() }
      const actions = h('div', { className: 'pm-card-foot-actions' },
        (compact || !source) && h(ArchiveBadge, { t, status: doc.archiveStatus }),
        h('button', { type: 'button', className: 'pm-icon-btn', title: t('action.edit'), 'aria-label': t('action.edit'), onClick: stop(onEdit) }, h(IconEdit)),
        h('button', { type: 'button', className: 'pm-icon-btn', title: t('action.delete'), 'aria-label': t('action.delete'), onClick: stop(onDelete) }, h(IconTrash)))
      const title = h('button', {
        type: 'button', className: compact ? 'pm-card-title pm-list-title' : 'pm-card-title',
        title: doc.title, onClick: stop(onOpen),
      }, doc.title)
      const byline = meta ? h('div', { className: 'pm-card-meta', title: meta }, meta) : null
      if (compact) {
        return h('div', { className: 'pm-card pm-list-card', onClick: onOpen, ...dragProps },
          h('div', { className: 'pm-list-main' }, title, byline),
          chips.length > 0 ? h('div', { className: 'pm-list-side' }, chips) : null,
          actions, tools)
      }
      return h('div', { className: 'pm-card', onClick: onOpen },
        source && h('div', { className: 'pm-card-top' },
          h('span', { className: 'pm-source', 'data-source': doc.source }, h(PaperIcon, { name: doc.source }), source),
          h(ArchiveBadge, { t, status: doc.archiveStatus })),
        title, byline,
        chips.length > 0 ? h('div', { className: 'pm-card-chips' }, chips) : null,
        h('div', { className: 'pm-card-foot' },
          date ? h('span', { className: 'pm-card-date', title: `${dateLabel} · ${date}` }, doc.publicationDate ? date : `${dateLabel} ${date}`) : null,
          actions), tools)
    }

    /**
     * The library view: search and filters, the grid/list switch, the page
     * window, the add entry point, and the illustrated empty state.
     */
    function LibraryView({ t, toolsFor, library, filters, setFilters, onAdd, onOpen, onEdit, onDelete, categoryNames }) {
      const data = library.phase === 'ready' ? library.data : null
      const total = data?.total ?? 0
      const page = filters.page
      const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
      const cards = data === null ? [] : data.papers
      const searching = filters.q.trim() !== ''
      const filtered = searching || Boolean(filters.source)
      const emptyView = h('div', { className: 'pm-empty' },
        h(IconEmptyLibrary, { className: 'pm-empty-icon' }),
        h('div', { className: 'pm-empty-title' }, searching
          ? fill(t('paper.searchEmpty'), { query: filters.q.trim() })
          : filters.source
            ? fill(t('paper.sourceEmpty'), { source: t(`source.${filters.source}`) })
            : t('empty.title')),
        filtered ? null : h('div', { className: 'pm-empty-text' }, t('paper.empty')),
        filtered ? null : h('button', {
          type: 'button', className: 'pm-btn pm-btn-primary', onClick: onAdd,
        }, h(IconAdd), t('action.add')))
      return h('div', null,
        h('div', { className: 'pm-toolbar pm-library-controls' },
          h('div', { className: 'pm-field pm-spacer' },
            h(PaperIcon, { name: 'search' }),
            h('input', {
              type: 'search', className: 'pm-input', value: filters.q,
              placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder'),
              onChange: (event) => setFilters({ ...filters, q: event.target.value, page: 0 }),
            })),
          h('select', {
            className: 'pm-select', value: filters.source, 'aria-label': t('paper.source'),
            onChange: (event) => setFilters({ ...filters, source: event.target.value, page: 0 }),
          },
          h('option', { value: '' }, t('filter.source')),
          ['manual', 'monitor', 'search', 'pending'].map((source) => h('option', { key: source, value: source }, t(`source.${source}`)))),
          h('div', { className: 'pm-seg', role: 'group', 'aria-label': t('a11y.list') },
            ['grid', 'list'].map((mode) => h('button', {
              key: mode, type: 'button', className: 'pm-seg-btn',
              'aria-pressed': filters.mode === mode,
              onClick: () => setFilters({ ...filters, mode }),
              title: t(`view.${mode}`), 'aria-label': t(`view.${mode}`),
            }, h(PaperIcon, { name: mode })))),
          h('button', { type: 'button', className: 'pm-btn pm-btn-primary', onClick: onAdd },
            h(IconAdd), t('action.add'))),
        library.phase === 'loading'
          ? h('div', { className: 'pm-status' }, t('status.loading'))
          : library.phase === 'error'
            ? h('div', { className: 'pm-error' }, `${t('status.error')}: ${library.message}`)
            : h('div', null,
              filtered || pageCount > 1
                ? h('div', { className: 'pm-list-head' },
                  h('span', null, fill(t('paper.count'), { total })),
                  pageCount > 1 ? h('span', null, `${page + 1} / ${pageCount}`) : null)
                : null,
              cards.length === 0
                ? emptyView
                : h('div', { className: filters.mode === 'grid' ? 'pm-grid' : 'pm-stack' },
                  cards.map((doc) => h(PaperCard, {
                    key: doc.id, t, doc, tools: toolsFor(doc), compact: filters.mode === 'list',
                    categoryNames: categoryNames(doc),
                    onOpen: () => onOpen(doc),
                    onEdit: () => onEdit(doc),
                    onDelete: () => onDelete(doc),
                  }))),
              total > PAGE_SIZE
                ? h('div', { className: 'pm-pager' },
                  h('button', {
                    type: 'button', className: 'pm-btn', disabled: page === 0,
                    onClick: () => setFilters({ ...filters, page: page - 1 }),
                  }, '‹'),
                  h('span', null, `${page + 1} / ${pageCount}`),
                  h('button', {
                    type: 'button', className: 'pm-btn', disabled: page + 1 >= pageCount,
                    onClick: () => setFilters({ ...filters, page: page + 1 }),
                  }, '›'))
                : null))
    }

    /** One row of the detail fact list. */
    function DetailRow({ label, children }) {
      return h('div', { className: 'pm-row' },
        h('div', { className: 'pm-row-label' }, label),
        h('div', { className: 'pm-row-value' }, children))
    }

    /**
     * The read-only detail view of one paper: the title and classification
     * chips, then grouped sections — the fact rows, the abstract, keywords,
     * and notes. Empty sections collapse instead of rendering placeholders.
     * The PDF actions sit beside the edit ones: open streams the stored file
     * into a new tab, upload picks a local file and posts the raw bytes.
     */
    function DetailView({ t, doc, busy, onEdit, onDelete, onBack, tools, onUploadPdf, categoryNames }) {
      const linkOf = (value) => /^https?:\/\//.test(value)
        ? h('a', { href: value, target: '_blank', rel: 'noreferrer' }, value)
        : value
      const chips = [
        ...(doc.direction !== '' ? [h('span', { key: 'dir', className: 'pm-chip pm-chip-track' }, doc.direction)] : []),
        ...(doc.taxonomyRef !== '' ? [h('span', { key: 'tax', className: 'pm-chip', title: doc.taxonomyRef }, doc.taxonomyRef)] : []),
        h(ArchiveBadge, { key: 'arch', t, status: doc.archiveStatus }),
      ]
      const infoRows = [
        { key: 'authors', label: t('paper.authors'), value: doc.authors.length > 0 ? doc.authors.join('、') : null },
        { key: 'link', label: t('paper.link'), value: doc.link === '' ? null : linkOf(doc.link) },
        { key: 'codeLink', label: t('paper.codeLink'), value: doc.codeLink === '' ? null : linkOf(doc.codeLink) },
        { key: 'publicationDate', label: t('paper.publicationDate'), value: doc.publicationDate },
        { key: 'source', label: t('paper.source'), value: `${t(`source.${doc.source}`)}${doc.sourceRef === '' ? '' : ` (${doc.sourceRef})`}` },
        { key: 'createdAt', label: t('paper.createdAt'), value: formatDate(doc.createdAt) },
        { key: 'updatedAt', label: t('paper.updatedAt'), value: formatDate(doc.updatedAt) },
      ].filter((row) => row.value !== null && row.value !== '')
        .map((row) => h(DetailRow, { key: row.key, label: row.label }, row.value))
      const categoryChips = categoryNames(doc).map((name) => h('span', { key: name, className: 'pm-chip' }, name))
      return h('div', null,
        h('div', { className: 'pm-toolbar' },
          h('button', { type: 'button', className: 'pm-btn', onClick: onBack }, h(IconBack), t('action.back')),
          h('button', { type: 'button', className: 'pm-btn', onClick: onEdit }, h(IconEdit), t('action.edit')),
          h('label', { className: `pm-btn pm-upload${doc.pdfPath === '' ? ' pm-btn-primary' : ''}` },
            h(IconUpload), busy ? t('detail.uploading') : t('detail.uploadPdf'),
            h('input', {
              type: 'file', accept: 'application/pdf,.pdf', disabled: busy,
              'aria-label': t('detail.uploadPdf'),
              onChange: (event) => {
                const file = event.target.files[0]
                event.target.value = ''
                onUploadPdf(doc, file)
              },
            })),
          h('button', { type: 'button', className: 'pm-link-btn', onClick: onDelete }, h(IconTrash), t('action.delete'))),
        h('div', { className: 'pm-detail' },
          h('div', { className: 'pm-detail-title' }, doc.title),
          h('div', { className: 'pm-detail-chips' }, chips),
          tools,
          h(LiteratureGraph, { key: doc.id, doc, t }),
          h('div', { className: 'pm-detail-section' }, infoRows),
          categoryChips.length > 0
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('detail.categories')),
              h('div', { className: 'pm-detail-chips' }, categoryChips))
            : null,
          doc.abstract !== ''
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('detail.section.abstract')),
              h('div', { className: 'pm-abstract', tabIndex: -1, 'data-paper-abstract': true }, doc.abstract))
            : null,
          doc.keywords.length > 0
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('paper.keywords')),
              h('div', { className: 'pm-detail-chips' },
                doc.keywords.map((keyword) => h('span', { key: keyword, className: 'pm-chip' }, keyword))))
            : null,
          doc.notes !== ''
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('detail.section.notes')),
              h('div', { className: 'pm-abstract' }, doc.notes))
            : null))
    }

    /**
     * The category-tree sidebar for one tree: the two fixed rows ("all
     * papers" and "uncategorized") above the node tree, and the head
     * actions to create a top-level category and collapse the panel. Each
     * node row shows a collapse caret when it has children (children hide
     * behind it; the vertical guide line connects parents to their
     * subtree), its direct-mount count, and, on hover, the add/rename/
     * remove actions. Creating and renaming run in an inline editor row
     * driven by `editor` — window.prompt is unavailable inside Electron.
     * `selected` names the active row: a category id, `''` for all papers,
     * `'?'` for uncategorized (no category id can collide with it).
     */
    function CategoryTree({
      t, label, ready, selected, busy, collapsedIds, dropProps,
      onSelect, onToggleNode, onToggleSide, onCreate, onRename, onRemove,
      editor, onEditorDraft, onEditorSubmit, onEditorCancel,
    }) {
      const byParent = new Map()
      for (const node of ready.nodes) {
        const list = byParent.get(node.parentId) ?? []
        list.push(node)
        byParent.set(node.parentId, list)
      }
      const editorRow = (key) => h('div', { className: 'pm-tree-editor', key },
        h('input', {
          value: editor.draft, placeholder: t('tree.promptName'), autoFocus: true,
          onChange: (event) => onEditorDraft(event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Enter') onEditorSubmit()
            if (event.key === 'Escape') onEditorCancel()
          },
        }),
        h('button', {
          type: 'button', className: 'pm-icon-btn', disabled: busy || editor.draft.trim() === '',
          title: t('tree.confirm'), 'aria-label': t('tree.confirm'),
          onClick: onEditorSubmit,
        }, '✓'),
        h('button', {
          type: 'button', className: 'pm-icon-btn', disabled: busy,
          title: t('tree.cancel'), 'aria-label': t('tree.cancel'),
          onClick: onEditorCancel,
        }, '✕'))
      const editorFor = (node) => editor !== null && editor.mode === 'rename' && editor.node.id === node.id
      const newUnder = (parentId) => editor !== null && editor.mode === 'create' && editor.parentId === parentId
      const actions = (node) => h('span', { className: 'pm-tree-item-actions' },
        h('button', {
          type: 'button', className: 'pm-icon-btn', disabled: busy,
          title: t('tree.addChild'), 'aria-label': t('tree.addChild'),
          onClick: (event) => { event.stopPropagation(); onCreate(node.id) },
        }, h(IconAdd)),
        h('button', {
          type: 'button', className: 'pm-icon-btn', disabled: busy,
          title: t('tree.rename'), 'aria-label': t('tree.rename'),
          onClick: (event) => { event.stopPropagation(); onRename(node) },
        }, h(IconEdit)),
        h('button', {
          type: 'button', className: 'pm-icon-btn', disabled: busy,
          title: t('tree.remove'), 'aria-label': t('tree.remove'),
          onClick: (event) => { event.stopPropagation(); onRemove(node) },
        }, h(IconTrash)))
      const row = (key, name, active, count) => h('div', {
        className: 'pm-tree-item', 'aria-selected': active, key,
        onClick: () => onSelect(key),
      },
      h('button', { type: 'button', className: 'pm-tree-name', title: name }, name),
      count > 0 ? h('span', { className: 'pm-tree-count' }, String(count)) : null)
      const branch = (node) => {
        const children = byParent.get(node.id) ?? []
        const collapsed = collapsedIds.includes(node.id)
        return h('div', { key: node.id },
          h('div', {
            ...dropProps(node), 'aria-selected': selected === node.id,
            onClick: () => onSelect(node.id),
          },
          children.length > 0
            ? h('button', {
              type: 'button', className: 'pm-tree-caret', disabled: busy,
              title: collapsed ? t('tree.expand') : t('tree.collapse'),
              'aria-label': collapsed ? t('tree.expand') : t('tree.collapse'),
              onClick: (event) => { event.stopPropagation(); onToggleNode(node.id) },
            }, collapsed ? '▸' : '▾')
            : h('span', { className: 'pm-tree-caret-spacer' }),
          h('button', { type: 'button', className: 'pm-tree-name', title: node.name }, node.name),
          (ready.counts[node.id] ?? 0) > 0
            ? h('span', { className: 'pm-tree-count' }, String(ready.counts[node.id]))
            : null,
          actions(node)),
          editorFor(node) ? editorRow(`edit:${node.id}`) : null,
          newUnder(node.id) ? editorRow(`new:${node.id}`) : null,
          children.length > 0 && !collapsed
            ? h('div', { className: 'pm-tree-children' }, children.map((child) => branch(child)))
            : null)
      }
      return h('aside', { className: 'pm-tree-side' },
        h('div', { className: 'pm-tree-head' },
          h('span', { className: 'pm-tree-head-label' }, label),
          h('span', { className: 'pm-tree-head-actions' },
            h('button', {
              type: 'button', className: 'pm-icon-btn', disabled: busy,
              title: t('tree.addRoot'), 'aria-label': t('tree.addRoot'),
              onClick: () => onCreate(''),
            }, h(IconAdd)),
            h('button', {
              type: 'button', className: 'pm-icon-btn pm-tree-side-toggle',
              title: t('tree.collapseSide'), 'aria-label': t('tree.collapseSide'),
              onClick: onToggleSide,
            }, h(PaperIcon, { name: 'collapse' })))),
        h('div', { className: 'pm-tree-list' },
          row('', t('tree.all'), selected === '', ready.mounted ?? 0),
          row('?', t('tree.uncategorized'), selected === '?', ready.uncategorized),
          newUnder('') ? editorRow('new-root') : null,
          (byParent.get('') ?? []).map((node) => branch(node))))
    }

    /**
     * One category-tree tab: the scrollable sidebar beside the papers under the
     * current selection — all papers, uncategorized, or one category subtree
     * (the server aggregates descendants). The right column keeps the
     * search, the compact card list, and the pager.
     */
    function TreeBrowseView({
      t, toolsFor, label, ready, papers, browse, onBrowse, busy, feedback,
      collapsedIds, sideCollapsed, onToggleNode, onToggleSide,
      editor, onEditorDraft, onEditorSubmit, onEditorCancel,
      onCreate, onRename, onRemove, onOpen, onEdit, onDelete, categoryNames, onMove,
    }) {
      const [drag, setDrag] = React.useState(null)
      const target = drag?.target
      React.useEffect(() => {
        if (!target || !collapsedIds.includes(target)) return
        const timer = setTimeout(() => onToggleNode(target), 550)
        return () => clearTimeout(timer)
      }, [target, collapsedIds, onToggleNode])

      // Only accept a drag that started on a card in this mounted tree.
      const dragProps = (doc) => ({
        draggable: !busy && !!ready,
        title: t('tree.drag'),
        onDragStart: (event) => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('application/x-uqmr-paper', doc.id)
          setDrag({ paperId: doc.id, target: null })
          if (sideCollapsed) onToggleSide()
        },
        onDragEnd: () => setDrag(null),
      })
      const dropProps = (node) => ({
        className: target === node.id ? 'pm-tree-item pm-drop-target' : 'pm-tree-item',
        onDragOver: (event) => {
          if (!drag || busy) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          if (target !== node.id) setDrag({ ...drag, target: node.id })
        },
        onDragLeave: () => {
          if (target === node.id) setDrag({ ...drag, target: null })
        },
        onDrop: (event) => {
          if (!drag || busy) return
          event.preventDefault()
          setDrag(null)
          if (event.dataTransfer.getData('application/x-uqmr-paper') === drag.paperId) {
            onMove(drag.paperId, node)
          }
        },
      })
      const selected = browse.uncategorized ? '?' : browse.node
      const select = (key) => {
        if (key === '?') onBrowse({ node: '', uncategorized: true, page: 0 })
        else onBrowse({ node: key, uncategorized: false, page: 0 })
      }
      const total = papers.phase === 'ready' ? papers.data.total : 0
      const page = browse.page
      const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
      const cards = papers.phase === 'ready' ? papers.data.papers : []
      const searching = browse.q.trim() !== ''
      return h('div', { className: drag ? 'pm-tree-layout pm-tree-dragging' : 'pm-tree-layout' },
        ready !== null && !sideCollapsed
          ? h(CategoryTree, {
            t, label, ready, selected, busy,
            collapsedIds, dropProps, onToggleNode, onToggleSide,
            editor, onEditorDraft, onEditorSubmit, onEditorCancel,
            onSelect: select, onCreate, onRename, onRemove,
          })
          : null,
        h('main', { className: 'pm-tree-main' },
          h('div', { className: 'pm-toolbar' },
            sideCollapsed ? h('button', {
              type: 'button', className: 'pm-btn pm-tree-side-toggle',
              title: t('tree.expandSide'), 'aria-label': t('tree.expandSide'),
              onClick: onToggleSide,
            }, h(IconTree)) : null,
            h('div', { className: 'pm-field' },
              h(PaperIcon, { name: 'search' }),
              h('input', {
                type: 'search', className: 'pm-input', value: browse.q,
                placeholder: t('search.placeholder'), 'aria-label': t('search.placeholder'),
                onChange: (event) => onBrowse({ q: event.target.value, page: 0 }),
              }))),
          papers.phase === 'loading'
            ? h('div', { className: 'pm-status' }, t('status.loading'))
            : papers.phase === 'error'
              ? h('div', { className: 'pm-error' }, `${t('status.error')}: ${papers.message}`)
              : h('div', { className: 'pm-tree-results' },
                h('div', { className: 'pm-list-head' },
                  h('span', null, fill(t('paper.count'), { total })),
                  feedback ? h('span', { className: 'pm-tree-feedback', role: 'status', title: feedback }, feedback) : null,
                  pageCount > 1 ? h('span', null, `${page + 1} / ${pageCount}`) : null),
                cards.length === 0
                  ? h('div', { className: 'pm-empty' },
                    h('div', { className: 'pm-empty-title' }, searching
                      ? fill(t('paper.searchEmpty'), { query: browse.q.trim() })
                      : t('tree.empty')))
                  : h('div', { className: 'pm-stack' },
                    cards.map((doc) => h(PaperCard, {
                      key: doc.id, t, doc, tools: toolsFor(doc), compact: true, categoryNames: categoryNames(doc),
                      dragProps: dragProps(doc),
                      onOpen: () => onOpen(doc),
                      onEdit: () => onEdit(doc),
                      onDelete: () => onDelete(doc),
                    }))),
                total > PAGE_SIZE
                  ? h('div', { className: 'pm-pager' },
                    h('button', {
                      type: 'button', className: 'pm-btn', disabled: page === 0,
                      onClick: () => onBrowse({ page: page - 1 }),
                    }, '‹'),
                    h('span', null, `${page + 1} / ${pageCount}`),
                    h('button', {
                      type: 'button', className: 'pm-btn', disabled: page + 1 >= pageCount,
                      onClick: () => onBrowse({ page: page + 1 }),
                    }, '›'))
                  : null)))
    }

    function AccessSettings({ t }) {
      const bridge = window.uqmrInstitution
      const [profiles, setProfiles] = React.useState([])
      const [enabled, setEnabled] = React.useState(false)
      const [email, setEmail] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState(false)
      React.useEffect(() => {
        requestJson(routeUrl('unpaywall')).then(r => setEnabled(r.enabled)).catch(() => setError(true))
        bridge?.status().then(list => setProfiles(list || [])).catch(() => setError(true))
      }, [])
      const run = async (key, action) => {
        setBusy(key)
        setError(false)
        try {
          if (key === 'mail') {
            const result = await requestJson(routeUrl('unpaywall'), action === 'clear' ? { method: 'DELETE' } : {
              method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
            })
            setEnabled(result.enabled)
            setEmail('')
          } else {
            if (!await bridge[action](key)) setError(true)
            setProfiles(await bridge.status() || [])
          }
        } catch { setError(true) } finally { setBusy('') }
      }
      return h('div', { className: 'pm-access' },
        h('section', { className: 'pm-form' },
          h('div', { className: 'pm-access-row' }, h('strong', null, 'Unpaywall'),
            enabled && h('span', { className: 'pm-chip pm-chip-track' }, t('access.on'))),
          h('div', { className: 'pm-hint' }, t('access.emailHint')),
          h('form', { className: 'pm-access-row', onSubmit: e => { e.preventDefault(); void run('mail', 'save') } },
            h('input', { type: 'email', value: email, required: true, maxLength: 254, placeholder: t('access.email'),
              'aria-label': t('access.email'), onChange: e => setEmail(e.target.value) }),
            h('button', { type: 'submit', className: 'pm-btn pm-btn-primary', disabled: !!busy || !email.trim() }, t(enabled ? 'access.change' : 'access.enable')),
            enabled && h('button', { type: 'button', className: 'pm-btn', disabled: !!busy, onClick: () => run('mail', 'clear') }, t('access.disable')))),
        error && h('div', { className: 'pm-notice pm-notice-error', role: 'alert' }, t('access.problem')),
        h('section', { className: 'pm-form' },
          h('strong', null, t('access.title')),
          h('div', { className: 'pm-hint' }, t(bridge ? 'access.hint' : 'access.web')),
          [['ieee','IEEE Xplore','ieeexplore.ieee.org'], ['elsevier','ScienceDirect','www.sciencedirect.com'], ['springer','Springer Nature','link.springer.com']].map(([key, name, site]) =>
            h('div', { key, className: 'pm-access-row pm-portal' },
              h('strong', null, name),
              profiles.includes(key) && h('span', { className: 'pm-chip pm-chip-track' }, t('access.on')),
              bridge && h('button', { type: 'button', className: 'pm-btn', disabled: !!busy, onClick: () => run(key, 'login') },
                busy === key ? '…' : t(profiles.includes(key) ? 'access.reopen' : 'access.login')),
              bridge && h('button', { type: 'button', className: 'pm-link-btn', disabled: !!busy, onClick: () => run(key, 'clear') }, t('access.clear')),
              h('a', { href: 'https://' + site + '/', target: '_blank', rel: 'noreferrer', title: t('access.open'), 'aria-label': t('access.open') + ' ' + name }, '↗'))),
          bridge && h('div', { className: 'pm-hint' }, t('access.restart'))))
    }

    function LiteratureGraph({ doc, t }) {
      const [data, setData] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [group, setGroup] = React.useState('references')
      const [pick, setPick] = React.useState(0)
      const [saved, setSaved] = React.useState({})
      const groups = ['references', 'citing', 'related']
      const load = async () => {
        setBusy(true)
        try {
          const info = await requestJson(routeUrl('actions'), {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: doc.id, action: 'literature' }),
          })
          setData(info)
          setGroup(groups.find(g => info[g]?.length) || groups[0])
          setPick(0)
        } catch { setData({ error: true }) } finally { setBusy(false) }
      }
      const save = async p => {
        const update = status => setSaved(prev => ({ ...prev, [p.id]: status }))
        update('saving')
        try {
          await requestJson(routeUrl('papers'), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: p.title, authors: p.authors, link: p.url, publicationDate: String(p.year || ''), sourceRef: 'openalex:' + p.id }),
          })
          update('added')
        } catch { update('failed') }
      }
      const rows = data?.[group] ?? []
      const selected = rows[pick]
      const years = data?.years?.slice(-6) ?? []
      const max = Math.max(1, ...years.map(y => y.count))
      const labels = [data?.referenceCount, data?.paper?.count, data?.related?.length]
      return h('section', { className: 'pm-detail-section pm-literature' },
        h('div', { className: 'pm-access-row' }, h('strong', null, t('graph.title')),
          h('button', { type: 'button', className: 'pm-btn', disabled: busy, onClick: load }, t(data ? 'graph.again' : 'graph.go'))),
        busy || !data?.paper ? h('div', { className: 'pm-hint', role: 'status' }, t(busy ? 'graph.loading'
          : data?.missing ? 'graph.missing' : data?.error ? 'graph.error' : 'graph.hint')) :
          h('div', { className: 'pm-network' },
            h('div', { className: 'pm-access-row pm-metrics' },
              h('div', null, h('div', { className: 'pm-hint' }, 'OpenAlex · ' + t('graph.cites')), h('strong', null, data.paper.count.toLocaleString())),
              years.length > 0 && h('div', { className: 'pm-spark', 'aria-label': t('graph.year') },
                years.map(y => h('span', { key: y.year, title: y.year + ' · ' + y.count }, y.count,
                  h('i', { style: { height: (2 + 28 * y.count / max) + 'px' } }), y.year)))),
            h('div', { className: 'pm-network-tabs' }, groups.map((g, i) =>
              h('button', { type: 'button', key: g, 'aria-pressed': group === g, onClick: () => { setGroup(g); setPick(0) } }, t('graph.' + g) + ' ' + labels[i]))),
            !!data.failed.length && h('div', { className: 'pm-hint' }, t('graph.partial')),
            selected ? h('div', null,
              h('div', { className: 'pm-map' },
                h('svg', { viewBox: '0 0 400 176', role: 'group', 'aria-label': t('graph.title') },
                  h('defs', null, h('marker', { id: 'pm-arrow', markerWidth: 6, markerHeight: 6, refX: 5, refY: 3, orient: 'auto-start-reverse' },
                    h('path', { d: 'M0 0L6 3L0 6Z', fill: 'currentColor' }))),
                  rows.map((p, i) => {
                    const a = Math.PI * 2 * i / rows.length
                    const x = 200 + 166 * Math.cos(a), y = 88 + 69 * Math.sin(a)
                    const dx = (x - 200) / Math.hypot(x - 200, y - 88), dy = (y - 88) / Math.hypot(x - 200, y - 88)
                    return h('g', { key: p.id, role: 'button', tabIndex: 0, 'aria-label': p.title, 'aria-pressed': i === pick,
                      onClick: () => setPick(i), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(i) } } },
                      h('title', null, p.title),
                      h('line', { x1: 200 + dx * 26, y1: 88 + dy * 26, x2: x - dx * 13, y2: y - dy * 13, stroke: 'currentColor',
                        strokeDasharray: group === 'related' ? '3 3' : undefined, opacity: i === pick ? 1 : 0.28,
                        markerEnd: group === 'references' ? 'url(#pm-arrow)' : undefined, markerStart: group === 'citing' ? 'url(#pm-arrow)' : undefined }),
                      h('circle', { cx: x, cy: y, r: i === pick ? 12 : 10, stroke: 'currentColor', fill: i === pick ? 'currentColor' : 'var(--pm-surface)' }),
                      h('text', { x, y: y + 3.5, textAnchor: 'middle', fontSize: 10, fill: i === pick ? 'var(--pm-surface)' : 'currentColor' }, i + 1))
                  }),
                  h('circle', { cx: 200, cy: 88, r: 22, fill: 'var(--pm-soft)', stroke: 'currentColor' }),
                  h('text', { x: 200, y: 91, textAnchor: 'middle', fontSize: 9, fill: 'currentColor' }, t('graph.focus')))),
              h('div', { className: 'pm-picked', 'aria-live': 'polite' },
                h('a', { href: selected.url, target: '_blank', rel: 'noreferrer' }, selected.title + ' ↗'),
                h('div', { className: 'pm-hint' }, [selected.year, selected.venue, selected.authors.slice(0, 3).join(', '), t('graph.cites') + ' ' + selected.count].filter(Boolean).join(' · ')),
                h('div', { className: 'pm-access-row' },
                  h('button', { className: 'pm-btn', 'aria-label': t('graph.previous'), disabled: !pick, onClick: () => setPick(pick - 1) }, '‹'),
                  (pick + 1) + ' / ' + rows.length,
                  h('button', { className: 'pm-btn', 'aria-label': t('graph.next'), disabled: pick === rows.length - 1, onClick: () => setPick(pick + 1) }, '›'),
                  h('button', { className: 'pm-btn', disabled: ['added','saving'].includes(saved[selected.id]), onClick: () => save(selected) },
                    saved[selected.id] === 'saving' ? '…' : t('graph.' + (saved[selected.id] || 'save'))))),
              h('div', { className: 'pm-hint' }, t('graph.note'))) : h('div', { className: 'pm-hint' }, t('graph.empty'))))
    }

    /** The PDF-root settings view. */
    function SettingsView({ t, settings, busy, notice, onSave, onReset, onMigrate }) {
      const [draft, setDraft] = React.useState('')
      const data = settings.phase === 'ready' ? settings.data : null
      return h('div', null,
        h('div', { className: 'pm-form' },
          h('div', { className: 'pm-form-title' }, t('settings.title')),
          h('div', { className: 'pm-form-row' },
            h('label', { className: 'pm-label' }, t('settings.pdfRoot')),
            h('input', {
              type: 'text', value: draft,
              placeholder: data?.pdfRoot ?? t('settings.placeholder'),
              onChange: (event) => setDraft(event.target.value),
            }),
            h('div', { className: 'pm-hint' }, t('settings.pdfRootHint'))),
          data !== null
            ? h('div', { className: 'pm-form-row' },
              h('div', { className: 'pm-kv-line' },
                h('span', { className: 'pm-label' }, `${t('settings.current')}: `),
                h('span', { className: 'pm-kv-path' }, data.pdfRoot),
                h('span', { className: 'pm-chip pm-chip-muted' },
                  t(`settings.pdfRootSource.${data.pdfRootSource}`))))
            : null,
          notice !== null
            ? h('div', {
              className: notice.tone === 'error' ? 'pm-notice pm-notice-error' : 'pm-notice pm-notice-note',
              role: notice.tone === 'error' ? 'alert' : 'status',
            }, notice.text)
            : null,
          h('div', { className: 'pm-form-actions' },
            h('button', {
              type: 'button', className: 'pm-btn pm-btn-primary', disabled: busy || draft.trim() === '',
              onClick: () => { onSave(draft.trim()); setDraft('') },
            }, t('settings.save')),
            h('button', { type: 'button', className: 'pm-btn', disabled: busy, onClick: onReset }, t('settings.reset')),
            data !== null && data.previousPdfRoot !== null
              ? h('button', { type: 'button', className: 'pm-btn', disabled: busy, onClick: onMigrate }, t('settings.migrate'))
              : null),
          data !== null && data.previousPdfRoot !== null
            ? h('div', { className: 'pm-hint' }, t('settings.migrateHint'))
            : null),
        h(AccessSettings, { t }))
    }

    /**
     * The panel body: tab state, the data loads, the event stream, and the
     * mutation handlers every view shares.
     */
    function Body({ t, sessions }) {
      const planGuard = React.useRef(null)
      const panel = React.useRef(null)
      const origin = React.useRef({ name: 'library' })
      const alive = React.useRef(true)
      const [view, setView] = React.useState({ name: 'library' })
      const [summary, setSummary] = React.useState({ phase: 'loading' })
      const [library, setLibrary] = React.useState({ phase: 'loading' })
      const [filters, setFilters] = React.useState({ q: '', source: '', page: 0, mode: 'grid' })
      const [dicts, setDicts] = React.useState({ phase: 'loading' })
      const [taxonomy, setTaxonomy] = React.useState(null)
      const [trees, setTrees] = React.useState({ phase: 'loading' })
      const [treeViews, setTreeViews] = React.useState({
        mine: { node: '', uncategorized: false, page: 0, q: '', collapsedIds: [] },
        uqmr: { node: '', uncategorized: false, page: 0, q: '', collapsedIds: [] },
      })
      const [treePapers, setTreePapers] = React.useState({ phase: 'loading' })
      const [settings, setSettings] = React.useState({ phase: 'loading' })
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [dupPrompt, setDupPrompt] = React.useState(null)
      const [formError, setFormError] = React.useState(null)
      const [treeEditor, setTreeEditor] = React.useState(null)
      const [sideCollapsed, setSideCollapsed] = React.useState(false)
      // Keep the originating list or detail mounted so its scroll and tree state survive.
      const [reader, setReader] = React.useState(null)
      const toolsFor = (doc, detailRefresh) => h(PaperActions, {
        key: doc.id, t, doc, sessions, detailRefresh, openReader: setReader,
      })

      const query = React.useMemo(() => {
        const params = new URLSearchParams()
        if (filters.q.trim() !== '') params.set('q', filters.q.trim())
        if (filters.source !== '') params.set('source', filters.source)
        params.set('offset', String(filters.page * PAGE_SIZE))
        params.set('limit', String(PAGE_SIZE))
        return params.toString()
      }, [filters.q, filters.source, filters.page])

      const loadSummary = React.useCallback(async () => {
        try {
          const data = await requestJson(routeUrl('state'))
          if (alive.current) setSummary({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) setSummary({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [])

      const loadLibrary = React.useCallback(async () => {
        try {
          const data = await requestJson(`${routeUrl('papers')}?${query}`)
          if (alive.current) setLibrary({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) setLibrary({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [query])

      const loadDicts = React.useCallback(async () => {
        try {
          const data = await requestJson(routeUrl('dicts'))
          if (alive.current) setDicts({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) setDicts({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [])

      // The tree tab under the current view; each tab keeps its own selection.
      const activeTab = ['detail', 'edit'].includes(view.name) ? origin.current.name : view.name === 'add' ? 'library' : view.name
      const activeTree = activeTab === 'taxonomy' ? 'uqmr' : 'mine'
      const browse = treeViews[activeTree]
      const setBrowse = React.useCallback((patch) => {
        setTreeViews((current) => ({ ...current, [activeTree]: { ...current[activeTree], ...patch } }))
      }, [activeTree])

      const treeQuery = React.useMemo(() => {
        const params = new URLSearchParams()
        if (browse.node !== '') params.set('category', browse.node)
        else if (browse.uncategorized) params.set('uncategorized', activeTree)
        else params.set('tree', activeTree)
        if (browse.q.trim() !== '') params.set('q', browse.q.trim())
        params.set('offset', String(browse.page * PAGE_SIZE))
        params.set('limit', String(PAGE_SIZE))
        return params.toString()
      }, [browse, activeTree])

      // Mutation responses and stream notifications may trigger overlapping reads.
      const treeRequest = React.useRef(0)
      const treePapersRequest = React.useRef(0)
      const loadTrees = React.useCallback(async () => {
        const request = ++treeRequest.current
        try {
          const [mine, uqmr] = await Promise.all([
            requestJson(`${routeUrl('tree')}?which=mine`),
            requestJson(`${routeUrl('tree')}?which=uqmr`),
          ])
          if (alive.current && request === treeRequest.current) setTrees({ phase: 'ready', data: { mine, uqmr } })
        } catch (error) {
          if (alive.current && request === treeRequest.current) setTrees({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [])

      const loadTreePapers = React.useCallback(async () => {
        const request = ++treePapersRequest.current
        try {
          const data = await requestJson(`${routeUrl('papers')}?${treeQuery}`)
          if (alive.current && request === treePapersRequest.current) setTreePapers({ phase: 'ready', data })
        } catch (error) {
          if (alive.current && request === treePapersRequest.current) setTreePapers({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [treeQuery])

      // Paper edits change both trees' counts even when no category node changes.
      const refreshPapers = React.useCallback(() => {
        void loadLibrary()
        void loadSummary()
        void loadTrees()
        void loadTreePapers()
      }, [loadLibrary, loadSummary, loadTrees, loadTreePapers])

      const loadSettings = React.useCallback(async () => {
        try {
          const data = await requestJson(routeUrl('settings'))
          if (alive.current) setSettings({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) setSettings({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [])

      const ensureTaxonomy = React.useCallback(async () => {
        if (taxonomy !== null) return
        try {
          const data = await requestJson(routeUrl('taxonomy'))
          if (alive.current) setTaxonomy(data)
        } catch {
          // The taxonomy picker degrades to free text; nothing to do here.
        }
      }, [taxonomy])

      // Mount effects, run once: install the stylesheet and mark the panel alive.
      React.useEffect(() => {
        ensureStyle()
        alive.current = true
        return () => { alive.current = false }
      }, [])

      // The Host pushes notices over Server-Sent Events: library, dictionary,
      // and settings changes made elsewhere (paper-watch saves, the tool, or
      // another panel tab). The panel refetches what a notice names.
      React.useEffect(() => {
        const stream = new EventSource(routeUrl('events'))
        stream.onmessage = (message) => {
          let event = null
          try { event = JSON.parse(message.data) } catch { return }
          if (event.kind === 'papers') {
            refreshPapers()
          } else if (event.kind === 'dicts') {
            void loadDicts()
          } else if (event.kind === 'tree') {
            void loadTrees()
            void loadTreePapers()
          } else if (event.kind === 'settings') {
            void loadSettings()
          }
        }
        return () => { stream.close() }
      }, [refreshPapers, loadDicts, loadSettings, loadTrees, loadTreePapers])

      // (Re)load on mount and whenever one of the list queries changes.
      React.useEffect(() => {
        void loadLibrary()
      }, [loadLibrary])
      React.useEffect(() => {
        void loadTreePapers()
      }, [loadTreePapers])
      React.useEffect(() => {
        void loadSummary()
        void loadDicts()
        void loadSettings()
        void ensureTaxonomy()
        void loadTrees()
      }, [loadSummary, loadDicts, loadSettings, ensureTaxonomy, loadTrees])

      const dictNames = React.useMemo(() => ({
        direction: (dicts.phase === 'ready' ? dicts.data.entries : [])
          .filter((entry) => entry.kind === 'direction').map((entry) => entry.name),
        algorithm: (dicts.phase === 'ready' ? dicts.data.entries : [])
          .filter((entry) => entry.kind === 'algorithm').map((entry) => entry.name),
      }), [dicts])

      // Category id → name for the card and detail chips.
      const categoryMap = React.useMemo(() => {
        const map = new Map()
        if (trees.phase === 'ready') {
          for (const tree of ['mine', 'uqmr']) {
            for (const node of trees.data[tree].nodes) map.set(node.id, node.name)
          }
        }
        return map
      }, [trees])
      const treeNodes = trees.phase === 'ready'
        ? { mine: trees.data.mine.nodes, uqmr: trees.data.uqmr.nodes }
        : null
      const categoryNames = (doc) => (doc.categoryIds ?? [])
        .map((id) => categoryMap.get(id))
        .filter((name) => name !== undefined)

      // Prefer the tree's current display name over a raw taxonomy path.
      const cardCategories = (doc) => {
        const names = categoryNames(doc)
        if (!doc.taxonomyRef) return names
        const category = treeNodes?.uqmr.find((node) => node.sourcePath === doc.taxonomyRef)
        return [category?.name ?? doc.taxonomyRef, ...names]
      }

      const rememberList = React.useCallback(() => {
        const scroll = ['.pm-body', '.pm-tree-list', '.pm-tree-results'].map(selector =>
          [selector, panel.current?.querySelector(selector)?.scrollTop ?? 0])
        origin.current = { name: view.name, scroll }
      }, [view.name])

      const returnToList = () => setView({ name: origin.current.name })
      React.useEffect(() => {
        if (view.name !== origin.current.name || !origin.current.scroll) return
        for (const [selector, top] of origin.current.scroll) {
          const node = panel.current?.querySelector(selector)
          if (node) node.scrollTop = top
        }
        origin.current.scroll = null
      }, [view.name])

      const openDetail = React.useCallback((doc) => {
        rememberList()
        setNotice(null)
        setDupPrompt(null)
        setFormError(null)
        setView({ name: 'detail', doc })
      }, [rememberList])

      // Consume the watch panel's one-shot selection after the dock switches.
      const watchPaper = React.useRef(null)
      React.useEffect(() => {
        const id = watchPaper.current ?? window.sessionStorage?.getItem('uqmr.openLibraryPaper')
        if (!id) return
        watchPaper.current = id
        window.sessionStorage.removeItem('uqmr.openLibraryPaper')
        let active = true
        requestJson(routeUrl('paper/' + encodeURIComponent(id))).then(({ paper }) => {
          if (active) openDetail(paper)
        }).catch(error => {
          if (active) setNotice({ tone: 'error', text: String(error.message) })
        })
        return () => { active = false }
      }, [])

      /** Open the edit form straight from a library card or the detail view. */
      const openDocEdit = React.useCallback((doc) => {
        rememberList()
        setNotice(null)
        setDupPrompt(null)
        setFormError(null)
        setView({ name: 'edit', doc, direct: true })
      }, [rememberList])

      const openEdit = React.useCallback(() => {
        setView((current) => (current.name === 'detail' ? { name: 'edit', doc: current.doc } : current))
      }, [])

      /** Upload one local PDF for a paper; the bytes stream to the Host. */
      const uploadPdf = React.useCallback(async (doc, file) => {
        if (!file) return
        setBusy(true)
        try {
          const bytes = await file.arrayBuffer()
          const result = await requestJson(`${routeUrl('pdf')}?paper=${encodeURIComponent(doc.id)}`, {
            method: 'POST',
            headers: { 'content-type': typeof file.type === 'string' && file.type !== '' ? file.type : 'application/pdf' },
            body: bytes,
          })
          if (!alive.current) return
          setView({ name: 'detail', doc: result.paper })
          setNotice({ tone: 'note', text: t('notice.pdfSaved') })
          refreshPapers()
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [refreshPapers, t])

      /** POST the add form; a duplicate opens the explicit force prompt. */
      const submitAdd = React.useCallback(async (input, force = false) => {
        setBusy(true)
        setFormError(null)
        try {
          const result = await requestJson(routeUrl('papers'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...input, force }),
          })
          if (!alive.current) return
          if (result.status === 'duplicated') {
            setDupPrompt({ field: result.field, existing: result.existing })
            return
          }
          setDupPrompt(null)
          setView({ name: 'library' })
          setNotice(null)
          refreshPapers()
          void loadDicts()
        } catch (error) {
          if (alive.current) setFormError(String(error?.message ?? error))
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [refreshPapers, loadDicts])

      /** PUT the edit form back to the Host. */
      const submitEdit = React.useCallback(async (input) => {
        const doc = view.name === 'edit' ? view.doc : null
        if (doc === null) return
        setBusy(true)
        setFormError(null)
        try {
          const result = await requestJson(`${routeUrl('paper')}/${encodeURIComponent(doc.id)}`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(input),
          })
          if (!alive.current) return
          if (result.status === 'updated') {
            setView({ name: 'detail', doc: result.paper })
            refreshPapers()
            void loadDicts()
          } else if (result.status === 'duplicated') {
            setFormError(`${t('dup.title')}: ${result.field === 'sourceRef' ? t('dup.bySourceRef') : t('dup.byTitle')} — ${result.existing.title}`)
          } else {
            setFormError(t('status.error'))
          }
        } catch (error) {
          if (alive.current) setFormError(String(error?.message ?? error))
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [view, refreshPapers, loadDicts, t])

      /** DELETE one paper after the browser confirm. */
      const removePaper = React.useCallback(async (doc) => {
        if (!window.confirm(t('action.confirmDelete'))) return
        setBusy(true)
        try {
          await requestJson(`${routeUrl('paper')}/${encodeURIComponent(doc.id)}`, { method: 'DELETE' })
          if (!alive.current) return
          setView(current => current.name === 'detail' ? { name: origin.current.name } : current)
          refreshPapers()
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [refreshPapers, t])

      React.useEffect(() => {
        if (notice?.tone !== 'moved') return
        const timer = setTimeout(() => setNotice(null), 2500)
        return () => clearTimeout(timer)
      }, [notice])

      const movePaper = React.useCallback(async (paperId, node) => {
        setBusy(true)
        try {
          await requestJson(routeUrl('paper-category'), {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paperId, categoryId: node.id }),
          })
          if (!alive.current) return
          refreshPapers()
          void loadDicts()
          setNotice({ tone: 'moved', text: fill(t('tree.moved'), { name: node.name }) })
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [refreshPapers, loadDicts, t])

      /** Open the inline editor: create under `parentId` or rename `node`. */
      const openTreeEditor = React.useCallback((mode, parentId, node) => {
        setTreeEditor({ mode, parentId, node, draft: node?.name ?? '' })
        // Creating under a collapsed parent would hide the editor row.
        if (mode === 'create' && parentId !== '') {
          setTreeViews((current) => ({
            ...current,
            [activeTree]: {
              ...current[activeTree],
              collapsedIds: current[activeTree].collapsedIds.filter((id) => id !== parentId),
            },
          }))
        }
      }, [activeTree])

      const setTreeEditorDraft = React.useCallback((draft) => {
        setTreeEditor((current) => (current === null ? current : { ...current, draft }))
      }, [])

      const cancelTreeEditor = React.useCallback(() => setTreeEditor(null), [])

      /** Submit the inline editor: POST a new node or PUT the new name. */
      const submitTreeEditor = React.useCallback(async () => {
        if (treeEditor === null) return
        const name = treeEditor.draft.trim()
        if (name === '') return
        const renaming = treeEditor.mode === 'rename'
        if (renaming && name === treeEditor.node.name) {
          setTreeEditor(null)
          return
        }
        setBusy(true)
        try {
          await requestJson(renaming
            ? `${routeUrl('tree')}/${encodeURIComponent(treeEditor.node.id)}`
            : routeUrl('tree'), {
            method: renaming ? 'PUT' : 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(renaming
              ? { name }
              : { tree: activeTree, parentId: treeEditor.parentId, name }),
          })
          if (!alive.current) return
          setTreeEditor(null)
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [treeEditor, activeTree])

      /** Collapse or expand one node's children in the active tree. */
      const toggleNode = React.useCallback((nodeId) => {
        setTreeViews((current) => {
          const pane = current[activeTree]
          const collapsedIds = pane.collapsedIds.includes(nodeId)
            ? pane.collapsedIds.filter((id) => id !== nodeId)
            : [...pane.collapsedIds, nodeId]
          return { ...current, [activeTree]: { ...pane, collapsedIds } }
        })
      }, [activeTree])

      const toggleSide = React.useCallback(() => setSideCollapsed((value) => !value), [])

      /** Delete one category subtree after the browser confirm. */
      const removeCategory = React.useCallback(async (tree, node) => {
        if (!window.confirm(fill(t('tree.confirmRemove'), { name: node.name }))) return
        setBusy(true)
        try {
          await requestJson(`${routeUrl('tree')}/${encodeURIComponent(node.id)}`, { method: 'DELETE' })
          if (!alive.current) return
          // The removed subtree may hold the selection; fall back to "all".
          setTreeViews((current) => ({
            ...current,
            [tree]: { ...current[tree], node: '', uncategorized: false, page: 0 },
          }))
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [t])

      /** Store or reset the PDF-root override. */
      const mutateSettings = React.useCallback(async (action, value) => {
        setBusy(true)
        try {
          const data = action === 'save'
            ? await requestJson(routeUrl('settings'), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ pdfRoot: value }),
            })
            : await requestJson(routeUrl('settings'), { method: 'DELETE' })
          if (!alive.current) return
          setSettings({ phase: 'ready', data })
          setNotice({ tone: 'note', text: action === 'save' ? t('settings.saved') : t('settings.resetDone') })
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [t])

      /** Copy the referenced PDFs from the previous root into the current one. */
      const migratePdfs = React.useCallback(async () => {
        setBusy(true)
        try {
          const result = await requestJson(routeUrl('settings/migrate-pdfs'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          })
          if (!alive.current) return
          setNotice({
            tone: 'note',
            text: fill(t('settings.migrated'), {
              moved: result.moved.length, skipped: result.skipped.length, missing: result.missing.length,
            }),
          })
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [t])

      const tabs = [
        { id: 'library', label: t('tab.library'), icon: IconBook },
        { id: 'dicts', label: t('tab.dicts'), icon: IconTree },
        { id: 'taxonomy', label: t('tab.taxonomy'), icon: IconTree },
        { id: 'settings', label: t('tab.settings'), icon: IconSettings },
      ]

      return h('div', { className: 'pm-page', ref: panel },
        h('div', { className: 'pm-head' },
          h('span', { className: 'pm-title' }, t('type.title')),
          h('div', { className: 'pm-tabs', role: 'tablist', 'aria-label': t('a11y.tabs') },
            tabs.map((tab) => h('button', {
              key: tab.id, type: 'button', className: 'pm-tab', role: 'tab',
              'aria-selected': activeTab === tab.id,
              onClick: () => {
                if (planGuard.current && !planGuard.current()) return
                setReader(null)
                if (reader && tab.id === activeTab) return
                origin.current = { name: tab.id }
                setNotice(null)
                setDupPrompt(null)
                setFormError(null)
                setView({ name: tab.id })
              },
            }, h(tab.icon), tab.label,
            tab.id === 'library' && summary.phase === 'ready'
              ? h('span', { className: 'pm-tab-count' }, summary.data.paperCount)
              : null))),
          !reader && notice !== null && notice.tone !== 'moved' && view.name !== 'settings'
            ? h('div', {
              className: notice.tone === 'error' ? 'pm-notice pm-notice-error' : 'pm-notice pm-notice-note',
              role: notice.tone === 'error' ? 'alert' : 'status',
            }, notice.text)
            : null),
        reader && h(PlanReader, {
          t, sessions, plan: reader, planGuard, onBack: () => setReader(null),
          origin: view.name === 'detail' ? t('reader.Detail') : t('tab.' + activeTab),
        }),
        h('div', { className: 'pm-body', key: view.name, hidden: !!reader },
          view.name === 'library'
            ? h(LibraryView, {
              t, toolsFor, library, filters, setFilters, categoryNames: cardCategories,
              onAdd: () => { setDupPrompt(null); setFormError(null); setView({ name: 'add' }) },
              onOpen: openDetail,
              onEdit: openDocEdit,
              onDelete: removePaper,
            })
            : view.name === 'detail'
              ? h(DetailView, {
                t, doc: view.doc, busy, categoryNames, onEdit: openEdit, onDelete: () => removePaper(view.doc),
                onBack: returnToList, tools: toolsFor(view.doc, library), onUploadPdf: uploadPdf,
              })
              : view.name === 'edit'
                ? h(PaperForm, {
                  t, dictNames, taxonomy, treeNodes, initial: view.doc, pending: busy, error: formError,
                  onSubmit: submitEdit,
                  onCancel: view.direct ? returnToList : () => setView({ name: 'detail', doc: view.doc }),
                })
                : view.name === 'add'
                  ? h('div', null,
                    dupPrompt !== null
                      ? h('div', { className: 'pm-dup', role: 'status' },
                        h('div', { className: 'pm-dup-title' }, t('dup.title')),
                        h('div', { className: 'pm-dup-existing' },
                          `${dupPrompt.field === 'sourceRef' ? t('dup.bySourceRef') : t('dup.byTitle')} — ${t('dup.existing')}《${dupPrompt.existing.title}》`),
                        h('div', { className: 'pm-dup-actions' },
                          h('button', {
                            type: 'button', className: 'pm-btn', disabled: busy,
                            onClick: () => setDupPrompt(null),
                          }, t('action.back')),
                          h('button', {
                            type: 'button', className: 'pm-btn pm-btn-primary', disabled: busy,
                            onClick: () => submitAdd(dupPrompt.input, true),
                          }, t('action.stillAdd'))))
                      : null,
                    h(PaperForm, {
                      t, dictNames, taxonomy, treeNodes, initial: null, pending: busy, error: formError,
                      onSubmit: (input) => { setDupPrompt((current) => (current === null ? { input } : current)); submitAdd(input, false) },
                      onCancel: () => setView({ name: 'library' }),
                    }))
                  : view.name === 'dicts' || view.name === 'taxonomy'
                    ? h(TreeBrowseView, {
                      t, toolsFor, busy, categoryNames: cardCategories,
                      label: t(view.name === 'dicts' ? 'tab.dicts' : 'tab.taxonomy'),
                      ready: trees.phase === 'ready' ? trees.data[activeTree] : null,
                      papers: treePapers, browse, onBrowse: setBrowse,
                      collapsedIds: browse.collapsedIds,
                      sideCollapsed, onToggleNode: toggleNode, onToggleSide: toggleSide,
                      editor: treeEditor,
                      onEditorDraft: setTreeEditorDraft,
                      onEditorSubmit: submitTreeEditor,
                      onEditorCancel: cancelTreeEditor,
                      onCreate: (parentId) => openTreeEditor('create', parentId, null),
                      onRename: (node) => openTreeEditor('rename', '', node),
                      onRemove: (node) => removeCategory(activeTree, node),
                      onMove: movePaper,
                      feedback: notice?.tone === 'moved' ? notice.text : null,
                      onOpen: openDetail, onEdit: openDocEdit, onDelete: removePaper,
                    })
                    : view.name === 'settings'
                        ? h(SettingsView, {
                          t, settings, busy, notice,
                          onSave: (value) => mutateSettings('save', value),
                          onReset: () => mutateSettings('reset'),
                          onMigrate: migratePdfs,
                        })
                        : null))
    }

    return {
      inject: ['locale', 'panels', 'sessions'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'paper-management: dictionaries')
        const t = ctx.locale.bind(NS)
        // One dock-placement panel: its nav row opens the paper library in the
        // frame's right dock column, so it stays visible while chatting.
        ctx.effect(() => ctx.panels.register({
          id: ID,
          order: 51,
          nav: true,
          label: () => t('type.title'),
          icon: () => h(NavGlyph),
          placement: 'dock',
          dockToggle: () => ({ collapse: t('dock.collapse'), expand: t('dock.expand') }),
          content: () => h(Body, { t, sessions: ctx.sessions }),
        }), 'paper-management: dock panel')
      },
    }
  },
})
