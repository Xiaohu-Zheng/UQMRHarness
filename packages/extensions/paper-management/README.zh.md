# 论文管理

[English](README.md) | 中文

一个个人论文库：每篇论文是 `paper_management` SQLite 域里的一条 JSON 记录，按两条标注轨和两棵持久分类树组织，PDF 本地存储。插件提供 `paperLibrary` 服务、`paper_library` 模型工具和一个右侧栏面板；论文监测面板把感兴趣的论文存进同一个服务。

## 文献库记录

一篇论文是域 `papers` 表中 `paper:<id>` 下的一份文档：`id`（`pm_<base36 时间>_<hex>`，按创建排序）、`title`、`link`、`pdfPath`（相对 PDF 根目录）、`codeLink`、`direction`、`algorithmName`、`taxonomyRef`、`categoryIds`、`abstract`、`keywords`、`authors`、`publicationDate`、`createdAt`/`updatedAt`、`source`（`manual`、`monitor`、`search` 或 `pending` —— 进入渠道）、`sourceRef`（稳定的来源引用，如监测条目 key）、`archiveStatus`（`none`、`pending`、`archived`）和 `notes`。`src/spec.js` 的 zod schema 在持久边界校验每条记录 —— 域打开时和每次写入时。

域的第二张表 `dicts` 在 `dict:<kind>:<name>` 下保存 A 轨字典，`kind` 为 `direction` 或 `algorithm`。写入一篇带 `direction` 或 `algorithmName` 的论文时，会自动补上对应的字典条目。第三张表 `categories` 在 `category:<id>` 下保存两棵分类树。

## 两轨分类

- **A 轨 —— 自由字典。** `direction` 与 `algorithmName` 是普通字符串，背后是一部随论文到来自动补全的字典，所以文献库可以携带用户已有的任何分类方案（导入的库即以此方式进入）。
- **B 轨 —— UQMRLab 分类表。** `taxonomyRef` 是共享包 `@deepseek-ai/dsh-paper-taxonomy` 的子类别路径（五个方向，29 个子类别），由 `/paper-management/taxonomy` 路由原样提供；UQMR文献 树的预置节点携带同一套词表。

两轨相互独立：一条记录可以只带其一、两者都带、或都不带。`taxonomyRef` 按给定值存储 —— 面板从真实分类表中挑选，但存储层不重复校验路径。

## 分类树

每篇论文还可以挂到两棵持久树的任意多个节点上 —— 即 `categoryIds` 字段（每篇至多 200 个）。**我的文献**完全自由；**UQMR文献**在首次打开时以分类表的五个方向和 29 个子类别预置，其名称就是 B 轨词表。树最深 8 层；树路由支持创建节点、重命名与移动（限同树，带环与深度校验）、以及连同子树一起删除节点 —— 删除会解绑恰好这些挂载，让论文落入该树的 未分类 行。

保存论文时按精确名称推导初始挂载：`taxonomyRef` 匹配携带该路径的 UQMR 预置节点；`direction` 匹配同名的 我的文献 节点 —— `algorithmName` 再在该方向的子树内匹配同名节点。不会自动创建任何节点 —— 一篇什么都匹配不上的论文保持未分类，随后可在论文表单里通过保存完整 `categoryIds` 列表挂到任意节点集。面板以快照读取一棵树（`GET /paper-management/tree?which=mine|uqmr`），带每节点直接挂载数；经 papers 路由的 `category`/`uncategorized` 过滤参数列出某个子树或未分类的论文；`/paper-management/paper-category` 一次挂载或解绑一个节点。

## 判重

添加一篇 `sourceRef` 与现有记录相同、或标题在归一化后相同（大小写、空白与标点折叠掉）的论文时，返回 `{ status: 'duplicated', field, existing }` 而不是写入。该标记是结构化结果，不是错误 —— 由调用方决定用户体验。面板展示已存副本并提供显式的**仍要添加**放行；模型工具报告已有 id 并提示 `force: true`；`force` 添加跳过检查。更新论文对其他记录运行同样的检查，拒绝碰撞的标题。

## PDF 文件

- **上传** —— `POST /paper-management/pdf?paper=<id>` 携带原始字节（content-type `application/pdf`，至多 64 MiB）。文件先以 `<paperId>.pdf` 写入当前生效的 PDF 根目录，再改记录，所以写失败不动文献库。
- **打开** —— `GET /paper-management/pdf/<id>` 把存储的文件以 `application/pdf` 流回；面板在新标签页打开它。没有 PDF 的论文、以及记录了但磁盘上缺失的文件，都以带原因的 404 应答 —— 绝不静默回退。逃逸出根目录的 `pdfPath` 会被拒绝。
- **根目录** —— PDF 根目录按三步解析：面板设置写入 `<DSH_HOME>/plugin-data/dsh-paper-management/settings.json` 的用户覆盖（下次读取即生效，无需重启），然后是插件 `Config.pdfRoot` 行，最后是 plugin-data 下的默认值。**重置**删除覆盖。
- **搬移** —— 更改根目录会记录之前的根目录；`POST /paper-management/settings/migrate-pdfs` 把仍然被引用的每个文件从那里复制到当前生效的根目录。复制是增且可重复的：旧文件留在原地，第二次运行只补仍缺失的。结果报告 `moved`、`skipped` 与 `missing`。

