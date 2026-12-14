/**
 * Paper management — browser half.
 *
 * Registers a right-Sidebar page type ("论文管理") with a guide entry, and its
 * body: the library (search, filters, grid/list views, paging), one paper's
 * detail and edit form, the A-track dictionary manager, the B-track taxonomy
 * browser, and the PDF-root settings.
 *
 * Everything is read from the Host over document-relative JSON routes served
 * by the same web server, so the panel works in the served Web page and in
 * the Desktop window (whose protocol handler forwards unknown paths to its
 * Host). Library/dictionary/settings changes made elsewhere — including by
 * the paper-watch panel and the `paper_library` tool — arrive over the
 * plugin's event stream and refresh the visible view.
 *
 * No Harness Client package is imported as a module; React comes from the
 * browser module table.
 */

window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-paper-management',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** This plugin's identity: package name, panel id, and locale namespace. */
    const ID = '@deepseek-ai/dsh-paper-management'
    const NS = 'paperManagement'

    /** Papers per page, in either view mode. */
    const PAGE_SIZE = 30

    /** Copy for the two shipped languages; the locale service falls back to English. */
    const zh = {
      'type.title': '论文管理',
      'status.loading': '正在读取文献库…',
      'status.error': '读取失败',
      'status.problem': '提示',
      'tab.library': '文献库',
      'tab.dicts': '字典',
      'tab.taxonomy': '分类',
      'tab.settings': '设置',
      'action.add': '添加论文',
      'action.adding': '添加中…',
      'action.edit': '编辑',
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
      'source.pending': '待归档',
      'archive.none': '未归档',
      'archive.pending': '归档待定',
      'archive.archived': '已归档',
      'view.grid': '网格',
      'view.list': '列表',
      'paper.count': '共 {total} 篇',
      'paper.empty': '文献库还是空的。点「添加论文」手动录入，或到论文监测面板把感兴趣的论文一键保存进来。',
      'empty.title': '文献库还没有论文',
      'paper.searchEmpty': '没有匹配「{query}」的论文。',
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
      'form.direction': '方向（A 轨）',
      'form.directionHint': '自由填写；已有方向会自动进字典',
      'form.algorithmName': '算法名（A 轨）',
      'form.taxonomyRef': '归档类别（B 轨）',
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
      'dicts.title': '方向与算法字典',
      'dicts.lead': 'A 轨分类字典：录入论文时填写的方向与算法名会自动收录到这里，也可以手动维护。',
      'dicts.direction': '方向',
      'dicts.algorithm': '算法',
      'dicts.addPlaceholder': '输入名称后回车添加',
      'dicts.empty': '暂无条目',
      'dicts.confirmRemove': '确定删除字典项「{name}」吗？已有论文上保存的名称不受影响。',
      'dicts.count': '{count} 项',
      'taxonomy.title': 'UQMRLab 分类体系',
      'taxonomy.lead': 'B 轨对齐 uqmrlib 五方向 29 子类别。在论文表单里选择一个子类别，即完成与算法库的对齐；留空表示暂不对齐。',
      'taxonomy.count': '{count} 个子类别',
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
      'detail.openPdf': '打开 PDF',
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
      'type.title': 'Papers',
      'status.loading': 'Loading the library…',
      'status.error': 'Failed to load',
      'status.problem': 'Notice',
      'tab.library': 'Library',
      'tab.dicts': 'Dictionaries',
      'tab.taxonomy': 'Taxonomy',
      'tab.settings': 'Settings',
      'action.add': 'Add paper',
      'action.adding': 'Adding…',
      'action.edit': 'Edit',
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
      'source.pending': 'Pending archive',
      'archive.none': 'Unfiled',
      'archive.pending': 'Pending',
      'archive.archived': 'Archived',
      'view.grid': 'Grid',
      'view.list': 'List',
      'paper.count': '{total} papers',
      'paper.empty': 'The library is empty. Add a paper here, or save interesting ones from the paper watch panel.',
      'empty.title': 'No papers yet',
      'paper.searchEmpty': 'No papers match "{query}".',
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
      'form.direction': 'Direction (track A)',
      'form.directionHint': 'Free text; known names grow the dictionary',
      'form.algorithmName': 'Algorithm (track A)',
      'form.taxonomyRef': 'Category (track B)',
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
      'dicts.title': 'Direction and algorithm dictionaries',
      'dicts.lead': 'Track A: the direction and algorithm names typed into papers are collected here automatically, and you can maintain them by hand.',
      'dicts.direction': 'Direction',
      'dicts.algorithm': 'Algorithm',
      'dicts.addPlaceholder': 'Type a name and press Enter to add',
      'dicts.empty': 'No entries yet',
      'dicts.confirmRemove': 'Remove dictionary entry "{name}"? Names already saved on papers are unaffected.',
      'dicts.count': '{count} entries',
      'taxonomy.title': 'UQMRLab taxonomy',
      'taxonomy.lead': 'Track B aligns with the uqmrlib five directions and 29 sub-categories. Pick one on a paper to align it with the algorithm library; leave it empty to skip alignment.',
      'taxonomy.count': '{count} sub-categories',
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
      'detail.openPdf': 'Open PDF',
      'detail.uploadPdf': 'Upload PDF',
      'detail.uploading': 'Uploading…',
      'detail.section.abstract': 'Abstract',
      'detail.section.notes': 'Notes',
      'notice.pdfSaved': 'PDF saved.',
      'error.auth': 'Sign-in required.',
      'a11y.tabs': 'Paper management views',
      'a11y.list': 'Papers',
    }

    /**
     * Page styles: the same two-layer approach as the paper-watch panel —
     * structure rules over theme tokens only, so light and dark themes both
     * work without a second stylesheet.
     */
    const CSS = `
.pm-page { display: flex; flex-direction: column; height: 100%; min-height: 0; box-sizing: border-box; color: var(--dsw-alias-label-primary); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.5; }
.pm-head { flex: 0 0 auto; display: flex; flex-direction: column; gap: 10px; padding: 12px 14px 10px; background: var(--dsw-alias-bg-layer-1); border-bottom: 0.5px solid var(--dsw-alias-border-l1); }
.pm-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pm-title { flex: 1 1 auto; min-width: 0; font-size: 15px; line-height: 22px; font-weight: 600; letter-spacing: -0.01em; }
.pm-tabs { display: flex; gap: 2px; padding: 3px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); }
.pm-tab { flex: 1 1 0; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 5px 8px; font: inherit; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: var(--dsw-radius-md); cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pm-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pm-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-elevation-soft, 0 1px 2px rgba(0, 0, 0, 0.08)); font-weight: 500; }
.pm-tab svg { width: 13px; height: 13px; flex: none; }
.pm-btn { flex: none; display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 12px; line-height: 24px; padding: 0 11px; color: var(--dsw-alias-label-primary); background: transparent; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); cursor: pointer; white-space: nowrap; transition: background-color 120ms ease, border-color 120ms ease; }
@media (hover: hover) { .pm-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.pm-btn:disabled { opacity: .45; cursor: default; }
.pm-btn-primary { color: var(--dsw-alias-label-on-color); background: var(--dsw-alias-button-primary-fill); border-color: transparent; font-weight: 500; }
@media (hover: hover) { .pm-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-button-primary-fill)); } }
.pm-icon-btn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: var(--dsw-radius-md); cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pm-icon-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pm-icon-btn:disabled { opacity: .45; cursor: default; }
.pm-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 12px 14px 16px; scrollbar-gutter: stable; overscroll-behavior: contain; }
.pm-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-bottom: 10px; }
.pm-spacer { flex: 1 1 auto; }
.pm-field { display: flex; align-items: center; gap: 4px; flex: 1 1 140px; box-sizing: border-box; height: 32px; padding: 0 4px 0 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); transition: border-color 120ms ease; }
.pm-field:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.pm-input { flex: 1 1 auto; min-width: 0; padding: 0; color: var(--dsw-alias-label-primary); font: inherit; background: transparent; border: none; outline: none; }
.pm-input::placeholder { color: var(--dsw-alias-label-dimmed); }
.pm-select { box-sizing: border-box; height: 32px; padding: 0 6px; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; background: transparent; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); }
.pm-seg { display: inline-flex; gap: 2px; padding: 2px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); }
.pm-seg-btn { padding: 2px 9px; font: inherit; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); background: transparent; border: none; border-radius: var(--dsw-radius-sm); cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pm-seg-btn:hover { color: var(--dsw-alias-label-primary); } }
.pm-seg-btn[aria-pressed='true'] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-weight: 500; }
.pm-list-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 2px 0 8px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.pm-list-head strong { color: var(--dsw-alias-label-primary); font-weight: 500; font-variant-numeric: tabular-nums; }
.pm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
.pm-stack { display: flex; flex-direction: column; gap: 8px; }
.pm-card { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--dsw-alias-card-fill); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease; }
@media (hover: hover) { .pm-card:hover { background: var(--dsw-alias-card-fill-hover); border-color: var(--dsw-alias-border-l2); box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0, 0, 0, 0.08)); } }
.pm-card-chips { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.pm-card-title { color: var(--dsw-alias-label-primary); font-weight: 500; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; cursor: pointer; background: none; border: none; padding: 0; font: inherit; font-size: 13px; line-height: 1.5; text-align: left; }
@media (hover: hover) { .pm-card-title:hover { color: var(--dsw-alias-link); } }
.pm-card-meta { display: block; min-width: 0; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-card-foot { display: flex; align-items: center; gap: 6px; margin-top: auto; padding-top: 8px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.pm-card-foot-actions { display: inline-flex; gap: 2px; margin-left: auto; opacity: .72; transition: opacity 120ms ease; }
@media (hover: hover) { .pm-card:hover .pm-card-foot-actions, .pm-card-foot-actions:focus-within { opacity: 1; } }
.pm-list-card { flex-direction: row; align-items: center; gap: 10px; padding: 9px 12px; cursor: pointer; }
.pm-list-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.pm-list-title { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.pm-list-side { display: flex; align-items: center; gap: 4px; flex: none; max-width: 40%; }
.pm-list-side .pm-chip { max-width: 150px; }
.pm-chip-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
.pm-chip { max-width: 100%; padding: 0 7px; line-height: 18px; font-size: 11px; color: var(--dsw-alias-label-secondary); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-chip-track { color: var(--dsw-alias-state-business-primary); border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-state-business-tertiary); }
.pm-chip-muted { color: var(--dsw-alias-label-tertiary); border-color: var(--dsw-alias-border-l1); }
.pm-link-btn { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; font: inherit; font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-secondary); background: transparent; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); cursor: pointer; text-decoration: none; transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pm-link-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pm-link-btn:disabled { opacity: .45; cursor: default; }
.pm-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 56px 12px; text-align: center; }
.pm-empty-icon { width: 44px; height: 44px; color: var(--dsw-alias-label-dimmed); opacity: .85; }
.pm-empty-title { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; }
.pm-empty-text { max-width: 280px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.pm-pager { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 14px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.pm-detail { display: flex; flex-direction: column; gap: 10px; padding: 14px; background: var(--dsw-alias-card-fill); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); }
.pm-detail-title { font-size: 15px; line-height: 1.5; font-weight: 600; overflow-wrap: anywhere; }
.pm-detail-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.pm-detail-section { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.pm-section-label { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-weight: 600; letter-spacing: .02em; }
.pm-abstract { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.pm-row { display: flex; gap: 8px; padding: 3px 0; font-size: 12px; line-height: 1.55; }
.pm-row-label { flex: 0 0 76px; color: var(--dsw-alias-label-tertiary); }
.pm-row-value { flex: 1 1 auto; min-width: 0; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; white-space: pre-wrap; }
.pm-row-value a { color: var(--dsw-alias-link); }
.pm-form { display: flex; flex-direction: column; gap: 10px; padding: 14px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); }
.pm-form-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.pm-form-row { display: flex; flex-direction: column; gap: 4px; }
.pm-label { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; }
.pm-hint { color: var(--dsw-alias-label-dimmed); font-size: 11px; line-height: 16px; }
.pm-form input, .pm-form select, .pm-form textarea { box-sizing: border-box; width: 100%; padding: 5px 8px; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); outline: none; transition: border-color 120ms ease; }
.pm-form input:focus, .pm-form select:focus, .pm-form textarea:focus { border-color: var(--dsw-alias-state-business-primary); }
.pm-form textarea { resize: vertical; min-height: 60px; }
.pm-form input::placeholder, .pm-form textarea::placeholder { color: var(--dsw-alias-label-dimmed); }
.pm-form-actions { display: flex; align-items: center; gap: 8px; }
.pm-dup { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-left: 2px solid var(--dsw-alias-state-business-primary); border-radius: var(--dsw-radius-lg); }
.pm-dup-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.pm-dup-existing { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.pm-dup-actions { display: flex; justify-content: flex-end; gap: 8px; }
.pm-dict-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 420px) { .pm-dict-grid { grid-template-columns: 1fr; } }
.pm-dict-col { display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--dsw-alias-card-fill); border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); }
.pm-input-box { box-sizing: border-box; width: 100%; height: 30px; padding: 0 9px; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; background: var(--dsw-alias-bg-base); border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); outline: none; transition: border-color 120ms ease; }
.pm-input-box:focus { border-color: var(--dsw-alias-state-business-primary); }
.pm-input-box::placeholder { color: var(--dsw-alias-label-dimmed); }
.pm-dict-list { display: flex; flex-direction: column; gap: 1px; }
.pm-dict-item { display: flex; align-items: center; gap: 6px; padding: 1px 0; }
.pm-dict-name { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 20px; overflow-wrap: anywhere; }
.pm-tax-group { margin-bottom: 14px; }
.pm-tax-dir { display: flex; align-items: baseline; gap: 6px; margin-bottom: 6px; color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.pm-tax-count { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-weight: 400; font-variant-numeric: tabular-nums; }
.pm-tax-items { display: flex; flex-wrap: wrap; gap: 5px; }
.pm-tax-chip { padding: 2px 9px; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px; transition: color 120ms ease, border-color 120ms ease; }
@media (hover: hover) { .pm-tax-chip:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l3); } }
.pm-notice { box-sizing: border-box; padding: 6px 9px; font-size: 12px; line-height: 18px; border-radius: var(--dsw-radius-md); border: 0.5px solid transparent; }
.pm-notice-note { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); }
.pm-notice-error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); border-color: var(--dsw-alias-state-error-secondary); }
.pm-status { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.pm-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.pm-kv-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pm-kv-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; overflow-wrap: anywhere; }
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

    function IconTag() {
      return h('svg', { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': true },
        h('path', {
          d: 'M2.5 8.2V3a.5.5 0 0 1 .5-.5h5.2a1 1 0 0 1 .7.3l4.6 4.6a1 1 0 0 1 0 1.4l-3.9 3.9a1 1 0 0 1-1.4 0L2.8 8.9a1 1 0 0 1-.3-.7Z',
          fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round',
        }),
        h('circle', { cx: 5.4, cy: 5.4, r: 0.9, fill: 'currentColor' }))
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

    /**
     * The add/edit form. Both uses share one component: `initial` carries the
     * stored document for an edit, absent for an add.
     */
    function PaperForm({ t, dictNames, taxonomy, initial, pending, error, onSubmit, onCancel }) {
      const isEdit = initial !== null && initial !== undefined
      const [draft, setDraft] = React.useState(() => ({
        title: initial?.title ?? '',
        link: initial?.link ?? '',
        codeLink: initial?.codeLink ?? '',
        direction: initial?.direction ?? '',
        algorithmName: initial?.algorithmName ?? '',
        taxonomyRef: initial?.taxonomyRef ?? '',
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
        onSubmit({
          title: draft.title.trim(),
          link: draft.link.trim(),
          codeLink: draft.codeLink.trim(),
          direction: draft.direction.trim(),
          algorithmName: draft.algorithmName.trim(),
          taxonomyRef: draft.taxonomyRef,
          abstract: draft.abstract.trim(),
          keywords: splitList(draft.keywords),
          authors: splitList(draft.authors),
          publicationDate: draft.publicationDate.trim(),
          notes: draft.notes,
        })
      }
      const directionOptions = dictNames.direction ?? []
      const algorithmOptions = dictNames.algorithm ?? []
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
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.direction')),
          h('input', {
            type: 'text', value: draft.direction, onChange: set('direction'), list: 'pm-dict-direction',
            placeholder: directionOptions.length > 0 ? directionOptions[0] : '',
          }),
          h('datalist', { id: 'pm-dict-direction' },
            directionOptions.map((name) => h('option', { key: name, value: name }))),
          h('div', { className: 'pm-hint' }, t('form.directionHint'))),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.algorithmName')),
          h('input', {
            type: 'text', value: draft.algorithmName, onChange: set('algorithmName'), list: 'pm-dict-algorithm',
          }),
          h('datalist', { id: 'pm-dict-algorithm' },
            algorithmOptions.map((name) => h('option', { key: name, value: name })))),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.taxonomyRef')),
          h('select', { value: draft.taxonomyRef, onChange: set('taxonomyRef') },
            h('option', { value: '' }, t('form.taxonomyNone')),
            ...(taxonomy?.directions ?? []).map((direction) => h('optgroup', { key: direction.id, label: `${direction.zh}（${direction.en}）` },
              ...(taxonomy?.categories ?? [])
                .filter((category) => category.path.startsWith(`${direction.id}/`))
                .map((category) => h('option', { key: category.path, value: category.path }, `${category.path} ${category.zh}`)))))),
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
            pending ? (isEdit ? t('action.saving') : t('action.adding')) : (isEdit ? t('action.saving') : t('action.add'))),
          h('button', { type: 'button', className: 'pm-btn', disabled: pending, onClick: onCancel }, t('action.back'))))
    }

    /**
     * One paper card. The grid form leads with its category chips and closes
     * with an archive-status footer; the list form (compact) is one row. The
     * whole card opens the detail; the icon buttons stop the propagation so
     * they never double-fire the open.
     */
    function PaperCard({ t, doc, onOpen, onEdit, onDelete, compact = false }) {
      const chips = []
      if (doc.direction !== '') chips.push(h('span', { key: 'dir', className: 'pm-chip pm-chip-track' }, doc.direction))
      if (doc.algorithmName !== '') chips.push(h('span', { key: 'alg', className: 'pm-chip', title: doc.algorithmName }, doc.algorithmName))
      if (doc.taxonomyRef !== '') chips.push(h('span', { key: 'tax', className: 'pm-chip', title: doc.taxonomyRef }, doc.taxonomyRef))
      const metaBits = []
      if (doc.authors.length > 0) metaBits.push(doc.authors.join('、'))
      if (doc.publicationDate !== '') metaBits.push(doc.publicationDate)
      metaBits.push(t(`source.${doc.source}`))
      const archiveLabel = t(`archive.${doc.archiveStatus === 'pending' || doc.archiveStatus === 'archived' ? doc.archiveStatus : 'none'}`)
      const stop = (fn) => (event) => { event.stopPropagation(); fn() }
      const actions = h('div', { className: 'pm-card-foot-actions' },
        h('button', { type: 'button', className: 'pm-icon-btn', title: t('action.edit'), 'aria-label': t('action.edit'), onClick: stop(onEdit) }, h(IconEdit)),
        h('button', { type: 'button', className: 'pm-icon-btn', title: t('action.delete'), 'aria-label': t('action.delete'), onClick: stop(onDelete) }, h(IconTrash)))
      if (compact) {
        return h('div', { className: 'pm-card pm-list-card', onClick: onOpen },
          h('div', { className: 'pm-list-main' },
            h('button', { type: 'button', className: 'pm-card-title pm-list-title', onClick: stop(onOpen) }, doc.title),
            h('div', { className: 'pm-card-meta' }, metaBits.join(' · '))),
          chips.length > 0 ? h('div', { className: 'pm-list-side' }, chips.slice(0, 2)) : null,
          actions)
      }
      return h('div', { className: 'pm-card', onClick: onOpen },
        chips.length > 0 ? h('div', { className: 'pm-card-chips' }, chips) : null,
        h('button', { type: 'button', className: 'pm-card-title', onClick: stop(onOpen) }, doc.title),
        h('div', { className: 'pm-card-meta' }, metaBits.join(' · ')),
        h('div', { className: 'pm-card-foot' },
          h('span', { className: 'pm-chip pm-chip-muted' }, archiveLabel),
          actions))
    }

    /**
     * The library view: search and filters, the grid/list switch, the page
     * window, the add entry point, and the illustrated empty state.
     */
    function LibraryView({ t, library, filters, setFilters, onAdd, onOpen, onEdit, onDelete }) {
      const data = library.phase === 'ready' ? library.data : null
      const total = data?.total ?? 0
      const page = filters.page
      const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
      const cards = data === null ? [] : data.papers
      const searching = filters.q.trim() !== ''
      const emptyView = h('div', { className: 'pm-empty' },
        h(IconEmptyLibrary, { className: 'pm-empty-icon' }),
        h('div', { className: 'pm-empty-title' }, searching
          ? fill(t('paper.searchEmpty'), { query: filters.q.trim() })
          : t('empty.title')),
        searching ? null : h('div', { className: 'pm-empty-text' }, t('paper.empty')),
        searching ? null : h('button', {
          type: 'button', className: 'pm-btn pm-btn-primary', onClick: onAdd,
        }, h(IconAdd), t('action.add')))
      return h('div', null,
        h('div', { className: 'pm-toolbar' },
          h('div', { className: 'pm-field' },
            h('input', {
              type: 'search', className: 'pm-input', value: filters.q,
              placeholder: t('search.placeholder'),
              onChange: (event) => setFilters({ ...filters, q: event.target.value, page: 0 }),
            })),
          h('select', {
            className: 'pm-select', value: filters.source,
            onChange: (event) => setFilters({ ...filters, source: event.target.value, page: 0 }),
          },
          h('option', { value: '' }, t('filter.source')),
          ['manual', 'monitor', 'search', 'pending'].map((source) => h('option', { key: source, value: source }, t(`source.${source}`)))),
          h('div', { className: 'pm-seg', role: 'group', 'aria-label': t('a11y.list') },
            ['grid', 'list'].map((mode) => h('button', {
              key: mode, type: 'button', className: 'pm-seg-btn',
              'aria-pressed': filters.mode === mode,
              onClick: () => setFilters({ ...filters, mode }),
            }, t(`view.${mode}`)))),
          h('div', { className: 'pm-spacer' }),
          h('button', { type: 'button', className: 'pm-btn pm-btn-primary', onClick: onAdd },
            h(IconAdd), t('action.add'))),
        library.phase === 'loading'
          ? h('div', { className: 'pm-status' }, t('status.loading'))
          : library.phase === 'error'
            ? h('div', { className: 'pm-error' }, `${t('status.error')}: ${library.message}`)
            : h('div', null,
              h('div', { className: 'pm-list-head' },
                h('span', null, fill(t('paper.count'), { total })),
                h('span', null, `${page + 1} / ${pageCount}`)),
              cards.length === 0
                ? emptyView
                : h('div', { className: filters.mode === 'grid' ? 'pm-grid' : 'pm-stack' },
                  cards.map((doc) => h(PaperCard, {
                    key: doc.id, t, doc, compact: filters.mode === 'list',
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
    function DetailView({ t, doc, busy, onEdit, onDelete, onBack, onOpenPdf, onUploadPdf }) {
      const linkOf = (value) => /^https?:\/\//.test(value)
        ? h('a', { href: value, target: '_blank', rel: 'noreferrer' }, value)
        : value
      const archiveLabel = t(`archive.${doc.archiveStatus === 'pending' || doc.archiveStatus === 'archived' ? doc.archiveStatus : 'none'}`)
      const chips = [
        ...(doc.direction !== '' ? [h('span', { key: 'dir', className: 'pm-chip pm-chip-track' }, doc.direction)] : []),
        ...(doc.algorithmName !== '' ? [h('span', { key: 'alg', className: 'pm-chip', title: doc.algorithmName }, doc.algorithmName)] : []),
        ...(doc.taxonomyRef !== '' ? [h('span', { key: 'tax', className: 'pm-chip', title: doc.taxonomyRef }, doc.taxonomyRef)] : []),
        h('span', { key: 'arch', className: 'pm-chip pm-chip-muted' }, archiveLabel),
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
      return h('div', null,
        h('div', { className: 'pm-toolbar' },
          h('button', { type: 'button', className: 'pm-btn', onClick: onBack }, h(IconBack), t('action.back')),
          h('button', { type: 'button', className: 'pm-btn', onClick: onEdit }, h(IconEdit), t('action.edit')),
          doc.pdfPath !== ''
            ? h('button', { type: 'button', className: 'pm-btn', onClick: () => onOpenPdf(doc) }, h(IconBook), t('detail.openPdf'))
            : null,
          h('label', { className: `pm-btn${doc.pdfPath === '' ? ' pm-btn-primary' : ''}` },
            h(IconUpload), busy ? t('detail.uploading') : t('detail.uploadPdf'),
            h('input', {
              type: 'file', accept: 'application/pdf,.pdf', style: { display: 'none' },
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
          h('div', { className: 'pm-detail-section' }, infoRows),
          doc.abstract !== ''
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('detail.section.abstract')),
              h('div', { className: 'pm-abstract' }, doc.abstract))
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

    /** One A-track dictionary column with its add field. */
    function DictColumn({ t, kind, label, entries, disabled, onAdd, onRemove }) {
      const [draft, setDraft] = React.useState('')
      const submit = () => {
        const name = draft.trim()
        if (name === '') return
        setDraft('')
        onAdd(kind, name)
      }
      return h('div', { className: 'pm-dict-col' },
        h('div', { className: 'pm-form-title' }, label),
        h('input', {
          type: 'text', className: 'pm-input-box', value: draft,
          placeholder: t('dicts.addPlaceholder'),
          onChange: (event) => setDraft(event.target.value),
          onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); submit() } },
        }),
        entries.length === 0
          ? h('div', { className: 'pm-status' }, t('dicts.empty'))
          : h('div', { className: 'pm-dict-list' }, entries.map((entry) => h('div', { key: `${entry.kind}:${entry.name}`, className: 'pm-dict-item' },
            h('span', { className: 'pm-dict-name' }, entry.name),
            h('button', {
              type: 'button', className: 'pm-icon-btn', title: t('action.delete'), 'aria-label': t('action.delete'), disabled,
              onClick: () => onRemove(entry),
            }, h(IconTrash))))),
        h('div', { className: 'pm-status' }, fill(t('dicts.count'), { count: entries.length })))
    }

    /** The A-track dictionary manager. */
    function DictsView({ t, dicts, busy, onAdd, onRemove }) {
      const entries = dicts.phase === 'ready' ? dicts.data.entries : []
      const of = (kind) => entries.filter((entry) => entry.kind === kind)
      return h('div', null,
        h('div', { className: 'pm-status', style: { marginBottom: '10px' } }, t('dicts.lead')),
        dicts.phase === 'error'
          ? h('div', { className: 'pm-error' }, `${t('status.error')}: ${dicts.message}`)
          : h('div', { className: 'pm-dict-grid' },
            h(DictColumn, {
              t, kind: 'direction', label: t('dicts.direction'), entries: of('direction'), disabled: busy,
              onAdd, onRemove,
            }),
            h(DictColumn, {
              t, kind: 'algorithm', label: t('dicts.algorithm'), entries: of('algorithm'), disabled: busy,
              onAdd, onRemove,
            })))
    }

    /** The B-track taxonomy browser. */
    function TaxonomyView({ t, taxonomy }) {
      if (taxonomy === null) return h('div', { className: 'pm-status' }, t('status.loading'))
      return h('div', null,
        h('div', { className: 'pm-status', style: { marginBottom: '10px' } }, t('taxonomy.lead')),
        taxonomy.directions.map((direction) => {
          const items = taxonomy.categories
            .filter((category) => category.path.startsWith(`${direction.id}/`))
          return h('div', { key: direction.id, className: 'pm-tax-group' },
            h('div', { className: 'pm-tax-dir' },
              `${direction.zh}（${direction.en}）`,
              h('span', { className: 'pm-tax-count' }, fill(t('taxonomy.count'), { count: items.length }))),
            h('div', { className: 'pm-tax-items' },
              items.map((category) => h('span', {
                key: category.path, className: 'pm-tax-chip',
                title: `${category.path} ${category.en}`,
              }, `${category.zh}`))))
        }))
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
            : null))
    }

    /**
     * The panel body: tab state, the data loads, the event stream, and the
     * mutation handlers every view shares.
     */
    function Body({ t }) {
      const alive = React.useRef(true)
      const [view, setView] = React.useState({ name: 'library' })
      const [summary, setSummary] = React.useState({ phase: 'loading' })
      const [library, setLibrary] = React.useState({ phase: 'loading' })
      const [filters, setFilters] = React.useState({ q: '', source: '', page: 0, mode: 'grid' })
      const [dicts, setDicts] = React.useState({ phase: 'loading' })
      const [taxonomy, setTaxonomy] = React.useState(null)
      const [settings, setSettings] = React.useState({ phase: 'loading' })
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState(null)
      const [dupPrompt, setDupPrompt] = React.useState(null)
      const [formError, setFormError] = React.useState(null)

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
            void loadLibrary()
            void loadSummary()
          } else if (event.kind === 'dicts') {
            void loadDicts()
          } else if (event.kind === 'settings') {
            void loadSettings()
          }
        }
        return () => { stream.close() }
      }, [loadLibrary, loadSummary, loadDicts, loadSettings])

      // (Re)load on mount and whenever the library query changes.
      React.useEffect(() => {
        void loadLibrary()
      }, [loadLibrary])
      React.useEffect(() => {
        void loadSummary()
        void loadDicts()
        void loadSettings()
        void ensureTaxonomy()
      }, [loadSummary, loadDicts, loadSettings, ensureTaxonomy])

      const dictNames = React.useMemo(() => ({
        direction: (dicts.phase === 'ready' ? dicts.data.entries : [])
          .filter((entry) => entry.kind === 'direction').map((entry) => entry.name),
        algorithm: (dicts.phase === 'ready' ? dicts.data.entries : [])
          .filter((entry) => entry.kind === 'algorithm').map((entry) => entry.name),
      }), [dicts])

      const openDetail = React.useCallback((doc) => {
        setNotice(null)
        setDupPrompt(null)
        setFormError(null)
        setView({ name: 'detail', doc })
      }, [])

      /** Open the edit form straight from a library card or the detail view. */
      const openDocEdit = React.useCallback((doc) => {
        setNotice(null)
        setDupPrompt(null)
        setFormError(null)
        setView({ name: 'edit', doc })
      }, [])

      const openEdit = React.useCallback(() => {
        setView((current) => (current.name === 'detail' ? { name: 'edit', doc: current.doc } : current))
      }, [])

      /** Open the stored PDF in a new tab; the Host serves it with auth. */
      const openPdf = React.useCallback((doc) => {
        window.open(routeUrl(`pdf/${encodeURIComponent(doc.id)}`), '_blank', 'noopener')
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
          void loadLibrary()
          void loadSummary()
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [loadLibrary, loadSummary, t])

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
          void loadLibrary()
          void loadSummary()
          void loadDicts()
        } catch (error) {
          if (alive.current) setFormError(String(error?.message ?? error))
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [loadLibrary, loadSummary, loadDicts])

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
            void loadLibrary()
            void loadSummary()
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
      }, [view, loadLibrary, loadSummary, loadDicts, t])

      /** DELETE one paper after the browser confirm. */
      const removePaper = React.useCallback(async (doc) => {
        if (!window.confirm(t('action.confirmDelete'))) return
        setBusy(true)
        try {
          await requestJson(`${routeUrl('paper')}/${encodeURIComponent(doc.id)}`, { method: 'DELETE' })
          if (!alive.current) return
          setView({ name: 'library' })
          void loadLibrary()
          void loadSummary()
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [loadLibrary, loadSummary, t])

      /** Add or remove one dictionary entry. */
      const mutateDict = React.useCallback(async (action, kind, name) => {
        setBusy(true)
        try {
          if (action === 'add') {
            await requestJson(routeUrl('dicts'), {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ kind, name }),
            })
          } else {
            await requestJson(`${routeUrl('dicts')}/${encodeURIComponent(kind)}/${encodeURIComponent(name)}`, { method: 'DELETE' })
          }
        } catch (error) {
          if (alive.current) setNotice({ tone: 'error', text: String(error?.message ?? error) })
        } finally {
          if (alive.current) setBusy(false)
        }
      }, [])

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
        { id: 'dicts', label: t('tab.dicts'), icon: IconTag },
        { id: 'taxonomy', label: t('tab.taxonomy'), icon: IconTag },
        { id: 'settings', label: t('tab.settings'), icon: IconSettings },
      ]
      const activeTab = ['detail', 'edit', 'add'].includes(view.name) ? 'library' : view.name

      return h('div', { className: 'pm-page' },
        h('div', { className: 'pm-head' },
          h('div', { className: 'pm-title-row' },
            h('div', { className: 'pm-title' }, t('type.title')),
            summary.phase === 'ready'
              ? h('span', { className: 'pm-status' }, fill(t('paper.count'), { total: summary.data.paperCount }))
              : null),
          h('div', { className: 'pm-tabs', role: 'tablist', 'aria-label': t('a11y.tabs') },
            tabs.map((tab) => h('button', {
              key: tab.id, type: 'button', className: 'pm-tab', role: 'tab',
              'aria-selected': activeTab === tab.id,
              onClick: () => { setNotice(null); setDupPrompt(null); setFormError(null); setView({ name: tab.id }) },
            }, h(tab.icon), tab.label))),
          notice !== null && view.name !== 'settings'
            ? h('div', {
              className: notice.tone === 'error' ? 'pm-notice pm-notice-error' : 'pm-notice pm-notice-note',
              role: notice.tone === 'error' ? 'alert' : 'status',
            }, notice.text)
            : null),
        h('div', { className: 'pm-body' },
          view.name === 'library'
            ? h(LibraryView, {
              t, library, filters, setFilters,
              onAdd: () => { setDupPrompt(null); setFormError(null); setView({ name: 'add' }) },
              onOpen: openDetail,
              onEdit: openDocEdit,
              onDelete: removePaper,
            })
            : view.name === 'detail'
              ? h(DetailView, {
                t, doc: view.doc, busy, onEdit: openEdit, onDelete: () => removePaper(view.doc),
                onBack: () => setView({ name: 'library' }),
                onOpenPdf: openPdf, onUploadPdf: uploadPdf,
              })
              : view.name === 'edit'
                ? h(PaperForm, {
                  t, dictNames, taxonomy, initial: view.doc, pending: busy, error: formError,
                  onSubmit: submitEdit,
                  onCancel: () => setView({ name: 'detail', doc: view.doc }),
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
                      t, dictNames, taxonomy, initial: null, pending: busy, error: formError,
                      onSubmit: (input) => { setDupPrompt((current) => (current === null ? { input } : current)); submitAdd(input, false) },
                      onCancel: () => setView({ name: 'library' }),
                    }))
                  : view.name === 'dicts'
                    ? h(DictsView, {
                      t, dicts, busy,
                      onAdd: (kind, name) => mutateDict('add', kind, name),
                      onRemove: (entry) => {
                        if (window.confirm(fill(t('dicts.confirmRemove'), { name: entry.name }))) {
                          mutateDict('remove', entry.kind, entry.name)
                        }
                      },
                    })
                    : view.name === 'taxonomy'
                      ? h(TaxonomyView, { t, taxonomy })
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
      inject: ['locale', 'panels'],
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
          content: () => h(Body, { t }),
        }), 'paper-management: dock panel')
      },
    }
  },
})
