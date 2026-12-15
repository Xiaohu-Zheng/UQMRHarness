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
      'tab.dicts': '我的文献',
      'tab.taxonomy': 'UQMR文献',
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
      'form.direction': '我的文献 · 方向',
      'form.directionHint': '自由填写；与「我的文献」树分类同名时自动挂载，已有方向自动进字典',
      'form.directionTree': '从「我的文献」分类树选择',
      'form.taxonomyRef': 'UQMR文献',
      'form.taxonomyRefHint': '选「UQMR文献」树的预置类别，保存时自动挂载',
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
      'tree.collapse': '折叠子分类',
      'tree.expand': '展开子分类',
      'tree.confirmRemove': '删除分类「{name}」？其子分类将一并删除，相关文献的此归属会被移除（论文本身保留）。',
      'tree.empty': '这里还没有文献。',
      'tree.none': '暂无分类',
      'form.categories': '分类归属',
      'form.categoriesHint': '在两棵分类树中勾选（可多选）；全部留空时，新增论文会按方向名自动挂载',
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
      'tab.dicts': 'My papers',
      'tab.taxonomy': 'UQMR papers',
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
      'form.direction': 'My papers · direction',
      'form.directionHint': 'Free text; auto-attached when it matches a category in the My papers tree; known names grow the dictionary',
      'form.directionTree': 'Pick from the My papers tree',
      'form.taxonomyRef': 'UQMR papers',
      'form.taxonomyRefHint': 'Pick a preset category in the UQMR papers tree; attached on save',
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
      'tree.collapse': 'Collapse sub-categories',
      'tree.expand': 'Expand sub-categories',
      'tree.confirmRemove': 'Delete "{name}"? Its sub-categories are removed too, and papers lose this attachment (the papers stay).',
      'tree.empty': 'No papers here yet.',
      'tree.none': 'No categories yet',
      'form.categories': 'Categories',
      'form.categoriesHint': 'Pick from both trees (multi-select); leaving all unchecked lets a new paper auto-attach by its direction name',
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
.pm-direction-line { position: relative; }
.pm-direction-line > input { width: 100%; padding-right: 30px; }
.pm-direction-toggle { position: absolute; top: 50%; right: 3px; transform: translateY(-50%); }
.pm-direction-tree { position: absolute; top: calc(100% + 2px); left: 0; right: 0; z-index: 30; display: flex; flex-direction: column; gap: 1px; max-height: 280px; overflow-y: auto; padding: 4px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); box-shadow: var(--dsw-elevation-soft, 0 4px 14px rgba(0, 0, 0, 0.25)); }
.pm-direction-tree .pm-cat-node { gap: 7px; padding: 1px 5px; border-radius: var(--dsw-radius-sm); }
@media (hover: hover) { .pm-direction-tree .pm-cat-node:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.pm-direction-tree .pm-cat-node label { font-size: 12px; line-height: 20px; }
.pm-direction-tree .pm-cat-node input { width: 12px; height: 12px; }
.pm-direction-root > .pm-cat-node label { font-weight: 600; }
.pm-direction-active { background: var(--dsw-alias-interactive-bg-hover); }
.pm-form-actions { display: flex; align-items: center; gap: 8px; }
.pm-dup { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); border-left: 2px solid var(--dsw-alias-state-business-primary); border-radius: var(--dsw-radius-lg); }
.pm-dup-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.pm-dup-existing { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.pm-dup-actions { display: flex; justify-content: flex-end; gap: 8px; }
.pm-notice { box-sizing: border-box; padding: 6px 9px; font-size: 12px; line-height: 18px; border-radius: var(--dsw-radius-md); border: 0.5px solid transparent; }
.pm-notice-note { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); }
.pm-notice-error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-interactive-bg-hover-danger); border-color: var(--dsw-alias-state-error-secondary); }
.pm-status { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.pm-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.pm-kv-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pm-kv-path { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; overflow-wrap: anywhere; }
.pm-tree-layout { display: flex; gap: 12px; align-items: flex-start; }
.pm-tree-side { flex: 0 0 172px; min-width: 0; position: sticky; top: 0; display: flex; flex-direction: column; gap: 6px; }
@media (max-width: 420px) { .pm-tree-side { flex-basis: 140px; } }
.pm-tree-side-collapsed { flex: 0 0 32px; align-items: center; }
.pm-tree-side-toggle { flex: none; }
.pm-tree-main { flex: 1 1 auto; min-width: 0; }
.pm-tree-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.pm-tree-head-actions { display: inline-flex; align-items: center; gap: 0; }
.pm-tree-head-label { color: var(--dsw-alias-label-tertiary); font-size: 11px; font-weight: 600; letter-spacing: .02em; }
.pm-tree-list { display: flex; flex-direction: column; gap: 1px; }
.pm-tree-item { display: flex; align-items: center; gap: 2px; min-width: 0; padding: 2px 4px 2px 0; border-radius: var(--dsw-radius-md); cursor: pointer; color: var(--dsw-alias-label-secondary); transition: background-color 120ms ease, color 120ms ease; }
@media (hover: hover) { .pm-tree-item:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); } }
.pm-tree-item[aria-selected='true'] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-selected, var(--dsw-alias-interactive-bg-hover)); font-weight: 500; }
.pm-tree-name { flex: 1 1 auto; min-width: 0; font: inherit; font-size: 12px; line-height: 22px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; background: none; border: none; padding: 0; cursor: pointer; color: inherit; }
.pm-tree-count { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }
.pm-tree-item-actions { display: none; align-items: center; gap: 0; flex: none; }
@media (hover: hover) { .pm-tree-item:hover .pm-tree-item-actions, .pm-tree-item:focus-within .pm-tree-item-actions { display: inline-flex; } }
.pm-tree-caret { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 22px; padding: 0; border: none; background: none; color: var(--dsw-alias-label-tertiary); cursor: pointer; font-size: 10px; }
.pm-tree-caret-spacer { flex: none; width: 16px; }
.pm-tree-editor { display: flex; align-items: center; gap: 4px; padding: 2px 4px 2px 0; }
.pm-tree-editor input { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 22px; padding: 0 6px; }
.pm-tree-editor .pm-icon-btn { flex: none; }
.pm-tree-children { margin-left: 10px; padding-left: 8px; border-left: 1px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; gap: 1px; }
.pm-tree-form { display: flex; flex-direction: column; gap: 10px; }
.pm-cat-group { display: flex; flex-direction: column; gap: 2px; }
.pm-cat-group + .pm-cat-group { margin-top: 8px; }
.pm-cat-node { display: flex; align-items: center; gap: 6px; padding: 1px 0; }
.pm-cat-node input { width: auto; margin: 0; }
.pm-cat-node label { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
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

    /**
     * Render one category-tree branch as indented checkboxes. `depth` only
     * drives the left inset; the whole tree stays expanded.
     */
    function CategoryChecks({ nodes, byParent, depth, draft, setDraft }) {
      const children = byParent.get('') ?? []
      const own = depth === 0 ? children : nodes
      return own.map((node) => h('div', { key: node.id },
        h('div', { className: 'pm-cat-node', style: { paddingLeft: `${depth * 14}px` } },
          h('input', {
            type: 'checkbox', id: `pm-cat-${node.id}`,
            checked: (draft.categoryIds ?? draft.initialCategoryIds).includes(node.id),
            onChange: (event) => {
              setDraft((previous) => {
                const current = previous.categoryIds ?? previous.initialCategoryIds
                return {
                  ...previous,
                  categoryIds: event.target.checked
                    ? [...current, node.id]
                    : current.filter((id) => id !== node.id),
                }
              })
            },
          }),
          h('label', { htmlFor: `pm-cat-${node.id}`, title: node.name }, node.name)),
        h(CategoryChecks, {
          nodes: byParent.get(node.id) ?? [], byParent, depth: depth + 1, draft, setDraft,
        })))
    }

    /**
     * The select-style chevron for the direction tree toggle; flips when
     * the picker is open.
     */
    function IconDirectionChevron({ up }) {
      return h('svg', {
        viewBox: '0 0 8 8', width: 8, height: 8, 'aria-hidden': true,
        style: up ? { transform: 'rotate(180deg)' } : undefined,
      }, h('path', {
        d: 'M1.6 3l2.4 2.4L6.4 3',
        fill: 'none', stroke: 'currentColor', 'stroke-width': 1.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      }))
    }

    /**
     * The 我的文献 tree as a single-choice picker for the form's direction
     * field. Choosing a node fills the field with the node's name — saving
     * attaches the paper to the same-named tree category — and collapses via
     * `onPick`. The field stays free-text: the picker only fills it in.
     */
    function DirectionPickTree({ t, nodes, draft, setDraft, onPick }) {
      const byParent = new Map()
      for (const node of nodes) {
        const list = byParent.get(node.parentId) ?? []
        list.push(node)
        byParent.set(node.parentId, list)
      }
      const render = (parentId, depth) => (byParent.get(parentId) ?? []).map((node) => {
        const active = draft.direction === node.name
        return h('div', { key: node.id, className: depth === 0 ? 'pm-direction-root' : undefined },
          h('div', {
            className: `pm-cat-node${active ? ' pm-direction-active' : ''}`,
            style: { paddingLeft: `${depth * 16}px` },
          },
            h('input', {
              type: 'radio', name: 'pm-direction-pick', id: `pm-direction-${node.id}`,
              checked: active,
              onChange: () => {
                setDraft((previous) => ({ ...previous, direction: node.name }))
                onPick()
              },
            }),
            h('label', { htmlFor: `pm-direction-${node.id}`, title: node.name }, node.name)),
          render(node.id, depth + 1))
      })
      return h('div', { className: 'pm-direction-tree' },
        nodes.length === 0 ? h('div', { className: 'pm-hint' }, t('tree.none')) : render('', 0))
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
        abstract: initial?.abstract ?? '',
        keywords: Array.isArray(initial?.keywords) ? initial.keywords.join(', ') : '',
        authors: Array.isArray(initial?.authors) ? initial.authors.join(', ') : '',
        publicationDate: initial?.publicationDate ?? '',
        notes: initial?.notes ?? '',
        // null = the user never touched the picker: the field stays absent on
        // submit, so a changed direction/UQMR ref re-derives the name-based
        // attachments on the server (the add path already did this).
        categoryIds: null,
        // The picker reads this until the user touches it.
        initialCategoryIds: Array.isArray(initial?.categoryIds) ? [...initial.categoryIds] : [],
      }))
      const set = (name) => (event) => {
        const value = event.target.value
        setDraft((previous) => ({ ...previous, [name]: value }))
      }
      const [directionTreeOpen, setDirectionTreeOpen] = React.useState(false)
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
          abstract: draft.abstract.trim(),
          keywords: splitList(draft.keywords),
          authors: splitList(draft.authors),
          publicationDate: draft.publicationDate.trim(),
          notes: draft.notes,
        }
        // An untouched picker omits the field entirely, so a changed
        // direction or UQMR ref re-derives the attachments by name; a touched
        // one wins (an explicit empty list clears the attachments).
        if (draft.categoryIds !== null) input.categoryIds = draft.categoryIds
        onSubmit(input)
      }
      const directionOptions = dictNames.direction ?? []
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
          h('div', { className: 'pm-direction-line' },
            h('input', {
              type: 'text', value: draft.direction, onChange: set('direction'), list: 'pm-dict-direction',
              placeholder: directionOptions.length > 0 ? directionOptions[0] : '',
            }),
            h('button', {
              type: 'button', className: 'pm-icon-btn pm-direction-toggle', title: t('form.directionTree'),
              'aria-expanded': directionTreeOpen, disabled: treeNodes === null,
              onClick: () => setDirectionTreeOpen((open) => !open),
            }, h(IconDirectionChevron, { up: directionTreeOpen })),
            directionTreeOpen && treeNodes !== null
              ? h(DirectionPickTree, { t, nodes: treeNodes.mine ?? [], draft, setDraft, onPick: () => setDirectionTreeOpen(false) })
              : null),
          h('datalist', { id: 'pm-dict-direction' },
            directionOptions.map((name) => h('option', { key: name, value: name }))),
          h('div', { className: 'pm-hint' }, t('form.directionHint'))),
        h('div', { className: 'pm-form-row' },
          h('label', { className: 'pm-label' }, t('form.taxonomyRef')),
          h('select', { value: draft.taxonomyRef, onChange: set('taxonomyRef') },
            h('option', { value: '' }, t('form.taxonomyNone')),
            ...(taxonomy?.directions ?? []).map((direction) => h('optgroup', { key: direction.id, label: `${direction.zh}（${direction.en}）` },
              ...(taxonomy?.categories ?? [])
                .filter((category) => category.path.startsWith(`${direction.id}/`))
                .map((category) => h('option', { key: category.path, value: category.path }, `${category.path} ${category.zh}`))))),
          h('div', { className: 'pm-hint' }, t('form.taxonomyRefHint'))),
        treeNodes !== null
          ? h('div', { className: 'pm-form-row' },
            h('label', { className: 'pm-label' }, t('form.categories')),
            h('div', { className: 'pm-tree-form' },
              ['mine', 'uqmr'].map((tree) => {
                const nodes = treeNodes[tree] ?? []
                const byParent = new Map()
                for (const node of nodes) {
                  const list = byParent.get(node.parentId) ?? []
                  list.push(node)
                  byParent.set(node.parentId, list)
                }
                return h('div', { key: tree, className: 'pm-cat-group' },
                  h('div', { className: 'pm-section-label' }, t(`tab.${tree === 'mine' ? 'dicts' : 'taxonomy'}`)),
                  nodes.length === 0
                    ? h('div', { className: 'pm-hint' }, t('tree.none'))
                    : h(CategoryChecks, { nodes: byParent.get('') ?? [], byParent, depth: 0, draft, setDraft }))
              })),
            h('div', { className: 'pm-hint' }, t('form.categoriesHint')))
          : null,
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
    function PaperCard({ t, doc, onOpen, onEdit, onDelete, compact = false, categoryNames = [] }) {
      const chips = []
      if (doc.direction !== '') chips.push(h('span', { key: 'dir', className: 'pm-chip pm-chip-track' }, doc.direction))
      if (doc.taxonomyRef !== '') chips.push(h('span', { key: 'tax', className: 'pm-chip', title: doc.taxonomyRef }, doc.taxonomyRef))
      categoryNames.forEach((name) => chips.push(h('span', { key: `cat:${name}`, className: 'pm-chip' }, name)))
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
    function LibraryView({ t, library, filters, setFilters, onAdd, onOpen, onEdit, onDelete, categoryNames }) {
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
    function DetailView({ t, doc, busy, onEdit, onDelete, onBack, onOpenPdf, onUploadPdf, categoryNames }) {
      const linkOf = (value) => /^https?:\/\//.test(value)
        ? h('a', { href: value, target: '_blank', rel: 'noreferrer' }, value)
        : value
      const archiveLabel = t(`archive.${doc.archiveStatus === 'pending' || doc.archiveStatus === 'archived' ? doc.archiveStatus : 'none'}`)
      const chips = [
        ...(doc.direction !== '' ? [h('span', { key: 'dir', className: 'pm-chip pm-chip-track' }, doc.direction)] : []),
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
      const categoryChips = categoryNames(doc).map((name) => h('span', { key: name, className: 'pm-chip' }, name))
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
          categoryChips.length > 0
            ? h('div', { className: 'pm-detail-section' },
              h('div', { className: 'pm-section-label' }, t('form.categories')),
              h('div', { className: 'pm-detail-chips' }, categoryChips))
            : null,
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
      t, label, ready, selected, busy, collapsedIds, sideCollapsed,
      onSelect, onToggleNode, onToggleSide, onCreate, onRename, onRemove,
      editor, onEditorDraft, onEditorSubmit, onEditorCancel,
    }) {
      if (sideCollapsed) {
        return h('aside', { className: 'pm-tree-side pm-tree-side-collapsed' },
          h('button', {
            type: 'button', className: 'pm-icon-btn pm-tree-side-toggle',
            title: t('tree.expandSide'), 'aria-label': t('tree.expandSide'),
            onClick: onToggleSide,
          }, '›'))
      }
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
      h('span', { className: 'pm-tree-name', title: name }, name),
      count > 0 ? h('span', { className: 'pm-tree-count' }, String(count)) : null)
      const branch = (node) => {
        const children = byParent.get(node.id) ?? []
        const collapsed = collapsedIds.includes(node.id)
        return h('div', { key: node.id },
          h('div', {
            className: 'pm-tree-item', 'aria-selected': selected === node.id,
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
          h('span', { className: 'pm-tree-name', title: node.name }, node.name),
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
            }, '‹'))),
        h('div', { className: 'pm-tree-list' },
          row('', t('tree.all'), selected === '', ready.mounted ?? 0),
          row('?', t('tree.uncategorized'), selected === '?', ready.uncategorized),
          newUnder('') ? editorRow('new-root') : null,
          (byParent.get('') ?? []).map((node) => branch(node))))
    }

    /**
     * One category-tree tab: the sticky sidebar beside the papers under the
     * current selection — all papers, uncategorized, or one category subtree
     * (the server aggregates descendants). The right column keeps the
     * search, the compact card list, and the pager.
     */
    function TreeBrowseView({
      t, label, ready, papers, browse, onBrowse, busy,
      collapsedIds, sideCollapsed, onToggleNode, onToggleSide,
      editor, onEditorDraft, onEditorSubmit, onEditorCancel,
      onCreate, onRename, onRemove, onOpen, onEdit, onDelete, categoryNames,
    }) {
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
      return h('div', { className: 'pm-tree-layout' },
        ready !== null
          ? h(CategoryTree, {
            t, label, ready, selected, busy,
            collapsedIds, sideCollapsed, onToggleNode, onToggleSide,
            editor, onEditorDraft, onEditorSubmit, onEditorCancel,
            onSelect: select, onCreate, onRename, onRemove,
          })
          : null,
        h('main', { className: 'pm-tree-main' },
          h('div', { className: 'pm-toolbar' },
            h('div', { className: 'pm-field' },
              h('input', {
                type: 'search', className: 'pm-input', value: browse.q,
                placeholder: t('search.placeholder'),
                onChange: (event) => onBrowse({ q: event.target.value, page: 0 }),
              }))),
          papers.phase === 'loading'
            ? h('div', { className: 'pm-status' }, t('status.loading'))
            : papers.phase === 'error'
              ? h('div', { className: 'pm-error' }, `${t('status.error')}: ${papers.message}`)
              : h('div', null,
                h('div', { className: 'pm-list-head' },
                  h('span', null, fill(t('paper.count'), { total })),
                  h('span', null, `${page + 1} / ${pageCount}`)),
                cards.length === 0
                  ? h('div', { className: 'pm-empty' },
                    h('div', { className: 'pm-empty-title' }, searching
                      ? fill(t('paper.searchEmpty'), { query: browse.q.trim() })
                      : t('tree.empty')))
                  : h('div', { className: 'pm-stack' },
                    cards.map((doc) => h(PaperCard, {
                      key: doc.id, t, doc, compact: true, categoryNames: categoryNames(doc),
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
      const activeTree = view.name === 'taxonomy' ? 'uqmr' : 'mine'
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

      const loadTrees = React.useCallback(async () => {
        try {
          const [mine, uqmr] = await Promise.all([
            requestJson(`${routeUrl('tree')}?which=mine`),
            requestJson(`${routeUrl('tree')}?which=uqmr`),
          ])
          if (alive.current) setTrees({ phase: 'ready', data: { mine, uqmr } })
        } catch (error) {
          if (alive.current) setTrees({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [])

      const loadTreePapers = React.useCallback(async () => {
        try {
          const data = await requestJson(`${routeUrl('papers')}?${treeQuery}`)
          if (alive.current) setTreePapers({ phase: 'ready', data })
        } catch (error) {
          if (alive.current) setTreePapers({ phase: 'error', message: String(error?.message ?? error) })
        }
      }, [treeQuery])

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
            void loadTreePapers()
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
      }, [loadLibrary, loadSummary, loadDicts, loadSettings, loadTrees, loadTreePapers])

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

      // Category id → name for the card and detail chips, and the form's
      // checkbox groups; treeNodes stays null (picker hidden) while loading.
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
              t, library, filters, setFilters, categoryNames,
              onAdd: () => { setDupPrompt(null); setFormError(null); setView({ name: 'add' }) },
              onOpen: openDetail,
              onEdit: openDocEdit,
              onDelete: removePaper,
            })
            : view.name === 'detail'
              ? h(DetailView, {
                t, doc: view.doc, busy, categoryNames, onEdit: openEdit, onDelete: () => removePaper(view.doc),
                onBack: () => setView({ name: 'library' }),
                onOpenPdf: openPdf, onUploadPdf: uploadPdf,
              })
              : view.name === 'edit'
                ? h(PaperForm, {
                  t, dictNames, taxonomy, treeNodes, initial: view.doc, pending: busy, error: formError,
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
                      t, dictNames, taxonomy, treeNodes, initial: null, pending: busy, error: formError,
                      onSubmit: (input) => { setDupPrompt((current) => (current === null ? { input } : current)); submitAdd(input, false) },
                      onCancel: () => setView({ name: 'library' }),
                    }))
                  : view.name === 'dicts' || view.name === 'taxonomy'
                    ? h(TreeBrowseView, {
                      t, busy, categoryNames,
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
