# Agent Note：论文文献库是经运行时桥接消费的独立 Provider

Status: implemented

[English](2026-12-14-paper-management-library-and-watch-bridge.md) | 中文

## 问题

iLumR 桌面软件拥有一座个人论文文献库——记录、按方向组织的字典、PDF 文件——UQMR Harness 必须将其收编。结构性问题在于这座文献库与既有 paper-watch 扩展如何关联：两者共享领域数据（论文、方向）但职责不同，监测负责扫描与归档价值判定，文献库负责存储与供给。耦合方式一旦选错，要么把文献库困死在监测包内部，要么让监测插件在文献库缺席时无法加载。

## 决策

文献库以 `packages/extensions/paper-management`（`@deepseek-ai/dsh-paper-management`，private，纯 JS 形态与[内置监测插件](2026-12-14-built-in-paper-watch-extension.md)对齐）进入仓库，两个扩展只在一条 seam 上相遇：

- `paperLibrary` 服务（storage-domain SQLite 文档：`papers` 与 `dicts` 两表）是其他包消费的唯一表面；`dsh-web-app` bundle 把插件连同其存储行（`storages/paper-management.db`、domain 路由 `paper_management → sqlite`）一并挂载，web-profile 安装因此同时具备两者；
- paper-watch 经自己的 `POST /paper-watch/library/save` 桥接路由消费该服务：处理器内部以 `ctx.get` 惰性解析 `paperLibrary`——绝不用声明式 `inject`——文献库缺失时监测插件照常加载，桥接路由对保存尝试返回语义明确的 `503 library-unavailable` 而非裸 404；
- 判重（`sourceRef` 精确匹配 + 标题归一化匹配）返回结构化 `duplicated` 标记；任何记录都不被静默去重，UX 由调用方决定——监测面板提供显式「仍要添加」放行，携带 `force` 重发；
- 分类为双轨：A 轨是库内自由字典（方向、算法），B 轨是 uqmrlib taxonomy，由 `packages/extensions/paper-taxonomy` 包作为单一真源供给（监测的归档分析已从它 re-export）；`taxonomyRef` 按给定值存储，仅校验形态；
- PDF 根目录同样是双轨配置：`pdfRoot` 配置默认值 + 面板用户设置文件（`DSH_HOME/plugin-data/dsh-paper-management/settings.json`，立即生效）覆盖；每次改根都记录上一生效根，被引用的 PDF 因此始终可增量搬移，且绝不从旧根删除；
- iLumR 数据经 `scripts/import-ilumr-papers.mjs` 一次性进入：只读单向导入器，把 iLumR 分类映射为 A 轨字典项，`taxonomyRef` 留空；目标库已含 `paper_management` 单元时拒绝写入。

两个客户端也各自独立渲染。每个客户端负责自己的卡片布局，由[停靠栏](../feature/2026-12-13-sidebar-panel-dock-placement.md)显示面板标题。两者都使用 UQMR 主题色，显示键盘焦点，并遵循系统的减弱动态效果偏好。即使窗口很宽，停靠栏也可能很窄，因此文献库网格按面板的可用宽度决定列数。

## 考虑过的替代方案

- **对 paper-watch 声明式 `inject` `paperLibrary`。** 否决：它把可选邻居变成启动期硬依赖；文献库未装配时监测插件将卡在 PENDING，整个监测功能被一个无关包拖垮。
- **把文献库并入 paper-watch。** 否决：两者拥有不同的生命周期与数据形态（扫描语料与精选记录、字典、PDF 文件），且[内置监测 note](2026-12-14-built-in-paper-watch-extension.md)规划的桥接假定文献库是可独立寻址的包。
- **就地共享 paper-watch 的 `lib/archive-taxonomy.js`。** 否决：那会迫使出现反向依赖（文献库 → 监测）或一份必然漂移的复制；抽出纯数据包 `paper-taxonomy` 让所有消费保持单向。
- **迁移 iLumR 时按近似分类匹配回填 B 轨 `taxonomyRef`。** 否决：iLumR 分类名对 uqmrlib taxonomy 的映射没有任何保证；错误的预填会毒化后续归档分析，留空反而诚实且可后续补录。

## 后果

- 桥接是运行时合同而非装配期保证：文献库缺失只在保存动作真正发生时暴露，`packages/extensions/paper-watch/test/library-link.test.mjs` 把两种装配组合（含与不含 paper-management）都钉死——503、`added`/`duplicated` 透传、`force` 重发。
- `taxonomyRef` 的宽松把 B 轨一致性责任移交给调用方：导入留空，面板从共享 taxonomy 选择，存储自身除形态外不做任何强制。
- 经「仍要添加」放行的记录可以在归一化标题相等的情况下共存；标题判重只是提示性栅栏，`sourceRef` 才是精确键。
- 单进程 SQLite 立场（预发布、单用户、单进程）是 KV 文档存储与朴素导入器得以安全成立的前提；包 README 已将其登记为已知限制。
