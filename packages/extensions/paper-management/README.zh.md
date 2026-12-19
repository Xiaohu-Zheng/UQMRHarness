# 论文管理

[English](README.md) | 中文

一个个人论文库：每篇论文是 `paper_management` SQLite 域里的一条 JSON 记录，按两条标注轨和两棵持久分类树组织，PDF 本地存储。插件提供 `paperLibrary` 服务、`paper_library` 模型工具和一个右侧栏面板；论文监测面板把感兴趣的论文存进同一个服务。

## 文献库记录

一篇论文是域 `papers` 表中 `paper:<id>` 下的一份文档：`id`（`pm_<base36 时间>_<hex>`，按创建排序）、`title`、`link`、`pdfPath`（相对 PDF 根目录）、`pdfUrl`、`planFile`、`planApproval`、`codeLink`、`direction`、`taxonomyRef`、`categoryIds`、`abstract`、`keywords`、`authors`、`publicationDate`、`createdAt`/`updatedAt`、`source`（`manual`、`monitor`、`search` 或 `pending` —— 进入渠道）、`sourceRef`（稳定的来源引用，如监测条目 key）、`archiveStatus`（`none`、`pending`、`archived`）和 `notes`。`src/spec.js` 的 zod schema 在持久边界校验每条记录 —— 域打开时和每次写入时。

域的第二张表 `dicts` 在 `dict:<kind>:<name>` 下保存 A 轨字典，`kind` 为 `direction`。写入一篇带 `direction` 的论文时，会自动补上对应的字典条目。第三张表 `categories` 在 `category:<id>` 下保存两棵分类树。

## 两轨分类

- **A 轨 —— 自由字典。** `direction` 是普通字符串，背后是一部随论文到来自动补全的字典，所以文献库可以携带用户已有的任何分类方案（导入的库即以此方式进入）。
- **B 轨 —— UQMRLab 分类表。** `taxonomyRef` 是共享包 `@deepseek-ai/dsh-paper-taxonomy` 的子类别路径（五个方向，29 个子类别），由 `/paper-management/taxonomy` 路由原样提供；UQMR文献 树的预置节点携带同一套词表。

两轨相互独立：一条记录可以只带其一、两者都带、或都不带。`taxonomyRef` 按给定值存储 —— 面板从真实分类表中挑选，但存储层不重复校验路径。

添加和编辑论文时，两个字段共用分层下拉列表。**我的文献**支持选择任意层级的分类、复用已用方向或自由输入。**UQMR文献**按方向分组，只能选择预置子类。选择“未分类”或“未对齐”可清空对应字段。

## 分类树

在**我的文献**或 **UQMR文献**中，按住论文卡片拖到目标分类，松开鼠标即可移动。开始拖动时，收起的分类栏会自动展开。悬停在折叠的分类上可展开子分类。分类栏与论文列表可独立滚动，收起后可从搜索框旁重新展开。

拖放通过 `PUT /paper-management/paper-category` 发送 `paperId` 和 `categoryId`，将目标树内的全部归属替换为该节点，保留另一棵树的归属。个人分类按节点名称更新 `direction`。UQMR 预置分类按路径更新 `taxonomyRef`，自建分类则清空该字段并按节点 ID 保存归属。

每篇论文还可以挂到两棵持久树的任意多个节点上 —— 即 `categoryIds` 字段（每篇至多 200 个）。**我的文献**完全自由；**UQMR文献**在首次打开时以分类表的五个方向和 29 个子类别预置，其名称就是 B 轨词表。树最深 8 层；树路由支持创建节点、重命名与移动（限同树，带环与深度校验）、以及连同子树一起删除节点 —— 删除会解绑恰好这些挂载，让论文落入该树的 未分类 行。

保存论文时按精确名称推导挂载：`taxonomyRef` 匹配携带该路径的 UQMR 预置节点；`direction` 匹配同名的 我的文献 节点。表单从不发送 `categoryIds` —— 编辑时只重新推导字段有改动的那棵树的归属，显式 `categoryIds` 列表则始终优先。不会自动创建任何节点 —— 一篇什么都匹配不上的论文保持未分类，`/paper-management/paper-category` 随后一次挂载或解绑一个节点。面板以快照读取一棵树（`GET /paper-management/tree?which=mine|uqmr`），带每节点直接挂载数，经 papers 路由的 `category`/`uncategorized` 过滤参数列出某个子树或未分类的论文。

