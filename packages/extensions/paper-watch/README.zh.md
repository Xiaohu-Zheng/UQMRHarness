# 论文监测与检索

[English](README.md) | 中文

监视配置的研究站点上新发表的论文，并回答覆盖其全部索引的关键词检索。PMLR 为内置来源；更多站点按来源逐个配置。

## 它做什么

后台扫描每天运行一次（可配置）。对每个来源，它读取当前条目列表，与本地快照比较，记录新增内容，并把每个条目加入**检索索引**。一个未变化的文档只花一次 `304`，所以未变化站点的每日扫描很便宜。

首次扫描会为每个来源配置范围内的全部论文建立检索索引。监测列表首次显示近 30 天发表的论文，包含本地今天和之前 29 个自然日。升级时，即使来源返回 HTTP 304，也会从已有索引补齐。之后从各来源上次成功扫描的日期开始判断，包含当天以免漏掉同日新增。失败或部分失败不会推进该来源的日期。进度条标明当前来源，卷数或论文数只表示该来源的进度，最后单独显示保存阶段。

监测提醒按 DOI、去版本号的 arXiv 编号、规范链接或规范化的标题和第一作者跨来源去重。检索保留各来源原始记录。没有明确发表日期的论文仅供检索，未来日期的论文到发表日才有资格进入监测列表。Atom 采用原始发表日期，不使用修订时间。

## 浏览监测记录

**监测**默认显示最近 30 个自然日发表的论文，可在工具栏调整天数。更早的论文可在**历史记录**中按日期、标题、作者和来源查找。展开周分组即可浏览该周的更新。忽略后可以恢复，不影响文献库和待归档方案。

已入库的论文仍保留在监测列表中，可从卡片打开文献详情或重试下载缺失的 PDF。面板加载每页时读取最新入库状态。`state.json` 同目录的本地 SQLite 文件 `monitor-history.db` 保存监测记录、显示天数和忽略状态。首次打开时会导入现有快照中保留的更新。升级时按发表日重新整理已有提醒，缺少日期的旧提醒保留在历史记录中。旧版不足 30 天的显示范围会一次性调整为 30 天。

## 覆盖范围

默认来源覆盖 **PMLR 出版的每一卷** —— 约 349 卷、4 万篇论文，包括无编号的再版系列（`r0`…`r16`）—— 而不只是最新几卷。`recentVolumes: -1` 是随附默认值；一个更小的数字独立地窗口化每个系列。

一卷从其机器可读的 `assets/bib/citeproc.yaml` 读取，其中携带标题、作者、页码、摘要和两种链接。最大的论文集元数据文件超过十兆字节，慢速链路上单个请求可能超出每请求时限；该卷随即回退到其 HTML 页面，后者列出每篇论文但没有摘要。这样的卷被记为 `abstractsMissing`，每次扫描后由**后台回填**以更长的时限重试，按卷持久化，直到每篇论文都有摘要。论文始终按标题和作者索引并可检索；回填只是把它们扩展到摘要关键词。

读取失败的卷在下次扫描重试，成功后其论文**安静地**入索引 —— 修复的卷不会被报告为一波新论文。

## 把论文归档进算法库

这里面向的库是私有仓库 `Xiaohu-Zheng/UQMRLab`：一个 Python 包（`uqmrlib/`），含五个研究方向，其下共 **29 个子类别**。一篇论文在其方法学贡献 fitting 其中某个子类别时可归档。

面板的**归档**标签页与 `paper_archive` 工具通过同一个共享实现回答同一个问题：

| 操作 | 行为 |
|---|---|
| `analyse` | 判断一篇论文并返回结论：是否值得归档、置信度、子类别路径、相关类别及理由。 |
| `add` | 把论文加入本地待归档队列。结论为否且未显式给出 `category` 时拒绝。 |
| `list` | 返回队列。 |
| `remove` | 移除一个条目。 |
| `export` | 按子类别分组把队列渲染为 Markdown。 |
| `taxonomy` | 列出库的真实类别，并报告当前使用的分析路径。 |

分析以两种模式之一运行，并总是说明用的是哪种：

- **模型分析**把论文的标题与摘要加上库的真实类别表交给配置的模型，期望一个 JSON 结论。回答是不可信输入：类别表之外的路径、0..1 之外的置信度、或未指名真实类别的肯定结论都会被丢弃而不是存储。
- **关键词打分**匹配类别表自身的词条，标题命中权重高于摘要命中，按去重计数而不是出现次数。它在未配置模型路由、`archive.mode` 为 `offline`、或模型调用失败时运行 —— 回退会被报告，绝不静默替换。

