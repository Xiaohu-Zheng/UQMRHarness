# Agent Note：论文监测是内置扩展，不是用户插件

Status: implemented

[English](2026-12-14-built-in-paper-watch-extension.md) | 中文

## 问题

论文监测（PMLR 扫描、已索引语料的关键词检索、归档价值判定）此前以外部用户插件形态存在，链接在某一位开发者的 profile 里（`E:\ResearchReference` 下的 `@local/dsh-pmlr-watch`）。这个形态无法交付：每一次 UQMR Harness 安装打开软件就该有此功能，而且规划中的面板↔对话桥接（prompt 注入、工具调用驱动的面板状态）需要插件进入仓库自己的门禁体系。

## 决策

插件以 `packages/extensions/paper-watch`（`@deepseek-ai/dsh-paper-watch`，private）进入仓库，由 `dsh-web-app` bundle 挂载——与所有其他浏览器表面行同一层——因此任何 web-profile 安装无需编辑 profile 即自带该功能：

- bundle 的 `cordis.patch.yml` 增加一行双面行（`id: pmlr-watch`），携带插件默认配置（每日扫描 PMLR 全部卷）；
- 插件保留自己的 `cordis.patch.yml`（`dsh.bundle.patch`），树外的 `dsh plugin` 安装方式仍然可用；
- 包名与插件一直使用的存储目录对齐：state 与 index 位于 `DSH_HOME/plugin-data/dsh-paper-watch/`，寻址与包名无关，既有语料（4 万余篇）在改名后无需迁移即存活；
- client module id 与面板 id 跟随新包名；工具名（`paper_updates`、`paper_search`、归档工具）不变。

阶段 1 原样入库（包根为纯 ESM JavaScript，九个独立 `test/*.mjs` 套件在纯 Node 下运行）。阶段 2（另行的工作）将源码转为 `src/` 下的 strict TypeScript、把套件移植为 `tests/*.spec.ts`、补齐 per-file 100% 覆盖率缺口——在此之前源码刻意不进 `src/`，正是为了不让覆盖率门静默放行一份未移植的语料。

## 考虑过的替代方案

- **保留用户插件链接形态。** 否决：该功能将只存在于复制过外部仓库的机器上，桥接也不得不跨越一个仓库不拥有的 profile 边界。
- **并入 `dsh-web-app` 自身的 runtime 插件。** 否决：监测是一个自包含领域（扫描器、存储、工具、面板），有自己的测试与配置；独立包让 bundle patch 保持一行挂载。

## 后果

- per-file 100% 覆盖率门尚未覆盖此包；阶段 2 必须在源码移入 `src/` 之前补齐缺口或按文件登记有名有据的豁免。
- 插件的 README 仍在描述外部插件安装路径；阶段 2 落地时需要重写。
- 面板↔对话桥接（论文卡片注入 prompt、工具调用驱动面板状态、长任务进度）以此包作为仓内依赖在其上构建。