## 判重

添加一篇 `sourceRef` 与现有记录相同、或标题在归一化后相同（大小写、空白与标点折叠掉）的论文时，返回 `{ status: 'duplicated', field, existing }` 而不是写入。该标记是结构化结果，不是错误 —— 由调用方决定用户体验。面板展示已存副本并提供显式的**仍要添加**放行；模型工具报告已有 id 并提示 `force: true`；`force` 添加跳过检查。更新论文对其他记录运行同样的检查，拒绝碰撞的标题。

## PDF 文件

从论文监测加入文献库时，系统先保存论文记录，再尝试将 PDF 下载到当前根目录，文件名为 `<paperId>.pdf`。下载失败后，记录和链接仍会保留。已保存的论文会显示**查看本地 PDF**，点击后在新标签页打开文件。详情页还会显示本地文件路径。未下载时，点击**下载 PDF** 可重试。系统会先检查当前和上一个根目录，找不到可用文件时再尝试下载。旧版 PMLR 记录只有论文页面链接时，也可补下载。手动下载、自动入库和监测预览遇到临时网络故障时，系统先尝试镜像，再等待后重试，两分钟内最多尝试三轮。对于支持分段传输的 GitHub 原始文件，还可单独重试失败的分段。成功后点击**查看本地 PDF** 打开文件。失败时面板会说明原因，保留原文入口，避免自动跳到失效网页。也可在论文详情中手动上传。本地会话中，`paper_library` 工具的 `get` 操作会返回经过检查的本地文件绝对路径（如有）和备用链接。

- **上传** —— `POST /paper-management/pdf?paper=<id>` 携带原始字节（content-type `application/pdf`，至多 64 MiB）。文件先以 `<paperId>.pdf` 写入当前生效的 PDF 根目录，再改记录，所以写失败不动文献库。
- **打开** —— `GET /paper-management/pdf/<id>` 把存储的文件以 `application/pdf` 流回；面板在新标签页打开它。没有 PDF 的论文、以及记录了但磁盘上缺失的文件，都以带原因的 404 应答 —— 绝不静默回退。逃逸出根目录的 `pdfPath` 会被拒绝。
- **根目录** —— PDF 根目录按三步解析：面板设置写入 `<UQMR_HOME>/plugin-data/uqmr-paper-management/settings.json` 的用户覆盖（下次读取即生效，无需重启），然后是插件 `Config.pdfRoot` 行，最后是 plugin-data 下的默认值。**重置**删除覆盖。
- **搬移** —— 更改根目录会记录之前的根目录；`POST /paper-management/settings/migrate-pdfs` 把仍然被引用的每个文件从那里复制到当前生效的根目录。复制是增且可重复的：旧文件留在原地，第二次运行只补仍缺失的。结果报告 `moved`、`skipped` 与 `missing`。

### 将 PDF 传到 SSH 工作区

在 SSH 会话中，可以让智能体把文献库的 PDF 复制到 `UQMRHernessTest` 等目录。Workspace Write 使用常规审批。Full Access 会单独显示传输确认卡，核对论文范围、目标目录和是否补下载后，选择**仅本次上传**并提交。授权仅对这一次传输有效。跳过、取消、输入文字或无法显示确认卡时，均不会上传。即使服务器限制 `bwrap`，SSH 工作进程也能直接创建缺少的目录。已缓存的文件通过当前 SSH 连接传输，服务器无需访问互联网。

在 SSH 会话中，`paper_library` 的 `get` 操作会返回传输说明。用 `export_pdf` 指定工作区相对目录 `directory`，单篇提供 `id`，整库使用 `all=true`。本机会检查当前和上一个 PDF 根目录。设置 `downloadMissing=true` 可让本机尝试下载缺失的文件。每个文件通过 SHA-256 校验后才会写入最终位置，已有文件不会被覆盖。结果会统计已上传、相同跳过、失败和未处理的数量。