**这里没有任何东西写入库仓库。** 待归档队列是快照旁的一个本地文件（`pending-archive.json`），按判断时的样子保存每篇论文及其结论，所以即使索引修剪它，决定依然留存。把条目移入 `uqmrlib` 始终是一个刻意的手动步骤：导出 Markdown 并放置。

**归档执行是两阶段流程。** 待归档区域的 **制定方案** 按钮把阶段一任务发进当前会话：智能体必须先完整读取并分析论文 PDF（这一步不可跳过），然后写出详细的 Markdown 复现归档方案，保存到侧边栏打开的工作区根目录的 `ArchReproPlan/` 下（没有该文件夹则创建），文件名由论文 key、题目与期刊/会议缩写净化拼接，由服务端从存储条目派生。**查看方案** 会在待归档页全页预览 Markdown。切换到 **源码** 可编辑并保存，切回 **预览** 可检查尚未保存的内容。

要让智能体修改方案，先保存手动编辑。可先划选一段文字，再点 **发给对话修改**。选择全文、章节或选中内容，填写要求或使用快捷建议。点 **预览消息** 核对文件、范围和要求，点 **发送到当前对话** 才会发出。智能体改完后，点 **重新读取** 查看文件。

**审定通过** 记录批准并把按钮换成 **发送执行**，此时才能按方案执行五步归档流程（复现测试 → 算法开发 → 版权头文档 → 代码审查 → 代码归档）。方案的任何修改都会清除审定，需重新审定后才能再次执行。

两个模型服务（`llm`、`agentDefaultModel`）由组合装配挂载，而不是本 bundle，所以它们用 `ctx.get` 惰性解析。声明式 `inject` 会让整个插件在两者出现前一直不激活，这也会静默停用监测本身。

## 在哪里使用

- **论文监测**在右侧栏打开。**监测**页的概览卡位于更新列表上方，集中显示来源数、已索引论文数、上次和下次扫描时间，并提供**立即扫描**按钮。
  - 在**检索**页输入关键词并按回车，可检索整个索引。手动检索每页显示 50 篇，可在结果顶部或底部翻页，也可输入页码跳转。清空关键词可重置检索，选择**监测**可返回更新列表。
  - 在监测更新、检索结果或待归档列表中，点击**加入文献库**可将论文保存到[论文管理](../paper-management/README.md)。如有重复，卡片会先展示已有记录，由你决定是否仍要添加。
  - 保存记录后，系统会把 PDF 下载到**论文管理** → **设置**中的 **PDF 存储根目录**。下载失败不影响入库，可在文献库点击**下载 PDF** 重试，或在详情页上传。发送到对话和制定方案时优先使用本地文件，并保留原始链接备用。
  - 在监测、检索或待归档列表中，点击 **PDF** 可在新标签页预览论文。系统优先读取文献库中的本地文件，找不到时尝试从来源或镜像获取并校验 PDF。仅预览不会将论文加入文献库。预览失败时可重试或前往原文。
  - **来源**（滑块按钮）：列出监视的站点，添加、编辑或移除一个。表单接受一个类型（`feed`、`listing` 或 `pmlr`）、一个 URL，以及 —— 对 `listing` —— 决定哪些锚点是论文的链接模式。**智能添加来源**接受一段自然语言描述（站点地址、关键词等），发送后由左侧对话中的助手代为配置。保存把列表存储在插件快照旁并立即重扫；**重置**丢弃已存列表，回到配置的来源。