## 在哪里使用

- **右侧栏面板** —— dock 面板 论文管理 有四个标签页：**文献库**（网格或列表视图，覆盖标题/摘要/作者/关键词的整词搜索，方向/来源过滤，每页 30 条）、**我的文献**与**UQMR文献**（两棵分类树：始终展开的侧栏带每节点计数与增/改/删操作，旁边是子树文献的可搜索、分页列表）与**设置**（带来源徽标的 PDF 根目录、重置与搬移报告）。别处做出的文献库、树与设置更改 —— 论文监测面板或 `paper_library` 工具 —— 经插件的事件流送达并刷新可见视图。
- **`paper_library` 工具** —— `list`（分页）、`search`（每个词都必须命中）、`get`、`add`（标题必填）、`remove`、`note`（替换备注）与 `taxonomy`（五个方向和 29 个子类别）。添加已存在的论文会报告已存副本而不是写入重复；携带 `force: true` 仍要添加。
- **论文监测桥接** —— 论文监测面板的 加入文献库 按钮发帖到 `/paper-watch/library/save`，后者经 `ctx.get('paperLibrary')` 转发进本服务。paper-management 插件缺失时该路由以语义化的 503 应答；本插件从不依赖论文监测。

## 配置

```yaml
- id: paper-management
  name: '@deepseek-ai/dsh-paper-management'
  config:
    pdfRoot: ''   # optional PDF storage root; unset means <DSH_HOME>/plugin-data/dsh-paper-management/pdfs
```

组合默认装配该插件（`cordis.patch.yml`）；`paper_management` SQLite 域由 bundle 的 storage-domain 行路由。

## 从 iLumR 迁移

`scripts/import-ilumr-papers.mjs` 是从 iLumR 桌面版文献库的一次性迁移。它读取 `ilumr.db`（`paper_library` 左联 `paper_categories`）和已上传的 PDF，绝不写 iLumR 侧，并写出一份全新的 storage-sqlite 介质加上平铺的 `<id>.pdf` 文件。默认模式是 dry run，报告条数、重名标题与缺失 PDF；`--apply` 才落盘。iLumR 的 `category_id` 变成 A 轨 `direction` 及其字典条目；B 轨 `taxonomyRef` 留空 —— 错误的预填比空更糟。脚本拒绝目标已含 `paper_management` 单元的情况；它从不覆盖既有文献库。

```sh
node scripts/import-ilumr-papers.mjs --ilumr <iLumR backend dir> --target <plugin-data dir> [--pdf-root <dir>] [--apply]
```

## 开发

两半都有无需浏览器或运行中 Host 的测试：

```sh
node test/spec.test.mjs        # record schemas, key shapes, title normalization
node test/store.test.mjs       # PDF-root resolution and the user-override file
node test/service.test.mjs     # CRUD, dedup, dictionaries, category trees, PDFs, settings, routes, tool
node test/client.test.mjs      # client registration, copy, and every panel state
node test/import-script.test.mjs  # the iLumR migration against a fixture database
```

`test/service.test.mjs` 把服务挂在带存储后端的替身上下文上，端到端演练每条路由和工具；`test/import-script.test.mjs` 构造一个 fixture iLumR 数据库，对运行时 schema 验证映射、判重与写入的介质。

## 模型体验

### 论文库工具请求

#### 模型看到什么

一次工具调用 `paper_library`，其描述声明判重语义与 `force` 放行。回复是中文 Markdown：`list` 或 `search` 的回复每篇论文一行，`- [id] title（direction / source / PDF）`；`get` 渲染每个存储字段；`taxonomy` 渲染五个方向及全部 29 条子类别路径。

#### Token 影响

taxonomy 块是每次调用的固定成本 —— 每个方向和子类别路径，与文献库大小无关。列表页上限 200 行；`get` 逐字内嵌摘要与备注，各至其 20,000 字符上限。

#### KV 缓存影响

工具调用与回复进入会话转录，所以增长是 append-only。重复的 `taxonomy` 调用重发同一个固定块并使增量前缀失效；运行时分类表不变，每会话调用一次足够。

## 已知限制与延期工作

- **单进程 SQLite。** 存储后端使用同步的 `DatabaseSync` 驱动，无多进程写保护；一个 Host 进程拥有文献库。
- **移除论文保留其 PDF 文件。** `removePaper` 只删记录；文件留在 PDF 根目录下，搬移报告也不会引用它。
- **面板需要已认证的页面。** 其路由通过与 `/api` 相同的浏览器信任栅栏，所以只有 Web GUI 页面（浏览器或桌面窗口）能读取它们。
- **`taxonomyRef` 按给定值存储。** 存储层不重复校验子类别路径；只有面板和 `taxonomy` 动作知道真实清单。
