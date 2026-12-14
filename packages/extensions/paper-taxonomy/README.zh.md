# 论文分类表

[English](README.md) | 中文

UQMRLab 算法分类表的共享单一真源：私有仓库 `Xiaohu-Zheng/UQMRLab` 的五个研究方向与其下二十九个可归档子包，加上其上的路径查找与提示渲染。清单不存在于别处 —— 每个消费者都导入本模块，所以分析必须以这套词汇作答而不是自由文本。

## 导出

- `DIRECTIONS` —— 五个顶层方向（`id`、`zh`、`en`、`summary`），按库文档顺序排列。
- `CATEGORIES` —— 每个可归档子类别作为一条真实库路径（`path` 如 `uncertainty_analysis/uncertainty_propagation`、`zh`、`en`、面向模型的 `covers` 描述，以及驱动离线打分路径的 `keywords`）。
- `findCategory(path)` —— 按精确库路径取一个类别，或 `null`。
- `directionOf(path)` —— 路径所属的方向，或 `null`。
- `taxonomyForPrompt()` —— 整表渲染为每类别一行（`path (zh): covers`），用于嵌入模型提示。

## 消费者

paper-watch 的归档分析经这张表评判论文并指名归档路径；paper-management 文献库经 `/paper-management/taxonomy` 路由原样提供它，并在面板的分类标签页浏览。关键词清单不是全部判断 —— 模型会读论文的标题与摘要；它们的存在让同一张表也能离线作答，让提示能展示每条路径覆盖什么。

## 模型体验

本包是一张静态数据表，不注册任何提示、工具或 schema；由它构建的每个模型请求都归消费者所有。

#### KV 缓存影响

表带来的任何成本都在消费者自己的请求内支付 —— 例如归档判定提示逐字内嵌 `taxonomyForPrompt()` —— 所以缓存行为属于消费者，不属于本包。

## 已知限制与延期工作

- **表固定在本包内。** 新增 UQMRLab 子类别、或支持第二个库的分类体系，意味着编辑这里的 `CATEGORIES` 并重新验证钉住 5/29 计数的消费者测试。