- **常用来源预设**按研究方向整理 arXiv、ACL Anthology、CVPR、PMLR 和部分工程期刊。可勾选多个来源批量添加，已配置的来源会标出并保留。预设自动填写订阅地址、列表链接规则或会议目录。
- **会议目录**从 PMLR、OpenReview 和 CVF Open Access 的公开目录加载条目，依次展示主会、其他赛道和研讨会。搜索后可单独勾选，所选系列读取全部公开届次。PMLR 按论文集名称匹配卷次，OpenReview 按会议路径读取公开录用论文，CVF 从官方目录和研讨会菜单发现论文集。目录可使用缓存并手动刷新。
- 目录隐藏独立教程、主题演讲等活动。演示、竞赛等栏目需要有公开论文记录或论文链接才会显示。无法核实时，尚未核实的条目保持隐藏。
- **会议论文集**提供三家平台的全量来源。勾选某个平台后，系统扫描该平台公开的会议、研讨会和全部卷次。新增全量来源的首次扫描在后台进行，可在监测页查看进度。部分旧版网页或不可访问的接口可能无法解析，扫描错误会在状态中显示。
- 已配置的 PMLR 全量来源会继续扫描全部卷次。只希望监测所选会议时，可在已配置中移除全量来源。
- **已有 CVPR 和 NeurIPS Proceedings 来源**根据官方目录自动跟踪新一届。未设置全量届次的旧会议来源首次扫描最新一届，后续继续跟踪。原有 CVPR 2026 预设会自动升级，保留原来源 ID。
- **OpenReview** 保留原有 ICLR、ICML 和 NeurIPS 主会来源 ID。论文接口不可用时，改用会议官网日程中的 OpenReview 链接，收录可能有延迟或遗漏。OpenReview 提供发表时间戳（`pdate`）时采用该录用日期。未提供具体发表日期的会议日程或论文集仅供检索。
  - 在**管理来源 → 期刊与 DBLP**中按刊名或 ISSN 搜索，核对出版商后选择期刊。Crossref 和 OpenAlex 提供公开记录，预设期刊还会读取出版商订阅源。在已添加列表中可查看各渠道最近的扫描结果。监测无需机构登录。
  - 在同一页选择 **DBLP**，按名称查找计算机领域的会议、研讨会或期刊。扫描覆盖监测窗口涉及的年份，自动跟进新一届，并按 DOI 从 OpenAlex 补充准确发表日。只有年份的条目可检索，不触发提醒。
  - 期刊扫描回查近 30 天，长时间未运行时会补查间隔内的记录。同一期刊中 DOI 相同的论文合并为一条索引。缺少准确发表日的论文可供检索。收录范围和提醒时间受各数据库收录进度影响。
- **`paper_updates` 工具。** `list` 返回已记录的更新，`check` 立即扫描，`status` 报告每个已配置来源。
- **`paper_sources` 工具。** 在对话中管理来源：`list` 列出当前来源，`add`/`update`/`remove` 增改删站点，`reset` 回到配置的默认来源。内容定义字段（地址、类型、链接模式）变化时重新按近 30 天的发表日期筛选。
- **`paper_search` 工具。** `query`（关键词）、可选 `source`、`since`、`limit` 和 `abstracts`。结果携带标注的 `abs:` 与 `PDF:` 链接。

检索范围包括索引中的标题、作者和摘要片段（最多 480 个字符）。面板与 `paper_search` 工具共用四种模式，均忽略大小写。切换检索模式不会改变监测提醒和会议筛选规则。

- **智能匹配**（`smart`，默认）要求每个概念都有匹配，兼容连字符与空格、常见英文词形、UQMR 分类中英文名称和部分相关术语。例如，检索 `anomaly detection` 还可找到 `detecting anomalies`、`异常检测` 和 `outlier detection`。直接命中优先，扩展命中显示对应词语。
- **全部词**（`all`）要求每个实词都作为子串出现。**任一词**（`any`）只需命中一个词，匹配词更多的论文优先。以上三种模式会在存在其他词时忽略常见英文虚词。
- **精确短语**（`phrase`）保留虚词，要求完整短语在同一字段内按顺序出现。工具使用空查询时列出最近的论文。

## 配置来源

论文索引保留发现的论文标识和元数据，用于检索和去重，不设固定篇数上限。索引会随监测范围增长。独立的 `maxEvents` 设置限制状态快照中的更新记录数量。

插件无需配置即监视 PMLR。站点可按两种方式管理：

- **从面板** —— 滑块按钮打开 **监测来源**，增删改站点立即生效。该列表存储为 `<UQMR_HOME>/plugin-data/uqmr-paper-watch/sources.json`，所以无需改 profile，也从不重启插件。**重置**删除它。
- **从配置** —— 插件行里的 `sources` 列表，在没有面板管理列表时作为默认。它整体替换内置 PMLR 来源，所以若仍需要 PMLR，请包含一个 `pmlr` 条目。

```yaml
- id: pmlr-watch
  name: '@deepseek-ai/dsh-paper-watch'
  config:
    intervalMinutes: 1440      # sweep interval, at least 60
    maxEvents: 400             # updates kept in the JSON snapshot
    initialDelaySeconds: 20    # first sweep after the Host starts
    sources:
      # Built-in proceedings layout: index page lists volumes, each volume's
      # citeproc.yaml supplies titles, authors, abstracts, and links.
      - id: pmlr
        kind: pmlr
        url: https://proceedings.mlr.press
        recentVolumes: -1      # -1 = every volume (default); a number windows each series
        volumes: ['v267']      # extra volumes watched outside the window
        keywords: []           # [] = report every new paper

      # Any RSS 2.0 or Atom feed.
      - id: my-feed
        kind: feed
        url: https://example.org/feed.xml
        keywords: [fairness, robustness]   # report updates matching any keyword
        maxItems: 100

      # Any page whose items are links; hrefPattern decides which anchors count.
      - id: my-conf
        kind: listing
        url: https://example.org/accepted-papers/
        hrefPattern: '/papers/[^/]+\.html$'
        titlePattern: '^(?!Sponsor)'       # optional filter on anchor text
        maxItems: 200
```