## 全文访问和文献发现

在设置中填写联系邮箱即可启用 Unpaywall。主机在本地保存该邮箱，并在查询 Unpaywall 时发送邮箱和 DOI。停用后删除邮箱。原始下载和开放副本使用相同的 PDF 校验。

桌面端可分别启用各出版平台。在出版商页面选择学校并登录。各平台独立保存会话，有效期由出版商决定。重启后需重新打开平台窗口启用重试。清除会话可在本机退出。公开下载失败时，面板会尝试通过已启用的平台获取支持的论文。部分平台要求使用独立浏览器或手动上传 PDF。

在论文详情中按需查询 OpenAlex 的被引数、参考文献、引用论文和相关推荐。查询发送 DOI，缺少 DOI 时发送论文标题。仅采用唯一精确匹配。图谱区分引用方向和相关推荐，展示部分结果。

## 在哪里使用

每张卡片都显示归档状态。在添加或编辑论文时可选择**未归档**、**待归档**或**已归档**。从待归档队列新加入文献库的论文初始为**待归档**。完成归档后，请将状态改为**已归档**。审定方案和发送执行请求均保留原状态。

点击**摘要**可阅读论文摘要，点击**发送给对话**可在当前会话中分析论文。**归档分析**通过论文监测评估文献库中的标题和摘要，手动录入的论文也能分析。卡片显示归档建议、置信度、可用的分类建议及理由。分析本身不会将论文加入队列或执行归档。

在**文献库**、**我的文献**、**UQMR文献**或论文详情页点击**查看方案**，可在整个侧栏中预览 Markdown。切换到**源码**可编辑，切回**预览**可检查未保存的修改。返回时保留原来的分类、筛选、页码和滚动位置。

要让智能体修改方案，先保存手动编辑。点击**发给对话修改**，选择全文、章节或事先划选的内容，填写修改要求或使用快捷建议。点击**预览消息**核对内容，再点**发送到当前对话**。智能体完成后点击**重新读取**查看最新文件。

**制定方案**会把任务和文献库引用发到当前会话。方案保存在当前工作区的 `ArchReproPlan/` 下。从待归档列表加入的论文沿用原方案文件。保存修改后需重新审定。**审定通过**仅对当前工作区中已查看的版本有效。点击**发送执行**才会启动任务。

- **论文管理**在右侧栏打开。论文监测面板、`paper_library` 工具等在别处修改文献库、分类或设置后，插件通过事件流刷新当前标签页。
  - **文献库**支持搜索标题、摘要、作者和关键词，按来源筛选，在网格和紧凑列表之间切换，每页 30 篇。网格卡片显示标题、作者（如有）和归档状态。从归档队列入库的论文可在详情中查看来源。侧栏变窄时，网格自动切换为单列。
  - **我的文献**和 **UQMR文献**各有一棵可收起的分类树。选中分类后，可在该子树的论文列表中搜索和翻页。分类树显示各节点的论文数，支持添加、重命名和删除分类。
  - **设置**显示 PDF 根目录、目录来源和搬移报告，也可在此恢复默认目录。
- **`paper_library` 工具** —— `list`（分页）、`search`（每个词都必须命中）、`get`、`add`（标题必填）、`remove`、`note`（替换备注）与 `taxonomy`（五个方向和 29 个子类别）。添加已存在的论文会报告已存副本而不是写入重复；携带 `force: true` 仍要添加。
- **论文监测桥接** —— 论文监测面板的 加入文献库 按钮发帖到 `/paper-watch/library/save`，后者经 `ctx.get('paperLibrary')` 转发进本服务。paper-management 插件缺失时该路由以语义化的 503 应答；本插件从不依赖论文监测。

## 配置

```yaml
- id: paper-management
  name: '@deepseek-ai/dsh-paper-management'
  config:
    pdfRoot: ''   # optional PDF storage root; unset means <UQMR_HOME>/plugin-data/uqmr-paper-management/pdfs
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