每个来源都接受 `title`、`keywords` 和共享的扫描设置。`keywords` 只过滤哪些新条目成为**更新**：大小写不敏感，新条目的标题、作者或摘要命中**任一**关键词即提醒，列表为空报告全部。检索索引始终覆盖来源发布的一切，所以关键词列表从不在检索中隐藏一篇论文。

配置错误被记录且出错条目被跳过；其余来源继续运行。

条目的身份是 `source + container + id`。PMLR 论文 id 只在其卷内唯一 —— `v350` 和 `v340` 都会发表一个 `banerjee26a` —— 所以索引用其卷限定每一个。升级时丢弃在该限定之前写的快照，下次扫描重建基线。

## 开发

两半都有无需浏览器或运行中 Host 的测试：

```sh
node test/parse.test.mjs      # document parsers (HTML, citeproc YAML, RSS/Atom, listings)
node test/search.test.mjs     # keyword parsing, ranking, and filters
node test/publications.test.mjs # publication windows, migration and deduplication
node test/catalog.test.mjs # conference catalogs and per-venue selection
node test/conferences.test.mjs # conference rollover, migration and OpenReview fallback
node test/selection.test.mjs  # PMLR volume selection across both series
node test/abstracts.test.mjs  # abstract backfill merge
node test/archive-analysis.test.mjs  # archive taxonomy, verdicts, model-answer parsing
node test/pending-archive.test.mjs   # the pending queue and its Markdown export
node test/sweep.test.mjs      # live PMLR + local fixture feed/listing, tools, routes
node test/client.test.mjs     # client registration, copy, and every panel state
```

`test/sweep.test.mjs` 从一次性本地 HTTP 服务提供一个 fixture RSS feed 与链接列表页，加入一个真实 PMLR 来源，运行一次基线扫描，检索索引，在每种来源上模拟一篇新论文，并演练两个工具、三个面板路由和遗留的 `/pmlr-watch/*` 别名。

## 模型体验

### 论文归档判定请求

#### 模型看到什么

每篇被评判的论文经 `ctx.llm.stream` 发出一次独立请求：固定的中文系统提示把模型设定为算法库的归档审核员，内嵌库的真实 29 子类别表，并要求一个裸 JSON 结论（`worthArchiving`、`confidence`、`primary`、`secondary`、`reasons`、`keywords`）；唯一的用户消息携带论文的标题、作者、会议/卷与摘要，每项一行带标签。

#### Token 影响

类别表是每请求的固定成本；逐字摘要主导输入大小。回复上限 `maxTokens: 1600`，因为中文理由加推理可能超出更紧的上限，而被截断的回答没有可恢复的闭右括号。

#### KV 缓存影响

每次判定都是独立的 temperature-0 请求，仅共享固定的系统提示；判定请求从不进入会话转录，所以没有可失效的增量前缀。

## 已知限制与延期工作

- **PMLR 覆盖是完整的；其他来源不是。** `pmlr` 来源索引站点列出的每一卷。`conference` 来源从最新已发表的一届开始，不回填更早的论文集。`feed` 和 `listing` 每次扫描读取文档当前发布的内容。
- **摘要可能滞后于论文。** 元数据下载超出请求时限的卷从其 HTML 页面读取，后者没有摘要。其论文立即按标题和作者入索引并可检索，后台回填在后续扫描中补上摘要。
- **检测新增，不检测修改。** 已入索引论文上变化的标题或摘要不会被报告为更新。
- **大卷读取慢。** PMLR 卷的元数据从几千字节到超过十兆字节；一次扫描并发读四卷，每请求时限 120 秒，超时被报告为部分失败并在下次扫描重试。
- **面板需要已认证的页面。** 其路由通过与 `/api` 相同的浏览器信任栅栏，所以只有 Web GUI 页面（浏览器或桌面窗口）能读取它们。
- **PDF 在新标签页打开，带镜像回退。** PMLR 2026 世代各卷从 raw.githubusercontent.com 提供 PDF，部分网络无法直达。`PDF` 按钮先探测官方地址；它不应答时，按钮改经 jsDelivr CDN 镜像打开同一文件，并在面板中说明。两条路都不应答时，面板报告并保持原地。
- **快照位置。** `<UQMR_HOME>/plugin-data/uqmr-paper-watch/state.json`，或设置了的 `statePath`。删除它会让下次扫描重建所有基线。
